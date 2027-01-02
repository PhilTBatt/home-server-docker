import { all, nextPlace, rings, type Coverage } from "../guide.js";
import type { Where } from "../scan.js";

const bands: readonly { inner: number; outer: number }[] = [
  { inner: 76, outer: 96 },
  { inner: 52, outer: 72 },
  { inner: 28, outer: 48 },
  { inner: 0, outer: 24 },
];
const gapMm = 1.6;

export function spotAt(round: number, reach: number): { x: number; y: number } {
  const turn = (round * Math.PI) / 180;
  return { x: Math.cos(turn) * reach, y: -Math.sin(turn) * reach };
}

export function reachOf(up: number): number {
  const at = Math.max(0, rings.findIndex((ring) => up < ring.to));
  const { from, to } = rings[at];
  const { inner, outer } = bands[at];
  const along = Math.min(1, Math.max(0, (up - from) / (to - from)));
  return outer - (outer - inner) * along;
}

export function slice(ring: number, at: number): string {
  const { inner, outer } = bands[ring];
  const step = 360 / rings[ring].places;
  const edge = (reach: number, side: number): string => {
    const shy = reach < 6 ? 0 : (gapMm / reach) * (180 / Math.PI);
    const spot = spotAt(at * step + (side === 0 ? shy : step - shy), reach);
    return `${spot.x.toFixed(2)} ${spot.y.toFixed(2)}`;
  };
  if (inner === 0) return `M${edge(outer, 0)}A${outer} ${outer} 0 0 0 ${edge(outer, 1)}Z`;
  return `M${edge(outer, 0)}A${outer} ${outer} 0 0 0 ${edge(outer, 1)}L${edge(inner, 1)}A${inner} ${inner} 0 0 1 ${edge(inner, 0)}Z`;
}

export function RingPicture({ have, where }: { have: Coverage; where: Where | null }) {
  const next = nextPlace(have, where);
  const done = have.flat().filter(Boolean).length;
  const spot = where === null ? null : spotAt(where.round, reachOf(where.up));
  return (
    <svg class="sc-rings" viewBox="-100 -100 200 200" role="img" aria-label={`From above, ${done} of ${all} places covered`}>
      {have.flatMap((ring, index) => ring.map((full, at) => <path key={`${index}-${at}`} class={`sc-place${full ? " sc-place-full" : next !== null && next.ring === index && next.at === at ? " sc-place-next" : ""}`} d={slice(index, at)} />))}
      {spot === null ? null : <circle class="sc-here" cx={spot.x.toFixed(1)} cy={spot.y.toFixed(1)} r="7" />}
    </svg>
  );
}
