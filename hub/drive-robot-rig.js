// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readyPico } from "./circuits-kept-pico.js";
import { engine, files } from "./circuits-pico-bench.js";
import { limits } from "./drive-shared.js";

export const examples = JSON.parse(readFileSync(new URL("./drive-examples.json", import.meta.url), "utf8"));
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));

const hubFile = `import json
import sys
import time

import machine

ORDERS = []


def hub(method, path, body):
    if method != "POST" or path != "/api/drive/robot":
        return None
    script = machine.mem32[0x4005800C]
    if not 20 <= script < 100:
        return 404, {"error": "Drive mode is switched off"}
    one = ORDERS[script - 20]
    if "picky" in one and "live" in body:
        return 400, {"error": "That isn't a report"}
    if "wipe" in one:
        end = time.ticks_add(time.ticks_ms(), one["wipe"])
        while time.ticks_diff(end, time.ticks_ms()) > 0:
            machine.mem32[0x400140F0] = 0xCCC
    if "wait" in one:
        time.sleep_ms(one["wait"])
    if "over" in one:
        for pin, over in enumerate(one["over"]):
            machine.mem32[0x40014004 + 8 * pin] = 4 | over << 8
    if "edges" in one:
        print("edges", machine.mem32[0x400140F0])
    if "sums" in one:
        sum(range(one["sums"]))
    if "rest" in one:
        sys.modules["part_wheels"].rest()
    if "stuck" in one:
        while True:
            time.sleep_ms(50)
    if "hang" in one:
        machine.disable_irq()
        while True:
            pass
    if "order" not in one:
        raise OSError(110)
    order = one["order"]
    if one.get("whole", True) and body["got"] == order["n"]:
        time.sleep_ms(100 if order["on"] else 1000)
    if order["on"]:
        print("answered", time.ticks_ms())
    return 200, order
`;

/** @type {[number, number]} */
export const bare = [0.9, Infinity];
export const divider = { from: 10000, to: 5100 };
/** @param {number} volts @returns {[number, number]} */
export const fitted = (volts) => [(volts * divider.to) / (divider.from + divider.to), (divider.from * divider.to) / (divider.from + divider.to)];
/** @type {[number, number]} */
export const packOff = [0, divider.to];

/** @param {Record<string, unknown>} more */
export const order = (more) => ({ v: 1, on: true, go: true, drive: 0, slide: 0, spin: 0, top: 100, wheels: "two", trim: [0, 0, 0], flip: [false, false, false], ...more });
export const still = order({ n: 1, go: false });

/** @typedef {{ order?: unknown, wait?: number, sums?: number, rest?: true, stuck?: true, hang?: true, whole?: false, over?: number[], edges?: true, picky?: true, wipe?: number }} Say */
/** @typedef {{ t: number, left: number | null, right: number | null, back: number | null, sweep: number | null, pings: number }} Seen */

/**
 * @param {{ orders: Say[], parts?: string[], change?: [string, string], eyes?: number | null | ((angle: number) => number | null), after?: string, pin?: [number, number], kind?: string }} how
 */
