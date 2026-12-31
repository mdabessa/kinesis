export interface ProgressChartPoint {
  label: string;
  value: number;
  isPr?: boolean;
}

export interface ProgressChartProps {
  points: readonly ProgressChartPoint[];
  formatValue: (value: number) => string;
  tone?: "primary" | "secondary";
  ariaLabel: string;
}

const CHART_WIDTH = 320;
const CHART_HEIGHT = 128;
const PAD_LEFT = 12;
const PAD_RIGHT = 12;
const PAD_TOP = 16;
const PAD_BOTTOM = 16;

export function ProgressChart({
  points,
  formatValue,
  tone = "primary",
  ariaLabel,
}: ProgressChartProps) {
  if (points.length === 0) {
    return (
      <div className="flex h-28 items-center justify-center rounded-md border border-dashed border-dark-outline-variant bg-dark-surface-container-low px-gutter-md text-center text-body-md text-dark-on-surface-variant">
        No trend data yet.
      </div>
    );
  }

  const values = points.map((p) => p.value);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const range = rawMax - rawMin;
  const plotWidth = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

  const coords = points.map((point, idx) => {
    const x =
      points.length === 1
        ? CHART_WIDTH / 2
        : PAD_LEFT + (idx / (points.length - 1)) * plotWidth;
    const y =
      range === 0
        ? CHART_HEIGHT / 2
        : PAD_TOP + ((rawMax - point.value) / range) * plotHeight;
    return { ...point, x, y };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");

  const strokeColor = tone === "secondary" ? "#7BD0FF" : "#22D3EE";
  const firstLabel = points[0]?.label ?? "";
  const lastLabel = points[points.length - 1]?.label ?? "";

  return (
    <div className="flex flex-col gap-1 rounded-md border border-dark-outline-variant bg-dark-surface-container-low p-gutter-sm">
      <div className="flex items-center justify-between font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
        <span>Max {formatValue(rawMax)}</span>
        <span>Min {formatValue(rawMin)}</span>
      </div>

      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        className="h-32 w-full overflow-visible"
      >
        {/* Subtle horizontal hairline gridlines */}
        <line
          x1={PAD_LEFT}
          y1={PAD_TOP}
          x2={CHART_WIDTH - PAD_RIGHT}
          y2={PAD_TOP}
          stroke="#333A45"
          strokeWidth={1}
        />
        <line
          x1={PAD_LEFT}
          y1={CHART_HEIGHT / 2}
          x2={CHART_WIDTH - PAD_RIGHT}
          y2={CHART_HEIGHT / 2}
          stroke="#333A45"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        <line
          x1={PAD_LEFT}
          y1={CHART_HEIGHT - PAD_BOTTOM}
          x2={CHART_WIDTH - PAD_RIGHT}
          y2={CHART_HEIGHT - PAD_BOTTOM}
          stroke="#333A45"
          strokeWidth={1}
        />

        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((pt, idx) => (
          <circle
            key={`${idx}-${pt.label}`}
            cx={pt.x}
            cy={pt.y}
            r={pt.isPr ? 4.5 : 3.5}
            fill={pt.isPr ? "#FBBF24" : strokeColor}
            stroke="#111317"
            strokeWidth={1.5}
          >
            <title>
              {pt.label}: {formatValue(pt.value)}
              {pt.isPr ? " (PR)" : ""}
            </title>
          </circle>
        ))}
      </svg>

      <div className="flex items-center justify-between font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
        <span>{firstLabel}</span>
        {points.length > 1 && <span>{lastLabel}</span>}
      </div>
    </div>
  );
}
