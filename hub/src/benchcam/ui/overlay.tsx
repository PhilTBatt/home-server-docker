import type { Hole } from "../../circuits/model.js";
import { wireHues } from "../../circuits/ui/part-shapes.js";
import { holeSpot, realHole, type Found } from "../board-find.js";
import { flatColumns, flatRows, type Spot } from "../flat.js";
import { cornersOf } from "../session.js";
import type { StepMark } from "../types.js";
import type { Placed, Size } from "../view.js";

export function holeLabel(hole: Hole): string {
  return /^[tb]p/.test(hole) ? "+ rail" : /^[tb]n/.test(hole) ? "\u2212 rail" : hole;
}

export type Ringed = { hole: Hole; at: Spot };

function onStage(found: Found, placed: Placed, hole: Hole): Ringed | null {
  const at = holeSpot(found, realHole(found, hole));
  return at === null ? null : { hole, at: { x: at.x * placed.k + placed.x, y: at.y * placed.k + placed.y } };
}

export function ringed(found: Found, placed: Placed, holes: readonly Hole[]): Ringed[] {
  return holes.flatMap((hole) => {
    const one = onStage(found, placed, hole);
    return one === null ? [] : [one];
  });
}

const labelTall = 11;
const labelHalf = (name: string): number => (name.length > 4 ? 31 : 21);

export function labelSpot(ring: Ringed, others: readonly Ringed[], reach: number, stage: Size): Spot {
  return labelSpots([ring], others, reach, stage)[0] as Spot;
}

export function labelSpots(named: readonly Ringed[], rings: readonly Ringed[], reach: number, stage: Size): Spot[] {
  const placed: { at: Spot; half: number }[] = [];
  for (const ring of named) {
    const half = labelHalf(holeLabel(ring.hole));
    const others = rings.filter((one) => one !== ring);
    const nearest = [...others].sort((a, b) => Math.hypot(a.at.x - ring.at.x, a.at.y - ring.at.y) - Math.hypot(b.at.x - ring.at.x, b.at.y - ring.at.y))[0];
    const away = nearest === undefined || nearest.at.y >= ring.at.y ? -1 : 1;
    const [up, side, far] = [reach + labelTall + 4, reach + half + 5, reach + 3 * labelTall + 7];
    const wanted: Spot[] = [[0, away * up], [side, 0], [-side, 0], [0, -away * up], [side, away * up], [-side, away * up], [0, away * far], [0, -away * far], [side, -away * up], [side, away * far]].map(([x, y]) => ({ x: ring.at.x + (x as number), y: ring.at.y + (y as number) }));
    const inside = wanted.map((at) => ({ x: Math.min(stage.width - half - 5, Math.max(half + 5, at.x)), y: Math.min(stage.height - labelTall - 3, Math.max(labelTall + 3, at.y)) }));
    const clash = (at: Spot): number =>
      placed.filter((one) => Math.abs(one.at.x - at.x) < one.half + half && Math.abs(one.at.y - at.y) < 2 * labelTall).length * 3 +
      rings.filter((one) => Math.abs(one.at.x - at.x) < half + reach && Math.abs(one.at.y - at.y) < labelTall + reach).length;
    const best = inside.reduce((least, at) => (clash(at) < clash(least) ? at : least), inside[0] as Spot);
    placed.push({ at: best, half });
  }
  return placed.map((one) => one.at);
}

