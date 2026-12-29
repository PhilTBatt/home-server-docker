// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { awake, bare, divider, fitted, middle, near, order, packOff, rest, robot, still, stoodStillBy, whole } from "./drive-robot-rig.js";
import { times } from "./drive-shared.js";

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
