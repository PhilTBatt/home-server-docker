// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";
import { drawMoon, isMoon } from "./wall-look-moon.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {{ x: number, y: number }} Seen */
/** @typedef {{ facing: number, reach: number, foot: number }} View */
/** @typedef {[number, number, number, number]} Box */

const radians = Math.PI / 180;
export const middle = 1262;
const left = 704;
const right = 1820;
const top = 184;
const foot = 806;
const tints = ["#CFE0FF", "#EEF2FF", "#FFF6E6", "#FFFFFF", "#FFDDB0"];
/** @type {[string, number][]} */
const ways = [["N", 0], ["NE", 45], ["E", 90], ["SE", 135], ["S", 180], ["SW", 225], ["W", 270], ["NW", 315]];

/** @param {number} from @param {number} to @returns {number} */
export function turned(from, to) {
  return ((to - from + 540) % 360) - 180;
}

/** @param {View} view @param {number} az @param {number} alt @returns {Seen | null} */
export function place(view, az, alt) {
  const across = turned(view.facing, az) * radians;
  const up = alt * radians;
  const depth = 1 + Math.cos(up) * Math.cos(across);
  if (depth < 0.12) return null;
  return { x: middle + (view.reach * Math.cos(up) * Math.sin(across)) / depth, y: view.foot - (view.reach * Math.sin(up)) / depth };
}

/** @param {{ facing: number, alt?: number, path?: [number, number][], lines?: number[][] }} wanted @returns {View} */
export function viewFor(wanted) {
  if (wanted.path !== undefined && wanted.path.length > 1) {
    const flat = { facing: wanted.facing, reach: 1, foot: 0 };
    const spots = wanted.path.map(([az, alt]) => place(flat, az, alt)).filter((one) => one !== null);
    const wide = Math.max(0.3, ...spots.map((one) => Math.abs(one.x - middle)));
    const tall = Math.max(0.3, ...spots.map((one) => -one.y));
    return { facing: wanted.facing, reach: Math.min(980, 500 / wide, (foot - top - 60) / tall), foot };
  }
  if (wanted.lines !== undefined && wanted.lines.length > 0) {
    const [x, y, X, Y] = around(linesOn({ facing: wanted.facing, reach: 1, foot: 0 }, { lines: wanted.lines }));
    const reach = Math.min(1250, 620 / Math.max(0.05, X - x), 400 / Math.max(0.05, Y - y));
    return { facing: wanted.facing, reach, foot: Math.max(foot, 430 - ((y + Y) / 2) * reach) };
  }
  const view = { facing: wanted.facing, reach: 940, foot };
  const spot = place(view, wanted.facing, wanted.alt ?? 40);
  const lift = spot === null ? 0 : Math.max(0, 440 - spot.y);
  return { ...view, foot: foot + lift };
}

/** @param {Seen | null} spot @param {number} [edge] @returns {spot is Seen} */
export function inside(spot, edge = 0) {
  return spot !== null && spot.x >= left + edge && spot.x <= right - edge && spot.y >= top + edge && spot.y <= foot - edge;
}

/** @param {Box} a @param {Box} b */
const crosses = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** @param {Box[]} taken @param {Box[]} tries @returns {Box | null} */
export function freeSpot(taken, tries) {
  return tries.find((one) => one[0] >= left && one[2] <= right && one[1] >= top && one[3] <= foot - 36 && !taken.some((other) => crosses(one, other))) ?? null;
}

/** @param {number} x @param {number} y @param {number} w @param {number} h @returns {Box} */
const about = (x, y, w, h) => [x - w / 2, y - h / 2, x + w / 2, y + h / 2];

/** @param {number[][]} line @param {number} passes @returns {number[][]} */
export function smoothed(line, passes) {
  let now = line;
  for (let q = 0; q < passes; q++) now = now.map((one, i) => (i === 0 || i === now.length - 1 ? one : [0, 1].map((n) => (now[i - 1][n] + one[n] * 2 + now[i + 1][n]) / 4)));
  return now;
}

/** @param {number[][]} segments @returns {number} */
export function shareInside(segments) {
  return segments.length === 0 ? 0 : segments.filter(([x, y, X, Y]) => inside({ x, y }) && inside({ x: X, y: Y })).length / segments.length;
}

