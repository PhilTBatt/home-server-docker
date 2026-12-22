// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { emptyRestMs, presenceSigns } from "./wall-presence.js";
import { restingNow, signKey } from "./wall-standby.js";

/**
 * @param {Partial<import("./wall-standby.js").Signs>} [over]
 * @returns {import("./wall-standby.js").Signs}
 */
function signs(over = {}) {
  return { jarvisSeq: 4, activity: "waiting", opened: null, movedAt: -Infinity, mode: "normal", playing: null, morningOn: false, timerSoon: false, fitting: false, ...over };
}

test("the room's signs are read only in the hub's exact shape, and without them the wall's signs are exactly as before", () => {
  assert.deepEqual(presenceSigns({ presence: { moved: 3, empty: false } }), { moved: 3, empty: false });
  for (const odd of [null, {}, { presence: null }, { presence: [] }, { presence: { moved: 3 } }, { presence: { moved: 3, empty: false, more: 1 } }, { presence: { moved: -1, empty: false } }, { presence: { moved: 1.5, empty: false } }, { presence: { moved: 1e10, empty: false } }, { presence: { moved: "3", empty: false } }, { presence: { moved: 3, empty: "yes" } }]) assert.deepEqual(presenceSigns(odd), {}, JSON.stringify(odd));
  assert.equal(signKey(signs({ ...presenceSigns({}) })), signKey(signs()));
});

test("something moving in the room is a sign, like the pointer moving, and still being there isn't a new one", () => {
  assert.notEqual(signKey(signs({ moved: 4, empty: false })), signKey(signs({ moved: 3, empty: false })));
  assert.equal(signKey(signs({ moved: 3, empty: false })), signKey(signs({ moved: 3, empty: true })), "the room going still isn't a sign of someone");
  const awake = { minutes: 20, lastSignAt: 19 * 60_000, now: 20 * 60_000, signs: signs({ moved: 4, empty: false }) };
  assert.equal(restingNow(awake), false, "movement a minute ago keeps the wall awake");
  assert.equal(restingNow({ ...awake, now: 39 * 60_000 }), true, "and with someone still in the room it rests by its own quiet minutes, as before");
});

test("an empty room rests the wall a minute after the last sign, with standby's own minutes off too, and never over a page, music, the morning, a timer, set-up or Jarvis", () => {
  const empty = { minutes: null, lastSignAt: 0, now: emptyRestMs, signs: signs({ moved: 4, empty: true }) };
  assert.equal(emptyRestMs, 60_000);
  assert.equal(restingNow(empty), true);
  assert.equal(restingNow({ ...empty, now: emptyRestMs - 1 }), false, "a sign in the last minute, a mode change or Jarvis speaking, is given its minute");
  assert.equal(restingNow({ ...empty, minutes: 20 }), true, "sooner than the quiet minutes would");
  for (const over of [{ morningOn: true }, { opened: "train" }, { playing: "A song" }, { activity: "speaking" }, { activity: "needs" }, { timerSoon: true }, { fitting: true }]) assert.equal(restingNow({ ...empty, signs: signs({ moved: 4, empty: true, ...over }) }), false, JSON.stringify(over));
  assert.equal(restingNow({ ...empty, signs: signs({ moved: 4, empty: false }) }), false, "not empty and standby off: it stays awake");
  assert.equal(restingNow({ ...empty, signs: signs() }), false, "with the rule off, standby off still means never");
});

test("the wall reads the room's signs from what Jarvis's desk tells it into the same signs standby already uses, and nothing else on the wall reads them", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /arrived: arrivedOf\(picture\), \.\.\.presenceSigns\(told\.jarvis\) \};\n  const key = signKey\(signs\);/, "from the answer the wall is already waiting on, so movement reaches it within a second or so");
  assert.equal(wall.split("presenceSigns").length - 1, 2, "imported once, used once");
  assert.doesNotMatch(wall, /\.presence\b/);
});
