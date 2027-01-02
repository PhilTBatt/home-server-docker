import type { Field } from "./carve.js";

export type Skin = { positions: Float32Array; indices: Uint32Array };

export function blurred(field: Field, rounds = 1): Field {
  const { nx, ny, nz } = field;
  let value = field.value;
  for (let r = 0; r < rounds; r += 1) {
    for (const [s, n] of [[1, nx], [nx, ny], [nx * ny, nz]]) {
      const next = value.slice();
      const from = s === nx * ny ? 2 : 1;
      for (let i = 0; i < value.length; i += 1) {
        const c = Math.floor(i / s) % n;
        if (c < from || c >= n - 1) continue;
        next[i] = value[i] * 0.5 + (value[i - s] + value[i + s]) * 0.25;
      }
      value = next;
    }
  }
  return { ...field, value };
}

export function skinOf(field: Field): Skin {
  const { nx, ny, nz, value, step } = field;
  const corner = new Int32Array(nx * ny * nz).fill(-1);
  const spots: number[] = [];
  const sx = [1, nx, nx * ny];
  for (let k = 0; k < nz - 1; k += 1) {
    for (let j = 0; j < ny - 1; j += 1) {
      for (let i = 0; i < nx - 1; i += 1) {
        const at = (k * ny + j) * nx + i;
        let inside = 0;
        for (let c = 0; c < 8; c += 1) if (value[at + (c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * nx * ny] > 0) inside += 1;
        if (inside === 0 || inside === 8) continue;
        let n = 0;
        let x = 0;
        let y = 0;
        let z = 0;
        for (let a = 0; a < 3; a += 1) {
          for (let c = 0; c < 8; c += 1) {
            if ((c >> a) & 1) continue;
            const p = at + (c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * nx * ny;
            const u = value[p];
            const v = value[p + sx[a]];
            if (u > 0 === v > 0) continue;
            const t = u / (u - v);
            n += 1;
            x += (c & 1) + (a === 0 ? t : 0);
            y += ((c >> 1) & 1) + (a === 1 ? t : 0);
            z += (c >> 2) + (a === 2 ? t : 0);
          }
        }
        corner[at] = spots.length / 3;
        spots.push(field.x + (i + x / n) * step, field.y + (j + y / n) * step, field.z + (k + z / n) * step);
      }
    }
  }
  const faces: number[] = [];
  for (let k = 0; k < nz - 1; k += 1) {
    for (let j = 0; j < ny - 1; j += 1) {
      for (let i = 0; i < nx - 1; i += 1) {
        const at = (k * ny + j) * nx + i;
        for (let a = 0; a < 3; a += 1) {
          const b = (a + 1) % 3;
          const c = (a + 2) % 3;
          const where = [i, j, k];
          if (where[b] === 0 || where[c] === 0) continue;
          const u = value[at] > 0;
          if (u === value[at + sx[a]] > 0) continue;
          const p = corner[at];
          const q = corner[at - sx[b]];
          const r = corner[at - sx[b] - sx[c]];
          const s = corner[at - sx[c]];
          if (p < 0 || q < 0 || r < 0 || s < 0) continue;
          if (u) faces.push(p, q, r, p, r, s);
          else faces.push(p, r, q, p, s, r);
        }
      }
    }
  }
  return { positions: Float32Array.from(spots), indices: Uint32Array.from(faces) };
}

export function evened(skin: Skin, rounds: number): Skin {
  const { indices } = skin;
  let positions = skin.positions;
  const n = positions.length / 3;
  for (let round = 0; round < rounds; round += 1) {
    for (const by of [0.5, -0.53]) {
      const sum = new Float32Array(n * 3);
      const count = new Uint16Array(n);
      for (let t = 0; t < indices.length; t += 3) {
        for (let e = 0; e < 3; e += 1) {
          const a = indices[t + e];
          const b = indices[t + ((e + 1) % 3)];
          count[a] += 1;
          for (let c = 0; c < 3; c += 1) sum[a * 3 + c] += positions[b * 3 + c];
        }
      }
      const next = positions.slice();
      for (let v = 0; v < n; v += 1) {
        if (count[v] === 0) continue;
        for (let c = 0; c < 3; c += 1) next[v * 3 + c] += by * (sum[v * 3 + c] / count[v] - positions[v * 3 + c]);
      }
      positions = next;
    }
  }
  return { positions, indices };
}
