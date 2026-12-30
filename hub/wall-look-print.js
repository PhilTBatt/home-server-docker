// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").Point} Point */
/** @typedef {{ n: number, z: number, loops: number[][] }} OutlineLayer */
/** @typedef {{ v: 1, from: "gcode" | "mesh", size: [number, number, number], layers: OutlineLayer[] }} Outline */
/** @typedef {{ points: Point[], hole: boolean, way: number }} Ring */
/** @typedef {{ n: number, z: number, rings: Ring[] }} Slab */
/** @typedef {{ slabs: Slab[], total: number, scale: number, tall: number, tile: number, bedX: number, bedY: number }} Solid */
/** @typedef {{ canvas: HTMLCanvasElement, wide: number, high: number, ox: number, oy: number, size: number }} Picture */
/** @typedef {{ status: "asked" | "there" | "none", outline: Outline | null, at: number }} Held */

export const shapeKeyPattern = /^(p[0-9a-f]{10}|m[0-9a-f]{11})$/;
export const mostLayers = 48;
export const mostLoops = 12;
export const mostPoints = 96;
export const mostTenths = 20_000;
export const bedTenths = 2560;
export const shapesHeld = 12;
export const askAgainMs = 20_000;
export const picturesHeld = 14;
export const pictureSize = 62;
const mostWide = 5.6;
const mostTall = 8.2;

/** @param {unknown} value @param {number} least @param {number} most @returns {value is number} */
function whole(value, least, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

/** @param {unknown} value @returns {value is Outline} */
export function isOutline(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== "from,layers,size,v") return false;
  const one = /** @type {Record<string, unknown>} */ (value);
  if (one.v !== 1 || (one.from !== "gcode" && one.from !== "mesh") || !Array.isArray(one.size) || one.size.length !== 3 || !one.size.every((side) => whole(side, 0, mostTenths))) return false;
  if (!Array.isArray(one.layers) || one.layers.length < 1 || one.layers.length > mostLayers) return false;
  let before = 0;
  for (const layer of one.layers) {
    if (typeof layer !== "object" || layer === null || Object.keys(layer).sort().join(",") !== "loops,n,z") return false;
    if (!whole(layer.n, before + 1, 100_000) || !whole(layer.z, 0, mostTenths) || !Array.isArray(layer.loops) || layer.loops.length < 1 || layer.loops.length > mostLoops) return false;
    before = layer.n;
    if (!layer.loops.every((/** @type {unknown} */ loop) => Array.isArray(loop) && loop.length >= 6 && loop.length <= mostPoints * 2 && loop.length % 2 === 0 && loop.every((at) => whole(at, -mostTenths, mostTenths)))) return false;
  }
  return true;
}

/** @type {Map<string, Held>} */
const held = new Map();

/** @param {string} key @param {Outline} outline */
export function holdShape(key, outline) {
  held.set(key, { status: "there", outline, at: Infinity });
}

export function dropShapes() {
  held.clear();
  pictures.clear();
}

/** @returns {number} */
export function shapesKept() {
  return held.size + pictures.size;
}

/** @param {string} key @returns {Promise<unknown>} */
async function askHub(key) {
  const reply = await fetch(`/api/shapes/${key}`);
  return reply.ok ? reply.json() : null;
}

/** @param {unknown} key @param {() => void} [again] @param {(key: string) => Promise<unknown>} [ask] @param {number} [now] @returns {Outline | null} */
export function shapeOf(key, again = () => undefined, ask = askHub, now = Date.now()) {
  if (typeof key !== "string" || !shapeKeyPattern.test(key)) return null;
  const had = held.get(key);
  if (had !== undefined && (had.status !== "none" || now - had.at < askAgainMs)) return had.outline;
  for (const old of held.keys()) {
    if (held.size < shapesHeld) break;
    held.delete(old);
  }
  /** @type {Held} */
  const entry = { status: "asked", outline: null, at: now };
  held.set(key, entry);
  void ask(key).then((/** @type {any} */ reply) => {
    const good = reply !== null && typeof reply === "object" && reply.key === key && isOutline(reply.outline);
    entry.status = good ? "there" : "none";
    entry.outline = good ? reply.outline : null;
    if (good) again();
  }, () => {
    entry.status = "none";
  });
  return null;
}

/** @param {readonly number[]} loop @returns {number} */
export function areaOf(loop) {
  let sum = 0;
  for (let at = 0; at < loop.length; at += 2) {
    const next = (at + 2) % loop.length;
    sum += loop[at] * loop[next + 1] - loop[next] * loop[at + 1];
  }
  return sum / 2;
}

