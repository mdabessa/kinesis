import type { HTMLAttributes } from "react";

export type ChipVariant = "default" | "primary" | "secondary" | "pr" | "placeholder" | "error";

export interface ChipProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: ChipVariant;
  uppercase?: boolean;
}

const VARIANT_CLASSES: Record<ChipVariant, string> = {
  default:
    "bg-dark-surface-container-highest text-dark-on-surface-variant border border-dark-outline-variant",
  primary:
    "bg-dark-primary-container text-dark-on-primary-container border border-dark-primary/60",
  secondary:
    "bg-dark-secondary-container text-dark-on-secondary-container border border-dark-secondary/40",
  pr: "bg-pr-gold text-on-pr-gold border border-transparent",
  placeholder:
    "bg-dark-tertiary-container text-dark-on-tertiary-container border border-dark-tertiary/50",
  error:
    "bg-dark-error-container text-dark-on-error-container border border-dark-error/40",
};

export function Chip({
  variant = "default",
  uppercase = false,
  className = "",
  children,
  ...rest
}: ChipProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-gutter-xs rounded-full px-gutter-sm py-0.5 font-label text-label-sm whitespace-nowrap",
        uppercase ? "uppercase tracking-wider" : "",
        VARIANT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </span>
  );
}
