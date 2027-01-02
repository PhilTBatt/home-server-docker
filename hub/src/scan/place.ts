import { flatFit, onPicture, solve, times, turnBy } from "./sums.js";
import type { Corner, Lens, Place, Seen, View } from "./types.js";

export function startingLens(seen: readonly Seen[], camera: number): Lens | null {
  const mine = seen.filter((one) => one.camera === camera);
  if (mine.length === 0) return null;
  const { width, height } = mine[0];
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const guesses: { value: number; weight: number }[] = [];
  for (const one of mine) {
    const h = flatFit(one.corners.map((c) => ({ ...c, x: c.x - cx, y: c.y - cy })));
    if (h === null) continue;
    const top = -(h[0] * h[1] + h[3] * h[4]);
    const under = h[6] * h[7];
    const top2 = -(h[0] * h[0] + h[3] * h[3] - h[1] * h[1] - h[4] * h[4]);
    const under2 = h[6] * h[6] - h[7] * h[7];
    const square = (top * under + top2 * under2) / (under * under + under2 * under2);
    if (square > (Math.max(width, height) * 0.4) ** 2 && square < (Math.max(width, height) * 4) ** 2) guesses.push({ value: Math.sqrt(square), weight: Math.hypot(h[6], h[7]) });
  }
  guesses.sort((a, b) => a.value - b.value);
  const half = guesses.reduce((sum, g) => sum + g.weight, 0) / 2;
  let past = 0;
  let f = Math.max(width, height) * 0.9;
  for (const guess of guesses) {
    past += guess.weight;
    if (past >= half) {
      f = guess.value;
      break;
    }
  }
  return { f, cx, cy, k1: 0, k2: 0 };
}

export function placeFrom(corners: readonly Corner[], lens: Lens): Place | null {
  const h = flatFit(corners.map((c) => ({ ...c, x: (c.x - lens.cx) / lens.f, y: (c.y - lens.cy) / lens.f })));
  if (h === null) return null;
  const size = (Math.hypot(h[0], h[3], h[6]) + Math.hypot(h[1], h[4], h[7])) / 2;
  const s = (h[8] > 0 ? 1 : -1) / size;
  const a = [h[0] * s, h[3] * s, h[6] * s];
  let b = [h[1] * s, h[4] * s, h[7] * s];
  const la = Math.hypot(a[0], a[1], a[2]);
  for (let i = 0; i < 3; i += 1) a[i] /= la;
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  b = b.map((v, i) => v - dot * a[i]);
  const lb = Math.hypot(b[0], b[1], b[2]);
  b = b.map((v) => v / lb);
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return { turn: [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]], move: [h[2] * s, h[5] * s, h[8] * s] };
}

const own = 4;

function errorOf(seen: readonly Seen[], lenses: readonly Lens[], places: readonly (Place | null)[], soft: number): number {
  let sum = 0;
  seen.forEach((one, v) => {
    const place = places[v];
    if (place === null) return;
    for (const c of one.corners) {
      const p = onPicture(lenses[one.camera], place, c.X, c.Y, 0);
      const e = p === null ? 100 : Math.hypot(p.x - c.x, p.y - c.y);
      sum += e <= soft ? e * e : 2 * soft * e - soft * soft;
    }
  });
  return sum;
}

function moved(place: Place, d: readonly number[]): Place {
  return { turn: times(turnBy([d[0], d[1], d[2]]), place.turn), move: [place.move[0] + d[3], place.move[1] + d[4], place.move[2] + d[5]] };
}

const bent = (lens: Lens, d: readonly number[]): Lens => ({ ...lens, f: lens.f * (1 + d[0]), k1: lens.k1 + d[1], cx: lens.cx + d[2] * lens.f, cy: lens.cy + d[3] * lens.f });

