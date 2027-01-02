// @ts-check
import { bareFill, ease, lookColours, lookTheme, mix, noiseFrom } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").Point} Point */
/** @typedef {{ name: string, time: string | null, tone: string, off: boolean }} Ball */
/** @typedef {{ kind: "wire", balls: Ball[], lit: number[], waves: "in" | "out" | null, built: boolean }} Wire */
/** @typedef {{ name: string, tone: string, count: number, dots: number }} Folder */
/** @typedef {{ kind: "brain", folders: Folder[], links: { a: number, b: number, strands: number }[] }} Brain */
/** @typedef {{ x: number, y: number, z: number, folder: number, size: number }} Dot */

export const mostFolders = 8;
export const mostDots = 90;
const wireSteps = 20;
const golden = 2.39996;
const widestName = 200;

/** @param {unknown} value @returns {value is Record<string, any>} */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {Record<string, any>} draw @returns {draw is Wire} */
export function isWire(draw) {
  return draw.kind === "wire" && Array.isArray(draw.balls) && draw.balls.length === 6 && draw.balls.every((ball) => isObject(ball) && typeof ball.name === "string" && (ball.time === null || typeof ball.time === "string") && typeof ball.tone === "string" && typeof ball.off === "boolean") && Array.isArray(draw.lit) && draw.lit.length > 0 && draw.lit.every((at) => Number.isInteger(at) && at >= 0 && at < 6) && (draw.waves === null || draw.waves === "in" || draw.waves === "out") && typeof draw.built === "boolean";
}

/** @param {Record<string, any>} draw @returns {draw is Brain} */
export function isBrain(draw) {
  if (draw.kind !== "brain" || !Array.isArray(draw.folders) || draw.folders.length === 0 || draw.folders.length > mostFolders || !Array.isArray(draw.links) || draw.links.length > 50) return false;
  const folders = draw.folders;
  if (!folders.every((folder) => isObject(folder) && typeof folder.name === "string" && typeof folder.tone === "string" && Number.isInteger(folder.count) && Number.isInteger(folder.dots) && folder.dots >= 0 && folder.dots <= mostDots)) return false;
  const there = (/** @type {unknown} */ at) => typeof at === "number" && Number.isInteger(at) && at >= 0 && at < folders.length;
  return draw.links.every((link) => isObject(link) && there(link.a) && there(link.b) && link.a !== link.b && Number.isInteger(link.strands) && link.strands >= 1 && link.strands <= 12);
}

/** @param {number} at @returns {Point} */
function seat(at) {
  return [826 + at * 184, 540 + 70 * Math.sin(at * 1.3 + 0.4)];
}

/** @returns {Point[]} */
function wirePath() {
  return Array.from({ length: 5 * wireSteps + 1 }, (_, i) => {
    const at = i / wireSteps;
    const j = Math.min(4, Math.floor(at));
    const [x, y] = seat(j), [X, Y] = seat(j + 1);
    return [mix(x, X, at - j), mix(y, Y, ease(at - j))];
  });
}

const path = wirePath();

/** @param {Pen} pen @param {number} x @param {number} y @param {number} r @param {string} c @param {number} a */
function disc(pen, x, y, r, c, a) {
  if (a <= 0.01) return;
  const k = pen.k;
  k.globalAlpha = Math.min(1, a);
  k.fillStyle = c;
  k.beginPath();
  k.arc(x, y, r, 0, 7);
  k.fill();
  k.globalAlpha = 1;
}

/** @param {Pen} pen @param {Point[]} q @param {string} c @param {number} w @param {number} a */
function dashed(pen, q, c, w, a) {
  for (let i = 0; i < q.length - 1; i += 4) pen.line(q.slice(i, i + 3), c, w, a, { flat: 1 });
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} r @param {number} a */
function dashedRing(pen, x, y, r, a) {
  for (let i = 0; i < 16; i++) pen.arc(x, y, r, i * 0.3927, i * 0.3927 + 0.2, "stone", 2.4, a);
}