/** @param {number} x @param {number} y @param {readonly number[]} loop @returns {boolean} */
function inside(x, y, loop) {
  let within = false;
  for (let at = 0, before = loop.length - 2; at < loop.length; before = at, at += 2) {
    if (loop[at + 1] > y !== loop[before + 1] > y && x < ((loop[before] - loop[at]) * (y - loop[at + 1])) / (loop[before + 1] - loop[at + 1]) + loop[at]) within = !within;
  }
  return within;
}

/** @type {WeakMap<Outline, Solid>} */
const solids = new WeakMap();

/** @param {Outline} outline @returns {Solid} */
export function solidOf(outline) {
  const had = solids.get(outline);
  if (had !== undefined) return had;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const layer of outline.layers) {
    for (const loop of layer.loops) {
      for (let at = 0; at < loop.length; at += 2) {
        x0 = Math.min(x0, loop[at]);
        x1 = Math.max(x1, loop[at]);
        y0 = Math.min(y0, loop[at + 1]);
        y1 = Math.max(y1, loop[at + 1]);
      }
    }
  }
  const last = outline.layers[outline.layers.length - 1];
  const scale = Math.min(mostWide / Math.max(1, x1 - x0, y1 - y0), mostTall / Math.max(1, last.z));
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const slabs = outline.layers.map((layer) => {
    const areas = layer.loops.map(areaOf);
    return {
      n: layer.n,
      z: layer.z * scale,
      rings: layer.loops.map((loop, at) => {
        const deep = layer.loops.filter((other, one) => one !== at && Math.abs(areas[one]) > Math.abs(areas[at]) && inside(loop[0], loop[1], other)).length;
        /** @type {Point[]} */
        const points = [];
        for (let i = 0; i < loop.length; i += 2) points.push([(loop[i] - cx) * scale, (cy - loop[i + 1]) * scale]);
        return { points, hole: deep % 2 === 1, way: areas[at] > 0 ? -1 : 1 };
      }),
    };
  });
  const tile = Math.min(4, (bedTenths / 2) * scale);
  const room = (bedTenths / 2) * scale - tile;
  /** @param {number} off */
  const kept = (off) => Math.max(-room, Math.min(room, off)) - off;
  const solid = { slabs, total: last.n, scale, tall: last.z * scale, tile, bedX: outline.from === "mesh" ? 0 : kept((cx - bedTenths / 2) * scale), bedY: outline.from === "mesh" ? 0 : kept((bedTenths / 2 - cy) * scale) };
  solids.set(outline, solid);
  return solid;
}

/** @param {Solid} solid @param {number} share @returns {number} */
export function printedOf(solid, share) {
  if (share >= 1) return solid.slabs.length;
  let count = 0;
  while (count < solid.slabs.length && solid.slabs[count].n / solid.total <= share + 1e-9) count += 1;
  return count;
}

/** @type {Map<string, Picture>} */
const pictures = new Map();
/** @type {WeakMap<Outline, number>} */
const numbers = new WeakMap();
let numbered = 0;

