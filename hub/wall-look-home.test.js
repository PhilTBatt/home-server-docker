// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookHome, isLookPage, soonTimer } from "./wall-look.js";
import { look } from "./wall-look-home.js";
import { look as night } from "./wall-look-night.js";
import { lookPages } from "./wall-look-pages.js";
import { overKeptMs, setFor, timerHome } from "./wall-look-timer.js";
import * as fixtures from "./wall-look-fixtures/home.js";
import * as nights from "./wall-look-fixtures/night.js";
import { drawn, onTop } from "./wall-look-fixtures/drawn.js";

/** @type {Record<string, any>} */
const sets = fixtures;

test("every home the hub could send is one the screen takes, and no label lands on another or off the edge", () => {
  for (const [name, home] of Object.entries(sets)) {
    assert.ok(isLookHome(home), name);
    for (const tab of home.home.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const { written } = drawn(look, home.home, tab.id);
      assert.deepEqual(onTop(written), [], `${name} ${tab.id}`);
      assert.deepEqual(written.filter(({ box: [x, y, X, Y] }) => x < 690 || y < 175 || X > 1850 || Y > 913).map((one) => one.words), [], `${name} ${tab.id}`);
    }
  }
});

test("only what's up is drawn, with its day in a line under it, and nothing down the side to pick", () => {
  const { words, spots } = drawn(look, sets.plain.home, "next");
  assert.deepEqual(words, ["18:51", "Train", "19:00", "Five-a-side", "20:10", "Print done", "22:00", "Most rain", "Now", "9 of 10 coming"]);
  assert.deepEqual(spots, [], "the rest are its tabs, along the bottom");
  for (const tab of sets.plain.home.tabs) assert.equal(drawn(look, sets.plain.home, tab.id).words.includes("Five-a-side"), true, `${tab.id}: the line stays whatever's up`);
});

test("a part that failed is drawn in grey with nothing made up, and the line has only what's known", () => {
  assert.deepEqual(drawn(look, sets.failed.home, "outside").words, ["22:00", "Most rain", "06:00", "Down to −1°", "Now"]);
  assert.doesNotThrow(() => drawn(look, sets.failed.home, "next", { a: -1 }));
});

test("guests get their three cards whichever tab is up, and only the ones that open are pickable", () => {
  for (const tab of ["outside", "next"]) {
    const { words, spots } = drawn(look, sets.guest.home, tab);
    assert.deepEqual(words.slice(-6), ["Outside", "4°, dry", "The moon", "Nearly full", "Busy", "19:00"]);
    assert.deepEqual(spots.map((spot) => spot.tab), [tab === "outside" ? "next" : "outside"]);
  }
});

test("a guest's card says its words whole, in smaller letters when they're long: every name the moon has, and the longest sky", () => {
  const page = sets.guest.home;
  for (const words of ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent", "\u221212\u00b0, heavy rain"]) {
    const tabs = page.tabs.map((/** @type {any} */ one) => (one.id === "outside" ? { ...one, body: { ...one.body, draw: { ...one.body.draw, cards: one.body.draw.cards.map((/** @type {any} */ card) => (card.thing === "moon" ? { ...card, words } : card)) } } } : one));
    const { written } = drawn(look, { ...page, tabs }, "outside");
    const said = written.find((one) => one.words === words);
    assert.ok(said !== undefined, `${words}: ${written.map((one) => one.words).join(", ")}`);
    const [left, top, right, bottom] = said.box;
    assert.ok(right - left <= 340 && bottom - top >= 28, words);
  }
});

test("an odd drawing is turned down", () => {
  const good = sets.plain.home.tabs[1].body.draw;
  for (const bad of [{}, { ...good, thing: "house" }, { ...good, label: 4 }, { ...good, tone: undefined }, { ...good, thing: "cards" }, { ...good, thing: "cards", cards: [] }]) assert.equal(look.fits("outside", bad), false, JSON.stringify(bad));
});

const now = Date.parse("2026-05-12T17:24:00.000Z");
test("a name of a dozen letters is never cut on the line of today", () => {
  for (const tab of ["outside", "train", "server"]) for (const name of ["timer", "over", "full"]) assert.ok(drawn(look, sets[name].home, tab).words.includes("Five-a-side"), `${name} ${tab}`);
});

const home = /** @type {any} */ (fixtures.full);

