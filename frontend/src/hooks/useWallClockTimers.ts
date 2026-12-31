import { useCallback, useEffect, useRef, useState } from "react";
import {
  computeCountdownRemainingMs,
  computeStopwatchElapsedMs,
  remainingMsToDisplaySeconds,
  type CountdownStatus,
  type StopwatchStatus,
} from "../utils/wallClock";

export interface RestTimerController {
  status: CountdownStatus;
  remainingMs: number;
  remainingSeconds: number;
  totalDurationSeconds: number;
  start: (seconds: number) => void;
  addSeconds: (delta: number) => void;
  pause: () => void;
  resume: () => void;
  skip: () => void;
}

export interface HoldStopwatchController {
  status: StopwatchStatus;
  elapsedMs: number;
  elapsedSeconds: number;
  start: () => void;
  pause: () => void;
  reset: () => void;
}

export function useWallClockCountdown(options?: {
  onComplete?: () => void;
}): RestTimerController {
  const onCompleteRef = useRef(options?.onComplete);
  useEffect(() => {
    onCompleteRef.current = options?.onComplete;
  }, [options?.onComplete]);

  const [status, setStatus] = useState<CountdownStatus>("idle");
  const [totalDurationSeconds, setTotalDurationSeconds] = useState(0);
  const [remainingMs, setRemainingMs] = useState(0);

  const statusRef = useRef<CountdownStatus>("idle");
  const targetEndMsRef = useRef<number | null>(null);
  const pausedRemainingMsRef = useRef<number>(0);
  const completedFiredRef = useRef<boolean>(false);

  const syncNow = useCallback(() => {
    if (statusRef.current !== "running") return;
    const nextRemaining = computeCountdownRemainingMs(
      targetEndMsRef.current,
      pausedRemainingMsRef.current,
      "running",
      Date.now(),
    );
    setRemainingMs(nextRemaining);
    if (nextRemaining <= 0) {
      statusRef.current = "finished";
      targetEndMsRef.current = null;
      pausedRemainingMsRef.current = 0;
      setStatus("finished");
      if (!completedFiredRef.current) {
        completedFiredRef.current = true;
        onCompleteRef.current?.();
      }
    }
  }, []);

  useEffect(() => {
    if (status !== "running") return;
    syncNow();
    const intervalId = window.setInterval(syncNow, 250);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncNow();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [status, syncNow]);

  const start = useCallback((seconds: number) => {
    const clamped = Math.max(1, Math.round(seconds));
    const durationMs = clamped * 1000;
    completedFiredRef.current = false;
    statusRef.current = "running";
    targetEndMsRef.current = Date.now() + durationMs;
    pausedRemainingMsRef.current = 0;
    setTotalDurationSeconds(clamped);
    setRemainingMs(durationMs);
    setStatus("running");
  }, []);

  const addSeconds = useCallback((delta: number) => {
    const deltaMs = Math.round(delta * 1000);
    if (statusRef.current === "running" && targetEndMsRef.current !== null) {
      const nextEnd = Math.max(Date.now(), targetEndMsRef.current + deltaMs);
      targetEndMsRef.current = nextEnd;
      const nextRemaining = Math.max(0, nextEnd - Date.now());
      setRemainingMs(nextRemaining);
      setTotalDurationSeconds((prev) => Math.max(0, prev + delta));
    } else if (statusRef.current === "paused") {
      const nextRemaining = Math.max(0, pausedRemainingMsRef.current + deltaMs);
      pausedRemainingMsRef.current = nextRemaining;
      setRemainingMs(nextRemaining);
      setTotalDurationSeconds((prev) => Math.max(0, prev + delta));
    } else if (statusRef.current === "finished" && deltaMs > 0) {
      completedFiredRef.current = false;
      statusRef.current = "running";
      targetEndMsRef.current = Date.now() + deltaMs;
      pausedRemainingMsRef.current = 0;
      setTotalDurationSeconds(delta);
      setRemainingMs(deltaMs);
      setStatus("running");
    }
  }, []);

  const pause = useCallback(() => {
    if (statusRef.current !== "running") return;
    const nextRemaining = computeCountdownRemainingMs(
      targetEndMsRef.current,
      pausedRemainingMsRef.current,
      "running",
      Date.now(),
    );
    statusRef.current = "paused";
    targetEndMsRef.current = null;
    pausedRemainingMsRef.current = nextRemaining;
    setRemainingMs(nextRemaining);
    setStatus("paused");
  }, []);

  const resume = useCallback(() => {
    if (statusRef.current !== "paused") return;
    if (pausedRemainingMsRef.current <= 0) {
      statusRef.current = "finished";
      setRemainingMs(0);
      setStatus("finished");
      return;
    }
    statusRef.current = "running";
    targetEndMsRef.current = Date.now() + pausedRemainingMsRef.current;
    pausedRemainingMsRef.current = 0;
    setStatus("running");
  }, []);

  const skip = useCallback(() => {
    completedFiredRef.current = false;
    statusRef.current = "idle";
    targetEndMsRef.current = null;
    pausedRemainingMsRef.current = 0;
    setRemainingMs(0);
    setTotalDurationSeconds(0);
    setStatus("idle");
  }, []);

  return {
    status,
    remainingMs,
    remainingSeconds: remainingMsToDisplaySeconds(remainingMs),
    totalDurationSeconds,
    start,
    addSeconds,
    pause,
    resume,
    skip,
  };
}

export function useWallClockStopwatch(): HoldStopwatchController {
  const [status, setStatus] = useState<StopwatchStatus>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);

  const statusRef = useRef<StopwatchStatus>("idle");
  const startedAtMsRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);

  const syncNow = useCallback(() => {
    if (statusRef.current !== "running") return;
    setElapsedMs(
      computeStopwatchElapsedMs(
        startedAtMsRef.current,
        accumulatedMsRef.current,
        "running",
        Date.now(),
      ),
    );
  }, []);

  useEffect(() => {
    if (status !== "running") return;
    syncNow();
    const intervalId = window.setInterval(syncNow, 100);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncNow();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [status, syncNow]);

  const start = useCallback(() => {
    if (statusRef.current === "running") return;
    statusRef.current = "running";
    startedAtMsRef.current = Date.now();
    setStatus("running");
  }, []);

  const pause = useCallback(() => {
    if (statusRef.current !== "running") return;
    const nextElapsed = computeStopwatchElapsedMs(
      startedAtMsRef.current,
      accumulatedMsRef.current,
      "running",
      Date.now(),
    );
    statusRef.current = "paused";
    startedAtMsRef.current = null;
    accumulatedMsRef.current = nextElapsed;
    setElapsedMs(nextElapsed);
    setStatus("paused");
  }, []);

  const reset = useCallback(() => {
    statusRef.current = "idle";
    startedAtMsRef.current = null;
    accumulatedMsRef.current = 0;
    setElapsedMs(0);
    setStatus("idle");
  }, []);

  return {
    status,
    elapsedMs,
    elapsedSeconds: Math.floor(elapsedMs / 1000),
    start,
    pause,
    reset,
  };
}
