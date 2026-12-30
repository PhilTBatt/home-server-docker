// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { awake, middle, near, order, pulse, rest, robot, still } from "./drive-robot-rig.js";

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
  const pings = bot.since(from).filter((one, i, all) => i > 0 && one.pings > /** @type {import("./drive-robot-rig.js").Seen} */ (all[i - 1]).pings).map((one) => one.t);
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
