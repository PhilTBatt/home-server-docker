// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { engine, files, onDisk } from "./circuits-pico-bench.js";

const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
const names = ["1", "2", "3", "a", "4", "5", "6", "b", "7", "8", "9", "c", "star", "0", "hash", "d"];
const lines = [6, 7, 8, 9, 10, 11, 12, 13];
const still = { low: /** @type {number[]} */ ([]), crossNanos: 0, riseNanos: 0 };
const slowHub = `import time as _time
import socket as _socket
SLOW = [0]
REPLY = {"ok": True, "did": "pretend", "said": "Done", "again": None, "hold": None, "holding": False}
def _hub(query, body):
    ms, SLOW[0] = SLOW[0], 0
    _time.sleep_ms(ms)
    return 200, REPLY
_socket.PRETEND["POST /api/gadgets/presses"] = _hub`;

/**
 * @param {number} density
 * @param {number} seed
 */
function crackle(density, seed) {
  let at = seed;
  return () => {
    at = (at * 1103515245 + 12345) & 0x7fffffff;
    return at / 0x7fffffff < density;
  };
}

/** @param {{ parts?: string[], before?: string, more?: Record<string, string>, down?: string[], screen?: boolean, byteNanos?: number }} [how] */
function bench({ parts = ["keypad"], before = "", more = {}, down = [], screen = parts.includes("oled"), byteNanos } = {}) {
  /** @type {any[]} */
  const heard = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 4, byteNanos });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  heard.length = 0;
  const keys = (/** @type {string[]} */ ...held) => pico.setKit({ keypads: [{ id: "kp1", lines, down: held.map((one) => names.indexOf(one)) }], lcds: [], sonars: [], servos: [] });
  keys(...down);
  if (screen) pico.setGadgets([{ id: "oled1", kind: "oled", sda: 4, scl: 5, address: 0x3c, sh1106: false }]);
  const program = files.gadgetProgramWith(parts);
  const code = before === "" ? program : program.replace("\n\nimport json", `\n${before}\n\nimport json`);
  pico.setFiles({ ...files.boardFilesFor(code), ...more });
  const state = { text: "", error: /** @type {string | null} */ (null), ended: false, picture: "" };
  let taken = 0;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        state.text += event.text;
        for (const one of event.screens ?? []) state.picture = one.lit ? String(one.bits) : "";
      } else if (event.type === "ended") {
        state.ended = true;
        state.error = event.error === null ? null : event.error.message;
      }
    }
  };
  pico.run(code);
  const b = {
    pico,
    state,
    keys,
    /** @param {number} seconds @param {(() => void)} [each] @param {number} [step] */
    go(seconds, each, step = 0.01) {
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        each?.();
        pico.advance(step);
      }
      drain();
    },
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 0.05) b.go(0.05);
      return done();
    },
    /** @param {Partial<typeof still> | null} wires */
    rough: (wires) => pico.roughWires("kp1", wires === null ? null : { ...still, ...wires }),
    /** @param {number} line @param {() => boolean} noise */
    noise: (line, noise) => () => b.rough({ low: noise() ? [line] : [] }),
    posts: () => files.hubPosts(state.text.replace(/\r/g, "")).map((/** @type {any} */ post) => post.body),
    said: (from = 0) => b.posts().slice(from).map((/** @type {any} */ one) => `${one.button.slice(4)} ${one.action}`),
    lines: () => state.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== ""),
    start() {
      assert.equal(b.until(() => state.text.includes(`I am test-1 with ${parts.length} parts`), 8), true, state.text);
      b.go(0.3);
      return b;
    },
  };
  return b;
}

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
  const b = bench({ parts: ["keypad", "oled"], more: { "part_keypad.py": onDisk("part_keypad.py").replace("STUCK_MS = 30000", "STUCK_MS = 1500").replace("TELL_MS = 60000", "TELL_MS = 4000").replace("REMIND_MS = 4000", "REMIND_MS = 600"), "part_oled.py": onDisk("part_oled.py").replace("def write(text):\n", 'def write(text):\n    print("small screen:", text)\n') } }).start();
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

test("while the hub is slow a press is kept with its real age: a fresh one is sent once, one that's too old is dropped and says so, and none is sent twice", () => {
  const b = bench({ parts: ["keypad", "oled"], before: `${slowHub}\nSLOW[0] = 3000`, more: { "part_oled.py": onDisk("part_oled.py").replace("def write(text):\n", 'def write(text):\n    print("small screen:", text)\n') } }).start();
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

test("a third key that lifts in the middle of the last look never lets its ghost through", () => {
  const b = bench().start();
  for (let brush = 0; brush < 160; brush += 1) {
    b.keys("2", "4");
    b.go(0.09 + (brush % 30) * 0.0001, undefined, 0.0001);
    b.keys("2", "4", "5");
    b.go(0.0205 + (brush % 45) * 0.0001, undefined, 0.0001);
    b.keys("2", "4");
    b.go(0.06);
    b.keys();
    b.go(0.12);
  }
  assert.deepEqual(b.said().filter((one) => one.startsWith("1 ")), [], "1 is where 2, 4 and 5 make a square, and nobody touched it");
  assert.equal(b.said().filter((one) => one === "2 down").length, 160);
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
