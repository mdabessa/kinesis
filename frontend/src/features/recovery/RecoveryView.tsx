import { useCallback, useEffect, useState } from "react";
import {
  fetchWeeklyRecovery,
  type RecoveryStatus,
  type WeeklyRecoveryResponse,
} from "../../api/client";
import { ActivityIcon, ArrowLeftIcon } from "../../components/Icons";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  MetricStrip,
  SectionHeader,
} from "../../components/ui";
import {
  formatAnatomyLabel,
  formatHoursAgo,
  formatRecoveryStatus,
  recoveryChipVariant,
} from "../../utils/recoveryFormat";

export interface RecoveryViewProps {
  onBack: () => void;
}

type SectionFilter = "all" | "joints" | "muscles";

function barColorClass(status: RecoveryStatus): string {
  switch (status) {
    case "caution":
      return "bg-dark-error";
    case "recovering":
      return "bg-dark-tertiary";
    case "fresh":
      return "bg-dark-primary";
    case "untrained":
      return "bg-dark-surface-container-highest";
  }
}

export function RecoveryView({ onBack }: RecoveryViewProps) {
  const [windowDays, setWindowDays] = useState<7 | 14>(7);
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>("all");
  const [data, setData] = useState<WeeklyRecoveryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRecovery = useCallback(async (days: 7 | 14) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWeeklyRecovery({ days });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load recovery data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecovery(windowDays);
  }, [windowDays, loadRecovery]);

  const scale = windowDays / 7;
  const maxJointLoad = 24 * scale;
  const maxMuscleEff = 18 * scale;

  const activeJoints = data?.joints.filter((j) => j.total_sets > 0) ?? [];
  const restedJoints = data?.joints.filter((j) => j.total_sets === 0) ?? [];
  const activeMuscles = data?.muscles.filter((m) => m.effective_sets > 0) ?? [];
  const untrainedMuscles = data?.muscles.filter((m) => m.effective_sets === 0) ?? [];

  return (
    <div className="flex flex-col">
      <header className="mb-gutter-md flex items-center justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-sm">
        <div className="flex min-w-0 items-center gap-gutter-xs">
          <Button
            variant="icon"
            size="md"
            aria-label="Back"
            onClick={onBack}
            className="shrink-0"
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <h1 className="font-display text-headline-lg text-dark-on-surface">
              Volume &amp; Recovery
            </h1>
            <p className="text-body-md text-dark-on-surface-variant">
              Muscle sets &amp; tendon load
            </p>
          </div>
        </div>

        <div aria-label="Window selector" className="inline-flex shrink-0 items-center gap-1">
          {([7, 14] as const).map((days) => {
            const active = windowDays === days;
            return (
              <button
                key={days}
                type="button"
                aria-pressed={active}
                onClick={() => setWindowDays(days)}
                className={[
                  "min-h-11 rounded-full border px-gutter-md font-mono text-mono-sm tabular-nums transition-colors duration-tap-feedback ease-tap-feedback",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                  active
                    ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                    : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
                ].join(" ")}
              >
                {days}d
              </button>
            );
          })}
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="mb-gutter-md flex items-center justify-between gap-gutter-sm rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
        >
          <span className="min-w-0 truncate">{error}</span>
          <Button
            variant="secondary"
            size="md"
            onClick={() => void loadRecovery(windowDays)}
            className="shrink-0"
          >
            Retry
          </Button>
        </div>
      )}

      {loading && !data ? (
        <Card variant="low" className="py-gutter-xl text-center">
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Computing recovery snapshot...
          </p>
        </Card>
      ) : data ? (
        <>
          <MetricStrip
            ariaLabel="Weekly recovery summary"
            items={[
              { label: "Sessions", value: data.summary.sessions_count, tone: "primary" },
              { label: "Sets", value: data.summary.total_sets },
              { label: "Muscles", value: data.summary.active_muscles, tone: "secondary" },
              {
                label: "Joint Alerts",
                value: data.summary.caution_joints,
                tone: data.summary.caution_joints > 0 ? "pr" : "default",
              },
            ]}
          />

          <SectionHeader title="Recovery Insights" />
          <Card
            variant={data.summary.caution_joints > 0 ? "focus" : "default"}
            className={[
              "flex flex-col gap-gutter-xs",
              data.summary.caution_joints > 0 ? "border-dark-error/50" : "",
            ].join(" ")}
          >
            <ul className="flex flex-col gap-1.5 text-body-md text-dark-on-surface">
              {data.alerts.map((alert) => (
                <li key={alert} className="flex items-start gap-gutter-xs">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-dark-primary" />
                  <span>{alert}</span>
                </li>
              ))}
            </ul>
          </Card>

          <div
            aria-label="Recovery view filter"
            className="mt-gutter-md flex items-center gap-gutter-xs overflow-x-auto pb-1"
          >
            {(
              [
                { value: "all", label: "All" },
                { value: "joints", label: "Joints & Tendons" },
                { value: "muscles", label: "Muscles" },
              ] as const
            ).map((opt) => {
              const active = sectionFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSectionFilter(opt.value)}
                  className={[
                    "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm whitespace-nowrap transition-colors duration-tap-feedback ease-tap-feedback",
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

          {data.summary.sessions_count === 0 ? (
            <div className="mt-gutter-md">
              <EmptyState
                icon={<ActivityIcon className="h-5 w-5" />}
                title="No workouts in this window"
                description={`Complete a workout within the last ${windowDays} days to track weekly muscle volume and joint/tendon recovery.`}
              />
            </div>
          ) : (
            <>
              {(sectionFilter === "all" || sectionFilter === "joints") && (
                <section aria-label="Joints and tendons">
                  <SectionHeader title="Joints & Tendons" count={activeJoints.length} />
                  <div className="flex flex-col gap-gutter-sm">
                    {activeJoints.map((item) => {
                      const pct = Math.min(100, Math.round((item.stress_score / maxJointLoad) * 100));
                      return (
                        <Card key={item.joint} variant="default" className="flex flex-col gap-gutter-xs">
                          <div className="flex items-center justify-between gap-gutter-sm">
                            <span className="font-headline text-title-md text-dark-on-surface">
                              {formatAnatomyLabel(item.joint)}
                            </span>
                            <Chip variant={recoveryChipVariant(item.status)}>
                              {formatRecoveryStatus(item.status)}
                            </Chip>
                          </div>

                          <div
                            role="progressbar"
                            aria-label={`${formatAnatomyLabel(item.joint)} load`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={pct}
                            className="h-2 w-full overflow-hidden rounded-full border border-dark-outline-variant bg-dark-surface-container-lowest"
                          >
                            <div
                              className={["h-full", barColorClass(item.status)].join(" ")}
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                            <span>{item.stress_score} load</span>
                            <span>·</span>
                            <span>{item.total_sets} sets</span>
                            {item.high_load_sets > 0 && (
                              <>
                                <span>·</span>
                                <span>{item.high_load_sets} heavy</span>
                              </>
                            )}
                            <span>·</span>
                            <span>{formatHoursAgo(item.hours_since_last)}</span>
                          </div>

                          {item.top_exercises.length > 0 && (
                            <p className="truncate text-body-sm text-dark-on-surface-variant">
                              {item.top_exercises.join(" · ")}
                            </p>
                          )}
                        </Card>
                      );
                    })}

                    {restedJoints.length > 0 && (
                      <div className="flex flex-wrap items-center gap-gutter-xs pt-1">
                        <span className="font-label text-label-sm text-dark-on-surface-variant">
                          Rested joints:
                        </span>
                        {restedJoints.map((j) => (
                          <Chip key={j.joint} variant="default">
                            {formatAnatomyLabel(j.joint)}
                          </Chip>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {(sectionFilter === "all" || sectionFilter === "muscles") && (
                <section aria-label="Muscle volume">
                  <SectionHeader title="Muscle Volume" count={activeMuscles.length} />
                  <div className="flex flex-col gap-gutter-sm">
                    {activeMuscles.map((item) => {
                      const pct = Math.min(100, Math.round((item.effective_sets / maxMuscleEff) * 100));
                      return (
                        <Card key={item.muscle} variant="default" className="flex flex-col gap-gutter-xs">
                          <div className="flex items-center justify-between gap-gutter-sm">
                            <span className="font-headline text-title-md text-dark-on-surface">
                              {formatAnatomyLabel(item.muscle)}
                            </span>
                            <Chip variant={recoveryChipVariant(item.status)}>
                              {formatRecoveryStatus(item.status)}
                            </Chip>
                          </div>

                          <div
                            role="progressbar"
                            aria-label={`${formatAnatomyLabel(item.muscle)} volume`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={pct}
                            className="h-2 w-full overflow-hidden rounded-full border border-dark-outline-variant bg-dark-surface-container-lowest"
                          >
                            <div
                              className={["h-full", barColorClass(item.status)].join(" ")}
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                            <span>{item.effective_sets} eff</span>
                            <span>·</span>
                            <span>
                              {item.primary_sets}p + {item.secondary_sets}s
                            </span>
                            <span>·</span>
                            <span>{formatHoursAgo(item.hours_since_last)}</span>
                          </div>

                          {item.top_exercises.length > 0 && (
                            <p className="truncate text-body-sm text-dark-on-surface-variant">
                              {item.top_exercises.join(" · ")}
                            </p>
                          )}
                        </Card>
                      );
                    })}

                    {untrainedMuscles.length > 0 && (
                      <div className="flex flex-wrap items-center gap-gutter-xs pt-1">
                        <span className="font-label text-label-sm text-dark-on-surface-variant">
                          Untrained:
                        </span>
                        {untrainedMuscles.map((m) => (
                          <Chip key={m.muscle} variant="default">
                            {formatAnatomyLabel(m.muscle)}
                          </Chip>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
