// @ts-check
import { ease, lookTheme, mix } from "./wall-look-pen.js";
import { drawPrint, printedOf, shapeOf, solidOf } from "./wall-look-print.js";
import { moonAt } from "./wall-look-night.js";
import { sinceSeen } from "./wall-look-things.js";
import { dayOf, minuteOf, rowOf } from "./wall-look-day.js";
import { city, cityOf, comingOf, gauge, missingAt, namesDown, outside, pitch, railway, stopAt, trainOf } from "./wall-look-home-scenes.js";
import { grow } from "./wall-look-seats.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {import("./wall-look-pen.js").LookPage} LookPage */
/** @typedef {import("./wall-look-home-scenes.js").HomeThing} HomeThing */
/** @typedef {import("./wall-look-day.js").Day} Day */
/** @typedef {import("./wall-look-day.js").DayTime} DayTime */
/** @typedef {ReturnType<typeof shapeOf>} Outline */
/** @typedef {{ outline: Outline, x: number, y: number, size: number }} Seat */
/** @typedef {{ now: number, at: number, first: number, items: (DayTime & { x: number })[] }} DayLine */
/** @typedef {{ all: HomeThing[], seats: (Seat | null)[], minute: number | null, day: DayLine | null }} Held */
/** @typedef {Record<string, any>} Draw */

const kinds = ["football", "clock", "timer", "outside", "train", "server", "print", "cards"];
/** @type {Readonly<Record<string, string>>} */
const usual = { next: "clock", outside: "outside", train: "train", server: "server", print: "print" };
/** @type {Readonly<Record<string, (pen: Pen, t: number, one: HomeThing, h: number) => void>>} */
const scenes = { football: pitch, outside, train: railway, server: city, print: gauge };
export const mostThings = 5;

/** @param {number} size @returns {number} */
const px = (size) => size / grow;
const left = 690, right = 1830, top = 175, foot = 912;
const wide = right - left;
const gap = px(20);
const rail = foot - px(96);
const heroDeep = foot - px(136) - top;
const nameSize = px(33);
const quick = 0.07;
const mostTimes = 4;
const turn = Math.PI * 2;
const dark = "#121520";
/** @type {Readonly<Record<string, number>>} */
const yaws = { train: 0.5, football: 0.42 };
const pitchOf = 0.52;
const sheet = { x: left - 20, y: top - 6, w: wide + 34, h: Math.ceil(foot - top) + 16 };

/** @type {WeakMap<LookPage, HomeThing[]>} */
const listed = new WeakMap();
/** @type {WeakMap<Draw, HomeThing>} */
const cardThings = new WeakMap();
/** @type {WeakMap<LookPage, Held>} */
const shown = new WeakMap();
/** @type {WeakMap<Pen, { t: number, up: Map<string, number> }>} */
const moves = new WeakMap();

/** @param {LookPage} page @returns {Draw[] | null} */
function cardsOf(page) {
  return page.tabs.find((tab) => tab.body?.draw?.thing === "cards")?.body?.draw?.cards ?? null;
}

/** @param {LookPage} page @returns {HomeThing[]} */
function thingsOf(page) {
  const had = listed.get(page);
  if (had !== undefined) return had;
  const sky = page.tabs.find((tab) => tab.id === "outside")?.body?.draw ?? null;
  /** @type {HomeThing[]} */
  const all = [];
  for (const tab of page.tabs.filter((one) => one.of === undefined).slice(0, mostThings)) {
    const draw = tab.body?.draw ?? null;
    const failed = tab.body?.state === "failed";
    if (draw !== null && !failed) {
      if (draw.thing !== "cards" && look.fits(tab.id, draw)) all.push({ id: tab.id, tab, draw, grey: false, sky, cold: parseInt(draw.label.replace("\u2212", "-"), 10) <= 6 });
    } else if (failed && usual[tab.id] !== undefined) all.push({ id: tab.id, tab, draw: { thing: usual[tab.id], label: "No answer", tone: "stone", down: null, share: null, cloud: 0, sun: true }, grey: true, sky: null, cold: false });
  }
  listed.set(page, all);
  return all;
}