/** @param {Pen} pen @param {View} view @param {number[][]} list @param {number} t @param {number} a */
function stars(pen, view, list, t, a) {
  const k = pen.k;
  list.forEach(([az, alt, mag, tint], i) => {
    const spot = place(view, az, alt);
    if (spot === null || spot.x < 0 || spot.x > 1918 || spot.y < 146 || spot.y > 900) return;
    const size = Math.max(2, 5.6 - mag * 0.9);
    k.globalAlpha = Math.min(1, a * (1 - mag * 0.13) * (0.86 + 0.14 * Math.sin(t * 0.9 + i * 1.7)));
    k.fillStyle = tints[tint] ?? lookTheme.ink;
    k.beginPath();
    k.arc(spot.x, spot.y, size / 2, 0, Math.PI * 2);
    k.fill();
  });
  k.globalAlpha = 1;
}

/** @param {Pen} pen @param {View} view @param {number} a */
function ground(pen, view, a) {
  const base = view.foot;
  if (base < 1080) {
    /** @type {number[][]} */
    const roofs = [];
    for (let x = 0; x <= 1920; x += 20) {
      const n = Math.floor(x / 20) + 60;
      const y = base - (pen.u[n] > 0.55 ? pen.v[n] * 56 : 10) - 22 * Math.sin(x / 210);
      roofs.push([x, y], [x + 20, y]);
    }
    if (!pen.bare) pen.area([[0, 1080], ...roofs, [1920, 1080]], "#070810", a);
    pen.line(roofs, "civic", 1.8, a * 0.5);
    if (pen.bare) return;
    const k = pen.k;
    k.fillStyle = "#FFD98A";
    for (let q = 0; q < 80; q++) {
      const y = base + 14 + pen.v[q + 200] * 66;
      if (y > 1076) continue;
      k.globalAlpha = a * 0.8;
      k.fillRect(pen.u[q + 200] * 1900, y, 4, 5);
    }
    k.globalAlpha = 1;
  }
  for (const [name, az] of ways) {
    const across = turned(view.facing, az);
    if (Math.abs(across) > 100) continue;
    const spot = place(view, az, 0);
    if (spot !== null && spot.x > left + 24 && spot.x < right - 24) pen.text(name, spot.x, Math.max(880, Math.min(884, base + 80)), 36, lookTheme.soft, a, "center", 700);
  }
}

/** @param {Pen} pen @param {number[][]} segments @param {string} c @param {number} w @param {number} a @param {number | ((x: number, y: number) => number)} lamps @param {number} seed */
function strokes(pen, segments, c, w, a, lamps, seed) {
  const seen = new Set();
  segments.forEach(([x, y, X, Y], i) => {
    pen.line([[x, y], [X, Y]], c, w, a * (1 - ease(pen.scatter * 1.5)));
    if (pen.scatter > 0.02) pen.grain([[x - 3, y - 3], [X - 3, Y - 3], [X + 3, Y + 3], [x + 3, y + 3]], c, seed + i * 97, Math.hypot(X - x, Y - y) * 0.7, pen.scatter);
    for (const [u, v] of [[x, y], [X, Y]]) {
      const key = `${Math.round(u)} ${Math.round(v)}`;
      const r = seen.has(key) ? 0 : typeof lamps === "number" ? lamps : lamps(u, v);
      if (r > 0) pen.lamp(u, v, r, "#FFFFFF", a);
      seen.add(key);
    }
  });
}

/** @param {View} view @param {{ lines: number[][] }} figure @returns {number[][]} */
export function linesOn(view, figure) {
  return figure.lines.flatMap(([az, alt, AZ, ALT]) => {
    const from = place(view, az, alt), to = place(view, AZ, ALT);
    return from === null || to === null ? [] : [[from.x, from.y, to.x, to.y]];
  });
}

