// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, crackle } from "./circuits-keypad-bench.js";

test("noise on a column's wire presses nothing by itself, and a key held or tapped in the middle of it is that key, once, and no other in its column", () => {
  const b = bench().start();
  for (const [density, seed] of [[0.15, 11], [0.3, 11], [0.5, 11]]) {
    b.go(6, b.noise(4, crackle(density, seed)), 0.0001);
    assert.deepEqual(b.said(), [], `${density} of the time, with nothing pressed`);
  }
  for (const [density, seed] of [[0.2, 9], [0.5, 4]]) {
    const from = b.posts().length;
    const noise = b.noise(7, crackle(density, seed));
    for (let tap = 0; tap < 8; tap += 1) {
      b.keys("d");
      b.go(0.3, noise, 0.0001);
      b.keys();
      b.go(0.3, noise, 0.0001);
    }
    assert.deepEqual(b.said(from), Array.from({ length: 8 }, () => ["d down", "d up"]).flat(), `${density} of the time, with D tapped`);
  }
  assert.equal(b.state.error, null, b.state.text);
});

test("a wire that dips when the one beside it is switched, and one that's slow to come back up, never type a star or the key below", () => {
  const b = bench().start();
  for (const crossNanos of [6000, 12000, 30000]) {
    b.rough({ crossNanos });
    b.go(0.6);
  }
  assert.deepEqual(b.said(), [], "row 4's wire lies beside column 1's, and the star is where they meet");
  for (const riseNanos of [15000, 40000]) {
    const from = b.posts().length;
    b.rough({ riseNanos });
    b.keys("1");
    b.go(0.2);
    b.keys();
    b.go(0.2);
    assert.deepEqual(b.said(from), ["1 down", "1 up"], `${riseNanos} ns to come back up`);
  }
});

test("a wire touching ground is no press: a whole column reading down with nothing asked is a wire, and the keys on it count again once it's off", () => {
  const b = bench().start();
  b.rough({ low: [5] });
  b.go(1);
  assert.deepEqual(b.said(), []);
  b.keys("d");
  b.go(0.3);
  b.keys();
  b.go(0.2);
  assert.deepEqual(b.said(), ["d down", "d up"], "a key on another column still works");
  b.rough(null);
  b.go(1.2);
  b.keys("5");
  b.go(0.2);
  b.keys();
  b.go(0.2);
  assert.deepEqual(b.said(2), ["5 down", "5 up"]);
});
