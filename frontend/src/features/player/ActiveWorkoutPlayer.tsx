import { useEffect, useRef, useState } from "react";
import {
  addSessionExercise,
  addSessionSet,
  completeSession,
  deleteSession,
  deleteSessionSet,
  fetchLastPerformed,
  updateSession,
  updateSessionExercise,
  updateSessionSet,
  type ExerciseSummary,
  type SessionExerciseRead,
  type SessionRead,
  type SessionSetRead,
  type SessionSetUpdate,
  type SessionSummary,
} from "../../api/client";
import {
  ChevronDownIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  SwapIcon,
  WifiOffIcon,
} from "../../components/Icons";
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  SetRow,
  TimerBar,
} from "../../components/ui";
import {
  useWallClockCountdown,
  useWallClockStopwatch,
  type RestTimerController,
} from "../../hooks/useWallClockTimers";
import { formatElapsed } from "../../utils/format";
import {
  buildDefaultSetsForExtraExercise,
  buildNextSetPayload,
  formatLastPerformedSummary,
  isRepMeasurement,
  isUnilateralMeasurement,
} from "../../utils/sessionFormat";
import { triggerTimerAlert } from "../../utils/timerAlerts";
import { ExercisePickerSheet } from "../routines/ExercisePickerSheet";
import { ProgressionSwapSheet } from "./ProgressionSwapSheet";
import { SetModifierSheet } from "./SetModifierSheet";

export interface ActiveWorkoutPlayerProps {
  session: SessionSummary;
  sessionDetail: SessionRead | null;
  exercises: readonly ExerciseSummary[];
  elapsedSeconds: number;
  isOnline: boolean;
  restTimer?: RestTimerController;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  wakeLockActive?: boolean;
  onMinimize: () => void;
  onSessionChange: (updated: SessionRead) => void;
  onSessionCompleted: (completed: SessionRead) => void;
  onSessionDiscarded: () => void;
}

function recomputeSessionCounts(detail: SessionRead): SessionRead {
  const totalSets = detail.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
  const completedSets = detail.exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.completed_at !== null).length,
    0,
  );
  return {
    ...detail,
    exercise_count: detail.exercises.length,
    total_sets: totalSets,
    completed_sets: completedSets,
  };
}

