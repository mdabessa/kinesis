import type { HTMLAttributes } from "react";

export type CardVariant = "default" | "focus" | "low";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: "bg-dark-surface-container border border-dark-outline-variant",
  focus: "bg-dark-surface-container-high border border-dark-primary/60",
  low: "bg-dark-surface-container-low border border-dark-outline-variant",
};

export function Card({ variant = "default", className = "", children, ...rest }: CardProps) {
  return (
    <div
      className={[
        "rounded-lg p-gutter-lg",
        VARIANT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </div>
  );
}
