"""Schema-versioned full JSON backup export and idempotent restore service."""

from datetime import UTC, datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.enums import (
    ExerciseOrigin,
    MeasurementType,
    MediaType,
    RelationType,
    WorkoutSection,
)
from app.models.equipment import EquipmentProfile
from app.models.exercise import Exercise, ExerciseMedia, ExerciseRelation
from app.models.routine import Routine, RoutineExercise
from app.models.user import User
from app.models.workout import SessionExercise, SessionSet, WorkoutSession
from app.schemas.backup import (
    BACKUP_SCHEMA_VERSION,
    BackupEquipmentProfile,
    BackupExercise,
    BackupMedia,
    BackupRelation,
    BackupRoutine,
    BackupRoutineExercise,
    BackupSession,
    BackupSessionExercise,
    BackupSessionSet,
    KinesisBackupImportReport,
    KinesisBackupImportRequest,
    KinesisBackupPayload,
)
from app.schemas.exercise import is_media_publishable
from app.schemas.routine import SECTION_ORDER


class UnsupportedBackupVersionError(ValueError):
    """Raised when importing a backup with an unsupported schema_version."""


def _normalize_utc_key(dt: datetime) -> str:
    normalized = dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)
    return normalized.isoformat()


def _is_seeded_catalog_media(media: ExerciseMedia) -> bool:
    """Return True for built-in publishable offline pose/fallback catalog assets."""
    return media.publishable and (
        media.url_or_path.startswith("/media/poses/")
        or media.url_or_path.startswith("/media/fallbacks/")
    )


