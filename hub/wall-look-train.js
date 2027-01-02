// @ts-check
import { daysScene, marksMost } from "./wall-look-days.js";
import { ease, lookTheme } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {{ name: string, time: string | null, gone: boolean, off: boolean, me: "on" | "off" | null, you: boolean }} Stop */
/** @typedef {{ stops: Stop[], at: number | null, mark: { head: string, under: string } | null, bus?: boolean }} Line */
/** @typedef {{ time: string, word: string, tone: string, cancelled: boolean, under: string | null, bus?: boolean }} Waiting */
/** @typedef {{ words: string, size: number, y: number, tone: "name" | "time" | "you" | "off" | "soft", weight: number, body: boolean }} Written */
/** @typedef {{ line: number, stop: number, x: number, wide: number, dx: number, rows: Written[], strong: boolean }} Label */
/** @typedef {{ x0: number, x1: number, y: number, left: number, right: number, back: number, front: number, L: number }} Track */

export const mostStops = 60;
const yaw = 0.3;
const pitch = 0.56;
const size = 52;
const leftEdge = 704;
const rightEdge = 1820;

/** @type {Track} */
const alone = { x0: -9, x1: 9, y: 0, left: -10.8, right: 10.8, back: -2.6, front: 2.8, L: 0 };
/** @type {Track[]} */
const joined = [
  { x0: -9.4, x1: 0, y: -2, left: -10.8, right: 1.7, back: -4, front: 0.5, L: 0 },
  { x0: 0, x1: 9.2, y: 2, left: -1.7, right: 10.8, back: 0.5, front: 4.7, L: 3 },
];

/** @param {number} lines */
const tracksOf = (lines) => (lines > 1 ? joined : [alone]);
/** @param {number} lines */
const middleOf = (lines) => (lines > 1 ? 556 : 598);

/** @param {Track} track @param {number} count @param {number} index */
export function placeOf(track, count, index) {
  return count < 2 ? track.x0 : track.x0 + ((track.x1 - track.x0) * index) / (count - 1);
}

/** @param {Pen} pen @param {Track} track */
function bed(pen, track) {
  pen.box(track.left, track.back, -0.4, track.right - track.left, track.front - track.back, 0.4, "slab", { L: -2, fl: 0.8 });
  const sleepers = Math.round((track.right - track.left - 0.6) / 0.64);
  for (let q = 0; q <= sleepers; q++) pen.wire([[track.left + 0.3 + q * 0.64, track.y - 0.75, 0.02], [track.left + 0.3 + q * 0.64, track.y + 0.75, 0.02]], "post", 2, { L: -1, plain: 1 });
  for (const y of [-0.5, 0.5]) pen.wire([[track.left, track.y + y, 0.05], [track.right, track.y + y, 0.05]], "line", 2.6, { L: -1 });
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} s @param {string} c @param {number} L @param {number} [a] */
function train(pen, x, y, s, c, L, a = 1) {
  const long = 2.4 * s;
  const tall = 1.5 * Math.max(0.72, s);
  pen.box(x - long - 0.1 * s, y - 0.62, 0.22, long, 1.24, tall, c, { win: 5, a, L });
  pen.box(x, y - 0.62, 0.22, long, 1.24, tall, c, { win: 6, a, L });
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} s @param {string} c @param {number} L @param {number} [a] */
function bus(pen, x, y, s, c, L, a = 1) {
  pen.box(x - 1.6 * s, y - 0.62, 0.22, 3.2 * s, 1.24, 1.5 * Math.max(0.72, s), c, { win: 5, a, L });
}

/** @param {Track} track @param {number} count */
const trainSize = (track, count) => Math.max(0.5, Math.min(1, (track.x1 - track.x0) / Math.max(1, count - 1) / 4.5));

/** @param {Line[]} lines @param {number} line @param {number} index @returns {boolean} */
const isJoin = (lines, line, index) => lines.length > 1 && line === 0 && index === lines[0].stops.length - 1;

