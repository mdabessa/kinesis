import type { EquipmentProfileRead, ExerciseSummary, RoutineSummary } from "../api/client";

export interface EquipmentProfilePreset {
  name: string;
  equipment: readonly string[];
}

export const EQUIPMENT_PROFILE_PRESETS: readonly EquipmentProfilePreset[] = [
  { name: "Home", equipment: ["floor", "parallettes", "pullup_bar", "wall"] },
  { name: "Park", equipment: ["floor", "pullup_bar", "parallel_bars", "low_bar", "bench"] },
  { name: "Travel", equipment: ["floor"] },
];

export function matchesEquipmentProfile(
  requiredEquipment: readonly string[],
  profile: EquipmentProfileRead | null,
): boolean {
  if (!profile || requiredEquipment.length === 0) {
    return true;
  }
  const available = new Set(
    profile.equipment.map((item) => item.trim().toLowerCase()).filter(Boolean),
  );
  for (const item of requiredEquipment) {
    const normalized = item.trim().toLowerCase();
    if (!normalized) continue;
    if (!available.has(normalized)) {
      return false;
    }
  }
  return true;
}

export function exerciseFitsProfile(
  exercise: ExerciseSummary,
  profile: EquipmentProfileRead | null,
): boolean {
  return matchesEquipmentProfile(exercise.default_equipment, profile);
}

export function routineFitsProfile(
  routine: RoutineSummary,
  profile: EquipmentProfileRead | null,
): boolean {
  return matchesEquipmentProfile(routine.required_equipment ?? [], profile);
}
