import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import {
  createMemoryOfflineStore,
  resetDefaultOfflineStoreForTests,
} from "./storage/offlineDb";
import { toBackendWeekday } from "./utils/format";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeRoutine(overrides: Partial<Record<string, unknown>> = {}) {
  const today = toBackendWeekday(new Date());
  return {
    id: 1,
    name: "Upper Pull & Dips",
    description: "",
    scheduled_weekdays: [today],
    is_archived: false,
    exercise_count: 5,
    section_counts: { warmup: 1, main: 3, cooldown: 1 },
    required_equipment: ["floor", "pullup_bar"],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    exercises: [],
    ...overrides,
  };
}

function makeSessionSummary(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 10,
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
    ...overrides,
  };
}

function mockDashboardFetch(options: {
  routines?: unknown[];
  completed?: unknown[];
  active?: unknown[];
  createdSession?: unknown;
  failHealth?: boolean;
}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");

    if (url.includes("/api/v1/health")) {
      if (options.failHealth) {
        throw new Error("Network down");
      }
      return jsonResponse({
        status: "ok",
        app: "Kinesis",
        version: "0.1.0",
        database: "ok",
      });
    }
    if (url.includes("/api/v1/equipment-profiles")) {
      return jsonResponse({ items: [], total: 0 });
    }
    if (url.includes("/api/v1/recovery/weekly")) {
      return jsonResponse({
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
      });
    }
    if (url.includes("/api/v1/mastery/skill-tree")) {
      return jsonResponse({
        movement_family: "push",
        available_families: ["push"],
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        nodes: [],
        edges: [],
      });
    }
    if (url.includes("/api/v1/mastery")) {
      return jsonResponse({
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        suggestions: [],
        items: [],
      });
    }
    if (url.includes("/api/v1/routines")) {
      return jsonResponse({ items: options.routines ?? [], total: (options.routines ?? []).length });
    }
    if (url.includes("/api/v1/sessions") && method === "POST") {
      return jsonResponse(
        options.createdSession ??
          makeSessionSummary({
            id: 99,
            name: "Upper Pull & Dips",
            ended_at: null,
            active_duration_seconds: null,
            is_completed: false,
            exercises: [],
          }),
        201,
      );
    }
    if (url.includes("/api/v1/sessions") && url.includes("status=active")) {
      return jsonResponse({
        items: options.active ?? [],
        total: (options.active ?? []).length,
        limit: 1,
        offset: 0,
      });
    }
    if (/\/api\/v1\/sessions\/\d+/.test(url) && method === "GET") {
      const firstActive = (options.active?.[0] as Record<string, unknown> | undefined) ?? {};
      return jsonResponse({
        ...makeSessionSummary({
          ended_at: null,
          active_duration_seconds: null,
          is_completed: false,
        }),
        ...firstActive,
        exercises: [],
      });
    }
    if (url.includes("/api/v1/exercises")) {
      return jsonResponse({ items: [], total: 0, limit: 200, offset: 0 });
    }
    if (url.includes("/api/v1/sessions")) {
      return jsonResponse({
        items: options.completed ?? [],
        total: (options.completed ?? []).length,
        limit: 30,
        offset: 0,
      });
    }
    return jsonResponse({}, 404);
  });
}

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  resetDefaultOfflineStoreForTests();
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
});

