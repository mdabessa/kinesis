import type { MasteryCriteria, MasteryStatus } from "../api/client";
import type { ChipVariant } from "../components/ui";

export function formatMasteryStatus(status: MasteryStatus): string {
  switch (status) {
    case "mastered":
      return "Mastered";
    case "working_on":
      return "Working On";
    case "available":
      return "Available";
    case "locked":
      return "Locked";
  }
}

export function masteryChipVariant(status: MasteryStatus): ChipVariant {
  switch (status) {
    case "mastered":
      return "pr";
    case "working_on":
      return "primary";
    case "available":
      return "secondary";
    case "locked":
      return "default";
  }
}

export function formatMasteryTarget(criteria: MasteryCriteria): string {
  if (criteria.target_reps !== null && criteria.target_reps !== undefined) {
    const unit = criteria.is_unilateral ? "/side reps" : " reps";
    return `${criteria.target_sets}×${criteria.target_reps}${unit}`;
  }

  const seconds = criteria.target_duration_seconds ?? 0;
  if (seconds >= 60 && seconds % 60 === 0) {
    const minutes = seconds / 60;
    const unit = criteria.is_unilateral ? "m/side" : "m";
    return `${criteria.target_sets}×${minutes}${unit}`;
  }
  const unit = criteria.is_unilateral ? "s/side hold" : "s hold";
  return `${criteria.target_sets}×${seconds}${unit}`;
}
