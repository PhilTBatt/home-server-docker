// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { isWallTrainWatches, moreWords, trainWatchKeys, trainWatchMost, trainWatchRow, trainWatchRows, trainWatchShown } from "./wall-trainwatch.js";

/** @type {import("./wall-trainwatch.js").WallTrainWatch[]} */
const fromTheApi = [{ from: "Testford Central", at: "14:10", to: null, stop: "Testford Central", side: "leave", minutes: 10, expected: "14:10", left: 20, late: 0, platform: "3", state: "watching", standIn: false }];
const quiet = { opened: false, resting: false, bedtime: false, busy: false };

test("the API's own wall card, pasted from api/src/modules/watchers/train.test.ts, is accepted with exactly its keys", () => {
  assert.ok(isWallTrainWatches(fromTheApi));
  assert.deepEqual(Object.keys(fromTheApi[0]), trainWatchKeys);
  assert.ok(isWallTrainWatches([]));
});

test("anything else is refused: more than three, missing or extra keys (the dot included), odd times, states, numbers or names with control or direction characters", () => {
  const one = fromTheApi[0];
  for (const odd of [null, {}, "x", [one, one, one, one], [{ ...one, dot: null }], [{ ...one, extra: 1 }], [{ ...one, at: "2pm" }], [{ ...one, expected: "25:00" }], [{ ...one, state: "late" }], [{ ...one, side: "pass" }], [{ ...one, minutes: 0 }], [{ ...one, minutes: 121 }], [{ ...one, left: -1 }], [{ ...one, left: 1.5 }], [{ ...one, late: "2" }], [{ ...one, platform: "<b>" }], [{ ...one, platform: "123456789" }], [{ ...one, from: "" }], [{ ...one, from: "x".repeat(61) }], [{ ...one, from: "a\nb" }], [{ ...one, stop: "a\u202eb" }], [{ ...one, to: "a\u200bb" }], [{ ...one, standIn: "no" }]]) {
    assert.equal(isWallTrainWatches(odd), false, JSON.stringify(odd));
  }
  assert.equal(trainWatchMost, 3);
  assert.ok(isWallTrainWatches([{ ...one, from: "x".repeat(60), left: null, expected: null, platform: null, late: -2 }]));
});

test("the card shows only on the main wall at rest with a train watched: never empty, with a page open, resting, at bedtime or while something else has the wall", () => {
  assert.ok(trainWatchShown({ trainWatch: fromTheApi, ...quiet }));
  assert.equal(trainWatchShown({ trainWatch: [], ...quiet }), false);
  assert.equal(trainWatchShown({ trainWatch: undefined, ...quiet }), false, "switched off, the picture has none");
  for (const key of ["opened", "resting", "bedtime", "busy"]) assert.equal(trainWatchShown({ trainWatch: fromTheApi, ...quiet, [key]: true }), false, key);
});

test("each row says the minutes left big, the train, and when it leaves or gets in, late or not, with its platform; cancelled and gone in words", () => {
  const one = fromTheApi[0];
  assert.deepEqual(trainWatchRow(one), { title: "14:10 from Testford Central", state: "watching", standIn: false, big: "20", unit: "min", line: "Leaves 14:10 \u00b7 on time \u00b7 platform 3", label: "The 14:10 from Testford Central: 20 minutes, warns at 10 minutes" });
  const arrive = { ...one, side: /** @type {const} */ ("arrive"), to: "Sample Halt", stop: "Sample Halt", expected: "14:54", late: 4, platform: null, state: /** @type {const} */ ("due"), left: 10 };
  assert.equal(trainWatchRow(arrive).line, "Gets in to Sample Halt 14:54 \u00b7 4 late");
  assert.match(trainWatchRow(arrive).label, /warning sent/);
  assert.deepEqual([trainWatchRow({ ...one, state: "cancelled", expected: null, left: null }).big, trainWatchRow({ ...one, state: "cancelled" }).line], ["Off", "Cancelled"]);
  assert.equal(trainWatchRow({ ...one, state: "gone", expected: "14:12" }).line, "Left 14:12");
  assert.equal(trainWatchRow({ ...one, left: null, expected: null }).big, "--");
  assert.equal(trainWatchRows([one, one, one, one]).length, 3);
  assert.deepEqual([moreWords(trainWatchRow(one)), moreWords(trainWatchRow({ ...one, state: "cancelled" })), moreWords(trainWatchRow({ ...one, left: null }))], ["14:10 Testford Central 20 min", "14:10 Testford Central off", "14:10 Testford Central --"]);
});

test("the wall puts names in only as text, its classes are its own, the card steps aside under Jarvis's caption, hides the patch card while it's up, and nothing animates", () => {
  const code = readFileSync(new URL("./wall-trainwatch.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall-trainwatch.css", import.meta.url), "utf8");
  const wallCss = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  assert.ok(!code.includes("innerHTML"));
  assert.ok(code.includes("textContent"));
  for (const name of new Set(css.match(/[.]twc-[a-z-]+/g) ?? [])) assert.ok(!wallCss.includes(name), name);
  assert.match(css, /body[.]captioned [.]twc-card {\s+opacity: 0;/);
  assert.match(css, /body[.]twc-on [.]teach-card/);
  assert.ok(!/animation/.test(css));
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<section id="twc" class="twc-card" aria-label="Trains being watched" hidden><[/]section>/);
  assert.match(html, /href="wall-trainwatch.css"/);
});

test("a train nothing's been read about yet isn't called on time", () => {
  const unread = { ...fromTheApi[0], left: null, late: null, platform: null };
  assert.equal(trainWatchRow(unread).line, "Leaves 14:10");
  assert.equal(trainWatchRow({ ...unread, platform: "3" }).line, "Leaves 14:10 · platform 3");
  assert.equal(trainWatchRow({ ...unread, late: 0 }).line, "Leaves 14:10 · on time");
  assert.equal(trainWatchRow({ ...unread, late: -2 }).line, "Leaves 14:10 · 2 early");
});
