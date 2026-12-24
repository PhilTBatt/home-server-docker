// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import { look, ringPage } from "./wall-look-phone.js";
import { lookPages } from "./wall-look-pages.js";
import * as fixtures from "./wall-look-fixtures/phone.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

const now = Date.parse("2026-05-12T17:24:00.000Z");
/** @param {Record<string, any>} more @returns {any} */
const bodyOf = (more) => ringPage({ ms: 0, limit: 30, sends: 3, failed: 0, seconds: null, sinceMs: 0, ...more }, now)?.tabs[0].body;

test("each part of finding the phone is a page the screen takes, with the real time on it", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.ok(isLookPage(page), name);
    const [tab] = page.tabs;
    assert.ok(look.fits(tab.id, tab.body.draw), name);
    const { written, words } = drawn(look, page, tab.id);
    assert.deepEqual([onTop(written), outsideArea(written)], [[], []], name);
    assert.equal(words[0], "18:24", name);
  }
});

test("ringing counts the rings sent and the seconds left since it was read", () => {
  const body = bodyOf({ state: "ringing", ms: 12_000, sinceMs: 400 });
  assert.deepEqual([body.big, body.sub, body.rows[0]], ["Listen for it", "I’ve sent it three rings so far.", ["Stops in", "18\u00a0seconds"]]);
  assert.deepEqual(bodyOf({ state: "ringing", ms: 29_500 }).rows[0], ["Stops in", "1\u00a0second"]);
  assert.deepEqual(bodyOf({ state: "ringing", ms: 60_000 }).rows[0], ["Stops in", "0\u00a0seconds"]);
  assert.equal(bodyOf({ state: "ringing", limit: null }).rows[0][0], "Found it?");
  assert.equal(bodyOf({ state: "ringing", sends: 1, failed: 2 }).sub, "I’ve sent it one ring so far. Some didn’t get through.");
});

test("buzzed once, found and time's up each say only what's known", () => {
  assert.deepEqual([bodyOf({ state: "once" }).big, bodyOf({ state: "once" }).rows], ["Buzzed it once", []]);
  assert.deepEqual([bodyOf({ state: "found", seconds: 14 }).big, bodyOf({ state: "found", seconds: 14 }).rows[0]], ["There it is", ["Took", "14\u00a0seconds"]]);
  assert.equal(bodyOf({ state: "found" }).rows.length, 1);
  assert.deepEqual([bodyOf({ state: "over", seconds: 30 }).kick, bodyOf({ state: "over", seconds: 30 }).rows], ["Time’s up", [["Rang for", "30\u00a0seconds"]]]);
});

test("anything else puts nothing up", () => {
  for (const odd of [null, undefined, "ringing", [], {}, { state: "lost" }]) assert.equal(ringPage(odd, now), null);
});

test("the wall finds this drawing by its page", async () => {
  assert.equal((await lookPages.phone()).look, look);
});
