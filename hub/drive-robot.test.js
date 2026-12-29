// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readyPico } from "./circuits-kept-pico.js";
import { bench, engine, files, onDisk } from "./circuits-pico-bench.js";
import { limits, times } from "./drive-shared.js";

const examples = JSON.parse(readFileSync(new URL("./drive-examples.json", import.meta.url), "utf8"));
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
const bare = [0.9, Infinity];
const divider = { from: 10000, to: 5100 };
/** @param {number} volts @returns {[number, number]} */
const fitted = (volts) => [(volts * divider.to) / (divider.from + divider.to), (divider.from * divider.to) / (divider.from + divider.to)];
/** @type {[number, number]} */
const packOff = [0, divider.to];

/** @param {Record<string, unknown>} more */
const order = (more) => ({ v: 1, on: true, go: true, drive: 0, slide: 0, spin: 0, top: 100, wheels: "two", trim: [0, 0, 0], flip: [false, false, false], ...more });
const still = order({ n: 1, go: false });

/** @typedef {{ order?: unknown, wait?: number, sums?: number, rest?: true, stuck?: true, hang?: true, whole?: false, over?: number[], edges?: true, picky?: true, wipe?: number }} Say */
/** @typedef {{ t: number, left: number | null, right: number | null, back: number | null, sweep: number | null, pings: number }} Seen */

/**
 * @param {{ orders: Say[], parts?: string[], change?: [string, string], eyes?: number | null | ((angle: number) => number | null), after?: string, pin?: [number, number], kind?: string }} how
 */