test("a timer's last minute is the big thing on Home, then says time's up, then goes", () => {
  const timer = (/** @type {number} */ left) => timerHome(home, { text: "pasta", due: new Date(now + left).toISOString(), from: new Date(now + left - 600_000).toISOString() }, now);
  assert.equal(timer(60_001), home);
  assert.equal(timer(-10_000), home);
  assert.equal(timerHome(home, null, now), home);
  assert.equal(timerHome(home, { text: "x", due: "soon", from: "" }, now), home);
  const last = timer(41_200);
  assert.ok(isLookPage(last.home));
  assert.deepEqual([last.home.opens, last.home.tabs.length], ["timer", 5]);
  const body = /** @type {any} */ (last.home.tabs[0].body);
  assert.deepEqual([body.kick, body.big, body.rows, body.draw.label], ["Pasta", "42\u00a0seconds", [["Goes off", "18:24"], ["Set for", "10\u00a0minutes"]], "42"]);
  assert.equal(timer(900).home.tabs[0].body?.big, "1\u00a0second");
  assert.equal(timer(-500).home.tabs[0].body?.big, "Time’s up");
  assert.equal(home.home.tabs.length, 5);
});

test("the note of the timer that's now the big thing goes, and other notes stay", () => {
  const noted = { ...home, notes: [{ tone: "next", what: "Timer: pasta", since: "Goes off at 18:24", tab: "timer" }, { tone: "next", what: "Timer: pasta", since: "Goes off at 18:24 tomorrow", tab: "timer" }, { tone: "next", what: "Timer", since: "Goes off at 18:40", tab: "timer" }] };
  assert.deepEqual(timerHome(noted, { text: "pasta", due: new Date(now + 30_000).toISOString(), from: "" }, now).notes.map((note) => note.since), ["Goes off at 18:40"]);
  assert.deepEqual([setFor(45_000), setFor(60_000), setFor(5_400_000), setFor(7_200_000), setFor(87_000), setFor(90_000), setFor(150_000), setFor(297_000)], ["45\u00a0seconds", "1\u00a0minute", "1\u00a0h\u00a030", "2\u00a0h", "1\u00a0min\u00a030", "1\u00a0min\u00a030", "2\u00a0min\u00a030", "5\u00a0minutes"]);
});

test("the night page says goodnight, holds still, and its moon is the real shape", () => {
  for (const page of Object.values(nights)) {
    assert.ok(isLookPage(page));
    assert.ok(night.fits("night", page.tabs[0].body.draw));
    assert.equal(drawn(night, page, "night").words[0], "Goodnight");
  }
  assert.equal(night.rests?.(/** @type {any} */ ({})), true);
});

test("Home and the night each have their drawing", async () => {
  for (const id of ["home", "night"]) assert.equal(typeof (await lookPages[id]()).look.paint, "function", id);
});

test("a timer that has just gone off is still the one Home is given, so it says time's up for its ten seconds and then goes", () => {
  const due = now + 30_000;
  const known = [{ text: "pasta", due: new Date(due).toISOString(), from: new Date(due - 600_000).toISOString(), timer: true }, { text: "bread", due: new Date(due + 3_600_000).toISOString(), from: new Date(due).toISOString(), timer: true }];
  const at = (/** @type {number} */ after) => timerHome(home, soonTimer(known, due + after, false), due + after);
  assert.deepEqual([at(500).home.opens, at(500).home.tabs[0].body?.kick, at(500).home.tabs[0].body?.big], ["timer", "Pasta", "Time’s up"]);
  assert.equal(at(overKeptMs - 1).home.tabs[0].body?.big, "Time’s up");
  assert.equal(at(overKeptMs), home);
  assert.equal(soonTimer(known, due + overKeptMs, false)?.text, "bread");
  assert.equal(soonTimer(known.slice(0, 1), due + overKeptMs, false), null);
});

test("another timer that goes off the same minute keeps its note", () => {
  const long = "potatoes and the second tray of roast vegetables in the top oven";
  const note = (/** @type {string} */ what, tab = "timer") => ({ tone: /** @type {const} */ ("next"), what, since: "Goes off at 18:24", tab });
  const left = (/** @type {string} */ text, /** @type {any[]} */ notes) => timerHome({ ...home, notes }, { text, due: new Date(now + 30_000).toISOString(), from: "" }, now).notes.map((one) => one.what);
  assert.deepEqual(left("potatoes and the second tra…", [note("Timer: pasta"), { ...note("Timer: potatoes and…"), whole: { what: `Timer: ${long}`, since: "" } }, note(`Timer: ${long}`), note("bread", "reminder")]), ["Timer: pasta", "bread"]);
  assert.deepEqual([left("Timer", [note("Timer")]), left("", [note("Timer")])], [[], []]);
});

