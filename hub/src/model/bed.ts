import { centreOf, reachOf, type Bounds, type Vec } from "./view.js";

export const bedSide = 256;
export const bedTall = 256;
export const bedSquare = 10;
export const bedReach = bedSide / Math.SQRT2;

export function sizeOf(bounds: Bounds): Vec {
  return [bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]];
}

function figure(mm: number): string {
  return mm >= 10 ? String(Math.round(mm)) : String(Math.round(mm * 10) / 10);
}

export function sizeWords(size: Vec): string {
  return `${size.map(figure).join(" × ")} mm`;
}

function over(mm: number, most: number): string {
  return mm - most < 1 ? String(Math.round(mm * 10) / 10) : figure(mm);
}

type Lie = "fits" | "corner to corner" | "no";

function lies(wide: number, deep: number, tall: number): Lie {
  const slack = 0.05;
  if (tall > bedTall + slack) return "no";
  if (Math.max(wide, deep) <= bedSide + slack) return "fits";
  return wide + deep <= bedSide * Math.SQRT2 + slack ? "corner to corner" : "no";
}

export function fitWords(size: Vec): string | null {
  const [x, y, z] = size;
  const now = lies(x, y, z);
  if (now === "fits") return null;
  const long = over(Math.max(x, y), bedSide);
  if (now === "corner to corner") return `It's ${long} mm long, so it only fits the ${bedSide} mm bed turned corner to corner.`;
  const why = z > bedTall && Math.max(x, y) <= bedSide ? `it's ${over(z, bedTall)} mm tall and the printer stops at ${bedTall}` : `it's ${size.map((one) => (one > bedSide ? over(one, bedSide) : figure(one))).join(" × ")} mm and the bed's ${bedSide} mm each way`;
  const other = [lies(x, z, y), lies(y, z, x)].some((one) => one !== "no");
  return other ? `It won't fit this way up: ${why}. On its side it would.` : `It won't fit the printer: ${why}.`;
}

export function wholeZoom(bounds: Bounds): number {
  const reach = reachOf(bounds);
  return Math.min(1, (1.12 * reach) / Math.hypot(bedReach, (bounds.max[2] - bounds.min[2]) / 2));
}

export function bedLines(bounds: Bounds): { squares: Float32Array; edge: Float32Array } {
  const [cx, cy] = centreOf(bounds);
  const half = bedSide / 2;
  const z = bounds.min[2] - reachOf(bounds) * 0.002;
  const squares: number[] = [];
  for (let by = -Math.floor(half / bedSquare) * bedSquare; by <= half; by += bedSquare) squares.push(cx + by, cy - half, z, cx + by, cy + half, z, cx - half, cy + by, z, cx + half, cy + by, z);
  const ring: [number, number][] = [[-half, -half], [half, -half], [half, half], [-half, half]];
  const edge = ring.flatMap(([x, y], index) => {
    const [nx, ny] = ring[(index + 1) % 4];
    return [cx + x, cy + y, z, cx + nx, cy + ny, z];
  });
  return { squares: new Float32Array(squares), edge: new Float32Array(edge) };
}
