import type { MeasurementType, SessionSetRead } from "../../api/client";
import {
  formatDurationValue,
  isRepMeasurement,
  isUnilateralMeasurement,
} from "../../utils/sessionFormat";
import { CheckIcon } from "../Icons";
import { Chip } from "./Chip";

export interface SetRowProps {
  set: SessionSetRead;
  measurementType: MeasurementType;
  disabled?: boolean;
  onToggleComplete: () => void;
  onEdit: () => void;
}

export function SetRow({
  set,
  measurementType,
  disabled = false,
  onToggleComplete,
  onEdit,
}: SetRowProps) {
  const isCompleted = set.completed_at !== null;
  const unilateral = isUnilateralMeasurement(measurementType);
  const repBased = isRepMeasurement(measurementType);

  const leftText = repBased
    ? `${set.reps ?? 0}`
    : formatDurationValue(set.duration_seconds ?? 0);
  const rightText = repBased
    ? `${set.reps_other_side ?? set.reps ?? 0}`
    : formatDurationValue(set.duration_other_side ?? set.duration_seconds ?? 0);

  const hasModifiers =
    (set.weight_kg !== null && set.weight_kg > 0) ||
    Boolean(set.band_assistance) ||
    (set.length_m !== null && set.length_m > 0) ||
    set.is_eccentric ||
    set.rpe !== null ||
    set.is_skipped;

  return (
    <div
      className={[
        "flex items-center gap-gutter-sm rounded-lg border px-gutter-sm py-gutter-xs",
        isCompleted
          ? "border-dark-primary/50 bg-dark-primary-container/25"
          : "border-dark-outline-variant bg-dark-surface-container",
      ].join(" ")}
    >
      <span className="w-7 shrink-0 text-center font-mono text-mono-md text-dark-on-surface-variant tabular-nums">
        #{set.set_order}
      </span>

      <button
        type="button"
        disabled={disabled}
        onClick={onEdit}
        aria-label={`Edit set ${set.set_order}`}
        className={[
          "flex min-h-12 min-w-0 flex-1 flex-col justify-center gap-1 rounded-md px-gutter-sm py-1 text-left",
          "transition-colors duration-tap-feedback ease-tap-feedback",
          "hover:bg-dark-surface-container-high active:bg-dark-surface-bright",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
          "disabled:opacity-50",
        ].join(" ")}
      >
        {unilateral ? (
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="inline-flex items-center gap-1 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-sm py-0.5 font-mono text-mono-md text-dark-on-surface tabular-nums">
              {leftText} <span className="text-dark-secondary">L</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-sm py-0.5 font-mono text-mono-md text-dark-on-surface tabular-nums">
              {rightText} <span className="text-dark-secondary">R</span>
            </span>
          </div>
        ) : (
          <div className="font-mono text-mono-md text-dark-on-surface tabular-nums">
            {repBased ? `${set.reps ?? 0} reps` : formatDurationValue(set.duration_seconds ?? 0)}
          </div>
        )}

        {hasModifiers && (
          <div className="flex flex-wrap items-center gap-1">
            {set.weight_kg !== null && set.weight_kg > 0 && (
              <Chip variant="secondary" className="font-mono text-mono-sm tabular-nums">
                +{set.weight_kg} kg
              </Chip>
            )}
            {set.band_assistance && (
              <Chip variant="default">Band: {set.band_assistance}</Chip>
            )}
            {set.length_m !== null && set.length_m > 0 && (
              <Chip variant="default" className="font-mono text-mono-sm tabular-nums">
                {set.length_m} m
              </Chip>
            )}
            {set.is_eccentric && <Chip variant="default">Ecc</Chip>}
            {set.rpe !== null && (
              <Chip variant="default" className="font-mono text-mono-sm tabular-nums">
                RPE {set.rpe}
              </Chip>
            )}
            {set.is_skipped && <Chip variant="placeholder">Skipped</Chip>}
          </div>
        )}
      </button>

      <button
        type="button"
        disabled={disabled}
        aria-pressed={isCompleted}
        aria-label={isCompleted ? `Undo set ${set.set_order}` : `Complete set ${set.set_order}`}
        onClick={onToggleComplete}
        className={[
          "flex h-12 w-12 min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md border",
          "transition-[background-color,transform] duration-tap-feedback ease-tap-feedback",
          "active:scale-[0.96] disabled:opacity-50",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
          isCompleted
            ? "border-transparent bg-dark-primary text-dark-on-primary"
            : "border-dark-outline-variant bg-dark-surface-container-high text-dark-on-surface-variant hover:text-dark-on-surface",
        ].join(" ")}
      >
        <CheckIcon className="h-5 w-5" />
      </button>
    </div>
  );
}
