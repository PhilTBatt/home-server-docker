// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { createOneEuro, createOneEuroPoint, smoothingShare } from "./hands-filter.js";
import { mulberry32 } from "./hands-sim.js";

/**
 * @param {number[]} values
 * @returns {number}
 */
function spread(values) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
}

test("the first value comes straight through and a steady value stays put", () => {
  const filter = createOneEuro({ minCutoff: 1, beta: 0.1 });
  assert.equal(filter.filter(3.5, 1000), 3.5);
  for (let n = 1; n < 20; n += 1) assert.equal(filter.filter(3.5, 1000 + n * 33), 3.5);
  assert.equal(filter.value(), 3.5);
  assert.equal(filter.speed(), 0);
});

test("a shaking value is calmed: the same shake comes out several times smaller", () => {
  const random = mulberry32(5);
  const filter = createOneEuro({ minCutoff: 1, beta: 0.01 });
  /** @type {number[]} */
  const raw = [];
  /** @type {number[]} */
  const calm = [];
  for (let n = 0; n < 600; n += 1) {
    const value = 10 + (random() - 0.5) * 0.2;
    raw.push(value);
    calm.push(filter.filter(value, n * 33));
  }
  assert.ok(spread(calm.slice(60)) < spread(raw.slice(60)) / 3, `${spread(calm.slice(60))} against ${spread(raw.slice(60))}`);
  assert.ok(Math.abs(calm[599] - 10) < 0.03);
});

test("a quick move is followed closely, where a plain smoother of the same calm would trail far behind", () => {
  const quick = createOneEuro({ minCutoff: 1, beta: 1 });
  const plain = createOneEuro({ minCutoff: 1, beta: 0 });
  let quickLag = 0;
  let plainLag = 0;
  for (let n = 0; n < 60; n += 1) {
    const value = n < 10 ? 0 : (n - 10) * 0.5;
    quickLag = value - quick.filter(value, n * 33);
    plainLag = value - plain.filter(value, n * 33);
  }
  assert.ok(quickLag < 0.6, `the One Euro filter trails by ${quickLag}`);
  assert.ok(plainLag > 2, `the plain one trails by ${plainLag}`);
  assert.ok(quick.speed() > 10, "it knows how fast the value is moving, in units a second");
});

test("it keeps no clock of its own: the same values at the same times always give the same answer, and time standing still changes nothing", () => {
  /**
   * @param {number} spacing
   * @returns {number}
   */
  const run = (spacing) => {
    const filter = createOneEuro({ minCutoff: 2, beta: 0.2 });
    let out = 0;
    for (let n = 0; n < 30; n += 1) out = filter.filter(Math.sin(n / 3), n * spacing);
    return out;
  };
  assert.equal(run(33), run(33));
  assert.notEqual(run(33), run(8), "frames that come faster are each trusted less");
  const filter = createOneEuro();
  filter.filter(1, 100);
  assert.equal(filter.filter(9, 100), 1, "a second value at the same moment is ignored");
  assert.equal(filter.filter(9, 50), 1, "and so is one from the past");
  filter.reset();
  assert.equal(filter.filter(9, 60), 9, "after a reset the next value comes straight through again");
});

test("the smoothing share goes from nothing at no time to everything given long enough", () => {
  assert.equal(smoothingShare(1, 0), 1);
  assert.equal(smoothingShare(0, 0.03), 1);
  assert.ok(smoothingShare(1, 0.001) < 0.01);
  assert.ok(smoothingShare(1, 10) > 0.98);
  assert.ok(smoothingShare(4, 0.033) > smoothingShare(1, 0.033));
});

test("a point is smoothed the same in every direction, speeds are measured in the unit given, and a calmer setting smooths harder", () => {
  const across = createOneEuroPoint({ minCutoff: 1, beta: 0.5 });
  const down = createOneEuroPoint({ minCutoff: 1, beta: 0.5 });
  for (let n = 0; n < 40; n += 1) {
    const step = n < 5 ? 0 : (n - 5) * 0.01;
    across.filter(step, 0, n * 33);
    down.filter(0, step, n * 33);
  }
  assert.ok(Math.abs(across.x() - down.y()) < 1e-12);
  assert.equal(across.y(), 0);
  assert.ok(across.vx() > 0.3 && across.vx() < 2, `at least the 0.3 units a second it moves, plus what it still has to catch up: ${across.vx()}`);
  const small = createOneEuroPoint({ minCutoff: 1, beta: 0.5 });
  for (let n = 0; n < 40; n += 1) small.filter(n < 5 ? 0 : (n - 5) * 0.01, 0, n * 33, 0.1);
  assert.ok(small.vx() > 3 && small.vx() < 20 && small.vx() > across.vx() * 2, `in hand-sizes a second when the hand's size is the unit: ${small.vx()}`);
  assert.ok(small.x() > across.x(), "and a move that is big for the hand is followed more closely");
  const loose = createOneEuroPoint({ minCutoff: 4, beta: 0 });
  const tight = createOneEuroPoint({ minCutoff: 4, beta: 0 });
  loose.filter(0, 0, 0);
  tight.filter(0, 0, 0);
  loose.filter(1, 1, 33);
  tight.filter(1, 1, 33, 1, 0.25);
  assert.ok(tight.x() < loose.x() / 2);
});