describe("App shell and Home flow", () => {
  it("renders Home summary with routine, weekly metrics, last session, and API footer", async () => {
    mockDashboardFetch({
      routines: [makeRoutine()],
      completed: [makeSessionSummary()],
      active: [],
    });

    render(<App />);

    expect(screen.getByRole("heading", { name: "Kinesis" })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("Upper Pull & Dips")).toBeInTheDocument();
    });

    expect(screen.getByText("5 exercises")).toBeInTheDocument();
    expect(screen.getByLabelText("Weekly workout summary")).toHaveTextContent("1");
    expect(screen.getByLabelText("Weekly workout summary")).toHaveTextContent("12");
    expect(screen.getByLabelText("Weekly workout summary")).toHaveTextContent("54m");
    expect(screen.getByText("Push & Skills")).toBeInTheDocument();
    expect(screen.getByText("API ok · v0.1.0")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Resume / })).not.toBeInTheDocument();
  });

  it("docks ActiveSessionMiniBar, expands to focused player without bottom nav, and minimizes back to last tab", async () => {
    const activeStartedAt = new Date(Date.now() - 125_000).toISOString();
    mockDashboardFetch({
      routines: [makeRoutine()],
      completed: [],
      active: [
        makeSessionSummary({
          id: 42,
          routine_id: 2,
          name: "Park Pull Day",
          started_at: activeStartedAt,
          ended_at: null,
          active_duration_seconds: null,
          is_completed: false,
          completed_sets: 3,
          total_sets: 9,
        }),
      ],
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Resume Park Pull Day" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Routines" }));
    expect(screen.getByRole("heading", { name: "Routines" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resume Park Pull Day" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Resume Park Pull Day" }));
    expect(screen.getByRole("heading", { name: "Park Pull Day" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Primary navigation" })).not.toBeInTheDocument();
    expect(screen.getByText("3/9")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Minimize workout player" }));
    expect(screen.getByRole("heading", { name: "Routines" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resume Park Pull Day" })).toBeInTheDocument();
  });

  it("starts a session from Today's Routine card and opens focused workout shell", async () => {
    const fetchMock = mockDashboardFetch({
      routines: [makeRoutine()],
      completed: [],
      active: [],
    });

    render(<App />);

    const startBtn = await screen.findByRole("button", { name: "Start Session" });
    expect(startBtn).toHaveClass("min-h-12");
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Upper Pull & Dips" })).toBeInTheDocument();
      expect(screen.queryByRole("navigation", { name: "Primary navigation" })).not.toBeInTheDocument();
    });

    const postCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input instanceof Request ? input.url : input).includes("/api/v1/sessions") &&
        (init?.method ?? (input instanceof Request ? input.method : "GET")) === "POST",
    );
    expect(postCall).toBeDefined();
  });

  it("navigates across History and Data / Import placeholders and recovers from API error", async () => {
    let fail = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (url.includes("/api/v1/health")) {
        if (fail) throw new Error("Network down");
        return jsonResponse({ status: "ok", app: "Kinesis", version: "0.1.0", database: "ok" });
      }
      if (url.includes("/api/v1/equipment-profiles")) {
      return jsonResponse({ items: [], total: 0 });
    }
    if (url.includes("/api/v1/recovery/weekly")) {
      return jsonResponse({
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
      });
    }
    if (url.includes("/api/v1/mastery/skill-tree")) {
      return jsonResponse({
        movement_family: "push",
        available_families: ["push"],
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        nodes: [],
        edges: [],
      });
    }
    if (url.includes("/api/v1/mastery")) {
      return jsonResponse({
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        suggestions: [],
        items: [],
      });
    }
    if (url.includes("/api/v1/routines")) {
        return jsonResponse({ items: [], total: 0 });
      }
      return jsonResponse({ items: [], total: 0, limit: 30, offset: 0 });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Network down");
    });

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByText("No routines yet")).toBeInTheDocument();
      expect(screen.getByText("API ok · v0.1.0")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(screen.getByRole("heading", { name: "History" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Data / Import" }));
    expect(screen.getByRole("heading", { name: "Data & Import" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to History" }));
    expect(screen.getByRole("heading", { name: "History" })).toBeInTheDocument();
  });

  it("navigates from Home to Exercises, opens Exercise Detail, and returns with mini-bar docked", async () => {
    const sampleExercise = {
      id: 7,
      slug: "archer-pushup",
      name: "Archer Pushup",
      aliases: ["Flexão arqueiro"],
      movement_family: "push",
      measurement_type: "reps_unilateral",
      default_equipment: ["floor"],
      difficulty: 6,
      origin: "system",
      owner_user_id: null,
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/api/v1/health")) {
        return jsonResponse({ status: "ok", app: "Kinesis", version: "0.1.0", database: "ok" });
      }
      if (url.includes("/api/v1/equipment-profiles")) {
      return jsonResponse({ items: [], total: 0 });
    }
    if (url.includes("/api/v1/recovery/weekly")) {
      return jsonResponse({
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
      });
    }
    if (url.includes("/api/v1/mastery/skill-tree")) {
      return jsonResponse({
        movement_family: "push",
        available_families: ["push"],
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        nodes: [],
        edges: [],
      });
    }
    if (url.includes("/api/v1/mastery")) {
      return jsonResponse({
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        suggestions: [],
        items: [],
      });
    }
    if (url.includes("/api/v1/routines")) {
        return jsonResponse({ items: [], total: 0 });
      }
      if (url.includes("/api/v1/sessions") && url.includes("status=active")) {
        return jsonResponse({
          items: [
            makeSessionSummary({
              id: 55,
              name: "Push Day",
              ended_at: null,
              active_duration_seconds: null,
              is_completed: false,
            }),
          ],
          total: 1,
          limit: 1,
          offset: 0,
        });
      }
      if (/\/api\/v1\/sessions\/55/.test(url)) {
        return jsonResponse({
          ...makeSessionSummary({
            id: 55,
            name: "Push Day",
            ended_at: null,
            active_duration_seconds: null,
            is_completed: false,
          }),
          exercises: [],
        });
      }
      if (url.includes("/api/v1/sessions")) {
        return jsonResponse({ items: [], total: 0, limit: 30, offset: 0 });
      }
      if (url.includes("/api/v1/exercises/7/relations")) {
        return jsonResponse({
          exercise_id: 7,
          regressions: [],
          progressions: [],
          variations: [],
          prerequisites: [],
        });
      }
      if (url.includes("/api/v1/exercises/7/history")) {
        return jsonResponse({
          exercise_id: 7,
          exercise: sampleExercise,
          entries: [],
          total: 0,
          best_reps: null,
          best_duration_seconds: null,
          best_weight_kg: null,
        });
      }
      if (url.includes("/api/v1/exercises/7")) {
        return jsonResponse({
          ...sampleExercise,
          description: "Unilateral push progression.",
          form_cues: ["Keep straight arm locked"],
          primary_muscles: ["chest"],
          secondary_muscles: ["triceps"],
          joints: ["shoulder"],
          mastery_criteria: null,
          media: [],
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        });
      }
      if (url.includes("/api/v1/exercises")) {
        return jsonResponse({ items: [sampleExercise], total: 1, limit: 200, offset: 0 });
      }
      return jsonResponse({}, 404);
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Resume Push Day" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Exercises" }));
    const row = await screen.findByText("Archer Pushup");
    expect(screen.getByRole("button", { name: "Resume Push Day" })).toBeInTheDocument();

    fireEvent.click(row);
    await waitFor(() => {
      expect(screen.getByText("Keep straight arm locked")).toBeInTheDocument();
    });
    expect(window.location.pathname).toBe("/exercises/7");
    expect(screen.getByRole("button", { name: "Resume Push Day" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to Exercises" }));
    expect(window.location.pathname).toBe("/exercises");
    expect(screen.getByRole("heading", { name: "Exercises" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resume Push Day" })).toBeInTheDocument();
  });

  it("navigates from Home to Routines, opens New Routine editor, and returns with mini-bar docked", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/api/v1/health")) {
        return jsonResponse({ status: "ok", app: "Kinesis", version: "0.1.0", database: "ok" });
      }
      if (url.includes("/api/v1/equipment-profiles")) {
      return jsonResponse({ items: [], total: 0 });
    }
    if (url.includes("/api/v1/recovery/weekly")) {
      return jsonResponse({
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
      });
    }
    if (url.includes("/api/v1/mastery/skill-tree")) {
      return jsonResponse({
        movement_family: "push",
        available_families: ["push"],
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        nodes: [],
        edges: [],
      });
    }
    if (url.includes("/api/v1/mastery")) {
      return jsonResponse({
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        suggestions: [],
        items: [],
      });
    }
    if (url.includes("/api/v1/routines")) {
        return jsonResponse({ items: [makeRoutine()], total: 1 });
      }
      if (url.includes("/api/v1/exercises")) {
        return jsonResponse({ items: [], total: 0, limit: 200, offset: 0 });
      }
      if (url.includes("/api/v1/sessions") && url.includes("status=active")) {
        return jsonResponse({
          items: [
            makeSessionSummary({
              id: 56,
              name: "Core Flow",
              ended_at: null,
              active_duration_seconds: null,
              is_completed: false,
            }),
          ],
          total: 1,
          limit: 1,
          offset: 0,
        });
      }
      if (/\/api\/v1\/sessions\/56/.test(url)) {
        return jsonResponse({
          ...makeSessionSummary({
            id: 56,
            name: "Core Flow",
            ended_at: null,
            active_duration_seconds: null,
            is_completed: false,
          }),
          exercises: [],
        });
      }
      return jsonResponse({ items: [], total: 0, limit: 30, offset: 0 });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Resume Core Flow" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Routines" }));
    expect(screen.getByRole("heading", { name: "Routines" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resume Core Flow" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New Routine" }));
    expect(window.location.pathname).toBe("/routines/new");
    expect(screen.getByRole("heading", { name: "New Routine" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resume Core Flow" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to Routines" }));
    expect(window.location.pathname).toBe("/routines");
    expect(screen.getByRole("heading", { name: "Routines" })).toBeInTheDocument();
  });

  it("restores saved active-session draft offline, queues completion, and auto-syncs on reconnect", async () => {
    const store = createMemoryOfflineStore();
    await store.saveActiveDraft({
      clientId: "offline-client-9",
      serverSessionId: null,
      focusedIndex: 0,
      dirtyOffline: true,
      updatedAt: "2026-12-30T10:00:00Z",
      session: {
        id: -999,
        routine_id: null,
        name: "Offline Park Session",
        started_at: "2026-12-30T09:30:00Z",
        ended_at: null,
        paused_duration_seconds: 0,
        active_duration_seconds: null,
        notes: "",
        exercise_count: 1,
        total_sets: 1,
        completed_sets: 0,
        is_completed: false,
        exercises: [
          {
            id: -1000,
            exercise_id: 1,
            exercise: {
              id: 1,
              slug: "pushup",
              name: "Pushup",
              aliases: [],
              movement_family: "push",
              measurement_type: "reps",
              default_equipment: ["floor"],
              difficulty: 2,
              origin: "system",
              owner_user_id: null,
            },
            routine_exercise_id: null,
            section: "main",
            sort_order: 0,
            notes: "",
            sets: [
              {
                id: -1001,
                set_order: 1,
                reps: 15,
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
                completed_at: null,
              },
            ],
          },
        ],
      },
    });

    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    let syncedPayload: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : "GET";
      if (!navigator.onLine) {
        throw new Error("Offline");
      }
      if (url.includes("/api/v1/sessions") && method === "POST" && input instanceof Request) {
        syncedPayload = (await input.json()) as Record<string, unknown>;
        return jsonResponse(
          {
            ...makeSessionSummary({ id: 500, name: "Offline Park Session", is_completed: true }),
            exercises: [],
          },
          201,
        );
      }
      if (url.includes("/api/v1/health")) {
        return jsonResponse({ status: "ok", app: "Kinesis", version: "0.1.0", database: "ok" });
      }
      if (url.includes("/api/v1/equipment-profiles")) {
      return jsonResponse({ items: [], total: 0 });
    }
    if (url.includes("/api/v1/recovery/weekly")) {
      return jsonResponse({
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
      });
    }
    if (url.includes("/api/v1/mastery/skill-tree")) {
      return jsonResponse({
        movement_family: "push",
        available_families: ["push"],
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        nodes: [],
        edges: [],
      });
    }
    if (url.includes("/api/v1/mastery")) {
      return jsonResponse({
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        suggestions: [],
        items: [],
      });
    }
    if (url.includes("/api/v1/routines")) {
        return jsonResponse({ items: [], total: 0 });
      }
      return jsonResponse({ items: [], total: 0, limit: 30, offset: 0 });
    });

    render(<App offlineStore={store} />);

    // Restores draft mini-bar intact even while offline
    const miniBar = await screen.findByRole("button", { name: "Resume Offline Park Session" });
    fireEvent.click(miniBar);

    expect(await screen.findByRole("heading", { name: "Pushup" })).toBeInTheDocument();
    expect(screen.getByText("15 reps")).toBeInTheDocument();

    // Complete set offline & finish -> queued locally
    fireEvent.click(screen.getByRole("button", { name: "Complete set 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    const finishDialog = screen.getByRole("dialog", { name: "Finish Workout" });
    fireEvent.click(within(finishDialog).getByRole("button", { name: "Complete Session" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("Queued: 1");
    });
    expect(await store.loadActiveDraft()).toBeNull();
    expect(await store.listQueuedSessions()).toHaveLength(1);

    // Reconnect -> auto-syncs idempotently and clears queue
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    window.dispatchEvent(new Event("online"));

    await waitFor(() => {
      expect(syncedPayload).not.toBeNull();
    });
    expect(syncedPayload!["external_source"]).toBe("pwa_offline");
    expect(syncedPayload!["external_id"]).toBe("offline-client-9");

    await waitFor(async () => {
      expect(await store.listQueuedSessions()).toHaveLength(0);
    });
  });

  it("navigates from History log to Session Detail and back", async () => {
    const completed = makeSessionSummary({ id: 10, name: "Upper Pull Day" });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/api/v1/health")) {
        return jsonResponse({ status: "ok", app: "Kinesis", version: "0.1.0", database: "ok" });
      }
      if (url.includes("/api/v1/equipment-profiles")) {
      return jsonResponse({ items: [], total: 0 });
    }
    if (url.includes("/api/v1/recovery/weekly")) {
      return jsonResponse({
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
      });
    }
    if (url.includes("/api/v1/mastery/skill-tree")) {
      return jsonResponse({
        movement_family: "push",
        available_families: ["push"],
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        nodes: [],
        edges: [],
      });
    }
    if (url.includes("/api/v1/mastery")) {
      return jsonResponse({
        summary: {
          mastered_count: 0,
          working_on_count: 0,
          available_count: 0,
          locked_count: 0,
          total_exercises: 0,
        },
        suggestions: [],
        items: [],
      });
    }
    if (url.includes("/api/v1/routines")) {
        return jsonResponse({ items: [], total: 0 });
      }
      if (url.includes("/api/v1/exercises")) {
        return jsonResponse({ items: [], total: 0, limit: 200, offset: 0 });
      }
      if (url.includes("/api/v1/sessions/10")) {
        return jsonResponse({ ...completed, exercises: [] });
      }
      if (url.includes("status=active")) {
        return jsonResponse({ items: [], total: 0, limit: 1, offset: 0 });
      }
      return jsonResponse({ items: [completed], total: 1, limit: 30, offset: 0 });
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));

    const item = await screen.findByText("Upper Pull Day");
    fireEvent.click(item);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/history/10");
      expect(screen.getByRole("heading", { name: "Upper Pull Day" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Back to History" }));
    expect(window.location.pathname).toBe("/history");
  });
});
