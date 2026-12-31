import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WeeklyRecoveryResponse } from "../../api/client";
import {
  formatAnatomyLabel,
  formatHoursAgo,
  formatRecoveryStatus,
  recoveryChipVariant,
} from "../../utils/recoveryFormat";
import { RecoveryView } from "./RecoveryView";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const POPULATED_RECOVERY: WeeklyRecoveryResponse = {
  window_days: 7,
  window_start: "2026-12-24T12:00:00Z",
  window_end: "2026-12-31T12:00:00Z",
  summary: {
    sessions_count: 3,
    total_sets: 24,
    active_muscles: 4,
    active_joints: 3,
    caution_joints: 1,
    caution_muscles: 0,
  },
  alerts: [
    "High joint/tendon load on shoulders — prioritize warm-ups or lighter sets before heavy straight-arm/weighted work.",
  ],
  joints: [
    {
      joint: "shoulders",
      total_sets: 16,
      high_load_sets: 8,
      stress_score: 25.0,
      sessions_count: 3,
      last_loaded_at: "2026-12-31T00:00:00Z",
      hours_since_last: 12.0,
      status: "caution",
      top_exercises: ["Tuck Planche", "Pushup"],
    },
    {
      joint: "knees",
      total_sets: 0,
      high_load_sets: 0,
      stress_score: 0,
      sessions_count: 0,
      last_loaded_at: null,
      hours_since_last: null,
      status: "untrained",
      top_exercises: [],
    },
  ],
  muscles: [
    {
      muscle: "chest",
      primary_sets: 9,
      secondary_sets: 4,
      effective_sets: 11.0,
      sessions_count: 3,
      last_trained_at: "2026-12-30T12:00:00Z",
      hours_since_last: 24.0,
      status: "recovering",
      top_exercises: ["Pushup", "Diamond Pushup"],
    },
    {
      muscle: "quads",
      primary_sets: 0,
      secondary_sets: 0,
      effective_sets: 0,
      sessions_count: 0,
      last_trained_at: null,
      hours_since_last: null,
      status: "untrained",
      top_exercises: [],
    },
  ],
};

const EMPTY_RECOVERY: WeeklyRecoveryResponse = {
  window_days: 7,
  window_start: "2026-12-24T12:00:00Z",
  window_end: "2026-12-31T12:00:00Z",
  summary: {
    sessions_count: 0,
    total_sets: 0,
    active_muscles: 0,
    active_joints: 0,
    caution_joints: 0,
    caution_muscles: 0,
  },
  alerts: ["No completed workouts logged in this window yet."],
  joints: [],
  muscles: [],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("recoveryFormat utilities", () => {
  it("formats anatomy names, recovery status labels, chip variants, and elapsed hours", () => {
    expect(formatAnatomyLabel("hip_flexors")).toBe("Hip Flexors");
    expect(formatRecoveryStatus("caution")).toBe("Caution");
    expect(formatRecoveryStatus("recovering")).toBe("Recovering");
    expect(formatRecoveryStatus("fresh")).toBe("Fresh");
    expect(formatRecoveryStatus("untrained")).toBe("Rested");
    expect(recoveryChipVariant("caution")).toBe("error");
    expect(recoveryChipVariant("recovering")).toBe("placeholder");
    expect(recoveryChipVariant("fresh")).toBe("primary");
    expect(recoveryChipVariant("untrained")).toBe("default");
    expect(formatHoursAgo(null)).toBe("Not trained");
    expect(formatHoursAgo(0.4)).toBe("<1h ago");
    expect(formatHoursAgo(18)).toBe("18h ago");
    expect(formatHoursAgo(72)).toBe("3d ago");
  });
});

describe("RecoveryView", () => {
  it("renders summary, alerts, joints, muscles, filters, and switches 7d/14d window", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("days=14")) {
        return jsonResponse({ ...POPULATED_RECOVERY, window_days: 14 });
      }
      return jsonResponse(POPULATED_RECOVERY);
    });

    const onBack = vi.fn();
    render(<RecoveryView onBack={onBack} />);

    await waitFor(() => {
      expect(screen.getByText("Shoulders")).toBeInTheDocument();
    });

    expect(screen.getByText("Caution")).toBeInTheDocument();
    expect(screen.getByText("25 load")).toBeInTheDocument();
    expect(screen.getByText("Chest")).toBeInTheDocument();
    expect(screen.getByText("11 eff")).toBeInTheDocument();
    expect(screen.getByText("Knees")).toBeInTheDocument();
    expect(screen.getByText("Quads")).toBeInTheDocument();
    expect(screen.getByText(/High joint\/tendon load on shoulders/)).toBeInTheDocument();

    // Filter to Muscles only
    fireEvent.click(screen.getByRole("button", { name: "Muscles" }));
    expect(screen.getByText("Chest")).toBeInTheDocument();
    expect(screen.queryByText("Shoulders")).not.toBeInTheDocument();

    // Filter to Joints only
    fireEvent.click(screen.getByRole("button", { name: "Joints & Tendons" }));
    expect(screen.getByText("Shoulders")).toBeInTheDocument();
    expect(screen.queryByText("Chest")).not.toBeInTheDocument();

    // Switch window to 14d
    fireEvent.click(screen.getByRole("button", { name: "14d" }));
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input]) =>
          String(input instanceof Request ? input.url : input).includes("days=14"),
        ),
      ).toBe(true);
    });

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("renders empty state when no completed workouts exist in window", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(EMPTY_RECOVERY));
    render(<RecoveryView onBack={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("No workouts in this window")).toBeInTheDocument();
    });
  });
});