function curve(from: Spot, to: Spot): string {
  const long = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const bow = Math.min(46, long * 0.16);
  const x = (from.x + to.x) / 2 - ((to.y - from.y) / long) * bow;
  const y = (from.y + to.y) / 2 + ((to.x - from.x) / long) * bow;
  return `M${from.x.toFixed(1)} ${from.y.toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
}

export function StepOverlay({ found, mark, placed, stage, faint }: { found: Found; mark: StepMark; placed: Placed; stage: Size; faint: boolean }) {
  const rings = ringed(found, placed, mark.holes);
  const reach = Math.max(9, found.pitch * placed.k * 0.55);
  const many = rings.length > 8;
  const wire = mark.wire === null ? null : { ends: ringed(found, placed, [mark.wire.from, mark.wire.to]), hue: wireHues[mark.wire.colour] };
  const named = many ? [rings[0], rings[rings.length - 1]].filter((one): one is Ringed => one !== undefined) : rings;
  const [first, last] = [rings[0], rings[rings.length - 1]];
  const spots = labelSpots(named, rings, reach, stage);
  return (
    <svg class={`bc-overlay${faint ? " bc-overlay-faint" : ""}`} width={stage.width} height={stage.height} viewBox={`0 0 ${stage.width} ${stage.height}`} aria-hidden="true">
      {wire !== null && wire.ends.length === 2 ? (
        <g fill="none" stroke-linecap="round">
          <path d={curve((wire.ends[0] as Ringed).at, (wire.ends[1] as Ringed).at)} stroke="#080c13" stroke-opacity="0.75" stroke-width="10" />
          <path d={curve((wire.ends[0] as Ringed).at, (wire.ends[1] as Ringed).at)} stroke="#f4f7fa" stroke-width="7.5" />
          <path d={curve((wire.ends[0] as Ringed).at, (wire.ends[1] as Ringed).at)} stroke={wire.hue} stroke-width="5" />
        </g>
      ) : !many && first !== undefined && last !== undefined && first !== last ? (
        <path d={`M${first.at.x} ${first.at.y}L${last.at.x} ${last.at.y}`} fill="none" stroke="#f4f7fa" stroke-opacity="0.75" stroke-width="2.5" stroke-dasharray="6 5" stroke-linecap="round" />
      ) : null}
      {rings.map((ring) => (
        <g key={ring.hole}>
          <circle class="bc-ring-glow" cx={ring.at.x} cy={ring.at.y} r={many ? reach * 0.7 : reach * 1.35} fill="none" stroke="#5fd4f4" stroke-opacity="0.45" stroke-width={many ? 3 : 7} />
          <circle cx={ring.at.x} cy={ring.at.y} r={many ? reach * 0.6 : reach} fill="none" stroke="#080c13" stroke-opacity="0.8" stroke-width={many ? 4 : 6} />
          <circle cx={ring.at.x} cy={ring.at.y} r={many ? reach * 0.6 : reach} fill="none" stroke="#8fe6ff" stroke-width={many ? 2 : 3.2} />
        </g>
      ))}
      {named.map((ring, index) => {
        const at = spots[index] as Spot;
        const half = labelHalf(holeLabel(ring.hole));
        return (
          <g key={ring.hole}>
            <rect x={at.x - half} y={at.y - 11} width={2 * half} height="22" rx="11" fill="#f4f7fa" stroke="#080c13" stroke-width="1.5" />
            <text class="bc-hole-name" x={at.x} y={at.y + 5} text-anchor="middle">
              {holeLabel(ring.hole)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function gridHoles(found: Pick<Found, "board" | "missing">): Hole[] {
  const missing = new Set<string>(found.missing);
  return flatRows.flatMap((row) => Array.from({ length: flatColumns[found.board] }, (_, index) => `${row}${index + 1}`)).filter((hole) => !missing.has(hole));
}

export function GridOverlay({ found, placed, stage }: { found: Found; placed: Placed; stage: Size }) {
  const radius = Math.max(1.6, found.pitch * placed.k * 0.2);
  const corners = ringed(found, placed, cornersOf(found.board));
  return (
    <svg class="bc-overlay" width={stage.width} height={stage.height} viewBox={`0 0 ${stage.width} ${stage.height}`} aria-hidden="true">
      <g fill="#5ee3b0" stroke="#080c13" stroke-width="0.6">
        {ringed(found, placed, gridHoles(found)).map((one) => (
          <circle key={one.hole} cx={one.at.x} cy={one.at.y} r={radius} />
        ))}
      </g>
      {corners.map((ring) => {
        const at = labelSpot(ring, corners.filter((one) => one.hole.slice(1) === ring.hole.slice(1)), 10, stage);
        return (
          <g key={ring.hole}>
            <circle cx={ring.at.x} cy={ring.at.y} r={Math.max(7, found.pitch * placed.k * 0.55)} fill="none" stroke="#f5d547" stroke-width="3" />
            <rect x={at.x - 21} y={at.y - 11} width="42" height="22" rx="11" fill="#f5d547" stroke="#080c13" stroke-width="1.5" />
            <text class="bc-hole-name" x={at.x} y={at.y + 5} text-anchor="middle">
              {ring.hole}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function TapsOverlay({ taps, names, placed, stage }: { taps: readonly Spot[]; names: readonly string[]; placed: Placed; stage: Size }) {
  return (
    <svg class="bc-overlay" width={stage.width} height={stage.height} viewBox={`0 0 ${stage.width} ${stage.height}`} aria-hidden="true">
      {taps.map((tap, index) => {
        const at = { x: tap.x * placed.k + placed.x, y: tap.y * placed.k + placed.y };
        return (
          <g key={names[index]}>
            <circle cx={at.x} cy={at.y} r="9" fill="none" stroke="#080c13" stroke-width="5" />
            <circle cx={at.x} cy={at.y} r="9" fill="none" stroke="#f5d547" stroke-width="2.6" />
            <circle cx={at.x} cy={at.y} r="1.8" fill="#f5d547" />
            <text class="bc-tap-name" x={at.x + 14} y={at.y - 9}>
              {names[index]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
