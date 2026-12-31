import { formatElapsed } from "../../utils/format";
import { ChevronUpIcon, ClockIcon } from "../Icons";

export interface ActiveSessionMiniBarProps {
  sessionTitle: string;
  currentExercise?: string | null;
  elapsedSeconds: number;
  restRemainingSeconds?: number | null;
  onExpand: () => void;
}

export function ActiveSessionMiniBar({
  sessionTitle,
  currentExercise,
  elapsedSeconds,
  restRemainingSeconds,
  onExpand,
}: ActiveSessionMiniBarProps) {
  const hasRest = typeof restRemainingSeconds === "number" && restRemainingSeconds > 0;

  return (
    <button
      type="button"
      onClick={onExpand}
      aria-label={`Resume ${sessionTitle}`}
      className={[
        "flex min-h-12 w-full items-center justify-between gap-gutter-sm",
        "border-t-2 border-t-dark-primary border-b border-b-dark-outline-variant",
        "bg-dark-surface-container-high px-page-margin py-gutter-sm text-left",
        "transition-colors duration-tap-feedback ease-tap-feedback",
        "active:bg-dark-surface-bright",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-dark-primary",
      ].join(" ")}
    >
      <div className="flex min-w-0 items-center gap-gutter-sm">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full bg-dark-primary"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <div className="truncate font-title text-title-md text-dark-on-surface">
            {sessionTitle}
            {currentExercise ? (
              <span className="text-dark-on-surface-variant"> · {currentExercise}</span>
            ) : null}
          </div>
          <div className="flex items-center gap-gutter-sm font-mono text-mono-sm text-dark-secondary tabular-nums">
            <span>{formatElapsed(elapsedSeconds)}</span>
            {hasRest && (
              <span className="inline-flex items-center gap-1 rounded-full border border-dark-secondary/40 bg-dark-secondary-container px-gutter-sm py-0.5 text-dark-on-secondary-container">
                <ClockIcon className="h-3 w-3" />
                {formatElapsed(restRemainingSeconds)}
              </span>
            )}
          </div>
        </div>
      </div>

      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-dark-outline-variant bg-dark-surface-container text-dark-primary">
        <ChevronUpIcon className="h-5 w-5" />
      </span>
    </button>
  );
}
