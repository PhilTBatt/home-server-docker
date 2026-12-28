// @ts-check
import assert from "node:assert/strict";
import { bundledText, manifold, source } from "./forge-rig.js";

export const { model, engine: made, checking, running, exporting, wheel, motors, body, rover, shelf } = await bundledText(`
export * as model from "./src/forge/model.ts";
export * as engine from "./src/forge/engine.ts";
export * as checking from "./src/forge/checking.ts";
export * as running from "./src/forge/running.ts";
export * as exporting from "./src/forge/export.ts";
export * as wheel from "./src/forge/rover-wheel.ts";
export * as motors from "./src/forge/rover-motors.ts";
export * as body from "./src/forge/rover-body.ts";
export * as rover from "./src/forge/rover.ts";
export * as shelf from "./src/forge/shelf.ts";
`);
export const wasm = await manifold();
export const engine = made.createEngine(wasm);
const { join, ring, cyl, at } = wheel;
export const python = (/** @type {string} */ name) => source(`circuits/boards/${name}`);
export const rad = (/** @type {number} */ degrees) => (degrees * Math.PI) / 180;
const cache = new Map();

/** @param {string} id @param {any} shape @param {number[]} [place] @param {number[]} [turn] */
export const part = (id, shape, place = [0, 0, 0], turn = [0, 0, 0]) => ({ id, name: id, colour: "grey", at: place, turn, shape, does: "" });
/** @param {any} shape @param {number[]} place @param {number[]} turn */
export const placed = (shape, place, turn) => ({ ...join(shape), at: place, turn });

/** @param {Record<string, number>} [sizes] */
export function wheelParts(sizes = {}) {
  const row = (/** @type {number} */ phase, /** @type {number} */ up) => ring(placed(placed(wheel.roller(), [0, wheel.wheel.long / 2, 0], [90, 0, 0]), [wheel.pinAt, 0, up], [0, 0, 0]), 6, phase);
  const pins = (/** @type {number} */ phase, /** @type {number} */ up) => ring(cyl("axle/2", wheel.wheel.pin, [wheel.pinAt, wheel.wheel.pin / 2, up], [90, 0, 0]), 6, phase);
  const { half, cap } = wheel.wheel;
  return {
    "half-out": placed(wheel.half(), [0, 0, 0], [0, 0, 0]),
    "half-in": placed(wheel.half(), [0, 0, 0], [180, 0, 30]),
    "wheel-cap": placed(wheel.cap(), [0, 0, half + cap], [180, 0, 0]),
    "motor-cap": placed(motors.motorCap(), [0, 0, -half], [180, 0, 30]),
    "row-out": row(0, half),
    "row-in": row(30, -half),
    pins: join(pins(0, half), pins(30, -half)),
    ...sizes,
  };
}

/** @param {any[]} parts @param {Record<string, number>} [sizes] @param {number} [gap] */
export function design(parts, sizes = {}, gap = rover.roverGap) {
  const all = { ...rover.roverSizes, ...sizes };
  return { ...model.emptyDesign(), gap, sizes: Object.entries(all).map(([name, value]) => ({ name, value })), parts };
}

/** @param {number} motor @param {Record<string, number>} [sizes] */
export function together(motor, sizes = {}) {
  const panel = (/** @type {number} */ turn) => body.onSlope(turn, body.lobe.foot, 48, body.lobeLean);
  const parts = [
    part("body", body.tub()),
    part("deck", body.deck()),
    part("top", body.shell()),
    part("roof", body.roof()),
    part("hood", body.hood()),
    part("side-left", body.sidePanel(), panel(120).at, panel(120).turn),
    part("side-right", body.sidePanel(), panel(-120).at, panel(-120).turn),
    part("battery-door", body.batteryDoor()),
    part("phone-holder", body.holder(), body.leaning.at, body.leaning.turn),
    part("phone", body.phone(), body.leaning.at, body.leaning.turn),
    part("sensor-head", body.sensorHead(), [body.sensor.x, 0, body.sensor.under]),
    part("sensor", body.sensorBoard(), [body.sensor.x, 0, body.sensor.under]),
    part("small-servo", body.sweepServo()),
    part("motor-cells", { kind: "box", size: [63, 58, 16] }, [-2, 0, body.low]),
    part("breadboard", { kind: "box", size: [55, 82.6, 9.3] }, [body.shelved.breadboard, 0, body.deckAt + 3]),
    part("pico-cells", { kind: "box", size: [47, 68, 17] }, [body.shelved.cells, 0, body.deckAt + 3]),
  ];
  for (const which of ["left", "right", "back"]) {
    const far = (/** @type {number} */ out) => rover.sideOf(which, out);
    const { spin } = far(0);
    parts.push(part(`motor-${which}`, { ...join(motors.motorBody()), turn: [0, 0, spin] }, far(motors.seat.in).place, far(0).turn));
    parts.push(part(`plate-${which}`, { ...join(at(motors.motorPlate(), [0, 0, 0], [180, 0, 0])), turn: [0, 0, spin] }, far(motors.seat.out).place, far(0).turn));
    for (const [id, shape] of Object.entries(wheelParts())) parts.push(part(`${id}-${which}`, { ...join(shape), turn: [0, 0, spin - 30] }, far(body.middle).place, far(0).turn));
  }
  return design(parts, { motor, ...sizes });
}

/** @param {any} one @param {any} other */
export function shared(one, other) {
  for (let k = 0; k < 3; k += 1) if (one.min[k] > other.max[k] || one.max[k] < other.min[k]) return 0;
  const both = one.world.intersect(other.world);
  const volume = both.isEmpty() ? 0 : both.volume();
  both.delete();
  return volume;
}

/** @param {number} motor @param {Record<string, number>} [sizes] */
export function builtWith(motor, sizes = {}) {
  const key = JSON.stringify([motor, sizes]);
  if (!cache.has(key)) {
    const built = engine.build(together(motor, sizes));
    assert.deepEqual(built.problems, []);
    cache.set(key, built);
  }
  return cache.get(key);
}

/** @param {any} built @param {string} id */
export const partOf = (built, id) => {
  const found = built.parts.find((/** @type {any} */ one) => one.id === id);
  assert.ok(found, id);
  return found;
};
