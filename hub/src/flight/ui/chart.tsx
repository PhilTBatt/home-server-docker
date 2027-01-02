import type { Point } from "../measure.js";

export type Line = { points: readonly Point[]; tone: number; dropAt?: number | null };
export const tones = 3;

const wide = 360;
const sides = { left: 30, right: 12, top: 12, bottom: 22 };

export function layout(lines: readonly Line[]): { height: number; x: (metres: number) => number; y: (metres: number) => number; far: number; high: number; step: number } {
  const far = Math.max(1, ...lines.flatMap((line) => line.points.map((point) => point[1] - line.points[0][1]))) * 1.04;
  const high = Math.max(0.8, ...lines.flatMap((line) => line.points.map((point) => point[2]))) * 1.12;
  const scale = Math.min((wide - sides.left - sides.right) / far, 190 / high);
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100].find((one) => one * scale >= 44) ?? 200;
  return { height: Math.round(high * scale) + sides.top + sides.bottom, x: (metres) => sides.left + metres * scale, y: (metres) => sides.top + (high - metres) * scale, far: (wide - sides.left - sides.right) / scale, high, step };
}

const marksTo = (most: number, step: number): number[] => Array.from({ length: Math.floor(most / step) + 1 }, (_, n) => n * step);

export function Chart({ lines, at, label }: { lines: readonly Line[]; at: number | null; label: string }) {
  const { height, x, y, far, high, step } = layout(lines);
  return (
    <svg class="fl-chart" viewBox={`0 0 ${wide} ${height}`} role="img" aria-label={label}>
      {marksTo(far, step).map((metres) => (
        <g key={`x${metres}`}>
          <line class="fl-grid" x1={x(metres)} x2={x(metres)} y1={sides.top} y2={y(0)} />
          <text class="fl-tick" x={x(metres)} y={height - 6} text-anchor="middle">
            {metres === 0 ? "0" : `${metres} m`}
          </text>
        </g>
      ))}
      {marksTo(high, step).slice(1).map((metres) => (
        <g key={`y${metres}`}>
          <line class="fl-grid" x1={sides.left} x2={wide - sides.right} y1={y(metres)} y2={y(metres)} />
          <text class="fl-tick" x={sides.left - 5} y={y(metres) + 3.5} text-anchor="end">
            {metres}
          </text>
        </g>
      ))}
      <line class="fl-floor" x1={sides.left} x2={wide - sides.right} y1={y(0)} y2={y(0)} />
      {lines.map(({ points, tone, dropAt }) => {
        const first = points[0][1];
        const spot = (point: Point) => `${x(point[1] - first).toFixed(1)} ${y(point[2]).toFixed(1)}`;
        const end = points[points.length - 1];
        const drop = dropAt === null || dropAt === undefined ? undefined : points.find((point) => point[0] >= dropAt);
        const now = at === null ? undefined : points.reduce((best, point) => (Math.abs(point[0] - at) < Math.abs(best[0] - at) ? point : best));
        return (
          <g key={tone} class={`fl-tone-${tone}`}>
            <path class="fl-path" d={`M${points.map(spot).join("L")}`} />
            {points.map((point) => (
              <circle key={point[0]} class="fl-dot" cx={x(point[1] - first)} cy={y(point[2])} r="2" />
            ))}
            {drop === undefined ? null : <path class="fl-drop" d={`M${spot(drop)}m-6 -6h12l-6 9z`} />}
            <circle class="fl-end" cx={x(end[1] - first)} cy={y(end[2])} r="4.5" />
            {now === undefined ? null : <circle class="fl-now" cx={x(now[1] - first)} cy={y(now[2])} r="7" />}
          </g>
        );
      })}
    </svg>
  );
}
