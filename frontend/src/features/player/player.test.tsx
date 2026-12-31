import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExerciseSummary, SessionRead, SessionSummary } from "../../api/client";
import { ActiveWorkoutPlayer } from "./ActiveWorkoutPlayer";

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

const ONE_ARM_PUSHUP: ExerciseSummary = {
  id: 2,
  slug: "one-arm-pushup",
  name: "One-Arm Pushup",
  aliases: [],
  movement_family: "push",
  measurement_type: "reps_unilateral",
  default_equipment: ["floor"],
  difficulty: 9,
  origin: "system",
  owner_user_id: null,
};

const PULLUP: ExerciseSummary = {
  id: 3,
  slug: "pullup",
  name: "Pullup",
  aliases: [],
  movement_family: "pull",
  measurement_type: "reps",
  default_equipment: ["pullup_bar"],
  difficulty: 4,
  origin: "system",
  owner_user_id: null,
};

const ALL_EXERCISES = [ARCHER_PUSHUP, ONE_ARM_PUSHUP, PULLUP];

function makeSessionRead(): SessionRead {
  return {
    id: 42,
    routine_id: 7,
    name: "Push & Skills",
    started_at: new Date(Date.now() - 600_000).toISOString(),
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
        id: 201,
        exercise_id: 1,
        exercise: ARCHER_PUSHUP,
        routine_exercise_id: 11,
        section: "main",
        sort_order: 0,
        notes: "",
        sets: [
          {
            id: 301,
            set_order: 1,
            reps: 10,
            reps_other_side: 9,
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
  };
}

function toSummary(detail: SessionRead): SessionSummary {
  return {
    id: detail.id,
    routine_id: detail.routine_id,
    name: detail.name,
    started_at: detail.started_at,
    ended_at: detail.ended_at,
    paused_duration_seconds: detail.paused_duration_seconds,
    active_duration_seconds: detail.active_duration_seconds,
    notes: detail.notes,
    exercise_count: detail.exercise_count,
    total_sets: detail.total_sets,
    completed_sets: detail.completed_sets,
    is_completed: detail.is_completed,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ActiveWorkoutPlayer", () => {
  it("supports 1-tap set completion, last-session cue, L/R modifiers, and 48px targets", async () => {
    let current = makeSessionRead();
    const calls: { url: string; method: string; body: Record<string, unknown> | null }[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : "GET";
      const body =
        input instanceof Request && method !== "GET" && method !== "DELETE"
          ? ((await input.json()) as Record<string, unknown>)
          : null;
      calls.push({ url, method, body });

      if (url.includes("/last-performed")) {
        return jsonResponse({
          exercise_id: 1,
          entry: {
            session_id: 10,
            session_name: "Prev Push",
            started_at: "2026-12-20T10:00:00Z",
            ended_at: "2026-12-20T11:00:00Z",
            session_exercise_id: 50,
            notes: "",
            sets: [
              {
                ...current.exercises[0]!.sets[0]!,
                reps: 11,
                reps_other_side: 11,
                weight_kg: 6,
                completed_at: "2026-12-20T10:20:00Z",
              },
            ],
          },
        });
      }
      if (url.includes("/sets/301") && method === "PATCH") {
        return jsonResponse({
          ...current.exercises[0]!.sets[0]!,
          ...body,
        });
      }
      return jsonResponse({});
    });

    const { rerender } = render(
      <ActiveWorkoutPlayer
        session={toSummary(current)}
        sessionDetail={current}
        exercises={ALL_EXERCISES}
        elapsedSeconds={600}
        isOnline
        onMinimize={vi.fn()}
        onSessionChange={(next) => {
          current = next;
          rerender(
            <ActiveWorkoutPlayer
              session={toSummary(current)}
              sessionDetail={current}
              exercises={ALL_EXERCISES}
              elapsedSeconds={600}
              isOnline
              onMinimize={vi.fn()}
              onSessionChange={(n) => {
                current = n;
              }}
              onSessionCompleted={vi.fn()}
              onSessionDiscarded={vi.fn()}
            />,
          );
        }}
        onSessionCompleted={vi.fn()}
        onSessionDiscarded={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Last time: 1×11 L/R · +6 kg")).toBeInTheDocument();
    });
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();

    // Primary tap targets are >= 48px (min-h-12)
    const completeBtn = screen.getByRole("button", { name: "Complete set 1" });
    expect(completeBtn).toHaveClass("min-h-12", "min-w-12");
    expect(screen.getByRole("button", { name: "Finish" })).toHaveClass("min-h-12");
    expect(screen.getByRole("button", { name: "Minimize workout player" })).toHaveClass("min-h-12");

    // 1-tap complete also auto-starts the rest countdown
    fireEvent.click(completeBtn);
    await waitFor(() => {
      const patchCall = calls.find((c) => c.url.includes("/sets/301") && c.method === "PATCH");
      expect(patchCall?.body?.["completed_at"]).toBeTruthy();
      expect(screen.getByText("01:30")).toBeInTheDocument();
    });

    // Open modifier sheet for L/R + modifiers
    fireEvent.click(screen.getByRole("button", { name: "Edit set 1" }));
    const dialog = screen.getByRole("dialog", { name: "Set #1" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Match R = L (10)" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "+6 kg" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Light" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "8" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Eccentric (Ecc)" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save Set" }));

    await waitFor(() => {
      const modCall = [...calls]
        .reverse()
        .find((c) => c.url.includes("/sets/301") && c.method === "PATCH");
      expect(modCall?.body).toEqual(
        expect.objectContaining({
          reps: 10,
          reps_other_side: 10,
          weight_kg: 6,
          band_assistance: "Light",
          rpe: 8,
          is_eccentric: true,
        }),
      );
    });
  });

  it("swaps progression, adds set, adds extra exercise, and completes session without mutating routines", async () => {
    let current = makeSessionRead();
    const routineCalls: string[] = [];
    const onCompleted = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : "GET";
      if (url.includes("/routines")) routineCalls.push(url);

      if (url.includes("/last-performed")) {
        return jsonResponse({ exercise_id: 1, entry: null });
      }
      if (url.includes("/relations")) {
        return jsonResponse({
          exercise_id: 1,
          regressions: [],
          progressions: [
            { id: 88, relation_type: "progression", exercise: ONE_ARM_PUSHUP },
          ],
          variations: [],
          prerequisites: [],
        });
      }
      if (url.includes("/sessions/42/exercises/201") && method === "PATCH") {
        return jsonResponse({
          ...current.exercises[0]!,
          exercise_id: 2,
          exercise: ONE_ARM_PUSHUP,
        });
      }
      if (url.includes("/sessions/42/exercises/201/sets") && method === "POST") {
        return jsonResponse(
          {
            ...current.exercises[0]!.sets[0]!,
            id: 302,
            set_order: 2,
          },
          201,
        );
      }
      if (url.includes("/sessions/42/exercises") && method === "POST") {
        return jsonResponse(
          {
            id: 202,
            exercise_id: 3,
            exercise: PULLUP,
            routine_exercise_id: null,
            section: "main",
            sort_order: 1,
            notes: "",
            sets: [
              {
                id: 401,
                set_order: 1,
                reps: 10,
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
          201,
        );
      }
      if (url.includes("/sessions/42/complete") && method === "POST") {
        return jsonResponse({
          ...current,
          ended_at: new Date().toISOString(),
          is_completed: true,
        });
      }
      return jsonResponse(current);
    });

    const handleChange = (next: SessionRead) => {
      current = next;
      rerender(
        <ActiveWorkoutPlayer
          session={toSummary(current)}
          sessionDetail={current}
          exercises={ALL_EXERCISES}
          elapsedSeconds={700}
          isOnline
          onMinimize={vi.fn()}
          onSessionChange={handleChange}
          onSessionCompleted={onCompleted}
          onSessionDiscarded={vi.fn()}
        />,
      );
    };

    const { rerender } = render(
      <ActiveWorkoutPlayer
        session={toSummary(current)}
        sessionDetail={current}
        exercises={ALL_EXERCISES}
        elapsedSeconds={700}
        isOnline
        onMinimize={vi.fn()}
        onSessionChange={handleChange}
        onSessionCompleted={onCompleted}
        onSessionDiscarded={vi.fn()}
      />,
    );

    // Swap progression
    fireEvent.click(screen.getByRole("button", { name: "Swap progression" }));
    const swapDialog = await screen.findByRole("dialog", { name: "Swap progression" });
    const targetBtn = await within(swapDialog).findByRole("button", { name: /One-Arm Pushup/ });
    fireEvent.click(targetBtn);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "One-Arm Pushup" })).toBeInTheDocument();
    });

    // Add Set
    fireEvent.click(screen.getByRole("button", { name: "Add Set" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Complete set 2" })).toBeInTheDocument();
    });

    // Add Extra Exercise
    fireEvent.click(screen.getByRole("button", { name: "Add extra exercise" }));
    const picker = screen.getByRole("dialog", { name: "Add extra exercise" });
    fireEvent.click(within(picker).getByRole("button", { name: /Pullup/ }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Pullup" })).toBeInTheDocument();
    });

    // Finish session
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    const finishDialog = screen.getByRole("dialog", { name: "Finish Workout" });
    fireEvent.change(within(finishDialog).getByLabelText("Session Notes (optional)"), {
      target: { value: "Solid park session" },
    });
    fireEvent.click(within(finishDialog).getByRole("button", { name: "Complete Session" }));

    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(routineCalls).toHaveLength(0);
  });
});
