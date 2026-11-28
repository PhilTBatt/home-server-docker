// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { busy, restingLine, restingNow, signKey, wakingMs } from "./wall-standby.js";

/**
 * @param {Partial<import("./wall-standby.js").Signs>} [over]
 * @returns {import("./wall-standby.js").Signs}
 */
function signs(over = {}) {
  return { jarvisSeq: 4, activity: "waiting", opened: null, movedAt: -Infinity, mode: "normal", playing: null, morningOn: false, timerSoon: false, fitting: false, ...over };
}

test("any change in what Jarvis is doing, the page, the pointer, the mode, the music, the morning or set-up is a sign someone's there, and the clock's own phase isn't", () => {
  const base = signKey(signs());
  for (const over of [{ jarvisSeq: 5 }, { activity: "listening" }, { opened: "server" }, { movedAt: 1000 }, { mode: "gaming" }, { playing: "A song" }, { morningOn: true }, { fitting: true }]) assert.notEqual(signKey(signs(over)), base, JSON.stringify(over));
  assert.equal(signKey(signs()), base, "nothing changed, no sign");
  assert.notEqual(signKey(signs({ timerSoon: true })), base, "a timer's last minutes starting, and ending, count, so the wall stays awake for its quiet minutes after a timer ends");
});

test("Jarvis is busy when he's anything but waiting or done", () => {
  assert.deepEqual(["waiting", "done", null].map(busy), [false, false, false]);
  assert.deepEqual(["heard", "listening", "thinking", "looking", "speaking", "needs"].map(busy), [true, true, true, true, true, true]);
});

test("the wall rests after its quiet minutes with no sign, and never while it's off, in the morning, with a page up, music playing, a timer in its last minutes, set-up open or Jarvis busy", () => {
  const ask = { minutes: 20, lastSignAt: 0, now: 20 * 60_000, signs: signs() };
  assert.equal(restingNow(ask), true);
  assert.equal(restingNow({ ...ask, now: 20 * 60_000 - 1 }), false, "not a moment early");
  assert.equal(restingNow({ ...ask, minutes: null }), false, "WALL_STANDBY off");
  for (const over of [{ morningOn: true }, { opened: "train" }, { playing: "A song" }, { activity: "speaking" }, { activity: "needs" }, { timerSoon: true }, { fitting: true }]) assert.equal(restingNow({ ...ask, signs: signs(over) }), false, JSON.stringify(over));
  assert.equal(restingNow({ ...ask, signs: signs({ activity: "done" }) }), true, "done is quiet");
});

test("resting shows only the time, and a word if something needs a look", () => {
  assert.equal(restingLine({ items: [{ needs: false }] }), "");
  assert.equal(restingLine({ items: [{ needs: false }, { needs: true }] }), "Something needs a look");
  assert.equal(restingLine(null), "");
  assert.equal(wakingMs, 2500);
});
