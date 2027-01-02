import type { Track } from "./follow.js";
import type { Found } from "./link.js";
import { measure, type Measured, onFrame, type Setup, type Spot, traceOf, type View } from "./measure.js";

export type Known = "craft" | "door" | "other";
export type Marks = { view: View; known: Known; size: number | null; eyeHeight: number | null; landing: number | null; frame: number; from: Spot; to: Spot; placed: { from: boolean; to: boolean } };
export const isPlaced = (marks: Marks): boolean => marks.placed.from && marks.placed.to;
export type Cut = { release: number; landed: number };

export const doorCm = 198;
const before = 5;
const after = 8;
const mostShown = 70;

export const cutOf = (track: Track): Cut => ({ release: track.start, landed: track.landed });

export function viewOf(track: Track): View {
  const spots = track.spots.slice(track.start, track.landed + 1);
  const third = Math.max(2, Math.round(spots.length / 4));
  const mean = (list: typeof spots): number => list.reduce((sum, spot) => sum + spot.long, 0) / list.length;
  const shrunk = mean(spots.slice(0, third)) / mean(spots.slice(-third));
  return shrunk > 1.6 || shrunk < 0.625 ? "behind" : "side";
}

export function sizeIn(marks: Pick<Marks, "known" | "size">, craftLength: number | null): number | null {
  const cm = marks.known === "door" ? doorCm : marks.known === "craft" ? (craftLength === null ? null : craftLength / 10) : marks.size;
  return cm === null || !(cm > 0) ? null : cm / 100;
}

export function firstMarks(found: Found, track: Track, view: View, craftLength: number | null, had: Marks | null): Marks {
  const cut = cutOf(track);
  const middle = track.spots[(cut.release + cut.landed) >> 1];
  const base = { view, size: had?.size ?? null, eyeHeight: had?.eyeHeight ?? 150, landing: had?.landing ?? 0 };
  if (view === "side" && craftLength !== null) {
    const lengths = track.spots.slice(cut.release, cut.landed + 1).map((spot) => spot.nose - spot.tail + 1).sort((a, b) => a - b);
    const reach = lengths[lengths.length >> 1] / 2;
    const off = (middle.nose + middle.tail) / 2;
    const c = Math.cos(middle.lean);
    const d = Math.sin(middle.lean);
    return { ...base, known: "craft", placed: { from: true, to: true }, frame: middle.frame, from: { x: middle.x + (off - reach) * c, y: middle.y + (off - reach) * d }, to: { x: middle.x + (off + reach) * c, y: middle.y + (off + reach) * d } };
  }
  const { width, height } = found;
  if (had !== null && had.known !== "craft") return { ...had, view };
  return { ...base, known: "door", placed: { from: false, to: false }, frame: track.spots[cut.landed].frame, from: { x: width * 0.7, y: height * 0.25 }, to: { x: width * 0.7, y: height * 0.7 } };
}

export function knownAs(found: Found, track: Track, marks: Marks, known: Known, craftLength: number | null): Marks {
  if (known === marks.known) return marks;
  if (known === "craft") return firstMarks(found, track, "side", craftLength, marks);
  return marks.known === "craft" ? { ...firstMarks(found, track, marks.view, null, null), size: marks.size, landing: marks.landing, known } : { ...marks, known };
}

export function moved(found: Found, marks: Marks, frame: number): Marks {
  const watched = { ...found, frames: [] };
  return { ...marks, frame, from: onFrame(watched, marks.frame, frame, marks.from), to: onFrame(watched, marks.frame, frame, marks.to) };
}

export function measured(found: Found, track: Track, cut: Cut, marks: Marks, craftLength: number | null): Measured | null {
  const known = sizeIn(marks, craftLength);
  if (!isPlaced(marks) || known === null || marks.eyeHeight === null || marks.landing === null) return null;
  const setup: Setup = { view: marks.view, from: marks.from, to: marks.to, known, landing: marks.landing / 100, eyeHeight: marks.eyeHeight / 100, upright: marks.known === "door" ? true : null };
  return measure(traceOf({ ...found, frames: [] }, track.spots.slice(cut.release, cut.landed + 1), marks.frame), setup, found.width, found.height);
}

export function filmPlan(found: Found, track: Track, cut: Cut): { frames: number[]; marks: [number, number, number][]; release: number } {
  const first = Math.max(0, track.spots[cut.release].frame - before);
  const last = Math.min(found.times.length - 1, track.spots[cut.landed].frame + after);
  const step = Math.max(1, Math.ceil((last - first + 1) / mostShown));
  const frames: number[] = [];
  for (let n = first; n <= last; n += step) frames.push(n);
  const marks = track.spots.slice(cut.release, cut.landed + 1).map((spot): [number, number, number] => [spot.frame, spot.x, spot.y]);
  return { frames, marks, release: found.times[track.spots[cut.release].frame] };
}

export function nearest(track: Track, found: Found, seconds: number): number {
  let best = 0;
  track.spots.forEach((spot, n) => {
    if (Math.abs(found.times[spot.frame] - seconds) < Math.abs(found.times[track.spots[best].frame] - seconds)) best = n;
  });
  return best;
}