/** @param {Pen} pen @param {Wire} draw @param {number} t @param {number} a @param {boolean} still */
function paintWire(pen, draw, t, a, still) {
  const tone = draw.balls[draw.lit[0]].tone;
  const first = Math.min(...draw.lit), last = Math.max(...draw.lit);
  const dead = draw.lit.every((at) => draw.balls[at].off);
  if (draw.built) dashed(pen, path, "#FFFFFF", 3, 0.4 * a);
  else pen.line(path, "#FFFFFF", 3, 0.35 * a);
  if (!draw.built && !dead) pen.line(path.slice(Math.max(0, first * wireSteps - 10), Math.min(path.length, last * wireSteps + 11)), tone, 7, a);
  if (!draw.built && !still && !dead) {
    for (let z = 0; z < 6; z++) {
      const p = path[Math.floor(((t * 0.22 + z * 0.018) % 1) * (path.length - 1))];
      pen.lamp(p[0], p[1], 44 - z * 6, "#FFFFFF", a * (1 - z * 0.15));
    }
  }
  draw.balls.forEach((ball, j) => {
    const on = draw.lit.includes(j);
    const [x, y] = seat(j);
    const r = on ? 92 : 46;
    if (!on) disc(pen, x, y, r, "#0C0F18", a);
    if (ball.off) pen.lamp(x, y, r, "stone", 0.12 * a);
    else pen.swarm(x, y, on ? 74 : 36, still ? 3 + j : t, a * (on ? 1 : 0.7), { n: on ? 1700 : 420, c: ball.tone, w: 0.8, j: 0.06, wait: true });
    if (draw.built || ball.off) dashedRing(pen, x, y, r, a * (on ? 1 : 0.6));
    else pen.arc(x, y, r, 0, 6.3, on ? ball.tone : "stone", on ? 4 : 2.4, a * (on ? 1 : 0.6));
    pen.text(ball.name, x, y + 140, !on ? 34 : pen.wide(ball.name, 42, 700) > widestName ? 36 : 42, on && !ball.off ? lookTheme.ink : lookTheme.soft, a, "center", 700);
    if (ball.time !== null) pen.text(ball.time.replace("under ", "<"), x, y + 184, 32, on && !ball.off ? ball.tone : lookTheme.soft, a, "center", 500);
  });
  pen.settle(a);
  if (draw.waves === null || draw.built || dead) return;
  const [x, y] = seat(draw.waves === "in" ? 0 : 5);
  for (let q = 0; q < 3; q++) {
    const f = still ? 0.2 + q * 0.25 : (t * 0.8 + q / 3) % 1;
    if (draw.waves === "in") pen.arc(x, y, 96 + f * 32, 2.2, 4.1, tone, 3, a * (1 - f));
    else pen.arc(x, y, 104 + f * 50, -0.8, 0.8, tone, 3, a * (1 - f));
  }
}

/** @param {number} n @returns {Point[]} */
function middles(n) {
  if (n === 1) return [[0, 0, 0]];
  return Array.from({ length: n }, (_, i) => {
    const turn = -Math.PI / 2 - 0.9 + (i / n) * Math.PI * 2;
    return [Math.cos(turn), i % 2 ? 0.35 : -0.35, -Math.sin(turn) * 0.86];
  });
}

/** @type {Map<string, { dots: Dot[], middles: Point[] }>} */
const laid = new Map();

/** @param {Brain} draw @returns {{ dots: Dot[], middles: Point[] }} */
export function layBrain(draw) {
  const key = draw.folders.map((folder) => folder.dots).join("/");
  const kept = laid.get(key);
  if (kept !== undefined) return kept;
  const roll = noiseFrom(12);
  const mids = middles(draw.folders.length);
  /** @type {Dot[]} */
  const dots = [];
  draw.folders.forEach((folder, at) => {
    const [mx, my, mz] = mids[at];
    const wide = draw.folders.length === 1 ? 1.05 : 0.34 + 0.34 * Math.sqrt(folder.dots / mostDots) * 1.5;
    for (let i = 0; i < folder.dots; i++) {
      const z = 1 - (2 * (i + 0.5)) / folder.dots;
      const q = Math.sqrt(1 - z * z);
      const b = wide * (0.72 + roll() * 0.45);
      dots.push({ x: mx * 0.74 + q * Math.cos(i * golden + at) * b, y: my * 0.74 + q * Math.sin(i * golden + at) * b, z: mz * 0.74 + z * b, folder: at, size: roll() });
    }
  });
  if (laid.size > 12) laid.clear();
  laid.set(key, { dots, middles: mids.map(([x, y, z]) => [x * 0.74, y * 0.74, z * 0.74]) });
  return /** @type {{ dots: Dot[], middles: Point[] }} */ (laid.get(key));
}

