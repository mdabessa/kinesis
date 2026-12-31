import { useEffect, useState } from "react";
import { deleteSession, fetchSession, type SessionRead } from "../../api/client";
import { ArrowLeftIcon, TrashIcon } from "../../components/Icons";
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  MetricStrip,
  SectionHeader,
} from "../../components/ui";
import { formatMeasurementType } from "../../utils/exerciseLabels";
import { formatDurationCompact, formatRelativeDate } from "../../utils/format";
import { WORKOUT_SECTIONS } from "../../utils/routineFormat";
import {
  formatDurationValue,
  isRepMeasurement,
  isUnilateralMeasurement,
} from "../../utils/sessionFormat";

export interface SessionDetailViewProps {
  sessionId: number;
  onBack: () => void;
  onViewExerciseProgress: (exerciseId: number) => void;
  onDeleted: (sessionId: number) => void;
}

export function SessionDetailView({
  sessionId,
  onBack,
  onViewExerciseProgress,
  onDeleted,
}: SessionDetailViewProps) {
  const [session, setSession] = useState<SessionRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchSession(sessionId)
      .then((res) => {
        if (!cancelled) setSession(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load session.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteSession(sessionId);
      setDeleteConfirmOpen(false);
      onDeleted(sessionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete session.");
      setDeleteConfirmOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !session) {
    return (
      <div className="flex flex-col">
        <header className="mb-gutter-md flex items-center gap-gutter-xs border-b border-dark-outline-variant pb-gutter-sm">
          <Button variant="icon" size="md" aria-label="Back to History" onClick={onBack}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading...
          </span>
        </header>
        <Card variant="low" className="py-gutter-xl text-center">
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading session details...
          </p>
        </Card>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="flex flex-col">
        <header className="mb-gutter-md flex items-center gap-gutter-xs border-b border-dark-outline-variant pb-gutter-sm">
          <Button variant="icon" size="md" aria-label="Back to History" onClick={onBack}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <h1 className="font-display text-headline-md text-dark-on-surface">Session</h1>
        </header>
        <EmptyState
          title="Could not load session"
          description={error ?? "Session not found."}
          action={
            <Button variant="secondary" size="md" fullWidth onClick={onBack}>
              Back to History
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <header className="mb-gutter-md flex items-start justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-sm">
        <div className="flex min-w-0 items-start gap-gutter-xs">
          <Button
            variant="icon"
            size="md"
            aria-label="Back to History"
            onClick={onBack}
            className="shrink-0"
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <div className="min-w-0 pt-1">
            <h1 className="break-words font-display text-headline-md text-dark-on-surface">
              {session.name}
            </h1>
            <p className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
              {formatRelativeDate(session.started_at)}
            </p>
          </div>
        </div>

        <Button
          variant="icon"
          size="md"
          aria-label="Delete session"
          onClick={() => setDeleteConfirmOpen(true)}
          className="shrink-0 text-dark-error"
        >
          <TrashIcon className="h-4 w-4" />
        </Button>
      </header>

      <MetricStrip
        ariaLabel="Session summary metrics"
        items={[
          {
            label: "Duration",
            value: formatDurationCompact(session.active_duration_seconds ?? 0),
            tone: "secondary",
          },
          {
            label: "Sets",
            value: `${session.completed_sets}/${session.total_sets}`,
            tone: "primary",
          },
          {
            label: "Exercises",
            value: session.exercise_count,
          },
        ]}
      />

      {session.notes && (
        <Card variant="low" className="mt-gutter-md">
          <div className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Notes
          </div>
          <p className="mt-1 text-body-md text-dark-on-surface">{session.notes}</p>
        </Card>
      )}

      {WORKOUT_SECTIONS.map((sec) => {
        const items = session.exercises.filter((ex) => ex.section === sec.value);
        if (items.length === 0) return null;

        return (
          <section key={sec.value}>
            <SectionHeader title={sec.label} count={items.length} />
            <div className="flex flex-col gap-gutter-sm">
              {items.map((item) => {
                const unilateral = isUnilateralMeasurement(item.exercise.measurement_type);
                const repBased = isRepMeasurement(item.exercise.measurement_type);

                return (
                  <Card key={item.id} variant="default" className="flex flex-col gap-gutter-sm">
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="min-w-0">
                        <h2 className="truncate font-title text-title-md text-dark-on-surface">
                          {item.exercise.name}
                        </h2>
                        <div className="mt-1 flex items-center gap-gutter-xs">
                          <Chip variant="secondary">
                            {formatMeasurementType(item.exercise.measurement_type)}
                          </Chip>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="md"
                        onClick={() => onViewExerciseProgress(item.exercise_id)}
                        className="shrink-0 text-dark-primary"
                      >
                        View trend
                      </Button>
                    </div>

                    {item.notes && (
                      <p className="text-body-md text-dark-on-surface-variant">{item.notes}</p>
                    )}

                    <div className="flex flex-col gap-gutter-xs">
                      {item.sets.map((s) => {
                        const leftText = repBased
                          ? `${s.reps ?? 0}`
                          : formatDurationValue(s.duration_seconds ?? 0);
                        const rightText = repBased
                          ? `${s.reps_other_side ?? s.reps ?? 0}`
                          : formatDurationValue(s.duration_other_side ?? s.duration_seconds ?? 0);

                        return (
                          <div
                            key={s.id}
                            className="flex flex-wrap items-center justify-between gap-gutter-xs rounded-md border border-dark-outline-variant/60 bg-dark-surface-container-low px-gutter-md py-gutter-xs"
                          >
                            <div className="flex items-center gap-gutter-sm font-mono text-mono-sm text-dark-on-surface tabular-nums">
                              <span className="text-dark-on-surface-variant">#{s.set_order}</span>
                              {unilateral ? (
                                <span>
                                  {leftText} <span className="text-dark-secondary">L</span> /{" "}
                                  {rightText} <span className="text-dark-secondary">R</span>
                                </span>
                              ) : (
                                <span>
                                  {repBased
                                    ? `${s.reps ?? 0} reps`
                                    : formatDurationValue(s.duration_seconds ?? 0)}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              {s.weight_kg !== null && s.weight_kg > 0 && (
                                <Chip variant="secondary" className="font-mono text-mono-sm">
                                  +{s.weight_kg} kg
                                </Chip>
                              )}
                              {s.band_assistance && (
                                <Chip variant="default">Band: {s.band_assistance}</Chip>
                              )}
                              {s.length_m !== null && s.length_m > 0 && (
                                <Chip variant="default" className="font-mono text-mono-sm">
                                  {s.length_m} m
                                </Chip>
                              )}
                              {s.is_eccentric && <Chip variant="default">Ecc</Chip>}
                              {s.rpe !== null && (
                                <Chip variant="default" className="font-mono text-mono-sm">
                                  RPE {s.rpe}
                                </Chip>
                              )}
                              {s.is_skipped && <Chip variant="placeholder">Skipped</Chip>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>
        );
      })}

      <BottomSheet
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title="Delete Session"
        footer={
          <div className="flex flex-col gap-gutter-sm">
            <Button
              variant="destructive"
              size="lg"
              fullWidth
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting ? "Deleting..." : "Confirm Delete"}
            </Button>
            <Button
              variant="secondary"
              size="md"
              fullWidth
              disabled={deleting}
              onClick={() => setDeleteConfirmOpen(false)}
            >
              Cancel
            </Button>
          </div>
        }
      >
        <p className="text-body-md text-dark-on-surface">
          Permanently delete <strong>{session.name}</strong> and all logged sets?
        </p>
      </BottomSheet>
    </div>
  );
}
