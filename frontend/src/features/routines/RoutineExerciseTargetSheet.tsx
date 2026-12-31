import { useEffect, useState } from "react";
import type { ExerciseSummary, WorkoutSection } from "../../api/client";
import { BottomSheet, Button, Stepper } from "../../components/ui";
import { WORKOUT_SECTIONS } from "../../utils/routineFormat";

export interface DraftRoutineExercise {
  localKey: string;
  exercise_id: number;
  exercise: ExerciseSummary;
  section: WorkoutSection;
  target_sets: number;
  target_reps: number | null;
  target_duration_seconds: number | null;
  target_weight_kg: number | null;
  target_rest_seconds: number | null;
  equipment_override: string | null;
  notes: string;
}

export interface RoutineExerciseTargetSheetProps {
  item: DraftRoutineExercise | null;
  onClose: () => void;
  onSave: (updated: DraftRoutineExercise) => void;
}

export function RoutineExerciseTargetSheet({
  item,
  onClose,
  onSave,
}: RoutineExerciseTargetSheetProps) {
  const [section, setSection] = useState<WorkoutSection>("main");
  const [sets, setSets] = useState(3);
  const [reps, setReps] = useState(10);
  const [durationSeconds, setDurationSeconds] = useState(20);
  const [durationUnit, setDurationUnit] = useState<"seconds" | "minutes">("seconds");
  const [weightKg, setWeightKg] = useState(0);
  const [restSeconds, setRestSeconds] = useState(90);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!item) return;
    setSection(item.section);
    setSets(item.target_sets);
    setReps(item.target_reps ?? 10);
    const secs = item.target_duration_seconds ?? (item.exercise.measurement_type === "duration_seconds" ? 600 : 20);
    setDurationSeconds(secs);
    setDurationUnit(
      item.exercise.measurement_type === "duration_seconds" && secs >= 60 && secs % 60 === 0
        ? "minutes"
        : "seconds",
    );
    setWeightKg(item.target_weight_kg ?? 0);
    setRestSeconds(item.target_rest_seconds ?? 0);
    setNotes(item.notes);
  }, [item]);

  if (!item) return null;

  const isRepBased =
    item.exercise.measurement_type === "reps" ||
    item.exercise.measurement_type === "reps_unilateral";
  const isHoldBased =
    item.exercise.measurement_type === "hold_seconds" ||
    item.exercise.measurement_type === "hold_unilateral";
  const isDurationBased = item.exercise.measurement_type === "duration_seconds";

  const handleDone = () => {
    onSave({
      ...item,
      section,
      target_sets: sets,
      target_reps: isRepBased ? reps : null,
      target_duration_seconds: isRepBased ? null : durationSeconds,
      target_weight_kg: weightKg > 0 ? weightKg : null,
      target_rest_seconds: restSeconds > 0 ? restSeconds : null,
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={item.exercise.name}
      footer={
        <Button variant="primary" size="lg" fullWidth onClick={handleDone}>
          Done
        </Button>
      }
    >
      <div className="flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Section
          </span>
          <div className="grid grid-cols-3 gap-gutter-xs">
            {WORKOUT_SECTIONS.map((sec) => {
              const active = section === sec.value;
              return (
                <button
                  key={sec.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSection(sec.value)}
                  className={[
                    "min-h-11 rounded-md border font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                    active
                      ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                      : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
                  ].join(" ")}
                >
                  {sec.label}
                </button>
              );
            })}
          </div>
        </div>

        <Stepper
          label="Sets"
          valueLabel={`${sets}`}
          canDecrement={sets > 1}
          canIncrement={sets < 50}
          onDecrement={() => setSets((prev) => Math.max(1, prev - 1))}
          onIncrement={() => setSets((prev) => Math.min(50, prev + 1))}
          presets={[1, 3, 4, 5].map((value) => ({
            label: `${value}`,
            active: sets === value,
            onSelect: () => setSets(value),
          }))}
        />

        {isRepBased && (
          <Stepper
            label="Reps"
            valueLabel={
              item.exercise.measurement_type === "reps_unilateral"
                ? `${reps} L/R`
                : `${reps}`
            }
            canDecrement={reps > 1}
            canIncrement={reps < 1000}
            onDecrement={() => setReps((prev) => Math.max(1, prev - 1))}
            onIncrement={() => setReps((prev) => Math.min(1000, prev + 1))}
            presets={[5, 8, 10, 12, 15, 20].map((value) => ({
              label: `${value}`,
              active: reps === value,
              onSelect: () => setReps(value),
            }))}
          />
        )}

        {isHoldBased && (
          <Stepper
            label="Hold (sec)"
            valueLabel={
              item.exercise.measurement_type === "hold_unilateral"
                ? `${durationSeconds}s L/R`
                : `${durationSeconds}s`
            }
            canDecrement={durationSeconds > 5}
            canIncrement={durationSeconds < 600}
            onDecrement={() => setDurationSeconds((prev) => Math.max(5, prev - 5))}
            onIncrement={() => setDurationSeconds((prev) => Math.min(600, prev + 5))}
            presets={[15, 20, 30, 45, 60].map((value) => ({
              label: `${value}s`,
              active: durationSeconds === value,
              onSelect: () => setDurationSeconds(value),
            }))}
          />
        )}

        {isDurationBased && (
          <div className="flex flex-col gap-gutter-xs">
            <div className="grid grid-cols-2 gap-gutter-xs">
              <button
                type="button"
                aria-pressed={durationUnit === "seconds"}
                onClick={() => setDurationUnit("seconds")}
                className={[
                  "min-h-11 rounded-md border font-label text-label-sm",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                  durationUnit === "seconds"
                    ? "border-dark-secondary/60 bg-dark-secondary-container text-dark-on-secondary-container"
                    : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
                ].join(" ")}
              >
                Seconds
              </button>
              <button
                type="button"
                aria-pressed={durationUnit === "minutes"}
                onClick={() => {
                  setDurationUnit("minutes");
                  if (durationSeconds < 60) {
                    setDurationSeconds(60);
                  } else if (durationSeconds % 60 !== 0) {
                    setDurationSeconds(Math.round(durationSeconds / 60) * 60);
                  }
                }}
                className={[
                  "min-h-11 rounded-md border font-label text-label-sm",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                  durationUnit === "minutes"
                    ? "border-dark-secondary/60 bg-dark-secondary-container text-dark-on-secondary-container"
                    : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
                ].join(" ")}
              >
                Minutes (Cardio)
              </button>
            </div>

            {durationUnit === "minutes" ? (
              <Stepper
                label="Duration"
                valueLabel={`${Math.max(1, Math.round(durationSeconds / 60))}m`}
                canDecrement={durationSeconds > 60}
                canIncrement={durationSeconds < 86400}
                onDecrement={() => setDurationSeconds((prev) => Math.max(60, prev - 60))}
                onIncrement={() => setDurationSeconds((prev) => Math.min(86400, prev + 60))}
                presets={[5, 10, 20, 30].map((mins) => ({
                  label: `${mins}m`,
                  active: durationSeconds === mins * 60,
                  onSelect: () => setDurationSeconds(mins * 60),
                }))}
              />
            ) : (
              <Stepper
                label="Duration"
                valueLabel={`${durationSeconds}s`}
                canDecrement={durationSeconds > 10}
                canIncrement={durationSeconds < 86400}
                onDecrement={() => setDurationSeconds((prev) => Math.max(10, prev - 10))}
                onIncrement={() => setDurationSeconds((prev) => Math.min(86400, prev + 10))}
                presets={[30, 60, 90, 120].map((secs) => ({
                  label: `${secs}s`,
                  active: durationSeconds === secs,
                  onSelect: () => setDurationSeconds(secs),
                }))}
              />
            )}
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

        <Stepper
          label="Rest Timer"
          valueLabel={restSeconds > 0 ? `${restSeconds}s` : "Off"}
          canDecrement={restSeconds > 0}
          canIncrement={restSeconds < 3600}
          onDecrement={() => setRestSeconds((prev) => Math.max(0, prev - 15))}
          onIncrement={() => setRestSeconds((prev) => Math.min(3600, prev + 15))}
          presets={[0, 30, 60, 90, 120, 180].map((secs) => ({
            label: secs === 0 ? "Off" : `${secs}s`,
            active: restSeconds === secs,
            onSelect: () => setRestSeconds(secs),
          }))}
        />

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Notes (optional)
          </span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Slow eccentric on last set"
            className="min-h-11 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md text-body-md text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
        </label>
      </div>
    </BottomSheet>
  );
}
