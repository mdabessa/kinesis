import { useCallback, useEffect, useState } from "react";
import {
  createSession,
  fetchHealth,
  fetchRoutines,
  fetchSessions,
  type HealthResponse,
  type RoutineSummary,
  type SessionRead,
  type SessionSummary,
} from "./api/client";
import {
  DatabaseIcon,
  ExercisesIcon,
  HistoryIcon,
  RoutinesIcon,
} from "./components/Icons";
import { AppShell, Button } from "./components/ui";
import { HomeView } from "./features/home/HomeView";
import { SectionPlaceholder } from "./features/placeholders/SectionPlaceholder";
import { ActiveWorkoutShell } from "./features/player/ActiveWorkoutShell";
import { useAppRoute } from "./hooks/useAppRoute";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { computeSessionElapsedSeconds } from "./utils/format";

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

export function App() {
  const { route, activeTab, navigate, minimizePlayer } = useAppRoute();
  const isOnline = useOnlineStatus();

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [routines, setRoutines] = useState<RoutineSummary[]>([]);
  const [completedSessions, setCompletedSessions] = useState<SessionSummary[]>([]);
  const [activeSession, setActiveSession] = useState<SessionSummary | null>(null);
  const [activeSessionDetail, setActiveSessionDetail] = useState<SessionRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingSession, setStartingSession] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [healthRes, routinesRes, completedRes, activeRes] = await Promise.all([
        fetchHealth(),
        fetchRoutines({ include_archived: false }),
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
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!activeSession) return;
    setNowMs(Date.now());
    const timerId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [activeSession]);

  const handleStartRoutine = useCallback(
    async (routine: RoutineSummary) => {
      setStartingSession(true);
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

  const elapsedSeconds = activeSession
    ? computeSessionElapsedSeconds(
        activeSession.started_at,
        activeSession.paused_duration_seconds,
        nowMs,
      )
    : 0;

  if (route === "player" && activeSession) {
    return (
      <ActiveWorkoutShell
        session={activeSession}
        sessionDetail={activeSessionDetail}
        elapsedSeconds={elapsedSeconds}
        isOnline={isOnline}
        onMinimize={minimizePlayer}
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
        onExpand: () => navigate("player"),
      }
    : null;

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={(tab) => navigate(tab)}
      isOnline={isOnline}
      activeSession={miniBarProps}
    >
      {route === "routines" ? (
        <SectionPlaceholder
          title="Routines"
          subtitle="Structured templates & weekly schedules"
          taskId="T-015"
          description="Build warm-up, main, and cooldown sections with weekday tags, rest targets, and zero-keyboard numeric steppers."
          icon={<RoutinesIcon className="h-5 w-5" />}
        />
      ) : route === "exercises" ? (
        <SectionPlaceholder
          title="Exercises"
          subtitle="Calisthenics catalog & progressions"
          taskId="T-014"
          description="Search UTF-8 names and aliases, filter by movement family or equipment, and browse progressions and custom exercises."
          icon={<ExercisesIcon className="h-5 w-5" />}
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
          routines={routines}
          completedSessions={completedSessions}
          activeSession={activeSession}
          health={health}
          loading={loading}
          error={error}
          startingSession={startingSession}
          onRetry={() => void loadDashboard()}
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