export function robot({ orders, parts = ["wheels", "sweep"], change = ["", ""], eyes = null, after = "", pin = bare, kind = "robot" }) {
  /** @type {any[]} */
  const heard = [];
  const pico = readyPico(engine, { bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 5 });
  heard.length = 0;
  let program = files.gadgetProgramWith(parts);
  if (after !== "") program = program.replace("    load(mine)\n    while True:\n", `    load(mine)\n${after}    while True:\n`);
  const own = files.boardFilesFor(program);
  program = `import json, sys\nsys.modules["hub_robot"].names["ORDERS"] = json.loads('''${JSON.stringify(orders).replaceAll("\\", "\\\\")}''')\n${program}`;
  assert.ok(own["part_wheels.py"].includes(change[0]));
  assert.ok(own["socket.py"].includes('"kind": "test"'));
  pico.setFiles({ ...own, "socket.py": own["socket.py"].replace('"kind": "test"', `"kind": "${kind}"`), "part_wheels.py": own["part_wheels.py"].replace(change[0], change[1]), "hub_robot.py": hubFile });
  const servos = [["left", 0], ["right", 1], ["back", 2], ["sweep", 3]].map(([id, gpio]) => ({ id, gpio }));
  /** @param {number | null} mm */
  const wire = (mm) => pico.setKit({ keypads: [], lcds: [], servos, sonars: mm === null ? [] : [{ id: "eyes", trig: 26, echo: 27, micros: mm === 0 ? null : mm * 5.8 }] });
  let look = eyes;
  let looked = NaN;
  if (typeof look !== "function") wire(look);
  pico.setHubReply(20);
  pico.setAdc(2, ...pin);
  pico.run(program);
  const state = { text: "", ended: false, kit: /** @type {any} */ (null) };
  /** @type {Seen[]} */
  const seen = [];
  let taken = 0;
  let before = 0;
  let last = 0;
  const clock = () => {
    const at = pico.time();
    if (at < last) before += last;
    last = at;
    return before + at;
  };
  const api = {
    state,
    seen,
    /** @param {number | null | ((angle: number) => number | null)} mm */
    wire(mm) {
      look = mm;
      looked = NaN;
      if (typeof mm !== "function") wire(mm);
    },
    time: clock,
    /** @param {[number, number]} pin */
    pin: (pin) => pico.setAdc(2, ...pin),
    /** @param {number} index */
    say: (index) => pico.setHubReply(20 + index),
    /** @param {number} reply */
    hub: (reply) => pico.setHubReply(reply),
    /** @param {number} seconds */
    go(seconds) {
      const end = clock() + seconds;
      while (clock() < end - 1e-6) {
        pico.advance(0.005);
        for (; taken < heard.length; taken += 1) {
          const event = heard[taken];
          if (event.type === "frame") state.text += event.text;
          else if (event.type === "kit") state.kit = event.kit;
          else if (event.type === "ended") state.ended = true;
        }
        const at = (/** @type {string} */ id) => state.kit?.servos.find((/** @type {any} */ one) => one.id === id)?.pulse ?? null;
        const angle = (middle - (at("sweep") ?? middle)) / 11;
        if (typeof look === "function" && angle !== looked) {
          looked = angle;
          wire(look(angle));
        }
        seen.push({ t: clock(), left: at("left"), right: at("right"), back: at("back"), sweep: at("sweep"), pings: state.kit?.sonars[0]?.pings ?? 0 });
      }
    },
    /** @param {() => boolean} done @param {number} most @param {string} what */
    until(done, most, what) {
      const end = clock() + most;
      while (!done() && clock() < end) api.go(0.02);
      assert.ok(done(), `${what}\n${state.text.slice(-900)}`);
    },
    now: () => seen[seen.length - 1] ?? { t: 0, left: null, right: null, back: null, sweep: null, pings: 0 },
    pulses: () => [api.now().left, api.now().right, api.now().back],
    reports: () => files.hubPosts(state.text.replace(/\r/g, "")).map((/** @type {any} */ post) => post.body).filter((/** @type {any} */ body) => body !== null),
    last: () => api.reports().at(-1),
    lines: () => state.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "" && !line.startsWith("would post") && !line.startsWith("hub said") && !line.startsWith("answered") && !line.startsWith("edges")),
    edges: () => [...state.text.matchAll(/^edges (\d+)\r?$/gm)].map((found) => Number(found[1])),
    answered: () => Number([...state.text.matchAll(/^answered (\d+)\r?$/gm)].at(-1)?.[1]) / 1000,
    /** @param {number} from */
    since: (from) => seen.filter((one) => one.t > from),
  };
  return api;
}

export const middle = 1500;
export const rest = [middle, middle, null];
export const awake = (/** @type {ReturnType<typeof robot>} */ bot) => bot.until(() => bot.now().left === middle, 8, "the wheels are told to stand still");

/** @param {number} way @param {number} part @param {number} [trim] */
export function pulse(way, part, trim = 0) {
  return middle + trim + (part === 0 ? 0 : way * Math.sign(part) * (45 + Math.abs(part) * 455));
}

/** @param {(number | null)[]} got @param {(number | null)[]} want @param {string} what */
export function near(got, want, what) {
  assert.equal(got.length, want.length);
  got.forEach((one, i) => {
    const other = want[i] ?? null;
    assert.ok(one === null || other === null ? one === other : Math.abs(one - other) <= 2, `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
  });
}

/** @param {any} report */
export function whole(report) {
  assert.deepEqual(Object.keys(report).sort(), ["at", "battery", "boot", "got", "live", "n", "pretend", "stopped", "sweep", "v", "wheels"]);
  assert.ok(report.v === 1 && /^[0-9a-f]{8}$/.test(report.boot) && Number.isInteger(report.n) && Number.isInteger(report.got) && report.pretend === false && report.battery === null);
  assert.ok([2, 3].includes(report.wheels.length) && report.wheels.every((/** @type {number} */ one) => one >= -1 && one <= 1));
  assert.deepEqual(Object.keys(report.live).sort(), ["felt", "told"]);
  assert.ok(report.live.told.length === report.wheels.length && report.live.felt.length === report.wheels.length);
  assert.ok(report.live.told.every((/** @type {unknown} */ one) => Number.isInteger(one) && Number(one) >= 0 && Number(one) <= 3000) && report.live.felt.every((/** @type {unknown} */ one, /** @type {number} */ i) => one === null || one === true || (one === false && report.live.told[i] === 0)), JSON.stringify(report.live));
  assert.ok([null, "quiet", "near"].includes(report.stopped));
  assert.ok(report.sweep.length <= limits.sweepMost);
  for (const echo of report.sweep) assert.ok(Object.keys(echo).sort().join() === "a,mm" && Math.abs(echo.a) <= 45 && (echo.mm === null || (echo.mm >= 0 && echo.mm <= 4000)), JSON.stringify(echo));
  assert.deepEqual(Object.keys(report.at).sort(), ["turn", "x", "y"]);
  assert.ok(Math.abs(report.at.x) <= 100000 && Math.abs(report.at.y) <= 100000 && report.at.turn >= 0 && report.at.turn <= 360);
}

/** @param {ReturnType<typeof robot>} bot @param {number} from */
export function stoodStillBy(bot, from) {
  const after = bot.since(from);
  const last = after.findLastIndex((one) => [one.left, one.right].some((width) => width !== null && width !== middle));
  assert.ok(last >= 0 && last < after.length - 1, "it was going, and then it wasn't");
  return /** @type {Seen} */ (after[last + 1]).t;
}
