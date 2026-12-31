"""Idempotent Calistree JSON export importer (service + CLI)."""

import argparse
import json
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.seed_user import ensure_default_user
from app.db.session import create_db_engine, create_session_factory
from app.models.enums import ExerciseOrigin, MeasurementType, WorkoutSection
from app.models.exercise import Exercise
from app.models.user import User
from app.models.workout import SessionExercise, SessionSet, WorkoutSession
from app.schemas.calistree_import import (
    CalistreeExportPayload,
    CalistreeImportReport,
    CalistreeImportRequest,
    CalistreeMappedExercise,
    CalistreeSetInput,
    CalistreeUnmappedExercise,
)
from app.services.exercises import slugify

EXTERNAL_SOURCE = "calistree"


def _ms_to_utc(ms: int) -> datetime:
    return datetime.fromtimestamp(ms / 1000.0, tz=UTC)


def _infer_measurement_type(sets: list[CalistreeSetInput]) -> MeasurementType:
    if any(s.timeOS is not None for s in sets):
        return MeasurementType.HOLD_UNILATERAL
    if any(s.repsOS is not None for s in sets):
        return MeasurementType.REPS_UNILATERAL
    if any(s.time is not None for s in sets) and not any(s.reps is not None for s in sets):
        return MeasurementType.HOLD_SECONDS
    return MeasurementType.REPS


def _build_unique_placeholder_slug(base_name: str, used_slugs: set[str]) -> str:
    base = slugify(base_name)
    candidate = base
    suffix = 2
    while candidate in used_slugs:
        candidate = f"{base}-{suffix}"
        suffix += 1
    used_slugs.add(candidate)
    return candidate


