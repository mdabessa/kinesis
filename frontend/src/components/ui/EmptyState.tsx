import type { ReactNode } from "react";
import { Card } from "./Card";

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className = "",
}: EmptyStateProps) {
  return (
    <Card
      variant="low"
      className={["flex flex-col items-center gap-gutter-sm py-gutter-xl text-center", className]
        .filter(Boolean)
        .join(" ")}
    >
      {icon && (
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant">
          {icon}
        </div>
      )}
      <h3 className="font-headline text-title-md text-dark-on-surface">{title}</h3>
      {description && (
        <p className="max-w-xs text-body-md text-dark-on-surface-variant">{description}</p>
      )}
      {action && <div className="mt-gutter-xs w-full max-w-xs">{action}</div>}
    </Card>
  );
}