function robot({ orders, parts = ["wheels", "sweep"], change = ["", ""], eyes = null, after = "", pin = bare, kind = "robot" }) {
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

const middle = 1500;
const rest = [middle, middle, null];
const awake = (/** @type {ReturnType<typeof robot>} */ bot) => bot.until(() => bot.now().left === middle, 8, "the wheels are told to stand still");

/** @param {number} way @param {number} part @param {number} [trim] */
function pulse(way, part, trim = 0) {
  return middle + trim + (part === 0 ? 0 : way * Math.sign(part) * (45 + Math.abs(part) * 455));
}

/** @param {(number | null)[]} got @param {(number | null)[]} want @param {string} what */
function near(got, want, what) {
  assert.equal(got.length, want.length);
  got.forEach((one, i) => {
    const other = want[i] ?? null;
    assert.ok(one === null || other === null ? one === other : Math.abs(one - other) <= 2, `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
  });
}

/** @param {any} report */
function whole(report) {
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
function stoodStillBy(bot, from) {
  const after = bot.since(from);
  const last = after.findLastIndex((one) => [one.left, one.right].some((width) => width !== null && width !== middle));
  assert.ok(last >= 0 && last < after.length - 1, "it was going, and then it wasn't");
  return /** @type {Seen} */ (after[last + 1]).t;
}

test("the Pico's own sums give the examples' answers, for each wheel's share, a bent stick and a ramp in whole numbers that brings every wheel there together", () => {
  const lines = [
    "import json, drive_mix",
    `for one in json.loads('''${JSON.stringify(examples.mix)}'''):`,
    '    print("mix", json.dumps(drive_mix.mix(one["wheels"], one["drive"], one["slide"], one["spin"])))',
    `for one in json.loads('''${JSON.stringify(examples.bend)}'''):`,
    '    print("bend", drive_mix.bend(one["value"], one["dead"], one["full"], one["curve"]))',
    "for was, to in (([0], [1000]), ([950], [1000]), ([1000], [0]), ([150], [0]), ([600], [-1000]), ([100], [-1000]), ([-100], [-1000]), ([0, 0, 0], [-500, -500, 1000]), ([1000, 500, 0], [0, 0, 0]), ([0, 0], [0, 0])):",
    "    drive_mix.ramp(was, to, 20)",
    '    print("ramp", was)',
  ];
  const board = bench(lines.join("\n"), { "drive_mix.py": onDisk("drive_mix.py") });
  assert.ok(board.until(() => board.state.ended, 10), board.state.text);
  assert.equal(board.state.error, null);
  const said = (/** @type {string} */ word) => board.lines().filter((line) => line.startsWith(`${word} `)).map((line) => JSON.parse(line.slice(word.length + 1)));
  const mixed = said("mix");
  assert.equal(mixed.length, examples.mix.length);
  examples.mix.forEach((/** @type {any} */ one, /** @type {number} */ i) => {
    assert.equal(mixed[i].length, one.want.length);
    one.want.forEach((/** @type {number} */ want, /** @type {number} */ wheel) => assert.ok(Math.abs(mixed[i][wheel] - want) < 0.00051, JSON.stringify([one, mixed[i]])));
  });
  const bent = said("bend");
  assert.equal(bent.length, examples.bend.length);
  examples.bend.forEach((/** @type {any} */ one, /** @type {number} */ i) => assert.ok(Math.abs(bent[i] - one.want) < 0.00051, JSON.stringify([one, bent[i]])));
  assert.deepEqual(said("ramp"), [[80], [1000], [800], [0], [400], [0], [-180], [-40, -40, 80], [800, 400, 0], [0, 0]]);
});

test("every example reaches the pins as the right pulse on the right wheel, for two wheels and for three, and every report keeps to the contract", () => {
  const orders = examples.mix.map((/** @type {any} */ one, /** @type {number} */ i) => ({ order: order({ n: i + 1, wheels: one.wheels, drive: one.drive, slide: one.slide, spin: one.spin }) }));
  const bot = robot({ orders: [...orders, { order: still }], eyes: 3000 });
  bot.say(orders.length);
  awake(bot);
  examples.mix.forEach((/** @type {any} */ one, /** @type {number} */ i) => {
    bot.say(i);
    bot.go(i > 0 && examples.mix[i - 1].wheels !== one.wheels ? 1 : 0.65);
    const want = one.wheels === "two" ? [pulse(1, one.want[0]), pulse(-1, one.want[1]), null] : one.want.map((/** @type {number} */ part) => pulse(1, part));
    near(bot.pulses(), want, JSON.stringify(one));
    one.want.forEach((/** @type {number} */ part, /** @type {number} */ wheel) => assert.ok(Math.abs(bot.last().wheels[wheel] - part) < 0.0011, JSON.stringify([one, bot.last().wheels])));
  });
  const reports = bot.reports();
  for (const report of reports) whole(report);
  assert.deepEqual(reports.map((/** @type {any} */ report) => report.n), reports.map((/** @type {any} */ _, /** @type {number} */ i) => i + 1));
  assert.equal(new Set(reports.map((/** @type {any} */ report) => report.boot)).size, 1);
  assert.equal(reports[0].got, 0);
  assert.equal(reports.at(-1).got, orders.length);
  assert.equal(bot.state.ended, false);
});

test("the most speed, a wheel turned round and each wheel's own stop point all reach the pins", () => {
  const set = { top: 40, trim: [-12, 7, 100], flip: [true, false, true] };
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1, ...set }) }, { order: order({ n: 3, go: false, ...set }) }, { order: order({ n: 4, spin: 1, wheels: "three", ...set }) }], eyes: 3000 });
  awake(bot);
  bot.say(1);
  bot.go(0.6);
  near(bot.pulses(), [pulse(-1, 0.4, -12), pulse(-1, 0.4, 7), null], "two wheels, the left one turned round");
  bot.say(2);
  bot.go(0.5);
  near(bot.pulses(), [1488, 1507, null], "standing still at each wheel's own stop point");
  bot.say(3);
  bot.go(1);
  near(bot.pulses(), [pulse(-1, 0.4, -12), pulse(1, 0.4, 7), pulse(-1, 0.4, 100)], "three wheels");
});

test("an answer that never comes stops the wheels, even while the program waits four seconds for it, and the report after it says why", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { wait: 4000 }], eyes: 3000 });
  awake(bot);
  bot.say(1);
  bot.go(0.8);
  near(bot.pulses(), [2000, 1000, null], "flat out");
  bot.say(2);
  const from = bot.time();
  bot.go(3);
  const answered = bot.answered();
  assert.ok(from - answered < 0.15, "the last good answer was as the hub went quiet");
  const stopped = stoodStillBy(bot, from) - answered;
  assert.ok(stopped > times.robotStopMs / 1000 && stopped <= 0.54, `stopped after ${stopped}`);
  assert.deepEqual(bot.pulses(), [null, null, null], "a second later the pins say nothing at all");
  assert.ok(bot.reports().length > 0 && bot.time() - from < 4, "and the program was still waiting for the first of its two tries");
  bot.say(1);
  const before = bot.last().n;
  bot.until(() => bot.now().left === 2000, 12, "it drives again");
  assert.equal(bot.reports().find((/** @type {any} */ report) => report.n > before).stopped, "quiet");
  assert.equal(bot.last().stopped, null);
});

test("nothing the Pico is busy with holds the stop up: a sum that lets no other program in is the worst there is", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { sums: 2000000 }], eyes: 3000 });
  awake(bot);
  bot.say(1);
  bot.go(0.8);
  bot.say(2);
  const from = bot.time();
  bot.go(1.4);
  assert.ok(stoodStillBy(bot, from) - bot.answered() <= 0.54);
  const asked = bot.reports().length;
  bot.go(0.3);
  assert.equal(bot.reports().length, asked, "it was still busy, so that was a fair test");
  assert.equal(bot.state.ended, false, "and it was the program that stopped them, not the watchdog");
});

test("the longest a wheel turns after its last good answer, over eight drops at different moments", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { wait: 700 }], eyes: 3000 });
  awake(bot);
  /** @type {number[]} */
  const took = [];
  for (let i = 0; i < 8; i += 1) {
    bot.say(1);
    bot.until(() => bot.now().left === 2000, 6, "flat out again");
    bot.go(0.1 + i * 0.017);
    bot.say(2);
    const from = bot.time();
    bot.go(0.75);
    took.push(Math.round((stoodStillBy(bot, from) - bot.answered()) * 1000));
  }
  assert.ok(Math.min(...took) > times.robotStopMs && Math.max(...took) <= 540, took.join(" "));
  if (process.env.DRIVE_SAY === "yes") console.log(`stopped after ${took.join(", ")} ms`);
});

test("a hub that says stop is obeyed at once: let go, drive mode off, or no such page", () => {
  const go = { order: order({ n: 2, drive: 1 }) };
  const bot = robot({ orders: [{ order: still }, go, { order: order({ n: 3, on: false, go: false }) }], eyes: 3000 });
  awake(bot);
  const drive = () => {
    bot.say(1);
    bot.until(() => bot.now().left === 2000, 6, "flat out");
  };
  drive();
  bot.say(0);
  bot.go(0.27);
  assert.deepEqual(bot.pulses(), rest, "let go: still within a quarter of a second, and still being told to stand still");
  bot.go(1.5);
  assert.deepEqual(bot.pulses(), rest, "so a wheel that creeps can be seen and trimmed");
  drive();
  bot.say(2);
  bot.go(0.27);
  assert.deepEqual(bot.pulses(), rest);
  bot.go(1.05);
  assert.deepEqual([...bot.pulses(), bot.now().sweep], [null, null, null, middle], "off: the wheels' pins say nothing a second later, and the sensor is put back facing forwards");
  bot.go(0.5);
  assert.equal(bot.now().sweep, null, "and left there");
  const pings = bot.now().pings;
  bot.go(0.5);
  assert.equal(bot.now().pings, pings, "and the sensor is quiet");
  drive();
  bot.hub(0);
  bot.go(0.27);
  assert.deepEqual(bot.pulses(), rest, "no such page");
  assert.ok(bot.lines().includes("the hub gave the wheels no order: 404"));
  assert.equal(bot.last().stopped, null);
});

test("the Wi-Fi going stops it, and it drives again by itself once the Wi-Fi is back", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }], eyes: 3000 });
  awake(bot);
  bot.say(1);
  bot.until(() => bot.now().left === 2000, 6, "flat out");
  bot.hub(3);
  const from = bot.time();
  bot.go(1);
  assert.ok(stoodStillBy(bot, from) - bot.answered() <= 0.54);
  bot.go(1);
  assert.deepEqual(bot.pulses(), [null, null, null]);
  bot.say(1);
  bot.until(() => bot.now().left === 2000, 30, "it drives again");
  assert.ok(bot.lines().includes("the Wi-Fi went, joining again"));
  assert.equal(bot.reports().find((/** @type {any} */ report) => report.stopped !== null)?.stopped, "quiet");
  assert.equal(bot.last().stopped, null);
});

test("an answer that comes late isn't driven on, and one that's no order at all stops it", () => {
  const go = order({ n: 2, drive: 1 });
  const { spin, ...short } = go;
  const bot = robot({ orders: [{ order: still }, { order: go, wait: 700 }, { order: go }, { order: { ...go, n: 3, fast: true }, whole: false }], eyes: 3000 });
  awake(bot);
  bot.say(1);
  const from = bot.time();
  bot.go(2.5);
  assert.ok(bot.since(from).every((one) => [middle, null].includes(one.left)), "every answer took over half a second, so none was obeyed");
  assert.equal(bot.last().got, 1);
  bot.say(2);
  bot.until(() => bot.now().left === 2000, 6, "the same order on time is");
  bot.say(3);
  bot.go(0.27);
  assert.deepEqual(bot.pulses(), rest, "an order with something added is no order");

  const odd = [null, 3, [], "go", {}, short, { ...go, v: 2 }, { ...go, n: "2" }, { ...go, go: 1 }, { ...go, on: null }, { ...go, drive: 1.2 }, { ...go, slide: "0" }, { ...go, spin: true }, { ...go, top: 130 }, { ...go, top: 60.5 }, { ...go, wheels: "four" }, { ...go, trim: [0, 0] }, { ...go, trim: [0, 0, 101] }, { ...go, trim: [0, 0, 0.5] }, { ...go, flip: [0, 0, 0] }, { ...go, flip: "abc" }];
  const lines = ["import json, sys", "import part_wheels", `for one in json.loads('''${JSON.stringify([go, { ...go, on: false }, ...odd])}'''):`, '    print("read", part_wheels.planned(one))'];
  const board = bench(lines.join("\n"), { "drive_mix.py": onDisk("drive_mix.py"), "part_wheels.py": onDisk("part_wheels.py") });
  assert.ok(board.until(() => board.state.ended, 10));
  assert.equal(board.state.error, null, board.state.error ?? "");
  const read = board.lines().filter((line) => line.startsWith("read "));
  assert.equal(read.length, odd.length + 2);
  assert.match(read[0] ?? "", /^read \(True, True, 'two', \(1000, 1000, 0\), \(0, 0, 0\), \(1, -1, 1\), \(0, 0, 0\)\)$/);
  assert.match(read[1] ?? "", /^read \(False, False, /, "nothing goes while drive mode is off, whatever the rest says");
  read.slice(2).forEach((line, i) => assert.equal(line, "read None", JSON.stringify(odd[i])));
});

test("a wall ahead slows it from 40 cm and stops it at 15, forwards only: it can still turn, slide and back out", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { order: order({ n: 3, drive: -1 }) }, { order: order({ n: 4, spin: 1 }) }, { order: order({ n: 5, wheels: "three", drive: 1, slide: 0 }) }, { order: order({ n: 6, wheels: "three", slide: 1 }) }], eyes: 1000 });
  awake(bot);
  bot.say(1);
  bot.go(1.2);
  near(bot.pulses(), [2000, 1000, null], "a metre off is nothing to slow for");
  bot.wire(275);
  bot.go(1.2);
  const slowed = bot.pulses();
  assert.ok(slowed[0] !== null && slowed[0] > 1560 && slowed[0] < 1880, `slowed: ${slowed}`);
  assert.equal(bot.last().stopped, null);
  bot.wire(140);
  bot.go(1.2);
  assert.deepEqual(bot.pulses(), rest);
  assert.equal(bot.last().stopped, "near");
  assert.deepEqual(bot.last().wheels, [0, 0]);
  bot.say(2);
  bot.go(0.7);
  near(bot.pulses(), [1000, 2000, null], "back out");
  assert.equal(bot.last().stopped, null);
  bot.say(3);
  bot.go(0.7);
  near(bot.pulses(), [2000, 2000, null], "turn on the spot");
  bot.say(4);
  bot.go(1);
  assert.deepEqual(bot.pulses(), [middle, middle, middle], "three wheels are stopped by it too");
  assert.equal(bot.last().stopped, "near");
  bot.say(5);
  bot.go(0.7);
  near(bot.pulses(), [pulse(1, 0.5), pulse(1, 0.5), pulse(1, -1)], "but can slide past");
  bot.wire(1000);
  bot.say(4);
  bot.go(1.6);
  near(bot.pulses(), [pulse(1, 0.866), pulse(1, -0.866), middle], "the way is clear again");
});

test("something a little to one side of straight ahead stops it, and something further round doesn't", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }], eyes: (angle) => (Math.abs(angle) >= 30 ? 90 : 2000) });
  awake(bot);
  bot.say(1);
  bot.go(1.6);
  near(bot.pulses(), [2000, 1000, null], "a wall on each side");
  for (const side of [-15, 15]) {
    bot.wire((/** @type {number} */ angle) => (angle === side ? 90 : 2000));
    bot.go(1.3);
    assert.deepEqual(bot.pulses(), rest, `a chair leg at ${side}`);
    assert.equal(bot.last().stopped, "near");
    bot.wire(2000);
    bot.go(1.6);
    near(bot.pulses(), [2000, 1000, null], "and it's gone");
  }
});

test("with the way ahead not looked at yet it doesn't go forwards: found again in front of a wall with go still held, it never moves", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { wait: 1000 }, { order: order({ n: 3, drive: 1, on: false, go: false }) }], eyes: 1000 });
  awake(bot);
  bot.say(1);
  bot.until(() => bot.now().left === 2000, 2, "the way is clear");
  bot.say(3);
  bot.go(2);
  assert.deepEqual(bot.pulses(), [null, null, null]);
  for (const mm of [140, 60, 30]) {
    bot.wire(mm);
    bot.say(1);
    const from = bot.time();
    bot.until(() => bot.now().left !== null, 3, "it's heard again");
    bot.go(1);
    assert.ok(bot.since(from).every((one) => one.left === null || one.left === middle), `a wall at ${mm}`);
    assert.equal(bot.last().stopped, "near");
    bot.say(3);
    bot.go(1.8);
  }
  bot.wire(1000);
  bot.say(1);
  bot.until(() => bot.now().left === 2000, 3, "and with the way clear it goes");
});

test("one echo that's lost doesn't clear the way", () => {
  let looks = 0;
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }], eyes: 100 });
  awake(bot);
  bot.say(1);
  bot.go(1);
  bot.wire((angle) => (angle !== 0 ? 2000 : (looks += 1) % 2 === 1 ? 90 : null));
  bot.go(1);
  const from = bot.time();
  bot.go(3);
  assert.ok(looks >= 6, `${looks}`);
  assert.ok(bot.since(from).every((one) => one.left === middle), "a chair leg heard every other time");
});

test("an echo is heard whatever moment it comes at, so a wall is never missed", () => {
  const bot = robot({ orders: [{ order: still }], eyes: 100 });
  awake(bot);
  for (let mm = 40; mm <= 3040; mm += 250) {
    bot.wire(mm);
    bot.go(1.2);
    const before = bot.reports().length;
    bot.go(0.7);
    const heard = bot.reports().slice(before).flatMap((/** @type {any} */ report) => report.sweep);
    assert.ok(heard.length >= 5 && heard.every((/** @type {any} */ echo) => Math.abs(echo.mm - mm) <= 6), `${mm}: ${JSON.stringify(heard)}`);
    assert.ok(heard.every((/** @type {any} */ echo, /** @type {number} */ i) => i === 0 || Math.abs(echo.a - heard[i - 1].a) === 15), `none missed between: ${JSON.stringify(heard)}`);
  }
});

test("it stops for a wall by itself, without waiting for the hub", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { order: order({ n: 2, drive: 1 }), wait: 390 }], eyes: 1000 });
  awake(bot);
  bot.say(1);
  bot.go(1);
  bot.say(2);
  bot.go(0.9);
  const asked = bot.reports().length;
  bot.wire(100);
  const from = bot.time();
  bot.until(() => bot.now().left === middle, 0.6, "stopped");
  const took = bot.time() - from;
  bot.go(0.05);
  assert.ok(took <= 0.56, `${took}`);
  assert.ok(bot.reports().length - asked <= 2, "the hub was asked once or twice in that time");
});

test("the sensor looks seven ways over 90 degrees, one at a time, and what it hears is what's there", () => {
  const bot = robot({ orders: [{ order: still }], eyes: 1234 });
  awake(bot);
  const from = bot.time();
  bot.go(3);
  const widths = [...new Set(bot.since(from).map((one) => one.sweep))].sort((a, b) => Number(a) - Number(b));
  assert.deepEqual(widths, [1005, 1170, 1335, 1500, 1665, 1830, 1995]);
  const pings = bot.since(from).filter((one, i, all) => i > 0 && one.pings > /** @type {Seen} */ (all[i - 1]).pings).map((one) => one.t);
  assert.ok(pings.length > 30 && pings.every((t, i) => i === 0 || t - /** @type {number} */ (pings[i - 1]) >= 0.0599), "never less than 60 ms between two pings");
  const echoes = bot.reports().flatMap((/** @type {any} */ report) => report.sweep);
  const ways = echoes.slice(0, 13).map((/** @type {any} */ echo) => echo.a);
  assert.deepEqual(ways, [0, 15, 30, 45, 30, 15, 0, -15, -30, -45, -30, -15, 0]);
  for (const echo of echoes) assert.ok(Math.abs(echo.mm - 1234) <= 6, JSON.stringify(echo));
  bot.wire(0);
  bot.go(1);
  const before = bot.reports().length;
  bot.go(1);
  const empty = bot.reports().slice(before).flatMap((/** @type {any} */ report) => report.sweep);
  assert.ok(empty.length > 5 && empty.every((/** @type {any} */ echo) => echo.mm === null), "no echo is null, not nothing");
});

test("with no sensor, or no sweep fitted at all, it drives just the same and reports no echoes", () => {
  for (const parts of [["wheels", "sweep"], ["wheels"]]) {
    const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }], parts });
    awake(bot);
    bot.say(1);
    bot.go(1.8);
    near(bot.pulses(), [2000, 1000, null], parts.join());
    assert.ok(bot.reports().every((/** @type {any} */ report) => report.sweep.length === 0 && report.stopped === null));
    assert.equal(bot.lines().includes("the distance sensor isn't answering"), parts.length === 2);
  }
});

test("a sensor whose wire comes off while something's in the way doesn't hold the robot there for good", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }], eyes: 100 });
  awake(bot);
  bot.say(1);
  bot.go(1);
  assert.equal(bot.last().stopped, "near");
  bot.wire(null);
  bot.go(1.6);
  near(bot.pulses(), [2000, 1000, null], "it drives without one");
});

test("changing the wheels while it's going stops it first, then drives the new ones", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1, flip: [false, true, false] }) }, { order: order({ n: 3, wheels: "three", spin: 1 }) }, { order: order({ n: 4, drive: 1 }) }], eyes: 3000 });
  awake(bot);
  const swap = (/** @type {number} */ to, /** @type {number[]} */ was, /** @type {(number | null)[]} */ want) => {
    near(bot.pulses().slice(0, 2), was, "going");
    bot.say(to);
    const from = bot.time();
    bot.go(1);
    near(bot.pulses(), want, "going the new way");
    const after = bot.since(from);
    const stood = after.findIndex((one) => one.left === middle && one.right === middle && [middle, null].includes(one.back));
    assert.ok(stood > 0, "every wheel stood still first");
    for (const one of after.slice(0, stood)) [one.left, one.right].forEach((width, i) => assert.ok(width !== null && (width - middle) * (/** @type {number} */ (was[i]) - middle) >= 0, `${width}: thrown the other way on the way there`));
  };
  bot.say(1);
  bot.go(0.7);
  swap(2, [2000, 2000], [2000, 2000, 2000]);
  swap(3, [2000, 2000], [2000, 1000, null]);
  const kinds = bot.reports().map((/** @type {any} */ report) => report.wheels.length);
  assert.ok(kinds.indexOf(3) > 0 && kinds.lastIndexOf(2) > kinds.lastIndexOf(3));
});

test("a wheel turned round in the menu while it's going stops before it goes the other way", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { order: order({ n: 3, drive: 1, flip: [true, false, false] }) }], eyes: 3000 });
  awake(bot);
  bot.say(1);
  bot.go(0.7);
  bot.say(2);
  const from = bot.time();
  bot.go(0.8);
  near(bot.pulses(), [1000, 1000, null], "the left one goes the other way now");
  const left = bot.since(from).map((one) => /** @type {number} */ (one.left));
  const stood = left.indexOf(middle);
  assert.ok(stood > 0 && left.slice(0, stood).every((width) => width > middle) && left.slice(stood).every((width) => width <= middle));
});

test("a wheel never jumps: a quarter of a second up to full, a tenth down, and through a stop on the way to the other direction", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { order: order({ n: 3, drive: -1 }) }], eyes: 3000 });
  awake(bot);
  bot.say(1);
  bot.go(0.7);
  bot.say(2);
  const from = bot.time();
  bot.go(0.8);
  const speed = (/** @type {number | null} */ width) => (width === null || width === middle ? 0 : Math.sign(width - middle) * ((Math.abs(width - middle) - 45) / 455));
  const all = bot.seen.map((one) => speed(one.left));
  const steps = all.slice(1).map((now, i) => ({ was: /** @type {number} */ (all[i]), now }));
  for (const { was, now } of steps) {
    assert.ok(was * now >= 0, `${was} to ${now} went through no stop`);
    assert.ok(Math.abs(now) - Math.abs(was) <= 0.085 && Math.abs(was) - Math.abs(now) <= 0.205, `${was} to ${now} at once`);
  }
  const turn = bot.since(from).map((one) => speed(one.left));
  assert.ok(turn.includes(1) && turn.includes(0) && turn.at(-1) === -1);
});

test("a chip that locks up solid is restarted within about a second, and its pins say nothing", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { hang: true }], eyes: 3000 });
  awake(bot);
  bot.say(1);
  bot.go(0.8);
  assert.equal(bot.now().left, 2000);
  bot.say(2);
  const from = bot.time();
  bot.until(() => bot.state.ended, 1.4, "the watchdog restarted it");
  assert.ok(bot.time() - from <= 1.2, `${bot.time() - from}`);
  if (process.env.DRIVE_SAY === "yes") console.log(`restarted after ${Math.round((bot.time() - from) * 1000)} ms`);
  bot.go(0.4);
  assert.deepEqual(bot.pulses(), [null, null, null]);
});

test("a program that's stuck for good stops the wheels as usual, then the Pico is restarted; one that's resting for an update is given longer", () => {
  const orders = [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { stuck: /** @type {true} */ (true) }, { rest: /** @type {true} */ (true), stuck: /** @type {true} */ (true) }];
  const quick = /** @type {[string, string]} */ (["HUNG_MS = 90000", "HUNG_MS = 1500"]);
  const stuck = robot({ orders, eyes: 3000, change: quick });
  awake(stuck);
  stuck.say(1);
  stuck.go(0.8);
  stuck.say(2);
  const from = stuck.time();
  stuck.go(0.7);
  assert.deepEqual(stuck.pulses(), rest);
  assert.ok(stoodStillBy(stuck, from) - stuck.answered() <= 0.54);
  assert.equal(stuck.state.ended, false);
  stuck.until(() => stuck.state.ended, 2.6, "restarted");
  assert.ok(stuck.time() - from > 2);
  const resting = robot({ orders, eyes: 3000, change: quick });
  awake(resting);
  resting.say(3);
  resting.go(4.5);
  assert.equal(resting.state.ended, false);
});

test("if the wheels' own timer ever stopped, the program sees it, stops the wheels and starts it again", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }], eyes: 3000, after: '    import part_wheels\n    machine_time = __import__("machine").Timer(-1)\n    machine_time.init(mode=0, period=2500, callback=lambda _: part_wheels.wheels.timer.deinit())\n' });
  awake(bot);
  bot.say(1);
  bot.until(() => bot.lines().includes("the wheels' timer stopped, starting it again"), 5, "it noticed");
  assert.equal(bot.state.ended, false);
  const from = bot.time() - 0.05;
  bot.go(0.05);
  assert.ok(bot.since(from).some((one) => one.left === null || one.left < 1700), "and stopped them on the way");
  bot.until(() => bot.now().left === 2000, 2, "going again");
});

test("before an update is fetched the wheels are stopped and the pins go quiet", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { rest: true, order: order({ n: 3, on: false, go: false }) }], eyes: 3000 });
  awake(bot);
  bot.say(1);
  bot.go(0.7);
  bot.say(2);
  bot.go(0.27);
  assert.deepEqual(bot.pulses(), rest);
  bot.go(1.5);
  assert.deepEqual([...bot.pulses(), bot.now().sweep], [null, null, null, null]);
});

test("where it thinks it is comes from its own wheels: forwards, a quarter turn and forwards again, and sideways on three", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { order: order({ n: 3, spin: 0.5 }) }, { order: order({ n: 4, wheels: "three", slide: -1 }) }, { order: order({ n: 5, wheels: "three", spin: 1 }) }, { order: order({ n: 6, wheels: "three", drive: 1 }) }], eyes: 3000 });
  awake(bot);
  bot.go(0.3);
  assert.deepEqual(bot.last().at, { x: 0, y: 0, turn: 0 });
  bot.say(1);
  bot.go(1.5);
  bot.say(0);
  bot.go(0.5);
  const first = bot.last().at;
  assert.ok(Math.abs(first.x) <= 1 && first.y > 420 && first.y < 540 && first.turn === 0, JSON.stringify(first));
  bot.say(2);
  bot.until(() => bot.last().at.turn > 60, 3, "turning right");
  bot.say(0);
  bot.go(0.5);
  const turned = bot.last().at;
  assert.ok(turned.turn > 60 && turned.turn < 120 && Math.hypot(turned.x - first.x, turned.y - first.y) < 3, `it turned on the spot: ${JSON.stringify([first, turned])}`);
  bot.say(1);
  bot.go(1.5);
  bot.say(0);
  bot.go(0.5);
  const second = bot.last().at;
  const headed = (Math.atan2(second.x - turned.x, second.y - turned.y) * 180) / Math.PI;
  assert.ok(second.turn === turned.turn && Math.abs(headed - turned.turn) < 1, `it went the way it faced: ${headed}, ${JSON.stringify([turned, second])}`);
  bot.say(3);
  bot.go(1.5);
  bot.say(0);
  bot.go(0.5);
  const third = bot.last().at;
  assert.ok(Math.abs(third.turn - second.turn) < 1.5, "sliding doesn't turn it");
  const slid = (Math.atan2(third.x - second.x, third.y - second.y) * 180) / Math.PI;
  assert.ok(Math.hypot(third.x - second.x, third.y - second.y) > 250 && Math.abs(slid - (second.turn - 90)) < 2, `it went to its own left: ${slid}, ${JSON.stringify([second, third])}`);
  bot.say(4);
  bot.go(1);
  const spun = bot.last().at;
  bot.say(0);
  bot.go(0.5);
  const fourth = bot.last().at;
  assert.ok(Math.hypot(spun.x - third.x, spun.y - third.y) < 3, "it spun on the spot");
  const lines = ["import part_wheels", "for kind, went in (('two', (10, 10, 0)), ('two', (15, -15, 0)), ('three', (8.66, -8.66, 0)), ('three', (5, 5, -10)), ('three', (8, 8, 8))):", "    print('moved', [round(one, 3) for one in part_wheels.moved(kind, went)])"];
  const board = bench(lines.join("\n"), { "drive_mix.py": onDisk("drive_mix.py"), "part_wheels.py": onDisk("part_wheels.py") });
  assert.ok(board.until(() => board.state.ended, 10));
  assert.deepEqual(board.lines().filter((line) => line.startsWith("moved")).map((line) => JSON.parse(line.slice(6))), [[10, 0, 0], [0, 0, 0.2], [10, 0, 0], [0, 10, 0], [0, 0, 0.1]], "forwards, clockwise on the spot, then forwards, to the right and clockwise on three");
  bot.say(5);
  bot.go(1);
  const fifth = bot.last().at;
  const went = (Math.atan2(fifth.x - fourth.x, fifth.y - fourth.y) * 180) / Math.PI;
  assert.ok(Math.hypot(fifth.x - fourth.x, fifth.y - fourth.y) > 150 && Math.abs(((went - fourth.turn + 540) % 360) - 180) < 2, `three wheels went the way it faced: ${went}, ${JSON.stringify([fourth, fifth])}`);
  for (const report of bot.reports()) whole(report);
});

const seeing = [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { wait: 700 }, { order: order({ n: 4, on: false, go: false }) }];
/** @param {ReturnType<typeof robot>} bot @param {number} seconds */
const reported = (bot, seconds) => {
  const before = bot.reports().length;
  bot.go(seconds);
  return bot.reports().slice(before);
};

test("the motor pack's voltage is told once its two resistors are fitted, and a pack that's switched off is a real nought", () => {
  const bot = robot({ orders: seeing, eyes: 3000, pin: fitted(5.6) });
  awake(bot);
  bot.go(0.5);
  for (const volts of [5.6, 6.6, 4.1]) {
    bot.pin(fitted(volts));
    bot.go(0.3);
    const said = reported(bot, 2.5);
    assert.ok(said.length > 10 && said.every((/** @type {any} */ one) => Math.abs(one.battery - volts) < 0.051), `${volts}: ${said.map((/** @type {any} */ one) => one.battery)}`);
  }
  bot.pin(packOff);
  bot.go(0.3);
  assert.ok(reported(bot, 2.5).every((/** @type {any} */ one) => one.battery === 0));
});

test("with no resistors fitted the battery is never a number, whatever the loose pin drifts to, nor with a half-made joint or a missing resistor", () => {
  const bot = robot({ orders: seeing, eyes: 3000 });
  awake(bot);
  for (const pin of /** @type {[number, number][]} */ ([bare, [0, Infinity], [1.65, Infinity], [2.2, Infinity], [3.3, Infinity], [1.9, 60000], [1.9, 30000], [5.6, divider.from], [3.3, 0]])) {
    bot.pin(pin);
    assert.ok(reported(bot, 1.3).length > 5);
    assert.ok(bot.reports().every((/** @type {any} */ one) => one.battery === null), pin.join());
  }
  bot.pin(fitted(5.6));
  bot.go(1.5);
  assert.equal(bot.last().battery, 5.6);
  bot.pin(bare);
  bot.go(1.3);
  assert.ok(reported(bot, 1.5).every((/** @type {any} */ one) => one.battery === null), "a wire that comes off is noticed within about a second");
});

test("a wire pushed in while it runs doesn't have the loose pin's last reading taken for the pack's", () => {
  const bot = robot({ orders: [{ order: still }, { order: still, wait: 900 }], eyes: 3000, pin: [0.2, Infinity] });
  awake(bot);
  bot.say(1);
  for (let i = 0; i < 6; i += 1) {
    bot.pin([0.2, Infinity]);
    bot.go(1.4 + i * 0.13);
    bot.pin(fitted(5.6));
    const said = reported(bot, 3.6).map((/** @type {any} */ one) => one.battery);
    assert.ok(said.at(-1) === 5.6 && said.every((/** @type {any} */ one) => [null, 5.6].includes(one)), said.join());
  }
});

test("a dip that comes and goes between two reports is still told, whenever it comes, and then forgotten", () => {
  const bot = robot({ orders: [{ order: still }, { order: still, wait: 390 }], eyes: 3000, pin: fitted(5.6) });
  awake(bot);
  bot.go(1);
  for (let i = 0; i < 16; i += 1) {
    bot.say(i % 2);
    bot.go(0.6 + i * 0.015);
    const before = bot.reports().length;
    bot.pin(fitted(3.9));
    bot.go(0.025);
    bot.pin(fitted(5.6));
    bot.go(0.95);
    const said = bot.reports().slice(before).map((/** @type {any} */ one) => one.battery);
    const dips = said.filter((/** @type {number} */ one) => one === 3.9).length;
    assert.ok([1, 2].includes(dips) && said.lastIndexOf(3.9) - said.indexOf(3.9) === dips - 1 && said.every((/** @type {number} */ one) => [3.9, 5.6].includes(one)), `dip ${i}: ${said}`);
  }
});

test("a reading taken while the pin is being tried for its resistors doesn't count, so the pack never looks lower than it is", () => {
  const bot = robot({ orders: seeing, eyes: 3000, pin: fitted(6), change: ["SETTLE_US = 50", "SETTLE_US = 25000"] });
  awake(bot);
  bot.go(1.5);
  const said = reported(bot, 4).map((/** @type {any} */ one) => one.battery);
  assert.ok(said.length > 10 && said.every((/** @type {number} */ one) => one === 6), said.join());
});

test("each motor's pulse is told, and felt on its own pin, with the sensor's echoes coming at any moment", () => {
  const bot = robot({ orders: seeing, eyes: 3000 });
  awake(bot);
  bot.go(0.3);
  for (const mm of [40, 700, 1400, 2100, 2800, 3500, 0]) {
    bot.wire(mm);
    const said = reported(bot, 1.2);
    assert.ok(said.length > 4 && said.every((/** @type {any} */ one) => one.live.told.join() === "1500,1500" && one.live.felt.join() === "true,true"), `${mm}: ${JSON.stringify(said.map((/** @type {any} */ one) => one.live))}`);
  }
  bot.wire(3000);
  bot.say(1);
  bot.go(1);
  assert.deepEqual(bot.last().live, { told: [2000, 1000], felt: [true, true] });
  bot.say(3);
  bot.go(4);
  assert.deepEqual(bot.last().live, { told: [0, 0], felt: [false, false] }, "nothing sent, and nothing there");
});

test("a pin held low or high is felt as not pulsing while its motor is still being told to go, and as pulsing again when it's let go", () => {
  const go = order({ n: 2, drive: 1 });
  const bot = robot({ orders: [{ order: still }, { order: go }, { order: go, over: [2, 0] }, { order: go, over: [0, 3] }, { order: go, over: [0, 0] }], eyes: 3000 });
  awake(bot);
  for (const [index, felt] of /** @type {[number, boolean[]][]} */ ([[1, [true, true]], [2, [false, true]], [3, [true, false]], [4, [true, true]]])) {
    bot.say(index);
    bot.go(0.7);
    const said = reported(bot, 1);
    assert.ok(said.length > 4 && said.every((/** @type {any} */ one) => one.live.told.join() === "2000,1000" && one.live.felt.join() === felt.join()), `${index}: ${JSON.stringify(said.map((/** @type {any} */ one) => one.live))}`);
  }
});

test("reports closer together than a pulse never say a good pin isn't pulsing, from the first pulse on", () => {
  const go = order({ n: 2, drive: 1 });
  const off = order({ n: 3, on: false, go: false });
  const bot = robot({ orders: [{ order: still }, { order: go, whole: false }, { order: off, whole: false }], eyes: 3000 });
  awake(bot);
  for (let i = 0; i < 6; i += 1) {
    bot.say(2);
    bot.go(1.5 + i * 0.007);
    assert.deepEqual(bot.last().live, { told: [0, 0], felt: [false, false] });
    bot.say(1);
    const said = reported(bot, 0.6);
    const told = said.filter((/** @type {any} */ one) => one.live.told[0] !== 0);
    assert.ok(told.length > 15, `${told.length} reports in 0.6 s`);
    assert.ok(told.every((/** @type {any} */ one) => !one.live.felt.includes(false)), JSON.stringify(told.map((/** @type {any} */ one) => one.live)));
    assert.deepEqual(told.at(-1).live.felt, [true, true]);
  }
});

test("three wheels have three pulses told and felt", () => {
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, wheels: "three", spin: 1 }) }], eyes: 3000 });
  awake(bot);
  bot.say(1);
  bot.go(1.2);
  assert.deepEqual(bot.last().live, { told: [2000, 2000, 2000], felt: [true, true, true] });
  whole(bot.last());
});

test("looking at the pins clears no other pin's marks, and on another chip nothing is looked at or cleared", () => {
  const others = "    from machine import Pin\n    for spare in (3, 4):\n        spare = Pin(spare, Pin.OUT, value=0)\n        spare.value(1)\n        spare.value(0)\n";
  const orders = [{ order: still }, { order: still, edges: /** @type {true} */ (true), whole: /** @type {false} */ (false) }];
  const marks = 0xcc000;
  const bot = robot({ orders, parts: ["wheels"], after: others });
  awake(bot);
  bot.say(1);
  bot.go(1);
  assert.ok(bot.edges().length > 10);
  const kept = (/** @type {number} */ edges) => Math.floor(edges / 0x1000) % 0x100 & 0xcc;
  assert.ok(bot.edges().every((edges) => kept(edges) === marks / 0x1000 % 0x100), bot.edges().join());
  assert.ok(bot.edges().some((edges) => (edges & 0xcc) !== 0xcc), "its own are cleared");
  const elsewhere = 'import os as chip\n\n\nclass os:\n    urandom = chip.urandom\n\n    def uname():\n        return type("Name", (), {"machine": "Raspberry Pi Pico 2 W with RP2350"})\n\n\n';
  const other = robot({ orders, parts: ["wheels"], change: ["import os\n", elsewhere], pin: fitted(5.6) });
  awake(other);
  other.say(1);
  other.go(1);
  assert.ok(other.edges().length > 10 && other.edges().slice(1).every((edges) => (edges & 0xcc) === 0xcc), other.edges().join());
  assert.deepEqual([other.last().live, other.last().battery], [{ told: [1500, 1500], felt: [null, null] }, 5.6]);
});

test("whatever goes wrong with the looking, the robot drives on, stops as it always did and says it doesn't know", () => {
  const faults = /** @type {[string, string, boolean, boolean][]} */ ([
    ["raw = self.gauge.read_u16()", "raw = self.gauge.read_u16() // 0", false, false],
    ["self.gauge = ADC(PACK)", "raise OSError(5)", false, true],
    ["        Pin(PACK, Pin.IN, way)\n", "        raise OSError(5)\n", false, true],
    ["seen = machine.mem16[EDGES] & OURS", "seen = [machine.mem16[EDGES]] * 40", false, false],
    ["window = min(", "window = 1 // 0 + min(", true, false],
  ]);
  for (const [from, to, battery, felt] of faults) {
    const bot = robot({ orders: seeing, eyes: 3000, pin: fitted(5.6), change: [from, to] });
    awake(bot);
    bot.say(1);
    bot.go(1.5);
    near(bot.pulses(), [2000, 1000, null], to);
    assert.equal(bot.last().battery, battery ? 5.6 : null, to);
    if (to.startsWith("window")) assert.ok(!("live" in bot.last()));
    else assert.deepEqual(bot.last().live, { told: [2000, 1000], felt: felt ? [true, true] : [null, null] }, to);
    bot.say(2);
    const at = bot.time();
    bot.go(0.75);
    assert.ok(stoodStillBy(bot, at) - bot.answered() <= 0.54, to);
    assert.ok(bot.lines().filter((line) => line.startsWith("couldn't look at the wires")).length <= 1);
    assert.ok(!bot.lines().some((line) => line.includes("timer stopped") || line.includes("tries again")), bot.lines().join("\n"));
  }
});

test("with the resistors fitted and dipping, a wheel stops as soon after its last good answer as it did without them", () => {
  const bot = robot({ orders: seeing, eyes: 3000, pin: fitted(5.6) });
  awake(bot);
  /** @type {number[]} */
  const took = [];
  for (let i = 0; i < 8; i += 1) {
    bot.say(1);
    bot.until(() => bot.now().left === 2000, 6, "flat out again");
    bot.go(0.1 + i * 0.017);
    bot.pin(fitted(i % 2 === 0 ? 4 : 5.6));
    bot.say(2);
    const from = bot.time();
    bot.go(0.75);
    took.push(Math.round((stoodStillBy(bot, from) - bot.answered()) * 1000));
  }
  assert.ok(Math.min(...took) > times.robotStopMs && Math.max(...took) <= 540, took.join(" "));
  if (process.env.DRIVE_SAY === "yes") console.log(`with the resistors, stopped after ${took.join(", ")} ms`);
});

test("a hub from before the wires were told refuses them once: the robot stands still, leaves them out from then on and drives", () => {
  const old = /** @type {const} */ ({ picky: true });
  const bot = robot({ orders: [{ order: still }, { order: order({ n: 2, drive: 1 }) }, { order: order({ n: 3, drive: 1 }), ...old }], eyes: 3000, pin: fitted(5.6) });
  awake(bot);
  bot.say(1);
  bot.go(1.5);
  near(bot.pulses(), [2000, 1000, null], "driving");
  const before = bot.reports().length;
  bot.say(2);
  bot.until(() => bot.lines().some((line) => line.includes("no order: 400")), 1, "it's refused");
  bot.go(0.3);
  near(bot.pulses(), rest, "still on the refusal");
  bot.go(0.7);
  assert.ok(bot.since(bot.time() - 0.7).every((one) => [null, middle].includes(one.left) && [null, middle].includes(one.right)), "and until a good answer");
  bot.go(2);
  near(bot.pulses(), [2000, 1000, null], "the next good answer is driven on");
  const said = bot.reports().slice(before);
  const last = said.findLastIndex((/** @type {any} */ one) => "live" in one);
  assert.ok(said.length - last > 5 && said.slice(last + 1).every((/** @type {any} */ one) => one.battery === 5.6), JSON.stringify(said.at(-1)));
  assert.equal(bot.lines().filter((line) => line.includes("no order: 400")).length, 1);
  bot.say(1);
  bot.go(0.5);
  assert.ok(!("live" in bot.last()), "not tried again until it restarts");
});

test("marks wiped by something else never make a good pin look dead, and a pin that's really held still does", () => {
  const go = order({ n: 2, drive: 1 });
  const wiped = /** @type {const} */ ({ wipe: 180, whole: false });
  for (const change of /** @type {[string, string][]} */ ([["", ""], ["seen = machine.mem16[EDGES] & OURS", "seen = 0"]])) {
    const bot = robot({ orders: [{ order: still }, { order: go }, { order: go, ...wiped }, { order: go, ...wiped, over: [2, 0] }, { order: go, ...wiped, over: [0, 3] }, { order: go, ...wiped, over: [0, 0] }], eyes: 3000, change });
    awake(bot);
    bot.say(1);
    bot.go(1);
    for (let i = 0; i < 3; i += 1) {
      bot.say(2);
      bot.go(0.4 + i * 0.013);
      const said = reported(bot, 1.2);
      assert.ok(said.length > 2 && said.every((/** @type {any} */ one) => one.live.told.join() === "2000,1000" && !one.live.felt.includes(false)), JSON.stringify(said.map((/** @type {any} */ one) => one.live)));
      assert.ok(said.some((/** @type {any} */ one) => one.live.felt.join() === "true,true"), "the level says so when the marks can't");
      near(bot.pulses(), [2000, 1000, null], "it drives on");
      bot.say(1);
      bot.go(0.3);
    }
    for (const [index, dead] of [[3, 0], [4, 1]]) {
      bot.say(/** @type {number} */ (index));
      bot.go(0.8);
      const said = reported(bot, 1.2);
      assert.ok(said.length > 2 && said.every((/** @type {any} */ one) => one.live.felt[/** @type {number} */ (dead)] === false && one.live.felt[1 - /** @type {number} */ (dead)] !== false), JSON.stringify(said.map((/** @type {any} */ one) => one.live)));
    }
  }
});

test("on a slow link the pins aren't looked at, so an answer that only just comes in time still keeps the wheels turning", () => {
  const go = order({ n: 2, drive: 1 });
  const bot = robot({ orders: [{ order: still }, { order: go }, { order: go, whole: false, wait: 362 }], eyes: 3000, change: ["seen = machine.mem16[EDGES] & OURS", "seen = 0"] });
  awake(bot);
  bot.say(1);
  bot.go(1);
  bot.say(2);
  bot.go(1);
  const from = bot.time();
  const said = reported(bot, 2.5);
  assert.ok(bot.since(from).every((one) => one.left === null || one.left > 1990), "never slowed");
  assert.ok(said.length > 4 && said.every((/** @type {any} */ one) => one.live.felt.join() === "," && one.stopped === null), JSON.stringify(said));
});

test("the back wheel's pin is looked at by its own counter when the marks are wiped", () => {
  const spin = order({ n: 2, wheels: "three", spin: 1 });
  const bot = robot({ orders: [{ order: still }, { order: spin }, { order: spin, over: [0, 0, 2] }], eyes: 3000, change: ["seen = machine.mem16[EDGES] & OURS", "seen = 0"] });
  awake(bot);
  bot.say(1);
  bot.go(1.5);
  const good = reported(bot, 1).map((/** @type {any} */ one) => one.live.felt);
  assert.ok(good.length > 4 && good.every((/** @type {any} */ one) => !one.includes(false)) && good.some((/** @type {any} */ one) => one.join() === "true,true,true"), JSON.stringify(good));
  bot.say(2);
  bot.go(1);
  const held = reported(bot, 1).map((/** @type {any} */ one) => one.live.felt);
  assert.ok(held.length > 4 && held.every((/** @type {any} */ one) => one[2] === false && one[0] !== false && one[1] !== false), JSON.stringify(held));
});

test("GP28 is only read on a robot: a test board's own program may be using it", () => {
  for (const [kind, volts] of /** @type {[string, number | null][]} */ ([["test", null], ["robot", 5.6]])) {
    const bot = robot({ orders: seeing, eyes: 3000, pin: fitted(5.6), kind, change: ["        Pin(PACK, Pin.IN, way)\n", '        print("tried GP28")\n        Pin(PACK, Pin.IN, way)\n'] });
    awake(bot);
    bot.say(1);
    bot.go(1.5);
    assert.deepEqual([bot.last().battery, bot.last().live], [volts, { told: [2000, 1000], felt: [true, true] }], kind);
    assert.equal(bot.lines().includes("tried GP28"), kind === "robot");
  }
});
