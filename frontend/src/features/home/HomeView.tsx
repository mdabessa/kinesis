import {
  type HealthResponse,
  type ProgressionSuggestion,
  type RoutineSummary,
  type SessionSummary,
  type UserProfileRead,
} from "../../api/client";
import { ChevronRightIcon, PlayIcon, PlusIcon, RoutinesIcon } from "../../components/Icons";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  MetricStrip,
  SectionHeader,
} from "../../components/ui";
import { ProgressionSuggestionsSection } from "../mastery/ProgressionSuggestionsSection";
import {
  formatDurationCompact,
  formatRelativeDate,
  formatWeekdays,
  getIsoWeekLabel,
  getWeekStart,
  getWeekdayLetters,
  toBackendWeekday,
} from "../../utils/format";

export interface HomeViewProps {
  routines: readonly RoutineSummary[];
  completedSessions: readonly SessionSummary[];
  activeSession: SessionSummary | null;
  health: HealthResponse | null;
  currentUser?: UserProfileRead | null;
  loading: boolean;
  error: string | null;
  startingSession: boolean;
  progressionSuggestions?: readonly ProgressionSuggestion[];
  onRetry: () => void;
  onStartRoutine: (routine: RoutineSummary) => void;
  onStartAdHoc: () => void;
  onResumeActive: () => void;
  onOpenRoutines: () => void;
  onOpenHistory: () => void;
  onOpenRecovery?: () => void;
  onOpenExercise?: (id: number) => void;
  onOpenDisclaimer?: () => void;
  onOpenPrivacy?: () => void;
}

