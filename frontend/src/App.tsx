import { useCallback, useEffect, useState } from "react";
import { fetchHealth, type HealthResponse } from "./api/client";

type HealthState =
  | { kind: "loading" }
  | { kind: "ready"; data: HealthResponse }
  | { kind: "error"; message: string };

export function App() {
  const [state, setState] = useState<HealthState>({ kind: "loading" });

  const loadHealth = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const data = await fetchHealth();
      setState({ kind: "ready", data });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to reach API";
      setState({ kind: "error", message });
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  return (
    <main className="min-h-screen bg-dark-surface text-dark-on-surface flex justify-center">
      <div className="w-full max-w-md px-page-margin py-gutter-xl flex flex-col gap-section">
        <header className="flex items-center justify-between border-b border-dark-outline-variant pb-gutter-md">
          <div>
            <h1 className="font-display text-headline-lg text-dark-on-surface">
              Kinesis
            </h1>
            <p className="text-body-md text-dark-on-surface-variant">
              Calisthenics &amp; bodyweight tracker
            </p>
          </div>
          <span className="inline-flex items-center rounded-full border border-dark-outline-variant bg-dark-surface-container px-gutter-md py-gutter-xs font-mono text-mono-sm text-dark-secondary tabular-nums">
            PWA
          </span>
        </header>

        <section
          aria-label="API status"
          className="rounded-lg border border-dark-outline-variant bg-dark-surface-container p-gutter-lg flex flex-col gap-gutter-md"
        >
          <div className="flex items-center justify-between">
            <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
              System Status
            </span>
            {state.kind === "ready" && (
              <span className="inline-flex items-center gap-gutter-xs rounded-full bg-dark-primary-container px-gutter-sm py-gutter-xs font-mono text-mono-sm text-dark-on-primary-container">
                <span
                  className="h-2 w-2 rounded-full bg-dark-primary"
                  aria-hidden="true"
                />
                {state.data.status}
              </span>
            )}
            {state.kind === "error" && (
              <span className="inline-flex items-center rounded-full bg-dark-error-container px-gutter-sm py-gutter-xs font-mono text-mono-sm text-dark-on-error-container">
                offline
              </span>
            )}
            {state.kind === "loading" && (
              <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                checking...
              </span>
            )}
          </div>

          {state.kind === "ready" && (
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="rounded-md border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md">
                <div className="font-label text-label-sm text-dark-on-surface-variant">
                  Version
                </div>
                <div className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
                  v{state.data.version}
                </div>
              </div>
              <div className="rounded-md border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md">
                <div className="font-label text-label-sm text-dark-on-surface-variant">
                  Database
                </div>
                <div className="font-mono text-mono-lg text-dark-primary tabular-nums">
                  {state.data.database}
                </div>
              </div>
            </div>
          )}

          {state.kind === "error" && (
            <p className="text-body-md text-dark-error" role="alert">
              API unreachable — {state.message}
            </p>
          )}

          <button
            type="button"
            onClick={() => void loadHealth()}
            className="min-h-12 w-full rounded-md bg-dark-primary px-gutter-lg font-label text-label-lg text-dark-on-primary transition-colors duration-tap-feedback ease-tap-feedback active:opacity-90"
          >
            {state.kind === "error" ? "Retry Connection" : "Refresh Status"}
          </button>
        </section>
      </div>
    </main>
  );
}

export default App;
