import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ExerciseHistoryResponse,
  ExerciseSummary,
  SessionRead,
  SessionSummary,
} from "../../api/client";
import {
  buildExerciseProgressSeries,
  formatMetricDelta,
} from "../../utils/progressMetrics";
import { HistoryView } from "./HistoryView";
import { SessionDetailView } from "./SessionDetailView";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const ARCHER_PUSHUP: ExerciseSummary = {
  id: 1,
  slug: "archer-pushup",
  name: "Archer Pushup",
  aliases: [],
  movement_family: "push",
  measurement_type: "reps_unilateral",
  default_equipment: ["floor"],
  difficulty: 6,
  origin: "system",
  owner_user_id: null,
};

const TUCK_PLANCHE: ExerciseSummary = {
  id: 2,
  slug: "tuck-planche",
  name: "Tuck Planche",
  aliases: [],
  movement_family: "skills",
  measurement_type: "hold_seconds",
  default_equipment: ["parallettes"],
  difficulty: 7,
  origin: "system",
  owner_user_id: null,
};

const BASE_SET = {
  reps: null,
  reps_other_side: null,
  duration_seconds: null,
  duration_other_side: null,
  weight_kg: null,
  weight_other_side: null,
  length_m: null,
  band_assistance: null,
  tempo: null,
  rpe: null,
  is_eccentric: false,
  is_skipped: false,
  completed_at: "2026-12-20T10:00:00Z",
};

const UNILATERAL_HISTORY: ExerciseHistoryResponse = {
  exercise_id: 1,
  exercise: ARCHER_PUSHUP,
  total: 2,
  best_reps: 12,
  best_duration_seconds: null,
  best_weight_kg: 6,
  entries: [
    // Newest first (backend order)
    {
      session_id: 20,
      session_name: "Push #2",
      started_at: "2026-12-28T10:00:00Z",
      ended_at: "2026-12-28T11:00:00Z",
      session_exercise_id: 202,
      notes: "",
      sets: [
        { ...BASE_SET, id: 3, set_order: 1, reps: 12, reps_other_side: 10, weight_kg: 6 },
        { ...BASE_SET, id: 4, set_order: 2, reps: 99, reps_other_side: 99, is_skipped: true },
      ],
    },
    {
      session_id: 10,
      session_name: "Push #1",
      started_at: "2026-12-20T10:00:00Z",
      ended_at: "2026-12-20T11:00:00Z",
      session_exercise_id: 101,
      notes: "",
      sets: [
        { ...BASE_SET, id: 1, set_order: 1, reps: 10, reps_other_side: 9 },
        { ...BASE_SET, id: 2, set_order: 2, reps: 10, reps_other_side: 9 },
      ],
    },
  ],
};

const HOLD_HISTORY: ExerciseHistoryResponse = {
  exercise_id: 2,
  exercise: TUCK_PLANCHE,
  total: 2,
  best_reps: null,
  best_duration_seconds: 20,
  best_weight_kg: null,
  entries: [
    {
      session_id: 21,
      session_name: "Skills #2",
      started_at: "2026-12-29T10:00:00Z",
      ended_at: "2026-12-29T10:45:00Z",
      session_exercise_id: 211,
      notes: "",
      sets: [
        { ...BASE_SET, id: 11, set_order: 1, duration_seconds: 20 },
        { ...BASE_SET, id: 12, set_order: 2, duration_seconds: 15 },
      ],
    },
    {
      session_id: 11,
      session_name: "Skills #1",
      started_at: "2026-12-21T10:00:00Z",
      ended_at: "2026-12-21T10:40:00Z",
      session_exercise_id: 111,
      notes: "",
      sets: [
        { ...BASE_SET, id: 10, set_order: 1, duration_seconds: 15 },
      ],
    },
  ],
};

