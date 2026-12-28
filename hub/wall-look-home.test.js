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
      assert.deepEqual(written.filter(({ box: [x, y, X, Y] }) => x < 690 || y < 180 || X > 1850 || Y > 900).map((one) => one.words), [], `${name} ${tab.id}`);
    }
  }
});

test("the ones that aren't up stay beside it with their name and one short fact, and picking one opens it", () => {
  const { words, spots } = drawn(look, sets.plain.home, "next");
  assert.deepEqual(words, ["Outside", "4°", "Train", "18:51", "Server", "2 down", "Print", "64%"]);
  assert.deepEqual(spots.map((spot) => spot.tab), ["outside", "train", "server", "print"]);
  for (const name of ["few", "two", "clock", "four", "plain"]) {
    const page = sets[name].home;
    const { spots: boxes } = drawn(look, page, page.tabs[0].id);
    assert.equal(boxes.length, page.tabs.length - 1, name);
    for (const { box } of boxes) assert.ok(box[0] >= 1320 && box[2] <= 1880 && box[1] >= 180 && box[3] <= 900, name);
    boxes.forEach((one, i) => boxes.slice(i + 1).forEach((two) => assert.ok(one.box[2] <= two.box[0] || two.box[2] <= one.box[0] || one.box[3] <= two.box[1] || two.box[3] <= one.box[1], name)));
  }
});

test("a part that failed stays there in grey saying so, with nothing made up", () => {
  const { words } = drawn(look, sets.failed.home, "outside");
  assert.deepEqual(words, ["Next", "No answer", "Train", "No answer", "Server", "No answer"]);
  assert.deepEqual(drawn(look, sets.failed.home, "next", { a: -1 }).words, ["Outside", "4°", "Train", "No answer", "Server", "No answer"]);
});

test("guests get their three cards whichever tab is up, and only the ones that open are pickable", () => {
  for (const tab of ["outside", "next"]) {
    const { words, spots } = drawn(look, sets.guest.home, tab);
    assert.deepEqual(words, ["Outside", "4°, dry", "The moon", "Nearly full", "Busy", "19:00"]);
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
    assert.ok(right - left <= 296.5 && bottom - top >= 28, words);
  }
});

test("an odd drawing is turned down", () => {
  const good = sets.plain.home.tabs[1].body.draw;
  for (const bad of [{}, { ...good, thing: "house" }, { ...good, label: 4 }, { ...good, tone: undefined }, { ...good, thing: "cards" }, { ...good, thing: "cards", cards: [] }]) assert.equal(look.fits("outside", bad), false, JSON.stringify(bad));
});

const now = Date.parse("2026-05-12T17:24:00.000Z");
test("a name of a dozen letters is never cut, whichever seat it has", () => {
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
  assert.deepEqual([setFor(45_000), setFor(60_000), setFor(5_400_000), setFor(7_200_000)], ["45\u00a0seconds", "1\u00a0minute", "1\u00a0h\u00a030", "2\u00a0h"]);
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
