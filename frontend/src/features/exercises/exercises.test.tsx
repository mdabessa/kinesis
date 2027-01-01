import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExerciseRead, ExerciseSummary } from "../../api/client";
import { ExerciseDetailView } from "./ExerciseDetailView";
import { ExerciseLibraryView } from "./ExerciseLibraryView";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_EXERCISES: ExerciseSummary[] = [
  {
    id: 1,
    slug: "incline-pushup",
    name: "Flexão inclinada",
    aliases: ["Incline Pushup", "Hands-elevated pushup"],
    movement_family: "push",
    measurement_type: "reps",
    default_equipment: ["bench", "floor"],
    difficulty: 2,
    origin: "system",
    owner_user_id: null,
  },
  {
    id: 2,
    slug: "parallettes-l-sit",
    name: "Parallettes L-sit",
    aliases: ["L-sit hold"],
    movement_family: "core",
    measurement_type: "hold_seconds",
    default_equipment: ["parallettes"],
    difficulty: 5,
    origin: "system",
    owner_user_id: null,
  },
  {
    id: 3,
    slug: "barra-fixa-placeholder",
    name: "Barra fixa supinada",
    aliases: [],
    movement_family: "pull",
    measurement_type: "reps",
    default_equipment: ["pullup_bar"],
    difficulty: 4,
    origin: "imported_placeholder",
    owner_user_id: 1,
  },
];

const DETAIL_EXERCISE: ExerciseRead = {
  ...SAMPLE_EXERCISES[2]!,
  description: "Placeholder imported from Calistree export.",
  form_cues: ["Start from a dead hang", "Pull chin above the bar"],
  primary_muscles: ["lats", "biceps"],
  secondary_muscles: ["forearms"],
  joints: ["shoulder", "elbow"],
  mastery_criteria: null,
  media: [
    {
      id: 90,
      media_type: "youtube_ref",
      url_or_path: "https://youtube.com/watch?v=abc123",
      license: "personal_reference",
      attribution: "Setup demo",
      publishable: false,
      sort_order: 0,
    },
  ],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ExerciseLibraryView", () => {
  it("filters by UTF-8 name/alias (diacritic-insensitive), family, equipment, and placeholder origin", () => {
    const onSelect = vi.fn();
    render(
      <ExerciseLibraryView
        exercises={SAMPLE_EXERCISES}
        loading={false}
        error={null}
        onRetry={vi.fn()}
        onSelectExercise={onSelect}
        onExerciseCreated={vi.fn()}
      />,
    );

    expect(screen.getByText("Flexão inclinada")).toBeInTheDocument();
    expect(screen.getByText("Parallettes L-sit")).toBeInTheDocument();
    expect(screen.getByText("Barra fixa supinada")).toBeInTheDocument();
    expect(screen.getByText("imported_placeholder")).toBeInTheDocument();

    const searchInput = screen.getByRole("searchbox", { name: "Search exercises" });
    fireEvent.change(searchInput, { target: { value: "flexao" } });
    expect(screen.getByText("Flexão inclinada")).toBeInTheDocument();
    expect(screen.queryByText("Parallettes L-sit")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    fireEvent.click(screen.getByRole("button", { name: "Parallettes" }));
    expect(screen.getByText("Parallettes L-sit")).toBeInTheDocument();
    expect(screen.queryByText("Flexão inclinada")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Parallettes" }));
    fireEvent.click(screen.getByRole("button", { name: "Placeholders" }));
    expect(screen.getByText("Barra fixa supinada")).toBeInTheDocument();
    expect(screen.queryByText("Parallettes L-sit")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Barra fixa supinada"));
    expect(onSelect).toHaveBeenCalledWith(3);

    fireEvent.click(screen.getByRole("button", { name: "Push" }));
    expect(screen.getByText("No matching exercises")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Parallettes L-sit")).toBeInTheDocument();
  });

  it("creates a custom exercise with non-publishable personal reference link", async () => {
    const onCreated = vi.fn();
    let capturedBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (input instanceof Request) {
        capturedBody = (await input.json()) as Record<string, unknown>;
      } else if (typeof init?.body === "string") {
        capturedBody = JSON.parse(init.body) as Record<string, unknown>;
      }
      return jsonResponse(
        {
          id: 50,
          slug: "dip-com-pausa",
          name: "Dip com pausa",
          aliases: ["Paused dip"],
          movement_family: "push",
          measurement_type: "reps",
          default_equipment: ["parallel_bars"],
          difficulty: 4,
          origin: "user_custom",
          owner_user_id: 1,
          description: "",
          form_cues: ["Pause 2s at bottom"],
          primary_muscles: [],
          secondary_muscles: [],
          joints: [],
          mastery_criteria: null,
          media: [
            {
              id: 99,
              media_type: "youtube_ref",
              url_or_path: "https://youtube.com/watch?v=dip",
              license: "personal_reference",
              attribution: "",
              publishable: false,
              sort_order: 0,
            },
          ],
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
        201,
      );
    });

    render(
      <ExerciseLibraryView
        exercises={SAMPLE_EXERCISES}
        loading={false}
        error={null}
        onRetry={vi.fn()}
        onSelectExercise={vi.fn()}
        onExerciseCreated={onCreated}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "New Custom" }));
    const dialog = screen.getByRole("dialog", { name: "New Custom Exercise" });
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Dip com pausa" } });
    fireEvent.change(within(dialog).getByLabelText("Aliases (comma-separated)"), {
      target: { value: "Paused dip" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Increase difficulty" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Parallel Bars" }));
    fireEvent.change(within(dialog).getByLabelText("Form Cues (one per line)"), {
      target: { value: "Pause 2s at bottom" },
    });
    fireEvent.change(within(dialog).getByLabelText("Personal Reference Link (YouTube / URL)"), {
      target: { value: "https://youtube.com/watch?v=dip" },
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Create Exercise" }));

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledTimes(1);
    });

    expect(capturedBody).not.toBeNull();
    expect(capturedBody!["name"]).toBe("Dip com pausa");
    expect(capturedBody!["difficulty"]).toBe(4);
    expect(capturedBody!["default_equipment"]).toEqual(["parallel_bars"]);
    expect(capturedBody!["media"]).toEqual([
      expect.objectContaining({
        media_type: "youtube_ref",
        url_or_path: "https://youtube.com/watch?v=dip",
        publishable: false,
      }),
    ]);
  });
});

