// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { limits, times } from "./drive-shared.js";
import { size } from "./drive-pretend-body.js";
import { clearance } from "./drive-pretend-room.js";
import { createRobot, pingMs, stopAt } from "./drive-pretend-robot.js";

const examples = JSON.parse(readFileSync(new URL("./drive-examples.json", import.meta.url), "utf8"));
const good = examples.report[0].body;
/** @typedef {import("./drive-shared.js").Order} Order */
/** @typedef {import("./drive-pretend-room.js").Place} Place */

/** @param {{ place?: Place, random?: () => number }} [more] */
const made = (more = {}) => createRobot({ boot: "51d00c7a", random: () => 0.5, ...more });
let n = 0;
/** @param {Partial<Order>} [more] @returns {Order} */
const order = (more = {}) => ({ v: 1, n: (n += 1), on: true, go: true, drive: 0, slide: 0, spin: 0, top: 100, wheels: "two", trim: [0, 0, 0], flip: [false, false, false], ...more });
/** @param {ReturnType<typeof createRobot>} robot @param {Partial<Order>} more @param {number} ms */
const drive = (robot, more, ms) => {
  for (let at = 0; at < ms; at += 50) {
    robot.obey(order(more));
    robot.run(50);
  }
};

test("what it says has exactly the contract's keys, and only what the contract allows in them", () => {
  const robot = made();
  const first = robot.report();
  assert.deepEqual(Object.keys(first).sort(), Object.keys(good).sort());
  assert.deepEqual([first.n, first.got, first.pretend, first.stopped, first.sweep, first.at], [1, 0, true, null, [], { x: 0, y: 0, turn: 0 }]);
  robot.obey(order({ wheels: "three", drive: 0.6, spin: -0.4, slide: 0.3 }));
  for (let i = 0; i < 60; i += 1) {
    robot.run(180);
    robot.obey(order({ wheels: "three", drive: 0.6, spin: -0.4, slide: 0.3 }));
    const said = robot.report();
    assert.equal(said.n, i + 2);
    assert.equal(said.got, n);
    assert.ok([2, 3].includes(said.wheels.length) && said.wheels.every((one) => one >= -1 && one <= 1 && !Object.is(one, -0)));
    assert.ok(said.sweep.length <= limits.sweepMost && said.sweep.every((one) => Object.keys(one).sort().join() === "a,mm" && Math.abs(one.a) <= 90 && (one.mm === null || (one.mm >= 0 && one.mm <= 5000))));
    assert.ok(said.at !== null && said.at.turn >= 0 && said.at.turn <= 360 && Number.isInteger(said.at.x) && Number.isInteger(said.at.y));
  }
  robot.run(1000);
  for (let i = 0; i < 5; i += 1) {
    robot.obey(order());
    robot.run(1000);
  }
  assert.equal(robot.report().sweep.length, limits.sweepMost, "nine at most, however long the hub took");
});

test("it sweeps seven stops over 90 degrees, there and back, in about half a second", () => {
  const robot = made();
  /** @type {number[]} */
  const angles = [];
  for (let i = 0; i < 13; i += 1) {
    robot.obey(order({ go: false }));
    robot.run(pingMs);
    angles.push(...robot.report().sweep.map((one) => one.a));
  }
  assert.deepEqual(angles, [-45, -30, -15, 0, 15, 30, 45, 30, 15, 0, -15, -30, -45]);
});

test("nothing moves it but a go it's still hearing", () => {
  const robot = made();
  robot.run(500);
  drive(robot, { on: false, drive: 1 }, 500);
  drive(robot, { go: false, drive: 1 }, 500);
  assert.deepEqual([robot.body.at().x, robot.body.at().y], [0, 0]);
  assert.equal(robot.report().stopped, null);
});

test("it stops itself when the hub goes quiet, 400 ms after the last answer, and says so until it hears again", () => {
  const robot = made({ place: { x: 0, y: -400, turn: 0 } });
  drive(robot, { drive: 0.6 }, 1000);
  robot.obey(order({ drive: 0.6 }));
  robot.run(times.robotStopMs);
  assert.equal(robot.report().stopped, null);
  robot.run(20);
  assert.equal(robot.report().stopped, "quiet");
  robot.run(230);
  assert.equal(robot.body.moving(), false, "stopped by 650 ms, ramp and all");
  robot.obey(order({ drive: 0.6 }));
  robot.run(200);
  assert.equal(robot.report().stopped, null);
  assert.equal(robot.body.moving(), true);
});

test("something hard ahead slows it, then stops it with a gap left, and it can still back out and turn", () => {
  const robot = made({ place: { x: -1000, y: -700, turn: 180 } });
  drive(robot, { drive: 0.6 }, 4000);
  const { y } = robot.body.at();
  assert.equal(robot.report().stopped, "near");
  assert.equal(robot.body.bumps(), 0);
  assert.deepEqual(robot.report().wheels, [0, 0]);
  assert.ok(clearance(-1000, y) - size > 90 && clearance(-1000, y) < stopAt + 80, `${clearance(-1000, y)} mm from the wall`);
  drive(robot, { spin: 0.5 }, 300);
  assert.ok(Math.abs(robot.body.at().turn - 180) > 10);
  drive(robot, { drive: -0.6 }, 1000);
  assert.equal(robot.report().stopped, null, "going backwards nothing's in its way");
  assert.ok(robot.body.at().y > y + 100);
});

