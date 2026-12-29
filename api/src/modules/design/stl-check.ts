import { bedFacts, bedFit, type BedFit } from "../modellibrary/bed.js";

export const steepSine = Math.SQRT1_2 + 0.01;
export const overhangMm2 = 30;
export const littleTouches = 0.05;
export const noSupportsSays = "Should print without supports";
export const overhangSays = "Has overhangs, so it may need supports";
export const flatSays = "Sits flat on the bed";
export const littleSays = "Not much of it touches the bed, so it may come loose";

export type StlCheck = { size: [number, number, number]; fit: BedFit; touching: number; overhang: number; lines: string[] };

const onBed = 0.02;

export function checkStl(stl: Buffer): StlCheck | null {
  if (stl.length < 84) return null;
  const count = stl.readUInt32LE(80);
  if (count === 0 || 84 + count * 50 !== stl.length) return null;
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const points = new Float32Array(count * 9);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < count; index++) {
    const from = 96 + index * 50;
    for (let each = 0; each < 9; each++) {
      const value = view.getFloat32(from + each * 4, true);
      if (!Number.isFinite(value)) return null;
      points[index * 9 + each] = value;
      const axis = each % 3;
      if (value < min[axis]) min[axis] = value;
      if (value > max[axis]) max[axis] = value;
    }
  }
  let touching = 0;
  let overhang = 0;
  for (let at = 0; at < points.length; at += 9) {
    const ux = points[at + 3] - points[at];
    const uy = points[at + 4] - points[at + 1];
    const uz = points[at + 5] - points[at + 2];
    const vx = points[at + 6] - points[at];
    const vy = points[at + 7] - points[at + 1];
    const vz = points[at + 8] - points[at + 2];
    const nz = ux * vy - uy * vx;
    if (nz >= 0) continue;
    const long = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz);
    if (-nz <= long * steepSine) continue;
    if (Math.max(points[at + 2], points[at + 5], points[at + 8]) - min[2] <= onBed) touching += long / 2;
    else overhang += long / 2;
  }
  const size: [number, number, number] = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const fit = bedFit(size);
  const bed = bedFacts[fit];
  const lines = [`${size.map((one) => Math.round(one * 10) / 10).join(" by ")} mm`, ...(bed === null ? [] : [bed]), ...(fit === "on its side" || fit === "no" ? [] : [touching >= size[0] * size[1] * littleTouches ? flatSays : littleSays, overhang > overhangMm2 ? overhangSays : noSupportsSays])];
  return { size, fit, touching, overhang, lines };
}
