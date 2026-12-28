// @ts-check
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { manifold } from "./forge-rig.js";

const folder = mkdtempSync(join(tmpdir(), "robots-printed-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const contents = `export * as model from "./src/robots/model.ts"; export * as goals from "./src/robots/goals.ts"; export * as steer from "./src/robots/steer.ts"; export * as gait from "./src/robots/gait.ts"; export * as parts from "./src/robots/parts.ts"; export { starters } from "./src/robots/starters.ts";
export * as world from "./src/physics/world.ts"; export * as rolling from "./src/physics/rolling.ts"; export * as forge from "./src/forge/engine.ts"; export { rover } from "./src/forge/rover.ts"; export * as body from "./src/forge/rover-body.ts"; export * as wheel from "./src/forge/rover-wheel.ts";`;
const built = await build({ stdin: { contents, resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact" });
writeFileSync(join(folder, "printed.mjs"), built.outputFiles[0].text);
const { model, goals, steer, gait, parts, starters, world, rolling, forge, rover, body, wheel } = await import(pathToFileURL(join(folder, "printed.mjs")).href);
await world.ready();

const printed = starters.find((/** @type {any} */ one) => one.id === "printed-rover").robot;
const near = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ by, /** @type {string} */ why) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a} against ${b}`);
const floorAt = 1 - wheel.wheel.r;

/** @param {number} ahead @param {number} side @param {number} turn */
const mixed = (ahead, side, turn) =>
  steer.omnisFrom(
    model.motorJoints(printed).map((/** @type {any} */ joint) => {
      const out = model.outOf(printed, joint);
      return [-out[2], out[0]];
    }),
    ahead,
    side,
    turn,
  );

test("the Robotics studio's printed rover is the one the Design studio prints: same wheels, same places, same outline, about the same weight", async () => {
  const engine = forge.createEngine(await manifold());
  const drawn = engine.build(rover());
  const of = (/** @type {string} */ id) => {
    const one = drawn.parts.find((/** @type {any} */ each) => each.id === id);
    return { from: [one.min[0], one.min[2] + floorAt, -one.max[1]], to: [one.max[0], one.max[2] + floorAt, -one.min[1]] };
  };
  const mine = (/** @type {string[]} */ ids) => {
    const found = printed.parts.filter((/** @type {any} */ one) => ids.includes(one.id));
    assert.equal(found.length, ids.length);
    return { from: [0, 1, 2].map((k) => Math.min(...found.map((/** @type {any} */ one) => one.at[k] - one.size[k] / 2))), to: [0, 1, 2].map((k) => Math.max(...found.map((/** @type {any} */ one) => one.at[k] + one.size[k] / 2))) };
  };
  for (const [ids, id] of /** @type {[string[], string][]} */ ([[["body", "nose", "sideleft", "sideright"], "body"], [["top"], "top"], [["roof"], "roof"], [["hood"], "hood"], [["phone"], "phone"], [["battery"], "motor-cells"], [["usbcells"], "pico-cells"]])) {
    const [a, b] = [mine(ids), of(id)];
    near(a.from[1], b.from[1], 6, `the bottom of the ${id}`);
    near(a.to[1], b.to[1], 6, `the top of the ${id}`);
    for (const k of [0, 2]) {
      assert.ok(a.from[k] > b.from[k] - 6 && a.to[k] < b.to[k] + 6, `the ${id} stays inside the drawn one, way ${k}`);
      assert.ok(a.to[k] - a.from[k] > (b.to[k] - b.from[k]) * (id === "phone" ? 0.3 : 0.45), `the ${id} is about as big, way ${k}`);
    }
  }
  drawn.free();
  const wheels = printed.parts.filter((/** @type {any} */ one) => one.kind === "omni");
  assert.equal(wheels.length, 3);
  for (const one of wheels) {
    near(Math.hypot(one.at[0], one.at[2]), body.middle, 0.1, "from the middle");
    assert.deepEqual(one.size, [wheel.wheelWide, wheel.wheel.r * 2, wheel.wheel.r * 2]);
    near(one.at[1] - one.size[1] / 2, floorAt, 0.01, "on the floor");
  }
  assert.deepEqual(wheels.map((/** @type {any} */ one) => (Math.round((Math.atan2(-one.at[2], one.at[0]) * 180) / Math.PI) + 360) % 360), [body.facing.left, body.facing.right + 360, body.facing.back]);
  near(model.totalGrams(printed), 980, 60, "it weighs about what the prints and parts add up to");
  assert.equal(rolling.rollsOnly(printed), true, "so it gets the quick sum in rooms and can learn to explore");
});

test("it goes ahead, sideways and round, and stays on its wheels when it stops dead from flat out, in the full physics", () => {
  const top = parts.motors.fs90r.speed * (wheel.wheel.r / 1000);
  for (const [ahead, side] of [[1, 0], [-1, 0], [0, 1], [0.7, 0.7]]) {
    const sim = world.createSim(printed, goals.flat);
    const from = sim.state();
    for (let step = 0; step < Math.round(1.5 / sim.dt); step += 1) sim.step(mixed(ahead, side, 0));
    const gone = sim.state();
    const far = Math.hypot(gone.x - from.x, gone.z - from.z);
    assert.ok(far > 0.35 && far < 1.5 * top * 1.16, `${ahead}, ${side} went ${far} m`);
    let lowest = gone.up;
    for (let step = 0; step < Math.round(1 / sim.dt); step += 1) {
      sim.step([0, 0, 0]);
      lowest = Math.min(lowest, sim.state().up);
    }
    assert.ok(lowest > 0.98, `stopping from ${ahead}, ${side} it leant to ${lowest}`);
    const at = sim.state();
    sim.step([0, 0, 0]);
    assert.ok(Math.hypot(sim.state().x - at.x, sim.state().z - at.z) < 0.001, "and it's still");
    sim.free();
  }
  const sim = world.createSim(printed, goals.flat);
  const heading = () => {
    /** @type {number[]} */
    const pose = [];
    sim.pose(pose);
    return gait.headingOf(pose);
  };
  let turned = 0;
  let was = heading();
  for (let step = 0; step < Math.round(1.5 / sim.dt); step += 1) {
    sim.step([0.6, 0.6, 0.6]);
    const now = heading();
    turned += Math.atan2(Math.sin(now - was), Math.cos(now - was));
    was = now;
  }
  assert.ok(turned > 1.5, `round on the spot: ${turned}`);
  sim.free();
});
