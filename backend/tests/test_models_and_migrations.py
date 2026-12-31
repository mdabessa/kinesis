"""Tests for core ORM models, constraints, default user seed, and Alembic migrations."""

from datetime import UTC, datetime
from pathlib import Path

import pytest
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError

from alembic import command
from alembic.config import Config
from app.core.config import Settings
from app.db.seed_user import ensure_default_user, seed_default_user
from app.db.session import create_db_engine, create_session_factory
from app.models import (
    EquipmentProfile,
    Exercise,
    ExerciseMedia,
    ExerciseOrigin,
    ExerciseRelation,
    MeasurementType,
    MediaType,
    RelationType,
    Routine,
    RoutineExercise,
    SessionExercise,
    SessionSet,
    User,
    WorkoutSection,
    WorkoutSession,
)

EXPECTED_TABLES = {
    "users",
    "exercises",
    "exercise_media",
    "exercise_relations",
    "equipment_profiles",
    "routines",
    "routine_exercises",
    "sessions",
    "session_exercises",
    "session_sets",
}


def _alembic_config(db_url: str) -> Config:
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def test_alembic_upgrade_downgrade_reupgrade(tmp_path: Path) -> None:
    db_url = f"sqlite:///{tmp_path / 'migrate.db'}"
    cfg = _alembic_config(db_url)

    command.upgrade(cfg, "head")
    engine = create_db_engine(db_url)
    try:
        tables = set(inspect(engine).get_table_names())
        assert EXPECTED_TABLES.issubset(tables)
    finally:
        engine.dispose()

    command.downgrade(cfg, "base")
    engine = create_db_engine(db_url)
    try:
        tables = set(inspect(engine).get_table_names())
        assert EXPECTED_TABLES.isdisjoint(tables)
    finally:
        engine.dispose()

    command.upgrade(cfg, "head")
    engine = create_db_engine(db_url)
    try:
        tables = set(inspect(engine).get_table_names())
        assert EXPECTED_TABLES.issubset(tables)
    finally:
        engine.dispose()


