import type { ReactNode } from "react";

export interface SectionHeaderProps {
  title: string;
  count?: number;
  action?: ReactNode;
  className?: string;
}

export function SectionHeader({ title, count, action, className = "" }: SectionHeaderProps) {
  return (
    <div
      className={["mt-section mb-gutter-sm flex items-center justify-between gap-gutter-sm", className]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="flex items-center gap-gutter-sm">
        <h2 className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
          {title}
        </h2>
        {typeof count === "number" && (
          <span className="inline-flex min-w-5 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-container-highest px-1.5 font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
            {count}
          </span>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
