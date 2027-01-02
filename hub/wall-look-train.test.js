// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import { look } from "./wall-look-train.js";
import * as fixtures from "./wall-look-fixtures/train.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

const names = ["Stonebridge", "Mill Lane", "Fernhill", "Lakeside", "Harrow Green", "Priory Road", "Elmfield Parkway and Airport", "Quarry Bank", "Ashdown", "City Stonebridge Low Level"];
/** @param {number} count @param {number} on @param {number | null} at */
const lineOf = (count, on, at) => ({ at, mark: at === null ? null : { head: "It’s here now", under: "Three stops away" }, stops: Array.from({ length: count }, (_, i) => ({ name: names[i % names.length], time: "18:51", gone: at !== null && i < at, off: false, me: i === on ? "on" : i === count - 1 ? "off" : null, you: i === on })) });
/** @param {any[]} lines */
const pageOf = (...lines) => ({ ...fixtures.full, tabs: [{ ...fixtures.full.tabs[0], body: { ...fixtures.full.tabs[0].body, draw: { kind: "line", lines } } }] });

test("every train page in the fixtures is one the screen takes, and no label sits on another", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const { written } = drawn(look, page, tab.id);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
    }
  }
});

test("from two stops to sixty, wherever the train is, no label is on another and his stop and the last are always named", () => {
  for (const count of [2, 3, 4, 5, 6, 7, 9, 12, 16, 20, 40, 60]) {
    for (const on of new Set([0, Math.floor(count / 2), Math.max(0, count - 2)])) {
      for (const at of [null, 0, count / 3, count - 1]) {
        const { written, words } = drawn(look, pageOf(lineOf(count, on, at)), "train");
        assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${count} stops, on at ${on}, train at ${at}`);
        assert.ok(words.includes("you"), `${count} stops, on at ${on}`);
        assert.ok(words.join(" ").includes(names[(count - 1) % names.length].slice(0, 4)), `${count} stops, the end`);
      }
    }
  }
});

test("a change is two lines, with the time in and the time out at the station between them", () => {
  for (const [first, second] of [[2, 2], [3, 3], [4, 3], [6, 4], [10, 14]]) {
    for (const on of new Set([0, Math.floor(first / 2), first - 2])) {
      const { written, words } = drawn(look, pageOf(lineOf(first, on, 0.5), { ...lineOf(second, -1, null) }), "train");
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${first} and ${second}, on at ${on}`);
      assert.ok(words.includes("in 18:51") && words.includes("out 18:51") && words.includes("you"), `${first} and ${second}, on at ${on}`);
    }
  }
});

test("every fixture with him still to get on says where he is", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    const draw = page.tabs[0].body.draw;
    if (draw?.lines?.[0].stops.some((/** @type {any} */ stop) => stop.you)) assert.ok(drawn(look, page, "train").words.some((/** @type {string} */ words) => /^you\b/.test(words)), name);
  }
});

test("a stop the train misses out says so, and has no time", () => {
  const { words } = drawn(look, fixtures.cantsee, "train");
  assert.ok(words.includes("not stopping"));
  assert.deepEqual(words.filter((one) => /\d/.test(one)), ["18:51", "19:23"]);
});

test("a line it can't draw is turned down, and the grey outline says nothing", () => {
  const good = lineOf(3, 1, 0);
  assert.equal(look.fits("train", { kind: "line", lines: [good] }), true);
  for (const bad of [{ ...good, at: 5 }, { ...good, at: "2" }, { ...good, stops: [] }, { ...good, mark: "here" }]) assert.equal(look.fits("train", { kind: "line", lines: [bad] }), false);
  assert.equal(look.fits("train", { kind: "line", lines: [good, good, good] }), false);
  assert.equal(look.fits("nexttrains", { kind: "queue", station: null, trains: [{}] }), false);
  assert.deepEqual(drawn(look, fixtures.full, "train", { a: -1 }).words, []);
});

test("a replacement bus says it's a bus where he gets on, at the change and in the queue, and is one box, not a train's two", () => {
  assert.ok(drawn(look, fixtures.bus, "train").words.includes("you, by bus"));
  const change = drawn(look, fixtures.buschange, "train").words;
  assert.ok(change.includes("bus 19:12") && !change.includes("out 19:12") && change.includes("you"));
  assert.ok(drawn(look, fixtures.bus, "nexttrains").words.includes("a bus"));
  const boxes = (/** @type {any} */ page, /** @type {string} */ tab) => {
    let windows = 0;
    const pen = new Proxy({ view: null, scatter: 0, bare: false }, { get: (own, name) => (name in own ? /** @type {any} */ (own)[name] : name === "box" ? (/** @type {any[]} */ ...given) => void (windows += given[7]?.win === undefined ? 0 : 1) : name === "wide" ? (/** @type {string} */ words, /** @type {number} */ size) => words.length * size * 0.5 : name === "wrap" ? (/** @type {string} */ words) => [words] : name === "clip" ? (/** @type {string} */ words) => words : name === "project" ? (/** @type {number[]} */ at) => [at[0] * 50 + 1255, at[1] * 20 + 600] : name === "around" ? () => [900, 500, 100, 100] : () => undefined) });
    const { body } = page.tabs.find((/** @type {any} */ one) => one.id === tab);
    look.paint(/** @type {any} */ (pen), /** @type {any} */ ({ draw: body.draw, body, a: 1, t: 0, spin: 0 }));
    return windows;
  };
  assert.deepEqual([boxes(fixtures.askedbus, "train"), boxes(fixtures.asked, "train")], [1, 2]);
  assert.deepEqual([boxes(fixtures.bus, "nexttrains"), boxes(fixtures.full, "nexttrains")], [3, 6]);
});

