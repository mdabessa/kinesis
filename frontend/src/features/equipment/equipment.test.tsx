import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EquipmentProfileRead, ExerciseSummary, RoutineSummary } from "../../api/client";
import {
  exerciseFitsProfile,
  matchesEquipmentProfile,
  routineFitsProfile,
} from "../../utils/equipmentFilter";
import { ExerciseLibraryView } from "../exercises/ExerciseLibraryView";
import { RoutinesListView } from "../routines/RoutinesListView";
import { EquipmentProfilesSheet } from "./EquipmentProfilesSheet";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const TRAVEL_PROFILE: EquipmentProfileRead = {
  id: 1,
  name: "Travel",
  equipment: ["floor"],
  is_default: false,
  created_at: "2026-01-01T00:00:00Z",
};

const HOME_PROFILE: EquipmentProfileRead = {
  id: 2,
  name: "Home",
  equipment: ["floor", "parallettes", "pullup_bar", "wall"],
  is_default: true,
  created_at: "2026-01-01T00:00:00Z",
};

const EXERCISES: ExerciseSummary[] = [
  {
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
  {
    id: 2,
    slug: "parallettes-l-sit",
    name: "Parallettes L-sit",
    aliases: [],
    movement_family: "core",
    measurement_type: "hold_seconds",
    default_equipment: ["parallettes"],
    difficulty: 5,
    origin: "system",
    owner_user_id: null,
  },
  {
    id: 3,
    slug: "decline-pushup",
    name: "Decline Pushup",
    aliases: [],
    movement_family: "push",
    measurement_type: "reps",
    default_equipment: ["floor", "box"],
    difficulty: 3,
    origin: "system",
    owner_user_id: null,
  },
  {
    id: 4,
    slug: "shadow-boxing",
    name: "Shadow Boxing",
    aliases: [],
    movement_family: "cardio",
    measurement_type: "duration_seconds",
    default_equipment: [],
    difficulty: 1,
    origin: "user_custom",
    owner_user_id: 1,
  },
];

const ROUTINES: RoutineSummary[] = [
  {
    id: 10,
    name: "Hotel Floor",
    description: "",
    scheduled_weekdays: [0],
    is_archived: false,
    exercise_count: 1,
    section_counts: { warmup: 0, main: 1, cooldown: 0 },
    required_equipment: ["floor"],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: 11,
    name: "Home Upper",
    description: "",
    scheduled_weekdays: [1],
    is_archived: false,
    exercise_count: 2,
    section_counts: { warmup: 0, main: 2, cooldown: 0 },
    required_equipment: ["floor", "parallettes"],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: 12,
    name: "Rings Strength",
    description: "",
    scheduled_weekdays: [2],
    is_archived: false,
    exercise_count: 1,
    section_counts: { warmup: 0, main: 1, cooldown: 0 },
    required_equipment: ["rings"],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("equipmentFilter utilities", () => {
  it("matches subset semantics for exercises and routines", () => {
    expect(matchesEquipmentProfile(["rings"], null)).toBe(true);
    expect(matchesEquipmentProfile([], TRAVEL_PROFILE)).toBe(true);
    expect(exerciseFitsProfile(EXERCISES[0]!, TRAVEL_PROFILE)).toBe(true);
    expect(exerciseFitsProfile(EXERCISES[1]!, TRAVEL_PROFILE)).toBe(false);
    expect(exerciseFitsProfile(EXERCISES[2]!, HOME_PROFILE)).toBe(false);
    expect(exerciseFitsProfile(EXERCISES[3]!, TRAVEL_PROFILE)).toBe(true);

    expect(routineFitsProfile(ROUTINES[0]!, TRAVEL_PROFILE)).toBe(true);
    expect(routineFitsProfile(ROUTINES[1]!, TRAVEL_PROFILE)).toBe(false);
    expect(routineFitsProfile(ROUTINES[1]!, HOME_PROFILE)).toBe(true);
    expect(routineFitsProfile(ROUTINES[2]!, HOME_PROFILE)).toBe(false);
  });
});

describe("EquipmentProfilesSheet", () => {
  it("creates a profile using a preset, toggles equipment, and sets default", async () => {
    const onSaved = vi.fn();
    const onSelect = vi.fn();
    let capturedBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (input instanceof Request) {
        capturedBody = (await input.json()) as Record<string, unknown>;
      }
      return jsonResponse(
        {
          id: 9,
          name: "Park",
          equipment: ["bench", "floor", "low_bar", "parallel_bars", "pullup_bar", "rings"],
          is_default: true,
          created_at: "2026-01-01T00:00:00Z",
        },
        201,
      );
    });

    render(
      <EquipmentProfilesSheet
        open
        profiles={[TRAVEL_PROFILE]}
        activeProfileId={null}
        onClose={vi.fn()}
        onSelectProfile={onSelect}
        onProfileSaved={onSaved}
        onProfileDeleted={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Equipment Profiles" });
    fireEvent.click(within(dialog).getByRole("button", { name: "New Profile" }));

    const createDialog = screen.getByRole("dialog", { name: "New Equipment Profile" });
    fireEvent.click(within(createDialog).getByRole("button", { name: "Park" }));
    fireEvent.click(within(createDialog).getByRole("button", { name: "Rings" }));
    fireEvent.click(within(createDialog).getByRole("button", { name: /Default profile/ }));
    fireEvent.click(within(createDialog).getByRole("button", { name: "Create Profile" }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(onSelect).toHaveBeenCalledWith(9);
    expect(capturedBody!["name"]).toBe("Park");
    expect(capturedBody!["is_default"]).toBe(true);
    expect(capturedBody!["equipment"]).toContain("rings");
  });

  it("edits and deletes an existing profile with confirmation", async () => {
    const onSaved = vi.fn();
    const onDeleted = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const method = input instanceof Request ? input.method : "GET";
      if (method === "PATCH") {
        return jsonResponse({ ...TRAVEL_PROFILE, name: "Road Trip" });
      }
      if (method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return jsonResponse({});
    });

    render(
      <EquipmentProfilesSheet
        open
        profiles={[TRAVEL_PROFILE, HOME_PROFILE]}
        activeProfileId={TRAVEL_PROFILE.id}
        onClose={vi.fn()}
        onSelectProfile={vi.fn()}
        onProfileSaved={onSaved}
        onProfileDeleted={onDeleted}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Equipment Profiles" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Edit Travel" }));

    const editDialog = screen.getByRole("dialog", { name: "Edit Equipment Profile" });
    fireEvent.change(within(editDialog).getByLabelText("Profile Name"), {
      target: { value: "Road Trip" },
    });
    fireEvent.click(within(editDialog).getByRole("button", { name: "Save Changes" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    const listDialog = screen.getByRole("dialog", { name: "Equipment Profiles" });
    fireEvent.click(within(listDialog).getByRole("button", { name: "Delete Travel" }));
    fireEvent.click(within(listDialog).getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(TRAVEL_PROFILE.id));
  });
});

describe("Equipment profile filtering in views", () => {
  it("filters ExerciseLibraryView by active profile and resets on Clear filters", () => {
    const onSelectProfile = vi.fn();
    const { rerender } = render(
      <ExerciseLibraryView
        exercises={EXERCISES}
        loading={false}
        error={null}
        equipmentProfiles={[HOME_PROFILE, TRAVEL_PROFILE]}
        activeProfileId={TRAVEL_PROFILE.id}
        onSelectProfile={onSelectProfile}
        onManageProfiles={vi.fn()}
        onRetry={vi.fn()}
        onSelectExercise={vi.fn()}
        onExerciseCreated={vi.fn()}
      />,
    );

    expect(screen.getByText("Pushup")).toBeInTheDocument();
    expect(screen.getByText("Shadow Boxing")).toBeInTheDocument();
    expect(screen.queryByText("Parallettes L-sit")).not.toBeInTheDocument();
    expect(screen.queryByText("Decline Pushup")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Home/ }));
    expect(onSelectProfile).toHaveBeenCalledWith(HOME_PROFILE.id);

    rerender(
      <ExerciseLibraryView
        exercises={EXERCISES}
        loading={false}
        error={null}
        equipmentProfiles={[HOME_PROFILE, TRAVEL_PROFILE]}
        activeProfileId={HOME_PROFILE.id}
        onSelectProfile={onSelectProfile}
        onManageProfiles={vi.fn()}
        onRetry={vi.fn()}
        onSelectExercise={vi.fn()}
        onExerciseCreated={vi.fn()}
      />,
    );

    expect(screen.getByText("Pushup")).toBeInTheDocument();
    expect(screen.getByText("Parallettes L-sit")).toBeInTheDocument();
    expect(screen.queryByText("Decline Pushup")).not.toBeInTheDocument();
  });

  it("filters RoutinesListView by active profile and handles empty match state", () => {
    const onSelectProfile = vi.fn();
    render(
      <RoutinesListView
        routines={ROUTINES}
        includeArchived={false}
        loading={false}
        error={null}
        startingRoutineId={null}
        equipmentProfiles={[HOME_PROFILE, TRAVEL_PROFILE]}
        activeProfileId={TRAVEL_PROFILE.id}
        onSelectProfile={onSelectProfile}
        onManageProfiles={vi.fn()}
        onToggleIncludeArchived={vi.fn()}
        onRetry={vi.fn()}
        onCreateNew={vi.fn()}
        onOpenRoutine={vi.fn()}
        onStartRoutine={vi.fn()}
        onDuplicateRoutine={vi.fn().mockResolvedValue(undefined)}
        onToggleArchiveRoutine={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByText("Hotel Floor")).toBeInTheDocument();
    expect(screen.queryByText("Home Upper")).not.toBeInTheDocument();
    expect(screen.queryByText("Rings Strength")).not.toBeInTheDocument();

    // Selecting Tue leaves 0 routines matching Travel
    fireEvent.click(screen.getByRole("button", { name: "Tue" }));
    expect(screen.getByText("No routines match Travel")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all equipment" }));
    expect(onSelectProfile).toHaveBeenCalledWith(null);
  });
});
