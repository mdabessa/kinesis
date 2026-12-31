import type { SessionRead, SessionSummary } from "../../api/client";
import { ChevronDownIcon, WifiOffIcon } from "../../components/Icons";
import { Button, Card, Chip, EmptyState, SectionHeader } from "../../components/ui";
import { formatElapsed } from "../../utils/format";

export interface ActiveWorkoutShellProps {
  session: SessionSummary;
  sessionDetail: SessionRead | null;
  elapsedSeconds: number;
  isOnline: boolean;
  onMinimize: () => void;
}

export function ActiveWorkoutShell({
  session,
  sessionDetail,
  elapsedSeconds,
  isOnline,
  onMinimize,
}: ActiveWorkoutShellProps) {
  const exercises = sessionDetail?.exercises ?? [];

  return (
    <div className="flex min-h-screen justify-center bg-dark-surface text-dark-on-surface">
      <div className="flex w-full max-w-md flex-col px-page-margin py-gutter-md">
        <header className="flex items-center justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-sm">
          <div className="flex min-w-0 items-center gap-gutter-xs">
            <Button
              variant="icon"
              size="md"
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
              <div className="font-mono text-mono-md text-dark-secondary tabular-nums">
                {formatElapsed(elapsedSeconds)}
              </div>
            </div>
          </div>

          <Chip variant="primary" uppercase>
            Active
          </Chip>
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

        <main className="flex flex-1 flex-col">
          <SectionHeader
            title="Session Overview"
            count={exercises.length || session.exercise_count}
          />
          <Card variant="focus" className="grid grid-cols-2 gap-gutter-sm">
            <div className="rounded-md border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md">
              <div className="font-mono text-mono-lg text-dark-primary tabular-nums">
                {session.completed_sets}/{session.total_sets}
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
          </Card>

          <SectionHeader title="Planned Exercises" count={exercises.length} />
          {exercises.length > 0 ? (
            <div className="flex flex-col gap-gutter-sm">
              {exercises.map((item) => (
                <Card
                  key={item.id}
                  variant="default"
                  className="flex items-center justify-between gap-gutter-sm py-gutter-sm"
                >
                  <div className="min-w-0">
                    <div className="truncate font-title text-title-md text-dark-on-surface">
                      {item.exercise.name}
                    </div>
                    <div className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                      {item.section.toUpperCase()} · {item.sets.length} sets
                    </div>
                  </div>
                  <Chip variant="default">
                    {item.sets.filter((s) => s.completed_at !== null).length}/{item.sets.length}
                  </Chip>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Ready to log"
              description="Full interactive set logging, progression swaps, and rest timers arrive in T-016 and T-017. Minimize anytime to browse tabs while this session stays active."
            />
          )}
        </main>
      </div>
    </div>
  );
}
