// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { isTeachCard, teachKeys, teachSay, teachShown, teachView, teachWhatMost } from "./wall-teach.js";

/** @type {import("./wall-teach.js").TeachCard} */
const fromTheApi = { patch: "79", at: "2026-11-29T19:00:00.000Z", what: "teach me the last patch: one idea and three questions (reco\u2026" };
const quiet = { opened: false, resting: false, bedtime: false, busy: false };

test("the API's own card, pasted from api/src/modules/teach/teach.test.ts, is accepted with exactly its three keys", () => {
  assert.ok(isTeachCard(fromTheApi));
  assert.deepEqual(Object.keys(fromTheApi), teachKeys);
  assert.equal([...fromTheApi.what].length, teachWhatMost);
});

test("anything else is refused: missing or extra keys, an odd patch number or time, words too long or with control or direction characters", () => {
  for (const odd of [null, [], "79", {}, { ...fromTheApi, extra: 1 }, { patch: "79", at: fromTheApi.at }, { ...fromTheApi, patch: 79 }, { ...fromTheApi, patch: "12345" }, { ...fromTheApi, patch: "7a" }, { ...fromTheApi, at: "yesterday" }, { ...fromTheApi, what: "x".repeat(61) }, { ...fromTheApi, what: "a\nb" }, { ...fromTheApi, what: "a\u202eb" }, { ...fromTheApi, what: 5 }]) {
    assert.equal(isTeachCard(odd), false, JSON.stringify(odd));
  }
  assert.ok(isTeachCard({ ...fromTheApi, what: "" }));
});

test("the card shows only on the main wall at rest: never with a page open, resting, at bedtime or while something else has the wall", () => {
  assert.ok(teachShown({ teach: fromTheApi, ...quiet }));
  assert.equal(teachShown({ teach: undefined, ...quiet }), false);
  assert.equal(teachShown({ teach: { patch: "x" }, ...quiet }), false);
  for (const key of ["opened", "resting", "bedtime", "busy"]) assert.equal(teachShown({ teach: fromTheApi, ...quiet, [key]: true }), false, key);
});

test("its words are the patch's number, the hub's words for it and what to say to Jarvis", () => {
  assert.deepEqual(teachView(fromTheApi), { title: "Patch 79 is in", what: fromTheApi.what, say: teachSay });
  assert.equal(teachSay, "Say \u201cteach me the last patch\u201d");
});

test("the card's elements are in wall.html, and its classes are its own in wall.css, with no animation, shadow or blur", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  for (const id of ["teach", "teach-title", "teach-what", "teach-say"]) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.includes('<section id="teach" class="teach-card" aria-label="A new patch" hidden>'));
  for (const name of ["teach-card", "teach-title", "teach-what", "teach-say"]) assert.equal(css.split(`.${name} {`).length, 2, name);
  const own = css.slice(css.indexOf(".teach-card {"), css.indexOf("}", css.indexOf(".teach-say {")) + 1);
  assert.ok(!/animation|transition|box-shadow|filter|will-change/.test(own));
});

/**
 * @param {string} css
 * @param {string} selector
 * @returns {number}
 */
function fontSizeOf(css, selector) {
  const at = css.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, selector);
  const rule = css.slice(at, css.indexOf("}", at));
  const size = /font-size:\s*([\d.]+)px/.exec(rule) ?? /font:[^;]*?([\d.]+)px/.exec(rule);
  assert.ok(size !== null, `${selector} sets its size`);
  return Number(size[1]);
}

test("the patch card's words are at least 14px, to be read from across the room", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  for (const selector of [".teach-title", ".teach-say"]) assert.ok(fontSizeOf(css, selector) >= 14, `${selector} is at least 14px, to be read across a room`);
});