/** @param {HomeThing} one @param {Outline} outline @returns {[number, number, number]} */
function roomOf(one, outline) {
  const { thing, cloud, sun } = one.draw;
  if (thing === "football") return [13.9, 6.7, 3.4];
  if (thing === "outside") return [11.2, (cloud ?? 1) > 0 || sun ? 6.5 : 6.2, 3.2];
  if (thing === "train") return [15.4, 4.1, 5.1];
  if (thing === "server") return [11.2, 6.5, 3.2];
  if (thing === "print" && outline !== null) {
    const { tall, tile } = solidOf(outline);
    return [tile * 2.84, Math.max(tile * 0.83, tall * 0.87 + 1.7), tile * 0.71 + 0.45];
  }
  if (thing === "print") return [11.5, 5.4, 3.7];
  return [2.3, 1.15, 1.15];
}

/** @param {[number, number, number]} room @param {number} x @param {number} y @param {number} w @param {number} h @returns {{ x: number, y: number, size: number }} */
function fitted([across, up, down], x, y, w, h) {
  const size = Math.min(w / across, h / (up + down));
  return { x: x + w / 2, y: y + (h - (up + down) * size) / 2 + up * size, size };
}

/** @param {Pen} pen @param {LookPage} page @returns {Held} */
function heldFor(pen, page) {
  const kept = /** @type {WeakMap<LookPage, Held>} */ (pen.keep("home/held", () => new WeakMap()));
  const had = kept.get(page);
  if (had !== undefined) {
    shown.set(page, had);
    return had;
  }
  const all = thingsOf(page);
  const made = { all, seats: all.map(() => null), minute: -1, day: null };
  kept.set(page, made);
  shown.set(page, made);
  return made;
}

/** @param {Pen} pen @param {Held} held @param {LookPage} page @returns {DayLine | null} */
function dayFor(pen, held, page) {
  const minute = minuteOf(page);
  if (held.minute === minute) return held.day;
  held.minute = minute;
  const day = dayOf(page, minute);
  return (held.day = day === null ? null : dayLine(pen, fewer(day)));
}

/** @param {HomeThing} one @returns {string} */
const underClock = ({ draw, grey, tab }) => (grey ? "" : !draw.clock ? "The rest of today’s yours" : draw.title === "" ? tab.name : "");

/** @param {Pen} pen @param {Held} held @param {number} i @returns {Seat} */
function seatFor(pen, held, i) {
  const one = held.all[i];
  const outline = one.draw.thing === "print" && !one.grey && one.draw.shape != null ? shapeOf(one.draw.shape, pen.again) : null;
  const had = held.seats[i];
  if (had !== null && had.outline === outline) return had;
  const named = one.draw.thing === "clock" && underClock(one) !== "" ? 96 : 0;
  const ring = one.draw.thing === "clock" || one.draw.thing === "timer" ? 24 : 0;
  const made = { outline, ...(one.grey ? fitted(roomOf(one, outline), 1000, 420, 510, rail - 456) : fitted(roomOf(one, outline), left + 8, top + ring, wide - 16, heroDeep - named - ring * 2)) };
  if (one.draw.thing === "train") made.x += made.size * 0.4;
  return (held.seats[i] = made);
}

/** @param {Pen} pen @param {LookFrame} f @param {Held} held @returns {Map<string, number>} */
function moved(pen, f, held) {
  let had = moves.get(pen);
  if (had === undefined) moves.set(pen, (had = { t: f.t, up: new Map() }));
  const by = f.still || f.e >= 1 ? 1 : 1 - Math.exp(-Math.min(0.05, Math.max(0, f.t - had.t)) / quick);
  had.t = f.t;
  for (const { id } of held.all) {
    const was = had.up.get(id) ?? (id === f.from ? 1 : 0);
    had.up.set(id, was + ((id === f.tab ? 1 : 0) - was) * by);
  }
  return had.up;
}

