import { MinusIcon, PlusIcon } from "../Icons";
import { Button } from "./Button";

export interface StepperPreset {
  label: string;
  active: boolean;
  onSelect: () => void;
}

export interface StepperProps {
  label: string;
  valueLabel: string;
  onDecrement: () => void;
  onIncrement: () => void;
  canDecrement?: boolean;
  canIncrement?: boolean;
  decrementLabel?: string;
  incrementLabel?: string;
  presets?: readonly StepperPreset[];
  className?: string;
}

export function Stepper({
  label,
  valueLabel,
  onDecrement,
  onIncrement,
  canDecrement = true,
  canIncrement = true,
  decrementLabel,
  incrementLabel,
  presets,
  className = "",
}: StepperProps) {
  return (
    <div
      className={[
        "flex flex-col gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container p-gutter-md",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="flex items-center justify-between gap-gutter-md">
        <div>
          <div className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            {label}
          </div>
          <div className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
            {valueLabel}
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <Button
            variant="secondary"
            size="md"
            aria-label={decrementLabel ?? `Decrease ${label}`}
            disabled={!canDecrement}
            onClick={onDecrement}
            className="min-w-11 px-0"
          >
            <MinusIcon className="h-4 w-4" />
          </Button>
          <Button
            variant="secondary"
            size="md"
            aria-label={incrementLabel ?? `Increase ${label}`}
            disabled={!canIncrement}
            onClick={onIncrement}
            className="min-w-11 px-0"
          >
            <PlusIcon className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {presets && presets.length > 0 && (
        <div className="flex flex-wrap gap-gutter-xs">
          {presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              aria-pressed={preset.active}
              onClick={preset.onSelect}
              className={[
                "min-h-11 rounded-full border px-gutter-md font-mono text-mono-sm tabular-nums transition-colors duration-tap-feedback ease-tap-feedback",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                preset.active
                  ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                  : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant hover:text-dark-on-surface",
              ].join(" ")}
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
