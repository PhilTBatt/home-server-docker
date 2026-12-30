import type { Found, Lens } from "../benchcam/board-find.js";
import { flatColumns, flatTall, unitOf, type Spot } from "../benchcam/flat.js";
import { spotOf, straightened } from "../benchcam/lattice.js";
import { backwards, through } from "../benchcam/plane.js";
import type { Screen, Show } from "./types.js";

export type Bench = { h: number[]; off: number; used: number };
export type Bend = Pick<Lens, "k" | "x" | "y">;
export type BoardLight = { h: number[]; bend: Bend; off: number; used: number };

export const lightSettings = { benchDot: 0.02, ring: 0.95, ringPoints: 32, holeDot: 1.3, leastDot: 0.004, mostDot: 0.05 } as const;

export function share(screen: Screen, at: Spot): Spot {
  return { x: at.x / screen.width, y: at.y / screen.height };
}

export function onScreen(screen: Screen, at: Spot, edge = 0): boolean {
  return Number.isFinite(at.x) && Number.isFinite(at.y) && at.x >= edge && at.y >= edge && at.x <= screen.width - edge && at.y <= screen.height - edge;
}

function ahead(h: readonly number[], x: number, y: number, middle: Spot): boolean {
  const w = (one: Spot): number => (h[6] as number) * one.x + (h[7] as number) * one.y + (h[8] as number);
  return w({ x, y }) * w(middle) > 0;
}

export function benchDot(bench: Bench, screen: Screen, spot: Spot): Show | null {
  const at = through(bench.h, spot.x, spot.y);
  const back = backwards(bench.h);
  if (!onScreen(screen, at) || !ahead(back, at.x, at.y, { x: screen.width / 2, y: screen.height / 2 })) return null;
  return { kind: "dot", ...share(screen, at), r: lightSettings.benchDot };
}

export function unitAt(found: Found, spot: Spot): Spot {
  const at = straightened(found.lens, spot);
  return through(backwards(found.lens.h), at.x, at.y);
}

export function onBoard(found: Found, unit: Spot): boolean {
  return unit.x >= 0 && unit.x <= flatColumns[found.board] - 1 && unit.y >= 0 && unit.y <= flatTall;
}

export function boardToScreen(light: Pick<BoardLight, "h" | "bend">, found: Found, unit: Spot): Spot {
  const seen = straightened(light.bend, spotOf(found.lens, unit.x, unit.y));
  return through(light.h, seen.x, seen.y);
}

function holeUnit(found: Found, hole: string): Spot | null {
  return found.missing.includes(hole) ? null : unitOf(hole, found.rails);
}

export function holeRing(light: BoardLight, screen: Screen, found: Found, hole: string): Show | null {
  const unit = holeUnit(found, hole);
  if (unit === null || !onScreen(screen, boardToScreen(light, found, unit))) return null;
  const { ring, ringPoints } = lightSettings;
  const points = Array.from({ length: ringPoints }, (_, index) => {
    const turn = (index / ringPoints) * 2 * Math.PI;
    return share(screen, boardToScreen(light, found, { x: unit.x + Math.cos(turn) * ring, y: unit.y + Math.sin(turn) * ring }));
  });
  return { kind: "ring", points };
}

export function dotOnBoard(light: Pick<BoardLight, "h" | "bend">, screen: Screen, found: Found, unit: Spot): Show | null {
  const at = boardToScreen(light, found, unit);
  if (!onScreen(screen, at)) return null;
  const beside = boardToScreen(light, found, { x: unit.x + 1, y: unit.y });
  const below = boardToScreen(light, found, { x: unit.x, y: unit.y + 1 });
  const pitch = Math.sqrt(Math.abs((beside.x - at.x) * (below.y - at.y) - (beside.y - at.y) * (below.x - at.x)));
  const { holeDot, leastDot, mostDot } = lightSettings;
  return { kind: "dot", ...share(screen, at), r: Math.min(mostDot, Math.max(leastDot, (pitch * holeDot) / screen.height)) };
}

export function holeDot(light: BoardLight, screen: Screen, found: Found, hole: string): Show | null {
  const unit = holeUnit(found, hole);
  return unit === null ? null : dotOnBoard(light, screen, found, unit);
}
