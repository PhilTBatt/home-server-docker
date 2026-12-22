// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { createFlipbook, isLapse, isLapseFrames, lapseAhead, lapseEveryMs, lapseFrameAddress, lapseLowPowerMs, lapseWaitsMost } from "./lapse.js";

const good = { id: "0123456789ab", frames: [1, 2, 3, 4, 5, 6, 7, 8], fps: 10, name: "hallway-hook", result: "finished", endedClock: "14:35" };

/**
 * @param {Partial<import("./lapse.js").FlipbookOptions>} [more]
 */
function rig(more = {}) {
  /** @type {{ src: string, onload: (() => void) | null, onerror: (() => void) | null }[]} */
  const made = [];
  /** @type {number[]} */
  const shown = [];
  /** @type {{ run: () => void, ms: number }[]} */
  const timers = [];
  const state = { every: 100, ended: 0 };
  const book = createFlipbook({
    id: good.id,
    frames: good.frames,
    everyMs: () => state.every,
    loop: false,
    makeImage: () => {
      const picture = { src: "", onload: null, onerror: null };
      made.push(picture);
      return picture;
    },
    show: (_picture, index) => void shown.push(index),
    later: (run, ms) => {
      const timer = { run, ms };
      timers.push(timer);
      return timer;
    },
    cancel: (timer) => void timers.splice(timers.indexOf(timer), 1),
    ended: () => void (state.ended += 1),
    ...more,
  });
  const arrive = () => {
    for (const picture of made) picture.onload?.();
  };
  const tick = () => {
    const next = timers.shift();
    next?.run();
    return next?.ms;
  };
  return { book, made, shown, timers, state, arrive, tick };
}

test("a timelapse is taken only in the hub's own shape: an id, layers in rising order, 8 to 12 pictures a second", () => {
  assert.equal(isLapse(good), true);
  assert.equal(isLapse({ ...good, name: null, endedClock: null, result: "running" }), true);
  for (const odd of [null, [], { ...good, extra: 1 }, { ...good, id: "../x" }, { ...good, frames: [1] }, { ...good, frames: [2, 1] }, { ...good, frames: [1, 1] }, { ...good, frames: [1, 2.5] }, { ...good, frames: [-1, 2] }, { ...good, frames: Array.from({ length: 401 }, (_, at) => at) }, { ...good, fps: 30 }, { ...good, fps: 9.5 }, { ...good, result: "melted" }, { ...good, endedClock: "2pm" }, { ...good, name: "" }]) assert.equal(isLapse(odd), false, JSON.stringify(odd)?.slice(0, 80));
  assert.equal(isLapseFrames([]), true);
  assert.equal(lapseFrameAddress(good.id, 42), "/api/printer/lapses/0123456789ab/frames/42");
});

test("it plays at 8 to 12 pictures a second, and in low power one picture every second", () => {
  assert.deepEqual([lapseEveryMs(10, false), lapseEveryMs(8, false), lapseEveryMs(12, false), lapseEveryMs(60, false), lapseEveryMs(1, false)], [100, 125, 83, 83, 125]);
  assert.deepEqual([lapseEveryMs(10, true), lapseLowPowerMs], [1000, 1000]);
});

test("each picture is its own same-origin address, fetched only a few ahead of the one showing, never the whole print at once", () => {
  const { book, made, shown, arrive, tick } = rig();
  assert.deepEqual(made.map((one) => one.src), [1, 2, 3, 4, 5].map((layer) => lapseFrameAddress(good.id, layer)));
  assert.deepEqual(book.loading(), [0, 1, 2, 3, 4]);
  assert.equal(book.loading().length, lapseAhead + 1);
  for (const picture of made) assert.match(picture.src, /^\/api\/printer\/lapses\/[0-9a-f]{12}\/frames\/\d+$/);
  arrive();
  assert.deepEqual(shown, [0]);
  book.play();
  assert.equal(tick(), 100);
  assert.deepEqual([shown, book.at(), book.loading()], [[0, 1], 1, [1, 2, 3, 4, 5]]);
});

test("a picture that hasn't arrived holds the flipbook for a while and is then passed over, and one that failed is skipped", () => {
  const { book, made, shown, tick, timers } = rig();
  made[0].onload?.();
  book.play();
  for (let waits = 0; waits < lapseWaitsMost; waits++) tick();
  assert.deepEqual([book.at(), shown], [0, [0]]);
  tick();
  assert.equal(book.at(), 1, "it moves on rather than stop for good");
  made[2].onerror?.();
  tick();
  assert.equal(book.at(), 2);
  assert.deepEqual(shown, [0]);
  assert.equal(timers.length, 1);
});

test("played once it stops at the end and says so, play starts it again from the start, and scrubbing shows any picture", () => {
  const { book, shown, arrive, tick, state, timers } = rig();
  arrive();
  book.play();
  for (let steps = 0; steps < 20 && book.playing(); steps++) {
    tick();
    arrive();
  }
  assert.deepEqual([book.at(), book.playing(), state.ended, timers.length], [7, false, 1, 0]);
  assert.deepEqual([...new Set(shown)], [0, 1, 2, 3, 4, 5, 6, 7]);
  book.seek(3);
  arrive();
  assert.deepEqual([book.at(), shown.at(-1)], [3, 3]);
  book.seek(99);
  assert.equal(book.at(), 7);
  book.seek(-4);
  assert.equal(book.at(), 0);
  book.seek(7);
  book.play();
  assert.deepEqual([book.at(), book.playing()], [0, true]);
  book.pause();
  assert.deepEqual([book.playing(), timers.length], [false, 0]);
});

test("looped, it goes round, fetching ahead across the join, at whatever pace it's asked for at that moment", () => {
  const { book, arrive, tick, state } = rig({ loop: true });
  arrive();
  book.play();
  for (let steps = 0; steps < 7; steps++) {
    tick();
    arrive();
  }
  assert.deepEqual([book.at(), book.loading()], [7, [0, 1, 2, 3, 7]]);
  state.every = 1000;
  tick();
  arrive();
  assert.deepEqual([book.at(), book.playing(), state.ended], [0, true, 0]);
  assert.equal(tick(), 1000, "low power is asked at each step");
});

test("stopped, it lets every picture go and shows nothing more", () => {
  const { book, made, shown, timers } = rig();
  book.play();
  book.stop();
  for (const picture of made) assert.deepEqual([picture.onload, picture.onerror], [null, null]);
  book.play();
  book.seek(2);
  assert.deepEqual([shown, timers.length, book.loading(), book.playing()], [[], 0, [], false]);
});