export function HomeView({
  routines,
  completedSessions,
  activeSession,
  health,
  currentUser = null,
  loading,
  error,
  startingSession,
  progressionSuggestions = [],
  onRetry,
  onStartRoutine,
  onStartAdHoc,
  onResumeActive,
  onOpenRoutines,
  onOpenHistory,
  onOpenRecovery,
  onOpenExercise,
  onOpenDisclaimer,
  onOpenPrivacy,
}: HomeViewProps) {
  const now = new Date();
  const todayWeekday = toBackendWeekday(now);
  const weekStartMs = getWeekStart(now).getTime();
  const weekEndMs = weekStartMs + 7 * 86_400_000;
  const weekLabel = getIsoWeekLabel(now);
  const dayLetters = getWeekdayLetters();

  const weeklySessions = completedSessions.filter((session) => {
    const startedMs = Date.parse(session.started_at);
    return !Number.isNaN(startedMs) && startedMs >= weekStartMs && startedMs < weekEndMs;
  });

  const completedDaySet = new Set<number>();
  let weeklySets = 0;
  let weeklyDurationSeconds = 0;
  for (const session of weeklySessions) {
    const startedDate = new Date(session.started_at);
    if (!Number.isNaN(startedDate.getTime())) {
      completedDaySet.add(toBackendWeekday(startedDate));
    }
    weeklySets += session.completed_sets || session.total_sets;
    weeklyDurationSeconds += session.active_duration_seconds ?? 0;
  }

  const scheduledToday = routines.find((r) => r.scheduled_weekdays.includes(todayWeekday));
  const featuredRoutine = scheduledToday ?? routines[0] ?? null;
  const isFeaturedActive =
    activeSession !== null &&
    featuredRoutine !== null &&
    activeSession.routine_id === featuredRoutine.id;

  const lastSession = completedSessions[0] ?? null;

  return (
    <div className="flex flex-col">
      <header className="flex items-start justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-md">
        <div>
          <div className="flex items-center gap-gutter-sm">
            <h1 className="font-display text-headline-lg text-dark-on-surface">Kinesis</h1>
            <Chip variant="secondary" className="font-mono text-mono-sm tabular-nums">
              {weekLabel}
            </Chip>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-gutter-xs">
            <p className="text-body-md text-dark-on-surface-variant">
              {scheduledToday ? "Scheduled for today" : "Calisthenics tracker"}
            </p>
            {currentUser?.multi_user && (
              <Chip variant="default" data-testid="home-user-chip">
                {currentUser.display_name}
              </Chip>
            )}
          </div>
        </div>

        <div
          aria-label="Weekly consistency"
          className="flex items-center gap-1 pt-1"
        >
          {dayLetters.map((letter, idx) => {
            const done = completedDaySet.has(idx);
            const isToday = idx === todayWeekday;
            return (
              <div key={idx} className="flex flex-col items-center gap-1">
                <span
                  className={[
                    "font-mono text-mono-sm leading-none",
                    isToday ? "text-dark-primary font-semibold" : "text-dark-on-surface-variant",
                  ].join(" ")}
                >
                  {letter}
                </span>
                <span
                  aria-label={`${letter}${done ? " completed" : ""}`}
                  className={[
                    "h-2 w-2 rounded-full",
                    done
                      ? "bg-dark-primary"
                      : isToday
                        ? "border border-dark-primary bg-transparent"
                        : "bg-dark-surface-container-highest",
                  ].join(" ")}
                />
              </div>
            );
          })}
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="mt-gutter-md flex items-center justify-between gap-gutter-sm rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
        >
          <span className="min-w-0 truncate">Sync paused: {error}</span>
          <Button variant="secondary" size="md" onClick={onRetry} className="shrink-0">
            Retry
          </Button>
        </div>
      )}

      <SectionHeader title={scheduledToday ? "Today's Routine" : "Next Routine"} />

      {loading && routines.length === 0 ? (
        <Card variant="low" className="py-gutter-xl text-center">
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading routines...
          </p>
        </Card>
      ) : featuredRoutine ? (
        <Card variant="focus" className="flex flex-col gap-gutter-md">
          <div className="flex items-start justify-between gap-gutter-sm">
            <div className="min-w-0">
              <h3 className="truncate font-headline text-headline-md text-dark-on-surface">
                {featuredRoutine.name}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-gutter-xs">
                <Chip variant={scheduledToday ? "primary" : "default"}>
                  {formatWeekdays(featuredRoutine.scheduled_weekdays)}
                </Chip>
                <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                  {featuredRoutine.exercise_count}{" "}
                  {featuredRoutine.exercise_count === 1 ? "exercise" : "exercises"}
                </span>
              </div>
            </div>
            {isFeaturedActive && <Chip variant="primary" uppercase>Live</Chip>}
          </div>

          <div className="flex flex-col gap-gutter-sm">
            {isFeaturedActive ? (
              <Button variant="primary" size="lg" fullWidth onClick={onResumeActive}>
                <PlayIcon className="h-4 w-4" />
                Resume Session
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={startingSession}
                onClick={() => onStartRoutine(featuredRoutine)}
              >
                <PlayIcon className="h-4 w-4" />
                {startingSession ? "Starting..." : "Start Session"}
              </Button>
            )}
            <Button
              variant="ghost"
              size="md"
              fullWidth
              disabled={startingSession}
              onClick={onStartAdHoc}
            >
              <PlusIcon className="h-4 w-4" />
              Ad-hoc session
            </Button>
          </div>
        </Card>
      ) : (
        <EmptyState
          icon={<RoutinesIcon className="h-5 w-5" />}
          title="No routines yet"
          description="Create your first workout template or jump straight into an ad-hoc session."
          action={
            <div className="flex flex-col gap-gutter-sm">
              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={startingSession}
                onClick={onStartAdHoc}
              >
                <PlayIcon className="h-4 w-4" />
                Start Ad-hoc Session
              </Button>
              <Button variant="secondary" size="md" fullWidth onClick={onOpenRoutines}>
                Browse Routines
              </Button>
            </div>
          }
        />
      )}

      <SectionHeader
        title="Weekly Summary"
        action={
          onOpenRecovery ? (
            <button
              type="button"
              onClick={onOpenRecovery}
              className="font-label text-label-sm text-dark-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
            >
              Recovery
            </button>
          ) : undefined
        }
      />
      <MetricStrip
        ariaLabel="Weekly workout summary"
        items={[
          { label: "Sessions", value: weeklySessions.length, tone: "primary" },
          { label: "Sets", value: weeklySets },
          { label: "Time", value: formatDurationCompact(weeklyDurationSeconds), tone: "secondary" },
        ]}
      />

      {onOpenExercise && progressionSuggestions.length > 0 && (
        <ProgressionSuggestionsSection
          suggestions={progressionSuggestions}
          onOpenExercise={onOpenExercise}
        />
      )}

      <SectionHeader
        title="Last Session"
        action={
          <button
            type="button"
            onClick={onOpenHistory}
            className="font-label text-label-sm text-dark-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
          >
            View history
          </button>
        }
      />

      {lastSession ? (
        <button
          type="button"
          onClick={onOpenHistory}
          className="w-full rounded-lg border border-dark-outline-variant bg-dark-surface-container p-gutter-lg text-left transition-colors duration-tap-feedback ease-tap-feedback hover:bg-dark-surface-container-high active:bg-dark-surface-bright focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
        >
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="min-w-0">
              <div className="truncate font-title text-title-md text-dark-on-surface">
                {lastSession.name}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                <span>{formatRelativeDate(lastSession.started_at, now)}</span>
                <span>·</span>
                <span>{formatDurationCompact(lastSession.active_duration_seconds ?? 0)}</span>
                <span>·</span>
                <span>{lastSession.total_sets} sets</span>
              </div>
            </div>
            <ChevronRightIcon className="h-5 w-5 shrink-0 text-dark-on-surface-variant" />
          </div>
        </button>
      ) : (
        <Card variant="low" className="py-gutter-lg">
          <p className="text-body-md text-dark-on-surface-variant">
            No completed sessions yet. Finish your first workout to start tracking progress.
          </p>
        </Card>
      )}

      <footer className="mt-section flex flex-wrap items-center justify-between gap-gutter-xs border-t border-dark-outline-variant/60 pt-gutter-md font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
        <span>
          {health ? `API ${health.status} · v${health.version}` : error ? "API unreachable" : "Connecting..."}
        </span>
        <div className="flex items-center gap-gutter-sm">
          {onOpenDisclaimer && (
            <button
              type="button"
              onClick={onOpenDisclaimer}
              className="font-label text-label-sm text-dark-on-surface-variant hover:text-dark-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
            >
              Disclaimer
            </button>
          )}
          {onOpenPrivacy && (
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="font-label text-label-sm text-dark-on-surface-variant hover:text-dark-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
            >
              Privacy
            </button>
          )}
          <span>PWA</span>
        </div>
      </footer>
    </div>
  );
}
