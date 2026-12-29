// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { cardWords } from "./maze-draw.js";
import { across, stepsFrom, waysFrom } from "./maze-make.js";
import { aloneWaitMs, clockWords, createPlay, isMazeView, lateRoundMs, lostMs, quietMs, raceWaitMs } from "./maze-play.js";

/** @typedef {import("./maze-play.js").MazeView} MazeView */
/** @param {number} slot @param {Partial<import("./maze-play.js").Hold>} [more] */
const hold = (slot, more = {}) => ({ slot, x: 0, y: 0, heardMs: 0, ...more });
/** @param {Partial<MazeView>} [more] @param {number[]} [slots] @returns {MazeView} */
const view = (more = {}, slots = [1]) => ({ seq: 5, round: { n: 1, seed: 77, ageMs: 0, slots }, holds: slots.map((slot) => hold(slot)), won: null, best: null, ...more });

function table() {
  let at = 1_000;
  /** @type {number[][]} */
  const homes = [];
  const play = createPlay({ now: () => at, home: (...one) => homes.push(one) });
  return {
    play,
    homes,
    /** @param {number} ms @param {(() => MazeView) | null} [say] @param {number} [frame] */
    go(ms, say = null, frame = 16) {
      for (let gone = 0; gone < ms; gone += frame) {
        at += frame;
        if (say !== null) play.take(say());
        play.step();
      }
    },
    /** @param {number} ms @param {() => MazeView} say */
    stop(ms, say) {
      for (let gone = 0; gone < ms; gone += 16) {
        at += 16;
        play.take(say());
        play.step(true);
      }
    },
  };
}

test("only an answer that's whole is played, and a clock reads minutes, seconds and tenths", () => {
  assert.ok(isMazeView(view()) && isMazeView(view({ round: null, holds: [] })) && isMazeView(view({ won: { slot: 2, ms: 9, best: true }, best: 9 })));
  for (const bad of [null, "no", {}, view({ holds: [hold(3)] }), view({ holds: [hold(1, { x: NaN })] }), { ...view(), seq: "1" }, { ...view(), round: { n: 1 } }, { ...view(), won: { slot: 1 } }, view({}, [1, 9])]) assert.equal(isMazeView(bad), false);
  assert.deepEqual([0, 999, 12_300, 61_050].map(clockWords), ["0:00.0", "0:00.9", "0:12.3", "1:01.0"]);
});

test("the clock waits for the off, longer for a race, and stops while nobody's heard", () => {
  for (const [slots, wait] of /** @type {[number[], number][]} */ ([[[1], aloneWaitMs], [[1, 2], raceWaitMs]])) {
    const { play, go } = table();
    const say = () => view({ holds: slots.map((slot) => hold(slot, { x: 1, y: 1 })) }, slots);
    play.take(say());
    const set = play.look().marbles.map((one) => [one.x, one.y]);
    go(wait - 100, say);
    assert.deepEqual([play.look().ms, play.look().marbles.map((one) => [one.x, one.y])], [0, set]);
    go(600, say);
    const { ms, race } = play.look();
    assert.ok(ms > 300 && ms < 700, `${ms}`);
    assert.equal(race, slots.length > 1);
    go(2_000, () => view({ holds: slots.map((slot) => hold(slot, { x: 1, heardMs: quietMs })) }, slots));
    assert.deepEqual([play.look().ms, play.look().paused], [ms, true]);
    go(500, say);
    assert.ok(play.look().ms > ms && !play.look().paused);
  }
});

test("in a race one that's gone quiet is held level while the other plays on, and a hub that's stopped answering stops them both", () => {
  const { play, go } = table();
  const say = () => view({ holds: [hold(1, { x: 1 }), hold(2, { x: 1, heardMs: quietMs })] }, [1, 2]);
  play.take(say());
  go(raceWaitMs + 1_000, say);
  assert.equal(play.look().paused, false);
  assert.ok(play.look().tilt.x > 0.45 && play.look().tilt.x < 0.51, "one's tilted, one isn't");
  go(lostMs + 200);
  const { ms } = play.look();
  go(1_000);
  assert.deepEqual([play.look().ms, play.look().paused, play.look().heard], [ms, true, false]);
});

