import { useId, useState, type PointerEvent } from "react";
import { formatShortAxisTime } from "./format.js";

export interface SparklineSeries {
  id: string;
  label: string;
  values: number[];
  /** CSS color string, e.g. "var(--primary)" or "var(--success)" */
  stroke: string;
  fillOpacity?: number;
}

export interface SparklineChartProps {
  title: string;
  timestamps: string[];
  series: SparklineSeries[];
  formatValue: (value: number) => string;
  yMax?: number;
  height?: number;
}

const VIEW_WIDTH = 360;
const PAD_TOP = 10;
const PAD_BOTTOM = 10;
const PAD_LEFT = 4;
const PAD_RIGHT = 4;

export function SparklineChart({
  title,
  timestamps,
  series,
  formatValue,
  yMax,
  height = 124,
}: SparklineChartProps) {
  const gradientPrefix = useId().replaceAll(":", "");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const count = timestamps.length;
  const allValues = series.flatMap((s) => s.values);
  const rawMax = allValues.length > 0 ? Math.max(...allValues) : 0;
  const computedMax =
    yMax !== undefined ? Math.max(yMax, rawMax) : rawMax > 0 ? rawMax * 1.15 : 1;

  const plotWidth = VIEW_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = height - PAD_TOP - PAD_BOTTOM;

  const xAt = (index: number) => {
    if (count <= 1) return PAD_LEFT + plotWidth / 2;
    return PAD_LEFT + (index / (count - 1)) * plotWidth;
  };

  const yAt = (value: number) => {
    const clamped = Math.max(0, Math.min(computedMax, value));
    return PAD_TOP + plotHeight - (clamped / computedMax) * plotHeight;
  };

  const activeIndex =
    hoverIndex !== null && hoverIndex >= 0 && hoverIndex < count
      ? hoverIndex
      : count > 0
        ? count - 1
        : null;

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (count === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = (event.clientX - rect.left) / rect.width;
    const clamped = Math.max(0, Math.min(1, relX));
    const idx = Math.round(clamped * Math.max(0, count - 1));
    setHoverIndex(idx);
  };

  const buildLinePath = (values: number[]) => {
    if (values.length === 0) return "";
    if (values.length === 1) {
      const y = yAt(values[0]!);
      return `M ${PAD_LEFT} ${y.toFixed(1)} L ${(VIEW_WIDTH - PAD_RIGHT).toFixed(1)} ${y.toFixed(1)}`;
    }
    return values
      .map(
        (v, i) =>
          `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`,
      )
      .join(" ");
  };

  const buildAreaPath = (values: number[]) => {
    if (values.length === 0) return "";
    const baseline = (PAD_TOP + plotHeight).toFixed(1);
    if (values.length === 1) {
      const y = yAt(values[0]!).toFixed(1);
      return `M ${PAD_LEFT} ${y} L ${(VIEW_WIDTH - PAD_RIGHT).toFixed(1)} ${y} L ${(VIEW_WIDTH - PAD_RIGHT).toFixed(1)} ${baseline} L ${PAD_LEFT} ${baseline} Z`;
    }
    const line = buildLinePath(values);
    return `${line} L ${xAt(values.length - 1).toFixed(1)} ${baseline} L ${xAt(0).toFixed(1)} ${baseline} Z`;
  };

  const startLabel = count > 0 ? formatShortAxisTime(timestamps[0]!) : "";
  const midLabel =
    count >= 3 ? formatShortAxisTime(timestamps[Math.floor(count / 2)]!) : "";
  const endLabel =
    count > 1 ? formatShortAxisTime(timestamps[count - 1]!) : "";

  return (
    <div className="flex flex-col rounded-lg border border-border bg-card p-3.5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-foreground">{title}</span>
          {activeIndex !== null && hoverIndex !== null ? (
            <span className="font-mono text-[11px] text-muted-foreground">
              {formatShortAxisTime(timestamps[activeIndex]!)}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
          {series.map((item) => {
            const val =
              activeIndex !== null ? item.values[activeIndex] : undefined;
            return (
              <span
                key={item.id}
                className="inline-flex items-center gap-1.5 font-mono text-xs text-foreground"
              >
                <span
                  className="inline-block size-2 rounded-full"
                  style={{ backgroundColor: item.stroke }}
                />
                {series.length > 1 ? (
                  <span className="text-muted-foreground">{item.label}</span>
                ) : null}
                <span className="font-medium">
                  {val !== undefined ? formatValue(val) : "—"}
                </span>
              </span>
            );
          })}
        </div>
      </div>

      {count === 0 ? (
        <div
          className="flex items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground"
          style={{ height }}
        >
          No metrics in this window
        </div>
      ) : (
        <>
          <svg
            viewBox={`0 0 ${VIEW_WIDTH} ${height}`}
            className="w-full touch-none select-none overflow-visible"
            style={{ height }}
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoverIndex(null)}
            role="img"
            aria-label={`${title} history chart`}
          >
            <defs>
              {series.map((item) => (
                <linearGradient
                  key={item.id}
                  id={`${gradientPrefix}-${item.id}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor={item.stroke}
                    stopOpacity={item.fillOpacity ?? 0.24}
                  />
                  <stop offset="100%" stopColor={item.stroke} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>

            {[0.25, 0.5, 0.75].map((ratio) => {
              const y = PAD_TOP + plotHeight * ratio;
              return (
                <line
                  key={ratio}
                  x1={PAD_LEFT}
                  x2={VIEW_WIDTH - PAD_RIGHT}
                  y1={y}
                  y2={y}
                  stroke="var(--border)"
                  strokeOpacity={0.6}
                  strokeDasharray="2 3"
                  strokeWidth={1}
                />
              );
            })}

            {series.map((item) => (
              <g key={item.id}>
                <path
                  d={buildAreaPath(item.values)}
                  fill={`url(#${gradientPrefix}-${item.id})`}
                />
                <path
                  d={buildLinePath(item.values)}
                  fill="none"
                  stroke={item.stroke}
                  strokeWidth={1.8}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}

            {hoverIndex !== null && activeIndex !== null ? (
              <g>
                <line
                  x1={xAt(activeIndex)}
                  x2={xAt(activeIndex)}
                  y1={PAD_TOP}
                  y2={PAD_TOP + plotHeight}
                  stroke="var(--muted-foreground)"
                  strokeOpacity={0.45}
                  strokeDasharray="2 2"
                  strokeWidth={1}
                />
                {series.map((item) => {
                  const val = item.values[activeIndex];
                  if (val === undefined) return null;
                  return (
                    <circle
                      key={item.id}
                      cx={xAt(activeIndex)}
                      cy={yAt(val)}
                      r={3.2}
                      fill={item.stroke}
                      stroke="var(--card)"
                      strokeWidth={1.5}
                    />
                  );
                })}
              </g>
            ) : null}
          </svg>

          <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-muted-foreground tabular-nums">
            <span>{startLabel}</span>
            <span>{midLabel}</span>
            <span>{endLabel}</span>
          </div>
        </>
      )}
    </div>
  );
}