/** @param {Pen} pen @param {Solid} solid @param {number} printed @param {string} colour */
function paintSolid(pen, solid, printed, colour) {
  const k = pen.k;
  const C = pen.view;
  const base = pen.colour(colour);
  const whole = printed >= solid.slabs.length;
  k.lineJoin = k.lineCap = "round";
  let from = 0;
  for (let at = 0; at < printed; at++) {
    const slab = solid.slabs[at];
    const up = at / Math.max(1, printed - 1);
    const under = at === 0 ? 0 : Math.min(from + 0.03, (from + slab.z) / 2);
    /** @type {{ q: Point[], d: number, c: string }[]} */
    const sides = [];
    for (const ring of slab.rings) {
      const out = ring.hole ? -ring.way : ring.way;
      for (let i = 0; i < ring.points.length; i++) {
        const a = ring.points[i];
        const b = ring.points[(i + 1) % ring.points.length];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (long === 0) continue;
        const nx = (out * (b[1] - a[1])) / long;
        const ny = (-out * (b[0] - a[0])) / long;
        const facing = nx * C.s + ny * C.c;
        if (facing <= 0) continue;
        const across = nx * C.c - ny * C.s;
        const shade = (0.62 + 0.3 * facing - 0.34 * across) * (ring.hole ? 0.55 : 0.8 + 0.2 * up);
        sides.push({ q: [[a[0], a[1], slab.z], [b[0], b[1], slab.z], [b[0], b[1], under], [a[0], a[1], under]], d: (a[0] + b[0]) * C.s + (a[1] + b[1]) * C.c, c: pen.blend(lookTheme.deep, pen.shade(base, Math.max(0.35, Math.min(1.15, shade))), 0.54) });
      }
    }
    sides.sort((a, b) => a.d - b.d);
    k.globalAlpha = 1;
    for (const { q, c } of sides) {
      pen.path(q.map((v) => pen.project(v)), true);
      k.fillStyle = k.strokeStyle = c;
      k.lineWidth = 1;
      k.fill();
      k.stroke();
    }
    const flat = slab.rings.map((ring) => ring.points.map((v) => pen.project([v[0], v[1], slab.z])));
    k.beginPath();
    for (const q of flat) {
      k.moveTo(q[0][0], q[0][1]);
      for (let i = 1; i < q.length; i++) k.lineTo(q[i][0], q[i][1]);
      k.closePath();
    }
    k.fillStyle = pen.blend(lookTheme.deep, base, whole && at === printed - 1 ? 0.4 : 0.17);
    k.fill("evenodd");
    const top = at === printed - 1;
    for (const q of flat) {
      if (top && !whole) {
        pen.path(q, true);
        k.globalAlpha = 0.16;
        k.strokeStyle = "#FFF3DC";
        k.lineWidth = 16;
        k.stroke();
        k.globalAlpha = 1;
        k.lineWidth = 4;
        k.stroke();
      } else pen.line(q, colour, top ? 2.6 : 2, 0.55 + 0.4 * up, { shut: 1, flat: 1 });
    }
    from = slab.z;
  }
  const rest = solid.slabs.length - printed;
  const ghosts = Math.min(9, rest);
  for (let j = 1; j <= ghosts; j++) {
    const slab = solid.slabs[printed + Math.round((j * rest) / ghosts) - 1];
    for (const ring of slab.rings) pen.line(ring.points.map((v) => pen.project([v[0], v[1], slab.z])), "ghost", 1.3, j === ghosts ? 0.5 : 0.3, { shut: 1, flat: 1 });
  }
}

/** @param {Pen} pen @param {Outline} outline @param {number} printed @param {number} yaw @param {number} pitch @param {string} colour @returns {Picture} */
function pictureOf(pen, outline, printed, yaw, pitch, colour) {
  let number = numbers.get(outline);
  if (number === undefined) numbers.set(outline, (number = ++numbered));
  const turned = Math.round(yaw * 60) / 60;
  const key = `${number}/${printed}/${turned}/${pitch.toFixed(2)}/${colour}`;
  const had = pictures.get(key);
  if (had !== undefined) {
    pictures.delete(key);
    pictures.set(key, had);
    return had;
  }
  const solid = solidOf(outline);
  const S = pictureSize;
  const round = Math.ceil(mostWide * 0.75 * S) + 20;
  const high = Math.ceil(solid.tall * Math.cos(pitch) * S) + 20;
  const low = Math.ceil(mostWide * 0.75 * Math.sin(pitch) * S) + 20;
  const canvas = pen.makeCanvas(round * 2, high + low * 2);
  const context = canvas.getContext("2d");
  /** @type {Picture} */
  const made = { canvas, wide: round * 2, high: high + low * 2, ox: round, oy: high + low, size: S };
  if (context !== null) {
    const was = { k: pen.k, view: pen.view };
    pen.k = /** @type {CanvasRenderingContext2D} */ (context);
    pen.camera(turned, pitch, S, made.ox, made.oy);
    try {
      paintSolid(pen, solid, printed, colour);
    } finally {
      pen.k = was.k;
      pen.view = was.view;
    }
  }
  for (const old of pictures.keys()) {
    if (pictures.size < picturesHeld) break;
    pictures.delete(old);
  }
  pictures.set(key, made);
  return made;
}