/** @param {any} page @param {string} tab @param {Record<string, any>} [more] @returns {any} */
const resting = (page, tab, more = {}) => {
  const body = page.tabs.find((/** @type {any} */ one) => one.id === tab).body;
  return { t: 6, tab, from: tab, e: 1, a: 1, draw: body.draw, draws: Object.fromEntries(page.tabs.map((/** @type {any} */ one) => [one.id, one.body?.draw ?? null])), body, page, flip: false, pick: null, still: false, spin: 0, look: null, ...more };
};

/** @param {any} page @param {string} tab @param {Record<string, any>} [more] @returns {string[]} */
const strays = (page, tab, more = {}) => {
  const box = look.moves?.(resting(page, tab, more));
  if (box === null || box === undefined) return [];
  const first = drawn(look, page, tab, { t: 0, still: false, ...more }).written;
  return [2.6, 5.2, 7.9, 10.5, 13.1, 15.7, 18.3].flatMap((t) => drawn(look, page, tab, { t, still: false, ...more }).written.flatMap((one, i) => {
    const was = first[i]?.box ?? [0, 0, 0, 0];
    const same = one.box.every((value, at) => value === was[at]);
    const held = [one.box, was].every(([x, y, X, Y]) => x >= box[0] && y >= box[1] && X <= box[2] && Y <= box[3]);
    return same || held ? [] : [`${one.words} at ${t}`];
  }));
};

/** @param {number[] | null | undefined} box @returns {boolean} */
const clearOfRing = (box) => box === null || box === undefined || box[2] <= box[0] || box[0] >= 193 + 96 || box[1] >= 123 + 96;

test("at rest Home's box is the day line and whatever is up: a whole ring, a swaying scene with its pins, or a print on its bed", () => {
  /** @param {string} name @param {string} tab @param {Record<string, any>} [more] */
  const box = (name, tab, more = {}) => {
    drawn(look, sets[name].home, tab);
    return look.moves?.(resting(sets[name].home, tab, more));
  };
  assert.deepEqual(box("clock", "next"), [670, 173, 1844, 928]);
  assert.deepEqual(box("nothing", "next"), [670, 173, 1844, 928]);
  assert.deepEqual(box("timer", "timer"), [670, 170, 1844, 928]);
  assert.deepEqual(box("full", "next"), [670, 36, 1844, 928]);
  assert.deepEqual(box("full", "outside"), [670, 0, 1844, 928]);
  assert.deepEqual(box("full", "train"), [670, 8, 1844, 928]);
  assert.deepEqual(box("full", "server"), [670, 87, 1844, 928]);
  assert.deepEqual(box("full", "print"), [670, 5, 1844, 928]);
  assert.deepEqual(box("printed", "print"), [670, 5, 1844, 928]);
  assert.deepEqual(box("unshaped", "print"), [670, 68, 1844, 928]);
  assert.deepEqual(box("guest", "outside"), [617, 109, 1844, 928]);
  assert.equal(box("full", "server", { spin: 0.2 }), null);
  assert.equal(box("full", "server", { draw: null }), null);
  const unseen = { ...sets.full.home, tabs: [...sets.full.home.tabs] };
  assert.equal(look.moves?.(resting(unseen, "server")), null, "a page that has never been drawn has no seats to measure");
  const undated = { ...sets.clock.home, at: "no" };
  drawn(look, undated, "next");
  assert.deepEqual(look.moves?.(resting(undated, "next")), [1000, 173, 1520, 751]);
  const away = { ...sets.full.home };
  drawn(look, away, "next");
  assert.deepEqual(look.moves?.(resting(away, "next", { tab: "elsewhere" })), [670, 776, 1844, 928], "with nothing up, only the day line is left to move");
});

test("no Home in the fixtures has a box that touches the ring, and every word that sways is inside it", () => {
  for (const [name, home] of Object.entries(sets)) {
    for (const tab of home.home.tabs) {
      if (tab.body.draw === null) continue;
      drawn(look, home.home, tab.id);
      const box = look.moves?.(resting(home.home, tab.id));
      assert.ok(Array.isArray(box) && clearOfRing(box), `${name} ${tab.id}`);
      assert.deepEqual(strays(home.home, tab.id), [], `${name} ${tab.id}`);
    }
  }
});
