// @ts-check
import { noiseFrom } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {{ size: number, row: number, light: Float32Array, dipX: Float32Array, dipY: Float32Array }} MoonFace */
/** @typedef {{ lit: number, tilt: number, face: number, middleLat?: number, middleLon?: number }} MoonLook */

const radians = Math.PI / 180;
export const faceSize = 512;
export const rowsAtOnce = 24;
const mostKept = 24;

/** @type {[number, number, number, number, number][]} */
const seas = [[-18, 34, 19, 16, 1], [18, 27, 11, 10, 1], [30, 8, 14, 11, 1.05], [59, 17, 8, 6, 1.1], [52, -6, 9, 13, 0.9], [34, -15, 6, 6, 0.9], [-15, -20, 13, 10, 0.85], [-39, -24, 7, 7, 1], [-56, 12, 16, 28, 0.95], [-24, -9, 10, 7, 0.85], [4, 58, 30, 3, 0.4], [3, 13, 6, 5, 0.7], [-32, 8, 14, 10, 0.7]];
/** @type {[number, number, number, number][]} */
const rays = [[-11, -43, 0.5, 1], [-20, 10, 0.24, 0.7], [-38, 8, 0.16, 0.6], [-47, 24, 0.07, 1], [37, -3, 0.05, 0.6]];

const specks = Float32Array.from({ length: 65536 }, noiseFrom(77));

/** @param {number} u @param {number} v */
function smooth(u, v) {
  const i = Math.floor(u), j = Math.floor(v);
  const f = u - i, h = v - j;
  const p = f * f * (3 - 2 * f), z = h * h * (3 - 2 * h);
  const row = (j & 255) << 8, next = ((j + 1) & 255) << 8;
  const near = i & 255, far = (i + 1) & 255;
  return (specks[row + near] * (1 - p) + specks[row + far] * p) * (1 - z) + (specks[next + near] * (1 - p) + specks[next + far] * p) * z;
}

/** @param {number} u @param {number} v */
function rough(u, v) {
  return smooth(u, v) * 0.5 + smooth(u * 2.1, v * 2.1) * 0.27 + smooth(u * 4.3, v * 4.3) * 0.15 + smooth(u * 9, v * 9) * 0.08;
}

/** @param {number} lon @param {number} lat @returns {[number, number, number]} */
function onMoon(lon, lat) {
  return [Math.cos(lat * radians) * Math.sin(lon * radians), Math.sin(lat * radians), Math.cos(lat * radians) * Math.cos(lon * radians)];
}

const craters = (() => {
  const roll = noiseFrom(77);
  return Array.from({ length: 150 }, () => {
    const lat = Math.asin(roll() * 1.8 - 0.9) / radians;
    const lon = ((roll() - 0.5) * 2.8) / radians;
    return { at: onMoon(lon, lat), r: 0.012 + roll() * roll() * 0.05 };
  });
})();
const bright = rays.map(([lon, lat, reach, depth]) => ({ at: onMoon(lon, lat), reach, depth, near: reach * 2.6 >= Math.PI ? -2 : Math.cos(reach * 2.6) }));
const across = seas.map(([, y]) => Math.cos(y * radians));

/** @param {number} lon @param {number} lat @returns {number} */
export function seaAt(lon, lat) {
  const o = lon * radians, l = lat * radians;
  let wobble = NaN;
  let sea = 0;
  for (let i = 0; i < seas.length; i++) {
    const [x, y, w, h, depth] = seas[i];
    const u = ((lon - x) * across[i]) / w;
    const v = (lat - y) / h;
    if (u * u + v * v > 4) continue;
    if (Number.isNaN(wobble)) wobble = (rough(o * 4 + 9, l * 4 + 3) - 0.5) * 1.1 * 0.9 + (rough(o * 14 + 3, l * 14) - 0.5) * 0.35;
    const e = Math.sqrt(u * u + v * v) + wobble;
    if (e >= 1.2) continue;
    const z = Math.min(1, (1.2 - e) / 0.55);
    sea = 1 - (1 - sea) * (1 - depth * 0.82 * z * z * (3 - 2 * z));
  }
  return sea;
}

