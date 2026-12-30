// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, onDisk } from "./circuits-pico-bench.js";
import { awake, middle, near, order, rest, robot, still, stoodStillBy, whole } from "./drive-robot-rig.js";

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