test("where he's going is written whole after a change too, with a name of two long words", () => {
  const stop = (/** @type {string} */ name, more = {}) => ({ name, time: "18:51", gone: false, off: false, me: null, you: false, ...more });
  for (const end of ["Stonebridge Piccadilly", "Lakeside International", "Port Example Oxford Road"]) {
    for (const between of [0, 3, 9]) {
      const second = [stop("Millbank", { me: "on" }), ...Array.from({ length: between }, (_, i) => stop(names[i])), stop(end, { me: "off" })];
      const { written, words } = drawn(look, pageOf({ stops: [stop("Elmfield", { me: "on", you: true }), stop("Millbank", { me: "off" })], at: null, mark: null }, { stops: second, at: null, mark: null }), "train");
      assert.ok(words.join(" ").includes(end), `${end}, ${between} between`);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${end}, ${between} between`);
    }
  }
});

test("this month is one dot for each journey, the way in and the way home on lines of their own, with the minutes only on a late one", () => {
  const { words } = drawn(look, fixtures.monthtab, "commute");
  assert.deepEqual([words.filter((word) => word === "Going in" || word === "Coming home").length, words.filter((word) => / min$/.test(word)).sort()], [2, ["12 min", "26 min"]]);
  assert.equal(look.fits("commute", { kind: "days", marks: Array.from({ length: 41 }, () => ({})) }), false);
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

test("at rest the month of journeys moves only along its rails, one strip or two", () => {
  assert.deepEqual(look.moves?.(resting(fixtures.monthtab, "commute")), [600, 370, 1840, 720]);
  assert.deepEqual(look.moves?.(resting(fixtures.monthone, "commute")), [600, 520, 1840, 600]);
  assert.deepEqual(look.moves?.(resting(fixtures.monthempty, "commute")), [600, 520, 1840, 600]);
  assert.deepEqual(look.moves?.(resting(fixtures.monthtab, "commute", { spin: 0.4 })), [600, 370, 1840, 720]);
});

test("at rest a line and the waiting trains sway as one, so their box holds the track, every label and the words over the train", () => {
  assert.deepEqual(look.moves?.(resting(fixtures.full, "train")), [574, 251, 1920, 940]);
  assert.deepEqual(look.moves?.(resting(fixtures.change, "train")), [586, 160, 1900, 940]);
  assert.deepEqual(look.moves?.(resting(fixtures.full, "nexttrains")), [614, 270, 1893, 923]);
  assert.deepEqual(look.moves?.(resting(pageOf(lineOf(5, 1, null)), "train")), [574, 251, 1920, 940]);
  assert.deepEqual(look.moves?.(resting(pageOf(lineOf(5, 1, 2)), "train")), [574, 251, 1920, 940]);
  const one = fixtures.full.tabs[1].body.draw;
  const wordy = /** @type {number[]} */ (look.moves?.(resting(fixtures.full, "nexttrains", { draw: { ...one, trains: one.trains.map((/** @type {any} */ each) => ({ ...each, word: "w".repeat(60) })) } })));
  assert.ok(wordy[0] < 614 && wordy[2] > 1893, "longer words under a waiting train widen its box");
  for (const tab of ["train", "nexttrains"]) assert.equal(look.moves?.(resting(fixtures.full, tab, { spin: 0.3 })), null, tab);
  assert.equal(look.moves?.(resting(fixtures.full, "train", { draw: null })), null);
});

test("no train page in the fixtures has a box that touches the ring, and every word that sways is inside it", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(clearOfRing(look.moves?.(resting(page, tab.id))), `${name} ${tab.id}`);
      assert.deepEqual(strays(page, tab.id), [], `${name} ${tab.id}`);
    }
  }
  for (const count of [2, 9, 25, 60]) assert.deepEqual(strays(pageOf(lineOf(count, 1, 0)), "train"), [], `${count} stops`);
  assert.deepEqual(strays(pageOf(lineOf(6, 2, 3), lineOf(7, 3, null)), "train"), []);
});
