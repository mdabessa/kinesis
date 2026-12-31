import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ActiveSessionMiniBar,
  AppShell,
  BottomNav,
  BottomSheet,
  Button,
  Chip,
  ExerciseRow,
  MetricStrip,
  ProgressChart,
  ProgressionStrip,
  SetRow,
  Stepper,
  TimerBar,
} from "./index";

describe("UI primitives", () => {
  it("renders Button variants with thumb-safe touch targets", () => {
    const onClick = vi.fn();
    render(
      <>
        <Button variant="primary" size="lg" onClick={onClick}>
          Start Session
        </Button>
        <Button variant="icon" size="md" aria-label="Close">
          ×
        </Button>
      </>,
    );

    const primary = screen.getByRole("button", { name: "Start Session" });
    expect(primary).toHaveClass("min-h-12", "bg-dark-primary", "text-dark-on-primary");
    fireEvent.click(primary);
    expect(onClick).toHaveBeenCalledTimes(1);

    const icon = screen.getByRole("button", { name: "Close" });
    expect(icon).toHaveClass("min-h-11", "min-w-11");
  });

  it("renders Chip semantic variants including PR gold and placeholder", () => {
    render(
      <>
        <Chip variant="pr" uppercase>
          PR
        </Chip>
        <Chip variant="placeholder">imported_placeholder</Chip>
      </>,
    );

    expect(screen.getByText("PR")).toHaveClass("bg-pr-gold", "text-on-pr-gold", "uppercase");
    expect(screen.getByText("imported_placeholder")).toHaveClass("bg-dark-tertiary-container");
  });

  it("renders MetricStrip with tabular-nums values", () => {
    render(
      <MetricStrip
        ariaLabel="Stats"
        items={[
          { label: "Sessions", value: 3, tone: "primary" },
          { label: "Sets", value: 48 },
          { label: "Time", value: "2h 15m", tone: "secondary" },
        ]}
      />,
    );

    expect(screen.getByLabelText("Stats")).toBeInTheDocument();
    expect(screen.getByText("48")).toHaveClass("font-mono", "tabular-nums");
    expect(screen.getByText("2h 15m")).toHaveClass("text-dark-secondary");
  });

  it("renders BottomNav with 4 tabs and active aria-current", () => {
    const onSelectTab = vi.fn();
    render(<BottomNav activeTab="routines" onSelectTab={onSelectTab} />);

    const routinesBtn = screen.getByRole("button", { name: "Routines" });
    const exercisesBtn = screen.getByRole("button", { name: "Exercises" });
    expect(routinesBtn).toHaveAttribute("aria-current", "page");
    expect(routinesBtn).toHaveClass("min-h-12");
    expect(exercisesBtn).not.toHaveAttribute("aria-current");

    fireEvent.click(exercisesBtn);
    expect(onSelectTab).toHaveBeenCalledWith("exercises");
  });

  it("renders ActiveSessionMiniBar with elapsed time, rest pill, and expand action", () => {
    const onExpand = vi.fn();
    render(
      <ActiveSessionMiniBar
        sessionTitle="Push & Skills"
        currentExercise="Archer Pushup"
        elapsedSeconds={2052}
        restRemainingSeconds={105}
        onExpand={onExpand}
      />,
    );

    const bar = screen.getByRole("button", { name: "Resume Push & Skills" });
    expect(bar).toHaveClass("min-h-12", "bg-dark-surface-container-high");
    expect(bar).toHaveTextContent("Push & Skills");
    expect(bar).toHaveTextContent("Archer Pushup");
    expect(bar).toHaveTextContent("34:12");
    expect(bar).toHaveTextContent("01:45");

    fireEvent.click(bar);
    expect(onExpand).toHaveBeenCalledTimes(1);
  });

  it("opens and closes BottomSheet via close button, backdrop, and Escape", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <BottomSheet open={false} onClose={onClose} title="Swap progression">
        <p>Sheet content</p>
      </BottomSheet>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(
      <BottomSheet open onClose={onClose} title="Swap progression">
        <p>Sheet content</p>
      </BottomSheet>,
    );

    const dialog = screen.getByRole("dialog", { name: "Swap progression" });
    expect(dialog).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Close Swap progression" }));
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("shows offline pill and adjusts bottom scroll clearance when mini-bar is mounted", () => {
    const { container, rerender } = render(
      <AppShell activeTab="home" onSelectTab={vi.fn()} isOnline={false}>
        <p>Content</p>
      </AppShell>,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Offline · Drafts safe");
    const wrapperWithoutMini = container.querySelector(".pb-20");
    expect(wrapperWithoutMini).toBeInTheDocument();

    rerender(
      <AppShell
        activeTab="home"
        onSelectTab={vi.fn()}
        isOnline
        activeSession={{
          sessionTitle: "Upper Pull",
          elapsedSeconds: 120,
          onExpand: vi.fn(),
        }}
      >
        <p>Content</p>
      </AppShell>,
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    const wrapperWithMini = container.querySelector(".pb-36");
    expect(wrapperWithMini).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resume Upper Pull" })).toBeInTheDocument();
  });

  it("shows pending sync queue pill when online and triggers onSyncNow", () => {
    const onSyncNow = vi.fn();
    render(
      <AppShell
        activeTab="home"
        onSelectTab={vi.fn()}
        isOnline
        pendingSyncCount={2}
        onSyncNow={onSyncNow}
      >
        <p>Content</p>
      </AppShell>,
    );

    const syncPill = screen.getByRole("status");
    expect(syncPill).toHaveTextContent("Queued: 2 · Sync now");
    fireEvent.click(syncPill);
    expect(onSyncNow).toHaveBeenCalledTimes(1);
  });

  it("renders ExerciseRow with UTF-8 alias subtitle and imported_placeholder badge", () => {
    const onClick = vi.fn();
    render(
      <ExerciseRow
        exercise={{
          id: 9,
          slug: "flexao-diamante",
          name: "Diamond Pushup",
          aliases: ["Flexão diamante"],
          movement_family: "push",
          measurement_type: "reps",
          default_equipment: ["floor"],
          difficulty: 4,
          origin: "imported_placeholder",
          owner_user_id: 1,
        }}
        onClick={onClick}
      />,
    );

    const row = screen.getByRole("button", { name: /Diamond Pushup/ });
    expect(row).toHaveTextContent("aka: Flexão diamante");
    expect(row).toHaveTextContent("imported_placeholder");
    expect(row).toHaveTextContent("Lv 4");
    fireEvent.click(row);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders ProgressionStrip with current step highlight and clickable neighbors", () => {
    const onSelect = vi.fn();
    const base = {
      aliases: [],
      movement_family: "push",
      measurement_type: "reps" as const,
      default_equipment: ["floor"],
      origin: "system" as const,
      owner_user_id: null,
    };
    render(
      <ProgressionStrip
        currentName="Diamond Pushup"
        regressions={[{ ...base, id: 1, slug: "pushup", name: "Pushup", difficulty: 2 }]}
        progressions={[{ ...base, id: 3, slug: "archer", name: "Archer Pushup", difficulty: 6 }]}
        onSelectExercise={onSelect}
      />,
    );

    const current = screen.getByText("Diamond Pushup");
    expect(current).toHaveAttribute("aria-current", "step");

    fireEvent.click(screen.getByRole("button", { name: "Pushup" }));
    expect(onSelect).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Archer Pushup" }));
    expect(onSelect).toHaveBeenCalledWith(3);
  });

  it("renders Stepper with thumb-safe buttons and preset pills", () => {
    const onDec = vi.fn();
    const onInc = vi.fn();
    const onPreset = vi.fn();
    render(
      <Stepper
        label="Added Weight"
        valueLabel="+6 kg"
        onDecrement={onDec}
        onIncrement={onInc}
        presets={[
          { label: "BW", active: false, onSelect: vi.fn() },
          { label: "+6 kg", active: true, onSelect: onPreset },
        ]}
      />,
    );

    const decBtn = screen.getByRole("button", { name: "Decrease Added Weight" });
    const incBtn = screen.getByRole("button", { name: "Increase Added Weight" });
    expect(decBtn).toHaveClass("min-h-11", "min-w-11");
    expect(incBtn).toHaveClass("min-h-11", "min-w-11");

    fireEvent.click(decBtn);
    fireEvent.click(incBtn);
    fireEvent.click(screen.getByRole("button", { name: "+6 kg" }));
    expect(onDec).toHaveBeenCalledTimes(1);
    expect(onInc).toHaveBeenCalledTimes(1);
    expect(onPreset).toHaveBeenCalledTimes(1);
  });

  it("renders SetRow with unilateral L/R pills, modifier chips, and 48px completion toggle", () => {
    const onToggle = vi.fn();
    const onEdit = vi.fn();
    render(
      <SetRow
        measurementType="reps_unilateral"
        set={{
          id: 1,
          set_order: 2,
          reps: 11,
          reps_other_side: 10,
          duration_seconds: null,
          duration_other_side: null,
          weight_kg: 6,
          weight_other_side: null,
          length_m: null,
          band_assistance: null,
          tempo: null,
          rpe: 8,
          is_eccentric: true,
          is_skipped: false,
          completed_at: null,
        }}
        onToggleComplete={onToggle}
        onEdit={onEdit}
      />,
    );

    const editBtn = screen.getByRole("button", { name: "Edit set 2" });
    expect(editBtn).toHaveTextContent("11 L");
    expect(editBtn).toHaveTextContent("10 R");
    expect(editBtn).toHaveTextContent("+6 kg");
    expect(editBtn).toHaveTextContent("Ecc");
    expect(editBtn).toHaveTextContent("RPE 8");

    const toggleBtn = screen.getByRole("button", { name: "Complete set 2" });
    expect(toggleBtn).toHaveClass("min-h-12", "min-w-12");
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(editBtn);
    fireEvent.click(toggleBtn);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("renders TimerBar with Rest/Hold modes, 48px controls, and Log hold action", () => {
    const restTimer = {
      status: "running" as const,
      remainingMs: 75_000,
      remainingSeconds: 75,
      totalDurationSeconds: 90,
      start: vi.fn(),
      addSeconds: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      skip: vi.fn(),
    };
    const stopwatch = {
      status: "paused" as const,
      elapsedMs: 12_400,
      elapsedSeconds: 12,
      start: vi.fn(),
      pause: vi.fn(),
      reset: vi.fn(),
    };
    const onLogHold = vi.fn();
    const onToggleSound = vi.fn();

    render(
      <TimerBar
        restTimer={restTimer}
        stopwatch={stopwatch}
        soundEnabled
        onToggleSound={onToggleSound}
        wakeLockActive
        onLogHoldSeconds={onLogHold}
      />,
    );

    expect(screen.getByText("01:15")).toBeInTheDocument();
    expect(screen.getByText("Awake")).toBeInTheDocument();

    const addBtn = screen.getByRole("button", { name: "+15s" });
    expect(addBtn).toHaveClass("min-h-12");
    fireEvent.click(addBtn);
    expect(restTimer.addSeconds).toHaveBeenCalledWith(15);

    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(restTimer.skip).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Mute timer alert" }));
    expect(onToggleSound).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Hold" }));
    expect(screen.getByText("00:12.4")).toBeInTheDocument();
    const logBtn = screen.getByRole("button", { name: "Log 12s" });
    expect(logBtn).toHaveClass("min-h-12");
    fireEvent.click(logBtn);
    expect(onLogHold).toHaveBeenCalledWith(12);
  });

  it("renders ProgressChart for empty, single-point, and multi-point PR series", () => {
    const { rerender } = render(
      <ProgressChart
        ariaLabel="Empty chart"
        points={[]}
        formatValue={(v) => `${v}s`}
      />,
    );
    expect(screen.getByText("No trend data yet.")).toBeInTheDocument();

    rerender(
      <ProgressChart
        ariaLabel="Single chart"
        points={[{ label: "Dec 1", value: 15, isPr: true }]}
        formatValue={(v) => `${v}s`}
      />,
    );
    expect(screen.getByRole("img", { name: "Single chart" })).toBeInTheDocument();

    rerender(
      <ProgressChart
        ariaLabel="Multi chart"
        points={[
          { label: "Dec 1", value: 10 },
          { label: "Dec 8", value: 15, isPr: true },
        ]}
        formatValue={(v) => `${v} reps`}
      />,
    );
    const svg = screen.getByRole("img", { name: "Multi chart" });
    expect(svg.querySelectorAll("circle")).toHaveLength(2);
    expect(svg.querySelector('circle[fill="#FBBF24"]')).toBeInTheDocument();
  });
});