/** @param {Pen} pen @param {string} words @param {number} x @param {number} y @param {number} size @param {string} c @param {number} a @param {CanvasTextAlign} [align] */
function say(pen, words, x, y, size, c, a, align = "left", weight = 700, body = false) {
  if (a <= 0.01) return;
  const k = pen.k;
  k.font = pen.font(size, weight, body);
  k.textAlign = align;
  k.textBaseline = "middle";
  k.globalAlpha = Math.min(1, a);
  k.fillStyle = pen.colour(c);
  k.fillText(words, x, y);
  k.globalAlpha = 1;
}

/** @param {Pen} pen @param {number} x @param {number} y @param {number} r @param {number} a @param {number} from @param {number} to @param {string} c */
function ticks(pen, x, y, r, a, from, to, c) {
  for (let i = 0; i < 60; i++) {
    const g = (i / 60) * turn, long = i % 5 ? 10 : 22, on = i >= from && i < to;
    pen.line([[x + Math.sin(g) * r, y - Math.cos(g) * r], [x + Math.sin(g) * (r - long), y - Math.cos(g) * (r - long)]], on ? c : "grid", i % 5 ? 3 : 4, a * (on ? 0.95 : 0.7), { flat: 1 });
  }
}

/** @param {Pen} pen @param {HomeThing} one @param {number} x @param {number} y @param {number} size @param {number} h @param {number} a @param {number | null} now */
function clockScene(pen, one, x, y, size, h, a, now) {
  const { draw } = one;
  const free = !draw.clock && !one.grey;
  const hands = draw.clock ?? (free && now !== null ? `${String(Math.floor(now / 60)).padStart(2, "0")}:${String(now % 60).padStart(2, "0")}` : undefined);
  const r = size * 1.04;
  pen.clockRing(x, y, r, free ? 0 : (draw.share ?? 0), draw.tone, a, hands);
  if (free && now !== null) {
    const from = now < 12 * 60 ? 0 : ((now % 720) / 720) * turn;
    pen.arc(x, y, r, from - Math.PI / 2, turn - Math.PI / 2 - 0.001, draw.tone, Math.max(5, r * 0.09), a);
  }
  if (h < 0.4) return;
  const g = a * (h - 0.4) / 0.6;
  ticks(pen, x, y, r * 0.86, g, 0, 0, draw.tone);
  const words = underClock(one);
  if (words !== "") pen.text(words, x, y + r + 66, 52, lookTheme.ink, g, "center", 700);
}

/** @param {Pen} pen @param {HomeThing} one @param {number} x @param {number} y @param {number} size @param {number} h @param {number} a @param {number} t @param {boolean} still */
function timerScene(pen, one, x, y, size, h, a, t, still) {
  const { draw } = one;
  const gone = Math.max(0, draw.left - (still ? 0 : sinceSeen(draw, t)));
  const r = size * 1.04;
  pen.clockRing(x, y, r, gone > 0 ? gone / 60 : 1, draw.tone, gone > 0 || still ? a : a * (0.7 + 0.3 * Math.sin(t * 5)));
  if (h > 0.4) ticks(pen, x, y, r * 0.86, a, 0, gone, draw.tone);
  pen.text(draw.label, x, y, Math.max(33, r * 0.8), lookTheme.ink, a, "center", 700);
}

/** @param {Pen} pen @param {LookFrame} f @param {HomeThing} one @param {Seat} seat @param {number} up @param {number | null} now */
function scene(pen, f, one, seat, up, now) {
  const { thing, tone } = one.draw;
  const { x, y } = seat;
  const size = seat.size * mix(0.82, 1, up);
  const solid = f.a * up;
  const a = solid * (1 - ease(pen.scatter * 1.5));
  if (thing === "clock" || thing === "timer") {
    pen.lamp(x, y, size * 2, tone, 0.16 * solid);
    if (thing === "clock") clockScene(pen, one, x, y, size, up, a, now);
    else timerScene(pen, one, x, y, size, up, a, f.t, f.still);
    return;
  }
  pen.lamp(x, y, size * 9, tone, mix(0.12, 0.2, up) * solid);
  if (thing === "print" && seat.outline !== null) {
    drawPrint(pen, seat.outline, one.draw.done ? 1 : one.draw.share, f.t, x, y, size, solid, { yaw: pitchOf + f.spin * up, pitch: pitchOf, nozzle: up > 0.6 && !one.draw.done });
    return;
  }
  pen.camera((yaws[thing] ?? pitchOf) + 0.05 * Math.sin(f.t * 0.3) + f.spin * up, pitchOf, size, x, y);
  pen.begin();
  scenes[thing](pen, f.t, one, up);
  pen.end(solid);
}

