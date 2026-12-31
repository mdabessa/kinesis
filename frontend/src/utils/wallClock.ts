export type CountdownStatus = "idle" | "running" | "paused" | "finished";
export type StopwatchStatus = "idle" | "running" | "paused";

/** Compute drift-free countdown remaining milliseconds strictly from wall-clock timestamps. */
export function computeCountdownRemainingMs(
  targetEndMs: number | null,
  pausedRemainingMs: number,
  status: CountdownStatus,
  nowMs: number,
): number {
  if (status === "running" && targetEndMs !== null) {
    return Math.max(0, targetEndMs - nowMs);
  }
  if (status === "paused") {
    return Math.max(0, pausedRemainingMs);
  }
  return 0;
}

/** Compute drift-free stopwatch elapsed milliseconds strictly from wall-clock timestamps. */
export function computeStopwatchElapsedMs(
  startedAtMs: number | null,
  accumulatedMs: number,
  status: StopwatchStatus,
  nowMs: number,
): number {
  if (status === "running" && startedAtMs !== null) {
    return Math.max(0, accumulatedMs + (nowMs - startedAtMs));
  }
  if (status === "paused") {
    return Math.max(0, accumulatedMs);
  }
  return 0;
}

/** Convert remaining milliseconds to display seconds (ceil so 0.4s still reads 00:01). */
export function remainingMsToDisplaySeconds(remainingMs: number): number {
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 1000);
}

/** Format stopwatch elapsed milliseconds as MM:SS.d (tenths of a second). */
export function formatStopwatchMs(elapsedMs: number): string {
  const safe = Math.max(0, Math.floor(elapsedMs));
  const tenths = Math.floor((safe % 1000) / 100);
  const totalSeconds = Math.floor(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${tenths}`;
}
