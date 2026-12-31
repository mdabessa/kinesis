import type { RecoveryStatus } from "../api/client";
import type { ChipVariant } from "../components/ui";

export function formatAnatomyLabel(code: string): string {
  return code
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatRecoveryStatus(status: RecoveryStatus): string {
  switch (status) {
    case "caution":
      return "Caution";
    case "recovering":
      return "Recovering";
    case "fresh":
      return "Fresh";
    case "untrained":
      return "Rested";
  }
}

export function recoveryChipVariant(status: RecoveryStatus): ChipVariant {
  switch (status) {
    case "caution":
      return "error";
    case "recovering":
      return "placeholder";
    case "fresh":
      return "primary";
    case "untrained":
      return "default";
  }
}

export function formatHoursAgo(hours: number | null | undefined): string {
  if (hours === null || hours === undefined) return "Not trained";
  if (hours < 1) return "<1h ago";
  if (hours < 48) return `${Math.round(hours)}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