/** @param {Pen} pen @param {number[]} from @param {string} words @param {number} y @param {string} c @param {number} a */
function pin(pen, from, words, y, c, a) {
  const size = 40;
  const long = pen.wide(words, size, 700);
  const x = right - 12 - long;
  const under = from[0] > x - 10;
  if (under) pen.line([[Math.min(from[0], x + long - 12), y + size * 0.62], from], c, 2.4, a * 0.9, { flat: 1 });
  else pen.line([from, [Math.max(from[0], x - 60), y], [x - 14, y]], c, 2.4, a * 0.9, { flat: 1 });
  pen.arc(from[0], from[1], 4, 0, turn, c, 4, a);
  pen.text(words, x, y, size, c === "soft" ? lookTheme.ink : c, a, "left", 700);
}

/** @param {Pen} pen @param {NonNullable<Outline>} outline @param {number} share @returns {number[]} */
function rimOf(pen, outline, share) {
  const solid = solidOf(outline);
  const slab = solid.slabs[Math.max(0, printedOf(solid, share) - 1)];
  /** @type {number[]} */
  let best = [-Infinity, 0];
  for (const [x, y] of slab.rings[0].points) {
    const at = pen.project([x, y, slab.z]);
    if (at[0] > best[0]) best = at;
  }
  return best;
}

/** @param {Pen} pen @param {HomeThing} one @param {Seat} seat @param {number} a */
function pins(pen, one, seat, a) {
  const { thing } = one.draw;
  if (thing === "football") {
    const { yes, asked, words } = comingOf(one);
    if (words === null) return;
    const x = right - 12, says = `${words} coming`;
    if (yes < asked) pin(pen, pen.project([...missingAt(yes).slice(0, 2), 1]), says, top + 30, "soft", a);
    else pen.text(says, x, top + 30, 40, lookTheme.ink, a, "right", 700);
  } else if (thing === "train") {
    const { from, known, under, on } = trainOf(one);
    if (known && from !== null) {
      const [x, y] = pen.project(stopAt.theirs);
      const name = pen.clip(from, 300, 36, 500, true);
      pen.text(name, Math.max(left + 6 + pen.wide(name, 36, 500, true) / 2, x), y + 48, 36, lookTheme.soft, a, "center", 500, true);
    }
    const [x, y] = pen.project(stopAt.yours);
    const long = under === "" ? 0 : pen.wide(under, 34, 500, true);
    const at = Math.min(x, right - 12 - Math.max(long, 190) / 2);
    pen.text(on ? "You’re on it" : "Your stop", at, y + 52, 42, lookTheme.ink, a, "center", 700);
    pen.text(under, at, y + 98, 34, lookTheme.soft, a, "center", 500, true);
  } else if (thing === "server") {
    const names = namesDown(one.tab);
    const { red, blocks } = cityOf(one);
    red.forEach((i, at) => {
      if (at > 2) return;
      const { x, y, w, h } = blocks[i];
      const [bx, by, bw, bh] = pen.around(x, y, 0, w, w, h, 18);
      pen.lock(bx, by, bw, bh, "bad", a, 1);
      if (names[at] !== undefined) pin(pen, [bx, by - bh / 2], names[at], top + 30 + (Math.min(names.length, 3) - 1 - at) * 56, "bad", a);
    });
  } else if (thing === "print" && !one.draw.done && typeof one.draw.share === "number") {
    const layer = rowOf(one.tab, "Layer");
    if (layer === null) return;
    const from = seat.outline === null ? pen.project([1.9, -1.9, 4.6 * one.draw.share]) : rimOf(pen, seat.outline, one.draw.share);
    pin(pen, from, `Layer ${layer}`, top + 30, "soft", a);
  }
}