test("a marble that's rolled home says so once, with the clock's own time, whatever the screen's speed", () => {
  for (const frame of [16, 40]) {
    const { play, homes, go } = table();
    const say = () => view({ holds: [hold(1, { keys: true })] });
    play.take(say());
    const { maze } = play.look();
    const left = stepsFrom(maze, maze.goal);
    for (let i = 0; i < 20_000 && !play.look().over; i++) {
      const [one] = play.look().marbles;
      const [x, y] = [Math.floor(one.x), Math.floor(one.y)];
      const [dx, dy] = waysFrom(maze, [x, y]).find(([ax, ay]) => left[(y + ay) * across + x + ax] < left[y * across + x]) ?? [0, 0];
      play.keys({ x: (x + dx + 0.5 - one.x) * 0.8 - one.vx * 0.4, y: -((y + dy + 0.5 - one.y) * 0.8 - one.vy * 0.4) });
      go(frame, say, frame);
    }
    const { ms, over } = play.look();
    assert.ok(over);
    go(1_000, say);
    assert.deepEqual(homes, [[1, 1, Math.round(ms)]]);
    assert.equal(play.look().ms, ms, "the clock's stopped");
  }
});

test("a win the hub knows about ends the round and puts that marble home, a new round makes a new maze, and one that's left goes", () => {
  const { play } = table();
  play.take(view({}, [1, 2]));
  const first = play.look().maze;
  play.take(view({ won: { slot: 2, ms: 9_000, best: true }, best: 9_000 }, [1, 2]));
  assert.deepEqual([play.look().over, play.look().marbles.map((one) => one.home), play.look().best], [true, [false, true], 9_000]);
  play.take(view({ round: { n: 2, seed: 78, ageMs: 0, slots: [1, 2] } }, [1, 2]));
  assert.deepEqual([play.look().over, play.look().marbles.map((one) => one.home), play.look().ms], [false, [false, false], 0]);
  assert.notDeepEqual(play.look().maze, first);
  play.take(view({ round: { n: 2, seed: 78, ageMs: 0, slots: [2] } }, [2]));
  assert.deepEqual(play.look().marbles.map((one) => one.slot), [2]);
  play.take(view({ round: null, holds: [] }));
  assert.deepEqual([play.look().n, play.look().marbles.length], [0, 0]);
});

test("a round that's been going a while when a page first sees it can't be raced for a time: it waits for Z", () => {
  const { play, homes, go } = table();
  const round = { n: 4, seed: 77, ageMs: lateRoundMs + 1, slots: [1] };
  const say = () => view({ round, holds: [hold(1, { x: 1, y: 1 })] });
  go(5_000, say);
  assert.deepEqual([play.look().marbles.length, play.look().ms, homes.length], [0, 0, 0]);
  assert.equal(cardWords(play.look())?.big, "Tap Z to start");
  play.take(view({ round: { ...round, n: 5, ageMs: 100 } }));
  assert.equal(play.look().marbles.length, 1);
  play.take(view({ round: { ...round, n: 5, ageMs: 60_000 } }));
  assert.equal(play.look().marbles.length, 1, "one it's seen from the off plays on");
});

test("a page that's covered or has a menu over it stops the count, the clock and every marble at once, in a race too", () => {
  for (const slots of [[1], [1, 2]]) {
    const { play, go, stop } = table();
    const say = () => view({ holds: slots.map((slot) => hold(slot, { x: 1, y: 1 })) }, slots);
    play.take(say());
    go(500, say);
    const { waitMs } = play.look();
    stop(4_000, say);
    assert.equal(play.look().waitMs, waitMs);
    go(raceWaitMs + 500, say);
    const at = () => JSON.stringify([play.look().ms, play.look().marbles]);
    const was = at();
    assert.ok(play.look().ms > 0);
    stop(4_000, say);
    assert.deepEqual([at(), play.look().paused, play.look().held], [was, true, true]);
    go(16, say);
    assert.ok(at() !== was && !play.look().paused && !play.look().held);
  }
});
