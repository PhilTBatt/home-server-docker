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
    if (draw?.lines?.[0].stops.some((/** @type {any} */ stop) => stop.you)) assert.ok(drawn(look, page, "train").words.includes("you"), name);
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
