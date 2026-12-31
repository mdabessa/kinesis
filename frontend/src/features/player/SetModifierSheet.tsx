import { useEffect, useState } from "react";
import type { MeasurementType, SessionSetRead, SessionSetUpdate } from "../../api/client";
import { BottomSheet, Button, Stepper } from "../../components/ui";
import {
  formatDurationValue,
  isRepMeasurement,
  isUnilateralMeasurement,
} from "../../utils/sessionFormat";

const BAND_OPTIONS = [null, "Light", "Medium", "Heavy"] as const;
const RPE_OPTIONS = [null, 6, 7, 8, 9, 10] as const;

export interface SetModifierSheetProps {
  set: SessionSetRead | null;
  measurementType: MeasurementType;
  onClose: () => void;
  onSave: (setId: number, patch: SessionSetUpdate) => Promise<void>;
  onDelete: (setId: number) => Promise<void>;
}

export function SetModifierSheet({
  set,
  measurementType,
  onClose,
  onSave,
  onDelete,
}: SetModifierSheetProps) {
  const [reps, setReps] = useState(0);
  const [repsOther, setRepsOther] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [durationOther, setDurationOther] = useState(0);
  const [weightKg, setWeightKg] = useState(0);
  const [lengthM, setLengthM] = useState(0);
  const [bandAssistance, setBandAssistance] = useState<string | null>(null);
  const [rpe, setRpe] = useState<number | null>(null);
  const [isEccentric, setIsEccentric] = useState(false);
  const [isSkipped, setIsSkipped] = useState(false);
  const [tempo, setTempo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!set) return;
    const baseReps = set.reps ?? 0;
    const baseDur = set.duration_seconds ?? 0;
    setReps(baseReps);
    setRepsOther(set.reps_other_side ?? baseReps);
    setDurationSeconds(baseDur);
    setDurationOther(set.duration_other_side ?? baseDur);
    setWeightKg(set.weight_kg ?? 0);
    setLengthM(set.length_m ?? 0);
    setBandAssistance(set.band_assistance);
    setRpe(set.rpe);
    setIsEccentric(set.is_eccentric);
    setIsSkipped(set.is_skipped);
    setTempo(set.tempo ?? "");
    setBusy(false);
    setError(null);
  }, [set]);

  if (!set) return null;

  const repBased = isRepMeasurement(measurementType);
  const unilateral = isUnilateralMeasurement(measurementType);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave(set.id, {
        reps: repBased ? reps : null,
        reps_other_side: repBased && unilateral ? repsOther : null,
        duration_seconds: repBased ? null : durationSeconds,
        duration_other_side: repBased ? null : unilateral ? durationOther : null,
        weight_kg: weightKg > 0 ? weightKg : null,
        length_m: lengthM > 0 ? Number(lengthM.toFixed(2)) : null,
        band_assistance: bandAssistance,
        rpe,
        is_eccentric: isEccentric,
        is_skipped: isSkipped,
        tempo: tempo.trim() || null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save set.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDelete(set.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete set.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={`Set #${set.set_order}`}
      footer={
        <div className="flex flex-col gap-gutter-sm">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={busy}
            onClick={() => void handleSave()}
          >
            {busy ? "Saving..." : "Save Set"}
          </Button>
          <Button
            variant="destructive"
            size="lg"
            fullWidth
            disabled={busy}
            onClick={() => void handleDelete()}
          >
            Delete Set
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-gutter-md">
        {error && (
          <div
            role="alert"
            className="rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
          >
            {error}
          </div>
        )}

        {repBased && !unilateral && (
          <Stepper
            label="Reps"
            valueLabel={`${reps}`}
            canDecrement={reps > 0}
            canIncrement={reps < 5000}
            onDecrement={() => setReps((prev) => Math.max(0, prev - 1))}
            onIncrement={() => setReps((prev) => Math.min(5000, prev + 1))}
            presets={[5, 8, 10, 12, 15, 20].map((v) => ({
              label: `${v}`,
              active: reps === v,
              onSelect: () => setReps(v),
            }))}
          />
        )}

        {repBased && unilateral && (
          <div className="flex flex-col gap-gutter-sm">
            <Stepper
              label="Left (L) Reps"
              valueLabel={`${reps} L`}
              canDecrement={reps > 0}
              canIncrement={reps < 5000}
              onDecrement={() => setReps((prev) => Math.max(0, prev - 1))}
              onIncrement={() => setReps((prev) => Math.min(5000, prev + 1))}
            />
            <Stepper
              label="Right (R) Reps"
              valueLabel={`${repsOther} R`}
              canDecrement={repsOther > 0}
              canIncrement={repsOther < 5000}
              onDecrement={() => setRepsOther((prev) => Math.max(0, prev - 1))}
              onIncrement={() => setRepsOther((prev) => Math.min(5000, prev + 1))}
            />
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => setRepsOther(reps)}
            >
              Match R = L ({reps})
            </Button>
          </div>
        )}

        {!repBased && !unilateral && (
          <Stepper
            label="Duration (sec)"
            valueLabel={formatDurationValue(durationSeconds)}
            canDecrement={durationSeconds > 0}
            canIncrement={durationSeconds < 86400}
            onDecrement={() => setDurationSeconds((prev) => Math.max(0, prev - 5))}
            onIncrement={() => setDurationSeconds((prev) => Math.min(86400, prev + 5))}
            presets={[15, 20, 30, 45, 60].map((v) => ({
              label: `${v}s`,
              active: durationSeconds === v,
              onSelect: () => setDurationSeconds(v),
            }))}
          />
        )}

        {!repBased && unilateral && (
          <div className="flex flex-col gap-gutter-sm">
            <Stepper
              label="Left (L) Hold"
              valueLabel={`${formatDurationValue(durationSeconds)} L`}
              canDecrement={durationSeconds > 0}
              canIncrement={durationSeconds < 86400}
              onDecrement={() => setDurationSeconds((prev) => Math.max(0, prev - 5))}
              onIncrement={() => setDurationSeconds((prev) => Math.min(86400, prev + 5))}
            />
            <Stepper
              label="Right (R) Hold"
              valueLabel={`${formatDurationValue(durationOther)} R`}
              canDecrement={durationOther > 0}
              canIncrement={durationOther < 86400}
              onDecrement={() => setDurationOther((prev) => Math.max(0, prev - 5))}
              onIncrement={() => setDurationOther((prev) => Math.min(86400, prev + 5))}
            />
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => setDurationOther(durationSeconds)}
            >
              Match R = L ({formatDurationValue(durationSeconds)})
            </Button>
          </div>
        )}

        <Stepper
          label="Added Weight"
          valueLabel={weightKg > 0 ? `+${weightKg} kg` : "BW"}
          canDecrement={weightKg > 0}
          canIncrement={weightKg < 500}
          onDecrement={() => setWeightKg((prev) => Math.max(0, prev - 1))}
          onIncrement={() => setWeightKg((prev) => Math.min(500, prev + 1))}
          presets={[
            { label: "BW", active: weightKg === 0, onSelect: () => setWeightKg(0) },
            { label: "+6 kg", active: weightKg === 6, onSelect: () => setWeightKg(6) },
            { label: "+12 kg", active: weightKg === 12, onSelect: () => setWeightKg(12) },
            { label: "+16 kg", active: weightKg === 16, onSelect: () => setWeightKg(16) },
          ]}
        />

        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Band Assistance
          </span>
          <div className="grid grid-cols-4 gap-gutter-xs">
            {BAND_OPTIONS.map((band) => {
              const active = bandAssistance === band;
              return (
                <button
                  key={band ?? "none"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setBandAssistance(band)}
                  className={[
                    "min-h-12 rounded-md border font-label text-label-sm",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                    active
                      ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                      : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
                  ].join(" ")}
                >
                  {band ?? "None"}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            RPE
          </span>
          <div className="grid grid-cols-6 gap-1">
            {RPE_OPTIONS.map((value) => {
              const active = rpe === value;
              return (
                <button
                  key={value ?? "none"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRpe(value)}
                  className={[
                    "min-h-12 rounded-md border font-mono text-mono-sm tabular-nums",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                    active
                      ? "border-dark-secondary/60 bg-dark-secondary-container text-dark-on-secondary-container"
                      : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
                  ].join(" ")}
                >
                  {value ?? "—"}
                </button>
              );
            })}
          </div>
        </div>

        <Stepper
          label="Elevation / Length"
          valueLabel={lengthM > 0 ? `${lengthM.toFixed(2)}m` : "None"}
          canDecrement={lengthM > 0}
          canIncrement={lengthM < 10}
          onDecrement={() => setLengthM((prev) => Math.max(0, Number((prev - 0.05).toFixed(2))))}
          onIncrement={() => setLengthM((prev) => Math.min(10, Number((prev + 0.05).toFixed(2))))}
          presets={[
            { label: "None", active: lengthM === 0, onSelect: () => setLengthM(0) },
            { label: "0.25m", active: lengthM === 0.25, onSelect: () => setLengthM(0.25) },
            { label: "0.50m", active: lengthM === 0.5, onSelect: () => setLengthM(0.5) },
            { label: "1.00m", active: lengthM === 1, onSelect: () => setLengthM(1) },
          ]}
        />

        <div className="grid grid-cols-2 gap-gutter-sm">
          <button
            type="button"
            aria-pressed={isEccentric}
            onClick={() => setIsEccentric((prev) => !prev)}
            className={[
              "min-h-12 rounded-md border font-label text-label-md",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              isEccentric
                ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
            ].join(" ")}
          >
            Eccentric (Ecc)
          </button>
          <button
            type="button"
            aria-pressed={isSkipped}
            onClick={() => setIsSkipped((prev) => !prev)}
            className={[
              "min-h-12 rounded-md border font-label text-label-md",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              isSkipped
                ? "border-dark-tertiary/60 bg-dark-tertiary-container text-dark-on-tertiary-container"
                : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
            ].join(" ")}
          >
            Skipped
          </button>
        </div>

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Tempo (optional)
          </span>
          <input
            type="text"
            value={tempo}
            onChange={(e) => setTempo(e.target.value)}
            placeholder="e.g., 3-1-1-0"
            className="min-h-12 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md font-mono text-mono-md text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
        </label>
      </div>
    </BottomSheet>
  );
}
