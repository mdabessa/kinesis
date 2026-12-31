import type { ExerciseHistoryResponse, MeasurementType } from "../api/client";
import {
  formatDurationValue,
  formatLastPerformedSummary,
  isRepMeasurement,
  isUnilateralMeasurement,
} from "./sessionFormat";

export type ProgressMetricKey = "best" | "volume" | "weight";

export interface ProgressPoint {
  sessionId: number;
  sessionName: string;
  startedAt: string;
  dateLabel: string;
  setCount: number;
  bestSetMetric: number;
  volume: number;
  leftVolume: number | null;
  rightVolume: number | null;
  maxWeightKg: number;
  isMetricPr: boolean;
  isWeightPr: boolean;
  isPr: boolean;
  summaryLabel: string;
}

export interface ExerciseProgressSeries {
  exerciseId: number;
  exerciseName: string;
  measurementType: MeasurementType;
  isRepBased: boolean;
  isUnilateral: boolean;
  points: ProgressPoint[];
  allTimeBestMetric: number | null;
  allTimeBestWeightKg: number | null;
  allTimeBestVolume: number | null;
  totalLoggedSessions: number;
}

function formatShortDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function buildExerciseProgressSeries(
  history: ExerciseHistoryResponse,
): ExerciseProgressSeries {
  const measurementType = history.exercise.measurement_type;
  const repBased = isRepMeasurement(measurementType);
  const unilateral = isUnilateralMeasurement(measurementType);

  // Backend returns newest-first; reverse to chronological (oldest -> newest)
  const chronological = [...history.entries].reverse();

  const points: ProgressPoint[] = [];
  let runningBestMetric: number | null = null;
  let runningBestWeight = 0;
  let runningBestVolume: number | null = null;

  for (const entry of chronological) {
    const validSets = entry.sets.filter((s) => !s.is_skipped);
    if (validSets.length === 0) continue;

    let bestSetMetric = 0;
    let volume = 0;
    let leftTotal = 0;
    let rightTotal = 0;
    let maxWeightKg = 0;

    for (const s of validSets) {
      const left = repBased ? (s.reps ?? 0) : (s.duration_seconds ?? 0);
      const right = unilateral
        ? repBased
          ? (s.reps_other_side ?? left)
          : (s.duration_other_side ?? left)
        : 0;

      const setBest = unilateral ? Math.max(left, right) : left;
      bestSetMetric = Math.max(bestSetMetric, setBest);

      if (unilateral) {
        leftTotal += left;
        rightTotal += right;
        volume += left + right;
      } else {
        volume += left;
      }

      const w = Math.max(s.weight_kg ?? 0, s.weight_other_side ?? 0);
      maxWeightKg = Math.max(maxWeightKg, w);
    }

    const isMetricPr =
      bestSetMetric > 0 &&
      (runningBestMetric === null || bestSetMetric > runningBestMetric);
    const isWeightPr = maxWeightKg > 0 && maxWeightKg > runningBestWeight;

    if (runningBestMetric === null || bestSetMetric > runningBestMetric) {
      runningBestMetric = bestSetMetric;
    }
    if (maxWeightKg > runningBestWeight) {
      runningBestWeight = maxWeightKg;
    }
    if (runningBestVolume === null || volume > runningBestVolume) {
      runningBestVolume = volume;
    }

    points.push({
      sessionId: entry.session_id,
      sessionName: entry.session_name,
      startedAt: entry.started_at,
      dateLabel: formatShortDate(entry.started_at),
      setCount: validSets.length,
      bestSetMetric,
      volume,
      leftVolume: unilateral ? leftTotal : null,
      rightVolume: unilateral ? rightTotal : null,
      maxWeightKg,
      isMetricPr,
      isWeightPr,
      isPr: isMetricPr || isWeightPr,
      summaryLabel: formatLastPerformedSummary(entry, measurementType),
    });
  }

  return {
    exerciseId: history.exercise_id,
    exerciseName: history.exercise.name,
    measurementType,
    isRepBased: repBased,
    isUnilateral: unilateral,
    points,
    allTimeBestMetric: runningBestMetric,
    allTimeBestWeightKg: runningBestWeight > 0 ? runningBestWeight : null,
    allTimeBestVolume: runningBestVolume,
    totalLoggedSessions: history.total,
  };
}

export function getPointMetricValue(
  point: ProgressPoint,
  metric: ProgressMetricKey,
): number {
  switch (metric) {
    case "volume":
      return point.volume;
    case "weight":
      return point.maxWeightKg;
    default:
      return point.bestSetMetric;
  }
}

export function formatMetricValue(
  value: number,
  metric: ProgressMetricKey,
  isRepBased: boolean,
): string {
  const rounded = Number.isInteger(value) ? value : Number(value.toFixed(1));
  if (metric === "weight") {
    return rounded > 0 ? `+${rounded} kg` : "BW";
  }
  if (isRepBased) {
    return `${rounded} reps`;
  }
  return formatDurationValue(rounded);
}

export function formatMetricDelta(
  points: readonly ProgressPoint[],
  metric: ProgressMetricKey,
  isRepBased: boolean,
): string | null {
  if (points.length < 2) return null;
  const latest = getPointMetricValue(points[points.length - 1]!, metric);
  const previous = getPointMetricValue(points[points.length - 2]!, metric);
  const diff = Number((latest - previous).toFixed(1));
  if (diff === 0) return "0";
  const sign = diff > 0 ? "+" : "-";
  const abs = Math.abs(diff);

  if (metric === "weight") {
    return `${sign}${abs} kg`;
  }
  if (isRepBased) {
    return `${sign}${abs} reps`;
  }
  return `${sign}${formatDurationValue(abs)}`;
}