/** @param {Pen} pen @param {Solid} solid @param {number} printed @param {string} colour */
function scatterSolid(pen, solid, printed, colour) {
  const c = pen.colour(colour);
  const steps = 7;
  let id = 0;
  for (let j = 0; j < steps; j++) {
    const lower = solid.slabs[Math.floor((j * printed) / steps)];
    const upper = solid.slabs[Math.max(0, Math.floor(((j + 1) * printed) / steps) - 1)];
    if (lower === undefined || upper === undefined) continue;
    for (const ring of lower.rings.slice(0, 4)) {
      const step = Math.max(1, Math.floor(ring.points.length / 12));
      for (let i = 0; i < ring.points.length; i += step) {
        const a = ring.points[i];
        const b = ring.points[(i + step) % ring.points.length];
        pen.grain([pen.project([a[0], a[1], upper.z]), pen.project([b[0], b[1], upper.z]), pen.project([b[0], b[1], lower.z]), pen.project([a[0], a[1], lower.z])], c, id++ * 97, 60, pen.scatter);
      }
    }
  }
}

/** @param {Pen} pen @param {number} tile @param {number} [x] @param {number} [y] */
export function printBed(pen, tile, x = 0, y = 0) {
  pen.box(x - tile, y - tile, -0.5, tile * 2, tile * 2, 0.5, "plate", { L: -2 });
  for (let i = 1; i < 8; i++) {
    const at = -tile + (tile * i) / 4;
    pen.wire([[x + at, y - tile, 0.02], [x + at, y + tile, 0.02]], "grid", 1, { L: -1, a: 0.6 });
    pen.wire([[x - tile, y + at, 0.02], [x + tile, y + at, 0.02]], "grid", 1, { L: -1, a: 0.6 });
  }
}

/** @param {Slab} slab @param {number} share @returns {Point} */
export function alongSlab(slab, share) {
  const { points } = slab.rings[0];
  const sides = points.map((a, i) => Math.hypot(points[(i + 1) % points.length][0] - a[0], points[(i + 1) % points.length][1] - a[1]));
  let left = (share - Math.floor(share)) * sides.reduce((sum, side) => sum + side, 0);
  for (let i = 0; i < points.length; i++) {
    if (left <= sides[i] || i === points.length - 1) {
      const b = points[(i + 1) % points.length];
      const f = sides[i] === 0 ? 0 : Math.min(1, left / sides[i]);
      return [points[i][0] + (b[0] - points[i][0]) * f, points[i][1] + (b[1] - points[i][1]) * f];
    }
    left -= sides[i];
  }
  return points[0];
}

/**
 * @param {Pen} pen @param {Outline} outline @param {number} share @param {number} t @param {number} x @param {number} y @param {number} size @param {number} a
 * @param {{ yaw?: number, pitch?: number, colour?: string, bed?: boolean, nozzle?: boolean }} [o]
 */
export function drawPrint(pen, outline, share, t, x, y, size, a, o = {}) {
  if (a <= 0.01) return;
  const yaw = o.yaw ?? 0.74;
  const pitch = o.pitch ?? 0.62;
  const colour = o.colour ?? "print";
  const solid = solidOf(outline);
  const printed = printedOf(solid, share);
  pen.lamp(x, y - (solid.tall * size) / 2, size * 7, colour, 0.13 * a);
  pen.camera(yaw, pitch, size, x, y);
  if (o.bed !== false) {
    pen.begin();
    printBed(pen, solid.tile, solid.bedX, solid.bedY);
    pen.end(a);
  }
  const shown = pictureOf(pen, outline, printed, yaw, pitch, colour);
  const by = size / shown.size;
  pen.k.globalAlpha = Math.min(1, a) * (1 - ease(pen.scatter * 1.5));
  if (pen.k.globalAlpha > 0.01) pen.k.drawImage(shown.canvas, x - shown.ox * by, y - shown.oy * by, shown.wide * by, shown.high * by);
  pen.k.globalAlpha = 1;
  if (pen.scatter > 0.02) {
    scatterSolid(pen, solid, Math.max(1, printed), colour);
    pen.settle(a);
  }
  if (o.nozzle && printed > 0 && printed < solid.slabs.length) {
    const slab = solid.slabs[printed - 1];
    const [X, Y] = alongSlab(slab, t * 0.09);
    pen.begin();
    pen.ball([X, Y, slab.z], 0.12, "line", { glow: 9, L: 3 });
    pen.wire([[X, Y, slab.z], [X, Y, slab.z + 0.6]], "line", 4, { L: 3 });
    pen.box(X - 0.45, Y - 0.45, slab.z + 0.6, 0.9, 0.9, 1.2, "wall", { L: 4 });
    pen.end(a);
  }
}