const SAMPLE_SESSIONS: SessionSummary[] = [
  {
    id: 20,
    routine_id: 1,
    name: "Push & Skills",
    started_at: new Date().toISOString(),
    ended_at: new Date().toISOString(),
    paused_duration_seconds: 0,
    active_duration_seconds: 3240,
    notes: "",
    exercise_count: 4,
    total_sets: 12,
    completed_sets: 12,
    is_completed: true,
  },
  {
    id: 19,
    routine_id: 2,
    name: "Cardio Rope",
    started_at: new Date(Date.now() - 86_400_000).toISOString(),
    ended_at: new Date(Date.now() - 84_000_000).toISOString(),
    paused_duration_seconds: 0,
    active_duration_seconds: 1800,
    notes: "",
    exercise_count: 1,
    total_sets: 3,
    completed_sets: 3,
    is_completed: true,
  },
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("progressMetrics", () => {
  it("computes unilateral rep volume, excludes skipped sets, and flags PRs chronologically", () => {
    const series = buildExerciseProgressSeries(UNILATERAL_HISTORY);
    expect(series.isRepBased).toBe(true);
    expect(series.isUnilateral).toBe(true);
    expect(series.points).toHaveLength(2);

    // First point (oldest)
    expect(series.points[0]?.bestSetMetric).toBe(10);
    expect(series.points[0]?.leftVolume).toBe(20);
    expect(series.points[0]?.rightVolume).toBe(18);
    expect(series.points[0]?.volume).toBe(38);
    expect(series.points[0]?.isMetricPr).toBe(true);

    // Second point beats both reps (12 vs 10) and weight (+6 kg), skipping id:4 (99 reps)
    expect(series.points[1]?.bestSetMetric).toBe(12);
    expect(series.points[1]?.leftVolume).toBe(12);
    expect(series.points[1]?.rightVolume).toBe(10);
    expect(series.points[1]?.volume).toBe(22);
    expect(series.points[1]?.isMetricPr).toBe(true);
    expect(series.points[1]?.isWeightPr).toBe(true);

    expect(formatMetricDelta(series.points, "best", true)).toBe("+2 reps");
    expect(formatMetricDelta(series.points, "weight", true)).toBe("+6 kg");
  });

  it("computes time-based hold trends and delta formatting accurately", () => {
    const series = buildExerciseProgressSeries(HOLD_HISTORY);
    expect(series.isRepBased).toBe(false);
    expect(series.points[0]?.volume).toBe(15);
    expect(series.points[1]?.volume).toBe(35);
    expect(series.points[1]?.bestSetMetric).toBe(20);
    expect(formatMetricDelta(series.points, "best", false)).toBe("+5s");
    expect(formatMetricDelta(series.points, "volume", false)).toBe("+20s");
  });
});

describe("HistoryView", () => {
  it("filters sessions, picks an exercise, renders SVG trend chart, PR badges, and L/R breakdown", async () => {
    const onOpenDataImport = vi.fn();
    const onOpenSession = vi.fn();
    const onSelectExerciseId = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/exercises/1/history")) {
        return jsonResponse(UNILATERAL_HISTORY);
      }
      return jsonResponse({});
    });

    const { rerender } = render(
      <HistoryView
        sessions={SAMPLE_SESSIONS}
        totalSessions={2}
        loading={false}
        loadingMore={false}
        error={null}
        exercises={[ARCHER_PUSHUP, TUCK_PLANCHE]}
        selectedExerciseId={null}
        onSelectExerciseId={onSelectExerciseId}
        onOpenSession={onOpenSession}
        onOpenDataImport={onOpenDataImport}
        onLoadMore={vi.fn()}
        onRetry={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Data / Import" }));
    expect(onOpenDataImport).toHaveBeenCalledTimes(1);

    // Filter sessions log
    fireEvent.change(screen.getByRole("searchbox", { name: "Filter sessions" }), {
      target: { value: "Cardio" },
    });
    expect(screen.getByText("Cardio Rope")).toBeInTheDocument();
    expect(screen.queryByText("Push & Skills")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear session filter" }));

    // Open session
    fireEvent.click(screen.getByText("Push & Skills"));
    expect(onOpenSession).toHaveBeenCalledWith(20);

    // Pick exercise for trends
    fireEvent.click(screen.getByRole("button", { name: "Pick Exercise" }));
    const picker = screen.getByRole("dialog", { name: "Pick Exercise for Trends" });
    fireEvent.click(within(picker).getByRole("button", { name: /Archer Pushup/ }));
    expect(onSelectExerciseId).toHaveBeenCalledWith(1);

    rerender(
      <HistoryView
        sessions={SAMPLE_SESSIONS}
        totalSessions={2}
        loading={false}
        loadingMore={false}
        error={null}
        exercises={[ARCHER_PUSHUP, TUCK_PLANCHE]}
        selectedExerciseId={1}
        onSelectExerciseId={onSelectExerciseId}
        onOpenSession={onOpenSession}
        onOpenDataImport={onOpenDataImport}
        onLoadMore={vi.fn()}
        onRetry={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("img", { name: "Archer Pushup best trend" })).toBeInTheDocument();
    });
    expect(screen.getByText("+2 reps vs prev")).toBeInTheDocument();
    expect(screen.getAllByText("PR").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("L 12 / R 10")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Weight" }));
    expect(screen.getByRole("img", { name: "Archer Pushup weight trend" })).toBeInTheDocument();
    expect(screen.getByText("+6 kg vs prev")).toBeInTheDocument();
  });
});

describe("SessionDetailView", () => {
  it("renders unilateral sets, modifiers, notes, View trend, and deletes session", async () => {
    const onViewTrend = vi.fn();
    const onDeleted = vi.fn();

    const detail: SessionRead = {
      id: 20,
      routine_id: 1,
      name: "Push & Skills",
      started_at: new Date().toISOString(),
      ended_at: new Date().toISOString(),
      paused_duration_seconds: 0,
      active_duration_seconds: 3240,
      notes: "Great outdoor park session",
      exercise_count: 1,
      total_sets: 2,
      completed_sets: 2,
      is_completed: true,
      exercises: [
        {
          id: 9,
          exercise_id: 1,
          exercise: ARCHER_PUSHUP,
          routine_exercise_id: null,
          section: "main",
          sort_order: 0,
          notes: "Controlled tempo",
          sets: [
            {
              ...BASE_SET,
              id: 1,
              set_order: 1,
              reps: 11,
              reps_other_side: 10,
              weight_kg: 6,
              rpe: 8,
              is_eccentric: true,
            },
            {
              ...BASE_SET,
              id: 2,
              set_order: 2,
              reps: 8,
              reps_other_side: 8,
              is_skipped: true,
            },
          ],
        },
      ],
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const method = input instanceof Request ? input.method : "GET";
      if (method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return jsonResponse(detail);
    });

    render(
      <SessionDetailView
        sessionId={20}
        onBack={vi.fn()}
        onViewExerciseProgress={onViewTrend}
        onDeleted={onDeleted}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Great outdoor park session")).toBeInTheDocument();
    });
    expect(screen.getByText("Controlled tempo")).toBeInTheDocument();
    expect(screen.getByText("+6 kg")).toBeInTheDocument();
    expect(screen.getByText("Ecc")).toBeInTheDocument();
    expect(screen.getByText("RPE 8")).toBeInTheDocument();
    expect(screen.getByText("Skipped")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "View trend" }));
    expect(onViewTrend).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Delete session" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delete" }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(20));
  });
});
