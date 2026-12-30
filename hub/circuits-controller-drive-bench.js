// @ts-check
import assert from "node:assert/strict";
import { bench, files, onDisk } from "./circuits-pico-bench.js";
import { limits } from "./drive-shared.js";

const keys = { up: 2, down: 18, left: 16, right: 20, press: 3, a: 15, b: 17, x: 19, y: 21 };
export const says = { near: 30, quiet: 31, "no-robot": 32, tipped: 34, low: 35 };
export const other = 33;
export const squashed = 36;
export const switchedOff = 38;
export const guests = 39;
export const far = (/** @type {number} */ tens) => 40 + tens;

const wall = files.boardSim["hub_controller.py"]
  .replace('"Deals", "Sky"', '"Deals", "Drive"')
  .replace("    if up and have is not None", '    if not up and FLAT[now["page"]] == "Drive":\n        shown["drive"] = "Drive"\n    if up and have is not None');

const hub = `import json
import machine
import socket
import time
SCRIPT = 0x4005800C
STOPS = ${JSON.stringify(Object.fromEntries(Object.entries(says).map(([word, code]) => [code, word]))).replace(/"(\d+)"/g, "$1")}
now = {"on": ON, "menu": False, "was": 0, "mine": False}
def stopped(go):
    code = machine.mem32[SCRIPT]
    return "off" if not now["on"] else "menu" if now["menu"] else STOPS[code] if code in STOPS else None if (go and code != ${squashed}) or code == ${other} else "let-go"
def near():
    code = machine.mem32[SCRIPT]
    return 140 if code == 30 else (code - 40) * 100 + 45 if code > 40 else None
def look(query, body):
    print("looked")
    if machine.mem32[SCRIPT] == ${switchedOff}:
        return 404, {"error": "Drive mode is switched off: set DRIVE_MODE to on in api/.env"}
    who = {"id": "nunchuk-1", "name": "Nunchuk"} if machine.mem32[SCRIPT] == ${other} else {"id": "controller-1", "name": "My controller"} if now["mine"] else None
    return 200, {"v": 1, "on": now["on"], "driver": who, "echoes": [{"i": n, "a": 15, "mm": 812, "at": {"x": 120, "y": -40, "turn": 85.5}, "ageMs": n} for n in range(${limits.echoesMost} if now["on"] else 0)]}
def start(query, body):
    print("start", body)
    if machine.mem32[SCRIPT] == ${guests}:
        return 409, {"error": "Not while guests are here"}
    now["on"] = True
    return 200, {"v": 1, "on": True}
def sticks(query, body):
    one = json.loads(body)
    pressed = one["buttons"] & ~now["was"]
    now["was"] = one["buttons"]
    if pressed & 16:
        now["on"] = now["menu"] = False
    if pressed & 2:
        now["menu"] = not now["menu"]
    now["mine"] = one["go"] and machine.mem32[SCRIPT] not in (${other}, ${squashed}) and not now["menu"]
    import part_screen
    print("sticks", time.ticks_ms(), pressed, body)
    time.sleep_ms(SLOW)
    return 200, {"v": 1, "on": now["on"], "yours": now["mine"], "top": 60, "wheels": "two", "menu": now["menu"], "view": None, "stopped": stopped(one["go"]), "near": near()}
socket.PRETEND.update({"GET /api/drive": look, "POST /api/drive/start": start, "POST /api/drive/sticks": sticks})
`;

/** @param {{ on?: boolean, slow?: number }} [how] */
export function controller({ on = false, slow = 0 } = {}) {
  const run = bench(`import pretend_drive\nimport part_screen\n${files.gadgetProgram}`, { "hub_controller.py": wall, "pretend_drive.py": hub.replace("ON", on ? "True" : "False").replace("SLOW", String(slow)), "st7789.py": onDisk("st7789.py"), "part_screen.py": onDisk("part_screen.py") });
  for (const gpio of Object.values(keys)) run.input(gpio, 1);
  let from = 0;
  const api = {
    ...run,
    screen: () => (run.lines().filter((line) => line.startsWith("screen: ")).at(-1) ?? "").slice(8),
    /** @param {number} seconds */
    go: (seconds) => void run.until(() => false, seconds),
    /** @param {string} words @param {number} [most] */
    shows: (words, most = 4) => run.until(() => api.screen().includes(words), most),
    mark: () => void (from = run.lines().length),
    since: () => run.lines().slice(from),
    /** @param {keyof typeof keys} key */
    hold: (key) => run.input(keys[key], 0),
    /** @param {keyof typeof keys} key */
    free: (key) => run.input(keys[key], 1),
    /** @param {keyof typeof keys} key */
    tap(key) {
      api.hold(key);
      api.go(0.1);
      api.free(key);
      api.go(0.3);
    },
    /** @returns {{ at: number, pressed: number, body: any }[]} */
    sticks: () => api.since().filter((line) => line.startsWith("sticks ")).map((line) => {
      const [, at, pressed] = line.split(" ");
      return { at: Number(at), pressed: Number(pressed), body: JSON.parse(line.slice(line.indexOf("{"))) };
    }),
    pickDrive() {
      api.tap("a");
      for (let n = 0; n < 12 && !api.screen().includes(">Drive"); n += 1) api.tap("up");
      assert.ok(api.screen().includes(">Drive"), api.screen());
      api.tap("press");
    },
  };
  assert.equal(api.shows(on ? "Driving" : "On the wall | Home", 9), true, run.state.text);
  return api;
}
