// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { countdownKeys, countdownRow, countdownRows, countdownsMost, countdownsShown, isWallCountdowns } from "./wall-countdowns.js";

/** @type {import("./wall-countdowns.js").WallCountdown[]} */
const fromTheApi = [{ name: "Christmas", date: "2026-12-25", days: 22 }];
const quiet = { opened: false, resting: false, bedtime: false, busy: false };

test("the API's own wall countdowns, pasted from api/src/modules/countdowns/countdowns.test.ts, are accepted with exactly their three keys", () => {
  assert.ok(isWallCountdowns(fromTheApi));
  assert.deepEqual(Object.keys(fromTheApi[0]), countdownKeys);
  assert.ok(isWallCountdowns([]));
});

test("anything else is refused: more than three, missing or extra keys, an odd date or day count, a name too long or with control or direction characters", () => {
  const one = fromTheApi[0];
  for (const odd of [null, {}, "Christmas", [one, one, one, one], [{ ...one, extra: 1 }], [{ name: "x", date: one.date }], [{ ...one, date: "25/12/2026" }], [{ ...one, days: -1 }], [{ ...one, days: 1.5 }], [{ ...one, days: "22" }], [{ ...one, name: "" }], [{ ...one, name: "x".repeat(41) }], [{ ...one, name: "a\nb" }], [{ ...one, name: "a\u202eb" }], [{ ...one, name: "a\u200bb" }]]) {
    assert.equal(isWallCountdowns(odd), false, JSON.stringify(odd));
  }
  assert.equal(countdownsMost, 3);
  assert.ok(isWallCountdowns([{ ...one, name: "x".repeat(40) }]));
});

test("the card shows only on the main wall at rest with something counting: never empty, with a page open, resting, at bedtime or while something else has the wall", () => {
  assert.ok(countdownsShown({ countdowns: fromTheApi, ...quiet }));
  assert.equal(countdownsShown({ countdowns: [], ...quiet }), false);
  assert.equal(countdownsShown({ countdowns: undefined, ...quiet }), false, "switched off, the picture has none");
  for (const key of ["opened", "resting", "bedtime", "busy"]) assert.equal(countdownsShown({ countdowns: fromTheApi, ...quiet, [key]: true }), false, key);
});

test("each row says the days left big, with today and tomorrow in words", () => {
  assert.deepEqual(countdownRow({ name: "Christmas", date: "2026-12-25", days: 22 }), { name: "Christmas", left: "22", unit: "days", when: "Fri 25 Dec", today: false });
  assert.deepEqual(countdownRow({ name: "Payday", date: "2026-12-04", days: 1 }), { name: "Payday", left: "1", unit: "day", when: "tomorrow", today: false });
  assert.deepEqual(countdownRow({ name: "Party", date: "2026-12-03", days: 0 }), { name: "Party", left: "Today", unit: "", when: "Thu 3 Dec", today: true });
  assert.equal(countdownRows([...fromTheApi, ...fromTheApi, ...fromTheApi, ...fromTheApi]).length, 3);
});

test("the wall puts names in only as text, its classes are its own, and the card steps aside under Jarvis's caption and isn't animated with reduced motion", () => {
  const code = readFileSync(new URL("./wall-countdowns.js", import.meta.url), "utf8");
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(code));
  const css = readFileSync(new URL("./wall-countdowns.css", import.meta.url), "utf8");
  const classes = [...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]);
  assert.ok(classes.every((name) => name.startsWith("cdw-") || name === "captioned"), classes.join(" "));
  const wall = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  assert.ok(!wall.includes(".cdw-"), "no clash with the main wall's styles");
  assert.match(css, /body\.captioned \.cdw-card \{\s*opacity: 0;/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.cdw-card \{\s*transition: none;/);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<section id="cdw" class="cdw-card" aria-label="Countdowns" hidden><\/section>/);
  assert.match(html, /<link rel="stylesheet" href="wall-countdowns.css">/);
});
