// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { mix } from "./drive-shared.js";
import { createBody, flatOut, motor, moved, onCarpet, size, stepped } from "./drive-pretend-body.js";
import { room, things } from "./drive-pretend-room.js";

const examples = JSON.parse(readFileSync(new URL("./drive-examples.json", import.meta.url), "utf8"));
const even = () => 0.5;
/** @param {import("./drive-pretend-body.js").Told["wheels"]} wheels @param {number} drive @param {number} [slide] @param {number} [spin] @param {Partial<import("./drive-pretend-body.js").Told>} [more] */
const told = (wheels, drive, slide = 0, spin = 0, more = {}) => ({ wheels, shares: mix(wheels, drive, slide, spin), trim: [0, 0, 0], flip: [false, false, false], ...more });
/** @param {ReturnType<typeof createBody>} body @param {import("./drive-pretend-body.js").Told} order @param {number} ms */
const run = (body, order, ms) => {
  for (let at = 0; at < ms; at += 10) body.step(10, order);
};
const clean = { x: 0, y: -300, turn: 0 };

test("what the wheels do gives back what was asked, for every example the hub and the Pico share", () => {
  for (const one of examples.mix) {
    const by = moved(one.want);
    const turn = one.wheels === "two" ? Math.max(-1, Math.min(1, one.spin + one.slide)) : one.spin;
    const wants = one.wheels === "two" ? { drive: one.drive, slide: 0, spin: turn } : { drive: one.drive, slide: one.slide, spin: turn };
    const most = Math.max(1, ...(one.wheels === "two" ? [Math.abs(one.drive + turn), Math.abs(one.drive - turn)] : [-60, 60, 180].map((at) => Math.abs(one.slide * Math.cos((at * Math.PI) / 180) - one.drive * Math.sin((at * Math.PI) / 180) + one.spin))));
    for (const way of /** @type {const} */ (["drive", "slide", "spin"])) assert.ok(Math.abs(by[way] * most - wants[way]) < 0.004 * most, `${JSON.stringify(one)}: ${way} is ${by[way]}`);
  }
});

test("flat out it goes about as fast as an FS90R turns a 60 mm wheel, and plus is clockwise", () => {
  assert.ok(Math.abs(flatOut - (110 / 60) * Math.PI * 60) < 1);
  for (const wheels of /** @type {const} */ (["two", "three"])) {
    const body = createBody({ random: even, place: clean });
    run(body, told(wheels, 0), 200);
    run(body, told(wheels, 1), 2000);
    const far = body.at().y - clean.y;
    assert.ok(far > 540 && far < 690, `${wheels}: ${far} mm in 2 seconds`);
    const spun = createBody({ random: even });
    run(spun, told(wheels, 0), 200);
    run(spun, told(wheels, 0, 0, 0.3), 1000);
    assert.ok(spun.at().turn > 45 && spun.at().turn < 90, `${wheels}: ${spun.at().turn} degrees`);
  }
});

test("three wheels slide sideways without turning, and two can't", () => {
  const three = createBody({ random: even });
  run(three, told("three", 0), 200);
  run(three, told("three", 0, 0.6), 1000);
  assert.ok(three.at().x > 120 && Math.abs(three.at().y) < 15, JSON.stringify(three.at()));
  const two = createBody({ random: even });
  run(two, told("two", 0, 0.6), 500);
  assert.ok(Math.abs(two.at().x) < 1 && two.at().turn > 20, "leaning turns it instead");
});

test("it starts slowly on the rug, quicker on wood, and stops within half a second", () => {
  const far = (/** @type {number} */ x, /** @type {number} */ y) => {
    const body = createBody({ random: even, place: { x, y, turn: 0 } });
    run(body, told("two", 0.6), 300);
    return Math.hypot(body.at().x - x, body.at().y - y);
  };
  assert.ok(far(-750, -400) > far(0, -300) * 1.15, `${far(-750, -400)} against ${far(0, -300)}`);
  const stiff = createBody({ random: even });
  run(stiff, told("two", onCarpet.stick * 0.8), 1000);
  assert.deepEqual([stiff.at().x, stiff.at().y], [0, 0], "a push too small to break free of the carpet does nothing");
  const body = createBody({ random: even, place: clean });
  run(body, told("two", 1), 1500);
  let ms = 0;
  while (body.moving()) {
    body.step(10, told("two", 0));
    ms += 10;
  }
  assert.ok(ms <= 400, `${ms} ms`);
});

