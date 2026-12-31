import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  ExerciseMasteryItem,
  ExerciseSummary,
  ProgressionSuggestion,
} from "../../api/client";
import {
  formatMasteryStatus,
  formatMasteryTarget,
  masteryChipVariant,
} from "../../utils/masteryFormat";
import { ExerciseLibraryView } from "../exercises/ExerciseLibraryView";
import { MasteryCard } from "./MasteryCard";
import { ProgressionSuggestionsSection } from "./ProgressionSuggestionsSection";

const PUSHUP: ExerciseSummary = {
  id: 1,
  slug: "pushup",
  name: "Pushup",
  aliases: [],
  movement_family: "push",
  measurement_type: "reps",
  default_equipment: ["floor"],
  difficulty: 3,
  origin: "system",
  owner_user_id: null,
};

const DIAMOND_PUSHUP: ExerciseSummary = {
  id: 2,
  slug: "diamond-pushup",
  name: "Diamond Pushup",
  aliases: [],
  movement_family: "push",
  measurement_type: "reps",
  default_equipment: ["floor"],
  difficulty: 4,
  origin: "system",
  owner_user_id: null,
};

const SUGGESTION: ProgressionSuggestion = {
  from_exercise: PUSHUP,
  to_exercise: DIAMOND_PUSHUP,
  qualifying_sessions: 3,
  required_sessions: 3,
  max_rpe: 8.5,
  tendon_protective: false,
  reason: "Mastered 3/3 clean sessions (3×12 reps, RPE <= 8.5). Ready to progress to Diamond Pushup.",
  safety_note: "Ease in with 2-3 controlled sets and keep RPE <= 8 while your elbows and wrists adapt.",
};

const WORKING_ITEM: ExerciseMasteryItem = {
  exercise_id: 2,
  exercise: DIAMOND_PUSHUP,
  status: "working_on",
  criteria: {
    target_sets: 3,
    target_reps: 8,
    target_duration_seconds: null,
    required_sessions: 4,
    max_rpe: 8,
    tendon_protective: true,
    is_unilateral: true,
  },
  qualifying_sessions: 1,
  total_sessions: 3,
  progress_percent: 25,
  high_rpe_blocked_sessions: 2,
  assisted_blocked_sessions: 0,
  last_qualifying_at: "2026-12-20T10:00:00Z",
  guidance: "Hit target volume in 2 session(s) above RPE 8 — repeat with cleaner form (RPE <= 8) before advancing.",
  suggestion: null,
};

const MASTERED_ITEM: ExerciseMasteryItem = {
  exercise_id: 1,
  exercise: PUSHUP,
  status: "mastered",
  criteria: {
    target_sets: 3,
    target_reps: 12,
    target_duration_seconds: null,
    required_sessions: 3,
    max_rpe: 8.5,
    tendon_protective: false,
    is_unilateral: false,
  },
  qualifying_sessions: 3,
  total_sessions: 4,
  progress_percent: 100,
  high_rpe_blocked_sessions: 0,
  assisted_blocked_sessions: 0,
  last_qualifying_at: "2026-12-28T10:00:00Z",
  guidance: SUGGESTION.reason,
  suggestion: SUGGESTION,
};