/** @param {Day} day @returns {Day} */
function fewer({ now, items }) {
  const coming = items.filter((one) => !one.past);
  const kept = coming.length <= mostTimes ? coming : [...coming].sort((a, b) => a.rank - b.rank).slice(0, mostTimes);
  const gone = items.filter((one) => one.past).slice(0, kept.length < mostTimes ? 1 : 0);
  return { now, items: [...gone, ...kept].sort((a, b) => a.at - b.at) };
}

/** @param {Pen} pen @param {Day} day @returns {DayLine} */
function dayLine(pen, { now, items }) {
  const here = px(110);
  const room = wide - here;
  const names = items.map((one) => pen.wide(one.name, nameSize, 600, true) + 4);
  const least = px(100), fair = items.length === 0 ? 0 : room / items.length - px(14);
  let most = room;
  while (most > fair && names.reduce((sum, name) => sum + Math.max(least, Math.min(most, name)) + px(14), 0) > room) most -= 6;
  const needs = names.map((name) => Math.max(least, Math.min(most, name)) + px(14));
  const spare = items.length === 0 ? 0 : (room - needs.reduce((sum, one) => sum + one, 0)) / items.length;
  const passed = items.filter((one) => one.past).length;
  /** @type {(DayTime & { x: number })[]} */
  const laid = [];
  let x = left, at = left + here / 2;
  items.forEach((one, i) => {
    if (i === passed) {
      at = x + here / 2;
      x += here;
    }
    const own = needs[i] + spare;
    laid.push({ ...one, x: x + own / 2, name: pen.clip(one.name, needs[i] - px(10), nameSize, 600, true) });
    x += own;
  });
  if (passed === items.length) at = x + here / 2;
  return { items: laid, at, now, first: passed < items.length ? passed : -1 };
}

/** @param {Pen} pen @param {DayLine | null} day @param {Map<string, number>} up @param {number} a */
function lineOf(pen, day, up, a) {
  if (day === null || a <= 0.01) return;
  const { items, at, first } = day;
  pen.line([[left + 6, rail], [at, rail]], "next", 3, a * 0.8, { flat: 1 });
  pen.line([[at, rail], [right - 6, rail]], "grid", 3, a * 0.6, { flat: 1 });
  let lit = 0;
  const told = new Set();
  for (const one of items) if (!told.has(one.tab)) {
    told.add(one.tab);
    lit += up.get(one.tab) ?? 0;
  }
  lit = Math.min(1, lit);
  told.clear();
  items.forEach((one, i) => {
    const mine = told.has(one.tab) ? 0 : (up.get(one.tab) ?? 0);
    told.add(one.tab);
    const on = Math.max(mine, i === first ? 1 - lit : 0);
    const c = pen.colour(one.tone);
    pen.lamp(one.x, rail, 40, c, 0.5 * on * a);
    pen.k.beginPath();
    pen.k.arc(one.x, rail, mix(7, 11, on), 0, 7);
    pen.k.globalAlpha = Math.min(1, a);
    pen.k.fillStyle = on > 0.02 ? pen.blend("#2A3042", c, on) : "#2A3042";
    pen.k.fill();
    pen.k.lineWidth = 2.5;
    pen.k.strokeStyle = c;
    pen.k.globalAlpha = a * mix(0.75, 1, on);
    pen.k.stroke();
    pen.k.globalAlpha = 1;
    say(pen, one.time, one.x, rail + px(40), px(40), on > 0.5 || one.tone === "bad" ? one.tone : lookTheme.ink, a, "center");
    say(pen, one.name, one.x, rail + px(80), nameSize, on > 0.5 ? lookTheme.ink : lookTheme.soft, a, "center", on > 0.5 ? 600 : 500, true);
  });
  if (items.length === 0) say(pen, "Nothing else with a time on it today", (at + right) / 2, rail + px(44), nameSize, lookTheme.soft, a, "center", 500, true);
  pen.arc(at, rail, 8, 0, turn, lookTheme.ink, 5, a);
  say(pen, "Now", at, rail + px(40), px(36), lookTheme.ink, a, "center", 700);
}

