// @ts-check
import { ease, lookTheme } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {import("./wall-look-pen.js").LookSpot} LookSpot */
/** @typedef {{ from: number, to: number, lane: number, lanes: number, tone: string }} Block */
/** @typedef {{ time: string, title: string, tone: string, from: number | null }} Item */
/** @typedef {{ id: string, name: string, date: string, today: boolean, off: boolean, blocks: Block[], allDay: string[], list: Item[], more: number }} Day */
/** @typedef {{ key: string, date: string, inside: boolean, today: boolean, past: boolean, off: boolean, blocks: string[], more: number, list: Item[], extra: number }} Cell */

const front = 5.3;
const back = -5.3;
const listX = 1548;
const listWide = 276;
const letters = ["M", "T", "W", "T", "F", "S", "S"];

/** @param {Day[]} days @returns {{ from: number, to: number }} */
export function hoursFor(days) {
  const blocks = days.flatMap((day) => day.blocks);
  return { from: Math.floor(Math.min(8, ...blocks.map((one) => one.from))), to: Math.ceil(Math.max(21.6, ...blocks.map((one) => one.to))) };
}

/** @param {Day[]} days @returns {(hour: number) => number} */
export function placeFor(days) {
  const { from, to } = hoursFor(days);
  return (hour) => back + ((Math.max(from, Math.min(to, hour)) - from) / (to - from)) * (front - back);
}

/** @param {Pen} pen @param {LookFrame} f @param {number | null} on */
function weekCamera(pen, f, on) {
  pen.camera(0.6 + 0.03 * Math.sin(f.t * 0.3) + f.spin, 0.74, on === null ? 52 : 42, on === null ? 1250 : 1134, on === null ? 538 : 560);
}

/** @param {Pen} pen @param {[string, string][]} kinds @param {number} x @param {number} y @param {number} a @param {boolean} across */
function key(pen, kinds, x, y, a, across) {
  let at = x;
  kinds.forEach(([name, c], j) => {
    const X = across ? at : x;
    const Y = across ? y : y + j * 56;
    pen.card(X, Y, 28, 28, a, { bg: pen.colour(c), f: 1, r: 7 });
    pen.text(name, X + 44, Y + 15, 34, lookTheme.ink, a, "left", 500, true);
    at += 44 + pen.wide(name, 34, 500, true) + 40;
  });
}

/** @param {Pen} pen @param {[string, string][]} kinds */
const keyWide = (pen, kinds) => kinds.reduce((sum, [name]) => sum + 84 + pen.wide(name, 34, 500, true), -40);

/** @param {Pen} pen @param {Item[]} list @param {number} extra @param {number} a @param {(item: Item, index: number) => number[] | null} from */
function events(pen, list, extra, a, from) {
  const rows = list.length + (extra > 0 ? 1 : 0);
  const gap = Math.min(132, 650 / Math.max(1, rows));
  list.forEach((item, j) => {
    const g = ease(a * 1.7 - 0.4 - j * 0.1);
    const y = 250 + j * gap;
    const start = from(item, j);
    if (start !== null) pen.line([start, [listX - 43, y], [listX - 16, y]], item.tone, 2, g * 0.7, { flat: 1 });
    pen.text(item.time, listX, y - 20, 42, item.tone === "soft" ? lookTheme.ink : item.tone, g, "left", 700);
    const lines = pen.wrap(item.title, listWide, 34, gap >= 130 ? 2 : 1, 500, true);
    lines.forEach((words, i) => pen.text(words, listX, y + 24 + i * 38, 34, lookTheme.ink, g, "left", 500, true));
  });
  if (extra > 0) pen.text(`and ${extra} more`, listX, 250 + list.length * gap - 4, 34, lookTheme.soft, ease(a * 1.7 - 0.4 - list.length * 0.1), "left", 500, true);
}