/** @param {Pen} pen @param {Line[]} lines @param {number} line @param {number} index @param {number} most @param {number} rowsMost @returns {Written[]} */
function rowsFor(pen, lines, line, index, most, rowsMost) {
  const stop = lines[line].stops[index];
  const strong = stop.you;
  const join = isJoin(lines, line, index);
  const size = strong ? 38 : 34;
  const weight = strong ? 700 : 500;
  const names = pen.wrap(stop.name, most, size, rowsMost, weight, true);
  const step = line > 0 && index === lines[line].stops.length - 1 ? 34 : 38;
  /** @type {Written[]} */
  const rows = names.map((words, i) => ({ words, size, y: 74 + i * step, tone: strong ? "name" : "soft", weight, body: true }));
  let y = 74 + (names.length - 1) * step;
  /** @param {string} words @param {number} tall @param {Written["tone"]} tone @param {number} down */
  const add = (words, tall, tone, down) => {
    y += down;
    rows.push({ words, size: tall, y, tone, weight: 700, body: false });
  };
  if (stop.off) add("not stopping", 30, "off", 44);
  else if (join) {
    const next = lines[1].stops[0];
    if (stop.time !== null) add(`in ${stop.time}`, 36, "soft", 44);
    if (next.time !== null) add(`${lines[1].bus === true ? "bus" : "out"} ${next.time}`, 40, "time", stop.time === null ? 46 : 42);
  } else if (stop.time !== null) add(stop.gone ? `left ${stop.time}` : stop.time, strong ? 48 : stop.gone ? 34 : 42, stop.gone ? "soft" : strong ? "you" : "time", stop.gone || step < 38 ? 44 : 48);
  if (stop.you) add(lines[line].bus === true ? "you, by bus" : "you", 34, "you", stop.time === null ? 42 : 46);
  return rows;
}

/** @type {WeakMap<object, Label[]>} */
const kept = new WeakMap();

/** @param {Pen} pen @param {Line[]} lines @returns {Label[]} */
export function labelsFor(pen, lines) {
  const had = kept.get(lines);
  if (had !== undefined) return had;
  const tracks = tracksOf(lines.length);
  const was = pen.view;
  pen.camera(yaw, pitch, size, 1255, middleOf(lines.length));
  /** @type {{ line: number, stop: number, rank: number }[]} */
  const wanted = [];
  lines.forEach((line, j) => line.stops.forEach((stop, i) => {
    if (j > 0 && i === 0) return;
    const at = line.at === null ? null : Math.floor(line.at);
    const last = i === line.stops.length - 1;
    const rank = stop.you || stop.me === "on" ? 0 : isJoin(lines, j, i) ? 1 : last ? 2 : line.mark !== null && at === i ? 3 : line.mark !== null && at !== null && at + 1 === i ? 4 : i === 0 ? 5 : 6 + ((i * 7) % line.stops.length) / 100;
    wanted.push({ line: j, stop: i, rank });
  }));
  wanted.sort((a, b) => a.rank - b.rank);
  /** @type {[number, number, number, number][]} */
  const taken = [];
  /** @type {Label[]} */
  const labels = [];
  for (const { line, stop, rank } of wanted) {
    const strong = rank < 3;
    const track = tracks[line];
    const count = lines[line].stops.length;
    const [x, y] = pen.project([placeOf(track, count, stop), isJoin(lines, line, stop) ? 4.1 : track.y + 1.6, 0]);
    const gap = Math.abs(pen.project([1, 0, 0])[0] - pen.project([0, 0, 0])[0]) * ((track.x1 - track.x0) / Math.max(1, count - 1));
    const room = Math.max(170, Math.min(300, gap - 14));
    /** @type {[number, number, boolean][]} */
    const tries = [[300, 1, true], [220, 2, true], [300, 2, true], [room, 2, false]];
    if (strong) tries.push([210, 2, false], [150, 2, false], [300, 1, false], [210, 1, false], [130, 1, false], [90, 1, false]);
    const tight = rank === 0 && stop < count - 1 && (count - 1 - stop) * gap < 210;
    let done = false;
    for (const [most, rowsMost, whole] of tries) {
      const rows = rowsFor(pen, lines, line, stop, most, rowsMost);
      if (whole && rows.some((row) => row.words.endsWith("…")) && !lines[line].stops[stop].name.endsWith("…")) continue;
      const wide = Math.max(...rows.map((row) => pen.wide(row.words, row.size, row.weight, row.body)));
      const top = y + rows[0].y - 22;
      const foot = y + rows[rows.length - 1].y + 24;
      for (const dx of tight ? [0, -40, -80, -120, -160, 80].map((more) => Math.min(0, (count - 1 - stop) * gap - wide / 2 - 100) + more) : strong ? [0, -30, 30, -60, 60, -90, 90, -120, 120] : [0, -20, 20]) {
        const at = Math.max(leftEdge + wide / 2, Math.min(rightEdge - wide / 2, x + dx));
        const box = /** @type {[number, number, number, number]} */ ([at - wide / 2 - 9, top, at + wide / 2 + 9, foot]);
        if (foot > 908 || (lines.length > 1 && line === 0 && !isJoin(lines, line, stop) && box[2] > 1128)) continue;
        if (taken.some((one) => box[0] < one[2] && box[2] > one[0] && box[1] < one[3] && box[3] > one[1])) continue;
        taken.push(box);
        labels.push({ line, stop, x: 0, wide, dx: at - x, rows, strong });
        done = true;
        break;
      }
      if (done) break;
    }
  }
  pen.view = was;
  kept.set(lines, labels);
  return labels;
}