describe("masteryFormat utilities", () => {
  it("formats status labels, chip variants, and criteria targets", () => {
    expect(formatMasteryStatus("mastered")).toBe("Mastered");
    expect(formatMasteryStatus("working_on")).toBe("Working On");
    expect(formatMasteryStatus("available")).toBe("Available");
    expect(formatMasteryStatus("locked")).toBe("Locked");

    expect(masteryChipVariant("mastered")).toBe("pr");
    expect(masteryChipVariant("working_on")).toBe("primary");
    expect(masteryChipVariant("available")).toBe("secondary");
    expect(masteryChipVariant("locked")).toBe("default");

    expect(formatMasteryTarget(MASTERED_ITEM.criteria)).toBe("3×12 reps");
    expect(formatMasteryTarget(WORKING_ITEM.criteria)).toBe("3×8/side reps");
    expect(
      formatMasteryTarget({
        target_sets: 3,
        target_reps: null,
        target_duration_seconds: 20,
        required_sessions: 4,
        max_rpe: 8,
        tendon_protective: true,
        is_unilateral: false,
      }),
    ).toBe("3×20s hold");
    expect(
      formatMasteryTarget({
        target_sets: 1,
        target_reps: null,
        target_duration_seconds: 600,
        required_sessions: 3,
        max_rpe: 8.5,
        tendon_protective: false,
        is_unilateral: false,
      }),
    ).toBe("1×10m");
  });
});

describe("MasteryCard", () => {
  it("shows RPE blocker guidance and tendon-safe guard for working-on exercises", () => {
    render(<MasteryCard mastery={WORKING_ITEM} onSelectExercise={vi.fn()} />);

    expect(screen.getByText("Working On")).toBeInTheDocument();
    expect(screen.getByText("Tendon-safe")).toBeInTheDocument();
    expect(screen.getByText("1/4 clean")).toBeInTheDocument();
    expect(screen.getByText("Target: 3×8/side reps")).toBeInTheDocument();
    expect(screen.getByText("RPE ≤ 8")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Mastery progress" })).toHaveAttribute(
      "aria-valuenow",
      "25",
    );
    expect(screen.getByText(/above RPE 8/)).toBeInTheDocument();
    expect(screen.queryByText("Auto-Progression Ready")).not.toBeInTheDocument();
  });

  it("renders mastered state and navigates to the suggested progression", () => {
    const onSelect = vi.fn();
    render(<MasteryCard mastery={MASTERED_ITEM} onSelectExercise={onSelect} />);

    expect(screen.getByText("Mastered")).toBeInTheDocument();
    expect(screen.getByText("3/3 clean")).toBeInTheDocument();
    expect(screen.getByText("Auto-Progression Ready")).toBeInTheDocument();
    expect(screen.getByText(/elbows and wrists adapt/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Review Diamond Pushup" }));
    expect(onSelect).toHaveBeenCalledWith(2);
  });
});

describe("ProgressionSuggestionsSection", () => {
  it("renders nothing when empty and navigates when a suggestion is clicked", () => {
    const { container, rerender } = render(
      <ProgressionSuggestionsSection suggestions={[]} onOpenExercise={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();

    const onOpen = vi.fn();
    rerender(
      <ProgressionSuggestionsSection suggestions={[SUGGESTION]} onOpenExercise={onOpen} />,
    );
    expect(screen.getByText("Ready to Progress")).toBeInTheDocument();
    expect(screen.getByText("Pushup → Diamond Pushup")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Review Diamond Pushup" }));
    expect(onOpen).toHaveBeenCalledWith(2);
  });
});

describe("ExerciseLibraryView mastery integration", () => {
  it("displays mastered badge and filters by Mastered chip", () => {
    const masteryMap = new Map<number, ExerciseMasteryItem>([
      [1, MASTERED_ITEM],
      [2, WORKING_ITEM],
    ]);

    render(
      <ExerciseLibraryView
        exercises={[PUSHUP, DIAMOND_PUSHUP]}
        loading={false}
        error={null}
        masteryByExerciseId={masteryMap}
        onRetry={vi.fn()}
        onSelectExercise={vi.fn()}
        onExerciseCreated={vi.fn()}
      />,
    );

    expect(screen.getByText("Pushup")).toBeInTheDocument();
    expect(screen.getByText("Diamond Pushup")).toBeInTheDocument();
    expect(screen.getByText("Working On")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mastered" }));
    expect(screen.getByText("Pushup")).toBeInTheDocument();
    expect(screen.queryByText("Diamond Pushup")).not.toBeInTheDocument();
  });
});