/** @param {Pen} pen @param {LookFrame} f @param {Day[]} days @param {[string, string][]} kinds @param {number | null} on @param {boolean} bare */
function week(pen, f, days, kinds, on, bare) {
  const a = ease(f.a);
  const tone = f.body.tone;
  const { from, to } = hoursFor(days);
  const yOf = placeFor(days);
  const topped = days.some((day) => day.allDay.length > 0);
  const lift = on === null ? 0 : 1.1 * a;
  weekCamera(pen, f, on);
  pen.lamp(1200, 560, 640, tone, 0.1 * a);
  pen.begin();
  const hours = [4, 8, 12, 16, 20].filter((hour) => hour > from && hour < to && (from < 8 || hour > 8));
  days.forEach((day, q) => {
    const mine = q === on;
    const z = mine ? lift : 0;
    const dim = on === null || mine ? 1 : 0.45;
    const x = -7 + q * 2;
    const start = topped ? back - 1.25 : back;
    pen.box(x + 0.08, start, z - 0.25, 1.84, front - start, 0.25, mine ? tone : "slab", { L: mine ? 2 : -2, a: dim, fl: mine ? 0.8 : day.off ? 0.36 : 0.75 });
    for (const hour of hours) pen.wire([[x + 0.08, yOf(hour), z + 0.02], [x + 1.92, yOf(hour), z + 0.02]], "line", 1.2, { L: mine ? 3 : -1, a: 0.25 * dim, plain: 1 });
    day.allDay.forEach((c, j) => pen.box(x + 0.22, back - 1.1, z + j * 0.3, 1.56, 0.86, 0.26 * ease(f.a * 1.6), c, { L: (mine ? 4 : 1) + j * 0.1, a: dim }));
    day.blocks.forEach((one, j) => {
      const wide = 1.4 / one.lanes;
      const y = yOf(one.from);
      const deep = Math.max(0.42, yOf(one.to) - y - 0.04);
      pen.box(x + 0.3 + one.lane * wide, Math.min(y, front - 0.42), z, wide - (one.lanes > 1 ? 0.06 : 0), Math.min(deep, Math.max(0.42, front - y)), (mine ? 0.75 : 0.5) * ease(f.a * 1.6 - (q * 2 + j) * 0.03), one.tone, { L: mine ? 4 : 1, a: dim });
    });
  });
  pen.end(a);
  if (bare) return;
  days.forEach((day, q) => {
    const [x, y] = pen.project([-6 + q * 2, front + 0.6, q === on ? lift : 0]);
    const lit = q === on || (on === null && day.today);
    pen.text(day.name, x - 8, y + 18, 32, lit ? lookTheme.ink : lookTheme.soft, a, "center", 700);
    pen.text(day.date, x - 8, y + 54, 32, lit ? tone : lookTheme.soft, a, "center", lit ? 700 : 500);
  });
  for (const hour of hours) {
    const [x, y] = pen.project([-7.4, yOf(hour), 0]);
    pen.text(`${String(hour).padStart(2, "0")}:00`, x - 10, y, 30, lookTheme.soft, a * 0.9, "right", 500);
  }
  if (on === null) {
    key(pen, kinds, 1640, 222, a, false);
    return;
  }
  const day = days[on];
  events(pen, day.list, day.more, f.a, (item) => {
    const y = item.from === null ? back - 0.7 : yOf(item.from / 60) + 0.2;
    return pen.project([-7 + on * 2 + 1.7, y, lift + (item.from === null ? 0.3 : 0.75)]);
  });
}

const raised = 1.2;

/** @param {number} weeks */
const monthSize = (weeks) => (weeks > 5 ? 50 : 57);

/** @param {Pen} pen @param {LookFrame} f @param {number} weeks @param {boolean} lifted */
function monthCamera(pen, f, weeks, lifted) {
  const big = monthSize(weeks);
  pen.camera(0.34 + 0.03 * Math.sin(f.t * 0.3) + f.spin, 0.98, lifted ? big * 0.82 : big, lifted ? 1092 : 1262, 554);
}

/** @param {number} index @param {number} weeks @returns {[number, number]} */
const cellAt = (index, weeks) => [-7 + (index % 7) * 2, -weeks + Math.floor(index / 7) * 2];

