// @ts-check
import { ease, lookTheme, mix } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").Point} Point */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {import("./wall-look-pen.js").LookSpot} LookSpot */
/** @typedef {{ key: string, name: string, price: string, yours: string, under: number, words: string }} DealRow */
/** @typedef {{ name: string, price: string | null, tone: string, at: number | null, steps: { at: number, to: number, words: string }[], from: string, when?: string }} DealOne */
/** @typedef {{ name: string, dots: { key: string, under: number }[] }} DealGroup */
/** @typedef {{ name: string, keys: string[] }} DealParked */
/** @typedef {{ key: string, x: number, y: number, r: number, c: string, under: number }} Dot */

export const mostRows = 6;
export const mostGroups = 5;
export const mostDots = 150;
const lineAt = 1230;
const perPercent = 11;
const closeWithin = 15;

/** @param {number} under @returns {number} */
export function acrossOf(under) {
  return lineAt - Math.max(-50, Math.min(50, under)) * perPercent;
}

/** @param {number} under @returns {string} */
function toneOf(under) {
  return under >= 0 ? "watch" : under >= -closeWithin ? "next" : "#6B7488";
}

/** @param {readonly { key: string, under: number }[]} dots @param {number} y @param {number} room @returns {Dot[]} */
export function spread(dots, y, room) {
  const size = dots.length > 24 ? 0.75 : 1;
  /** @type {Dot[]} */
  const out = [];
  for (const dot of [...dots].sort((a, b) => b.under - a.under)) {
    const x = acrossOf(dot.under);
    const r = (dot.under >= 0 ? 15 : dot.under >= -closeWithin ? 11 : 9) * size;
    let best = 0;
    let gap = -Infinity;
    for (let step = 0; step <= 8; step++) {
      for (const way of step === 0 ? [0] : [-1, 1]) {
        const off = (way * step * room) / 8;
        const near = out.reduce((least, one) => (Math.abs(one.x - x) > 40 ? least : Math.min(least, Math.hypot(one.x - x, one.y - y - off) - one.r - r)), 6);
        if (near > gap + 0.01) {
          gap = near;
          best = off;
        }
      }
      if (gap >= 3) break;
    }
    out.push({ key: dot.key, x, y: y + best, r, c: toneOf(dot.under), under: dot.under });
  }
  return out;
}

/** @type {WeakMap<object, { rows: { name: string, y: number, dots: Dot[] }[], parked: { name: string, count: number, x: number, w: number, dots: Dot[] }[] }>} */
const laid = new WeakMap();

/** @param {Record<string, any>} draw */
export function layOut(draw) {
  const had = laid.get(draw);
  if (had !== undefined) return had;
  /** @type {DealGroup[]} */
  const groups = draw.groups;
  /** @type {DealParked[]} */
  const parked = draw.parked;
  const top = 262;
  const bottom = parked.length > 0 ? 730 : 850;
  const high = Math.min(200, (bottom - top) / Math.max(1, groups.length));
  const rows = groups.map((group, at) => {
    const y = top + high * at + high * 0.56;
    return { name: group.name, y, dots: spread(group.dots, y, high * 0.3) };
  });
  const wide = 1124 / Math.max(1, parked.length);
  const spots = parked.map((spot, at) => {
    const x = 700 + wide * at;
    const w = wide - 14;
    const across = Math.max(1, Math.floor((w - 110) / 22));
    const shown = spot.keys.slice(0, across * 2);
    return { name: spot.name, count: spot.keys.length, x, w, dots: shown.map((key, i) => ({ key, x: x + 34 + (i % across) * 22, y: (groups.length === 0 ? 552 : 852) + Math.floor(i / across) * 22 - (shown.length > across ? 10 : 0), r: 7, c: "#6B7488", under: 0 })) };
  });
  const made = { rows, parked: spots };
  laid.set(draw, made);
  return made;
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} r @param {string} c @param {number} a */
function dot(pen, x, y, r, c, a) {
  if (a <= 0.01) return;
  const k = pen.k;
  k.beginPath();
  k.arc(x, y, r, 0, 7);
  k.globalAlpha = a;
  k.fillStyle = "#0A0D15";
  k.fill();
  k.globalAlpha = a * 0.75;
  k.fillStyle = k.strokeStyle = pen.colour(c);
  k.fill();
  k.globalAlpha = a;
  k.lineWidth = 2.4;
  k.stroke();
  k.globalAlpha = 1;
}

