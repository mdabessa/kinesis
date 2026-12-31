import type { ReactNode } from "react";
import { Chip, EmptyState } from "../../components/ui";

export interface SectionPlaceholderProps {
  title: string;
  subtitle: string;
  taskId: string;
  description: string;
  headerAction?: ReactNode;
  icon?: ReactNode;
}

export function SectionPlaceholder({
  title,
  subtitle,
  taskId,
  description,
  headerAction,
  icon,
}: SectionPlaceholderProps) {
  return (
    <div className="flex flex-col">
      <header className="mb-section flex items-start justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-md">
        <div className="min-w-0">
          <div className="flex items-center gap-gutter-sm">
            <h1 className="font-display text-headline-lg text-dark-on-surface">{title}</h1>
            <Chip variant="default" className="font-mono text-mono-sm">
              {taskId}
            </Chip>
          </div>
          <p className="mt-0.5 text-body-md text-dark-on-surface-variant">{subtitle}</p>
        </div>
        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </header>

      <EmptyState
        icon={icon}
        title={`${title} coming next`}
        description={description}
      />
    </div>
  );
}