def test_default_user_seed_idempotent(tmp_path: Path) -> None:
    db_url = f"sqlite:///{tmp_path / 'seed.db'}"
    command.upgrade(_alembic_config(db_url), "head")

    settings = Settings(
        database_url=db_url,
        default_user_email="me@kinesis.test",
        default_user_name="Matheus",
    )
    first = seed_default_user(settings=settings)
    second = seed_default_user(settings=settings)
    assert first.id == second.id
    assert second.email == "me@kinesis.test"
    assert second.display_name == "Matheus"

    engine = create_db_engine(db_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            again = ensure_default_user(db, settings)
            assert again.id == first.id
            users = db.scalars(select(User)).all()
            assert len(users) == 1
    finally:
        engine.dispose()


def test_sqlite_foreign_keys_and_constraints(tmp_path: Path) -> None:
    db_url = f"sqlite:///{tmp_path / 'constraints.db'}"
    command.upgrade(_alembic_config(db_url), "head")

    engine = create_db_engine(db_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            # Invalid FK raises IntegrityError when PRAGMA foreign_keys=ON
            db.add(Routine(user_id=9999, name="Ghost Routine"))
            with pytest.raises(IntegrityError):
                db.commit()
            db.rollback()

            user = ensure_default_user(db, Settings(database_url=db_url))

            # Difficulty out of range [1..10]
            db.add(Exercise(slug="too-hard", name="Impossible Move", difficulty=11))
            with pytest.raises(IntegrityError):
                db.commit()
            db.rollback()

            ex1 = Exercise(slug="pushup", name="Pushup", difficulty=2)
            ex2 = Exercise(slug="diamond-pushup", name="Diamond Pushup", difficulty=3)
            db.add_all([ex1, ex2])
            db.commit()

            # Self-loop forbidden
            db.add(
                ExerciseRelation(
                    from_exercise_id=ex1.id,
                    to_exercise_id=ex1.id,
                    relation_type=RelationType.PROGRESSION.value,
                )
            )
            with pytest.raises(IntegrityError):
                db.commit()
            db.rollback()

            # Valid edge + duplicate edge forbidden
            db.add(
                ExerciseRelation(
                    from_exercise_id=ex1.id,
                    to_exercise_id=ex2.id,
                    relation_type=RelationType.PROGRESSION.value,
                )
            )
            db.commit()
            db.add(
                ExerciseRelation(
                    from_exercise_id=ex1.id,
                    to_exercise_id=ex2.id,
                    relation_type=RelationType.PROGRESSION.value,
                )
            )
            with pytest.raises(IntegrityError):
                db.commit()
            db.rollback()

            # Duplicate external session forbidden; multiple ad-hoc NULL sessions allowed
            db.add(
                WorkoutSession(
                    user_id=user.id,
                    name="Imported 1",
                    external_source="calistree",
                    external_id="1700000000000",
                )
            )
            db.commit()
            db.add(
                WorkoutSession(
                    user_id=user.id,
                    name="Imported Duplicate",
                    external_source="calistree",
                    external_id="1700000000000",
                )
            )
            with pytest.raises(IntegrityError):
                db.commit()
            db.rollback()

            db.add_all(
                [
                    WorkoutSession(user_id=user.id, name="Ad-hoc 1"),
                    WorkoutSession(user_id=user.id, name="Ad-hoc 2"),
                ]
            )
            db.commit()
            assert len(db.scalars(select(WorkoutSession)).all()) == 3
    finally:
        engine.dispose()


def test_full_domain_roundtrip_and_routine_delete_preserves_history(tmp_path: Path) -> None:
    db_url = f"sqlite:///{tmp_path / 'domain.db'}"
    command.upgrade(_alembic_config(db_url), "head")

    engine = create_db_engine(db_url)
    session_factory = create_session_factory(engine)
    try:
        with session_factory() as db:
            user = ensure_default_user(db, Settings(database_url=db_url))

            profile = EquipmentProfile(
                user_id=user.id,
                name="Home",
                equipment_json=["floor", "parallettes", "pullup_bar"],
                is_default=True,
            )
            ex_base = Exercise(
                slug="archer-pushup",
                name="Archer Pushup",
                aliases_json=["Archer push-up"],
                movement_family="push",
                measurement_type=MeasurementType.REPS_UNILATERAL.value,
                default_equipment_json=["floor"],
                primary_muscles_json=["chest", "triceps"],
                secondary_muscles_json=["front_delts"],
                joints_json=["shoulders", "elbows", "wrists"],
                difficulty=5,
                origin=ExerciseOrigin.SYSTEM.value,
            )
            ex_pt = Exercise(
                slug="parallettes-flexao-ampla-declinad",
                name="Parallettes Flexão Pegada Ampla Declinad",
                movement_family="push",
                measurement_type=MeasurementType.REPS.value,
                default_equipment_json=["parallettes"],
                difficulty=4,
                origin=ExerciseOrigin.IMPORTED_PLACEHOLDER.value,
                owner_user_id=user.id,
            )
            db.add_all([profile, ex_base, ex_pt])
            db.flush()

            db.add(
                ExerciseMedia(
                    exercise_id=ex_base.id,
                    media_type=MediaType.YOUTUBE_REF.value,
                    url_or_path="https://example.invalid/demo",
                    license="reference",
                    publishable=False,
                    sort_order=0,
                )
            )
            db.add(
                ExerciseRelation(
                    from_exercise_id=ex_pt.id,
                    to_exercise_id=ex_base.id,
                    relation_type=RelationType.PROGRESSION.value,
                )
            )

            routine = Routine(
                user_id=user.id,
                name="Push & Skills",
                scheduled_weekdays_json=[0, 3],
            )
            db.add(routine)
            db.flush()

            routine_ex = RoutineExercise(
                routine_id=routine.id,
                exercise_id=ex_base.id,
                section=WorkoutSection.MAIN.value,
                sort_order=0,
                target_sets=3,
                target_reps=11,
                target_rest_seconds=105,
                equipment_override="parallettes",
            )
            db.add(routine_ex)
            db.flush()

            started = datetime(2026, 12, 30, 12, 0, tzinfo=UTC)
            session = WorkoutSession(
                user_id=user.id,
                routine_id=routine.id,
                name="Push & Skills",
                started_at=started,
                paused_duration_seconds=120,
            )
            db.add(session)
            db.flush()

            sess_ex = SessionExercise(
                session_id=session.id,
                exercise_id=ex_base.id,
                routine_exercise_id=routine_ex.id,
                section=WorkoutSection.MAIN.value,
                sort_order=0,
            )
            db.add(sess_ex)
            db.flush()

            db.add(
                SessionSet(
                    session_exercise_id=sess_ex.id,
                    set_order=1,
                    reps=11,
                    reps_other_side=11,
                    duration_seconds=28.268,
                    weight_kg=12.0,
                    length_m=0.47,
                    is_eccentric=True,
                    is_skipped=False,
                    completed_at=started,
                )
            )
            db.commit()

            session_id = session.id
            sess_ex_id = sess_ex.id

            # Deleting routine must preserve session history with NULL links
            db.delete(routine)
            db.commit()
            db.expire_all()

            reloaded_session = db.get(WorkoutSession, session_id)
            assert reloaded_session is not None
            assert reloaded_session.routine_id is None

            reloaded_ex = db.get(SessionExercise, sess_ex_id)
            assert reloaded_ex is not None
            assert reloaded_ex.routine_exercise_id is None
            assert len(reloaded_ex.sets) == 1
            saved_set = reloaded_ex.sets[0]
            assert saved_set.reps_other_side == 11
            assert saved_set.duration_seconds == pytest.approx(28.268)
            assert saved_set.weight_kg == pytest.approx(12.0)
            assert saved_set.length_m == pytest.approx(0.47)
            assert saved_set.is_eccentric is True
    finally:
        engine.dispose()


def test_file_sqlite_pragmas_tuned_for_production(tmp_path: Path) -> None:
    db_url = f"sqlite:///{tmp_path / 'pragmas.db'}"
    engine = create_db_engine(db_url)
    try:
        with engine.connect() as conn:
            journal_mode = conn.execute(text("PRAGMA journal_mode;")).scalar_one()
            foreign_keys = conn.execute(text("PRAGMA foreign_keys;")).scalar_one()
            busy_timeout = conn.execute(text("PRAGMA busy_timeout;")).scalar_one()
            cache_size = conn.execute(text("PRAGMA cache_size;")).scalar_one()
        assert str(journal_mode).lower() == "wal"
        assert foreign_keys == 1
        assert busy_timeout == 5000
        assert cache_size == -4000
    finally:
        engine.dispose()
