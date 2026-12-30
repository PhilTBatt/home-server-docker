// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, crackle, saysScreen, slowHub } from "./circuits-keypad-bench.js";

test("while the hub is slow a press is kept with its real age: a fresh one is sent once, one that's too old is dropped and says so, and none is sent twice", () => {
  const b = bench({ parts: ["keypad", "oled"], before: `${slowHub}\nSLOW[0] = 3000\n${saysScreen}` }).start();
  b.keys("1");
  b.go(0.15);
  b.keys();
  b.go(0.4);
  b.keys("5");
  b.go(0.15);
  b.keys();
  b.go(1.4);
  b.keys("8");
  b.go(0.15);
  b.keys();
  b.go(1.6);
  const posts = b.posts();
  assert.deepEqual(posts.map((/** @type {any} */ one) => `${one.button} ${one.action}`), ["key-1 down", "key-1 up", "key-8 down", "key-8 up"], "5 was over two seconds old by the time the hub answered");
  assert.ok(posts[2].ago > 500 && posts[2].ago < 1500, `8 was pressed ${posts[2].ago} ms before it was sent`);
  assert.deepEqual(posts.map((/** @type {any} */ one) => one.n), [1, 2, 3, 4]);
  assert.equal(b.lines().filter((line) => line === "small screen: The hub was slow: press again").length, 1, b.state.text);
});

test("a press leaves the pad quickly: under 60 ms from the key going down, and under 130 with noise on its wire", () => {
  const b = bench({ parts: ["keypad", "oled"] }).start();
  /** @param {(() => void)} [noise] */
  const feel = (noise) => {
    /** @type {number[]} */
    const took = [];
    for (let tap = 0; tap < 12; tap += 1) {
      b.go(0.25 + tap * 0.0017, noise, noise === undefined ? 0.01 : 0.0005);
      const from = b.posts().length;
      const began = b.pico.time();
      b.keys("5");
      while (b.posts().length === from && b.pico.time() - began < 0.5) b.go(0.001, noise, 0.0005);
      took.push((b.pico.time() - began) * 1000);
      b.keys();
    }
    return Math.max(...took);
  };
  const quiet = feel();
  const loud = feel(b.noise(5, crackle(0.3, 3)));
  assert.ok(quiet < 60, `${quiet} ms`);
  assert.ok(loud < 130, `${loud} ms with noise`);
});

test("quick taps made while the small screen draws are all heard, with its wires as slow as they really are", () => {
  const quick = slowHub.replace("ms, SLOW[0] = SLOW[0], 0", "ms = 30");
  const b = bench({ parts: ["keypad", "oled"], before: quick, byteNanos: 90_000 }).start();
  for (const [on, off] of [[60, 60], [40, 120]]) {
    for (let round = 0; round < 4; round += 1) {
      const from = b.posts().length;
      b.go(0.3 + round * 0.0013, undefined, 0.001);
      for (const key of ["1", "5", "9"]) {
        b.keys(key);
        b.go(on / 1000, undefined, 0.001);
        b.keys();
        b.go(off / 1000, undefined, 0.001);
      }
      b.go(0.6);
      assert.deepEqual(b.said(from).filter((one) => one.endsWith("down")), ["1 down", "5 down", "9 down"], `${on} ms down and ${off} up, round ${round}`);
    }
  }
  assert.equal(b.state.error, null, b.state.text);
});

test("a press made while the last key's words are being drawn doesn't wait long: only the lines that changed are sent to the screen", () => {
  const quick = slowHub.replace("ms, SLOW[0] = SLOW[0], 0", "ms = 30").replace("return 200, REPLY", 'return 200, dict(REPLY, said=("Lights on" if "key-1" in str(body) else "Next track") if "down" in str(body) else "")');
  const b = bench({ parts: ["keypad", "oled"], before: quick, byteNanos: 90_000 }).start();
  const fives = () => (b.state.text.match(/"action": "down"[^\n]*"key-5"/g) ?? []).length;
  for (let press = 0; press < 12; press += 1) {
    b.go(0.6, undefined, 0.001);
    b.keys("1");
    b.go(0.06, undefined, 0.001);
    b.keys();
    b.go(0.05 + press * 0.01, undefined, 0.001);
    const began = b.pico.time();
    b.keys("5");
    while (fives() === press && b.pico.time() - began < 0.6) b.go(0.001, undefined, 0.001);
    const took = (b.pico.time() - began) * 1000;
    b.keys();
    assert.ok(took < 170, `${took} ms`);
  }
  assert.equal(b.state.picture.length > 0 && b.state.error === null, true, b.state.text);
});

test("a brush of 14 ms is no press, even while the pad is held up and its reads pile up", () => {
  const busy = `import part_buzz as _buzz
import hashlib as _sums
_much = bytes(24000)
_buzz.names["step"] = lambda now: _sums.sha256(_much).digest()`;
  const b = bench({ parts: ["keypad", "buzz"], before: busy }).start();
  for (let brush = 0; brush < 40; brush += 1) {
    b.keys("5");
    b.go(0.014, undefined, 0.001);
    b.keys();
    b.go(0.03 + (brush % 7) * 0.001, undefined, 0.001);
  }
  assert.deepEqual(b.said(), []);
  b.keys("5");
  b.go(0.4);
  b.keys();
  b.go(0.4);
  assert.deepEqual(b.said(), ["5 down", "5 up"]);
});