export function placeAll(seen: readonly Seen[], given?: readonly (Lens | null)[]): { views: (View | null)[]; lenses: Lens[] } {
  const cameras = seen.reduce((most, one) => Math.max(most, one.camera + 1), 0);
  let lenses: Lens[] = [];
  for (let c = 0; c < cameras; c += 1) lenses.push(given?.[c] ?? startingLens(seen, c) ?? { f: 1000, cx: 0, cy: 0, k1: 0, k2: 0 });
  let places = seen.map((one) => placeFrom(one.corners, lenses[one.camera]));
  const soft = 0.6;
  let error = errorOf(seen, lenses, places, soft);
  let damp = 1e-3;
  const fixed = lenses.map((_, c) => {
    const n = seen.filter((one) => one.camera === c).length;
    return given?.[c] ? own : n < 3 ? 4 : 0;
  });
  for (let round = 0; round < 60; round += 1) {
    const nC = cameras * own;
    const big = new Float64Array(nC * nC);
    const right = new Float64Array(nC);
    const parts: { v: number; h: Float64Array; w: Float64Array; g: Float64Array }[] = [];
    seen.forEach((one, v) => {
      const place = places[v];
      if (place === null) return;
      const lens = lenses[one.camera];
      const h = new Float64Array(36);
      const w = new Float64Array(6 * own);
      const g = new Float64Array(6);
      const jp = new Float64Array(12);
      const jc = new Float64Array(2 * own);
      const base = one.camera * own;
      const { turn: r, move: t } = place;
      for (const c of one.corners) {
        const qx = r[0] * c.X + r[1] * c.Y;
        const qy = r[3] * c.X + r[4] * c.Y;
        const qz = r[6] * c.X + r[7] * c.Y;
        const z = qz + t[2];
        if (z < 1e-6) continue;
        const x = (qx + t[0]) / z;
        const y = (qy + t[1]) / z;
        const q = x * x + y * y;
        const bend = 1 + q * (lens.k1 + q * lens.k2);
        const slope = 2 * (lens.k1 + 2 * q * lens.k2);
        const ex = lens.f * x * bend + lens.cx - c.x;
        const ey = lens.f * y * bend + lens.cy - c.y;
        const e = Math.hypot(ex, ey);
        const weight = e <= soft ? 1 : soft / e;
        const ux = lens.f * (bend + slope * x * x);
        const uy = lens.f * slope * x * y;
        const vy = lens.f * (bend + slope * y * y);
        const dx = [1 / z, 0, -x / z];
        const dy = [0, 1 / z, -y / z];
        const ju = dx.map((_, i) => ux * dx[i] + uy * dy[i]);
        const jv = dx.map((_, i) => uy * dx[i] + vy * dy[i]);
        [ju, jv].forEach((j, k) => {
          jp[k * 6] = -j[1] * qz + j[2] * qy;
          jp[k * 6 + 1] = j[0] * qz - j[2] * qx;
          jp[k * 6 + 2] = -j[0] * qy + j[1] * qx;
          jp[k * 6 + 3] = j[0];
          jp[k * 6 + 4] = j[1];
          jp[k * 6 + 5] = j[2];
        });
        jc[0] = lens.f * x * bend;
        jc[own] = lens.f * y * bend;
        jc[1] = lens.f * x * q;
        jc[own + 1] = lens.f * y * q;
        jc[2] = lens.f;
        jc[own + 2] = 0;
        jc[3] = 0;
        jc[own + 3] = lens.f;
        for (let k = 0; k < 2; k += 1) {
          const err = (k === 0 ? ex : ey) * weight;
          for (let i = 0; i < 6; i += 1) {
            g[i] -= jp[k * 6 + i] * err;
            for (let j = 0; j < 6; j += 1) h[i * 6 + j] += weight * jp[k * 6 + i] * jp[k * 6 + j];
            for (let j = 0; j < own; j += 1) w[i * own + j] += weight * jp[k * 6 + i] * jc[k * own + j];
          }
          for (let i = 0; i < own; i += 1) {
            right[base + i] -= jc[k * own + i] * err;
            for (let j = 0; j < own; j += 1) big[(base + i) * nC + base + j] += weight * jc[k * own + i] * jc[k * own + j];
          }
        }
      }
      for (let i = 0; i < 6; i += 1) h[i * 6 + i] *= 1 + damp;
      parts.push({ v, h, w, g });
    });
    for (let c = 0; c < cameras; c += 1) {
      const lens = lenses[c];
      const pull = [2, 400, 40_000, 40_000];
      const now = [0, lens.k1, (lens.cx - (lensMiddle(seen, c).x)) / lens.f, (lens.cy - lensMiddle(seen, c).y) / lens.f];
      for (let i = 0; i < own; i += 1) {
        const k = c * own + i;
        big[k * nC + k] += pull[i];
        right[k] -= pull[i] * now[i];
        big[k * nC + k] *= 1 + damp;
        if (i >= own - fixed[c]) big[k * nC + k] += 1e15;
      }
    }
    for (const part of parts) {
      const base = seen[part.v].camera * own;
      const solved: Float64Array[] = [];
      let fine = true;
      for (let j = 0; j < own; j += 1) {
        const col = Float64Array.from({ length: 6 }, (_, i) => part.w[i * own + j]);
        fine = solve(part.h.slice(), col, 6) && fine;
        solved.push(col);
      }
      if (!fine) continue;
      for (let i = 0; i < own; i += 1) {
        for (let k = 0; k < 6; k += 1) right[base + i] -= solved[i][k] * part.g[k];
        for (let j = 0; j < own; j += 1) for (let k = 0; k < 6; k += 1) big[(base + i) * nC + base + j] -= part.w[k * own + i] * solved[j][k];
      }
    }
    if (!solve(big, right, nC)) {
      damp *= 10;
      if (damp > 1e8) break;
      continue;
    }
    const nextLenses = lenses.map((lens, c) => bent(lens, [...right.subarray(c * own, c * own + own)]));
    const nextPlaces = places.slice();
    for (const part of parts) {
      const base = seen[part.v].camera * own;
      const g = part.g.slice();
      for (let i = 0; i < 6; i += 1) for (let j = 0; j < own; j += 1) g[i] -= part.w[i * own + j] * right[base + j];
      if (solve(part.h.slice(), g, 6)) nextPlaces[part.v] = moved(places[part.v] as Place, [...g]);
    }
    const now = errorOf(seen, nextLenses, nextPlaces, soft);
    if (now < error) {
      const gain = (error - now) / error;
      lenses = nextLenses;
      places = nextPlaces;
      error = now;
      damp = Math.max(1e-9, damp / 5);
      if (gain < 1e-7) break;
    } else {
      damp *= 8;
      if (damp > 1e8) break;
    }
  }
  const views = seen.map((one, v): View | null => {
    const place = places[v];
    if (place === null) return null;
    const lens = lenses[one.camera];
    const errors = one.corners.map((c) => {
      const p = onPicture(lens, place, c.X, c.Y, 0);
      return p === null ? 100 : Math.hypot(p.x - c.x, p.y - c.y);
    });
    errors.sort((a, b) => a - b);
    return { camera: one.camera, lens, place, error: errors[errors.length >> 1] };
  });
  return { views, lenses };
}

function lensMiddle(seen: readonly Seen[], camera: number): { x: number; y: number } {
  const one = seen.find((s) => s.camera === camera);
  return one === undefined ? { x: 0, y: 0 } : { x: (one.width - 1) / 2, y: (one.height - 1) / 2 };
}
