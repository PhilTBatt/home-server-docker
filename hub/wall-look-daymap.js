// @ts-check
import { ease, lookTheme, mix, noiseFrom } from "./wall-look-pen.js";
import { fullMoon } from "./wall-look-things.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").Point} Point */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {{ k: "walk" | "ride" | "gap", from: number, to: number, p: Point[] }} Piece */
/** @typedef {{ name: string, home: boolean, x: number, y: number }} Place */
/** @typedef {{ pieces: Piece[], places: Place[] }} DayTrail */
/** @typedef {{ k: "walk" | "ride" | "gap", from: number, to: number, q: Point[], ends: number[] }} Laid */
/** @typedef {{ x: number, y: number, X: number, Y: number }} Seat */

const kinds = ["map", "line", "days", "beads", "night"];
/** @type {[number, number, number, number][]} */
const bumps = [[44, 6, 11, 1], [6, 16, 9, 0.7], [62, 52, 12, 0.95], [90, 52, 9, 0.7], [30, 14, 7, 0.55], [98, 28, 8, 0.5], [4, 58, 8, 0.4]];
const tidePlaces = { out: [760, 925, 1080], in: [1420, 1580, 1748] };
/** @type {WeakMap<object, { laid: Laid[], seats: Seat[] }>} */
const laidOut = new WeakMap();

/** @param {number} x @param {number} y @returns {number} */
export function heightAt(x, y) {
  let z = 0;
  for (const [a, b, s, h] of bumps) z += h * Math.exp(-((x - a) ** 2 + ((y - b) * 1.25) ** 2) / (2 * s * s));
  return z * 8 + 0.3 * Math.sin(x / 4.1) * Math.cos(y / 3.3);
}

/** @param {number} x @param {number} y @param {number} [up] @returns {Point} */
function onLand(x, y, up = 0.25) {
  return [x - 50, y - 30, heightAt(x, y) + up];
}

/** @param {Point} p @returns {Point} */
export function landOf([x, y]) {
  return [3 + x * 0.094, 3 + (y / 560) * 54];
}

/** @param {Point[]} q @param {number} [rounds] @returns {Point[]} */
export function rounded(q, rounds = 2) {
  let out = q;
  for (let i = 0; i < rounds && out.length > 2; i++) {
    /** @type {Point[]} */
    const next = [out[0]];
    for (let j = 0; j < out.length - 1; j++) {
      const [a, b] = [out[j], out[j + 1]];
      if (j > 0) next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      if (j < out.length - 2) next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    next.push(out[out.length - 1]);
    out = next;
  }
  return out;
}

/** @param {Point[]} q @param {number} [step] @returns {Point[]} */
function closer(q, step = 2) {
  /** @type {Point[]} */
  const out = [q[0]];
  for (let i = 1; i < q.length; i++) {
    const n = Math.max(1, Math.ceil(Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]) / step));
    for (let j = 1; j <= n; j++) out.push([mix(q[i - 1][0], q[i][0], j / n), mix(q[i - 1][1], q[i][1], j / n)]);
  }
  return out;
}

/** @param {Pen} pen */
function dayCamera(pen) {
  pen.camera(-0.12, 0.74, 11, 1205, 540, 0.0062);
}

/** @param {Seat} a @param {Seat} b @returns {number} */
function over(a, b) {
  return Math.max(0, Math.min(a.x + a.X, b.x + b.X) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.Y, b.y + b.Y) - Math.max(a.y, b.y));
}

const offsets = [[-40, -150], [60, -150], [-120, -130], [130, -90], [180, -50], [-170, -80], [0, -210], [190, -140], [-190, -160], [0, 96], [150, 80], [-150, 80], [240, 20], [-240, 20]];

