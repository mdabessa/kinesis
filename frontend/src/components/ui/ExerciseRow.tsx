import type { ReactNode } from "react";
import type { ExerciseSummary, MasteryStatus } from "../../api/client";
import {
  formatMeasurementType,
  formatMovementFamily,
} from "../../utils/exerciseLabels";
import { formatMasteryStatus, masteryChipVariant } from "../../utils/masteryFormat";
import { ChevronRightIcon } from "../Icons";
import { Chip } from "./Chip";

export interface ExerciseRowProps {
  exercise: ExerciseSummary;
  masteryStatus?: MasteryStatus;
  onClick: () => void;
  trailing?: ReactNode;
  className?: string;
}

export function ExerciseRow({
  exercise,
  masteryStatus,
  onClick,
  trailing,
  className = "",
}: ExerciseRowProps) {
  const isPlaceholder = exercise.origin === "imported_placeholder";
  const isCustom = exercise.origin === "user_custom";

  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "flex w-full items-center justify-between gap-gutter-sm rounded-lg",
        "border border-dark-outline-variant bg-dark-surface-container px-gutter-md py-gutter-sm text-left",
        "transition-colors duration-tap-feedback ease-tap-feedback",
        "hover:bg-dark-surface-container-high active:bg-dark-surface-bright",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate font-title text-title-md text-dark-on-surface">
          {exercise.name}
        </div>
        {exercise.aliases.length > 0 && (
          <div className="truncate text-body-md text-dark-on-surface-variant">
            aka: {exercise.aliases.join(", ")}
          </div>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-gutter-xs">
          {exercise.movement_family && (
            <Chip variant="default">
              {formatMovementFamily(exercise.movement_family)}
            </Chip>
          )}
          <Chip variant="secondary">
            {formatMeasurementType(exercise.measurement_type)}
          </Chip>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
            Lv {exercise.difficulty}
          </span>
          {isPlaceholder && (
            <Chip variant="placeholder">imported_placeholder</Chip>
          )}
          {isCustom && <Chip variant="primary">Custom</Chip>}
          {(masteryStatus === "mastered" || masteryStatus === "working_on") && (
            <Chip variant={masteryChipVariant(masteryStatus)}>
              {formatMasteryStatus(masteryStatus)}
            </Chip>
          )}
        </div>
      </div>

      <div className="shrink-0 text-dark-on-surface-variant">
        {trailing ?? <ChevronRightIcon className="h-5 w-5" />}
      </div>
    </button>
  );
}