test("the blanket isn't heard, so it bumps into that", () => {
  const robot = made({ place: { x: -100, y: 1000, turn: 270 } });
  drive(robot, { drive: 0.6 }, 4000);
  assert.equal(robot.body.touching(), "blanket");
});

test("a flat battery and being on its side each stop it and say why, tipped first, until they're put right", () => {
  const robot = made({ place: { x: 0, y: -400, turn: 0 } });
  drive(robot, { drive: 0.5 }, 500);
  robot.break({ low: true });
  drive(robot, { drive: 0.5 }, 500);
  const flat = robot.report();
  assert.deepEqual([flat.stopped, flat.wheels, robot.body.moving()], ["low", [0, 0], false]);
  assert.ok(Number(flat.battery) < 4.5);
  robot.break({ tipped: true });
  drive(robot, { drive: 0.5 }, 700);
  const over = robot.report();
  assert.equal(over.stopped, "tipped");
  assert.ok(over.sweep.every((one) => one.mm === null), "lying down its sensor hears nothing");
  robot.break({ tipped: false, low: false });
  drive(robot, { drive: 0.5 }, 500);
  assert.equal(robot.report().stopped, null);
  assert.equal(robot.body.moving(), true);
});

test("pushing at something for ages never makes a report the hub would refuse", () => {
  const robot = made({ place: { x: -1000, y: -1100, turn: 0 } });
  for (let i = 0; i < 700; i += 1) drive(robot, { drive: -1 }, 500);
  assert.deepEqual([robot.body.touching(), robot.report().at?.y], ["wall", -100000]);
});

test("whatever the trim, it's still when it says it has stopped", () => {
  const robot = made({ place: { x: 0, y: -400, turn: 0 } });
  drive(robot, { drive: 0.6, trim: [100, 100, 100] }, 800);
  robot.run(1000);
  assert.deepEqual([robot.report().stopped, robot.body.moving()], ["quiet", false]);
});

test("the top speed is a share of everything", () => {
  const far = (/** @type {number} */ top) => {
    const robot = made({ place: { x: 0, y: -400, turn: 0 } });
    drive(robot, { drive: 1, top }, 1500);
    return robot.body.at().y + 400;
  };
  assert.ok(far(20) < far(60) * 0.45 && far(60) < far(100) * 0.75, `${far(20)}, ${far(60)}, ${far(100)}`);
});

const route = [[40, 500], [40, 1150], [180, 1780], [40, 1150], [560, 1080], [820, 900], [800, 200], [700, -420], [80, -560], [-640, -380], [-500, -90], [-250, 0], [0, 0]];
test("driven round the room by its own idea of where it is, on either wheels, it comes home near enough, bumps nothing, and stops within half a second", () => {
  for (const wheels of /** @type {const} */ (["two", "three"])) {
    for (let seed = 1; seed <= 6; seed += 1) {
      let dice = seed * 7919;
      const robot = made({ random: () => ((dice = (dice * 16807) % 2147483647) - 1) / 2147483646 });
      let ms = 0;
      for (const [x = 0, y = 0] of route) {
        for (;;) {
          const at = robot.body.thinks();
          const far = Math.hypot(x - at.x, y - at.y);
          if (far < 45) break;
          const off = (((Math.atan2(x - at.x, y - at.y) * 180) / Math.PI - at.turn + 900) % 360) - 180;
          const push = Math.min(1, far / 200 + 0.25);
          const way = (off * Math.PI) / 180;
          robot.obey(order({ wheels, top: 60, ...(wheels === "two" ? { drive: Math.abs(off) > 35 ? 0 : push, spin: Math.max(-0.5, Math.min(0.5, off / 60)) } : { drive: Math.cos(way) * push, slide: Math.sin(way) * push, spin: far > 200 ? Math.max(-0.4, Math.min(0.4, off / 90)) : 0 }) }));
          robot.run(50);
          ms += 50;
          assert.ok(ms < 90_000, `${wheels}, ${seed}: stuck going to ${x}, ${y}`);
        }
      }
      let after = 0;
      while (robot.body.moving()) {
        robot.obey(order({ wheels, go: false }));
        robot.run(10);
        after += 10;
      }
      const { x, y } = robot.body.at();
      assert.ok(Math.hypot(x, y) < 300, `${wheels}, ${seed}: ${Math.round(Math.hypot(x, y))} mm from where it started`);
      assert.equal(robot.body.bumps(), 0, `${wheels}, ${seed}`);
      assert.ok(robot.body.gone() > 6000);
      assert.ok(after <= 500, `${after} ms`);
    }
  }
});