/** @param {number} size @returns {MoonFace} */
export function newFace(size) {
  return { size, row: 0, light: new Float32Array(size * size), dipX: new Float32Array(size * size), dipY: new Float32Array(size * size) };
}

/** @param {MoonFace} face @param {number} middleLat @param {number} middleLon @param {number} rows @returns {boolean} */
export function workFace(face, middleLat, middleLon, rows) {
  const n = face.size;
  const until = Math.min(n, face.row + rows);
  const [cb, sb] = [Math.cos(middleLat * radians), Math.sin(middleLat * radians)];
  const [cl, sl] = [Math.cos(middleLon * radians), Math.sin(middleLon * radians)];
  const seen = craters.map(({ at: [X, Y, Z], r }) => {
    const back = X * sl + Z * cl;
    return { at: [X, Y, Z], r, reach: r * 1.25, x: X * cl - Z * sl, y: Y * cb - back * sb };
  });
  for (let j = face.row; j < until; j++) {
    const y = 1 - ((j + 0.5) / n) * 2;
    const close = seen.filter((one) => Math.abs(one.y - y) <= one.reach);
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * 2 - 1;
      const far = x * x + y * y;
      if (far > 1) continue;
      const z = Math.sqrt(1 - far);
      const Y = y * cb + z * sb;
      const back = z * cb - y * sb;
      const X = x * cl + back * sl;
      const Z = back * cl - x * sl;
      const la = Math.asin(Math.max(-1, Math.min(1, Y)));
      const lo = Math.atan2(X, Z);
      const sea = seaAt(lo / radians, la / radians);
      let light = 0.8 + (rough(lo * 11, la * 11) - 0.5) * 0.3;
      if (sea > 0) light -= sea * (0.27 + 0.16 * (rough(lo * 7 + 4, la * 7) - 0.5));
      for (const { at, reach, depth, near } of bright) {
        const facing = at[0] * X + at[1] * Y + at[2] * Z;
        if (facing < near) continue;
        const c = Math.acos(Math.max(-1, Math.min(1, facing)));
        if (c >= reach * 2.6) continue;
        const streak = Math.pow(smooth(Math.atan2(Y - at[1], X - at[0]) * 5 + 20 * at[0], 3), 2) * 1.6;
        light += depth * (0.26 * Math.exp((-c / reach) * 2.2) * (0.35 + streak) + (c < 0.05 ? 0.1 : 0));
      }
      const o = j * n + i;
      for (const one of close) {
        if (Math.abs(one.x - x) > one.reach) continue;
        const { at, r } = one;
        const dx = X - at[0], dy = Y - at[1], dz = Z - at[2];
        const off = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (off >= one.reach) continue;
        const f = off / r;
        if (f < 0.86) {
          light -= 0.05;
          face.dipX[o] += (dx / r) * 0.3;
          face.dipY[o] += (dy / r) * 0.3;
        } else light += 0.05 * (1 - Math.abs(f - 1) * 4);
      }
      face.light[o] = light;
    }
  }
  face.row = until;
  return until >= n;
}

/** @param {number} lit @param {number} angle @returns {[number, number, number]} */
export function sunFrom(lit, angle) {
  const phase = Math.acos(Math.max(-1, Math.min(1, 2 * lit - 1)));
  return [Math.sin(phase) * Math.sin(angle * radians), Math.sin(phase) * Math.cos(angle * radians), Math.cos(phase)];
}