/** @param {Pen} pen @param {Line[]} lines @param {number} t @param {string} tone @param {number} a @param {number} spin @param {boolean} bare */
function paintLines(pen, lines, t, tone, a, spin, bare) {
  const tracks = tracksOf(lines.length);
  const labels = bare ? [] : labelsFor(pen, lines);
  pen.camera(yaw + 0.03 * Math.sin(t * 0.3) + spin, pitch, size, 1255, middleOf(lines.length));
  pen.lamp(1255, 600, 620, tone, 0.14 * a);
  pen.begin();
  lines.forEach((line, j) => {
    const track = tracks[j];
    const count = line.stops.length;
    const wide = Math.min(2.4, ((track.x1 - track.x0) / Math.max(1, count - 1)) * 0.62);
    bed(pen, track);
    line.stops.forEach((stop, i) => {
      if (j > 0 && i === 0) return;
      const x = placeOf(track, count, i);
      const join = isJoin(lines, j, i);
      const named = labels.some((one) => one.line === j && one.stop === i);
      const c = stop.off ? "bad" : stop.you || (stop.me === "on" && j === 0) ? tone : join ? "next" : "wall";
      if (join) pen.box(-1.2, -1, 0, 2.4, 2, 0.4, c, { L: 1 });
      else pen.box(x - wide / 2, track.y + 1, 0, wide, 1.1, 0.4, c, { L: track.L + 1, a: stop.off ? 0.6 : 1 });
      if (count > 24 && !named) return;
      const post = join ? 0 : track.y + 1.6;
      pen.wire([[x, post, 0.4], [x, post, named || count < 9 ? 2.6 : 1.5]], "post", 3, { L: track.L + 2 });
      pen.ball([x, post, named || count < 9 ? 2.6 : 1.5], 0.13, "next", { glow: named || count < 9 ? 7 : 4, L: track.L + 2 });
    });
    if (line.at === null || line.mark === null) return;
    const x = placeOf(track, count, line.at);
    if (line.at > 0) pen.wire([[track.x0, track.y, 0.1], [x, track.y, 0.1]], tone, 9, { L: track.L - 0.5 });
    if (line.bus === true) bus(pen, x, track.y, trainSize(track, count), tone, track.L);
    else train(pen, x + 0.05 * Math.sin(t), track.y, trainSize(track, count), tone, track.L);
  });
  pen.end(a);
  for (const label of labels) {
    const track = tracks[label.line];
    const stop = lines[label.line].stops[label.stop];
    const [X, Y] = pen.project([placeOf(track, lines[label.line].stops.length, label.stop), isJoin(lines, label.line, label.stop) ? 4.1 : track.y + 1.6, 0]);
    const x = Math.max(leftEdge - 2 + label.wide / 2, Math.min(rightEdge + 2 - label.wide / 2, X + label.dx));
    if (Math.abs(label.dx) > 70 && x > leftEdge + label.wide / 2) pen.line([[X, Y + 26], [x, Y + label.rows[0].y - 24]], lookTheme.soft, 2, a * 0.5, { flat: 1 });
    for (const row of label.rows) {
      const c = row.tone === "name" || row.tone === "time" ? lookTheme.ink : row.tone === "off" ? "bad" : row.tone === "you" ? (row.words.startsWith("you") ? "next" : tone) : lookTheme.soft;
      pen.text(row.words, x, Y + row.y, row.size, c, a * (stop.gone ? 0.62 : 1), "center", row.weight, row.body);
    }
  }
  if (bare) return;
  lines.forEach((line, j) => {
    if (line.at === null || line.mark === null) return;
    const track = tracks[j];
    const s = trainSize(track, line.stops.length);
    const box = pen.around(placeOf(track, line.stops.length, line.at) - 2.5 * s, track.y - 0.62, 0.2, 4.9 * s, 1.24, 1.6 * Math.max(0.72, s), 50);
    pen.lock(...box, tone, a, a);
    const top = box[1] - box[3] / 2;
    const wide = Math.max(pen.wide(line.mark.head, 44, 700), pen.wide(line.mark.under, 34, 500, true));
    const x = Math.max(leftEdge + wide / 2, Math.min(rightEdge - wide / 2, box[0]));
    pen.text(line.mark.head, x, top - (line.mark.under === "" ? 34 : 78), 44, tone, a, "center", 700);
    pen.text(line.mark.under, x, top - 32, 34, lookTheme.ink, a, "center", 500, true);
  });
}