/** @param {Pen} pen @param {DayLine | null} day @param {number} a @param {number} t @param {boolean} still */
function nowOn(pen, day, a, t, still) {
  if (day !== null) pen.lamp(day.at, rail, 34 + (still ? 0 : 5 * Math.sin(t * 2.2)), lookTheme.ink, 0.6 * a);
}

/** @param {Pen} pen @param {LookFrame} f @param {Held} held @param {number} a @param {() => void} paint */
function resting(pen, f, held, a, paint) {
  const kept = pen.keep("home/sheet", () => ({ canvas: pen.makeCanvas(sheet.w, sheet.h), held: /** @type {Held | null} */ (null), tab: "", minute: /** @type {number | null} */ (-1) }));
  if (kept.held !== held || kept.tab !== f.tab || kept.minute !== held.minute) {
    const real = pen.k;
    const flat = kept.canvas.getContext("2d");
    if (flat === null) return paint();
    flat.setTransform(1, 0, 0, 1, 0, 0);
    flat.clearRect(0, 0, sheet.w, sheet.h);
    flat.setTransform(1, 0, 0, 1, -sheet.x, -sheet.y);
    pen.k = flat;
    try {
      paint();
    } finally {
      pen.k = real;
    }
    Object.assign(kept, { held, tab: f.tab, minute: held.minute });
  }
  pen.k.globalAlpha = Math.min(1, a);
  pen.k.drawImage(kept.canvas, sheet.x, sheet.y);
  pen.k.globalAlpha = 1;
}

/** @param {Pen} pen @param {LookFrame} f */
function paintThings(pen, f) {
  const held = heldFor(pen, f.page);
  const up = moved(pen, f, held);
  const whole = f.a * (1 - pen.scatter);
  pen.bare = false;
  const day = dayFor(pen, held, f.page);
  if (f.still || f.e >= 1) resting(pen, f, held, whole, () => lineOf(pen, day, up, 1));
  else lineOf(pen, day, up, whole);
  nowOn(pen, day, whole, f.t, f.still);
  held.all.forEach((one, i) => {
    const h = up.get(one.id) ?? 0;
    if (h < 0.02) return;
    const seat = seatFor(pen, held, i);
    pen.bare = one.grey;
    scene(pen, f, one, seat, h, day?.now ?? null);
    if (h > 0.9 && !one.grey) pins(pen, one, seat, whole * (h - 0.9) * 10);
    pen.bare = false;
  });
}

/** @param {number} at @param {number} count @returns {[number, number]} */
const cardSeat = (at, count) => {
  const own = Math.min(520, (wide - gap * (count - 1)) / count);
  return [(left + right) / 2 + (at - (count - 1) / 2) * (own + gap) - own / 2, own];
};

/** @param {Draw} card @param {HomeThing["tab"]} tab @returns {HomeThing} */
const cardThing = (card, tab) => {
  const had = cardThings.get(card);
  if (had !== undefined) return had;
  const made = { id: "outside", tab, draw: card, grey: false, sky: null, cold: false };
  cardThings.set(card, made);
  return made;
};