describe("ExerciseDetailView", () => {
  it("renders cues, placeholder badge, relations, history bests, and supports media add/remove", async () => {
    const onSelectExercise = vi.fn();
    const onUpdated = vi.fn();
    let mediaPostPayload: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : "GET";

      if (url.includes("/relations")) {
        return jsonResponse({
          exercise_id: 3,
          regressions: [
            { id: 11, relation_type: "regression", exercise: SAMPLE_EXERCISES[0] },
          ],
          progressions: [
            { id: 12, relation_type: "progression", exercise: SAMPLE_EXERCISES[1] },
          ],
          variations: [],
          prerequisites: [],
        });
      }
      if (url.includes("/history")) {
        return jsonResponse({
          exercise_id: 3,
          exercise: SAMPLE_EXERCISES[2],
          entries: [],
          total: 4,
          best_reps: 12,
          best_duration_seconds: null,
          best_weight_kg: 6,
        });
      }
      if (url.includes("/mastery")) {
        return jsonResponse({ detail: "Not found" }, 404);
      }
      if (url.includes("/media") && method === "POST" && input instanceof Request) {
        mediaPostPayload = (await input.json()) as Record<string, unknown>;
        return jsonResponse(
          {
            id: 91,
            media_type: "youtube_ref",
            url_or_path: "https://example.com/form",
            license: "personal_reference",
            attribution: "Form check",
            publishable: false,
            sort_order: 1,
          },
          201,
        );
      }
      if (url.includes("/media/90") && method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return jsonResponse(DETAIL_EXERCISE);
    });

    render(
      <ExerciseDetailView
        exerciseId={3}
        onBack={vi.fn()}
        onSelectExercise={onSelectExercise}
        onOpenHistory={vi.fn()}
        onExerciseUpdated={onUpdated}
        onExerciseDeleted={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Barra fixa supinada" })).toBeInTheDocument();
    });

    expect(screen.getByText("imported_placeholder")).toBeInTheDocument();
    expect(screen.getByText("Start from a dead hang")).toBeInTheDocument();
    expect(screen.getByText("Personal ref · Not publishable")).toBeInTheDocument();
    expect(screen.getByLabelText("Exercise personal bests")).toHaveTextContent("12");
    expect(screen.getByLabelText("Exercise personal bests")).toHaveTextContent("+6 kg");

    // Clicking progression link navigates to target ID
    const strip = screen.getByLabelText("Progression chain");
    expect(strip).toHaveTextContent("Parallettes L-sit");
    fireEvent.click(screen.getAllByRole("button", { name: "Parallettes L-sit" })[0]!);
    expect(onSelectExercise).toHaveBeenCalledWith(2);

    // Reject unsafe non-http(s) URL
    fireEvent.click(screen.getByRole("button", { name: "Add link" }));
    fireEvent.change(screen.getByLabelText("Reference URL"), {
      target: { value: "javascript:alert(1)" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Reference" }));
    expect(screen.getByRole("alert")).toHaveTextContent("http:// or https://");

    // Add valid personal reference link
    fireEvent.change(screen.getByLabelText("Reference URL"), {
      target: { value: "https://example.com/form" },
    });
    fireEvent.change(screen.getByLabelText("Label / Note (optional)"), {
      target: { value: "Form check" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Reference" }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Form check" })).toHaveAttribute(
        "href",
        "https://example.com/form",
      );
    });
    expect(mediaPostPayload!["publishable"]).toBe(false);

    // Delete original reference link
    const removeButtons = screen.getAllByRole("button", { name: "Remove reference link" });
    fireEvent.click(removeButtons[0]!);
    await waitFor(() => {
      expect(screen.queryByRole("link", { name: "Setup demo" })).not.toBeInTheDocument();
    });
  });

  it("edits and deletes an owned custom exercise", async () => {
    const onUpdated = vi.fn();
    const onDeleted = vi.fn();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : "GET";

      if (url.includes("/relations")) {
        return jsonResponse({
          exercise_id: 3,
          regressions: [],
          progressions: [],
          variations: [],
          prerequisites: [],
        });
      }
      if (url.includes("/history")) {
        return jsonResponse({
          exercise_id: 3,
          exercise: SAMPLE_EXERCISES[2],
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
      if (method === "PATCH") {
        return jsonResponse({ ...DETAIL_EXERCISE, name: "Chin-up (edited)" });
      }
      if (method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return jsonResponse(DETAIL_EXERCISE);
    });

    render(
      <ExerciseDetailView
        exerciseId={3}
        onBack={vi.fn()}
        onSelectExercise={vi.fn()}
        onOpenHistory={vi.fn()}
        onExerciseUpdated={onUpdated}
        onExerciseDeleted={onDeleted}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Edit exercise" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Edit exercise" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Chin-up (edited)" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Chin-up (edited)" })).toBeInTheDocument();
    });
    expect(onUpdated).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Delete exercise" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledWith(3);
    });
  });

  it("hides personal reference links and Add link button in public mode", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/relations")) {
        return jsonResponse({
          exercise_id: 3,
          regressions: [],
          progressions: [],
          variations: [],
          prerequisites: [],
        });
      }
      if (url.includes("/history")) {
        return jsonResponse({
          exercise_id: 3,
          exercise: SAMPLE_EXERCISES[2],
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
      return jsonResponse(DETAIL_EXERCISE);
    });

    render(
      <ExerciseDetailView
        exerciseId={3}
        publicMode
        onBack={vi.fn()}
        onSelectExercise={vi.fn()}
        onOpenHistory={vi.fn()}
        onExerciseUpdated={vi.fn()}
        onExerciseDeleted={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Barra fixa supinada" })).toBeInTheDocument();
    });

    expect(screen.getByRole("heading", { name: "Media & Attribution" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add link" })).not.toBeInTheDocument();
    expect(screen.queryByText("Personal ref · Not publishable")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Setup demo" })).not.toBeInTheDocument();
  });

  it("hides personal reference input in CustomExerciseSheet when publicMode is enabled", () => {
    render(
      <ExerciseLibraryView
        exercises={SAMPLE_EXERCISES}
        loading={false}
        error={null}
        publicMode
        onRetry={vi.fn()}
        onSelectExercise={vi.fn()}
        onExerciseCreated={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "New Custom" }));
    const dialog = screen.getByRole("dialog", { name: "New Custom Exercise" });
    expect(
      within(dialog).queryByLabelText("Personal Reference Link (YouTube / URL)"),
    ).not.toBeInTheDocument();
  });
});