/** @param {Pen} pen @param {{ station: string | null, trains: Waiting[] }} draw @param {number} t @param {string} tone @param {number} a @param {number} spin */
function paintQueue(pen, draw, t, tone, a, spin) {
  pen.camera(yaw + 0.03 * Math.sin(t * 0.3) + spin, pitch, size, 1255, 610);
  pen.lamp(1255, 600, 620, tone, 0.14 * a);
  const places = [1.9, -3.1, -8.1];
  pen.begin();
  bed(pen, alone);
  pen.box(5, 1, 0, 5, 1.1, 0.4, tone, { L: 1 });
  for (const x of [5.6, 9.4]) {
    pen.wire([[x, 1.6, 0.4], [x, 1.6, 2.6]], "post", 3, { L: 2 });
    pen.ball([x, 1.6, 2.6], 0.13, "next", { glow: 7, L: 2 });
  }
  draw.trains.forEach((one, i) => {
    const c = one.cancelled ? "bad" : one.tone === "soft" ? "slab" : one.tone;
    if (one.bus === true) bus(pen, places[i], 0, 0.94, c, 0, one.cancelled ? 0.55 : 1);
    else train(pen, places[i], 0, 0.94, c, 0, one.cancelled ? 0.55 : 1);
  });
  pen.end(a);
  draw.trains.forEach((one, i) => {
    const [X, Y] = pen.project([places[i], 0, 2]);
    const x = Math.max(leftEdge + 110, X);
    pen.text(one.time, x, Y - 92, 48, lookTheme.ink, a, "center", 700);
    pen.text(one.word, x, Y - 48, 34, one.tone, a, "center", 700);
    if (one.under === null) return;
    const [U, V] = pen.project([places[i], 2.8, 0]);
    pen.text(pen.clip(one.under, 236, 32, 500, true), Math.max(leftEdge + 118, U), V + 56, 32, lookTheme.soft, a, "center", 500, true);
  });
  if (draw.station === null) return;
  const [X, Y] = pen.project([7.5, 2.8, 0]);
  const names = pen.wrap(draw.station, 320, 38, 2, 700, true);
  const wide = Math.max(...names.map((name) => pen.wide(name, 38, 700, true)));
  const x = Math.min(rightEdge - wide / 2, X);
  names.forEach((name, i) => pen.text(name, x, Y + 56 + i * 42, 38, lookTheme.ink, a, "center", 700, true));
  pen.text("you", x, Y + 56 + names.length * 42, 34, "next", a, "center", 700);
}

/** @param {any} stop */
const isStop = (stop) => typeof stop?.name === "string" && (stop.time === null || typeof stop.time === "string");
/** @param {any} line */
const isLine = (line) => Array.isArray(line?.stops) && line.stops.length >= 2 && line.stops.length <= mostStops && line.stops.every(isStop) && (line.at === null || (typeof line.at === "number" && line.at >= 0 && line.at <= line.stops.length - 1)) && (line.mark === null || (typeof line.mark.head === "string" && typeof line.mark.under === "string"));

/** @param {number} yaw @param {number} sway @param {number} pitch @param {number} size @param {number} ox @param {number} oy @param {number[]} room @param {number} pad @returns {[number, number, number, number]} */
function reach(yaw, sway, pitch, size, ox, oy, [x0, y0, z0, x1, y1, z1], pad) {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const turn of [yaw - sway, yaw, yaw + sway]) for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
    const X = ox + (x * Math.cos(turn) - y * Math.sin(turn)) * size;
    const Y = oy + ((x * Math.sin(turn) + y * Math.cos(turn)) * Math.sin(pitch) - z * Math.cos(pitch)) * size;
    l = Math.min(l, X);
    r = Math.max(r, X);
    t = Math.min(t, Y);
    b = Math.max(b, Y);
  }
  return [Math.floor(l - pad), Math.floor(t - pad), Math.ceil(r + pad), Math.ceil(b + pad)];
}

/** @param {number[] | null} box @returns {[number, number, number, number] | null} */
const onScreen = (box) => (box === null ? null : [Math.max(0, box[0]), Math.max(0, box[1]), Math.min(1920, box[2]), Math.min(1080, box[3])]);