/** @param {Pen} pen @param {Brain} draw @param {number} t @param {number} a @param {number} spin */
function paintBrain(pen, draw, t, a, spin) {
  const { dots, middles: mids } = layBrain(draw);
  const turn = 0.32 * Math.sin(t * 0.22) + spin;
  const R = 300, c = Math.cos(turn), s = Math.sin(turn);
  /** @param {number} x @param {number} y @param {number} z @returns {[number, number, number]} */
  const at = (x, y, z) => {
    const X = x * c - y * s, D = x * s + y * c;
    return [1250 + X * R * 1.22, 540 - (z * 0.92 - D * 0.2) * R, D];
  };
  const hubs = mids.map(([x, y, z]) => at(x, y, z));
  const seen = dots.map((dot) => at(dot.x, dot.y, dot.z));
  const kept = 1 - ease(pen.scatter * 1.4);
  dots.forEach((dot, i) => {
    const [x, y, d] = seen[i];
    pen.line([hubs[dot.folder], [x, y]], draw.folders[dot.folder].tone, 1.4, a * kept * (0.2 + 0.12 * (d + 1)), { flat: 1 });
  });
  for (const link of draw.links) {
    const mine = dots.map((dot, i) => (dot.folder === link.a ? i : -1)).filter((i) => i >= 0);
    const theirs = dots.map((dot, i) => (dot.folder === link.b ? i : -1)).filter((i) => i >= 0);
    const tone = draw.folders[link.a].tone, other = draw.folders[link.b].tone;
    const [ax, ay] = hubs[link.a], [bx, by] = hubs[link.b];
    const long = Math.hypot(bx - ax, by - ay) || 1;
    if (mine.length === 0 || theirs.length === 0) continue;
    for (let q = 0; q < link.strands; q++) {
      const bow = (q - (link.strands - 1) / 2) * 20;
      /** @type {Point[]} */
      const bend = Array.from({ length: 13 }, (_, i) => {
        const u = i / 12, lift = Math.sin(u * Math.PI) * bow;
        return [mix(ax, bx, u) - ((by - ay) / long) * lift, mix(ay, by, u) + ((bx - ax) / long) * lift];
      });
      pen.line(bend.slice(0, 7), tone, 2, 0.65 * a * kept, { flat: 1 });
      pen.line(bend.slice(6), other, 2, 0.65 * a * kept, { flat: 1 });
    }
  }
  dots.forEach((dot, i) => {
    const [x, y] = seen[i];
    if (pen.scatter > 0.02) {
      const w = 9 + dot.size * 9;
      pen.grain([[x - w, y - w], [x + w, y - w], [x + w, y + w], [x - w, y + w]], pen.colour(draw.folders[dot.folder].tone), i * 37 + 5, 34, pen.scatter, 1.3);
    }
    pen.lamp(x, y, 12 + dot.size * 16 + seen[i][2] * 5, draw.folders[dot.folder].tone, a * kept * (0.68 + 0.3 * seen[i][2]));
    disc(pen, x, y, 2.6, "#FFFFFF", a * kept * (0.5 + 0.3 * seen[i][2]));
  });
  pen.settle(a);
  const labels = draw.folders.map((folder, i) => {
    const [x, y] = hubs[i];
    pen.lamp(x, y, 46, folder.tone, 0.7 * a);
    const name = pen.clip(folder.name, 330, 38, 700);
    const half = pen.wide(name, 38, 700) / 2;
    const dx = x - 1250, dy = y - 540;
    const far = draw.folders.length === 1 ? 0 : Math.hypot(dx, dy) || 1;
    const X = Math.max(712 + half, Math.min(1812 - half, x + (far === 0 ? 0 : (dx / far) * (40 + half * 0.8))));
    return { name, half, x: X, y: y + (far === 0 ? 90 : (dy / far) * 96) };
  });
  spread(labels);
  labels.forEach((label, i) => {
    pen.text(label.name, label.x, label.y - 18, 38, draw.folders[i].tone, a, "center", 700);
    pen.text(String(draw.folders[i].count), label.x, label.y + 22, 30, lookTheme.soft, a, "center", 500, true);
  });
}

