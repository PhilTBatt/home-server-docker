import { BufferAttribute, BufferGeometry, Float32BufferAttribute } from "three";
import type { Light, Rgb } from "./light.js";

export type V3 = [number, number, number];

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const far = Math.hypot(...a) || 1;
  return [a[0] / far, a[1] / far, a[2] / far];
};
export const hex = (text: string): Rgb => {
  const part = (at: number): number => {
    const share = Number.parseInt(text.slice(at, at + 2), 16) / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  return [part(1), part(3), part(5)];
};

export function createMould() {
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const count = (): number => positions.length / 3;
  const put = (at: V3, normal: V3, paint: Rgb, u: number, v: number): void => {
    positions.push(...at);
    normals.push(...normal);
    colours.push(...paint);
    uvs.push(u, v);
  };
  const net = (across: number, up: number, vertex: (i: number, k: number) => void): void => {
    const start = count();
    for (let k = 0; k <= up; k += 1) for (let i = 0; i <= across; i += 1) vertex(i, k);
    for (let k = 0; k < up; k += 1) {
      for (let i = 0; i < across; i += 1) {
        const a = start + k * (across + 1) + i;
        const b = a + across + 1;
        index.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  };

  const mould = {
    count,
    sheet(corner: V3, right: V3, up: V3, paint: Rgb, { cell = 0.12, uv = [0, 0, 1, 1] as [number, number, number, number], least = 1 } = {}) {
      const normal = unit(cross(right, up));
      const across = Math.min(60, Math.max(least, Math.round(Math.hypot(...right) / cell)));
      const high = Math.min(60, Math.max(least, Math.round(Math.hypot(...up) / cell)));
      net(across, high, (i, k) => {
        const [a, b] = [i / across, k / high];
        put([corner[0] + right[0] * a + up[0] * b, corner[1] + right[1] * a + up[1] * b, corner[2] + right[2] * a + up[2] * b], normal, paint, uv[0] + (uv[2] - uv[0]) * a, uv[1] + (uv[3] - uv[1]) * b);
      });
    },
    box(middle: V3, size: V3, paint: Rgb, { turn = 0, cell = 0.12, uv = 1, skip = "", least = 2 } = {}) {
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      const [w, h, d] = [size[0] / 2, size[1] / 2, size[2] / 2];
      const place = (x: number, y: number, z: number): V3 => [middle[0] + x * cos - z * sin, middle[1] + y, middle[2] + x * sin + z * cos];
      const face = (name: string, corner: V3, right: V3, up: V3): void => {
        if (skip.includes(name)) return;
        const from = place(...corner);
        const end = (by: V3): V3 => {
          const to = place(corner[0] + by[0], corner[1] + by[1], corner[2] + by[2]);
          return [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
        };
        const long = Math.hypot(...right);
        const high = Math.hypot(...up);
        mould.sheet(from, end(right), end(up), paint, { cell, least, uv: [0, 0, long * uv, high * uv] });
      };
      face("back", [-w, -h, d], [2 * w, 0, 0], [0, 2 * h, 0]);
      face("front", [w, -h, -d], [-2 * w, 0, 0], [0, 2 * h, 0]);
      face("right", [w, -h, d], [0, 0, -2 * d], [0, 2 * h, 0]);
      face("left", [-w, -h, -d], [0, 0, 2 * d], [0, 2 * h, 0]);
      face("top", [-w, h, d], [2 * w, 0, 0], [0, 0, -2 * d]);
      face("under", [-w, -h, -d], [2 * w, 0, 0], [0, 0, 2 * d]);
    },
    soft(middle: V3, size: V3, round: number, paint: Rgb, { turn = 0, lean = 0, cuts = 8, uv = 1, bulge = 0 } = {}) {
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      const half: V3 = [size[0] / 2, size[1] / 2, size[2] / 2];
      const faces: [number, number, number, number][] = [[0, 1, 2, 1], [1, 0, 2, -1], [1, 2, 0, 1], [2, 1, 0, -1], [2, 0, 1, 1], [0, 2, 1, -1]];
      const spread = (share: number): number => {
        const at = share * 2 - 1;
        return Math.sign(at) * Math.abs(at) ** 0.6;
      };
      for (const [a, b, c, side] of faces) {
        net(cuts, cuts, (i, k) => {
          const at: V3 = [0, 0, 0];
          at[a] = spread(i / cuts) * (half[a] as number);
          at[b] = spread(k / cuts) * (half[b] as number);
          at[c] = side * (half[c] as number);
          const core = at.map((one, n) => Math.max(-(half[n] as number) + round, Math.min((half[n] as number) - round, one))) as V3;
          const normal = unit([at[0] - core[0], at[1] - core[1], at[2] - core[2]]);
          const swell = 1 + bulge * (1 - (at[0] / half[0]) ** 2) * (1 - (at[2] / half[2]) ** 2);
          const x = core[0] + normal[0] * round;
          const y = (core[1] + normal[1] * round) * swell;
          const z = core[2] + normal[2] * round + y * lean;
          put([middle[0] + x * cos - z * sin, middle[1] + y, middle[2] + x * sin + z * cos], [normal[0] * cos - normal[2] * sin, normal[1], normal[0] * sin + normal[2] * cos], paint, (at[a] + (half[a] as number)) * uv, (at[b] + (half[b] as number)) * uv);
        });
      }
    },
    turned(x: number, z: number, outline: readonly [number, number][], paint: Rgb, { around = 20, from = 0, share = 1 } = {}) {
      const steps = outline.length - 1;
      const slopes = outline.map((_, k) => {
        const [r0, y0] = outline[Math.max(0, k - 1)] as [number, number];
        const [r1, y1] = outline[Math.min(steps, k + 1)] as [number, number];
        return unit([y1 - y0, -(r1 - r0), 0]);
      });
      net(around, steps, (i, k) => {
        const angle = -(from + (i / around) * share) * Math.PI * 2;
        const [r, y] = outline[k] as [number, number];
        const slope = slopes[k] as V3;
        put([x + Math.cos(angle) * r, y, z + Math.sin(angle) * r], unit([slope[0] * Math.cos(angle), slope[1], slope[0] * Math.sin(angle)]), paint, i / around, k / steps);
      });
    },
    async lit(light: Pick<Light, "at">, rest: () => Promise<void> | null): Promise<BufferGeometry> {
      const many = count();
      const colour = new Float32Array(many * 3);
      for (let i = 0; i < many; i += 1) {
        const at = i * 3;
        const [r, g, b] = light.at(positions[at] as number, positions[at + 1] as number, positions[at + 2] as number, normals[at] as number, normals[at + 1] as number, normals[at + 2] as number);
        colour[at] = (colours[at] as number) * r;
        colour[at + 1] = (colours[at + 1] as number) * g;
        colour[at + 2] = (colours[at + 2] as number) * b;
        if (i % 64 === 0) await rest();
      }
      return new BufferGeometry()
        .setIndex(new BufferAttribute(many > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1))
        .setAttribute("position", new Float32BufferAttribute(positions, 3))
        .setAttribute("color", new BufferAttribute(colour, 3))
        .setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    },
  };
  return mould;
}
export type Mould = ReturnType<typeof createMould>;