/** @param {Pen} pen @param {LookFrame} f @param {{ weeks: number, cells: Cell[], kinds: [string, string][] }} draw @param {boolean} bare */
function month(pen, f, draw, bare) {
  const a = ease(f.a);
  const picked = draw.cells.findIndex((cell) => cell.inside && cell.key === f.pick);
  const lifted = picked !== -1;
  monthCamera(pen, f, draw.weeks, lifted);
  pen.lamp(1262, 560, 620, "civic", 0.15 * a);
  pen.begin();
  draw.cells.forEach((cell, q) => {
    const [x, y] = cellAt(q, draw.weeks);
    const mine = q === picked;
    const z = mine ? raised : 0;
    const dim = (cell.inside ? 1 : 0.3) * (lifted && !mine ? 0.5 : 1);
    pen.box(x + 0.08, y + 0.08, z - 0.22, 1.84, 1.84, 0.22, mine ? "civic" : cell.today ? "next" : "slab", { L: mine ? 5 : -2, a: dim, fl: mine ? 0.9 : cell.today ? 1.1 : cell.off ? 0.35 : 0.7 });
    cell.blocks.forEach((c, j) => pen.box(x + 0.3, y + 0.2, z + j * 0.34, 1.4, 1, 0.34 * ease(f.a * 1.8 - q * 0.02 - j * 0.06), c, { L: (mine ? 6 : 0) + j, a: (cell.past && !mine ? 0.5 : 1) * dim }));
  });
  pen.end(a);
  if (bare) return;
  draw.cells.forEach((cell, q) => {
    if (!cell.inside) return;
    const [x, y] = cellAt(q, draw.weeks);
    const mine = q === picked;
    const fade = lifted && !mine ? 0.5 : cell.past && !mine ? 0.75 : 1;
    const [X, Y] = pen.project([x + 0.42, y + 1.56, mine ? raised : 0]);
    pen.text(cell.date, X, Y + 2, cell.today || mine ? 36 : 28, cell.today ? "next" : cell.past && !mine ? lookTheme.soft : lookTheme.ink, a * fade, "center", 700);
    if (cell.more === 0) return;
    const [U, V] = pen.project([x + 1.42, y + 1.56, mine ? raised : 0]);
    pen.text(`+${cell.more}`, U, V + 2, 28, lookTheme.ink, a * fade, "center", 700);
  });
  letters.forEach((letter, q) => {
    const [x, y] = pen.project([-6 + q * 2, -draw.weeks - 0.7, 0]);
    pen.text(letter, x, y, 32, lookTheme.soft, a, "center", 700);
  });
  if (!lifted) {
    key(pen, draw.kinds, 1150 - keyWide(pen, draw.kinds) / 2, 868, a, true);
    return;
  }
  const cell = draw.cells[picked];
  const [x, y] = cellAt(picked, draw.weeks);
  events(pen, cell.list, cell.extra, 1, (_item, j) => pen.project([x + 1.6, y + 0.5, raised + Math.min(j, Math.max(0, cell.blocks.length - 1)) * 0.34 + 0.2]));
}

/** @param {Pen} pen @param {LookFrame} f @param {[string, string, string][]} cards */
function reminders(pen, f, cards) {
  pen.stack(cards.map(([title, sub, when]) => [pen.clip(title, 850 - pen.wide(when, 34, 500, true), 46, 700), sub, when]), ease(f.a), "next");
  if (cards.length > 0) pen.lock(1250, 795, 1010, 236, "next", f.a, f.a);
}

/** @param {LookFrame} f @returns {{ days: Day[], kinds: [string, string][], on: number | null } | null} */
function weekOf(f) {
  const all = f.draws.calendar;
  if (all === null || all === undefined || !isWeek(all)) return null;
  const on = f.tab === "calendar" ? null : f.draw?.on;
  return on === null || (Number.isInteger(on) && on >= 0 && on < all.days.length) ? { days: all.days, kinds: all.kinds, on } : null;
}

