import { useEffect, useState } from "react";

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
}

function getWakeLockApi() {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as unknown as NavigatorWithWakeLock;
  return nav.wakeLock && typeof nav.wakeLock.request === "function" ? nav.wakeLock : null;
}

export function useWakeLock(active: boolean): { supported: boolean; locked: boolean } {
  const supported = getWakeLockApi() !== null;
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (!active) {
      setLocked(false);
      return;
    }
    const api = getWakeLockApi();
    if (!api) {
      setLocked(false);
      return;
    }

    let cancelled = false;
    let sentinel: WakeLockSentinelLike | null = null;

    const acquire = async () => {
      try {
        const next = await api.request("screen");
        if (cancelled) {
          void next.release().catch(() => {});
          return;
        }
        sentinel = next;
        setLocked(true);
        next.addEventListener?.("release", () => {
          if (!cancelled) {
            setLocked(false);
          }
        });
      } catch {
        if (!cancelled) {
          setLocked(false);
        }
      }
    };

    void acquire();

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && !cancelled) {
        void acquire();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
      setLocked(false);
    };
  }, [active]);

  return { supported, locked };
}
