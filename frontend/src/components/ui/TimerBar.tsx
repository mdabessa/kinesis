import { useEffect, useState } from "react";
import type {
  HoldStopwatchController,
  RestTimerController,
} from "../../hooks/useWallClockTimers";
import { formatElapsed } from "../../utils/format";
import { formatStopwatchMs } from "../../utils/wallClock";
import {
  CheckIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  VolumeIcon,
  VolumeOffIcon,
} from "../Icons";
import { Button } from "./Button";
import { Chip } from "./Chip";

const REST_PRESETS = [30, 60, 90, 120, 180] as const;

export interface TimerBarProps {
  restTimer: RestTimerController;
  stopwatch: HoldStopwatchController;
  defaultMode?: "rest" | "hold";
  soundEnabled: boolean;
  onToggleSound: () => void;
  wakeLockActive?: boolean;
  onLogHoldSeconds?: (seconds: number) => void;
}

export function TimerBar({
  restTimer,
  stopwatch,
  defaultMode = "rest",
  soundEnabled,
  onToggleSound,
  wakeLockActive = false,
  onLogHoldSeconds,
}: TimerBarProps) {
  const [mode, setMode] = useState<"rest" | "hold">(defaultMode);

  useEffect(() => {
    if (restTimer.status === "running" || restTimer.status === "finished") {
      setMode("rest");
    }
  }, [restTimer.status]);

  const roundedHoldSeconds = Math.max(1, Math.round(stopwatch.elapsedMs / 1000));
  const isHighlighted =
    (mode === "rest" && (restTimer.status === "running" || restTimer.status === "finished")) ||
    (mode === "hold" && stopwatch.status === "running");

  return (
    <section
      aria-label="Workout timer"
      className={[
        "flex flex-col gap-gutter-sm rounded-lg border bg-dark-surface-container-high p-gutter-md",
        isHighlighted ? "border-dark-primary/60" : "border-dark-outline-variant",
      ].join(" ")}
    >
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-xs">
          <button
            type="button"
            aria-pressed={mode === "rest"}
            onClick={() => setMode("rest")}
            className={[
              "min-h-12 rounded-md border px-gutter-md font-label text-label-md",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              mode === "rest"
                ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
            ].join(" ")}
          >
            Rest
          </button>
          <button
            type="button"
            aria-pressed={mode === "hold"}
            onClick={() => setMode("hold")}
            className={[
              "min-h-12 rounded-md border px-gutter-md font-label text-label-md",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              mode === "hold"
                ? "border-dark-secondary/60 bg-dark-secondary-container text-dark-on-secondary-container"
                : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
            ].join(" ")}
          >
            Hold
          </button>
        </div>

        <div className="flex items-center gap-gutter-xs">
          {wakeLockActive && (
            <Chip variant="secondary" uppercase>
              Awake
            </Chip>
          )}
          <Button
            variant="icon"
            size="lg"
            aria-label={soundEnabled ? "Mute timer alert" : "Enable timer alert"}
            onClick={onToggleSound}
            className="border border-dark-outline-variant bg-dark-surface-container"
          >
            {soundEnabled ? (
              <VolumeIcon className="h-5 w-5 text-dark-primary" />
            ) : (
              <VolumeOffIcon className="h-5 w-5 text-dark-on-surface-variant" />
            )}
          </Button>
        </div>
      </div>

      {mode === "rest" ? (
        <div className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md py-gutter-sm">
            <span
              className={[
                "font-mono text-mono-xl-mobile tabular-nums",
                restTimer.status === "finished"
                  ? "text-dark-primary"
                  : restTimer.status === "idle"
                    ? "text-dark-on-surface-variant"
                    : "text-dark-secondary",
              ].join(" ")}
            >
              {formatElapsed(restTimer.remainingSeconds)}
            </span>
            {restTimer.status === "finished" && (
              <Chip variant="primary" uppercase>
                Rest complete
              </Chip>
            )}
            {restTimer.status === "paused" && (
              <Chip variant="placeholder" uppercase>
                Paused
              </Chip>
            )}
          </div>

          {restTimer.status === "idle" && (
            <div className="flex flex-wrap gap-gutter-xs">
              {REST_PRESETS.map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  onClick={() => restTimer.start(seconds)}
                  className="min-h-12 flex-1 rounded-md border border-dark-outline-variant bg-dark-surface-container px-gutter-sm font-mono text-mono-sm text-dark-on-surface tabular-nums hover:bg-dark-surface-bright focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
                >
                  {seconds}s
                </button>
              ))}
            </div>
          )}

          {(restTimer.status === "running" || restTimer.status === "paused") && (
            <div className="grid grid-cols-3 gap-gutter-xs">
              <Button
                variant="secondary"
                size="lg"
                onClick={() => restTimer.addSeconds(15)}
              >
                +15s
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() =>
                  restTimer.status === "running" ? restTimer.pause() : restTimer.resume()
                }
              >
                {restTimer.status === "running" ? (
                  <>
                    <PauseIcon className="h-4 w-4" />
                    Pause
                  </>
                ) : (
                  <>
                    <PlayIcon className="h-4 w-4" />
                    Resume
                  </>
                )}
              </Button>
              <Button variant="ghost" size="lg" onClick={restTimer.skip}>
                Skip
              </Button>
            </div>
          )}

          {restTimer.status === "finished" && (
            <div className="flex flex-col gap-gutter-xs">
              <div className="grid grid-cols-2 gap-gutter-xs">
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => restTimer.addSeconds(15)}
                >
                  +15s
                </Button>
                <Button variant="primary" size="lg" onClick={restTimer.skip}>
                  Dismiss
                </Button>
              </div>
              <div className="flex flex-wrap gap-gutter-xs">
                {REST_PRESETS.map((seconds) => (
                  <button
                    key={seconds}
                    type="button"
                    onClick={() => restTimer.start(seconds)}
                    className="min-h-12 flex-1 rounded-md border border-dark-outline-variant bg-dark-surface-container px-gutter-sm font-mono text-mono-sm text-dark-on-surface tabular-nums hover:bg-dark-surface-bright focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
                  >
                    {seconds}s
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md py-gutter-sm">
            <span
              className={[
                "font-mono text-mono-xl-mobile tabular-nums",
                stopwatch.status === "running"
                  ? "text-dark-primary"
                  : "text-dark-secondary",
              ].join(" ")}
            >
              {formatStopwatchMs(stopwatch.elapsedMs)}
            </span>
            {stopwatch.status === "paused" && stopwatch.elapsedMs > 0 && (
              <Chip variant="placeholder" uppercase>
                Paused
              </Chip>
            )}
          </div>

          <div className="grid grid-cols-2 gap-gutter-xs">
            <Button
              variant="primary"
              size="lg"
              onClick={() =>
                stopwatch.status === "running" ? stopwatch.pause() : stopwatch.start()
              }
            >
              {stopwatch.status === "running" ? (
                <>
                  <PauseIcon className="h-4 w-4" />
                  Pause
                </>
              ) : (
                <>
                  <PlayIcon className="h-4 w-4" />
                  Start
                </>
              )}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              disabled={stopwatch.elapsedMs === 0 && stopwatch.status === "idle"}
              onClick={stopwatch.reset}
            >
              <RotateCcwIcon className="h-4 w-4" />
              Reset
            </Button>
          </div>

          {onLogHoldSeconds && stopwatch.elapsedMs >= 1000 && (
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => onLogHoldSeconds(roundedHoldSeconds)}
            >
              <CheckIcon className="h-4 w-4" />
              Log {roundedHoldSeconds}s
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
