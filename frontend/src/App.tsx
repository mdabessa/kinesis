import { useCallback, useEffect, useRef, useState } from "react";
import {
  createSession,
  duplicateRoutine,
  fetchAllExercises,
  fetchHealth,
  fetchRoutines,
  fetchSession,
  fetchSessions,
  updateRoutine,
  type ExerciseRead,
  type ExerciseSummary,
  type HealthResponse,
  type RoutineRead,
  type RoutineSummary,
  type SessionRead,
  type SessionSummary,
} from "./api/client";
import { DatabaseIcon, HistoryIcon } from "./components/Icons";
import { AppShell, Button } from "./components/ui";
import { ExerciseDetailView } from "./features/exercises/ExerciseDetailView";
import { ExerciseLibraryView } from "./features/exercises/ExerciseLibraryView";
import { HomeView } from "./features/home/HomeView";
import { SectionPlaceholder } from "./features/placeholders/SectionPlaceholder";
import { ActiveWorkoutPlayer } from "./features/player/ActiveWorkoutPlayer";
import { RoutineEditorView } from "./features/routines/RoutineEditorView";
import { RoutinesListView } from "./features/routines/RoutinesListView";
import { useAppRoute } from "./hooks/useAppRoute";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { useWakeLock } from "./hooks/useWakeLock";
import { useWallClockCountdown } from "./hooks/useWallClockTimers";
import { computeSessionElapsedSeconds } from "./utils/format";
import { triggerTimerAlert } from "./utils/timerAlerts";

function toSessionSummary(detail: SessionRead): SessionSummary {
  return {
    id: detail.id,
    routine_id: detail.routine_id,
    name: detail.name,
    started_at: detail.started_at,
    ended_at: detail.ended_at,
    paused_duration_seconds: detail.paused_duration_seconds,
    active_duration_seconds: detail.active_duration_seconds,
    notes: detail.notes,
    exercise_count: detail.exercise_count,
    total_sets: detail.total_sets,
    completed_sets: detail.completed_sets,
    is_completed: detail.is_completed,
  };
}

function toExerciseSummary(detail: ExerciseRead): ExerciseSummary {
  return {
    id: detail.id,
    slug: detail.slug,
    name: detail.name,
    aliases: detail.aliases,
    movement_family: detail.movement_family,
    measurement_type: detail.measurement_type,
    default_equipment: detail.default_equipment,
    difficulty: detail.difficulty,
    origin: detail.origin,
    owner_user_id: detail.owner_user_id,
  };
}

function toRoutineSummary(detail: RoutineRead): RoutineSummary {
  return {
    id: detail.id,
    name: detail.name,
    description: detail.description,
    scheduled_weekdays: detail.scheduled_weekdays,
    is_archived: detail.is_archived,
    exercise_count: detail.exercise_count,
    section_counts: detail.section_counts,
    created_at: detail.created_at,
    updated_at: detail.updated_at,
  };
}