export function ActiveWorkoutPlayer({
  session,
  sessionDetail,
  exercises,
  elapsedSeconds,
  isOnline,
  restTimer: externalRestTimer,
  soundEnabled: externalSoundEnabled,
  onToggleSound: externalOnToggleSound,
  wakeLockActive = false,
  onMinimize,
  onSessionChange,
  onSessionCompleted,
  onSessionDiscarded,
}: ActiveWorkoutPlayerProps) {
  const [internalSoundEnabled, setInternalSoundEnabled] = useState(true);
  const soundEnabled = externalSoundEnabled ?? internalSoundEnabled;
  const soundRef = useRef(soundEnabled);
  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);
  const handleToggleSound =
    externalOnToggleSound ?? (() => setInternalSoundEnabled((prev) => !prev));

  const internalRestTimer = useWallClockCountdown({
    onComplete: () => triggerTimerAlert({ sound: soundRef.current, vibrate: true }),
  });
  const restTimer = externalRestTimer ?? internalRestTimer;
  const stopwatch = useWallClockStopwatch();

  const [focusedIndex, setFocusedIndex] = useState(0);
  const [editingSet, setEditingSet] = useState<SessionSetRead | null>(null);
  const [swapOpen, setSwapOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [finishNotes, setFinishNotes] = useState(session.notes);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [paused, setPaused] = useState(false);
  const pausedAtMsRef = useRef<number | null>(null);
  const [lastPerformedMap, setLastPerformedMap] = useState<Record<number, string | null>>({});

  const sessionExercises = sessionDetail?.exercises ?? [];
  const safeIndex =
    sessionExercises.length > 0 ? Math.min(focusedIndex, sessionExercises.length - 1) : 0;
  const focusedExercise: SessionExerciseRead | null = sessionExercises[safeIndex] ?? null;

  useEffect(() => {
    setFinishNotes(sessionDetail?.notes ?? session.notes);
  }, [session.id, session.notes, sessionDetail?.notes]);

  useEffect(() => {
    if (!focusedExercise) return;
    const exId = focusedExercise.exercise_id;
    if (exId in lastPerformedMap) return;

    let cancelled = false;
    fetchLastPerformed(exId, session.id)
      .then((res) => {
        if (cancelled) return;
        const summary = res.entry
          ? formatLastPerformedSummary(res.entry, focusedExercise.exercise.measurement_type)
          : null;
        setLastPerformedMap((prev) => ({ ...prev, [exId]: summary }));
      })
      .catch(() => {
        if (cancelled) return;
        setLastPerformedMap((prev) => ({ ...prev, [exId]: null }));
      });
    return () => {
      cancelled = true;
    };
  }, [focusedExercise, lastPerformedMap, session.id]);

  const mutateExerciseSets = (
    sessionExerciseId: number,
    updater: (sets: SessionSetRead[]) => SessionSetRead[],
  ) => {
    if (!sessionDetail) return;
    const updated: SessionRead = {
      ...sessionDetail,
      exercises: sessionDetail.exercises.map((item) =>
        item.id === sessionExerciseId ? { ...item, sets: updater(item.sets) } : item,
      ),
    };
    onSessionChange(recomputeSessionCounts(updated));
  };

  const handleToggleSetComplete = async (
    se: SessionExerciseRead,
    targetSet: SessionSetRead,
  ) => {
    const nextCompletedAt = targetSet.completed_at ? null : new Date().toISOString();
    setMutating(true);
    setError(null);
    try {
      const updatedSet = await updateSessionSet(session.id, se.id, targetSet.id, {
        completed_at: nextCompletedAt,
      });
      mutateExerciseSets(se.id, (sets) =>
        sets.map((s) => (s.id === updatedSet.id ? updatedSet : s)),
      );
      if (nextCompletedAt !== null) {
        const defaultRest = isRepMeasurement(se.exercise.measurement_type) ? 90 : 60;
        restTimer.start(defaultRest);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update set.");
    } finally {
      setMutating(false);
    }
  };

  const handleLogHoldSeconds = async (seconds: number) => {
    if (!focusedExercise || focusedExercise.sets.length === 0) return;
    const targetSet =
      focusedExercise.sets.find((s) => s.completed_at === null && !s.is_skipped) ??
      focusedExercise.sets[focusedExercise.sets.length - 1]!;
    const unilateral = isUnilateralMeasurement(focusedExercise.exercise.measurement_type);

    setMutating(true);
    setError(null);
    try {
      const updatedSet = await updateSessionSet(session.id, focusedExercise.id, targetSet.id, {
        duration_seconds: seconds,
        ...(unilateral ? { duration_other_side: seconds } : {}),
        completed_at: new Date().toISOString(),
      });
      mutateExerciseSets(focusedExercise.id, (sets) =>
        sets.map((s) => (s.id === updatedSet.id ? updatedSet : s)),
      );
      stopwatch.reset();
      restTimer.start(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to log hold time.");
    } finally {
      setMutating(false);
    }
  };

  const handleSaveSet = async (setId: number, patch: SessionSetUpdate) => {
    if (!focusedExercise) return;
    const updatedSet = await updateSessionSet(session.id, focusedExercise.id, setId, patch);
    mutateExerciseSets(focusedExercise.id, (sets) =>
      sets.map((s) => (s.id === updatedSet.id ? updatedSet : s)),
    );
  };

  const handleDeleteSet = async (setId: number) => {
    if (!focusedExercise) return;
    await deleteSessionSet(session.id, focusedExercise.id, setId);
    mutateExerciseSets(focusedExercise.id, (sets) => sets.filter((s) => s.id !== setId));
  };

  const handleAddSet = async () => {
    if (!focusedExercise) return;
    setMutating(true);
    setError(null);
    try {
      const payload = buildNextSetPayload(focusedExercise.sets, focusedExercise.exercise);
      const created = await addSessionSet(session.id, focusedExercise.id, payload);
      mutateExerciseSets(focusedExercise.id, (sets) => [...sets, created]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add set.");
    } finally {
      setMutating(false);
    }
  };

  const handleSwapExercise = async (target: ExerciseSummary) => {
    if (!focusedExercise || !sessionDetail) return;
    setError(null);
    const updatedSe = await updateSessionExercise(session.id, focusedExercise.id, {
      exercise_id: target.id,
    });
    const updated: SessionRead = {
      ...sessionDetail,
      exercises: sessionDetail.exercises.map((item) =>
        item.id === updatedSe.id ? updatedSe : item,
      ),
    };
    onSessionChange(recomputeSessionCounts(updated));
  };

  const handleAddExtraExercise = async (target: ExerciseSummary) => {
    if (!sessionDetail) return;
    setMutating(true);
    setError(null);
    try {
      const created = await addSessionExercise(session.id, {
        exercise_id: target.id,
        section: "main",
        notes: "",
        sets: buildDefaultSetsForExtraExercise(target),
      });
      const updated: SessionRead = {
        ...sessionDetail,
        exercises: [...sessionDetail.exercises, created],
      };
      const withCounts = recomputeSessionCounts(updated);
      onSessionChange(withCounts);
      setFocusedIndex(withCounts.exercises.length - 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add extra exercise.");
    } finally {
      setMutating(false);
    }
  };

  const flushPausedDuration = async (): Promise<number> => {
    const basePaused = sessionDetail?.paused_duration_seconds ?? session.paused_duration_seconds;
    if (pausedAtMsRef.current === null) return basePaused;
    const extraSeconds = Math.max(0, Math.floor((Date.now() - pausedAtMsRef.current) / 1000));
    pausedAtMsRef.current = null;
    setPaused(false);
    return basePaused + extraSeconds;
  };

  const handleTogglePause = async () => {
    if (!paused) {
      pausedAtMsRef.current = Date.now();
      setPaused(true);
      return;
    }
    const nextPaused = await flushPausedDuration();
    try {
      const updated = await updateSession(session.id, {
        paused_duration_seconds: nextPaused,
      });
      onSessionChange(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save pause duration.");
    }
  };

  const handleCompleteSession = async () => {
    setMutating(true);
    setError(null);
    try {
      const nextPaused = await flushPausedDuration();
      const completed = await completeSession(session.id, {
        paused_duration_seconds: nextPaused,
        notes: finishNotes.trim(),
      });
      setFinishOpen(false);
      onSessionCompleted(completed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete session.");
    } finally {
      setMutating(false);
    }
  };

  const handleDiscardSession = async () => {
    setMutating(true);
    setError(null);
    try {
      await deleteSession(session.id);
      setFinishOpen(false);
      onSessionDiscarded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to discard session.");
    } finally {
      setMutating(false);
    }
  };

  const totalSets = sessionDetail?.total_sets ?? session.total_sets;
  const completedSets = sessionDetail?.completed_sets ?? session.completed_sets;
  const lastTimeText = focusedExercise ? lastPerformedMap[focusedExercise.exercise_id] : null;

  return (
    <div className="flex min-h-screen justify-center bg-dark-surface text-dark-on-surface">
      <div className="flex w-full max-w-md flex-col px-page-margin py-gutter-md">
        <header className="flex items-center justify-between gap-gutter-xs border-b border-dark-outline-variant pb-gutter-sm">
          <div className="flex min-w-0 items-center gap-gutter-xs">
            <Button
              variant="icon"
              size="lg"
              aria-label="Minimize workout player"
              onClick={onMinimize}
              className="shrink-0"
            >
              <ChevronDownIcon className="h-6 w-6" />
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-gutter-xs">
                <span
                  className="h-2 w-2 shrink-0 rounded-full bg-dark-primary"
                  aria-hidden="true"
                />
                <h1 className="truncate font-headline text-title-lg text-dark-on-surface">
                  {session.name}
                </h1>
              </div>
              <div className="flex items-center gap-gutter-xs font-mono text-mono-md text-dark-secondary tabular-nums">
                <span>{formatElapsed(elapsedSeconds)}</span>
                <span className="text-dark-outline">·</span>
                <span>
                  {completedSets}/{totalSets}
                </span>
                {paused && (
                  <Chip variant="placeholder" uppercase>
                    Paused
                  </Chip>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-gutter-xs">
            <Button
              variant="icon"
              size="lg"
              aria-label={paused ? "Resume workout" : "Pause workout"}
              onClick={() => void handleTogglePause()}
              className="border border-dark-outline-variant bg-dark-surface-container"
            >
              {paused ? <PlayIcon className="h-4 w-4" /> : <PauseIcon className="h-4 w-4" />}
            </Button>
            <Button
              variant="primary"
              size="lg"
              onClick={() => setFinishOpen(true)}
            >
              Finish
            </Button>
          </div>
        </header>

        {!isOnline && (
          <div
            role="status"
            aria-live="polite"
            className="mt-gutter-md flex items-center gap-gutter-sm self-start rounded-full border border-dark-secondary/40 bg-dark-secondary-container px-gutter-md py-gutter-xs font-label text-label-sm text-dark-on-secondary-container"
          >
            <WifiOffIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Offline · Drafts safe</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-gutter-md rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
          >
            {error}
          </div>
        )}

        <main className="mt-gutter-md flex flex-1 flex-col gap-gutter-md">
          {!sessionDetail ? (
            <Card variant="low" className="py-gutter-xl text-center">
              <p className="font-mono text-mono-sm text-dark-on-surface-variant">
                Loading workout...
              </p>
            </Card>
          ) : sessionExercises.length === 0 ? (
            <EmptyState
              title="No exercises yet"
              description="Add an exercise to start logging sets for this ad-hoc workout."
              action={
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={() => setPickerOpen(true)}
                >
                  <PlusIcon className="h-4 w-4" />
                  Add First Exercise
                </Button>
              }
            />
          ) : (
            <>
              <div
                aria-label="Session exercises"
                className="flex items-center gap-gutter-xs overflow-x-auto pb-1"
              >
                {sessionExercises.map((item, idx) => {
                  const done = item.sets.filter((s) => s.completed_at !== null).length;
                  const active = idx === safeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? "true" : undefined}
                      onClick={() => setFocusedIndex(idx)}
                      className={[
                        "min-h-12 shrink-0 rounded-full border px-gutter-md font-label text-label-sm whitespace-nowrap",
                        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                        active
                          ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                          : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
                      ].join(" ")}
                    >
                      {idx + 1}. {item.exercise.name}{" "}
                      <span className="font-mono tabular-nums">
                        ({done}/{item.sets.length})
                      </span>
                    </button>
                  );
                })}
              </div>

              {focusedExercise && (
                <Card variant="focus" className="flex flex-col gap-gutter-md">
                  <div className="flex flex-col gap-gutter-sm">
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="min-w-0">
                        <Chip variant="secondary" uppercase>
                          {focusedExercise.section}
                        </Chip>
                        <h2 className="mt-1 font-headline text-headline-md text-dark-on-surface break-words">
                          {focusedExercise.exercise.name}
                        </h2>
                      </div>
                      <Button
                        variant="secondary"
                        size="lg"
                        onClick={() => setSwapOpen(true)}
                        className="shrink-0"
                      >
                        <SwapIcon className="h-4 w-4" />
                        Swap progression
                      </Button>
                    </div>

                    {lastTimeText && (
                      <div className="font-mono text-mono-sm text-dark-secondary tabular-nums">
                        Last time: {lastTimeText}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-gutter-xs">
                    {focusedExercise.sets.map((s) => (
                      <SetRow
                        key={s.id}
                        set={s}
                        measurementType={focusedExercise.exercise.measurement_type}
                        disabled={mutating}
                        onToggleComplete={() => void handleToggleSetComplete(focusedExercise, s)}
                        onEdit={() => setEditingSet(s)}
                      />
                    ))}
                  </div>

                  <Button
                    variant="secondary"
                    size="lg"
                    fullWidth
                    disabled={mutating}
                    onClick={() => void handleAddSet()}
                  >
                    <PlusIcon className="h-4 w-4" />
                    Add Set
                  </Button>

                  {sessionExercises.length > 1 && (
                    <div className="grid grid-cols-2 gap-gutter-sm">
                      <Button
                        variant="ghost"
                        size="lg"
                        disabled={safeIndex === 0}
                        onClick={() => setFocusedIndex((prev) => Math.max(0, prev - 1))}
                      >
                        Prev
                      </Button>
                      <Button
                        variant="ghost"
                        size="lg"
                        disabled={safeIndex >= sessionExercises.length - 1}
                        onClick={() =>
                          setFocusedIndex((prev) =>
                            Math.min(sessionExercises.length - 1, prev + 1),
                          )
                        }
                      >
                        Next
                      </Button>
                    </div>
                  )}
                </Card>
              )}
            </>
          )}

          <TimerBar
            restTimer={restTimer}
            stopwatch={stopwatch}
            defaultMode={
              focusedExercise && !isRepMeasurement(focusedExercise.exercise.measurement_type)
                ? "hold"
                : "rest"
            }
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
            wakeLockActive={wakeLockActive}
            onLogHoldSeconds={
              focusedExercise && !isRepMeasurement(focusedExercise.exercise.measurement_type)
                ? (secs) => void handleLogHoldSeconds(secs)
                : undefined
            }
          />

          <div className="mt-auto pt-gutter-sm">
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              disabled={mutating || !sessionDetail}
              onClick={() => setPickerOpen(true)}
            >
              <PlusIcon className="h-4 w-4" />
              Add extra exercise
            </Button>
          </div>
        </main>
      </div>

      <SetModifierSheet
        set={editingSet}
        measurementType={focusedExercise?.exercise.measurement_type ?? "reps"}
        onClose={() => setEditingSet(null)}
        onSave={handleSaveSet}
        onDelete={handleDeleteSet}
      />

      <ProgressionSwapSheet
        open={swapOpen}
        currentExercise={focusedExercise?.exercise ?? null}
        allExercises={exercises}
        onClose={() => setSwapOpen(false)}
        onSwap={handleSwapExercise}
      />

      <ExercisePickerSheet
        open={pickerOpen}
        title="Add extra exercise"
        exercises={exercises}
        onClose={() => setPickerOpen(false)}
        onPick={(ex) => void handleAddExtraExercise(ex)}
      />

      <BottomSheet
        open={finishOpen}
        onClose={() => setFinishOpen(false)}
        title="Finish Workout"
        footer={
          <div className="flex flex-col gap-gutter-sm">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={mutating}
              onClick={() => void handleCompleteSession()}
            >
              {mutating ? "Saving..." : "Complete Session"}
            </Button>
            <Button
              variant="destructive"
              size="lg"
              fullWidth
              disabled={mutating}
              onClick={() => void handleDiscardSession()}
            >
              Discard Session
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 gap-gutter-sm">
            <div className="rounded-md border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md">
              <div className="font-mono text-mono-lg text-dark-primary tabular-nums">
                {completedSets}/{totalSets}
              </div>
              <div className="font-label text-label-sm text-dark-on-surface-variant">
                Sets logged
              </div>
            </div>
            <div className="rounded-md border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md">
              <div className="font-mono text-mono-lg text-dark-secondary tabular-nums">
                {formatElapsed(elapsedSeconds)}
              </div>
              <div className="font-label text-label-sm text-dark-on-surface-variant">
                Elapsed
              </div>
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
              Session Notes (optional)
            </span>
            <textarea
              rows={3}
              value={finishNotes}
              onChange={(e) => setFinishNotes(e.target.value)}
              placeholder="How did the session feel?"
              className="rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md py-gutter-sm text-body-md text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
            />
          </label>
        </div>
      </BottomSheet>
    </div>
  );
}
