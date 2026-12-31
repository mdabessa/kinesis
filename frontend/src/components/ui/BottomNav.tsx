import type { ComponentType } from "react";
import {
  ExercisesIcon,
  HistoryIcon,
  HomeIcon,
  RoutinesIcon,
  type IconProps,
} from "../Icons";

export type TopLevelTab = "home" | "routines" | "exercises" | "history";

export interface BottomNavProps {
  activeTab: TopLevelTab;
  onSelectTab: (tab: TopLevelTab) => void;
}

interface NavItem {
  id: TopLevelTab;
  label: string;
  Icon: ComponentType<IconProps>;
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: "home", label: "Home", Icon: HomeIcon },
  { id: "routines", label: "Routines", Icon: RoutinesIcon },
  { id: "exercises", label: "Exercises", Icon: ExercisesIcon },
  { id: "history", label: "History", Icon: HistoryIcon },
];

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="grid w-full grid-cols-4 border-t border-dark-outline-variant bg-dark-surface-container-low"
    >
      {NAV_ITEMS.map(({ id, label, Icon }) => {
        const isActive = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelectTab(id)}
            aria-current={isActive ? "page" : undefined}
            className={[
              "flex min-h-12 flex-col items-center justify-center gap-0.5 py-gutter-xs",
              "font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-dark-primary",
              isActive
                ? "text-dark-primary"
                : "text-dark-on-surface-variant hover:text-dark-on-surface",
            ].join(" ")}
          >
            <Icon className="h-5 w-5" />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
