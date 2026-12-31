import type { ReactNode } from "react";
import { WifiOffIcon } from "../Icons";
import { ActiveSessionMiniBar, type ActiveSessionMiniBarProps } from "./ActiveSessionMiniBar";
import { BottomNav, type TopLevelTab } from "./BottomNav";

export interface AppShellProps {
  activeTab: TopLevelTab;
  onSelectTab: (tab: TopLevelTab) => void;
  isOnline?: boolean;
  pendingSyncCount?: number;
  syncing?: boolean;
  onSyncNow?: () => void;
  header?: ReactNode;
  activeSession?: ActiveSessionMiniBarProps | null;
  children: ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  isOnline = true,
  pendingSyncCount = 0,
  syncing = false,
  onSyncNow,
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

        {!isOnline ? (
          <div
            role="status"
            aria-live="polite"
            className="mb-gutter-md flex items-center gap-gutter-sm self-start rounded-full border border-dark-secondary/40 bg-dark-secondary-container px-gutter-md py-gutter-xs font-label text-label-sm text-dark-on-secondary-container"
          >
            <WifiOffIcon className="h-3.5 w-3.5 shrink-0" />
            <span>
              Offline · Drafts safe
              {pendingSyncCount > 0 ? ` · Queued: ${pendingSyncCount}` : ""}
            </span>
          </div>
        ) : pendingSyncCount > 0 ? (
          <button
            type="button"
            role="status"
            aria-live="polite"
            disabled={syncing}
            onClick={onSyncNow}
            className="mb-gutter-md flex items-center gap-gutter-sm self-start rounded-full border border-dark-secondary/40 bg-dark-secondary-container px-gutter-md py-gutter-xs font-label text-label-sm text-dark-on-secondary-container disabled:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
          >
            <span>
              {syncing
                ? "Syncing queued workouts..."
                : `Queued: ${pendingSyncCount} · Sync now`}
            </span>
          </button>
        ) : null}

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
