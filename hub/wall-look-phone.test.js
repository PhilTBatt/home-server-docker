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

/** @param {any} page @param {string} tab @param {Record<string, any>} [more] @returns {any} */
const resting = (page, tab, more = {}) => {
  const body = page.tabs.find((/** @type {any} */ one) => one.id === tab).body;
  return { t: 6, tab, from: tab, e: 1, a: 1, draw: body.draw, draws: Object.fromEntries(page.tabs.map((/** @type {any} */ one) => [one.id, one.body?.draw ?? null])), body, page, flip: false, pick: null, still: false, spin: 0, look: null, ...more };
};

test("at rest the rings and the phone move while it rings or buzzes, only the phone once it's found, nothing when time's up, and never under the ring in the corner", () => {
  assert.deepEqual(look.moves?.(resting(fixtures.full, "ringing")), [694, 250, 1806, 978]);
  assert.deepEqual(look.moves?.(resting(fixtures.lost, "ringing")), [694, 250, 1806, 978]);
  assert.deepEqual(look.moves?.(resting(fixtures.once, "once")), [694, 250, 1806, 978]);
  assert.deepEqual(look.moves?.(resting(fixtures.found, "found")), [694, 230, 1806, 890]);
  assert.deepEqual(look.moves?.(resting(fixtures.over, "over")), [0, 0, 0, 0]);
  for (const [name, page] of Object.entries(fixtures)) {
    const box = look.moves?.(resting(page, page.tabs[0].id)) ?? [0, 0, 0, 0];
    assert.ok(box[0] >= 132 + 96 || box[2] === 0, name);
  }
  const wordy = structuredClone(fixtures.full);
  wordy.tabs[0].body.draw.words = "x".repeat(25);
  assert.equal(look.moves?.(resting(wordy, "ringing")), null, "words too long to be sure of are drawn whole");
});