/** @param {any} item */
const isItem = (item) => [item?.time, item?.title, item?.tone].every((one) => typeof one === "string") && (item.from === null || typeof item.from === "number");
/** @param {any} kinds */
const isKinds = (kinds) => Array.isArray(kinds) && kinds.length <= 4 && kinds.every((one) => Array.isArray(one) && typeof one[0] === "string" && typeof one[1] === "string");
/** @param {any} block */
const isBlock = (block) => [block?.from, block?.to, block?.lane, block?.lanes].every((one) => typeof one === "number" && Number.isFinite(one)) && block.lanes >= 1 && typeof block.tone === "string";
/** @param {any} draw */
const isWeek = (draw) => Array.isArray(draw.days) && draw.days.length >= 1 && draw.days.length <= 7 && isKinds(draw.kinds) && draw.days.every((/** @type {any} */ day) => typeof day.name === "string" && Array.isArray(day.blocks) && day.blocks.every(isBlock) && Array.isArray(day.allDay) && Array.isArray(day.list) && day.list.every(isItem));
/** @param {any} draw */
const isMonth = (draw) => Number.isInteger(draw.weeks) && draw.weeks >= 4 && draw.weeks <= 6 && Array.isArray(draw.cells) && draw.cells.length === draw.weeks * 7 && isKinds(draw.kinds) && draw.cells.every((/** @type {any} */ cell) => typeof cell.key === "string" && typeof cell.date === "string" && Array.isArray(cell.blocks) && cell.blocks.length <= 3 && Array.isArray(cell.list) && cell.list.every(isItem));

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

/** @param {LookFrame} f @returns {[number, number, number, number] | null} */
function monthMoves(f) {
  const { weeks, cells, kinds } = /** @type {{ weeks: number, cells: Cell[], kinds: [string, string][] }} */ (/** @type {unknown} */ (f.draw));
  const lifted = cells.some((cell) => cell.inside && cell.key === f.pick);
  const long = Math.max(2, ...cells.map((cell) => Math.max(String(cell.date).length, String(cell.more).length + 1)));
  const box = reach(0.34 + f.spin, 0.03, 0.98, monthSize(weeks) * (lifted ? 0.82 : 1), lifted ? 1092 : 1262, 554, [-7, -weeks - 0.7, -0.22, 7, weeks, 2.3], 14 + long * 18);
  if (lifted) return join(box, [listX - 60, 240, listX, 910]);
  const half = kinds.reduce((sum, [name]) => sum + 84 + name.length * 34, -40) / 2 + 12;
  return kinds.length === 0 ? box : join(box, [1150 - half, 856, 1150 + half, 908]);
}

