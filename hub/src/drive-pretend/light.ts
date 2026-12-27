import { door, glass, room } from "../../drive-pretend-room.js";

export type Block = { x: number; y: number; z: number; w: number; h: number; d: number; turn?: number };
export type Rgb = [number, number, number];

const metres = (mm: number): number => mm / 1000;
export const shell = Object.freeze({ left: metres(room.left), right: metres(room.right), floor: 0, top: metres(room.high), front: -metres(room.front), back: -metres(room.back) });
export const pane = Object.freeze({ left: metres(glass.left), right: metres(glass.right), low: metres(glass.low), top: metres(glass.top) });
export const doorway = Object.freeze({ left: metres(door.left), right: metres(door.right), top: metres(door.top) });

const toSun = [0.27, 0.72, -0.95].map((one) => one / Math.hypot(0.27, 0.72, 0.95)) as Rgb;
export const sunlight: Rgb = [5.2, 4.3, 3.0];
const skylight: Rgb = [5.4, 6.3, 7.6];
const around: Rgb = [0.5, 0.49, 0.5];
const glow: Rgb = [1.0, 0.78, 0.5];
const patch: Rgb = [-0.02, 0, -0.62];
const paneArea = (pane.right - pane.left) * (pane.top - pane.low);
const skySpots = [0.12, 0.37, 0.63, 0.88].flatMap((across, i) => [0.18, 0.5, 0.82].map((up, k): Rgb => [pane.left + (across + (k - 1) * 0.05) * (pane.right - pane.left), pane.low + (up + (i % 2) * 0.06) * (pane.top - pane.low), shell.front]));
const ways = Array.from({ length: 22 }, (_, i): Rgb => {
  const out = Math.sqrt((i + 0.5) / 22);
  const angle = i * 2.399963;
  return [out * Math.cos(angle), out * Math.sin(angle), Math.sqrt(1 - out * out)];
});