def export_user_backup(
    db: Session,
    user: User,
    *,
    publishable_only: bool = False,
) -> KinesisBackupPayload:
    """Export all user-owned training data and custom/media exercises to portable JSON."""
    profiles = list(
        db.scalars(
            select(EquipmentProfile)
            .where(EquipmentProfile.user_id == user.id)
            .order_by(EquipmentProfile.name.asc())
        ).all()
    )

    visible_exercises = list(
        db.scalars(
            select(Exercise)
            .options(selectinload(Exercise.media))
            .where(or_(Exercise.owner_user_id.is_(None), Exercise.owner_user_id == user.id))
            .order_by(Exercise.slug.asc())
        ).all()
    )
    slug_by_id = {ex.id: ex.slug for ex in visible_exercises}

    # Export all user-owned exercises plus any system exercises carrying user-added media
    # (built-in seeded catalog pose/fallback SVGs are omitted to keep personal backups lean).
    exported_exercises: list[BackupExercise] = []
    for ex in visible_exercises:
        is_user_owned = ex.owner_user_id == user.id
        media_to_export = (
            list(ex.media)
            if is_user_owned
            else [m for m in ex.media if not _is_seeded_catalog_media(m)]
        )
        if publishable_only:
            media_to_export = [m for m in media_to_export if is_media_publishable(m)]
        if is_user_owned or media_to_export:
            exported_exercises.append(
                BackupExercise(
                    slug=ex.slug,
                    name=ex.name,
                    aliases=list(ex.aliases_json),
                    movement_family=ex.movement_family,
                    description=ex.description,
                    form_cues=list(ex.form_cues_json),
                    measurement_type=MeasurementType(ex.measurement_type),
                    default_equipment=list(ex.default_equipment_json),
                    primary_muscles=list(ex.primary_muscles_json),
                    secondary_muscles=list(ex.secondary_muscles_json),
                    joints=list(ex.joints_json),
                    difficulty=ex.difficulty,
                    mastery_criteria=(
                        dict(ex.mastery_criteria_json) if ex.mastery_criteria_json else None
                    ),
                    origin=ExerciseOrigin(ex.origin),
                    media=[
                        BackupMedia(
                            media_type=MediaType(m.media_type),
                            url_or_path=m.url_or_path,
                            license=m.license,
                            attribution=m.attribution,
                            publishable=m.publishable,
                            sort_order=m.sort_order,
                        )
                        for m in sorted(
                            media_to_export, key=lambda item: (item.sort_order, item.id)
                        )
                    ],
                )
            )

    relations_rows = db.scalars(select(ExerciseRelation)).all()
    exported_relations: list[BackupRelation] = []
    for rel in relations_rows:
        from_slug = slug_by_id.get(rel.from_exercise_id)
        to_slug = slug_by_id.get(rel.to_exercise_id)
        if from_slug and to_slug:
            exported_relations.append(
                BackupRelation(
                    from_slug=from_slug,
                    to_slug=to_slug,
                    relation_type=RelationType(rel.relation_type),
                )
            )
    exported_relations.sort(
        key=lambda r: (r.from_slug, r.to_slug, r.relation_type.value)
    )

    routines = list(
        db.scalars(
            select(Routine)
            .options(selectinload(Routine.exercises).selectinload(RoutineExercise.exercise))
            .where(Routine.user_id == user.id)
            .order_by(Routine.name.asc(), Routine.id.asc())
        ).all()
    )
    routine_name_by_id = {r.id: r.name for r in routines}

    exported_routines: list[BackupRoutine] = []
    for r in routines:
        ordered_items = sorted(
            r.exercises,
            key=lambda item: (SECTION_ORDER.get(item.section, 99), item.sort_order, item.id),
        )
        exported_routines.append(
            BackupRoutine(
                name=r.name,
                description=r.description,
                scheduled_weekdays=sorted(set(r.scheduled_weekdays_json)),
                is_archived=r.is_archived,
                exercises=[
                    BackupRoutineExercise(
                        exercise_slug=item.exercise.slug,
                        section=WorkoutSection(item.section),
                        sort_order=item.sort_order,
                        target_sets=item.target_sets,
                        target_reps=item.target_reps,
                        target_duration_seconds=item.target_duration_seconds,
                        target_weight_kg=item.target_weight_kg,
                        target_rest_seconds=item.target_rest_seconds,
                        equipment_override=item.equipment_override,
                        notes=item.notes,
                    )
                    for item in ordered_items
                ],
            )
        )

    sessions = list(
        db.scalars(
            select(WorkoutSession)
            .options(
                selectinload(WorkoutSession.exercises).selectinload(SessionExercise.exercise),
                selectinload(WorkoutSession.exercises).selectinload(SessionExercise.sets),
            )
            .where(WorkoutSession.user_id == user.id)
            .order_by(WorkoutSession.started_at.asc(), WorkoutSession.id.asc())
        ).all()
    )

    exported_sessions: list[BackupSession] = []
    for sess in sessions:
        ordered_se = sorted(
            sess.exercises,
            key=lambda se: (SECTION_ORDER.get(se.section, 99), se.sort_order, se.id),
        )
        exported_sessions.append(
            BackupSession(
                routine_name=routine_name_by_id.get(sess.routine_id) if sess.routine_id else None,
                name=sess.name,
                started_at=sess.started_at,
                ended_at=sess.ended_at,
                paused_duration_seconds=sess.paused_duration_seconds,
                notes=sess.notes,
                external_source=sess.external_source,
                external_id=sess.external_id,
                exercises=[
                    BackupSessionExercise(
                        exercise_slug=se.exercise.slug,
                        section=WorkoutSection(se.section),
                        sort_order=se.sort_order,
                        notes=se.notes,
                        sets=[
                            BackupSessionSet(
                                set_order=s.set_order,
                                reps=s.reps,
                                reps_other_side=s.reps_other_side,
                                duration_seconds=s.duration_seconds,
                                duration_other_side=s.duration_other_side,
                                weight_kg=s.weight_kg,
                                weight_other_side=s.weight_other_side,
                                length_m=s.length_m,
                                band_assistance=s.band_assistance,
                                tempo=s.tempo,
                                rpe=s.rpe,
                                is_eccentric=s.is_eccentric,
                                is_skipped=s.is_skipped,
                                completed_at=s.completed_at,
                            )
                            for s in sorted(se.sets, key=lambda item: (item.set_order, item.id))
                        ],
                    )
                    for se in ordered_se
                ],
            )
        )

    return KinesisBackupPayload(
        schema_version=BACKUP_SCHEMA_VERSION,
        app="Kinesis",
        exported_at=datetime.now(UTC),
        equipment_profiles=[
            BackupEquipmentProfile(
                name=p.name,
                equipment=list(p.equipment_json),
                is_default=p.is_default,
            )
            for p in profiles
        ],
        exercises=exported_exercises,
        relations=exported_relations,
        routines=exported_routines,
        sessions=exported_sessions,
    )


