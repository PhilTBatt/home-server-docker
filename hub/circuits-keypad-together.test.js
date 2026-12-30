// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, crackle, saysScreen, slowHub, soonStuck } from "./circuits-keypad-bench.js";

test("two keys together are both known and both sent, a third that makes a ghost is refused with the ghost and says so, and nothing that wasn't pressed is ever sent", () => {
  const b = bench({ parts: ["keypad", "oled"] }).start();
  /** @param {[string[], number][]} moves */
  const run = (moves) => {
    const from = b.posts().length;
    for (const [held, seconds] of moves) {
      b.keys(...held);
      b.go(seconds);
    }
    b.keys();
    b.go(0.35);
    return b.said(from);
  };
  assert.deepEqual(run([[["1"], 0.2], [["1", "5"], 0.2], [["5"], 0.2]]), ["1 down", "5 down", "1 up", "5 up"]);
  assert.deepEqual(run([[["1", "2", "3"], 0.3]]).sort(), ["1 down", "1 up", "2 down", "2 up", "3 down", "3 up"], "three in one row can't make a fourth");
  const before = b.state.picture;
  assert.deepEqual(run([[["1"], 0.2], [["1", "2"], 0.2], [["1", "2", "5"], 0.4], [["2", "5"], 0.2], [["5"], 0.2]]), ["1 down", "2 down", "1 up", "2 up"], "1, 2 and 5 look like 4 too, so neither 4 nor 5 counts, then or later");
  assert.notEqual(b.state.picture, before);
  assert.deepEqual(run([[["1", "2", "5"], 0.3]]), [], "all three at once say nothing about which");
  for (let late = 0; late < 32; late += 1) {
    const from = b.posts().length;
    b.keys("2", "4");
    b.go(0.09);
    b.go(0.0001 * (late + 1), undefined, 0.0001);
    b.keys("2", "4", "1");
    b.go(0.08);
    b.keys();
    b.go(0.13);
    assert.deepEqual(b.said(from).filter((/** @type {string} */ one) => one.startsWith("5 ") || one.startsWith("1 ")), [], `1 closed ${late / 10} ms into a read, with 2 and 4 held: 5 is only its ghost`);
  }
});

test("a key stuck down says which it is, on the small screen and to the hub, the others still work, and it counts again once it has been let go for a while", () => {
  const b = bench({ parts: ["keypad", "oled"], before: `${soonStuck}\n${saysScreen}` }).start();
  b.keys("star");
  b.go(1);
  assert.deepEqual(b.said(), ["star down"]);
  b.keys("star", "5");
  b.go(0.2);
  b.keys("star");
  b.go(0.2);
  assert.deepEqual(b.said(1), ["5 down", "5 up"], "another key works before it's known to be stuck");
  b.go(1.2);
  assert.deepEqual(b.said(3), ["star up", "star stuck"], "it stops being a press, then the hub is told");
  assert.equal(b.lines().includes("small screen: Key * is stuck"), true, b.state.text);
  const from = b.posts().length;
  for (const key of ["1", "9", "d", "0"]) {
    b.keys("star", key);
    b.go(0.15);
    b.keys("star");
    b.go(0.15);
  }
  assert.deepEqual(b.said(from).filter((/** @type {string} */ one) => !one.startsWith("star")), ["1 down", "1 up", "9 down", "9 up", "d down", "d up", "0 down", "0 up"], "and with it stuck");
  b.go(0.8);
  assert.equal(b.lines().filter((line) => line === "small screen: Key * is stuck").length, 2, "the screen says it again after the last press's words");
  b.go(4);
  assert.ok(b.said(from).includes("star stuck"), "the hub is told again now and then, in case it restarted");
  const later = b.posts().length;
  for (let flicker = 0; flicker < 4; flicker += 1) {
    b.keys();
    b.go(0.4);
    b.keys("star");
    b.go(0.4);
  }
  assert.deepEqual(b.said(later).filter((/** @type {string} */ one) => one !== "star stuck"), [], "one that comes and goes isn't typed over and over");
  b.keys();
  b.go(2.4);
  assert.ok(b.said(later).includes("star free"));
  const after = b.posts().length;
  b.keys("star");
  b.go(0.2);
  b.keys();
  b.go(0.2);
  assert.deepEqual(b.said(after), ["star down", "star up"]);
});

test("what's held as the pad starts is no press, holds up no other key, and counts once it has been let go", () => {
  const b = bench({ down: ["4"] }).start();
  b.go(0.5);
  assert.deepEqual(b.said(), []);
  b.keys("4", "9");
  b.go(0.2);
  b.keys("4");
  b.go(0.2);
  assert.deepEqual(b.said(), ["9 down", "9 up"]);
  b.keys();
  b.go(0.2);
  b.keys("4");
  b.go(0.2);
  b.keys();
  b.go(0.2);
  assert.deepEqual(b.said(2), ["4 down", "4 up"]);
});

test("a contact that chatters for 40 ms in the middle of a hold is still one press", () => {
  const b = bench().start();
  for (let hold = 0; hold < 10; hold += 1) {
    const chatter = crackle(0.5, 7 + hold);
    b.keys("5");
    b.go(0.15);
    b.go(0.04, () => (chatter() ? b.keys("5") : b.keys()), 0.001);
    b.keys("5");
    b.go(0.15);
    b.keys();
    b.go(0.2);
  }
  assert.deepEqual(b.said(), Array.from({ length: 10 }, () => ["5 down", "5 up"]).flat());
});

test("push buttons in the same rows and columns are the same thing to the pad, and their bounce is one press", () => {
  const b = bench().start();
  for (const key of ["2", "b", "0"]) {
    const from = b.posts().length;
    for (const [settled, held] of [[[key], 0.12], [[], 0.12]]) {
      for (let bounce = 0; bounce < 9; bounce += 1) {
        b.keys(...(bounce % 2 === 0 ? [key] : []));
        b.go(0.0011, undefined, 0.0011);
      }
      b.keys(.../** @type {string[]} */ (settled));
      b.go(/** @type {number} */ (held));
    }
    b.go(0.1);
    assert.deepEqual(b.said(from), [`${key} down`, `${key} up`]);
  }
});

test("a finger that slips for a moment is still one press, and a hold goes on being held", () => {
  const b = bench({ before: `${slowHub}\nREPLY["hold"] = 500` }).start();
  b.keys("3");
  b.go(0.3);
  b.keys();
  b.go(0.012, undefined, 0.001);
  b.keys("3");
  b.go(0.5);
  b.keys();
  b.go(0.2);
  assert.deepEqual(b.said(), ["3 down", "3 held", "3 up"]);
});