export function createLight(blocks: readonly Block[]) {
  const packed = new Float64Array(blocks.length * 8);
  blocks.forEach((one, i) => packed.set([one.x, one.y, one.z, one.w / 2, one.h / 2, one.d / 2, Math.cos(one.turn ?? 0), Math.sin(one.turn ?? 0)], i * 8));

  const first = (px: number, py: number, pz: number, dx: number, dy: number, dz: number, most: number, any: boolean): number => {
    let best = most;
    for (let i = 0; i < packed.length; i += 8) {
      const cos = packed[i + 6] as number;
      const sin = packed[i + 7] as number;
      const ox = px - (packed[i] as number);
      const oy = py - (packed[i + 1] as number);
      const oz = pz - (packed[i + 2] as number);
      const hy = packed[i + 4] as number;
      let into = -1e9;
      let out = best;
      if (Math.abs(dy) < 1e-9) {
        if (Math.abs(oy) > hy) continue;
      } else {
        const a = (-hy - oy) / dy;
        const b = (hy - oy) / dy;
        into = Math.min(a, b);
        out = Math.min(out, Math.max(a, b));
        if (into > out || out < 0) continue;
      }
      const lx = ox * cos + oz * sin;
      const lz = oz * cos - ox * sin;
      const wx = dx * cos + dz * sin || 1e-9;
      const wz = dz * cos - dx * sin || 1e-9;
      const hx = packed[i + 3] as number;
      const hz = packed[i + 5] as number;
      const ax = (-hx - lx) / wx;
      const bx = (hx - lx) / wx;
      into = Math.max(into, Math.min(ax, bx));
      out = Math.min(out, Math.max(ax, bx));
      if (into > out || out < 0) continue;
      const az = (-hz - lz) / wz;
      const bz = (hz - lz) / wz;
      into = Math.max(into, Math.min(az, bz));
      out = Math.min(out, Math.max(az, bz));
      if (into > out || into < 0.001) continue;
      if (any) return into;
      best = into;
    }
    return best;
  };

  const sunAt = (px: number, py: number, pz: number): number => {
    const far = (shell.front - pz) / toSun[2];
    if (far <= 0) return 0;
    const x = px + toSun[0] * far;
    const y = py + toSun[1] * far;
    const middle = (pane.left + pane.right) / 2;
    if (x < pane.left + 0.03 || x > pane.right - 0.03 || y < pane.low + 0.03 || y > pane.top - 0.03 || Math.abs(x - middle) < 0.028 || Math.abs(y - (pane.top - 0.34)) < 0.022) return 0;
    return first(px, py, pz, toSun[0], toSun[1], toSun[2], far, true) < far ? 0 : 1;
  };

  const light = {
    sunAt,
    covered: (x: number, z: number): boolean =>
      blocks.some((one) => {
        const [cos, sin] = [Math.cos(one.turn ?? 0), Math.sin(one.turn ?? 0)];
        const [ox, oz] = [x - one.x, z - one.z];
        return one.y - one.h / 2 < 0.02 && Math.abs(ox * cos + oz * sin) < one.w / 2 && Math.abs(oz * cos - ox * sin) < one.d / 2;
      }),
    at(px: number, py: number, pz: number, nx: number, ny: number, nz: number, fine = 1): Rgb {
      const soft = light.soft(px, py, pz, nx, ny, nz, 0, 0);
      const sun = light.sun(px, py, pz, nx, ny, nz, fine);
      return [0, 1, 2].map((i) => (soft[i] as number) + sun * (sunlight[i] as number)) as Rgb;
    },
    sun(px: number, py: number, pz: number, nx: number, ny: number, nz: number, fine: number): number {
      const facing = nx * toSun[0] + ny * toSun[1] + nz * toSun[2];
      if (facing <= 0) return 0;
      const wide = fine > 1 ? 0.007 : 0;
      let sun = 0;
      for (let i = 0; i < fine; i += 1) sun += sunAt(px + nx * 0.004 + ((i % 2) - 0.5) * wide, py + ny * 0.004, pz + nz * 0.004 + ((i >> 1) - 0.5) * wide);
      return (sun / fine) * facing;
    },
    soft(px: number, py: number, pz: number, nx: number, ny: number, nz: number, shiftX: number, shiftY: number): Rgb {
      const x = px + nx * 0.004;
      const y = py + ny * 0.004;
      const z = pz + nz * 0.004;
      let sky = 0;
      for (const [wx, wy, wz] of skySpots) {
        const dx = wx + shiftX - x;
        const dy = wy + shiftY - y;
        const dz = wz - z;
        const far = Math.hypot(dx, dy, dz);
        const here = (dx * nx + dy * ny + dz * nz) / far;
        const there = -dz / far;
        if (here <= 0 || there <= 0) continue;
        if (first(x, y, z, dx / far, dy / far, dz / far, far, true) >= far) sky += (here * there) / (far * far + 0.05);
      }
      sky *= paneArea / skySpots.length / Math.PI;
      const flip = Math.abs(ny) < 0.9;
      const tx = flip ? nz : 0;
      const ty = flip ? 0 : -nz;
      const tz = flip ? -nx : ny;
      const size = Math.hypot(tx, ty, tz);
      const [ux, uy, uz] = [tx / size, ty / size, tz / size];
      const [vx, vy, vz] = [ny * uz - nz * uy, nz * ux - nx * uz, nx * uy - ny * ux];
      let open = 0;
      for (const [a, b, c] of ways) {
        const dx = ux * a + vx * b + nx * c;
        const dy = uy * a + vy * b + ny * c;
        const dz = uz * a + vz * b + nz * c;
        let far = 1.6;
        if (dx !== 0) far = Math.min(far, ((dx > 0 ? shell.right : shell.left) - x) / dx);
        if (dy !== 0) far = Math.min(far, ((dy > 0 ? shell.top : 0) - y) / dy);
        if (dz !== 0) far = Math.min(far, ((dz > 0 ? shell.back : shell.front) - z) / dz);
        far = first(x, y, z, dx, dy, dz, Math.max(0, far), false);
        open += far / (far + 0.22);
      }
      open = (open / ways.length) * 1.12;
      let warm = 0;
      const gx = patch[0] - x;
      const gy = patch[1] + 0.02 - y;
      const gz = patch[2] - z;
      const away = Math.hypot(gx, gy, gz);
      const seen = (gx * nx + gy * ny + gz * nz) / away;
      const up = -gy / away;
      if (seen > 0 && up > 0) warm = (seen * up) / (away * away + 0.35);
      return [0, 1, 2].map((i) => sky * (skylight[i] as number) + open * (around[i] as number) + warm * (glow[i] as number) * 0.55) as Rgb;
    },
  };
  return light;
}
export type Light = ReturnType<typeof createLight>;