function sortExercises(items: ExerciseSummary[]): ExerciseSummary[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

function upsertRoutine(list: RoutineSummary[], summary: RoutineSummary): RoutineSummary[] {
  const exists = list.some((r) => r.id === summary.id);
  const next = exists ? list.map((r) => (r.id === summary.id ? summary : r)) : [...list, summary];
  return next.sort((a, b) => a.name.localeCompare(b.name));
}

export function App() {
  const {
    route,
    exerciseId,
    routineId,
    activeTab,
    navigate,
    navigateToExercise,
    navigateToNewRoutine,
    navigateToRoutine,
    minimizePlayer,
  } = useAppRoute();
  const isOnline = useOnlineStatus();

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [routines, setRoutines] = useState<RoutineSummary[]>([]);
  const [includeArchivedRoutines, setIncludeArchivedRoutines] = useState(false);
  const [completedSessions, setCompletedSessions] = useState<SessionSummary[]>([]);
  const [activeSession, setActiveSession] = useState<SessionSummary | null>(null);
  const [activeSessionDetail, setActiveSessionDetail] = useState<SessionRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingSession, setStartingSession] = useState(false);
  const [startingRoutineId, setStartingRoutineId] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const restTimer = useWallClockCountdown({
    onComplete: () => triggerTimerAlert({ sound: soundEnabledRef.current, vibrate: true }),
  });
  const wakeLock = useWakeLock(Boolean(activeSession) || restTimer.status === "running");

  const [exercises, setExercises] = useState<ExerciseSummary[]>([]);
  const [exercisesLoaded, setExercisesLoaded] = useState(false);
  const [exercisesLoading, setExercisesLoading] = useState(false);
  const [exercisesError, setExercisesError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (withArchived: boolean = includeArchivedRoutines) => {
      setLoading(true);
      setError(null);
      try {
        const [healthRes, routinesRes, completedRes, activeRes] = await Promise.all([
          fetchHealth(),
          fetchRoutines({ include_archived: withArchived }),
          fetchSessions({ status: "completed", limit: 30 }),
          fetchSessions({ status: "active", limit: 1 }),
        ]);
        setHealth(healthRes);
        setRoutines(routinesRes.items);
        setCompletedSessions(completedRes.items);
        const live = activeRes.items[0] ?? null;
        setActiveSession(live);
        if (!live) {
          setActiveSessionDetail(null);
        }
        setNowMs(Date.now());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to reach API");
      } finally {
        setLoading(false);
      }
    },
    [includeArchivedRoutines],
  );

  const loadRoutinesOnly = useCallback(async (withArchived: boolean) => {
    setError(null);
    try {
      const routinesRes = await fetchRoutines({ include_archived: withArchived });
      setRoutines(routinesRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load routines");
    }
  }, []);

  const loadExercises = useCallback(async () => {
    setExercisesLoading(true);
    setExercisesError(null);
    try {
      const items = await fetchAllExercises();
      setExercises(sortExercises(items));
      setExercisesLoaded(true);
    } catch (err) {
      setExercisesError(err instanceof Error ? err.message : "Unable to load exercises");
    } finally {
      setExercisesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (
      (route === "exercises" ||
        route === "routine_new" ||
        route === "routine_detail" ||
        route === "player") &&
      !exercisesLoaded &&
      !exercisesLoading
    ) {
      void loadExercises();
    }
  }, [route, exercisesLoaded, exercisesLoading, loadExercises]);

  useEffect(() => {
    if (!activeSession) return;
    if (activeSessionDetail?.id === activeSession.id) return;
    let cancelled = false;
    fetchSession(activeSession.id)
      .then((detail) => {
        if (!cancelled) {
          setActiveSessionDetail(detail);
        }
      })
      .catch(() => {
        // Keep summary intact; user can retry or stay offline
      });
    return () => {
      cancelled = true;
    };
  }, [activeSession, activeSessionDetail?.id]);

  useEffect(() => {
    if (!activeSession) return;
    setNowMs(Date.now());
    const timerId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [activeSession]);

  const handleToggleIncludeArchived = useCallback(
    (next: boolean) => {
      setIncludeArchivedRoutines(next);
      if (next) {
        void loadRoutinesOnly(true);
      }
    },
    [loadRoutinesOnly],
  );

  const handleStartRoutine = useCallback(
    async (routine: RoutineSummary) => {
      setStartingSession(true);
      setStartingRoutineId(routine.id);
      setError(null);
      try {
        const created = await createSession({
          routine_id: routine.id,
          name: routine.name,
          prefill_sets: true,
        });
        setActiveSessionDetail(created);
        setActiveSession(toSessionSummary(created));
        setNowMs(Date.now());
        navigate("player");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to start session");
      } finally {
        setStartingSession(false);
        setStartingRoutineId(null);
      }
    },
    [navigate],
  );

  const handleStartAdHoc = useCallback(async () => {
    setStartingSession(true);
    setError(null);
    try {
      const created = await createSession({
        name: "Ad-hoc Session",
        prefill_sets: false,
      });
      setActiveSessionDetail(created);
      setActiveSession(toSessionSummary(created));
      setNowMs(Date.now());
      navigate("player");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start session");
    } finally {
      setStartingSession(false);
    }
  }, [navigate]);

  const handleDuplicateRoutine = useCallback(async (routine: RoutineSummary) => {
    const copy = await duplicateRoutine(routine.id);
    setRoutines((prev) => upsertRoutine(prev, toRoutineSummary(copy)));
  }, []);

  const handleToggleArchiveRoutine = useCallback(async (routine: RoutineSummary) => {
    const updated = await updateRoutine(routine.id, { is_archived: !routine.is_archived });
    setRoutines((prev) => upsertRoutine(prev, toRoutineSummary(updated)));
  }, []);

  const handleRoutineSaved = useCallback(
    (saved: RoutineRead) => {
      setRoutines((prev) => upsertRoutine(prev, toRoutineSummary(saved)));
      navigate("routines");
    },
    [navigate],
  );

  const handleRoutineDuplicated = useCallback(
    (copy: RoutineRead) => {
      setRoutines((prev) => upsertRoutine(prev, toRoutineSummary(copy)));
      navigateToRoutine(copy.id);
    },
    [navigateToRoutine],
  );

  const handleRoutineDeleted = useCallback(
    (deletedId: number) => {
      setRoutines((prev) => prev.filter((r) => r.id !== deletedId));
      navigate("routines");
    },
    [navigate],
  );

  const handleExerciseCreated = useCallback((created: ExerciseRead) => {
    setExercises((prev) => sortExercises([...prev, toExerciseSummary(created)]));
    setExercisesLoaded(true);
  }, []);

  const handleExerciseUpdated = useCallback((updated: ExerciseRead) => {
    const summary = toExerciseSummary(updated);
    setExercises((prev) => {
      const exists = prev.some((item) => item.id === summary.id);
      if (!exists) return prev;
      return sortExercises(prev.map((item) => (item.id === summary.id ? summary : item)));
    });
  }, []);

  const handleExerciseDeleted = useCallback(
    (deletedId: number) => {
      setExercises((prev) => prev.filter((item) => item.id !== deletedId));
      navigate("exercises");
    },
    [navigate],
  );

  const elapsedSeconds = activeSession
    ? computeSessionElapsedSeconds(
        activeSession.started_at,
        activeSession.paused_duration_seconds,
        nowMs,
      )
    : 0;

  const handleSessionChange = useCallback((updated: SessionRead) => {
    setActiveSessionDetail(updated);
    setActiveSession(toSessionSummary(updated));
  }, []);

  const handleSessionCompleted = useCallback(
    (completed: SessionRead) => {
      restTimer.skip();
      setActiveSession(null);
      setActiveSessionDetail(null);
      setCompletedSessions((prev) => [toSessionSummary(completed), ...prev]);
      navigate("home");
    },
    [navigate, restTimer],
  );

  const handleSessionDiscarded = useCallback(() => {
    restTimer.skip();
    setActiveSession(null);
    setActiveSessionDetail(null);
    navigate("home");
  }, [navigate, restTimer]);

  if (route === "player" && activeSession) {
    return (
      <ActiveWorkoutPlayer
        session={activeSession}
        sessionDetail={activeSessionDetail}
        exercises={exercises}
        elapsedSeconds={elapsedSeconds}
        isOnline={isOnline}
        restTimer={restTimer}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((prev) => !prev)}
        wakeLockActive={wakeLock.locked}
        onMinimize={minimizePlayer}
        onSessionChange={handleSessionChange}
        onSessionCompleted={handleSessionCompleted}
        onSessionDiscarded={handleSessionDiscarded}
      />
    );
  }

  const currentExerciseName =
    activeSessionDetail?.exercises.find((item) =>
      item.sets.some((s) => s.completed_at === null && !s.is_skipped),
    )?.exercise.name ??
    activeSessionDetail?.exercises[0]?.exercise.name ??
    null;

  const miniBarProps = activeSession
    ? {
        sessionTitle: activeSession.name,
        currentExercise: currentExerciseName,
        elapsedSeconds,
        restRemainingSeconds:
          restTimer.status === "running" || restTimer.status === "paused"
            ? restTimer.remainingSeconds
            : null,
        onExpand: () => navigate("player"),
      }
    : null;

  const activeRoutines = routines.filter((r) => !r.is_archived);

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={(tab) => navigate(tab)}
      isOnline={isOnline}
      activeSession={miniBarProps}
    >
      {route === "routines" ? (
        <RoutinesListView
          routines={routines}
          includeArchived={includeArchivedRoutines}
          loading={loading}
          error={error}
          startingRoutineId={startingRoutineId}
          onToggleIncludeArchived={handleToggleIncludeArchived}
          onRetry={() => void loadRoutinesOnly(includeArchivedRoutines)}
          onCreateNew={navigateToNewRoutine}
          onOpenRoutine={navigateToRoutine}
          onStartRoutine={(routine) => void handleStartRoutine(routine)}
          onDuplicateRoutine={handleDuplicateRoutine}
          onToggleArchiveRoutine={handleToggleArchiveRoutine}
        />
      ) : route === "routine_new" ? (
        <RoutineEditorView
          routineId={null}
          exercises={exercises}
          onBack={() => navigate("routines")}
          onSaved={handleRoutineSaved}
          onDuplicated={handleRoutineDuplicated}
          onDeleted={handleRoutineDeleted}
          onStartRoutine={(routine) => void handleStartRoutine(routine)}
        />
      ) : route === "routine_detail" && routineId !== null ? (
        <RoutineEditorView
          routineId={routineId}
          exercises={exercises}
          onBack={() => navigate("routines")}
          onSaved={handleRoutineSaved}
          onDuplicated={handleRoutineDuplicated}
          onDeleted={handleRoutineDeleted}
          onStartRoutine={(routine) => void handleStartRoutine(routine)}
        />
      ) : route === "exercises" ? (
        <ExerciseLibraryView
          exercises={exercises}
          loading={exercisesLoading}
          error={exercisesError}
          onRetry={() => void loadExercises()}
          onSelectExercise={navigateToExercise}
          onExerciseCreated={handleExerciseCreated}
        />
      ) : route === "exercise_detail" && exerciseId !== null ? (
        <ExerciseDetailView
          exerciseId={exerciseId}
          onBack={() => navigate("exercises")}
          onSelectExercise={navigateToExercise}
          onOpenHistory={() => navigate("history")}
          onExerciseUpdated={handleExerciseUpdated}
          onExerciseDeleted={handleExerciseDeleted}
        />
      ) : route === "history" ? (
        <SectionPlaceholder
          title="History"
          subtitle="Session log & progress trends"
          taskId="T-019"
          description="Review completed sessions, PR badges, and per-exercise reps, hold, and weight progression charts."
          icon={<HistoryIcon className="h-5 w-5" />}
          headerAction={
            <Button variant="secondary" size="md" onClick={() => navigate("data")}>
              <DatabaseIcon className="h-4 w-4" />
              Data / Import
            </Button>
          }
        />
      ) : route === "data" ? (
        <SectionPlaceholder
          title="Data & Import"
          subtitle="Calistree import & Kinesis backups"
          taskId="T-020"
          description="Preview and import Calistree JSON exports with unmapped warnings, or export and restore full Kinesis backups."
          icon={<DatabaseIcon className="h-5 w-5" />}
          headerAction={
            <Button variant="secondary" size="md" onClick={() => navigate("history")}>
              Back to History
            </Button>
          }
        />
      ) : (
        <HomeView
          routines={activeRoutines}
          completedSessions={completedSessions}
          activeSession={activeSession}
          health={health}
          loading={loading}
          error={error}
          startingSession={startingSession}
          onRetry={() => void loadDashboard(includeArchivedRoutines)}
          onStartRoutine={(routine) => void handleStartRoutine(routine)}
          onStartAdHoc={() => void handleStartAdHoc()}
          onResumeActive={() => navigate("player")}
          onOpenRoutines={() => navigate("routines")}
          onOpenHistory={() => navigate("history")}
        />
      )}
    </AppShell>
  );
}

export default App;