/** @param {Pen} pen @param {LookFrame} f @param {Draw[]} cards */
function paintCards(pen, f, cards) {
  const held = heldFor(pen, f.page);
  const whole = f.a * (1 - pen.scatter * 0.6);
  const up = moved(pen, f, held);
  const day = dayFor(pen, held, f.page);
  lineOf(pen, day, up, whole);
  nowOn(pen, day, whole, f.t, f.still);
  const shown = cards.slice(0, 3);
  shown.forEach((card, i) => {
    const [x, w] = cardSeat(i, shown.length);
    const middle = x + w / 2;
    const g = ease(f.a * 1.5 - i * 0.12) * (1 - pen.scatter * 0.6);
    pen.card(x, top, w, heroDeep, g, { r: px(16), f: 0.86, bg: dark });
    pen.lamp(middle, top + 220, 210, card.tone, 0.14 * g);
    if (card.thing === "moon") moonAt(pen, middle, top + 220, 112, g, card.lit, card.growing);
    else if (card.thing === "clock") pen.clockRing(middle, top + 220, 116, card.share ?? 0, card.tone, g, card.clock ?? undefined);
    else {
      pen.camera(0.74 + 0.08 * Math.sin(f.t * 0.3), 0.62, 27.5, middle, top + 262);
      pen.begin();
      outside(pen, f.t, cardThing(card, f.page.tabs[0]), 0.4);
      pen.end(g);
    }
    say(pen, card.name, middle, top + heroDeep - 134, px(36), lookTheme.soft, g, "center", 500, true);
    const size = Math.max(34, Math.min(54, Math.floor((54 * (w - 28)) / Math.max(1, pen.wide(card.words, 54, 700)))));
    say(pen, pen.clip(card.words, w - 28, size, 700), middle, top + heroDeep - 74, size, lookTheme.ink, g, "center", 700);
  });
}

/** @typedef {[number, number, number, number]} Box */

/** @param {number} yaw @param {number} sway @param {number} pitch @param {number} size @param {number} ox @param {number} oy @param {number[]} room @param {number} pad @returns {Box} */
function reach(yaw, sway, pitch, size, ox, oy, [x0, y0, z0, x1, y1, z1], pad) {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const turned of [yaw - sway, yaw, yaw + sway]) for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
    const X = ox + (x * Math.cos(turned) - y * Math.sin(turned)) * size;
    const Y = oy + ((x * Math.sin(turned) + y * Math.cos(turned)) * Math.sin(pitch) - z * Math.cos(pitch)) * size;
    l = Math.min(l, X);
    r = Math.max(r, X);
    t = Math.min(t, Y);
    b = Math.max(b, Y);
  }
  return [Math.floor(l - pad), Math.floor(t - pad), Math.ceil(r + pad), Math.ceil(b + pad)];
}

/** @param {number[] | null} box @returns {[number, number, number, number] | null} */
const onScreen = (box) => (box === null ? null : [Math.max(0, box[0]), Math.max(0, box[1]), Math.min(1920, box[2]), Math.min(1080, box[3])]);

