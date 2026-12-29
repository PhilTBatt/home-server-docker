// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, onDisk } from "./circuits-pico-bench.js";
import { awake, examples, middle, near, order, pulse, rest, robot, still, stoodStillBy, whole } from "./drive-robot-rig.js";
import { times } from "./drive-shared.js";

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