/** @param {Pen} pen @param {LookFrame} f @param {DealRow[]} rows */
function paintBest(pen, f, rows) {
  rows.slice(0, mostRows).forEach((row, j) => {
    const g = ease(f.a * 1.6 - j * 0.08);
    const y = 190 + j * 118;
    pen.card(700, y, 1124, 104, g, { on: j === 0, c: "watch" });
    pen.text(pen.clip(row.name, 600, 40, 700), 736, y + 38, 40, lookTheme.ink, g, "left", 700);
    pen.meter(736, y + 66, 600, 12, Math.min(1, row.under / 30) * g, "watch", g);
    pen.text(row.price, 1530, y + 54, Math.floor(52 * Math.min(1, 178 / Math.max(1, pen.wide(row.price, 52, 700)))), j === 0 ? "watch" : lookTheme.ink, g, "right", 700);
    pen.text(row.words, 1788, y + 36, 34, "watch", g, "right", 700);
    pen.text(row.yours, 1788, y + 76, 28, lookTheme.soft, g, "right", 500, true);
  });
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw */
function paintAll(pen, f, draw) {
  const { rows, parked } = layOut(draw);
  const { t, a } = f;
  const low = parked.length > 0 ? 740 : 850;
  if (rows.length > 0) {
    pen.lamp(lineAt - 190, 480, 460, "watch", 0.13 * a);
    pen.line([[lineAt, 214], [lineAt, low]], lookTheme.ink, 3, a * 0.8, { flat: 1 });
    pen.text("Your price", lineAt, 188, 34, lookTheme.ink, a, "center", 700);
    pen.text("Cheaper", lineAt - 180, 188, 32, "watch", a, "right", 700);
    pen.text("Dearer", lineAt + 180, 188, 32, lookTheme.soft, a, "left", 700);
  }
  rows.forEach((row, g) => {
    const step = rows.length > 1 ? rows[1].y - rows[0].y : 128;
    if (g > 0) pen.line([[700, row.y - step * 0.56], [1824, row.y - step * 0.56]], "#FFFFFF", 1, a * 0.12, { flat: 1 });
    pen.text(row.name, 700, row.y - step * 0.3, 32, lookTheme.soft, a, "left", 500, true);
    row.dots.forEach((one, j) => {
      const e = ease(a * 1.7 - Math.min(20, j) * 0.03 - g * 0.05);
      const x = mix(1824, one.x, e);
      const y = one.y + (f.still ? 0 : 2 * Math.sin(t * 0.9 + j * 2 + g));
      if (one.under >= 0) pen.lamp(x, y, one.r * 3, "watch", e * (0.7 + 0.3 * Math.sin(t * 2 + j)));
      dot(pen, x, y, one.r, one.c, e);
    });
  });
  parked.forEach((spot, j) => {
    const g = ease(a * 1.6 - j * 0.08);
    const y = rows.length === 0 ? 462 : 762;
    pen.card(spot.x, y, spot.w, 122, g, { c: "soft" });
    pen.text(pen.clip(spot.name, spot.w - 44, 29, 500, true), spot.x + 24, y + 38, 29, lookTheme.soft, g, "left", 500, true);
    pen.text(String(spot.count), spot.x + spot.w - 24, y + 88, 36, lookTheme.ink, g, "right", 700);
    for (const one of spot.dots) dot(pen, one.x, one.y, one.r, one.c, g * 0.8);
  });
  const best = draw.best ?? null;
  const at = best === null ? undefined : rows.flatMap((row) => row.dots).find((one) => one.key === best.key);
  if (best !== null && at !== undefined) {
    const wide = Math.max(pen.wide(best.name, 30, 700), pen.wide(best.price, 30, 700));
    const right = at.x + 46 + wide < lineAt - 16 || at.x - 46 - wide < 860;
    const x = right ? at.x + 46 : at.x - 46;
    const name = right ? pen.clip(best.name, Math.max(90, (at.x + 60 < lineAt ? lineAt - 16 : 1824) - x), 30, 700) : best.name;
    pen.lock(at.x, at.y, 60, 60, "watch", a, a);
    pen.text(name, x, at.y - 16, 30, lookTheme.ink, a, right ? "left" : "right", 700);
    pen.text(best.price, x, at.y + 18, 30, "watch", a, right ? "left" : "right", 700);
  }
}

/** @param {Pen} pen @param {LookFrame} f @param {DealOne} one */
function paintOne(pen, f, one) {
  const a = f.a;
  const x0 = 760, x1 = 1690;
  const from = 700, to = one.price === null ? 420 : 300;
  const last = one.steps[one.steps.length - 1];
  /** @param {number} level */
  const level = (level) => mix(from, to, level);
  if (last === undefined) {
    if (one.price === null) {
      pen.text("Nothing to compare yet", 1250, 520, 44, lookTheme.soft, a, "center", 500, true);
      return;
    }
    pen.lamp(1250, 500, 240, one.tone, 0.4 * a);
    pen.text(one.price, 1250, 490, 120, lookTheme.ink, a, "center", 700);
    pen.text(one.when ?? "cheapest right now", 1250, 590, 36, lookTheme.soft, a, "center", 500, true);
    return;
  }
  const e = ease(a * 1.3);
  /** @type {Point[]} */
  const q = [];
  one.steps.forEach((step, i) => {
    const x = mix(x0, x1, step.at);
    if (i > 0) q.push([x, level(one.steps[i - 1].to)]);
    q.push([x, level(step.to)]);
  });
  q.push([x1, level(last.to)]);
  const line = q.map(([x, y]) => [Math.min(x, mix(x0, x1, e)), y]);
  pen.area([...line, [line[line.length - 1][0], 800], [x0, 800]], lookTheme.ink, 0.05 * a);
  pen.line([[700, 800], [1824, 800]], "#FFFFFF", 1, 0.14 * a, { flat: 1 });
  pen.line(line, lookTheme.ink, 5, a);
  const y0 = level(one.steps[0].to);
  pen.text("Your price", x0 + 20, y0 - 34, 34, lookTheme.ink, a, "left", 700);
  let free = x0 + 40 + pen.wide("Your price", 34, 700);
  one.steps.forEach((step, i) => {
    const now = i === one.steps.length - 1;
    const start = Math.max(mix(x0, x1, step.at) + 20, i === 0 || now ? free : 0);
    const wide = pen.wide(step.words, 34, 700);
    const ends = now ? x1 - 30 : mix(x0, x1, one.steps[i + 1].at) - 6;
    if (start + wide > ends || (i > 0 && start < free)) return;
    pen.text(step.words, start, level(step.to) - 34, 34, lookTheme.soft, a, "left", 700);
    free = start + wide + 16;
  });
  if (one.from !== "") pen.text(one.from, x0, 850, 32, lookTheme.soft, a, "left", 500, true);
  pen.text("Now", x1, 850, 32, lookTheme.soft, a, "center", 500, true);
  if (one.price === null || one.at === null) return;
  const y = level(one.at);
  const mine = level(last.to);
  if (Math.abs(mine - y) > 12) pen.line([[x1, mine], [x1, y]], one.tone, 4, a, { flat: 1 });
  pen.lamp(x1, y, 170, one.tone, 0.5 * a);
  dot(pen, x1, y, 20, one.tone, a);
  pen.lock(x1, y, 92, 92, one.tone, a, a);
  const near = Math.abs(mine - y) < 110;
  const at = !near ? y : y <= mine ? Math.max(250, mine - 130) : Math.min(745, mine + 90);
  pen.text(one.price, x1 - 74, at - 14, 62, one.tone, a, "right", 700);
  pen.text(one.when ?? "cheapest right now", x1 - 74, at + 40, 32, lookTheme.soft, a, "right", 500, true);
}

/** @param {LookFrame} f @returns {DealOne | null} */
function opened(f) {
  if (f.draw === null) return null;
  if (f.draw.kind === "one") return f.draw.one;
  return f.pick === null ? null : (f.draw.ones?.[f.pick] ?? null);
}

/** @param {unknown} value @returns {boolean} */
function isOne(value) {
  const one = /** @type {any} */ (value);
  return typeof one === "object" && one !== null && typeof one.name === "string" && (one.price === null || typeof one.price === "string") && typeof one.tone === "string" && (one.at === null || typeof one.at === "number") && typeof one.from === "string" && (one.when === undefined || typeof one.when === "string") && Array.isArray(one.steps) && one.steps.length <= 12 && one.steps.every((/** @type {any} */ step) => typeof step?.at === "number" && typeof step.to === "number" && typeof step.words === "string");
}

/** @param {unknown} ones @returns {boolean} */
function areOnes(ones) {
  return typeof ones === "object" && ones !== null && Object.values(ones).length <= mostDots && Object.values(ones).every(isOne);
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(_tab, draw) {
    if (draw.kind === "one") return isOne(draw.one);
    if (!areOnes(draw.ones)) return false;
    if (draw.kind === "best") return Array.isArray(draw.rows) && draw.rows.length >= 1 && draw.rows.length <= mostRows && draw.rows.every((/** @type {any} */ row) => ["key", "name", "price", "yours", "words"].every((key) => typeof row?.[key] === "string") && typeof row.under === "number");
    if (draw.kind !== "all" || !Array.isArray(draw.groups) || draw.groups.length > mostGroups || !Array.isArray(draw.parked) || draw.parked.length > 4) return false;
    if (!draw.groups.every((/** @type {any} */ group) => typeof group?.name === "string" && Array.isArray(group.dots) && group.dots.length <= mostDots && group.dots.every((/** @type {any} */ one) => typeof one?.key === "string" && typeof one.under === "number"))) return false;
    return draw.parked.every((/** @type {any} */ spot) => typeof spot?.name === "string" && Array.isArray(spot.keys) && spot.keys.every((/** @type {any} */ key) => typeof key === "string"));
  },
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    const one = opened(f);
    if (one !== null) paintOne(pen, f, one);
    else if (draw.kind === "best") paintBest(pen, f, draw.rows);
    else paintAll(pen, f, draw);
  },
  spots(f) {
    if (f.draw === null || f.draw.kind === "one") return [];
    if (opened(f) !== null) return [{ key: "deals-back", pick: /** @type {string} */ (f.pick), box: [700, 190, 1824, 890] }];
    if (f.draw.kind === "best") return f.draw.rows.slice(0, mostRows).map((/** @type {DealRow} */ row, /** @type {number} */ j) => ({ key: `deal-${row.key}`, pick: row.key, box: [700, 190 + j * 118, 1824, 294 + j * 118] }));
    const { rows, parked } = layOut(f.draw);
    return [...rows.flatMap((row) => row.dots), ...parked.flatMap((spot) => spot.dots)].map((one) => ({ key: `deal-${one.key}`, pick: one.key, box: /** @type {[number, number, number, number]} */ ([one.x - 24, one.y - 22, one.x + 24, one.y + 22]) }));
  },
  moves(f) {
    if (f.draw === null) return null;
    if (opened(f) !== null || f.draw.kind === "best") return [0, 0, 0, 0];
    if (f.draw.kind !== "all") return null;
    return layOut(f.draw).rows.some((row) => row.dots.length > 0) ? [560, 0, 1850, 960] : [0, 0, 0, 0];
  },
  rests: (f) => f.still || f.draw === null || f.draw.kind === "best" || f.draw.kind === "one" || f.pick !== null,
};
