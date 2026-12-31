import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExerciseRead, ExerciseSummary } from "../../api/client";
import { DataManagementView } from "../data/DataManagementView";
import { ExerciseDetailView } from "./ExerciseDetailView";
import { PlaceholderMergeSheet } from "./PlaceholderMergeSheet";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const PLACEHOLDER: ExerciseSummary = {
  id: 30,
  slug: "barra-fixa-supinada",
  name: "Barra fixa supinada",
  aliases: [],
  movement_family: "pull",
  measurement_type: "reps",
  default_equipment: ["pullup_bar"],
  difficulty: 4,
  origin: "imported_placeholder",
  owner_user_id: 1,
};

const OTHER_PLACEHOLDER: ExerciseSummary = {
  id: 31,
  slug: "other-temp",
  name: "Other Temp Placeholder",
  aliases: [],
  movement_family: "pull",
  measurement_type: "reps",
  default_equipment: ["pullup_bar"],
  difficulty: 4,
  origin: "imported_placeholder",
  owner_user_id: 1,
};

const CHINUP: ExerciseSummary = {
  id: 5,
  slug: "chinup",
  name: "Chinup",
  aliases: ["Underhand pullup"],
  movement_family: "pull",
  measurement_type: "reps",
  default_equipment: ["pullup_bar"],
  difficulty: 4,
  origin: "system",
  owner_user_id: null,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PlaceholderMergeSheet", () => {
  it("excludes other placeholders, runs dry-run preview, toggles alias, and commits merge", async () => {
    const onMerged = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    const sentBodies: Record<string, unknown>[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (input instanceof Request) {
        const body = (await input.json()) as Record<string, unknown>;
        sentBodies.push(body);
        const dryRun = Boolean(body["dry_run"]);
        return jsonResponse({
          dry_run: dryRun,
          source_exercise: PLACEHOLDER,
          target_exercise: CHINUP,
          relinked_session_exercises: 3,
          relinked_routine_exercises: 1,
          moved_media: 1,
          relinked_relations: 2,
          dropped_duplicate_relations: 1,
          aliases_added: body["add_alias"] ? ["Barra fixa supinada"] : [],
          deleted_source: !dryRun,
        });
      }
      return jsonResponse({});
    });

    render(
      <PlaceholderMergeSheet
        open
        source={PLACEHOLDER}
        exercises={[PLACEHOLDER, OTHER_PLACEHOLDER, CHINUP]}
        onClose={onClose}
        onMerged={onMerged}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Merge Placeholder" });
    expect(within(dialog).getByText("Chinup")).toBeInTheDocument();
    expect(within(dialog).queryByText("Other Temp Placeholder")).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /Chinup/ }));

    await waitFor(() => {
      expect(within(dialog).getByText("Dry-Run Preview")).toBeInTheDocument();
    });
    expect(within(dialog).getAllByText("Barra fixa supinada")).toHaveLength(2);
    expect(sentBodies[0]).toEqual({
      target_exercise_id: 5,
      add_alias: true,
      dry_run: true,
    });

    // Toggle alias off -> re-runs dry run with add_alias: false
    fireEvent.click(within(dialog).getByRole("button", { name: /Keep placeholder name as alias/ }));
    await waitFor(() => {
      expect(sentBodies.length).toBeGreaterThanOrEqual(2);
    });
    expect(sentBodies[1]).toEqual({
      target_exercise_id: 5,
      add_alias: false,
      dry_run: true,
    });

    // Commit merge
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm Merge" }));
    await waitFor(() => {
      expect(onMerged).toHaveBeenCalledTimes(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(sentBodies[2]).toEqual({
      target_exercise_id: 5,
      add_alias: false,
      dry_run: false,
    });
  });
});

describe("DataManagementView placeholder cleanup", () => {
  it("lists placeholders and completes merge workflow", async () => {
    const onDataMutated = vi.fn().mockResolvedValue(undefined);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (input instanceof Request) {
        const body = (await input.json()) as Record<string, unknown>;
        return jsonResponse({
          dry_run: Boolean(body["dry_run"]),
          source_exercise: PLACEHOLDER,
          target_exercise: CHINUP,
          relinked_session_exercises: 2,
          relinked_routine_exercises: 0,
          moved_media: 0,
          relinked_relations: 0,
          dropped_duplicate_relations: 0,
          aliases_added: ["Barra fixa supinada"],
          deleted_source: !body["dry_run"],
        });
      }
      return jsonResponse({});
    });

    render(
      <DataManagementView
        exercises={[PLACEHOLDER, CHINUP]}
        onBack={vi.fn()}
        onDataMutated={onDataMutated}
      />,
    );

    expect(screen.getByText("Placeholder Cleanup")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Merge Barra fixa supinada" }));

    const dialog = screen.getByRole("dialog", { name: "Merge Placeholder" });
    fireEvent.click(within(dialog).getByRole("button", { name: /Chinup/ }));
    await waitFor(() => {
      expect(within(dialog).getByText("Dry-Run Preview")).toBeInTheDocument();
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm Merge" }));

    await waitFor(() => {
      expect(onDataMutated).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole("status")).toHaveTextContent(/Merged "Barra fixa supinada" into "Chinup"/);
  });
});

describe("ExerciseDetailView placeholder merge banner", () => {
  it("shows merge banner only on imported_placeholder exercises", async () => {
    const placeholderDetail: ExerciseRead = {
      ...PLACEHOLDER,
      description: "",
      form_cues: [],
      primary_muscles: [],
      secondary_muscles: [],
      joints: [],
      mastery_criteria: null,
      media: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/relations")) {
        return jsonResponse({
          exercise_id: 30,
          regressions: [],
          progressions: [],
          variations: [],
          prerequisites: [],
        });
      }
      if (url.includes("/history")) {
        return jsonResponse({
          exercise_id: 30,
          exercise: PLACEHOLDER,
          entries: [],
          total: 0,
          best_reps: null,
          best_duration_seconds: null,
          best_weight_kg: null,
        });
      }
      if (url.includes("/mastery")) {
        return jsonResponse({ detail: "Not found" }, 404);
      }
      return jsonResponse(placeholderDetail);
    });

    const { rerender } = render(
      <ExerciseDetailView
        exerciseId={30}
        allExercises={[PLACEHOLDER, CHINUP]}
        onBack={vi.fn()}
        onSelectExercise={vi.fn()}
        onOpenHistory={vi.fn()}
        onExerciseUpdated={vi.fn()}
        onExerciseDeleted={vi.fn()}
        onExerciseMerged={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Merge into Canonical" })).toBeInTheDocument();
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/relations")) {
        return jsonResponse({
          exercise_id: 5,
          regressions: [],
          progressions: [],
          variations: [],
          prerequisites: [],
        });
      }
      if (url.includes("/history")) {
        return jsonResponse({
          exercise_id: 5,
          exercise: CHINUP,
          entries: [],
          total: 0,
          best_reps: null,
          best_duration_seconds: null,
          best_weight_kg: null,
        });
      }
      if (url.includes("/mastery")) {
        return jsonResponse({ detail: "Not found" }, 404);
      }
      return jsonResponse({ ...placeholderDetail, ...CHINUP });
    });

    rerender(
      <ExerciseDetailView
        exerciseId={5}
        allExercises={[PLACEHOLDER, CHINUP]}
        onBack={vi.fn()}
        onSelectExercise={vi.fn()}
        onOpenHistory={vi.fn()}
        onExerciseUpdated={vi.fn()}
        onExerciseDeleted={vi.fn()}
        onExerciseMerged={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Chinup" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Merge into Canonical" })).not.toBeInTheDocument();
  });
});
