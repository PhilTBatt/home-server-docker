// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readyPico } from "./circuits-kept-pico.js";
import { engine, files } from "./circuits-pico-bench.js";

const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));
const names = ["1", "2", "3", "a", "4", "5", "6", "b", "7", "8", "9", "c", "star", "0", "hash", "d"];
const lines = [6, 7, 8, 9, 10, 11, 12, 13];
const still = { low: /** @type {number[]} */ ([]), crossNanos: 0, riseNanos: 0 };
export const slowHub = `import time as _time
import socket as _socket
SLOW = [0]
REPLY = {"ok": True, "did": "pretend", "said": "Done", "again": None, "hold": None, "holding": False}
def _hub(query, body):
    ms, SLOW[0] = SLOW[0], 0
    _time.sleep_ms(ms)
    return 200, REPLY
_socket.PRETEND["POST /api/gadgets/presses"] = _hub`;
export const saysScreen = `import part_oled as _oled
_write = _oled.names["write"]
def _said(text):
    print("small screen:", text)
    return _write(text)
_oled.names["write"] = _said`;
export const soonStuck = `import part_keypad as _keypad
_soon = {"STUCK_MS": 1500, "TELL_MS": 4000, "REMIND_MS": 600}
if not all(name in _keypad.names for name in _soon):
    raise ValueError("the pad's times have other names")
_keypad.names.update(_soon)`;

/**
 * @param {number} density
 * @param {number} seed
 */
export function crackle(density, seed) {
  let at = seed;
  return () => {
    at = (at * 1103515245 + 12345) & 0x7fffffff;
    return at / 0x7fffffff < density;
  };
}

/** @param {{ parts?: string[], before?: string, down?: string[], screen?: boolean, byteNanos?: number }} [how] */
export function bench({ parts = ["keypad"], before = "", down = [], screen = parts.includes("oled"), byteNanos } = {}) {
  /** @type {any[]} */
  const heard = [];
  const pico = readyPico(engine, { bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 4, byteNanos });
  heard.length = 0;
  const keys = (/** @type {string[]} */ ...held) => pico.setKit({ keypads: [{ id: "kp1", lines, down: held.map((one) => names.indexOf(one)) }], lcds: [], sonars: [], servos: [] });
  keys(...down);
  if (screen) pico.setGadgets([{ id: "oled1", kind: "oled", sda: 4, scl: 5, address: 0x3c, sh1106: false }]);
  const program = files.gadgetProgramWith(parts);
  const code = before === "" ? program : program.replace("\n\nimport json", `\n${before}\n\nimport json`);
  pico.setFiles(files.boardFilesFor(code));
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
      let steps = 0;
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        steps += 1;
        if (each === undefined) continue;
        each();
        pico.advance(step);
      }
      if (each === undefined) pico.advance(steps * step);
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