/** @param {Pen} pen @param {Outline} outline @param {number} share @param {number} [_t] */
export function printThing(pen, outline, share, _t) {
  const solid = solidOf(outline);
  const printed = printedOf(solid, share);
  printBed(pen, solid.tile, solid.bedX, solid.bedY);
  const step = Math.max(1, Math.floor(solid.slabs.length / 14));
  for (let at = 0; at < solid.slabs.length; at += step) {
    const slab = solid.slabs[at];
    const done = at < printed;
    const top = done && at + step >= printed;
    for (const ring of slab.rings) {
      const points = ring.points.map((v) => [v[0], v[1], slab.z]);
      if (done) pen.face(points, "print", { bare: 1, nb: 1, two: 1, L: at * 0.01, sh: 0.5 + (0.3 * at) / solid.slabs.length, fl: ring.hole ? 0.3 : 0.7 });
      pen.wire([...points, points[0]], done ? (top ? "#FFF3DC" : "print") : "ghost", top ? 4 : done ? 2 : 1.2, { L: at * 0.01 + 0.005, a: done ? 0.9 : 0.3, plain: 1 });
    }
  }
}

/** @param {Pen} pen @param {Outline} outline @param {number} share @param {number} x @param {number} y @param {number} side @param {number} a @returns {[number, number, number, number]} */
export function drawAbove(pen, outline, share, x, y, side, a) {
  const real = outline.from === "gcode";
  const solid = solidOf(outline);
  const printed = printedOf(solid, share);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const layer of outline.layers) for (const loop of layer.loops) for (let at = 0; at < loop.length; at += 2) {
    x0 = Math.min(x0, loop[at]);
    x1 = Math.max(x1, loop[at]);
    y0 = Math.min(y0, loop[at + 1]);
    y1 = Math.max(y1, loop[at + 1]);
  }
  const by = real ? side / bedTenths : (side * 0.8) / Math.max(1, x1 - x0, y1 - y0);
  const cx = real ? bedTenths / 2 : (x0 + x1) / 2;
  const cy = real ? bedTenths / 2 : (y0 + y1) / 2;
  /** @param {number} px @param {number} py @returns {Point} */
  const at = (px, py) => [x + (px - cx) * by, y - (py - cy) * by];
  const k = pen.k;
  const thin = side < 400 ? 0.55 : 1;
  const gone = 1 - ease(pen.scatter * 1.5);
  if (real) {
    const h = side / 2;
    const square = [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]];
    pen.area(square, lookTheme.deep, 0.94 * a * gone);
    pen.area(square, "plate", 0.5 * a * gone);
    for (let i = 1; i < 8; i++) {
      const off = -h + (side * i) / 8;
      pen.line([[x + off, y - h], [x + off, y + h]], "grid", 1, 0.6 * a * gone, { flat: 1 });
      pen.line([[x - h, y + off], [x + h, y + off]], "grid", 1, 0.6 * a * gone, { flat: 1 });
    }
    pen.line(square, "plate", 2, 0.95 * a * gone, { shut: 1 });
  }
  /** @param {OutlineLayer} layer */
  const flat = (layer) => layer.loops.map((loop) => {
    /** @type {Point[]} */
    const q = [];
    for (let i = 0; i < loop.length; i += 2) q.push(at(loop[i], loop[i + 1]));
    return q;
  });
  const first = flat(outline.layers[0]);
  k.beginPath();
  for (const q of first) {
    k.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) k.lineTo(q[i][0], q[i][1]);
    k.closePath();
  }
  k.globalAlpha = 0.5 * a * gone;
  k.fillStyle = pen.blend(lookTheme.deep, pen.colour("print"), 0.5);
  k.fill("evenodd");
  k.globalAlpha = 1;
  const every = Math.max(1, Math.ceil(printed / 14));
  for (let i = 0; i < printed; i += every) for (const q of flat(outline.layers[i])) pen.line(q, "print", 1.6 * thin, (0.4 + (0.5 * i) / Math.max(1, printed)) * a * gone, { shut: 1, flat: 1 });
  if (printed > 0 && printed < outline.layers.length) for (const q of flat(outline.layers[printed - 1])) pen.line(q, "#FFF3DC", 3.4 * thin, a * gone, { shut: 1, flat: thin < 1 ? 1 : 0 });
  if (pen.scatter > 0.02) {
    let id = 0;
    for (const q of first) for (let i = 0; i < q.length; i += 6) pen.grain([q[i], q[(i + 6) % q.length], [x, y], [x, y]], pen.colour("print"), id++ * 97, 40, pen.scatter);
    pen.settle(a);
  }
  const [left, bottom] = at(x0, y0);
  const [right, top] = at(x1, y1);
  return [left, top, right, bottom];
}
