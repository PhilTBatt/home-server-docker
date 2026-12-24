export type Mat = number[];
export type V3 = [number, number, number];

export const identity: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function multiply(a: Mat, b: Mat): Mat {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col += 1) for (let row = 0; row < 4; row += 1) for (let k = 0; k < 4; k += 1) out[col * 4 + row] = (out[col * 4 + row] as number) + (a[k * 4 + row] as number) * (b[col * 4 + k] as number);
  return out;
}

export function translation(v: V3): Mat {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0], v[1], v[2], 1];
}

export function rotation(axis: "x" | "y" | "z", degrees: number): Mat {
  const c = Math.cos((degrees * Math.PI) / 180);
  const s = Math.sin((degrees * Math.PI) / 180);
  if (axis === "x") return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
  if (axis === "y") return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

export function turned(turn: V3): Mat {
  return multiply(rotation("z", turn[2]), multiply(rotation("y", turn[1]), rotation("x", turn[0])));
}

export function placed(at: V3, turn: V3): Mat {
  return multiply(translation(at), turned(turn));
}

export function about(point: V3, axis: "x" | "y" | "z", degrees: number): Mat {
  return multiply(translation(point), multiply(rotation(axis, degrees), translation([-point[0], -point[1], -point[2]])));
}

export function along(axis: "x" | "y" | "z", distance: number): Mat {
  return translation(axis === "x" ? [distance, 0, 0] : axis === "y" ? [0, distance, 0] : [0, 0, distance]);
}

export function apply(m: Mat, p: V3): V3 {
  return [
    (m[0] as number) * p[0] + (m[4] as number) * p[1] + (m[8] as number) * p[2] + (m[12] as number),
    (m[1] as number) * p[0] + (m[5] as number) * p[1] + (m[9] as number) * p[2] + (m[13] as number),
    (m[2] as number) * p[0] + (m[6] as number) * p[1] + (m[10] as number) * p[2] + (m[14] as number),
  ];
}

export function direction(m: Mat, d: V3): V3 {
  return [(m[0] as number) * d[0] + (m[4] as number) * d[1] + (m[8] as number) * d[2], (m[1] as number) * d[0] + (m[5] as number) * d[1] + (m[9] as number) * d[2], (m[2] as number) * d[0] + (m[6] as number) * d[1] + (m[10] as number) * d[2]];
}

export function rigidInverse(m: Mat): Mat {
  const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1] as Mat;
  const t = direction(r, [-(m[12] as number), -(m[13] as number), -(m[14] as number)]);
  r[12] = t[0];
  r[13] = t[1];
  r[14] = t[2];
  return r;
}

export function boxOf(m: Mat, min: V3, max: V3): { min: V3; max: V3 } {
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let corner = 0; corner < 8; corner += 1) {
    const p = apply(m, [corner & 1 ? max[0] : min[0], corner & 2 ? max[1] : min[1], corner & 4 ? max[2] : min[2]]);
    for (let k = 0; k < 3; k += 1) {
      lo[k] = Math.min(lo[k] as number, p[k] as number);
      hi[k] = Math.max(hi[k] as number, p[k] as number);
    }
  }
  return { min: lo, max: hi };
}