/** @param {LookFrame} f @returns {[number, number, number, number] | null} */
function weekMoves(f) {
  const all = weekOf(f);
  if (all === null || all.days.some((day) => day.blocks.some((one) => one.lane < 0 || one.lane > one.lanes - 1))) return null;
  const lift = all.on === null ? 0 : 1.1;
  const tall = Math.max(0.75, ...all.days.map((day) => (day.allDay.length - 1) * 0.3 + 0.26));
  const side = Math.max(2, ...all.days.map((day) => Math.max(String(day.name).length, String(day.date).length))) * 16 + 16;
  const [x0, y0, x1, y1] = reach(0.6 + f.spin, 0.03, 0.74, all.on === null ? 52 : 42, all.on === null ? 1250 : 1134, all.on === null ? 538 : 560, [-7.4, back - 1.25, -0.25, 7, front + 0.6, lift + tall], 16);
  /** @type {[number, number, number, number]} */
  const box = [x0 - Math.max(170, side), y0, x1 + side, y1 + 80];
  if (all.on !== null) return join(box, [listX - 60, 240, listX, 910]);
  return all.kinds.length === 0 ? box : join(box, [1628, 210, 1680, 210 + all.kinds.length * 56]);
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 0,
  fits(tab, draw) {
    if (tab === "reminder") return Array.isArray(draw.cards) && draw.cards.length <= 5 && draw.cards.every((/** @type {any} */ card) => Array.isArray(card) && card.every((one) => typeof one === "string"));
    if (tab === "month") return isMonth(draw);
    return tab === "calendar" ? isWeek(draw) : Number.isInteger(draw.on);
  },
  rests: (f) => f.tab === "reminder",
  moves(f) {
    if (f.tab === "reminder") return [0, 0, 0, 0];
    if (f.draw === null) return null;
    return onScreen(f.tab === "month" ? monthMoves(f) : weekMoves(f));
  },
  paint(pen, f) {
    const draw = /** @type {any} */ (f.draw);
    if (f.tab === "reminder") return reminders(pen, f, draw.cards);
    if (f.tab === "month") return month(pen, f, draw, false);
    const all = weekOf(f);
    if (all === null) throw new Error("the lifted day has no week to sit in");
    week(pen, f, all.days, all.kinds, all.on, false);
  },
  bare(pen, f) {
    if (f.tab === "reminder") return pen.stack([["", ""], ["", ""], ["", ""]], f.a, "slab");
    if (f.tab === "month") return month(pen, f, { weeks: 5, kinds: [], cells: Array.from({ length: 35 }, () => ({ key: "", date: "", inside: true, today: false, past: false, off: false, blocks: [], more: 0, list: [], extra: 0 })) }, true);
    week(pen, f, Array.from({ length: 7 }, () => ({ id: "", name: "", date: "", today: false, off: false, blocks: [], allDay: [], list: [], more: 0 })), [], null, true);
  },
  spots(f) {
    const pen = spotPen;
    if (f.tab === "reminder" || f.draw === null) return [];
    if (f.tab === "month") {
      const { weeks, cells } = /** @type {{ weeks: number, cells: Cell[] }} */ (/** @type {unknown} */ (f.draw));
      const lifted = cells.some((cell) => cell.inside && cell.key === f.pick);
      const size = monthSize(weeks) * (lifted ? 0.82 : 1);
      return cells.flatMap((cell, q) => {
        if (!cell.inside) return [];
        const [x, y] = cellAt(q, weeks);
        const [X, Y] = pen(0.34 + f.spin, 0.98, size, lifted ? 1092 : 1262, 554, [x + 1, y + 1, cell.key === f.pick ? raised : 0]);
        return [{ key: `day-${cell.key}`, pick: cell.key, box: /** @type {[number, number, number, number]} */ ([X - size * 0.86, Y - size * 0.62, X + size * 0.86, Y + size * 0.62]) }];
      });
    }
    const all = weekOf(f);
    if (all === null) return [];
    const size = all.on === null ? 52 : 42;
    const middle = all.on === null ? [1250, 538] : [1134, 560];
    return all.days.flatMap((day, q) => {
      const tab = q === all.on ? "calendar" : day.id;
      const at = (/** @type {number} */ y) => pen(0.6 + f.spin, 0.74, size, middle[0], middle[1], [-6 + q * 2, y, q === all.on ? 1.1 : 0]);
      const [lx, ly] = at(front + 0.6);
      const [mx, my] = at(0);
      return [
        { key: `${day.id}-name`, tab, box: /** @type {[number, number, number, number]} */ ([lx - 46, ly - 2, lx + 34, ly + 74]) },
        { key: `${day.id}-day`, tab, box: /** @type {[number, number, number, number]} */ ([mx - size * 0.8, my - size * 1.5, mx + size * 0.8, my + size * 1.5]) },
      ];
    });
  },
};

/** @param {number} yaw @param {number} pitch @param {number} size @param {number} ox @param {number} oy @param {number[]} at @returns {[number, number]} */
function spotPen(yaw, pitch, size, ox, oy, at) {
  const d = at[0] * Math.sin(yaw) + at[1] * Math.cos(yaw);
  return [ox + (at[0] * Math.cos(yaw) - at[1] * Math.sin(yaw)) * size, oy + (d * Math.sin(pitch) - at[2] * Math.cos(pitch)) * size];
}