/** @param {Point} a @param {Point} b @param {Point} c @param {Point} d @returns {boolean} */
function crosses(a, b, c, d) {
  const side = (/** @type {Point} */ p, /** @type {Point} */ q, /** @type {Point} */ r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** @param {{ name: string, x: number, y: number }[]} spots @param {Point[]} [way] @returns {Point[]} */
export function labelSeats(spots, way = []) {
  /** @type {Seat[]} */
  const taken = [];
  /** @type {[Point, Point][]} */
  const stems = [];
  const rings = spots.map((one) => ({ x: one.x - 34, y: one.y - 24, X: 68, Y: 48 }));
  return spots.map((one, index) => {
    const wide = Math.max(90, one.name.length * 25);
    let best = { cost: Infinity, x: one.x, y: one.y - 150 };
    for (const [dx, dy] of offsets) {
      const x = Math.max(690 + wide / 2, Math.min(1840 - wide / 2, one.x + dx));
      const y = Math.max(222, Math.min(872, one.y + dy));
      const box = { x: x - wide / 2 - 8, y: y - 30, X: wide + 16, Y: 60 };
      const cost = taken.reduce((sum, seat) => sum + over(box, seat) * 6, 0) + rings.reduce((sum, ring, at) => sum + over(box, ring) * (at === index ? 6 : 3), 0) + Math.hypot(x - one.x, y - one.y) * 2 + (dy > 0 ? 90 : 0) + stems.filter(([from, to]) => crosses(from, to, [one.x, one.y], [x, y])).length * 500 + way.filter(([X, Y]) => X > box.x && X < box.x + box.X && Y > box.y && Y < box.y + box.Y).length * 30;
      if (cost < best.cost) best = { cost, x, y };
    }
    stems.push([[one.x, one.y], [best.x, best.y]]);
    taken.push({ x: best.x - wide / 2 - 8, y: best.y - 30, X: wide + 16, Y: 60 });
    return [best.x, best.y];
  });
}

/** @param {Pen} pen @param {DayTrail} trail */
function layTrail(pen, trail) {
  const had = laidOut.get(trail);
  if (had !== undefined) return had;
  dayCamera(pen);
  const laid = trail.pieces.map((piece) => {
    const q = closer(rounded(piece.p.map(landOf))).map(([x, y]) => pen.project(onLand(x, y, 0.5)));
    const ends = [0];
    for (let i = 1; i < q.length; i++) ends.push(ends[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
    return { k: piece.k, from: piece.from, to: piece.to, q, ends };
  });
  const spots = trail.places.map((place) => {
    const [x, y] = landOf([place.x, place.y]);
    const at = pen.project(onLand(x, y, 0.5));
    return { name: place.name, x: at[0], y: at[1] };
  });
  const words = labelSeats(spots, laid.flatMap((piece) => (piece.k === "gap" ? [] : piece.q)));
  const made = { laid, seats: spots.map((spot, i) => ({ x: spot.x, y: spot.y, X: words[i][0], Y: words[i][1] })) };
  laidOut.set(trail, made);
  return made;
}

/** @param {Laid} piece @param {number} share @returns {Point[]} */
export function partOf(piece, share) {
  if (share >= 1) return piece.q;
  const far = piece.ends[piece.ends.length - 1] * Math.max(0, share);
  let i = 1;
  while (i < piece.ends.length - 1 && piece.ends[i] < far) i++;
  const span = piece.ends[i] - piece.ends[i - 1];
  const z = span === 0 ? 0 : (far - piece.ends[i - 1]) / span;
  return [...piece.q.slice(0, i), [mix(piece.q[i - 1][0], piece.q[i][0], z), mix(piece.q[i - 1][1], piece.q[i][1], z)]];
}

/** @param {Laid[]} laid @param {number} minute @returns {Point | null} */
function dotAt(laid, minute) {
  const on = laid.filter((piece) => piece.from <= minute).at(-1);
  if (on === undefined) return laid[0]?.q[0] ?? null;
  return partOf(on, on.to === on.from ? 1 : Math.min(1, (minute - on.from) / (on.to - on.from))).at(-1) ?? null;
}

/** @param {Pen} pen @returns {Point[]} */
function edgeOf(pen) {
  /** @type {Point[]} */
  const edge = [];
  for (let x = 0; x <= 100; x += 2) edge.push([x, 0]);
  for (let y = 2; y <= 60; y += 2) edge.push([100, y]);
  for (let x = 98; x >= 0; x -= 2) edge.push([x, 60]);
  for (let y = 58; y > 0; y -= 2) edge.push([0, y]);
  return edge.map(([x, y]) => pen.project(onLand(x, y, 0)));
}

/** @param {Pen} pen @param {number} level @param {string} c @param {number} a @param {number} w */
function contour(pen, level, c, a, w) {
  const D = 1.5;
  const k = pen.k;
  k.beginPath();
  for (let y = 0; y < 60; y += D) {
    for (let x = 0; x < 100; x += D) {
      const v = [[x, y], [x + D, y], [x + D, y + D], [x, y + D]].map(([p, q]) => [Math.min(100, p), Math.min(60, q)]);
      const h = v.map(([p, q]) => heightAt(p, q));
      /** @type {Point[]} */
      const cut = [];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        if (h[i] < level === h[j] < level) continue;
        const f = (level - h[i]) / (h[j] - h[i]);
        cut.push(pen.project([v[i][0] + (v[j][0] - v[i][0]) * f - 50, v[i][1] + (v[j][1] - v[i][1]) * f - 30, level]));
      }
      if (cut.length !== 2) continue;
      k.moveTo(cut[0][0], cut[0][1]);
      k.lineTo(cut[1][0], cut[1][1]);
    }
  }
  k.globalAlpha = a;
  k.strokeStyle = pen.colour(c);
  k.lineWidth = w;
  k.stroke();
  k.globalAlpha = 1;
}

/** @param {Pen} pen @param {(pen: Pen) => void} paint @returns {HTMLCanvasElement} */
function apart(pen, paint) {
  const sheet = pen.makeCanvas(1920, 1080);
  const keep = pen.k;
  pen.k = /** @type {CanvasRenderingContext2D} */ (sheet.getContext("2d"));
  try {
    paint(pen);
  } finally {
    pen.k = keep;
  }
  return sheet;
}

/** @param {Pen} pen @returns {HTMLCanvasElement} */
function landSheet(pen) {
  return pen.keep("day-land", () => apart(pen, () => {
    dayCamera(pen);
    /** @type {Point[]} */
    const near = [];
    for (let x = 0; x <= 100; x += 2) near.push([x, 60]);
    pen.area([...near.map(([x, y]) => pen.project(onLand(x, y, 0))), ...[...near].reverse().map(([x, y]) => pen.project([x - 50, y - 30, -4]))], "#0E1420", 1);
    for (let y = 0; y < 60; y += 1.5) {
      for (let x = 0; x < 100; x += 2) {
        const q = [[x, y], [x + 2, y], [x + 2, y + 1.5], [x, y + 1.5]].map(([a, b]) => pen.project(onLand(a, b, 0)));
        const h = heightAt(x + 1, y + 0.75);
        const dx = (heightAt(x + 2, y) - heightAt(x, y)) / 2;
        const dy = (heightAt(x, y + 1.5) - heightAt(x, y)) / 1.5;
        const c = pen.shade(pen.blend(h < 3 ? "#14313A" : "#2E3560", h < 3 ? "#2E3560" : "#7A4A5E", h < 3 ? Math.max(0, h) / 3 : Math.min(1, (h - 3) / 5)), Math.max(0.4, Math.min(1.3, 0.9 - dx * 0.8 - dy * 0.25)));
        pen.area(q, c, 1);
        pen.k.strokeStyle = c;
        pen.k.lineWidth = 1;
        pen.path(q, true);
        pen.k.stroke();
      }
    }
    for (let i = 0; i < 10; i++) contour(pen, 0.8 * (i + 1), pen.blend("#3BB6A8", i < 5 ? "#8B7BFF" : "#FF9E6B", i < 5 ? i / 5 : 1 - (9 - i) / 6), 0.35 + i * 0.055, 1.7);
    pen.line(edgeOf(pen), "#7FD6E8", 2, 0.8, { shut: 1 });
  }));
}

/** @param {Pen} pen @param {DayTrail} trail @returns {HTMLCanvasElement} */
function lightSheet(pen, trail) {
  const key = JSON.stringify(trail.places);
  const had = pen.kept.get("day-lights");
  if (had?.key === key) return had.sheet;
  const sheet = apart(pen, () => {
    dayCamera(pen);
    const roll = noiseFrom(4);
    for (const place of trail.places) {
      const [cx, cy] = landOf([place.x, place.y]);
      for (let i = 0; i < 46; i++) {
        const g = roll() * 6.283;
        const r = 1.5 + 9 * Math.sqrt(roll());
        const x = cx + Math.cos(g) * r, y = cy + Math.sin(g) * r * 0.8;
        if (x < 1 || x > 99 || y < 1 || y > 59) continue;
        const [X, Y] = pen.project(onLand(x, y, 0.3));
        pen.lamp(X, Y, 5 + roll() * 5, "#FFD27A", 0.35 + roll() * 0.45);
      }
    }
  });
  pen.kept.set("day-lights", { key, sheet });
  return sheet;
}

/** @param {LookFrame} f @returns {DayTrail} */
function trailOf(f) {
  return /** @type {DayTrail} */ (Object.values(f.draws).find((draw) => draw?.map)?.map ?? { pieces: [], places: [] });
}

/** @param {LookFrame} f @param {string} tab @returns {Record<string, any>} */
function drawOf(f, tab) {
  return f.draws[tab] ?? { kind: "none" };
}

/** @param {Record<string, any>} draw @returns {string} */
function groupOf(draw) {
  return draw.kind === "days" && draw.rail === true ? "map" : draw.kind;
}

/** @param {LookFrame} f @param {string} tab @returns {string} */
function toneOf(f, tab) {
  return f.page.tabs.find((one) => one.id === tab)?.body?.tone ?? "jarvis";
}

/** @param {Pen} pen @param {LookFrame} f @param {string} was @param {string} is @param {number} e @param {number} a */
function mapScene(pen, f, was, is, e, a) {
  const k = pen.k;
  const trail = trailOf(f);
  const before = drawOf(f, was), after = drawOf(f, is);
  const railWas = before.kind === "days" ? 1 : 0, railIs = after.kind === "days" ? 1 : 0;
  const rail = mix(railWas, railIs, e);
  const end = Math.max(0, ...trail.pieces.map((piece) => piece.to));
  const upto = mix(railWas ? end : before.upto, railIs ? end : after.upto, e);
  k.globalAlpha = a;
  k.drawImage(landSheet(pen), 0, 0);
  if (trail.places.length > 0) k.drawImage(lightSheet(pen, trail), 0, 0);
  k.globalAlpha = 1;
  const { laid, seats } = layTrail(pen, trail);
  for (const piece of laid) {
    const ride = piece.k === "ride";
    const c = ride ? "civic" : "watch";
    if (piece.k === "gap") {
      for (let i = 0; i + 1 < piece.q.length; i += 3) pen.line([piece.q[i], piece.q[i + 1]], "soft", 2.4, a * 0.45, { flat: 1 });
      continue;
    }
    pen.line(piece.q, c, ride ? 6 : 5, a * 0.3 * (1 - rail * 0.5));
    const share = piece.to === piece.from ? (upto >= piece.to ? 1 : 0) : Math.min(1, (upto - piece.from) / (piece.to - piece.from));
    if (share > 0) pen.line(partOf(piece, share), c, ride ? 8 + rail * 4 : 6, a * (ride ? 1 : 1 - rail * 0.6));
  }
  if (rail > 0.01) {
    for (const piece of laid.filter((one) => one.k === "ride" && one.ends[one.ends.length - 1] > 80)) {
      const long = piece.ends[piece.ends.length - 1];
      for (const o of [0, 0.5]) {
        const head = (f.t * 0.09 + o) % 1;
        const all = partOf(piece, head);
        const tail = partOf(piece, Math.max(0, head - 60 / long)).length - 1;
        pen.line(all.slice(Math.max(0, tail)), "#FFFFFF", 9, a * rail);
        const tip = all[all.length - 1];
        pen.lamp(tip[0], tip[1], 40, "#FFFFFF", a * rail);
      }
    }
  }
  const c = pen.colour(toneOf(f, is));
  seats.forEach((seat, i) => {
    const place = trail.places[i];
    const g = mix(before.at === i ? 1 : 0, after.at === i ? 1 : 0, e);
    const col = after.at === i ? c : lookTheme.soft;
    for (const r of [15, 26 + 5 * Math.sin(f.t * 3) * g]) pen.arc(seat.x, seat.y, r, 0, 6.3, col, 3, a * (r > 15 ? 0.3 + 0.6 * g : 1), 0.55);
    pen.line([[seat.x, seat.y], [seat.X, seat.Y + (seat.Y < seat.y ? 24 : -26)]], col, 2.2, a * (0.5 + 0.5 * g));
    pen.text(place.name, seat.X, seat.Y, mix(32, 44, g), after.at === i ? lookTheme.ink : lookTheme.soft, a, "center", g > 0.5 ? 700 : 500);
    pen.lock(seat.x, seat.y, 86, 62, col, a * g, g);
  });
  const dot = dotAt(laid, upto);
  if (dot !== null) {
    pen.lamp(dot[0], dot[1], 46, "#FFFFFF", a * (1 - rail));
    pen.lamp(dot[0], dot[1], 90, c, a * 0.7 * (1 - rail));
  }
  if (rail > 0.01 && Array.isArray(after.marks ?? before.marks)) dayDots(pen, after.marks ?? before.marks, a * rail);
}

/** @param {Record<string, any>} mark @returns {string} */
function markTone(mark) {
  return mark.state === "late" ? "next" : mark.state === "ok" ? "watch" : "slab";
}

/** @param {Pen} pen @param {Record<string, any>[]} marks @param {number} a */
function dayDots(pen, marks, a) {
  const from = 1824 - marks.length * 34;
  marks.forEach((mark, i) => {
    const x = from + 17 + i * 34;
    pen.lamp(x, 846, 24, markTone(mark), a * 0.8);
    pen.arc(x, 846, mark.state === "late" ? 11 : 8, 0, 6.3, markTone(mark), 4, a);
  });
}

/** @param {number} n @param {number} i @returns {number} */
export function along(n, i) {
  return n < 2 ? 0.5 : mix(0.06, 0.94, i / (n - 1));
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>[]} beads @param {string[]} hills @param {(i: number) => number} lit @param {number} a */
function beadScene(pen, f, beads, hills, lit, a) {
  pen.hills(f.t, a * 0.85, hills, 80);
  beads.forEach((bead, i) => {
    const g = ease(a * 1.6 - i * 0.08);
    const half = pen.wide(bead.name, 32, 500, true) / 2;
    const x = Math.max(700 + half, Math.min(1822 - half, 700 + along(beads.length, i) * 1120));
    pen.bead((x - 700) / 1120, 2, f.t, 80, 60 + (i % 2) * 120, g, bead.time, bead.name, bead.tone, lit(i) > 0.5);
  });
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw @param {number} a */
function daysScene(pen, f, draw, a) {
  /** @type {Record<string, any>[]} */
  const marks = draw.marks;
  const days = [...new Set(marks.map((mark) => mark.day))];
  const ways = ["morning", "evening"].filter((way) => marks.some((mark) => mark.way === way));
  const rails = ways.length === 0 ? ["morning"] : ways;
  rails.forEach((way, row) => {
    const y = rails.length === 1 ? 560 : 410 + row * 270;
    pen.lamp(1262, y, 420, "civic", a * 0.1);
    for (let x = 712; x <= 1824; x += 38) pen.line([[x, y - 14], [x, y + 14]], "slab", 3, a * 0.35, { flat: 1 });
    for (const o of [-8, 8]) pen.line([[700, y + o], [1824, y + o]], "civic", 3, a * 0.8);
    pen.text(way === "morning" ? "Going in" : "Coming home", 700, y - 112, 34, lookTheme.soft, a, "left", 500, true);
    const run = ((f.t * 0.05 + row * 0.5) % 1) * 1240 + 640;
    if (run > 700 && run < 1800) pen.line([[run - 60, y], [run, y]], "#FFFFFF", 9, a * 0.7);
    marks.filter((mark) => mark.way === way).forEach((mark) => {
      const gap = Math.min(150, 1060 / Math.max(1, days.length - 1));
      const x = 732 + (days.length === 1 ? 530 : days.indexOf(mark.day) * gap);
      const c = markTone(mark);
      const late = mark.state === "late";
      pen.lamp(x, y, late ? 62 : 40, c, a);
      pen.arc(x, y, late ? 16 : 12, 0, 6.3, "#FFFFFF", 4, a);
      pen.arc(x, y, late ? 9 : 6, 0, 6.3, c, late ? 9 : 7, a);
      if (gap >= 46 || days.indexOf(mark.day) % 2 === 0) pen.text(mark.day, x, y + 56, 30, lookTheme.soft, a, "center", 500);
      if (late && mark.late !== null) pen.text(`${mark.late} min`, x, y - 52, 30, "next", a, "center", 700);
    });
  });
}

/** @param {number} x @param {number} layer @param {number} t @returns {number} */
function tideAt(x, layer, t) {
  return 720 + layer * 44 - 81 * ((x - 1250) / 620) ** 2 + Math.sin(x / 130 + t * 0.6 + layer) * (11 - layer * 2);
}

/** @param {Pen} pen @param {LookFrame} f @param {Record<string, any>} draw @param {number} a */
function nightScene(pen, f, draw, a) {
  const { t } = f;
  const k = pen.k;
  k.fillStyle = "#FFFFFF";
  for (let q = 0; q < 70; q++) {
    k.globalAlpha = a * (0.3 + 0.6 * Math.abs(Math.sin(t * 0.7 + q)));
    k.fillRect(680 + pen.u[q] * 1240, 150 + pen.v[q] * 330, 2.5, 2.5);
  }
  k.globalAlpha = 1;
  fullMoon(pen, 1250, 250, 76, a);
  for (const [x, y, r] of [[-22, 14, 15], [24, -20, 11], [18, 28, 9]]) {
    k.globalAlpha = 0.25 * a;
    k.fillStyle = "#8F8AB8";
    k.beginPath();
    k.arc(1250 + x, 250 + y, r, 0, 7);
    k.fill();
  }
  k.globalAlpha = 1;
  for (let layer = 0; layer < 4; layer++) {
    /** @type {Point[]} */
    const q = [];
    for (let x = 0; x <= 1920; x += 20) q.push([x, tideAt(x, layer, t)]);
    const shut = [...q, [1920, 1080], [0, 1080]];
    pen.area(shut, layer ? "#1B1547" : "#0B0A1C", a * (layer ? 0.35 : 0.85));
    pen.area(shut, "civic", a * 0.06);
    pen.line(q, layer === 0 ? "civic" : "#6F62D8", layer === 0 ? 3.4 : 1.6, a * (1 - layer * 0.2));
  }
  for (let q = 0; q < 9; q++) {
    const w = 90 - q * 7 + 14 * Math.sin(t * 1.3 + q);
    pen.line([[1250 - w, 742 + q * 17], [1250 + w, 742 + q * 17]], "#EDE9FF", 3, a * (0.5 - q * 0.045));
  }
  const all = [...draw.out, ...draw.in];
  const step = all.every((item) => pen.wide(item.name, 31, 500, true) <= 168) ? 40 : 78;
  if (draw.out.length > 0) pen.text("Today, going out", 700, 400, 34, lookTheme.soft, a, "left", 500, true);
  if (draw.in.length > 0) pen.text("Tomorrow, coming in", 1824, 400, 34, lookTheme.ink, a, "right", 500, true);
  for (const side of /** @type {("out" | "in")[]} */ (["out", "in"])) {
    /** @type {{ time: string, name: string, tone: string }[]} */
    const items = draw[side].slice(0, 3);
    items.forEach((item, i) => {
      const at = side === "in" ? 3 - items.length + i : i;
      const x = tidePlaces[side][at];
      const y = tideAt(x, 0, t);
      const A = a * (side === "out" ? 0.62 : 1);
      const top = (step === 40 ? 470 : 456) + (side === "out" ? at : 2 - at) * step;
      pen.line([[x, y], [x, Math.min(y, top + 60)]], item.tone, 2.2, A);
      pen.lamp(x, y, 30, item.tone, A);
      pen.arc(x, y, 8, 0, 6.3, "#FFFFFF", 3, A);
      const name = pen.clip(item.name, 240, 31, 500, true);
      const half = pen.wide(name, 31, 500, true) / 2;
      const mid = Math.max(700 + half, Math.min(1822 - half, x));
      pen.text(item.time, mid, top, 40, lookTheme.ink, A, "center", 700);
      pen.text(name, mid, top + 38, 31, lookTheme.soft, A, "center", 500, true);
    });
  }
}

/** @param {Pen} pen @param {LookFrame} f @param {string} was @param {string} is @param {number} e @param {number} a */
function scene(pen, f, was, is, e, a) {
  const draw = drawOf(f, is);
  const group = groupOf(draw);
  if (group === "map") mapScene(pen, f, was, is, e, a);
  else if (group === "line") beadScene(pen, f, draw.beads, ["civic", "voice", "field", "voice", "watch"], (i) => mix(drawOf(f, was).on === i ? 1 : 0, draw.on === i ? 1 : 0, e), a);
  else if (group === "beads") beadScene(pen, f, draw.beads, ["civic", "voice", "jarvis", "voice", "watch"], (i) => (draw.beads[i].on ? 1 : 0), a);
  else if (group === "days") daysScene(pen, f, draw, a);
  else if (group === "night") nightScene(pen, f, draw, a);
}

/** @param {any} beads @returns {boolean} */
function areBeads(beads) {
  return Array.isArray(beads) && beads.length <= 8 && beads.every((one) => typeof one?.time === "string" && typeof one.name === "string" && typeof one.tone === "string");
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 1,
  fits(_tab, draw) {
    if (!kinds.includes(draw.kind)) return false;
    if (draw.kind === "map") return typeof draw.upto === "number";
    if (draw.kind === "days") return Array.isArray(draw.marks) && draw.marks.length <= 40;
    if (draw.kind === "night") return areBeads(draw.out) && areBeads(draw.in);
    return areBeads(draw.beads);
  },
  paint(pen, f) {
    const was = groupOf(drawOf(f, f.from)), is = groupOf(drawOf(f, f.tab));
    if (f.from === f.tab || was === is) return scene(pen, f, f.from, f.tab, f.e, f.a);
    const out = 1 - ease(f.e * 2), back = ease(f.e * 2 - 1);
    if (out > 0.01) scene(pen, f, f.from, f.from, 1, f.a * out);
    if (back > 0.01) scene(pen, f, f.tab, f.tab, 1, f.a * back);
  },
  bare(pen, f) {
    dayCamera(pen);
    pen.line(edgeOf(pen), "slab", 2, f.a * 0.7, { shut: 1 });
    for (const level of [2.4, 4.8]) contour(pen, level, "slab", f.a * 0.4, 1.5);
  },
};
