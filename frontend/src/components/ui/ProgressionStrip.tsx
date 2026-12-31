import type { ExerciseSummary } from "../../api/client";

export interface ProgressionStripProps {
  currentName: string;
  regressions: readonly ExerciseSummary[];
  progressions: readonly ExerciseSummary[];
  onSelectExercise?: (id: number) => void;
  className?: string;
}

export function ProgressionStrip({
  currentName,
  regressions,
  progressions,
  onSelectExercise,
  className = "",
}: ProgressionStripProps) {
  if (regressions.length === 0 && progressions.length === 0) {
    return null;
  }

  // Show regressions from easier -> closer, then current, then progressions harder
  const orderedRegressions = [...regressions].reverse();

  return (
    <div
      aria-label="Progression chain"
      className={[
        "flex items-center gap-gutter-xs overflow-x-auto pb-1",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {orderedRegressions.map((ex, idx) => (
        <div key={`reg-${ex.id}`} className="flex shrink-0 items-center gap-gutter-xs">
          {idx > 0 && (
            <span aria-hidden="true" className="font-mono text-mono-sm text-dark-outline">
              →
            </span>
          )}
          {onSelectExercise ? (
            <button
              type="button"
              onClick={() => onSelectExercise(ex.id)}
              className="min-h-11 rounded-full border border-dark-outline-variant bg-dark-surface-container-highest px-gutter-md font-label text-label-sm text-dark-on-surface-variant transition-colors duration-tap-feedback ease-tap-feedback hover:border-dark-outline hover:text-dark-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary whitespace-nowrap"
            >
              {ex.name}
            </button>
          ) : (
            <span className="inline-flex min-h-8 items-center rounded-full border border-dark-outline-variant bg-dark-surface-container-highest px-gutter-md font-label text-label-sm text-dark-on-surface-variant whitespace-nowrap">
              {ex.name}
            </span>
          )}
        </div>
      ))}

      {orderedRegressions.length > 0 && (
        <span aria-hidden="true" className="shrink-0 font-mono text-mono-sm text-dark-outline">
          →
        </span>
      )}

      <span
        aria-current="step"
        className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-dark-primary/60 bg-dark-primary-container px-gutter-md font-label text-label-sm text-dark-on-primary-container whitespace-nowrap"
      >
        {currentName}
      </span>

      {progressions.map((ex) => (
        <div key={`prog-${ex.id}`} className="flex shrink-0 items-center gap-gutter-xs">
          <span aria-hidden="true" className="font-mono text-mono-sm text-dark-outline">
            →
          </span>
          {onSelectExercise ? (
            <button
              type="button"
              onClick={() => onSelectExercise(ex.id)}
              className="min-h-11 rounded-full border border-dark-outline-variant bg-dark-surface-container-highest px-gutter-md font-label text-label-sm text-dark-on-surface-variant transition-colors duration-tap-feedback ease-tap-feedback hover:border-dark-outline hover:text-dark-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary whitespace-nowrap"
            >
              {ex.name}
            </button>
          ) : (
            <span className="inline-flex min-h-8 items-center rounded-full border border-dark-outline-variant bg-dark-surface-container-highest px-gutter-md font-label text-label-sm text-dark-on-surface-variant whitespace-nowrap">
              {ex.name}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