/** @param {MoonFace} face @param {[number, number, number]} sun @param {Uint8ClampedArray} out */
export function shadeFace(face, sun, out) {
  const n = face.size;
  const earthshine = 0.045 * (1 - sun[2]);
  for (let j = 0; j < n; j++) {
    const y = 1 - ((j + 0.5) / n) * 2;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * 2 - 1;
      const far = x * x + y * y;
      if (far > 1) continue;
      const o = j * n + i;
      const z = Math.sqrt(1 - far);
      const facing = x * sun[0] + y * sun[1] + z * sun[2];
      const dip = (face.dipX[o] * sun[0] + face.dipY[o] * sun[1]) * 0.6 * (1 - Math.min(1, facing * 1.4));
      const day = Math.max(0, Math.min(1, facing * 3.4 + 0.05 - dip));
      const v = Math.max(0.02 + face.light[o] * earthshine, face.light[o] * Math.pow(day, 0.7) * (0.86 + 0.14 * z));
      out[o * 4] = 246 * v;
      out[o * 4 + 1] = 243 * v;
      out[o * 4 + 2] = 238 * v + 6;
      out[o * 4 + 3] = 255 * Math.min(1, ((1 - Math.sqrt(far)) * n) / 2.4);
    }
  }
}

/** @type {WeakMap<Pen, { faces: Map<string, MoonFace>, shaded: Map<string, HTMLCanvasElement> }>} */
const drawn = new WeakMap();

/** @param {Pen} pen */
function keptFor(pen) {
  const had = drawn.get(pen);
  if (had !== undefined) return had;
  const made = { faces: new Map(), shaded: new Map() };
  drawn.set(pen, made);
  return made;
}

/** @template T @param {Map<string, T>} map @param {string} key @param {T} value @param {number} most */
function keepIn(map, key, value, most) {
  map.set(key, value);
  while (map.size > most) map.delete(/** @type {string} */ (map.keys().next().value));
}

/** @param {Pen} pen @param {MoonLook} moon @param {number} [rows] @returns {HTMLCanvasElement | null} */
export function moonPicture(pen, moon, rows = rowsAtOnce) {
  const kept = keptFor(pen);
  const middle = `${moon.middleLat ?? 0} ${moon.middleLon ?? 0}`;
  let face = kept.faces.get(middle);
  if (face === undefined) {
    face = newFace(faceSize);
    keepIn(kept.faces, middle, face, 2);
  }
  if (face.row < face.size) {
    workFace(face, moon.middleLat ?? 0, moon.middleLon ?? 0, rows);
    if (face.row < face.size) return null;
  }
  const lit = Math.round(moon.lit * 200) / 200;
  const angle = Math.round((moon.tilt - moon.face) / 2) * 2;
  const key = `${middle} ${lit} ${lit === 1 ? 0 : (angle + 720) % 360}`;
  const had = kept.shaded.get(key);
  if (had !== undefined) return had;
  const canvas = pen.makeCanvas(face.size, face.size);
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  const image = context.createImageData(face.size, face.size);
  shadeFace(face, sunFrom(lit, angle), image.data);
  context.putImageData(image, 0, 0);
  keepIn(kept.shaded, key, canvas, mostKept);
  return canvas;
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} r @param {MoonLook} moon @param {number} a @param {number} [rows] */
export function drawMoon(pen, x, y, r, moon, a, rows = rowsAtOnce) {
  if (a <= 0.004) return;
  if (pen.bare) {
    pen.arc(x, y, r, 0, Math.PI * 2, "slab", 2, a);
    return;
  }
  const picture = moonPicture(pen, moon, rows);
  if (picture === null) {
    if (rows > 0) pen.again();
    pen.arc(x, y, r - 1, 0, Math.PI * 2, "#D9DDF5", 2, a * 0.5);
    return;
  }
  const k = pen.k;
  k.save();
  k.translate(x, y);
  k.rotate(moon.face * radians);
  k.globalAlpha = Math.min(1, a);
  k.imageSmoothingQuality = "high";
  k.drawImage(picture, -r, -r, r * 2, r * 2);
  k.restore();
}

/** @param {MoonLook} moon @returns {boolean} */
export function isMoon(moon) {
  return typeof moon === "object" && moon !== null && [moon.lit, moon.tilt, moon.face].every((one) => typeof one === "number" && Number.isFinite(one)) && moon.lit >= 0 && moon.lit <= 1;
}
