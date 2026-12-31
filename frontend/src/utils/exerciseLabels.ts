import type { ExerciseSummary, MeasurementType } from "../api/client";

export interface OptionItem<T extends string = string> {
  value: T;
  label: string;
}

export const MOVEMENT_FAMILIES: readonly OptionItem[] = [
  { value: "push", label: "Push" },
  { value: "pull", label: "Pull" },
  { value: "legs", label: "Legs" },
  { value: "core", label: "Core" },
  { value: "skills", label: "Skills" },
  { value: "cardio", label: "Cardio" },
  { value: "mobility", label: "Mobility" },
];

export const EQUIPMENT_OPTIONS: readonly OptionItem[] = [
  { value: "floor", label: "Floor" },
  { value: "parallettes", label: "Parallettes" },
  { value: "pullup_bar", label: "Pull-up Bar" },
  { value: "parallel_bars", label: "Parallel Bars" },
  { value: "low_bar", label: "Low Bar" },
  { value: "rings", label: "Rings" },
  { value: "wall", label: "Wall" },
  { value: "bench", label: "Bench" },
  { value: "box", label: "Box" },
  { value: "jump_rope", label: "Jump Rope" },
];

export const QUICK_EQUIPMENT_FILTERS: readonly OptionItem[] = [
  { value: "parallettes", label: "Parallettes" },
  { value: "pullup_bar", label: "Pull-up Bar" },
  { value: "parallel_bars", label: "Parallel Bars" },
  { value: "rings", label: "Rings" },
  { value: "floor", label: "Floor" },
];

export const MEASUREMENT_OPTIONS: readonly OptionItem<MeasurementType>[] = [
  { value: "reps", label: "Reps" },
  { value: "hold_seconds", label: "Hold" },
  { value: "duration_seconds", label: "Duration" },
  { value: "reps_unilateral", label: "Reps L/R" },
  { value: "hold_unilateral", label: "Hold L/R" },
];

const MOVEMENT_FAMILY_MAP = new Map<string, string>(
  MOVEMENT_FAMILIES.map((item) => [item.value, item.label]),
);

const EQUIPMENT_MAP = new Map<string, string>(
  EQUIPMENT_OPTIONS.map((item) => [item.value, item.label]),
);

const MEASUREMENT_MAP = new Map<MeasurementType, string>(
  MEASUREMENT_OPTIONS.map((item) => [item.value, item.label]),
);

export function formatMovementFamily(family: string | null): string {
  if (!family) return "General";
  return MOVEMENT_FAMILY_MAP.get(family) ?? titleizeSnakeCase(family);
}

export function formatEquipment(code: string): string {
  return EQUIPMENT_MAP.get(code) ?? titleizeSnakeCase(code);
}

export function formatMeasurementType(type: MeasurementType): string {
  return MEASUREMENT_MAP.get(type) ?? titleizeSnakeCase(type);
}

function titleizeSnakeCase(value: string): string {
  return value
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Lowercase and strip Unicode combining diacritics for accent-insensitive search. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function matchesExerciseQuery(exercise: ExerciseSummary, query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const rawNeedle = trimmed.toLowerCase();
  const normalizedNeedle = normalizeSearchText(trimmed);

  const candidates = [exercise.name, exercise.slug, ...exercise.aliases];
  return candidates.some((candidate) => {
    const rawHaystack = candidate.toLowerCase();
    if (rawHaystack.includes(rawNeedle)) return true;
    return normalizeSearchText(candidate).includes(normalizedNeedle);
  });
}

/** Only permit http/https URLs for external reference links. */
export function isSafeHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
