import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ExerciseMasteryItem,
  MasteryStatus,
  SkillTreeEdge,
  SkillTreeResponse,
} from "../../api/client";
import { computeSkillTreeLayout } from "../../utils/skillTreeLayout";
import { SkillTreeView } from "./SkillTreeView";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeNode(
  id: number,
  name: string,
  difficulty: number,
  status: MasteryStatus,
  qualifying = 0,
  required = 3,
): ExerciseMasteryItem {
  return {
    exercise_id: id,
    exercise: {
      id,
      slug: name.toLowerCase().replace(/\s+/g, "-"),
      name,
      aliases: [],
      movement_family: "push",
      measurement_type: "reps",
      default_equipment: ["floor"],
      difficulty,
      origin: "system",
      owner_user_id: null,
    },
    status,
    criteria: {
      target_sets: 3,
      target_reps: 10,
      target_duration_seconds: null,
      required_sessions: required,
      max_rpe: 8.5,
      tendon_protective: false,
      is_unilateral: false,
    },
    qualifying_sessions: qualifying,
    total_sessions: qualifying,
    progress_percent: status === "mastered" ? 100 : Math.round((qualifying / required) * 100),
    high_rpe_blocked_sessions: 0,
    assisted_blocked_sessions: 0,
    last_qualifying_at: null,
    guidance: `Guidance for ${name}`,
    suggestion: null,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("computeSkillTreeLayout", () => {
  it("lays out diamond DAGs across topological layers with valid cubic bezier paths", () => {
    const a = makeNode(1, "Wall Pushup", 1, "mastered", 3);
    const b = makeNode(2, "Wide Pushup", 3, "working_on", 1);
    const c = makeNode(3, "Diamond Pushup", 4, "available", 0);
    const d = makeNode(4, "Archer Pushup", 6, "locked", 0);
    const edges: SkillTreeEdge[] = [
      { id: 10, from_exercise_id: 1, to_exercise_id: 2, relation_type: "progression" },
      { id: 11, from_exercise_id: 1, to_exercise_id: 3, relation_type: "progression" },
      { id: 12, from_exercise_id: 2, to_exercise_id: 4, relation_type: "progression" },
      { id: 13, from_exercise_id: 3, to_exercise_id: 4, relation_type: "progression" },
    ];

    const layout = computeSkillTreeLayout([a, b, c, d], edges);
    expect(layout.standalone).toHaveLength(0);
    expect(layout.nodes).toHaveLength(4);
    expect(layout.edges).toHaveLength(4);

    const byId = new Map(layout.nodes.map((n) => [n.item.exercise_id, n]));
    expect(byId.get(1)!.layer).toBe(0);
    expect(byId.get(2)!.layer).toBe(1);
    expect(byId.get(3)!.layer).toBe(1);
    expect(byId.get(4)!.layer).toBe(2);
    expect(byId.get(1)!.y).toBeLessThan(byId.get(2)!.y);
    expect(byId.get(2)!.y).toBeLessThan(byId.get(4)!.y);

    for (const edge of layout.edges) {
      expect(edge.path).toMatch(/^M .+ C .+$/);
    }
    const edgeToWide = layout.edges.find((e) => e.edge.to_exercise_id === 2)!;
    expect(edgeToWide.tone).toBe("active");
  });

  it("separates disconnected components side-by-side and isolates standalone nodes", () => {
    const a = makeNode(1, "Pushup", 2, "mastered", 3);
    const b = makeNode(2, "Diamond Pushup", 4, "available", 0);
    const c = makeNode(3, "Dip", 5, "available", 0);
    const d = makeNode(4, "Ring Dip", 7, "locked", 0);
    const solo = makeNode(5, "Pike Hold", 3, "available", 0);
    const edges: SkillTreeEdge[] = [
      { id: 1, from_exercise_id: 1, to_exercise_id: 2, relation_type: "progression" },
      { id: 2, from_exercise_id: 3, to_exercise_id: 4, relation_type: "progression" },
    ];

    const layout = computeSkillTreeLayout([a, b, c, d, solo], edges);
    expect(layout.standalone.map((s) => s.exercise_id)).toEqual([5]);
    const comp0 = layout.nodes.filter((n) => n.componentIndex === 0);
    const comp1 = layout.nodes.filter((n) => n.componentIndex === 1);
    expect(Math.max(...comp0.map((n) => n.x))).toBeLessThan(
      Math.min(...comp1.map((n) => n.x)),
    );
  });

  it("terminates cleanly on cyclic graphs", () => {
    const x = makeNode(1, "Node X", 2, "working_on", 1);
    const y = makeNode(2, "Node Y", 3, "working_on", 1);
    const edges: SkillTreeEdge[] = [
      { id: 1, from_exercise_id: 1, to_exercise_id: 2, relation_type: "progression" },
      { id: 2, from_exercise_id: 2, to_exercise_id: 1, relation_type: "progression" },
    ];

    const layout = computeSkillTreeLayout([x, y], edges);
    expect(layout.nodes).toHaveLength(2);
    expect(layout.edges).toHaveLength(2);
  });
});

describe("SkillTreeView", () => {
  it("renders branch tree, zooms, opens node inspector, switches branches, and navigates to detail", async () => {
    const pushResponse: SkillTreeResponse = {
      movement_family: "push",
      available_families: ["push", "pull", "skills"],
      summary: {
        mastered_count: 1,
        working_on_count: 1,
        available_count: 1,
        locked_count: 0,
        total_exercises: 3,
      },
      nodes: [
        makeNode(1, "Wall Pushup", 1, "mastered", 3),
        makeNode(2, "Incline Pushup", 2, "working_on", 1),
        makeNode(3, "Isolated Push", 3, "available", 0),
      ],
      edges: [
        { id: 10, from_exercise_id: 1, to_exercise_id: 2, relation_type: "progression" },
      ],
    };

    const pullResponse: SkillTreeResponse = {
      movement_family: "pull",
      available_families: ["push", "pull", "skills"],
      summary: {
        mastered_count: 0,
        working_on_count: 0,
        available_count: 1,
        locked_count: 1,
        total_exercises: 2,
      },
      nodes: [
        makeNode(10, "Dead Hang", 1, "available", 0),
        makeNode(11, "Active Hang", 2, "locked", 0),
      ],
      edges: [
        { id: 20, from_exercise_id: 10, to_exercise_id: 11, relation_type: "progression" },
      ],
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("movement_family=pull")) {
        return jsonResponse(pullResponse);
      }
      return jsonResponse(pushResponse);
    });

    const onSelectExercise = vi.fn();
    render(
      <SkillTreeView
        initialFamily="push"
        onBack={vi.fn()}
        onSelectExercise={onSelectExercise}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Incline Pushup, Working On/ }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Standalone Movements")).toBeInTheDocument();
    expect(screen.getByText("Isolated Push")).toBeInTheDocument();

    // Zoom controls
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("100%");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("125%");
    fireEvent.click(screen.getByRole("button", { name: "Reset zoom" }));
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("100%");
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(screen.getByRole("button", { name: "Reset zoom" })).toHaveTextContent("75%");

    // Click node -> opens inspector sheet with MasteryCard & neighbors
    fireEvent.click(screen.getByRole("button", { name: /Incline Pushup, Working On/ }));
    const dialog = screen.getByRole("dialog", { name: "Incline Pushup" });
    expect(within(dialog).getByText("Guidance for Incline Pushup")).toBeInTheDocument();
    expect(within(dialog).getByText("Earlier Steps")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Open Exercise Details" }));
    expect(onSelectExercise).toHaveBeenCalledWith(2);

    // Switch branch tab -> refetches pull branch
    fireEvent.click(screen.getByRole("button", { name: "Pull" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Dead Hang, Available/ })).toBeInTheDocument();
    });
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input instanceof Request ? input.url : input).includes("movement_family=pull"),
      ),
    ).toBe(true);
  });
});
