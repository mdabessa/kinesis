export interface MetricItem {
  label: string;
  value: string | number;
  tone?: "default" | "primary" | "secondary" | "pr";
}

export interface MetricStripProps {
  items: readonly MetricItem[];
  className?: string;
  ariaLabel?: string;
}

const VALUE_TONE_CLASSES: Record<NonNullable<MetricItem["tone"]>, string> = {
  default: "text-dark-on-surface",
  primary: "text-dark-primary",
  secondary: "text-dark-secondary",
  pr: "text-pr-gold",
};

export function MetricStrip({ items, className = "", ariaLabel }: MetricStripProps) {
  return (
    <div
      aria-label={ariaLabel}
      className={[
        "grid grid-cols-3 gap-gutter-sm rounded-lg border border-dark-outline-variant bg-dark-surface-container p-gutter-md",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {items.map((item) => (
        <div
          key={item.label}
          className="flex flex-col items-start gap-0.5 rounded-md border border-dark-outline-variant/60 bg-dark-surface-container-low px-gutter-md py-gutter-sm"
        >
          <span
            className={[
              "font-mono text-mono-lg tabular-nums",
              VALUE_TONE_CLASSES[item.tone ?? "default"],
            ].join(" ")}
          >
            {item.value}
          </span>
          <span className="font-label text-label-sm text-dark-on-surface-variant">
            {item.label}
          </span>
        </div>
      ))}
    </div>
  );
}
