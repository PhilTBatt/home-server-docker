// @ts-check
import { ease, lookTheme, mix } from "./wall-look-pen.js";
import { drawPrint, shapeOf } from "./wall-look-print.js";
import { moonAt } from "./wall-look-night.js";
import { city, downBlock, outside, pitch, plate, sinceSeen, trainStop } from "./wall-look-things.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {import("./wall-look-pen.js").LookFrame} LookFrame */
/** @typedef {import("./wall-look-pen.js").LookTab} LookTab */
/** @typedef {Record<string, any>} Draw */

const kinds = ["football", "clock", "timer", "outside", "train", "server", "print", "cards"];
/** @type {Record<string, string>} */
const usual = { next: "clock", outside: "outside", train: "train", server: "server", print: "print" };
/** @type {Record<string, [number, number]>} */
const sizes = { football: [48, 11.5], clock: [215, 58], timer: [215, 58], print: [54, 12.5] };
/** @type {number[][][]} */
const seats = [[], [[1635, 510]], [[1635, 330], [1635, 690]], [[1510, 330], [1760, 330], [1635, 690]], [[1510, 330], [1760, 330], [1510, 690], [1760, 690]]];
const seatRoom = 206;
const farthest = 1836;
const cardWide = 320;
const cardGap = 345;
export const mostThings = 5;

/** @param {Record<string, Draw | null>} draws @returns {Draw[] | null} */
function cardsOf(draws) {
  return Object.values(draws).find((draw) => draw?.thing === "cards")?.cards ?? null;
}

/** @param {LookFrame} f @returns {{ tab: LookTab, draw: Draw, grey: boolean }[]} */
function things(f) {
  /** @type {{ tab: LookTab, draw: Draw, grey: boolean }[]} */
  const all = [];
  for (const tab of f.page.tabs.filter((one) => one.of === undefined).slice(0, mostThings)) {
    const draw = f.draws[tab.id];
    if (draw !== null && draw !== undefined && tab.body?.state !== "failed") {
      if (look.fits(tab.id, draw)) all.push({ tab, draw, grey: false });
    } else if (tab.body?.state === "failed" && usual[tab.id] !== undefined) all.push({ tab, draw: { thing: usual[tab.id], label: "No answer", tone: "stone", down: null, share: null, cloud: 0 }, grey: true });
  }
  return all;
}

/** @param {string} kind @param {number} place @param {number} others @returns {number[]} */
function seat(kind, place, others) {
  const [big, small] = sizes[kind] ?? [56, 15.5];
  if (place === 0) return [others === 0 ? 1250 : 1010, kind === "print" ? 700 : kind === "clock" || kind === "timer" ? 520 : kind === "football" ? 600 : 630, big, 1];
  const at = seats[Math.min(4, others)][place - 1] ?? seats[4][3];
  return [at[0], at[1], small, 0];
}

/** @param {string[]} ids @param {string} up @param {string} id @returns {number} */
function placeOf(ids, up, id) {
  return id === up ? 0 : ids.filter((one) => one !== up).indexOf(id) + 1;
}

/** @param {Pen} pen @param {Draw} draw @param {number} x @param {number} y @param {number} size @param {boolean} hero */
function clockThing(pen, draw, x, y, size, hero) {
  const whole = 1 - pen.scatter;
  pen.lamp(x, y, size * 1.8, draw.tone, 0.16);
  pen.clockRing(x, y, size, (draw.share ?? 0) * whole, draw.tone, whole, draw.clock ?? undefined);
  if (!hero) return;
  if (!draw.clock && draw.tone !== "stone") pen.text(draw.label, x, y, 64, lookTheme.soft, whole, "center", 600);
  if (typeof draw.title === "string" && draw.title !== "") pen.wrap(draw.title, 600, 44, 2, 700).forEach((line, i) => pen.text(line, x, y + size + 78 + i * 52, 44, lookTheme.ink, whole, "center", 700));
}

/** @param {Pen} pen @param {number} t @param {Draw} draw @param {number} x @param {number} y @param {number} size @param {boolean} hero @param {boolean} still */
function timerThing(pen, t, draw, x, y, size, hero, still) {
  const whole = 1 - pen.scatter;
  const left = Math.max(0, draw.left - (still ? 0 : sinceSeen(draw, t)));
  pen.lamp(x, y, size * 1.8, draw.tone, 0.16);
  for (let q = 0; hero && q < 60; q++) {
    const g = (q / 60) * Math.PI * 2;
    pen.line([[x + Math.sin(g) * (size - 34), y - Math.cos(g) * (size - 34)], [x + Math.sin(g) * (size - (q % 5 ? 46 : 58)), y - Math.cos(g) * (size - (q % 5 ? 46 : 58))]], q < left ? draw.tone : "grid", 4, (q < left ? 0.9 : 0.6) * whole, { flat: 1 });
  }
  pen.clockRing(x, y, size, (left / 60) * whole, draw.tone, whole);
  if (hero) pen.text(draw.label, x, y, size * 0.72, lookTheme.ink, whole, "center", 700);
}

/** @param {Pen} pen @param {number} t @param {Draw} draw @param {number} x @param {number} y @param {number} size @param {boolean} hero @param {number} spin */
function printThing(pen, t, draw, x, y, size, hero, spin) {
  const outline = draw.shape === null || draw.shape === undefined ? null : shapeOf(draw.shape, pen.again);
  if (outline !== null && typeof draw.share === "number" && !pen.bare) return drawPrint(pen, outline, draw.done ? 1 : draw.share, t, x, y, size, 1, { yaw: 0.74 + spin, nozzle: hero && !draw.done });
  const whole = 1 - pen.scatter;
  pen.model(plate("plate"), t, x, y, size, 1, { thin: !hero, spin, sway: 0.1, flat: true });
  if (typeof draw.share !== "number") return;
  const wide = size * 7;
  const top = y - size * 4.9;
  pen.meter(x - wide / 2, top, wide, Math.max(7, size * 0.34), draw.share, draw.tone, whole);
  if (hero) pen.text(draw.label, x, top - 70, 92, lookTheme.ink, whole, "center", 700);
}

