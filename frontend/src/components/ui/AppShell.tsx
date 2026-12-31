import type { ReactNode } from "react";
import { WifiOffIcon } from "../Icons";
import { ActiveSessionMiniBar, type ActiveSessionMiniBarProps } from "./ActiveSessionMiniBar";
import { BottomNav, type TopLevelTab } from "./BottomNav";

export interface AppShellProps {
  activeTab: TopLevelTab;
  onSelectTab: (tab: TopLevelTab) => void;
  isOnline?: boolean;
  header?: ReactNode;
  activeSession?: ActiveSessionMiniBarProps | null;
  children: ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  isOnline = true,
  header,
  activeSession,
  children,
}: AppShellProps) {
  const hasMiniBar = Boolean(activeSession);

  return (
    <div className="flex min-h-screen justify-center bg-dark-surface text-dark-on-surface">
      <div
        className={[
          "flex w-full max-w-md flex-col px-page-margin pt-gutter-lg",
          hasMiniBar ? "pb-36" : "pb-20",
        ].join(" ")}
      >
        {header && <div className="mb-gutter-md">{header}</div>}

        {!isOnline && (
          <div
            role="status"
            aria-live="polite"
            className="mb-gutter-md flex items-center gap-gutter-sm rounded-full border border-dark-secondary/40 bg-dark-secondary-container px-gutter-md py-gutter-xs font-label text-label-sm text-dark-on-secondary-container self-start"
          >
            <WifiOffIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Offline · Drafts safe</span>
          </div>
        )}

        <main className="flex flex-1 flex-col">{children}</main>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col items-center">
        {activeSession && (
          <div className="w-full max-w-md">
            <ActiveSessionMiniBar {...activeSession} />
          </div>
        )}
        <div className="w-full max-w-md">
          <BottomNav activeTab={activeTab} onSelectTab={onSelectTab} />
        </div>
      </div>
    </div>
  );
}