test("wheels are moved up and down in ramps, never at once", () => {
  const body = createBody({ random: even });
  body.step(10, told("two", 1));
  assert.deepEqual(body.wheels(), [0.04, 0.04]);
  run(body, told("two", 1), 400);
  body.step(10, told("two", 0));
  assert.deepEqual(body.wheels(), [0.9, 0.9]);
});

test("changing the wheels while it's going stops it first", () => {
  const body = createBody({ random: even, place: clean });
  run(body, told("two", 1), 600);
  body.step(10, told("three", 1));
  assert.equal(body.wheels().length, 2, "still the old ones, slowing down");
  assert.ok(Number(body.wheels()[0]) < 1);
  run(body, told("three", 1), 100);
  assert.deepEqual(body.wheels(), [0, 0, 0]);
});

test("trim nudges a wheel that's turning and never moves one that's still, and flip turns the wheel round but not its trim", () => {
  const resting = createBody({ random: even });
  run(resting, told("two", 0.5, 0, 0, { trim: [100, 100, 100] }), 500);
  run(resting, told("two", 0, 0, 0, { trim: [100, 100, 100] }), 400);
  assert.equal(resting.moving(), false);
  assert.ok(motor(0.5, 20, 0) > motor(0.5, 0, 0));
  const far = (/** @type {boolean} */ turned) => {
    const one = createBody({ random: even });
    run(one, told("two", 0.5, 0, 0, { trim: [60, 0, 0], flip: [turned, true, false] }), 600);
    return one.at();
  };
  assert.ok(motor(-0.5, 60, 0) > motor(-0.5, 0, 0));
  assert.ok(far(true).y > -90 && far(true).y < -40 && far(true).turn > 0 && far(true).turn < 180, `backwards, the trimmed wheel the slower: ${JSON.stringify(far(true))}`);
  const body = createBody({ random: even });
  run(body, told("two", 0.5, 0, 0, { flip: [false, true, false] }), 500);
  assert.ok(body.at().turn > 20 && body.at().turn < 180, "one wheel the wrong way round spins it");
});

test("it stops at a wall and a chair's leg, slides along at an angle, and counts a bump once", () => {
  const body = createBody({ random: even, place: { x: -1000, y: -1000, turn: 180 } });
  run(body, told("two", 1), 3000);
  assert.ok(Math.abs(body.at().y - (room.back + size)) < 1, JSON.stringify(body.at()));
  assert.equal(body.touching(), "wall");
  assert.equal(body.bumps(), 1);
  const leg = /** @type {import("./drive-pretend-room.js").Thing} */ (things.find((one) => one.id === "chair-leg-1"));
  const chair = createBody({ random: even, place: { x: leg.x, y: leg.y - 300, turn: 0 } });
  run(chair, told("two", 1), 1200);
  assert.equal(chair.touching(), leg.id);
  assert.ok(Math.hypot(chair.at().x - leg.x, chair.at().y - leg.y) >= size + leg.w / 2 - 0.01);
  const along = createBody({ random: even, place: { x: -1000, y: room.back + size + 5, turn: 110 } });
  run(along, told("two", 0.6), 1500);
  assert.ok(along.at().x > -850, "it still gets along the wall");
});

test("where it thinks it is wanders off slowly, and never to nothing", () => {
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  /** @type {number[]} */
  const off = [];
  for (let go = 0; go < 6; go += 1) {
    const body = createBody({ random, place: { x: 0, y: 0, turn: 0 } });
    for (let lap = 0; lap < 10; lap += 1) {
      run(body, told("two", 0.6), 1500);
      run(body, told("two", -0.6), 1500);
    }
    const [at, thinks] = [body.at(), body.thinks()];
    off.push(Math.hypot(at.x - thinks.x, at.y - thinks.y) + Math.abs(((at.turn - thinks.turn + 540) % 360) - 180) * 5);
  }
  assert.ok(Math.max(...off) < 250 && Math.max(...off) > 5, off.map(Math.round).join(", "));
});

test("a place is moved the way it faces", () => {
  const at = stepped({ x: 0, y: 0, turn: 90 }, { drive: 1, slide: 0, spin: 0 }, 1000);
  assert.deepEqual([Math.round(at.x), Math.round(at.y), at.turn], [345, 0, 90]);
  const side = stepped({ x: 0, y: 0, turn: 90 }, { drive: 0, slide: 1, spin: 0 }, 1000);
  assert.deepEqual([Math.round(side.x), Math.round(side.y)], [0, -345]);
});