/** @param {Box} a @param {number[]} b @returns {Box} */
const join = (a, b) => (a[2] <= a[0] ? [b[0], b[1], b[2], b[3]] : b[2] <= b[0] ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
/** @param {Box} box @returns {Box} */
const pinned = (box) => [box[0], Math.min(box[1], top + 16), Math.max(box[2], right), box[3]];
/** @type {Box} */
const nothing = [0, 0, 0, 0];
/** @type {Box} */
const railMoves = [left - 20, Math.floor(rail - 48), right + 14, foot + 16];

/** @param {Draw} draw @param {number} yaw @param {number} sway @param {number} pitch @param {number} size @param {number} x @param {number} y @returns {Box} */
function skyMoves(draw, yaw, sway, pitch, size, x, y) {
  const box = reach(yaw, sway, pitch, size, x, y, [-5.8, -5.8, -0.4, 5.8, 5.8, 7.4], 0.7 * size + 12);
  return draw.sun && (draw.cloud ?? 1) < 1 ? join(box, reach(yaw, sway, pitch, size, x, y, [-0.5, 0, 5.7, -0.3, 0, 6.2], 3.45 * size + 12)) : box;
}

/** @param {HomeThing} one @param {Seat} seat @returns {Box | null} */
function sceneMoves(one, { outline, x, y, size }) {
  const { draw, grey } = one;
  const { thing } = draw;
  if (thing === "clock" || thing === "timer") {
    const r = size * 1.04;
    const out = r + 2 * Math.max(5, r * 0.09) + 10;
    /** @type {Box} */
    const ring = [Math.floor(x - out), Math.floor(y - out), Math.ceil(x + out), Math.ceil(y + out)];
    return thing === "clock" && underClock(one) !== "" ? [ring[0], ring[1], ring[2], Math.ceil(y + r + 106)] : ring;
  }
  if (thing === "print" && outline !== null) {
    const { tile, bedX, bedY, tall } = solidOf(outline);
    const bed = reach(pitchOf, 0, pitchOf, size, x, y, [bedX - tile, bedY - tile, -0.5, bedX + tile, bedY + tile, 0.02], 16);
    return pinned(join(bed, reach(pitchOf, 0, pitchOf, size, x, y, [-3.25, -3.25, 0, 3.25, 3.25, tall + 1.8], 1.08 * size + 12)));
  }
  const yaw = yaws[thing] ?? pitchOf;
  /** @param {number[]} room @param {number} pad */
  const swayed = (room, pad) => reach(yaw, 0.05, pitchOf, size, x, y, room, pad);
  if (thing === "football") {
    const box = swayed([-6.6, -4.3, -0.4, 6.6, 4.3, 4.6], 1.4 * size + 12);
    return grey ? box : pinned(box);
  }
  if (thing === "outside") return skyMoves(draw, yaw, 0.05, pitchOf, size, x, y);
  if (thing === "server") {
    const box = swayed([-4, -4, -0.4, 4, 4, 4.9], 0.7 * size + 12);
    return grey ? box : pinned(box);
  }
  if (thing === "print") {
    const box = swayed([-4, -4, -0.5, 4, 4, 4.6], 16);
    return grey ? box : pinned(box);
  }
  if (thing !== "train") return null;
  let box = swayed([-6.8, -2, -0.4, 6.8, 3.5, 3], 1.2 * size + 12);
  if (grey) return box;
  const { from, known, under } = trainOf(one);
  const yours = swayed([...stopAt.yours, ...stopAt.yours], 0);
  const half = Math.max(260, under.length * 17) + 10;
  box = join(box, [yours[0] - half, yours[1], yours[2] + half, yours[3] + 128]);
  if (!known || from === null) return box;
  const theirs = swayed([...stopAt.theirs, ...stopAt.theirs], 0);
  return join(box, [Math.min(theirs[0] - 165, left - 8), theirs[1], Math.max(theirs[2] + 165, left + 320), theirs[3] + 82]);
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 1,
  turns: true,
  fits: (_tab, draw) => kinds.includes(draw.thing) && typeof draw.label === "string" && typeof draw.tone === "string" && (draw.thing !== "cards" || (Array.isArray(draw.cards) && draw.cards.length > 0)),
  paint(pen, f) {
    const cards = cardsOf(f.page);
    if (cards !== null) paintCards(pen, f, cards);
    else paintThings(pen, f);
  },
  moves(f) {
    if (f.spin !== 0 || f.draw === null) return null;
    const rails = Number.isFinite(Date.parse(f.page.at)) ? railMoves : nothing;
    const cards = cardsOf(f.page);
    if (cards !== null) {
      /** @type {Box} */
      let box = [left - 20, top - 10, right + 14, foot + 16];
      cards.slice(0, 3).forEach((card, i, all) => {
        if (card.thing === "moon" || card.thing === "clock") return;
        const [x, w] = cardSeat(i, all.length);
        box = join(box, skyMoves(card, 0.74, 0.08, 0.62, 27.5, x + w / 2, top + 262));
      });
      return onScreen(box);
    }
    const held = shown.get(f.page);
    if (held === undefined) return null;
    const at = held.all.findIndex((one) => one.id === f.tab);
    if (at === -1) return rails;
    const seat = held.seats[at];
    if (seat === null) return null;
    const box = sceneMoves(held.all[at], seat);
    return box === null ? null : onScreen(join(rails, box));
  },
  bare(pen, f) {
    this.paint(pen, f);
  },
  spots(f) {
    return (cardsOf(f.page) ?? []).slice(0, 3).flatMap((card, i, all) => {
      if (card.tab === undefined || card.tab === f.tab) return [];
      const [x, w] = cardSeat(i, all.length);
      return [{ key: `home-${card.tab}`, tab: card.tab, box: /** @type {[number, number, number, number]} */ ([x, top, x + w, top + heroDeep]) }];
    });
  },
};
