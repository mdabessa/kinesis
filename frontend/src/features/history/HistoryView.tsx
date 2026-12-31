import { useEffect, useMemo, useState } from "react";
import {
  fetchExerciseHistory,
  type ExerciseHistoryResponse,
  type ExerciseSummary,
  type SessionSummary,
} from "../../api/client";
import {
  ActivityIcon,
  ChevronRightIcon,
  CloseIcon,
  DatabaseIcon,
  HistoryIcon,
  SearchIcon,
} from "../../components/Icons";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  MetricStrip,
  ProgressChart,
  SectionHeader,
} from "../../components/ui";
import { formatMeasurementType } from "../../utils/exerciseLabels";
import { formatDurationCompact, formatRelativeDate } from "../../utils/format";
import {
  buildExerciseProgressSeries,
  formatMetricDelta,
  formatMetricValue,
  getPointMetricValue,
  type ProgressMetricKey,
} from "../../utils/progressMetrics";
import { ExercisePickerSheet } from "../routines/ExercisePickerSheet";

export interface HistoryViewProps {
  sessions: readonly SessionSummary[];
  totalSessions: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  exercises: readonly ExerciseSummary[];
  selectedExerciseId: number | null;
  onSelectExerciseId: (id: number | null) => void;
  onOpenSession: (sessionId: number) => void;
  onOpenDataImport: () => void;
  onOpenRecovery?: () => void;
  onLoadMore: () => void;
  onRetry: () => void;
}