/** @type {WeakMap<object, { spin: number, box: [number, number, number, number] }>} */
const boxes = new WeakMap();

/** @param {Brain} draw @param {number} spin @returns {[number, number, number, number]} */
function brainBox(draw, spin) {
  const kept = boxes.get(draw);
  if (kept !== undefined && kept.spin === spin) return kept.box;
  const { dots, middles: mids } = layBrain(draw);
  const bow = draw.links.reduce((most, link) => Math.max(most, (link.strands - 1) * 10), 0);
  const round = Math.max(54, bow + 12);
  let x0 = 696, y0 = 178, x1 = 1828, y1 = 900;
  for (let i = -32; i <= 32; i++) {
    const turn = 0.01 * i + spin, c = Math.cos(turn), s = Math.sin(turn);
    /** @param {number} x @param {number} y @param {number} z @param {number} reach */
    const hold = (x, y, z, reach) => {
      const X = 1250 + (x * c - y * s) * 366, Y = 540 - (z * 0.92 - (x * s + y * c) * 0.2) * 300;
      x0 = Math.min(x0, X - reach);
      x1 = Math.max(x1, X + reach);
      y0 = Math.min(y0, Y - reach);
      y1 = Math.max(y1, Y + reach);
    };
    for (const [x, y, z] of mids) hold(x, y, z, round);
    for (const dot of dots) hold(dot.x, dot.y, dot.z, 50);
  }
  /** @type {[number, number, number, number]} */
  const box = [Math.max(0, x0), Math.max(0, y0), Math.min(1920, x1), Math.min(1080, y1)];
  boxes.set(draw, { spin, box });
  return box;
}

/** @param {{ half: number, x: number, y: number }[]} labels */
export function spread(labels) {
  for (let pass = 0; pass < 12; pass++) {
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const one = labels[i], two = labels[j];
        const down = 84 - Math.abs(one.y - two.y);
        if (down <= 0 || Math.abs(one.x - two.x) >= one.half + two.half + 14) continue;
        const [up, low] = one.y <= two.y ? [one, two] : [two, one];
        up.y -= down / 2 + 0.5;
        low.y += down / 2 + 0.5;
      }
    }
    for (const label of labels) label.y = Math.max(232, Math.min(846, label.y));
  }
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits: (_tab, draw) => isWire(draw) || isBrain(draw),
  paint(pen, f) {
    const draw = /** @type {Record<string, any>} */ (f.draw);
    if (isWire(draw)) paintWire(pen, draw, f.t, f.a, f.still);
    else if (isBrain(draw)) paintBrain(pen, draw, f.still ? 1 : f.t, f.a, f.spin);
  },
  moves(f) {
    const draw = /** @type {Record<string, any>} */ (f.draw ?? {});
    if (isWire(draw)) return [draw.waves === "in" ? 676 : 712, 362, draw.waves === "out" ? 1918 : 1860, 724];
    if (isBrain(draw)) return brainBox(draw, f.spin);
    return null;
  },
  bare(pen, f) {
    pen.line(path, "stone", 2, 0.7 * f.a);
    for (let j = 0; j < 6; j++) {
      const [x, y] = seat(j);
      disc(pen, x, y, 60, pen.laid(lookTheme.bg, lookColours.slab, bareFill), f.a);
      pen.arc(x, y, 60, 0, 6.3, "stone", 2, f.a);
    }
  },
};
