import { useState, type KeyboardEvent } from "react";
import type { MasteryStatus } from "../../api/client";
import { MinusIcon, PlusIcon } from "../../components/Icons";
import {
  SKILL_TREE_NODE_HEIGHT,
  SKILL_TREE_NODE_WIDTH,
  type SkillTreeEdgeTone,
  type SkillTreeLayout,
} from "../../utils/skillTreeLayout";

export interface SkillTreeSvgProps {
  layout: SkillTreeLayout;
  selectedExerciseId: number | null;
  onSelectNode: (exerciseId: number) => void;
}

const ZOOM_LEVELS = [0.75, 1, 1.25] as const;

const STATUS_STYLE: Record<
  MasteryStatus,
  { fill: string; stroke: string; dot: string; text: string; label: string }
> = {
  mastered: {
    fill: "#272214",
    stroke: "#FBBF24",
    dot: "#FBBF24",
    text: "#FDE68A",
    label: "Mastered",
  },
  working_on: {
    fill: "#102830",
    stroke: "#22D3EE",
    dot: "#22D3EE",
    text: "#A2EEFF",
    label: "Working On",
  },
  available: {
    fill: "#172430",
    stroke: "#7BD0FF",
    dot: "#7BD0FF",
    text: "#C4E7FF",
    label: "Available",
  },
  locked: {
    fill: "#181B20",
    stroke: "#333A45",
    dot: "#525B6B",
    text: "#A8B3C4",
    label: "Locked",
  },
};

const EDGE_COLOR: Record<SkillTreeEdgeTone, string> = {
  mastered: "#FBBF24",
  active: "#22D3EE",
  locked: "#4B5563",
};

function truncateLabel(name: string, maxChars = 18): string {
  if (name.length <= maxChars) return name;
  return `${name.slice(0, maxChars - 1).trimEnd()}…`;
}

export function SkillTreeSvg({
  layout,
  selectedExerciseId,
  onSelectNode,
}: SkillTreeSvgProps) {
  const [zoomIndex, setZoomIndex] = useState(1);
  const zoom = ZOOM_LEVELS[zoomIndex] ?? 1;

  const handleKeyDown = (event: KeyboardEvent<SVGGElement>, exerciseId: number) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectNode(exerciseId);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
        <div
          aria-label="Skill tree legend"
          className="flex flex-wrap items-center gap-gutter-sm font-label text-label-sm text-dark-on-surface-variant"
        >
          {(["locked", "available", "working_on", "mastered"] as const).map((status) => (
            <span key={status} className="inline-flex items-center gap-1">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: STATUS_STYLE[status].dot }}
                aria-hidden="true"
              />
              <span>{STATUS_STYLE[status].label}</span>
            </span>
          ))}
        </div>

        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoomIndex <= 0}
            onClick={() => setZoomIndex((idx) => Math.max(0, idx - 1))}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
          >
            <MinusIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Reset zoom"
            onClick={() => setZoomIndex(1)}
            className="min-h-11 rounded-md border border-dark-outline-variant bg-dark-surface-container px-gutter-sm font-mono text-mono-sm text-dark-on-surface tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoomIndex >= ZOOM_LEVELS.length - 1}
            onClick={() => setZoomIndex((idx) => Math.min(ZOOM_LEVELS.length - 1, idx + 1))}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
          >
            <PlusIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-dark-outline-variant bg-dark-surface-container-lowest">
        <svg
          role="img"
          aria-label="Progression skill tree diagram"
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          width={Math.round(layout.width * zoom)}
          height={Math.round(layout.height * zoom)}
          className="block"
        >
          <defs>
            {(["mastered", "active", "locked"] as const).map((tone) => (
              <marker
                key={tone}
                id={`arrow-${tone}`}
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" fill={EDGE_COLOR[tone]} />
              </marker>
            ))}
          </defs>

          <g>
            {layout.edges.map(({ edge, path, tone }) => {
              const isConnected =
                selectedExerciseId !== null &&
                (edge.from_exercise_id === selectedExerciseId ||
                  edge.to_exercise_id === selectedExerciseId);
              const opacity =
                selectedExerciseId === null ? 0.9 : isConnected ? 1 : 0.25;
              return (
                <path
                  key={`${edge.from_exercise_id}-${edge.to_exercise_id}-${edge.relation_type}`}
                  d={path}
                  fill="none"
                  stroke={EDGE_COLOR[tone]}
                  strokeWidth={isConnected ? 2.5 : 1.75}
                  strokeDasharray={edge.relation_type === "prerequisite" ? "5 4" : undefined}
                  opacity={opacity}
                  markerEnd={`url(#arrow-${tone})`}
                />
              );
            })}
          </g>

          <g>
            {layout.nodes.map(({ item, x, y }) => {
              const style = STATUS_STYLE[item.status];
              const isSelected = selectedExerciseId === item.exercise_id;
              return (
                <g
                  key={item.exercise_id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${item.exercise.name}, ${style.label}, ${item.qualifying_sessions} of ${item.criteria.required_sessions} clean sessions`}
                  transform={`translate(${x}, ${y})`}
                  onClick={() => onSelectNode(item.exercise_id)}
                  onKeyDown={(e) => handleKeyDown(e, item.exercise_id)}
                  className="cursor-pointer focus:outline-none"
                >
                  <rect
                    width={SKILL_TREE_NODE_WIDTH}
                    height={SKILL_TREE_NODE_HEIGHT}
                    rx={8}
                    fill={style.fill}
                    stroke={isSelected ? "#F1F5F9" : style.stroke}
                    strokeWidth={isSelected ? 2.5 : 1.25}
                  />
                  <circle cx={14} cy={18} r={4} fill={style.dot} />
                  <text
                    x={26}
                    y={22}
                    fill="#F1F5F9"
                    fontSize="12"
                    fontWeight="600"
                  >
                    {truncateLabel(item.exercise.name)}
                  </text>
                  <text
                    x={12}
                    y={44}
                    fill={style.text}
                    fontSize="11"
                    fontWeight="600"
                  >
                    {style.label}
                  </text>
                  <text
                    x={12}
                    y={60}
                    fill="#A8B3C4"
                    fontSize="11"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    Lv {item.exercise.difficulty} · {item.qualifying_sessions}/
                    {item.criteria.required_sessions} clean
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}