/** @param {Pen} pen @param {number} t @param {Draw} draw @param {number} x @param {number} y @param {number} size @param {boolean} hero @param {number} spin @param {boolean} still */
function thing(pen, t, draw, x, y, size, hero, spin, still) {
  if (draw.thing === "timer") return timerThing(pen, t, draw, x, y, size, hero, still);
  if (draw.thing === "clock") return clockThing(pen, draw, x, y, size, hero);
  pen.lamp(x, y, size * 9, draw.tone, hero ? 0.22 : 0.12);
  if (draw.thing === "print") return printThing(pen, t, draw, x, y, size, hero, hero ? spin : 0);
  const model = draw.thing === "football" ? pitch : draw.thing === "outside" ? outside(draw) : draw.thing === "train" ? trainStop : city(draw.down);
  pen.model(model, t, x, y, size, 1, { thin: !hero, spin: hero ? spin : 0, sway: 0.1, c: draw.tone, flat: true });
}

/** @param {number} at @param {number} count @returns {number} */
function cardMiddle(at, count) {
  return 1250 + (at - (count - 1) / 2) * cardGap;
}

/** @param {Pen} pen @param {LookFrame} f @param {Draw[]} cards */
function paintCards(pen, f, cards) {
  cards.slice(0, 3).forEach((card, i, all) => {
    const x = cardMiddle(i, all.length);
    const g = ease(f.a * 1.5 - i * 0.12) * (1 - pen.scatter * 0.6);
    const on = card.tab === f.tab;
    pen.card(x - cardWide / 2, 210, cardWide, 560, g, { on, c: card.tone });
    if (card.thing === "moon") moonAt(pen, x, 420, 100, g, card.lit, card.growing);
    else if (card.thing === "clock") {
      pen.clockRing(x, 420, 100, card.share ?? 0, card.tone, g, card.clock ?? undefined);
    } else pen.model(outside(card), f.t, x, 430, 23, g, { thin: true, c: card.tone });
    pen.text(card.name, x, 640, 34, lookTheme.soft, g, "center", 500, true);
    const size = Math.max(28, Math.min(46, Math.floor((46 * (cardWide - 24)) / Math.max(1, pen.wide(card.words, 46, 700)))));
    pen.text(pen.clip(card.words, cardWide - 24, size, 700), x, 694, size, lookTheme.ink, g, "center", 700);
  });
}

/** @param {Pen} pen @param {LookFrame} f */
function paintThings(pen, f) {
  const all = things(f);
  const ids = all.map((one) => one.tab.id);
  const others = ids.length - 1;
  for (const { tab, draw, grey } of all) {
    const was = seat(draw.thing, placeOf(ids, ids.includes(f.from) ? f.from : f.tab, tab.id), others);
    const is = seat(draw.thing, placeOf(ids, f.tab, tab.id), others);
    const [x, y, size, hero] = was.map((from, i) => mix(from, is[i], f.e));
    pen.bare = grey;
    thing(pen, f.t, draw, x, y, size, hero > 0.5, f.spin, f.still);
    if (hero > 0.9 && draw.thing === "server" && draw.down > 0) {
      const [bx, by, bw, bh] = pen.around(...downBlock());
      pen.lock(bx, by, bw, bh, "bad", ease(f.e), ease(f.e));
    }
    pen.bare = false;
    const a = f.a * (1 - Math.min(1, hero * 3));
    const name = pen.clip(tab.name, seatRoom, 31, 500, true);
    pen.text(name, Math.min(x, farthest - pen.wide(name, 31, 500, true) / 2), y + 118, 31, lookTheme.soft, a, "center", 500, true);
    pen.text(pen.clip(draw.label, seatRoom, grey ? 32 : 42, 700), x, y + 160, grey ? 32 : 42, grey ? lookTheme.soft : draw.tone === "bad" ? "bad" : lookTheme.ink, a, "center", 700);
  }
}

/** @type {import("./wall-look-pen.js").Look} */
export const look = {
  cont: 2,
  turns: true,
  fits: (_tab, draw) => kinds.includes(draw.thing) && typeof draw.label === "string" && typeof draw.tone === "string" && (draw.thing !== "cards" || (Array.isArray(draw.cards) && draw.cards.length > 0)),
  paint(pen, f) {
    const cards = cardsOf(f.draws);
    if (cards !== null) paintCards(pen, f, cards);
    else paintThings(pen, f);
  },
  bare(pen, f) {
    paintThings(pen, f);
  },
  spots(f) {
    const cards = cardsOf(f.draws);
    if (cards !== null) return cards.slice(0, 3).flatMap((card, i, all) => (card.tab === undefined || card.tab === f.tab ? [] : [{ key: `home-${card.tab}`, tab: card.tab, box: /** @type {[number, number, number, number]} */ ([cardMiddle(i, all.length) - cardWide / 2, 210, cardMiddle(i, all.length) + cardWide / 2, 770]) }]));
    const ids = things(f).map((one) => one.tab.id);
    return ids.filter((id) => id !== f.tab).map((id) => {
      const [x, y] = seat("", placeOf(ids, f.tab, id), ids.length - 1);
      return { key: `home-${id}`, tab: id, box: [x - 118, y - 130, x + 118, y + 186] };
    });
  },
};
