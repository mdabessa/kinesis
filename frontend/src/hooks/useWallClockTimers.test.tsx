import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { triggerTimerAlert } from "../utils/timerAlerts";
import { formatStopwatchMs } from "../utils/wallClock";
import { useWakeLock } from "./useWakeLock";
import { useWallClockCountdown, useWallClockStopwatch } from "./useWallClockTimers";

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useWallClockCountdown", () => {
  it("stays accurate across tab backgrounding/screen lock and fires onComplete once", () => {
    const onComplete = vi.fn();
    const { result } = renderHook(() => useWallClockCountdown({ onComplete }));

    act(() => {
      result.current.start(90);
    });
    expect(result.current.status).toBe("running");
    expect(result.current.remainingSeconds).toBe(90);

    // Simulate 65s screen lock with ZERO intermediate setInterval ticks
    act(() => {
      vi.setSystemTime(1_065_000);
      setVisibility("visible");
    });
    expect(result.current.remainingMs).toBe(25_000);
    expect(result.current.remainingSeconds).toBe(25);

    // Add +15s while running -> 40s
    act(() => {
      result.current.addSeconds(15);
    });
    expect(result.current.remainingSeconds).toBe(40);

    // Pause, advance clock 30s -> remaining must stay frozen at 40s
    act(() => {
      result.current.pause();
    });
    expect(result.current.status).toBe("paused");
    act(() => {
      vi.setSystemTime(1_095_000);
      setVisibility("visible");
    });
    expect(result.current.remainingMs).toBe(40_000);

    // Resume and jump past end -> finishes & fires onComplete exactly once
    act(() => {
      result.current.resume();
    });
    act(() => {
      vi.setSystemTime(1_140_000);
      setVisibility("visible");
    });
    expect(result.current.status).toBe("finished");
    expect(result.current.remainingMs).toBe(0);
    expect(onComplete).toHaveBeenCalledTimes(1);

    // Extra ticks/visibility events must NOT fire onComplete again
    act(() => {
      vi.advanceTimersByTime(2000);
      setVisibility("visible");
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe("useWallClockStopwatch", () => {
  it("computes elapsed hold time from Date.now() across backgrounding and pause/resume", () => {
    const { result } = renderHook(() => useWallClockStopwatch());

    act(() => {
      result.current.start();
    });
    expect(result.current.status).toBe("running");

    // Jump 18.5s forward without ticking intervals
    act(() => {
      vi.setSystemTime(1_018_500);
      setVisibility("visible");
    });
    expect(result.current.elapsedMs).toBe(18_500);
    expect(formatStopwatchMs(result.current.elapsedMs)).toBe("00:18.5");

    // Pause and jump 10s -> elapsed remains frozen
    act(() => {
      result.current.pause();
      vi.setSystemTime(1_028_500);
    });
    expect(result.current.elapsedMs).toBe(18_500);

    // Resume and advance 1.5s -> 20.0s
    act(() => {
      result.current.start();
    });
    act(() => {
      vi.setSystemTime(1_030_000);
      setVisibility("visible");
    });
    expect(result.current.elapsedMs).toBe(20_000);

    act(() => {
      result.current.reset();
    });
    expect(result.current.status).toBe("idle");
    expect(result.current.elapsedMs).toBe(0);
  });
});

describe("triggerTimerAlert", () => {
  it("triggers vibration pattern and skips AudioContext when muted", () => {
    const vibrateMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: vibrateMock,
    });

    const audioCtor = vi.fn();
    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      value: audioCtor,
    });

    triggerTimerAlert({ sound: false, vibrate: true });
    expect(vibrateMock).toHaveBeenCalledWith([180, 90, 180]);
    expect(audioCtor).not.toHaveBeenCalled();
  });
});

describe("useWakeLock", () => {
  it("acquires, re-acquires on visibilitychange, and releases wake lock", async () => {
    const releaseMock = vi.fn().mockResolvedValue(undefined);
    const requestMock = vi.fn().mockResolvedValue({
      release: releaseMock,
      addEventListener: vi.fn(),
    });
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: { request: requestMock },
    });

    const { result, rerender, unmount } = renderHook(
      ({ active }) => useWakeLock(active),
      { initialProps: { active: true } },
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.supported).toBe(true);
    expect(requestMock).toHaveBeenCalledWith("screen");
    expect(result.current.locked).toBe(true);

    await act(async () => {
      setVisibility("visible");
      await Promise.resolve();
    });
    expect(requestMock).toHaveBeenCalledTimes(2);

    rerender({ active: false });
    expect(releaseMock).toHaveBeenCalled();
    unmount();
  });
});