export function HistoryView({
  sessions,
  totalSessions,
  loading,
  loadingMore,
  error,
  exercises,
  selectedExerciseId,
  onSelectExerciseId,
  onOpenSession,
  onOpenDataImport,
  onOpenRecovery,
  onLoadMore,
  onRetry,
}: HistoryViewProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sessionFilter, setSessionFilter] = useState("");
  const [metric, setMetric] = useState<ProgressMetricKey>("best");

  const [historyData, setHistoryData] = useState<ExerciseHistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedExerciseId === null) {
      setHistoryData(null);
      setHistoryLoading(false);
      setHistoryError(null);
      return;
    }

    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError(null);
    fetchExerciseHistory(selectedExerciseId, { limit: 50 })
      .then((res) => {
        if (!cancelled) setHistoryData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setHistoryError(
            err instanceof Error ? err.message : "Failed to load exercise progress.",
          );
          setHistoryData(null);
        }
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedExerciseId]);

  const series = useMemo(
    () => (historyData ? buildExerciseProgressSeries(historyData) : null),
    [historyData],
  );

  const filteredSessions = useMemo(() => {
    const trimmed = sessionFilter.trim().toLowerCase();
    if (!trimmed) return sessions;
    return sessions.filter((s) => s.name.toLowerCase().includes(trimmed));
  }, [sessions, sessionFilter]);

  const deltaLabel = series
    ? formatMetricDelta(series.points, metric, series.isRepBased)
    : null;

  const recentEntries = series ? [...series.points].reverse().slice(0, 5) : [];

  return (
    <div className="flex flex-col">
      <header className="mb-gutter-md flex items-center justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-md">
        <div className="min-w-0">
          <div className="flex items-center gap-gutter-sm">
            <h1 className="font-display text-headline-lg text-dark-on-surface">History</h1>
            <span className="inline-flex min-w-6 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-container-highest px-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
              {totalSessions}
            </span>
          </div>
          <p className="mt-0.5 text-body-md text-dark-on-surface-variant">
            Session log &amp; progress trends
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-gutter-xs">
          {onOpenRecovery && (
            <Button
              variant="secondary"
              size="md"
              onClick={onOpenRecovery}
              className="shrink-0"
            >
              <ActivityIcon className="h-4 w-4" />
              Recovery
            </Button>
          )}
          <Button
            variant="secondary"
            size="md"
            onClick={onOpenDataImport}
            className="shrink-0"
          >
            <DatabaseIcon className="h-4 w-4" />
            Data / Import
          </Button>
        </div>
      </header>

      <SectionHeader
        title="Exercise Progress"
        className="mt-0"
        action={
          selectedExerciseId !== null ? (
            <Button variant="ghost" size="md" onClick={() => setPickerOpen(true)}>
              Change
            </Button>
          ) : undefined
        }
      />

      {selectedExerciseId === null ? (
        <Card variant="default" className="flex items-center justify-between gap-gutter-sm">
          <div className="min-w-0">
            <div className="font-title text-title-md text-dark-on-surface">
              Per-exercise trends
            </div>
            <p className="text-body-md text-dark-on-surface-variant">
              Pick an exercise to inspect reps, hold, weight, and volume charts.
            </p>
          </div>
          <Button
            variant="secondary"
            size="md"
            onClick={() => setPickerOpen(true)}
            className="shrink-0"
          >
            Pick Exercise
          </Button>
        </Card>
      ) : historyLoading ? (
        <Card variant="low" className="py-gutter-xl text-center">
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading progress...
          </p>
        </Card>
      ) : historyError ? (
        <Card variant="low" className="flex flex-col gap-gutter-sm">
          <div
            role="alert"
            className="rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
          >
            {historyError}
          </div>
          <Button variant="secondary" size="md" onClick={() => setPickerOpen(true)}>
            Pick another exercise
          </Button>
        </Card>
      ) : series ? (
        <Card variant="focus" className="flex flex-col gap-gutter-md">
          <div className="flex items-start justify-between gap-gutter-sm">
            <div className="min-w-0">
              <h2 className="truncate font-headline text-title-lg text-dark-on-surface">
                {series.exerciseName}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-gutter-xs">
                <Chip variant="secondary">
                  {formatMeasurementType(series.measurementType)}
                </Chip>
                {deltaLabel && (
                  <Chip variant={deltaLabel.startsWith("+") ? "pr" : "default"}>
                    {deltaLabel} vs prev
                  </Chip>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-gutter-xs">
            {(
              [
                { key: "best", label: series.isRepBased ? "Best Reps" : "Best Hold" },
                { key: "volume", label: series.isRepBased ? "Total Reps" : "Total Time" },
                { key: "weight", label: "Weight" },
              ] as const
            ).map((opt) => {
              const active = metric === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMetric(opt.key)}
                  className={[
                    "min-h-11 rounded-md border font-label text-label-sm",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                    active
                      ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                      : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
                  ].join(" ")}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <ProgressChart
            ariaLabel={`${series.exerciseName} ${metric} trend`}
            tone={metric === "weight" ? "secondary" : "primary"}
            points={series.points.map((pt) => ({
              label: pt.dateLabel,
              value: getPointMetricValue(pt, metric),
              isPr:
                metric === "weight"
                  ? pt.isWeightPr
                  : metric === "best"
                    ? pt.isMetricPr
                    : false,
            }))}
            formatValue={(val) => formatMetricValue(val, metric, series.isRepBased)}
          />

          <MetricStrip
            ariaLabel="Exercise progress summary"
            items={[
              {
                label: series.isRepBased ? "Best Reps" : "Best Hold",
                value:
                  series.allTimeBestMetric !== null
                    ? formatMetricValue(series.allTimeBestMetric, "best", series.isRepBased)
                    : "—",
                tone: "pr",
              },
              {
                label: "Best Load",
                value:
                  series.allTimeBestWeightKg !== null
                    ? `+${series.allTimeBestWeightKg} kg`
                    : "BW",
                tone: "secondary",
              },
              {
                label: "Sessions",
                value: series.totalLoggedSessions,
                tone: "primary",
              },
            ]}
          />

          {recentEntries.length > 0 && (
            <div className="flex flex-col gap-gutter-xs">
              <div className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                Recent Logs
              </div>
              {recentEntries.map((pt) => (
                <button
                  key={`${pt.sessionId}-${pt.startedAt}`}
                  type="button"
                  onClick={() => onOpenSession(pt.sessionId)}
                  className="flex w-full items-center justify-between gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-sm text-left hover:bg-dark-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-gutter-xs">
                      <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                        {pt.dateLabel}
                      </span>
                      {pt.isPr && (
                        <Chip variant="pr" uppercase>
                          PR
                        </Chip>
                      )}
                    </div>
                    <div className="truncate font-mono text-mono-sm text-dark-on-surface tabular-nums">
                      {pt.summaryLabel}
                    </div>
                    {series.isUnilateral && pt.leftVolume !== null && pt.rightVolume !== null && (
                      <div className="font-mono text-mono-sm text-dark-secondary tabular-nums">
                        L {series.isRepBased ? pt.leftVolume : `${pt.leftVolume}s`} / R{" "}
                        {series.isRepBased ? pt.rightVolume : `${pt.rightVolume}s`}
                      </div>
                    )}
                  </div>
                  <ChevronRightIcon className="h-4 w-4 shrink-0 text-dark-on-surface-variant" />
                </button>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      <SectionHeader title="Session Log" count={filteredSessions.length} />

      {error && (
        <div
          role="alert"
          className="mb-gutter-md flex items-center justify-between gap-gutter-sm rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
        >
          <span className="min-w-0 truncate">{error}</span>
          <Button variant="secondary" size="md" onClick={onRetry} className="shrink-0">
            Retry
          </Button>
        </div>
      )}

      {sessions.length > 0 && (
        <div className="relative mb-gutter-sm">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
          <input
            type="search"
            aria-label="Filter sessions"
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            placeholder="Filter sessions by name..."
            className="min-h-11 w-full rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest pl-10 pr-11 text-body-lg text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
          {sessionFilter && (
            <Button
              variant="icon"
              size="md"
              aria-label="Clear session filter"
              onClick={() => setSessionFilter("")}
              className="absolute right-0 top-1/2 -translate-y-1/2 text-dark-on-surface-variant"
            >
              <CloseIcon className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}

      {loading && sessions.length === 0 ? (
        <Card variant="low" className="py-gutter-xl text-center">
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading history...
          </p>
        </Card>
      ) : filteredSessions.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon className="h-5 w-5" />}
          title={sessionFilter ? "No matching sessions" : "No completed sessions yet"}
          description={
            sessionFilter
              ? "Try a different session name filter."
              : "Finish your first workout or import your Calistree history from Data / Import."
          }
          action={
            sessionFilter ? (
              <Button
                variant="secondary"
                size="md"
                fullWidth
                onClick={() => setSessionFilter("")}
              >
                Clear filter
              </Button>
            ) : (
              <Button variant="secondary" size="md" fullWidth onClick={onOpenDataImport}>
                Open Data / Import
              </Button>
            )
          }
        />
      ) : (
        <div className="flex flex-col gap-gutter-sm" aria-label="Completed sessions log">
          {filteredSessions.map((session) => (
            <button
              key={session.id}
              type="button"
              onClick={() => onOpenSession(session.id)}
              className="w-full rounded-lg border border-dark-outline-variant bg-dark-surface-container p-gutter-md text-left transition-colors duration-tap-feedback ease-tap-feedback hover:bg-dark-surface-container-high active:bg-dark-surface-bright focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
            >
              <div className="flex items-center justify-between gap-gutter-sm">
                <div className="min-w-0">
                  <div className="truncate font-title text-title-md text-dark-on-surface">
                    {session.name}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-gutter-xs font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                    <span>{formatRelativeDate(session.started_at)}</span>
                    <span>·</span>
                    <span>{formatDurationCompact(session.active_duration_seconds ?? 0)}</span>
                    <span>·</span>
                    <span>{session.total_sets} sets</span>
                    <span>·</span>
                    <span>
                      {session.exercise_count}{" "}
                      {session.exercise_count === 1 ? "ex" : "exs"}
                    </span>
                  </div>
                </div>
                <ChevronRightIcon className="h-5 w-5 shrink-0 text-dark-on-surface-variant" />
              </div>
            </button>
          ))}

          {sessions.length < totalSessions && !sessionFilter && (
            <Button
              variant="secondary"
              size="md"
              fullWidth
              disabled={loadingMore}
              onClick={onLoadMore}
              className="mt-gutter-xs"
            >
              {loadingMore ? "Loading..." : "Load more sessions"}
            </Button>
          )}
        </div>
      )}

      <ExercisePickerSheet
        open={pickerOpen}
        title="Pick Exercise for Trends"
        exercises={exercises}
        onClose={() => setPickerOpen(false)}
        onPick={(ex) => {
          onSelectExerciseId(ex.id);
          setMetric("best");
        }}
      />
    </div>
  );
}
