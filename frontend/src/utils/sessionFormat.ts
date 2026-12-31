import type {
  ExerciseHistoryEntry,
  ExerciseSummary,
  MeasurementType,
  SessionSetCreate,
  SessionSetRead,
} from "../api/client";
import { defaultTargetsForExercise } from "./routineFormat";

export function isUnilateralMeasurement(type: MeasurementType): boolean {
  return type === "reps_unilateral" || type === "hold_unilateral";
}

export function isRepMeasurement(type: MeasurementType): boolean {
  return type === "reps" || type === "reps_unilateral";
}

export function formatDurationValue(seconds: number): string {
  if (seconds >= 60 && seconds % 60 === 0) {
    return `${seconds / 60}m`;
  }
  return `${seconds}s`;
}

export function formatLastPerformedSummary(
  entry: ExerciseHistoryEntry,
  measurementType: MeasurementType,
): string {
  const validSets = entry.sets.filter((s) => !s.is_skipped);
  if (validSets.length === 0) return "No logged sets";

  const unilateral = isUnilateralMeasurement(measurementType);
  const repBased = isRepMeasurement(measurementType);

  let mainText: string;
  if (repBased) {
    const values = validSets.map((s) => s.reps ?? 0);
    const allEqual = values.every((v) => v === values[0]);
    if (allEqual) {
      mainText = `${validSets.length}×${values[0]}${unilateral ? " L/R" : ""}`;
    } else {
      mainText = values.join(", ") + (unilateral ? " L/R" : "");
    }
  } else {
    const values = validSets.map((s) => s.duration_seconds ?? 0);
    const allEqual = values.every((v) => v === values[0]);
    if (allEqual) {
      mainText = `${validSets.length}×${formatDurationValue(values[0] ?? 0)}${
        unilateral ? " L/R" : ""
      }`;
    } else {
      mainText =
        values.map((v) => formatDurationValue(v)).join(", ") + (unilateral ? " L/R" : "");
    }
  }

  const maxWeight = validSets.reduce<number | null>((acc, s) => {
    if (s.weight_kg === null || s.weight_kg <= 0) return acc;
    return acc === null ? s.weight_kg : Math.max(acc, s.weight_kg);
  }, null);

  if (maxWeight !== null) {
    return `${mainText} · +${maxWeight} kg`;
  }
  return mainText;
}

export function buildDefaultSetsForExtraExercise(
  exercise: ExerciseSummary,
): SessionSetCreate[] {
  const defaults = defaultTargetsForExercise(exercise);
  const unilateral = isUnilateralMeasurement(exercise.measurement_type);
  const repBased = isRepMeasurement(exercise.measurement_type);

  return Array.from({ length: defaults.target_sets }, (_, idx) => ({
    set_order: idx + 1,
    reps: repBased ? defaults.target_reps : null,
    reps_other_side: repBased && unilateral ? defaults.target_reps : null,
    duration_seconds: repBased ? null : defaults.target_duration_seconds,
    duration_other_side: repBased ? null : unilateral ? defaults.target_duration_seconds : null,
    weight_kg: defaults.target_weight_kg,
    weight_other_side: null,
    length_m: null,
    band_assistance: null,
    tempo: null,
    rpe: null,
    is_eccentric: false,
    is_skipped: false,
    completed_at: null,
  }));
}

export function buildNextSetPayload(
  existingSets: readonly SessionSetRead[],
  exercise: ExerciseSummary,
): SessionSetCreate {
  const last = existingSets[existingSets.length - 1];
  if (last) {
    return {
      set_order: existingSets.length + 1,
      reps: last.reps,
      reps_other_side: last.reps_other_side,
      duration_seconds: last.duration_seconds,
      duration_other_side: last.duration_other_side,
      weight_kg: last.weight_kg,
      weight_other_side: last.weight_other_side,
      length_m: last.length_m,
      band_assistance: last.band_assistance,
      tempo: last.tempo,
      rpe: null,
      is_eccentric: last.is_eccentric,
      is_skipped: false,
      completed_at: null,
    };
  }
  const fallback = buildDefaultSetsForExtraExercise(exercise);
  return (
    fallback[0] ?? {
      set_order: 1,
      is_eccentric: false,
      is_skipped: false,
      completed_at: null,
    }
  );
}