/** @param {number[][]} segments @returns {Box} */
export function around(segments) {
  const xs = segments.flatMap((one) => [one[0], one[2]]);
  const ys = segments.flatMap((one) => [one[1], one[3]]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function sky(pen, f, draw) {
  const { t, a } = f;
  const main = draw.figures.find((/** @type {any} */ one) => one.id === draw.main);
  const planet = draw.planets.find((/** @type {any} */ one) => one.name === draw.planet);
  const wanted = draw.pass !== undefined ? { facing: draw.facing, path: draw.pass.path } : { facing: draw.facing, alt: planet?.alt, lines: main?.lines };
  const view = viewFor(wanted);
  /** @type {Box[]} */
  const taken = [];
  /** @type {(() => void)[]} */
  const words = [];
  /** @param {string} said @param {number} size @param {number[][]} spots @param {string} c @param {number} weight @param {boolean} body @param {number} alpha @returns {boolean} */
  const label = (said, size, spots, c, weight, body, alpha) => {
    const w = pen.wide(said, size, weight, body) + 14;
    const h = size + 10;
    const free = freeSpot(taken, spots.map(([x, y, side = 0]) => about(x + (side * w) / 2, y, w, h)));
    if (free === null) return false;
    taken.push(free);
    words.push(() => pen.text(said, (free[0] + free[2]) / 2, (free[1] + free[3]) / 2, size, c, alpha, "center", weight, body));
    return true;
  };
  for (let q = 0; q < 5; q++) pen.lamp(790 + q * 220, 640 - q * 92 + 26 * Math.sin(q * 2), 190, "#8F86E8", 0.12 * a);
  stars(pen, view, draw.stars, t, a);
  const others = draw.figures.filter((/** @type {any} */ one) => one !== main).map((/** @type {any} */ one) => ({ ...one, on: linesOn(view, one) })).filter((/** @type {any} */ one) => one.on.length > 0);
  for (const one of others) one.known = one.known && shareInside(one.on) > 0.55;
  pen.k.save();
  pen.k.beginPath();
  pen.k.rect(left - 6, top - 20, right - left + 12, 1080);
  pen.k.clip();
  others.forEach((/** @type {any} */ one, /** @type {number} */ i) => strokes(pen, one.on, "jarvis", one.known ? 2.2 : 1.2, a * (one.known ? 0.42 : 0.13), one.known ? 13 : 0, i * 31));
  pen.k.restore();

  const moonAt = draw.moon === null ? null : place(view, draw.moon.az, draw.moon.alt);
  const on = main === undefined ? [] : linesOn(view, main);
  const box = on.length === 0 ? null : around(on);
  if (box !== null) taken.push([box[0] - 40, box[1] - 40, box[2] + 40, box[3] + 40]);
  const planetAt = planet === undefined ? null : place(view, planet.az, planet.alt);
  const near = box !== null && moonAt !== null && moonAt.x > box[0] - 70 && moonAt.x < box[2] + 70 && moonAt.y > box[1] - 70 && moonAt.y < box[3] + 70;
  const r = near ? 40 : 58;
  if (draw.moon !== null && inside(moonAt, 40)) taken.push(about(moonAt.x, moonAt.y, r * 2 + 8, r * 2 + 8));
  if (inside(planetAt, 24)) {
    const { x, y } = planetAt;
    taken.push(about(x, y, 150, 150));
    label(planet.name, 44, [[x, y - 98], [x, y + 98], [x + 84, y, 1], [x - 84, y, -1]], "next", 700, false, a);
  }
  if (draw.moon !== null && inside(moonAt, 40)) {
    pen.lamp(moonAt.x, moonAt.y, r * 3.2, "#D9DDF5", 0.5 * a * Math.max(0.2, draw.moon.lit));
    drawMoon(pen, moonAt.x, moonAt.y, r, draw.moon, a);
    label("The moon", 32, [[moonAt.x, moonAt.y + r + 36], [moonAt.x, moonAt.y - r - 30], [moonAt.x + r + 14, moonAt.y, 1], [moonAt.x - r - 14, moonAt.y, -1]], lookTheme.ink, 600, false, a);
  }

  if (box !== null && main !== undefined) {
    const bright = draw.stars.flatMap((/** @type {number[]} */ [az, alt, mag]) => {
      const spot = place(view, az, alt);
      return spot === null || spot.x < box[0] - 6 || spot.x > box[2] + 6 || spot.y < box[1] - 6 || spot.y > box[3] + 6 ? [] : [{ ...spot, mag }];
    });
    strokes(pen, on, "civic", 2.6, a * 0.9, (x, y) => 27 - (bright.find((/** @type {any} */ one) => Math.abs(one.x - x) < 5 && Math.abs(one.y - y) < 5)?.mag ?? 3.6) * 4.6, 900);
    const [x, y, X, Y] = box;
    pen.lock((x + X) / 2, (y + Y) / 2, X - x + 76, Y - y + 76, "civic", a, a);
    label(main.name, 44, [[(x + X) / 2, Y + 72], [(x + X) / 2, y - 72], [X + 56, (y + Y) / 2, 1], [x - 56, (y + Y) / 2, -1]], "civic", 700, false, a);
    for (const star of draw.names) {
      const spot = place(view, star.az, star.alt);
      if (spot === null || spot.x < x - 14 || spot.x > X + 14 || spot.y < y - 14 || spot.y > Y + 14) continue;
      const outward = spot.x < (x + X) / 2 ? -1 : 1;
      const edge = outward < 0 ? x - 46 : X + 46;
      label(star.name, 30, [[edge, spot.y, outward], [edge, spot.y + 34, outward], [edge, spot.y - 34, outward], [outward < 0 ? X + 46 : x - 46, spot.y, -outward]], lookTheme.soft, 500, true, a);
    }
  }

  for (const one of planet === undefined ? draw.planets : [planet, ...draw.planets.filter((/** @type {any} */ each) => each !== planet)]) {
    const spot = place(view, one.az, one.alt);
    if (!inside(spot, 24)) continue;
    const mine = one === planet;
    const c = one.name === "Mars" ? "#FF8A5C" : one.name === "Saturn" ? "#FFE1A8" : "#FFF1D0";
    pen.lamp(spot.x, spot.y, mine ? 80 : 30 - one.mag * 2, c, a);
    pen.lamp(spot.x, spot.y, mine ? 26 : 12, "#FFFFFF", a);
    if (mine) {
      pen.lock(spot.x, spot.y, 130, 130, "next", a, a);
      continue;
    }
    taken.push(about(spot.x, spot.y, 36, 36));
    label(one.name, 32, [[spot.x + 26, spot.y, 1], [spot.x - 26, spot.y, -1], [spot.x, spot.y + 40], [spot.x, spot.y - 40]], one.name === "Mars" ? "bad" : lookTheme.ink, 700, false, a);
  }

  if (draw.pass !== undefined) pass(pen, f, view, draw.pass, label);
  for (const one of others) {
    if (!one.known) continue;
    const [x, y, X, Y] = around(one.on);
    label(one.name, 32, [[(x + X) / 2, Y + 34], [(x + X) / 2, y - 34], [X + 16, (y + Y) / 2, 1], [x - 16, (y + Y) / 2, -1]], lookTheme.soft, 500, true, a * 0.85);
  }
  ground(pen, view, a);
  for (const write of words) write();
}

/** @param {Pen} pen @param {LookFrame} f @param {View} view @param {{ path: [number, number][], starts: string, ends: string }} way @param {(said: string, size: number, spots: number[][], c: string, weight: number, body: boolean, alpha: number) => boolean} label */
function pass(pen, f, view, way, label) {
  const spots = way.path.map(([az, alt]) => place(view, az, alt)).filter((one) => one !== null);
  if (spots.length < 2) return;
  const line = smoothed(spots.map((one) => [one.x, one.y]), 14);
  pen.line(line, "jarvis", 3, f.a * 0.5);
  const along = f.still ? 0.5 : (f.t * 0.09) % 1;
  const at = along * (line.length - 1);
  const i = Math.min(line.length - 2, Math.floor(at));
  const x = line[i][0] + (line[i + 1][0] - line[i][0]) * (at - i);
  const y = line[i][1] + (line[i + 1][1] - line[i][1]) * (at - i);
  const tail = [...line.slice(Math.max(0, i - 6), i + 1), [x, y]];
  pen.line(tail, "jarvis", 6, f.a);
  pen.lamp(x, y, 56, "#FFFFFF", f.a);
  pen.lock(x, y, 90, 90, "jarvis", f.a);
  const [first, last] = [spots[0], spots[spots.length - 1]];
  const side = first.x < last.x ? -1 : 1;
  const short = Math.abs(first.x - last.x) < 260;
  /** @param {Seen} spot @param {number} way */
  const tries = (spot, way) => (short ? [[spot.x + way * 66, spot.y, way], [spot.x, spot.y - 74], [spot.x + way * 66, spot.y - 40, way]] : [[spot.x, spot.y + 42], [spot.x + way * 30, spot.y + 42], [spot.x - way * 24, spot.y - 20, way], [spot.x, spot.y - 60]]);
  label(way.starts, 38, tries(first, side), lookTheme.ink, 700, false, f.a);
  label(way.ends, 38, tries(last, -side), lookTheme.ink, 700, false, f.a);
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function moonPage(pen, f, draw) {
  const { a, t } = f;
  const k = pen.k;
  for (let q = 0; q < 300; q++) {
    k.globalAlpha = a * (0.2 + 0.4 * pen.w[q]) * (0.85 + 0.15 * Math.sin(t * 0.8 + q * 1.7));
    k.fillStyle = "#E8EEFF";
    const size = 1 + pen.w[q + 7] * 2;
    k.fillRect(pen.u[q] * 1920, 146 + pen.v[q] * 780, size, size);
  }
  k.globalAlpha = 1;
  const x = 1250, y = 440, r = 246 * (0.94 + 0.06 * a);
  const shine = Math.max(0.12, draw.lit);
  pen.lamp(x, y, 620, "#C7CCF5", 0.34 * a * shine);
  pen.lamp(x, y, 350, "#FFFFFF", 0.22 * a * shine);
  drawMoon(pen, x, y, r, /** @type {any} */ (draw), a * (1 - ease(pen.scatter)));
  if (pen.scatter > 0.02) pen.grain([[x - r * 0.75, y - r * 0.75], [x + r * 0.75, y - r * 0.75], [x + r * 0.75, y + r * 0.75], [x - r * 0.75, y + r * 0.75]], "#D9DDF5", 40, 6000, pen.scatter);
  draw.nights.forEach((/** @type {any} */ night, /** @type {number} */ j) => {
    const g = ease(a * 1.7 - 0.3 - j * 0.06);
    const X = 824 + j * 142;
    const on = j === 0;
    drawMoon(pen, X, 800, on ? 44 : 36, { lit: night.lit, tilt: night.growing ? 90 : 270, face: 0, middleLat: draw.middleLat, middleLon: draw.middleLon }, g, 0);
    pen.text(night.day, X, 876, 30, night.full ? "next" : on ? lookTheme.ink : lookTheme.soft, g, "center", on || night.full ? 700 : 500, true);
    if (night.full) pen.lock(X, 800, 104, 104, "next", g, g);
  });
}

/** @param {unknown} list @param {number} count @returns {boolean} */
const numbers = (list, count) => Array.isArray(list) && list.every((one) => Array.isArray(one) && one.length === count && one.every((x) => typeof x === "number" && Number.isFinite(x)));
/** @param {any} one @returns {boolean} */
const spotted = (one) => typeof one === "object" && one !== null && typeof one.name === "string" && Number.isFinite(one.az) && Number.isFinite(one.alt);

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(tab, draw) {
    if (tab === "moon") return draw.kind === "moon" && isMoon(/** @type {any} */ (draw)) && Array.isArray(draw.nights) && draw.nights.length <= 7 && draw.nights.every((/** @type {any} */ one) => typeof one.day === "string" && typeof one.lit === "number" && typeof one.growing === "boolean");
    return draw.kind === "sky" && Number.isFinite(draw.facing) && numbers(draw.stars, 4) && Array.isArray(draw.figures) && draw.figures.every((/** @type {any} */ one) => typeof one.name === "string" && numbers(one.lines, 4)) && Array.isArray(draw.names) && draw.names.every(spotted) && Array.isArray(draw.planets) && draw.planets.every(spotted) && (draw.moon === null || (isMoon(draw.moon) && Number.isFinite(draw.moon.az) && Number.isFinite(draw.moon.alt))) && (draw.pass === undefined || (numbers(draw.pass.path, 2) && typeof draw.pass.starts === "string" && typeof draw.pass.ends === "string"));
  },
  paint(pen, f) {
    if (f.draw === null) return;
    if (f.draw.kind === "moon") moonPage(pen, f, f.draw);
    else sky(pen, f, f.draw);
  },
  bare(pen, f) {
    if (f.tab === "moon") {
      pen.arc(1250, 440, 246, 0, Math.PI * 2, "slab", 2, f.a);
      return;
    }
    ground(pen, { facing: 180, reach: 940, foot }, f.a);
  },
};
