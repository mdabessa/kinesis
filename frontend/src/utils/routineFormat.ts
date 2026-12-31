import type { ExerciseSummary, MeasurementType, WorkoutSection } from "../api/client";

export const WORKOUT_SECTIONS: readonly { value: WorkoutSection; label: string }[] = [
  { value: "warmup", label: "Warm-up" },
  { value: "main", label: "Main" },
  { value: "cooldown", label: "Cooldown" },
];

export const WEEKDAY_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 0, label: "Mon" },
  { value: 1, label: "Tue" },
  { value: 2, label: "Wed" },
  { value: 3, label: "Thu" },
  { value: 4, label: "Fri" },
  { value: 5, label: "Sat" },
  { value: 6, label: "Sun" },
];

export interface PrescriptionInput {
  target_sets: number;
  target_reps: number | null;
  target_duration_seconds: number | null;
  target_weight_kg: number | null;
  target_rest_seconds: number | null;
  measurement_type: MeasurementType;
}

export function formatPrescription(item: PrescriptionInput): string {
  const parts: string[] = [];
  const isUnilateral =
    item.measurement_type === "reps_unilateral" ||
    item.measurement_type === "hold_unilateral";

  if (
    item.measurement_type === "reps" ||
    item.measurement_type === "reps_unilateral"
  ) {
    const reps = item.target_reps ?? 0;
    parts.push(`${item.target_sets}×${reps}${isUnilateral ? " L/R" : ""}`);
  } else if (
    item.measurement_type === "hold_seconds" ||
    item.measurement_type === "hold_unilateral"
  ) {
    const secs = item.target_duration_seconds ?? 0;
    parts.push(`${item.target_sets}×${secs}s${isUnilateral ? " L/R" : ""}`);
  } else {
    const secs = item.target_duration_seconds ?? 0;
    if (secs >= 60 && secs % 60 === 0) {
      parts.push(`${item.target_sets}×${secs / 60}m`);
    } else {
      parts.push(`${item.target_sets}×${secs}s`);
    }
  }

  if (item.target_weight_kg !== null && item.target_weight_kg > 0) {
    parts.push(`+${item.target_weight_kg} kg`);
  }

  if (item.target_rest_seconds !== null && item.target_rest_seconds > 0) {
    parts.push(`${item.target_rest_seconds}s rest`);
  }

  return parts.join(" · ");
}

export function defaultTargetsForExercise(exercise: ExerciseSummary): {
  target_sets: number;
  target_reps: number | null;
  target_duration_seconds: number | null;
  target_weight_kg: number | null;
  target_rest_seconds: number | null;
} {
  if (
    exercise.measurement_type === "reps" ||
    exercise.measurement_type === "reps_unilateral"
  ) {
    return {
      target_sets: 3,
      target_reps: 10,
      target_duration_seconds: null,
      target_weight_kg: null,
      target_rest_seconds: 90,
    };
  }
  if (
    exercise.measurement_type === "hold_seconds" ||
    exercise.measurement_type === "hold_unilateral"
  ) {
    return {
      target_sets: 3,
      target_reps: null,
      target_duration_seconds: 20,
      target_weight_kg: null,
      target_rest_seconds: 60,
    };
  }
  return {
    target_sets: 1,
    target_reps: null,
    target_duration_seconds: exercise.movement_family === "mobility" ? 60 : 600,
    target_weight_kg: null,
    target_rest_seconds: 60,
  };
}