def import_calistree_in_session(
    db: Session,
    user: User,
    request: CalistreeImportRequest,
) -> CalistreeImportReport:
    """Preview (dry_run=True) or apply a Calistree JSON export inside an open DB session."""
    visible_exercises = list(
        db.scalars(
            select(Exercise).where(
                or_(Exercise.owner_user_id.is_(None), Exercise.owner_user_id == user.id)
            )
        ).all()
    )

    by_slug: dict[str, Exercise] = {}
    by_name: dict[str, Exercise] = {}
    by_alias: dict[str, Exercise] = {}
    for ex in visible_exercises:
        by_slug[ex.slug] = ex
        by_name.setdefault(ex.name.casefold(), ex)
        for alias in ex.aliases_json:
            by_alias.setdefault(alias.casefold(), ex)

    used_slugs = set(db.scalars(select(Exercise.slug)).all())
    warnings: list[str] = []

    override_map: dict[str, Exercise] = {}
    for source_name, target_slug in request.exercise_mapping.items():
        target = by_slug.get(target_slug)
        if target is None:
            warnings.append(
                f"Override ignored: '{source_name}' -> unknown slug '{target_slug}'"
            )
            continue
        override_map[source_name.strip().casefold()] = target

    def _resolve(raw_name: str) -> tuple[Exercise, str] | None:
        key = raw_name.strip().casefold()
        if key in override_map:
            return override_map[key], "override"
        if key in by_name:
            return by_name[key], "name"
        if key in by_alias:
            return by_alias[key], "alias"
        folded_slug = slugify(raw_name)
        if folded_slug in by_slug:
            return by_slug[folded_slug], "slug"
        return None

    seen_external_ids = set(
        db.scalars(
            select(WorkoutSession.external_id).where(
                WorkoutSession.user_id == user.id,
                WorkoutSession.external_source == EXTERNAL_SOURCE,
                WorkoutSession.external_id.is_not(None),
            )
        ).all()
    )

    sessions_imported = 0
    sessions_skipped_duplicate = 0
    sessions_skipped_empty = 0
    empty_exercise_items_skipped = 0
    sets_imported = 0

    mapped_by_name: dict[str, CalistreeMappedExercise] = {}
    unmapped_counts: dict[str, int] = {}
    unmapped_sets: dict[str, list[CalistreeSetInput]] = {}
    placeholder_by_name: dict[str, Exercise] = {}

    for sess in request.payload.sessions:
        ext_id = str(sess.startingTime)
        if ext_id in seen_external_ids:
            sessions_skipped_duplicate += 1
            continue

        filtered_items = []
        for item in sess.sessionContent:
            if request.skip_empty_exercises and not item.recordedSets:
                empty_exercise_items_skipped += 1
                continue
            filtered_items.append(item)

        if request.skip_empty_sessions and not filtered_items:
            sessions_skipped_empty += 1
            continue

        seen_external_ids.add(ext_id)
        sessions_imported += 1

        session_obj: WorkoutSession | None = None
        if not request.dry_run:
            session_obj = WorkoutSession(
                user_id=user.id,
                routine_id=None,
                name=(sess.name or "").strip(),
                started_at=_ms_to_utc(sess.startingTime),
                ended_at=_ms_to_utc(sess.endingTime) if sess.endingTime is not None else None,
                paused_duration_seconds=max(0, int(sess.pausedDuration or 0)),
                notes=sess.notes or "",
                external_source=EXTERNAL_SOURCE,
                external_id=ext_id,
            )
            db.add(session_obj)

        for sort_idx, item in enumerate(filtered_items):
            raw_name = item.exerciseName.strip()
            name_key = raw_name.casefold()
            resolved = _resolve(raw_name)
            target_exercise: Exercise | None = None

            if resolved is not None:
                target_exercise, reason = resolved
                mapped_by_name.setdefault(
                    name_key,
                    CalistreeMappedExercise(
                        source_name=raw_name,
                        target_slug=target_exercise.slug,
                        target_name=target_exercise.name,
                        match_reason=reason,
                    ),
                )
            else:
                unmapped_counts[raw_name] = unmapped_counts.get(raw_name, 0) + 1
                unmapped_sets.setdefault(raw_name, []).extend(item.recordedSets)
                if not request.dry_run:
                    placeholder = placeholder_by_name.get(name_key)
                    if placeholder is None:
                        placeholder = Exercise(
                            slug=_build_unique_placeholder_slug(raw_name, used_slugs),
                            name=raw_name,
                            aliases_json=[],
                            movement_family=None,
                            description="",
                            form_cues_json=[],
                            measurement_type=_infer_measurement_type(item.recordedSets).value,
                            default_equipment_json=[],
                            primary_muscles_json=[],
                            secondary_muscles_json=[],
                            joints_json=[],
                            difficulty=3,
                            origin=ExerciseOrigin.IMPORTED_PLACEHOLDER.value,
                            owner_user_id=user.id,
                        )
                        db.add(placeholder)
                        db.flush()
                        placeholder_by_name[name_key] = placeholder
                        by_name[name_key] = placeholder
                        by_slug[placeholder.slug] = placeholder
                    target_exercise = placeholder

            sets_imported += len(item.recordedSets)

            if not request.dry_run and session_obj is not None and target_exercise is not None:
                se = SessionExercise(
                    exercise_id=target_exercise.id,
                    routine_exercise_id=None,
                    section=WorkoutSection.MAIN.value,
                    sort_order=sort_idx,
                    notes=item.notes or "",
                )
                for set_idx, s in enumerate(item.recordedSets, start=1):
                    completed_at = (
                        _ms_to_utc(s.activeUpdateTime)
                        if (s.activeUpdateTime is not None and not s.isSkipped)
                        else None
                    )
                    se.sets.append(
                        SessionSet(
                            set_order=set_idx,
                            reps=s.reps,
                            reps_other_side=s.repsOS,
                            duration_seconds=s.time,
                            duration_other_side=s.timeOS,
                            weight_kg=s.weight,
                            weight_other_side=s.weightOS,
                            length_m=s.length,
                            is_eccentric=s.isEccentric,
                            is_skipped=s.isSkipped,
                            completed_at=completed_at,
                        )
                    )
                session_obj.exercises.append(se)

    if not request.dry_run:
        db.commit()

    unmapped_list = [
        CalistreeUnmappedExercise(
            source_name=src_name,
            inferred_measurement_type=_infer_measurement_type(unmapped_sets[src_name]),
            session_count=count,
        )
        for src_name, count in sorted(unmapped_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]
    for u in unmapped_list:
        warnings.append(
            f"Unmapped exercise '{u.source_name}' ({u.session_count} sessions) "
            f"-> imported_placeholder ({u.inferred_measurement_type.value})"
        )

    return CalistreeImportReport(
        dry_run=request.dry_run,
        sessions_total=len(request.payload.sessions),
        sessions_imported=sessions_imported,
        sessions_skipped_duplicate=sessions_skipped_duplicate,
        sessions_skipped_empty=sessions_skipped_empty,
        exercises_mapped=len(mapped_by_name),
        placeholders_created=len(unmapped_list),
        sets_imported=sets_imported,
        empty_exercise_items_skipped=empty_exercise_items_skipped,
        mapped_exercises=sorted(mapped_by_name.values(), key=lambda m: m.source_name.casefold()),
        unmapped_exercises=unmapped_list,
        warnings=warnings,
    )


def import_calistree_file(
    file_path: Path,
    *,
    database_url: str | None = None,
    dry_run: bool = True,
    skip_empty_exercises: bool = True,
    skip_empty_sessions: bool = True,
    exercise_mapping: dict[str, str] | None = None,
) -> CalistreeImportReport:
    """Load a Calistree JSON export file and preview/apply it to the database."""
    raw = json.loads(file_path.read_text(encoding="utf-8"))
    payload = CalistreeExportPayload.model_validate(raw)
    request = CalistreeImportRequest(
        payload=payload,
        dry_run=dry_run,
        skip_empty_exercises=skip_empty_exercises,
        skip_empty_sessions=skip_empty_sessions,
        exercise_mapping=exercise_mapping or {},
    )
    cfg = get_settings()
    engine = create_db_engine(database_url or cfg.database_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            user = ensure_default_user(db, cfg)
            return import_calistree_in_session(db, user, request)
    finally:
        engine.dispose()


def main() -> None:  # pragma: no cover
    """CLI entrypoint: python -m app.services.calistree_importer <json_path> [--apply]."""
    parser = argparse.ArgumentParser(description="Import Calistree workout export JSON")
    parser.add_argument("json_path", type=Path, help="Path to calistree-sessions-export.json")
    parser.add_argument("--apply", action="store_true", help="Commit changes (default: dry-run)")
    parser.add_argument("--database-url", default=None, help="Override database URL")
    args = parser.parse_args()

    report = import_calistree_file(
        args.json_path,
        database_url=args.database_url,
        dry_run=not args.apply,
    )
    mode = "DRY-RUN" if report.dry_run else "APPLIED"
    print(
        f"[{mode}] sessions: {report.sessions_imported}/{report.sessions_total} imported "
        f"({report.sessions_skipped_duplicate} duplicates, {report.sessions_skipped_empty} empty); "
        f"sets: {report.sets_imported}; "
        f"empty items skipped: {report.empty_exercise_items_skipped}; "
        f"exercises mapped: {report.exercises_mapped}; "
        f"placeholders: {report.placeholders_created}"
    )
    for warning in report.warnings:
        print(f"  WARN: {warning}")


if __name__ == "__main__":  # pragma: no cover
    main()
