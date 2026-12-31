import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExerciseSummary, RoutineRead, RoutineSummary } from "../../api/client";
import { RoutineEditorView } from "./RoutineEditorView";
import { RoutinesListView } from "./RoutinesListView";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const EXERCISES: ExerciseSummary[] = [
  {
    id: 1,
    slug: "wall-pushup",
    name: "Wall Pushup",
    aliases: [],
    movement_family: "push",
    measurement_type: "reps",
    default_equipment: ["wall"],
    difficulty: 1,
    origin: "system",
    owner_user_id: null,
  },
  {
    id: 2,
    slug: "pullup",
    name: "Pullup",
    aliases: ["Barra fixa"],
    movement_family: "pull",
    measurement_type: "reps",
    default_equipment: ["pullup_bar"],
    difficulty: 4,
    origin: "system",
    owner_user_id: null,
  },
  {
    id: 3,
    slug: "jump-rope",
    name: "Jump Rope",
    aliases: [],
    movement_family: "cardio",
    measurement_type: "duration_seconds",
    default_equipment: ["jump_rope"],
    difficulty: 2,
    origin: "system",
    owner_user_id: null,
  },
];

const ROUTINE_SUMMARIES: RoutineSummary[] = [
  {
    id: 5,
    name: "Upper Pull & Dips",
    description: "",
    scheduled_weekdays: [0, 3],
    is_archived: false,
    exercise_count: 2,
    section_counts: { warmup: 1, main: 1, cooldown: 0 },
    required_equipment: ["wall", "pullup_bar"],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: 6,
    name: "Old Leg Day",
    description: "",
    scheduled_weekdays: [2],
    is_archived: true,
    exercise_count: 1,
    section_counts: { warmup: 0, main: 1, cooldown: 0 },
    required_equipment: ["floor"],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

const ROUTINE_DETAIL: RoutineRead = {
  ...ROUTINE_SUMMARIES[0]!,
  exercises: [
    {
      id: 101,
      exercise_id: 1,
      exercise: EXERCISES[0]!,
      section: "warmup",
      sort_order: 0,
      target_sets: 1,
      target_reps: 20,
      target_duration_seconds: null,
      target_weight_kg: null,
      target_rest_seconds: 60,
      equipment_override: null,
      notes: "",
    },
    {
      id: 102,
      exercise_id: 2,
      exercise: EXERCISES[1]!,
      section: "main",
      sort_order: 0,
      target_sets: 3,
      target_reps: 10,
      target_duration_seconds: null,
      target_weight_kg: 6,
      target_rest_seconds: 90,
      equipment_override: null,
      notes: "",
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("RoutinesListView", () => {
  it("filters by weekday and archived toggle and triggers list actions", async () => {
    const onCreateNew = vi.fn();
    const onStart = vi.fn();
    const onDuplicate = vi.fn().mockResolvedValue(undefined);
    const onToggleArchive = vi.fn().mockResolvedValue(undefined);
    const onToggleIncludeArchived = vi.fn();

    const { rerender } = render(
      <RoutinesListView
        routines={ROUTINE_SUMMARIES}
        includeArchived={false}
        loading={false}
        error={null}
        startingRoutineId={null}
        onToggleIncludeArchived={onToggleIncludeArchived}
        onRetry={vi.fn()}
        onCreateNew={onCreateNew}
        onOpenRoutine={vi.fn()}
        onStartRoutine={onStart}
        onDuplicateRoutine={onDuplicate}
        onToggleArchiveRoutine={onToggleArchive}
      />,
    );

    expect(screen.getByText("Upper Pull & Dips")).toBeInTheDocument();
    expect(screen.queryByText("Old Leg Day")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tue" }));
    expect(screen.getByText("No routines on this day")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all days" }));
    expect(screen.getByText("Upper Pull & Dips")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New Routine" }));
    expect(onCreateNew).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Start Session" }));
    expect(onStart).toHaveBeenCalledWith(ROUTINE_SUMMARIES[0]);

    fireEvent.click(screen.getByRole("button", { name: "Duplicate Upper Pull & Dips" }));
    await waitFor(() => expect(onDuplicate).toHaveBeenCalledWith(ROUTINE_SUMMARIES[0]));

    fireEvent.click(screen.getByRole("button", { name: "Archive Upper Pull & Dips" }));
    await waitFor(() => expect(onToggleArchive).toHaveBeenCalledWith(ROUTINE_SUMMARIES[0]));

    fireEvent.click(screen.getByRole("button", { name: "Archived" }));
    expect(onToggleIncludeArchived).toHaveBeenCalledWith(true);

    rerender(
      <RoutinesListView
        routines={ROUTINE_SUMMARIES}
        includeArchived
        loading={false}
        error={null}
        startingRoutineId={null}
        onToggleIncludeArchived={onToggleIncludeArchived}
        onRetry={vi.fn()}
        onCreateNew={onCreateNew}
        onOpenRoutine={vi.fn()}
        onStartRoutine={onStart}
        onDuplicateRoutine={onDuplicate}
        onToggleArchiveRoutine={onToggleArchive}
      />,
    );
    expect(screen.getByText("Old Leg Day")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore Old Leg Day" })).toBeInTheDocument();
  });
});

describe("RoutineEditorView", () => {
  it("creates a routine using exercise picker, zero-keyboard steppers, cardio minutes, and reordering", async () => {
    let postedBody: Record<string, unknown> | null = null;
    const onSaved = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (input instanceof Request) {
        postedBody = (await input.json()) as Record<string, unknown>;
      }
      return jsonResponse({ ...ROUTINE_DETAIL, id: 20, name: "Cardio & Pull" }, 201);
    });

    render(
      <RoutineEditorView
        routineId={null}
        exercises={EXERCISES}
        onBack={vi.fn()}
        onSaved={onSaved}
        onDuplicated={vi.fn()}
        onDeleted={vi.fn()}
        onStartRoutine={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText("Routine Name"), {
      target: { value: "Cardio & Pull" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mon" }));
    fireEvent.click(screen.getByRole("button", { name: "Thu" }));

    // Add Wall Pushup to Warm-up
    fireEvent.click(screen.getByRole("button", { name: "Add to Warm-up" }));
    let picker = screen.getByRole("dialog", { name: "Add to Warm-up" });
    fireEvent.click(within(picker).getByRole("button", { name: /Wall Pushup/ }));

    // Add Pullup and Jump Rope to Main
    fireEvent.click(screen.getByRole("button", { name: "Add to Main" }));
    picker = screen.getByRole("dialog", { name: "Add to Main" });
    fireEvent.click(within(picker).getByRole("button", { name: /Pullup/ }));

    fireEvent.click(screen.getByRole("button", { name: "Add to Main" }));
    picker = screen.getByRole("dialog", { name: "Add to Main" });
    fireEvent.click(within(picker).getByRole("button", { name: /Jump Rope/ }));

    // Edit Pullup targets via Stepper (+6 kg, 120s rest, 12 reps)
    fireEvent.click(screen.getByRole("button", { name: "Edit Pullup targets" }));
    let targetSheet = screen.getByRole("dialog", { name: "Pullup" });
    fireEvent.click(within(targetSheet).getByRole("button", { name: "12" }));
    fireEvent.click(within(targetSheet).getByRole("button", { name: "+6 kg" }));
    fireEvent.click(within(targetSheet).getByRole("button", { name: "120s" }));
    fireEvent.click(within(targetSheet).getByRole("button", { name: "Done" }));

    // Edit Jump Rope targets in Minutes (Cardio) mode (20m -> 1200s)
    fireEvent.click(screen.getByRole("button", { name: "Edit Jump Rope targets" }));
    targetSheet = screen.getByRole("dialog", { name: "Jump Rope" });
    fireEvent.click(within(targetSheet).getByRole("button", { name: "Minutes (Cardio)" }));
    fireEvent.click(within(targetSheet).getByRole("button", { name: "20m" }));
    fireEvent.click(within(targetSheet).getByRole("button", { name: "Done" }));

    // Reorder Jump Rope above Pullup in Main section
    fireEvent.click(screen.getByRole("button", { name: "Move Jump Rope up" }));

    fireEvent.click(screen.getByRole("button", { name: "Save Routine" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    expect(postedBody).not.toBeNull();
    expect(postedBody!["name"]).toBe("Cardio & Pull");
    expect(postedBody!["scheduled_weekdays"]).toEqual([0, 3]);
    expect(postedBody!["exercises"]).toEqual([
      expect.objectContaining({ exercise_id: 1, section: "warmup", sort_order: 0 }),
      expect.objectContaining({
        exercise_id: 3,
        section: "main",
        sort_order: 0,
        target_duration_seconds: 1200,
      }),
      expect.objectContaining({
        exercise_id: 2,
        section: "main",
        sort_order: 1,
        target_reps: 12,
        target_weight_kg: 6,
        target_rest_seconds: 120,
      }),
    ]);
  });

  it("loads, duplicates, archives, and deletes an existing routine", async () => {
    const onSaved = vi.fn();
    const onDuplicated = vi.fn();
    const onDeleted = vi.fn();
    const onStartRoutine = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : "GET";

      if (url.includes("/duplicate") && method === "POST") {
        return jsonResponse({ ...ROUTINE_DETAIL, id: 99, name: "Upper Pull & Dips (copy)" }, 201);
      }
      if (method === "PATCH") {
        return jsonResponse({ ...ROUTINE_DETAIL, is_archived: true });
      }
      if (method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return jsonResponse(ROUTINE_DETAIL);
    });

    render(
      <RoutineEditorView
        routineId={5}
        exercises={EXERCISES}
        onBack={vi.fn()}
        onSaved={onSaved}
        onDuplicated={onDuplicated}
        onDeleted={onDeleted}
        onStartRoutine={onStartRoutine}
      />,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue("Upper Pull & Dips")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Start Session" }));
    expect(onStartRoutine).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Duplicate routine" }));
    await waitFor(() => expect(onDuplicated).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Archive routine" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Delete routine" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delete" }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(5));
  });
});