/** @param {[number, number, number, number]} a @param {number[]} b @returns {[number, number, number, number]} */
const join = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** @param {number} middle @param {number[]} room @param {number} pad */
const swayed = (middle, room, pad) => reach(yaw, 0.03, pitch, size, 1255, middle, room, pad);
/** @param {number} middle @param {number[]} at */
const spotOf = (middle, at) => swayed(middle, [...at, ...at], 0);

/** @param {{ station: string | null, trains: Waiting[] }} draw @returns {[number, number, number, number]} */
function queueMoves(draw) {
  let box = swayed(610, [-10.8, -2.6, -0.4, 10.8, 2.8, 2.6], 60);
  draw.trains.forEach((one, i) => {
    const place = [1.9, -3.1, -8.1][i];
    const over = spotOf(610, [place, 0, 2]);
    const half = Math.max(one.time.length * 24, one.word.length * 17) + 14;
    box = join(box, [Math.max(leftEdge + 110, over[0]) - half, over[1] - 130, Math.max(leftEdge + 110, over[2]) + half, over[3]]);
    if (one.under === null) return;
    const under = spotOf(610, [place, 2.8, 0]);
    box = join(box, [Math.max(leftEdge + 118, under[0]) - 132, under[1], Math.max(leftEdge + 118, under[2]) + 132, under[3] + 88]);
  });
  if (draw.station === null) return box;
  const name = spotOf(610, [7.5, 2.8, 0]);
  return join(box, [Math.min(name[0] - 174, rightEdge - 334), name[1], name[2] + 174, name[3] + 172]);
}

/** @param {Line[]} lines @returns {[number, number, number, number]} */
function lineMoves(lines) {
  const middle = middleOf(lines.length);
  const times = Math.max(0, ...lines.flatMap((line) => line.stops.map((stop) => (stop.time ?? "").length)));
  /** @type {[number, number, number, number]} */
  let box = [leftEdge - 16, 900, Math.max(rightEdge + 2, leftEdge - 2 + (times + 5) * 48) + 14, 940];
  tracksOf(lines.length).slice(0, lines.length).forEach((track, j) => {
    const from = Math.min(track.left, track.x0 - 2.6), to = Math.max(track.right, track.x1 + 2.6);
    box = join(box, swayed(middle, [from, track.back, -0.4, to, track.front, 2.6], 60));
    const { at, mark } = lines[j];
    if (at === null || mark === null) return;
    const over = swayed(middle, [from, track.y - 0.62, 1.8, to, track.y + 0.62, 1.8], 0);
    box = join(box, [leftEdge - 12, over[1] - 140, Math.max(rightEdge, leftEdge + Math.max(mark.head.length * 44, mark.under.length * 34)) + 12, over[1]]);
  });
  return box;
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(_tab, draw) {
    if (draw.kind === "days") return Array.isArray(draw.marks) && draw.marks.length <= marksMost;
    if (draw.kind === "queue") return (draw.station === null || typeof draw.station === "string") && Array.isArray(draw.trains) && draw.trains.length <= 3 && draw.trains.every((/** @type {any} */ one) => typeof one.time === "string" && typeof one.word === "string" && typeof one.tone === "string" && (one.under === null || typeof one.under === "string"));
    return draw.kind === "line" && Array.isArray(draw.lines) && draw.lines.length >= 1 && draw.lines.length <= 2 && draw.lines.every(isLine);
  },
  moves(f) {
    const draw = /** @type {any} */ (f.draw);
    if (draw?.kind === "days") return ["morning", "evening"].filter((way) => draw.marks.some((/** @type {any} */ mark) => mark.way === way)).length > 1 ? [600, 370, 1840, 720] : [600, 520, 1840, 600];
    if (f.spin !== 0) return null;
    if (draw?.kind === "queue") return onScreen(queueMoves(draw));
    if (draw?.kind === "line") return onScreen(lineMoves(draw.lines));
    return null;
  },
  paint(pen, f) {
    const draw = /** @type {any} */ (f.draw);
    if (draw.kind === "days") daysScene(pen, f.t, draw, ease(f.a));
    else if (draw.kind === "queue") paintQueue(pen, draw, f.t, f.body.tone, ease(f.a), f.spin);
    else paintLines(pen, draw.lines, f.t, f.body.tone === "jarvis" ? "watch" : f.body.tone, ease(f.a), f.spin, false);
  },
  bare(pen, f) {
    const stop = { name: "", time: null, gone: false, off: false, me: null, you: false };
    paintLines(pen, [{ stops: [stop, stop, stop, stop, stop], at: null, mark: null }], 0, "slab", f.a, 0, true);
  },
};