def import_user_backup(
    db: Session,
    user: User,
    request: KinesisBackupImportRequest,
    *,
    public_mode: bool = False,
) -> KinesisBackupImportReport:
    """Idempotently restore a Kinesis JSON backup (supports dry_run preview)."""
    payload = request.payload
    if payload.schema_version != BACKUP_SCHEMA_VERSION:
        raise UnsupportedBackupVersionError(
            f"Unsupported backup schema_version {payload.schema_version}; "
            f"expected {BACKUP_SCHEMA_VERSION}"
        )

    dry_run = request.dry_run
    warnings: list[str] = []

    # 1. Equipment profiles
    existing_profiles = {
        p.name.casefold()
        for p in db.scalars(
            select(EquipmentProfile).where(EquipmentProfile.user_id == user.id)
        ).all()
    }
    profiles_created = 0
    profiles_skipped = 0
    for prof in payload.equipment_profiles:
        key = prof.name.casefold()
        if key in existing_profiles:
            profiles_skipped += 1
            continue
        existing_profiles.add(key)
        profiles_created += 1
        if not dry_run:
            db.add(
                EquipmentProfile(
                    user_id=user.id,
                    name=prof.name,
                    equipment_json=prof.equipment,
                    is_default=prof.is_default,
                )
            )

    # 2. Exercises & media
    existing_exercises = {
        ex.slug: ex
        for ex in db.scalars(
            select(Exercise)
            .options(selectinload(Exercise.media))
            .where(or_(Exercise.owner_user_id.is_(None), Exercise.owner_user_id == user.id))
        ).all()
    }
    exercises_created = 0
    exercises_skipped = 0
    media_created = 0
    media_skipped = 0

    existing_media_keys: dict[str, set[tuple[str, str]]] = {
        slug: {(m.media_type, m.url_or_path) for m in ex.media}
        for slug, ex in existing_exercises.items()
    }
    used_global_slugs: set[str] = set(db.scalars(select(Exercise.slug)).all())
    slug_map: dict[str, str] = {}
    available_slugs: set[str] = set(existing_exercises.keys())

    for b_ex in payload.exercises:
        ex_obj = existing_exercises.get(b_ex.slug)
        target_slug = b_ex.slug
        if ex_obj is None:
            if b_ex.origin != ExerciseOrigin.SYSTEM and b_ex.slug in used_global_slugs:
                suffix = 2
                while f"{b_ex.slug}-{suffix}" in used_global_slugs:
                    suffix += 1
                target_slug = f"{b_ex.slug}-{suffix}"
                slug_map[b_ex.slug] = target_slug
                warnings.append(
                    f"Renamed exercise slug '{b_ex.slug}' to '{target_slug}' to avoid collision"
                )
            used_global_slugs.add(target_slug)
            exercises_created += 1
            available_slugs.add(target_slug)
            existing_media_keys.setdefault(target_slug, set())
            if not dry_run:
                ex_obj = Exercise(
                    slug=target_slug,
                    name=b_ex.name,
                    aliases_json=b_ex.aliases,
                    movement_family=b_ex.movement_family,
                    description=b_ex.description,
                    form_cues_json=b_ex.form_cues,
                    measurement_type=b_ex.measurement_type.value,
                    default_equipment_json=b_ex.default_equipment,
                    primary_muscles_json=b_ex.primary_muscles,
                    secondary_muscles_json=b_ex.secondary_muscles,
                    joints_json=b_ex.joints,
                    difficulty=b_ex.difficulty,
                    mastery_criteria_json=b_ex.mastery_criteria,
                    origin=b_ex.origin.value,
                    owner_user_id=(
                        None if b_ex.origin == ExerciseOrigin.SYSTEM else user.id
                    ),
                )
                db.add(ex_obj)
                db.flush()
                existing_exercises[target_slug] = ex_obj
        else:
            exercises_skipped += 1

        media_set = existing_media_keys.setdefault(target_slug, set())
        for m in b_ex.media:
            if public_mode and (
                not m.publishable
                or m.media_type == MediaType.YOUTUBE_REF
                or not m.license.strip()
                or not m.attribution.strip()
            ):
                media_skipped += 1
                warnings.append(
                    f"Skipped non-publishable media for '{target_slug}' in public mode"
                )
                continue
            m_key = (m.media_type.value, m.url_or_path)
            if m_key in media_set:
                media_skipped += 1
                continue
            media_set.add(m_key)
            media_created += 1
            if not dry_run and ex_obj is not None:
                db.add(
                    ExerciseMedia(
                        exercise_id=ex_obj.id,
                        media_type=m.media_type.value,
                        url_or_path=m.url_or_path,
                        license=m.license,
                        attribution=m.attribution,
                        publishable=m.publishable,
                        sort_order=m.sort_order,
                    )
                )

    # 3. Relations
    id_to_slug = {ex.id: slug for slug, ex in existing_exercises.items()}
    existing_rel_keys: set[tuple[str, str, str]] = set()
    for rel in db.scalars(select(ExerciseRelation)).all():
        f_slug = id_to_slug.get(rel.from_exercise_id)
        t_slug = id_to_slug.get(rel.to_exercise_id)
        if f_slug and t_slug:
            existing_rel_keys.add((f_slug, t_slug, rel.relation_type))

    relations_created = 0
    relations_skipped = 0
    for b_rel in payload.relations:
        from_slug = slug_map.get(b_rel.from_slug, b_rel.from_slug)
        to_slug = slug_map.get(b_rel.to_slug, b_rel.to_slug)
        if from_slug == to_slug:
            warnings.append(f"Relation skipped (self-loop): '{from_slug}'")
            continue
        if from_slug not in available_slugs or to_slug not in available_slugs:
            warnings.append(
                f"Relation skipped (missing exercise slug): "
                f"'{from_slug}' -> '{to_slug}'"
            )
            continue
        r_key = (from_slug, to_slug, b_rel.relation_type.value)
        if r_key in existing_rel_keys:
            relations_skipped += 1
            continue
        existing_rel_keys.add(r_key)
        relations_created += 1
        if not dry_run:
            db.add(
                ExerciseRelation(
                    from_exercise_id=existing_exercises[from_slug].id,
                    to_exercise_id=existing_exercises[to_slug].id,
                    relation_type=b_rel.relation_type.value,
                )
            )

    # 4. Routines
    existing_routines: dict[str, Routine] = {
        r.name.casefold(): r
        for r in db.scalars(select(Routine).where(Routine.user_id == user.id)).all()
    }
    routine_names_seen = set(existing_routines.keys())
    routines_created = 0
    routines_skipped = 0
    for b_routine in payload.routines:
        r_name_key = b_routine.name.casefold()
        if r_name_key in routine_names_seen:
            routines_skipped += 1
            continue
        routine_names_seen.add(r_name_key)
        routines_created += 1

        valid_items = []
        for r_item in b_routine.exercises:
            resolved_slug = slug_map.get(r_item.exercise_slug, r_item.exercise_slug)
            if resolved_slug not in available_slugs:
                warnings.append(
                    f"Routine '{b_routine.name}': missing exercise slug '{resolved_slug}'"
                )
                continue
            valid_items.append((resolved_slug, r_item))

        if not dry_run:
            routine_obj = Routine(
                user_id=user.id,
                name=b_routine.name,
                description=b_routine.description,
                scheduled_weekdays_json=b_routine.scheduled_weekdays,
                is_archived=b_routine.is_archived,
            )
            for resolved_slug, r_item in valid_items:
                routine_obj.exercises.append(
                    RoutineExercise(
                        exercise_id=existing_exercises[resolved_slug].id,
                        section=r_item.section.value,
                        sort_order=r_item.sort_order,
                        target_sets=r_item.target_sets,
                        target_reps=r_item.target_reps,
                        target_duration_seconds=r_item.target_duration_seconds,
                        target_weight_kg=r_item.target_weight_kg,
                        target_rest_seconds=r_item.target_rest_seconds,
                        equipment_override=r_item.equipment_override,
                        notes=r_item.notes,
                    )
                )
            db.add(routine_obj)
            db.flush()
            existing_routines[r_name_key] = routine_obj

    # 5. Sessions & sets
    existing_ext_keys: set[tuple[str, str]] = set()
    existing_natural_keys: set[tuple[str, str]] = set()
    for sess in db.scalars(select(WorkoutSession).where(WorkoutSession.user_id == user.id)).all():
        if sess.external_source and sess.external_id:
            existing_ext_keys.add((sess.external_source, sess.external_id))
        else:
            existing_natural_keys.add((_normalize_utc_key(sess.started_at), sess.name))

    sessions_created = 0
    sessions_skipped = 0
    sets_created = 0
    for b_sess in payload.sessions:
        if b_sess.external_source and b_sess.external_id:
            ext_key = (b_sess.external_source, b_sess.external_id)
            if ext_key in existing_ext_keys:
                sessions_skipped += 1
                continue
            existing_ext_keys.add(ext_key)
        else:
            nat_key = (_normalize_utc_key(b_sess.started_at), b_sess.name)
            if nat_key in existing_natural_keys:
                sessions_skipped += 1
                continue
            existing_natural_keys.add(nat_key)

        sessions_created += 1
        valid_se = []
        for b_se in b_sess.exercises:
            resolved_slug = slug_map.get(b_se.exercise_slug, b_se.exercise_slug)
            if resolved_slug not in available_slugs:
                warnings.append(
                    f"Session '{b_sess.name}': missing exercise slug '{resolved_slug}'"
                )
                continue
            valid_se.append((resolved_slug, b_se))
            sets_created += len(b_se.sets)

        if not dry_run:
            routine_id: int | None = None
            if b_sess.routine_name:
                linked = existing_routines.get(b_sess.routine_name.casefold())
                if linked is not None:
                    routine_id = linked.id
            sess_obj = WorkoutSession(
                user_id=user.id,
                routine_id=routine_id,
                name=b_sess.name,
                started_at=b_sess.started_at,
                ended_at=b_sess.ended_at,
                paused_duration_seconds=b_sess.paused_duration_seconds,
                notes=b_sess.notes,
                external_source=b_sess.external_source,
                external_id=b_sess.external_id,
            )
            for resolved_slug, b_se in valid_se:
                se_obj = SessionExercise(
                    exercise_id=existing_exercises[resolved_slug].id,
                    routine_exercise_id=None,
                    section=b_se.section.value,
                    sort_order=b_se.sort_order,
                    notes=b_se.notes,
                )
                for b_set in b_se.sets:
                    se_obj.sets.append(
                        SessionSet(
                            set_order=b_set.set_order,
                            reps=b_set.reps,
                            reps_other_side=b_set.reps_other_side,
                            duration_seconds=b_set.duration_seconds,
                            duration_other_side=b_set.duration_other_side,
                            weight_kg=b_set.weight_kg,
                            weight_other_side=b_set.weight_other_side,
                            length_m=b_set.length_m,
                            band_assistance=b_set.band_assistance,
                            tempo=b_set.tempo,
                            rpe=b_set.rpe,
                            is_eccentric=b_set.is_eccentric,
                            is_skipped=b_set.is_skipped,
                            completed_at=b_set.completed_at,
                        )
                    )
                sess_obj.exercises.append(se_obj)
            db.add(sess_obj)

    if not dry_run:
        db.commit()

    return KinesisBackupImportReport(
        dry_run=dry_run,
        schema_version=payload.schema_version,
        equipment_profiles_created=profiles_created,
        equipment_profiles_skipped=profiles_skipped,
        exercises_created=exercises_created,
        exercises_skipped=exercises_skipped,
        media_created=media_created,
        media_skipped=media_skipped,
        relations_created=relations_created,
        relations_skipped=relations_skipped,
        routines_created=routines_created,
        routines_skipped=routines_skipped,
        sessions_created=sessions_created,
        sessions_skipped=sessions_skipped,
        sets_created=sets_created,
        warnings=warnings,
    )
