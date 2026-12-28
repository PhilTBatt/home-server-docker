// @ts-check
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const folder = mkdtempSync(join(tmpdir(), "robots-physics-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const built = await build({ stdin: { contents: 'export * as world from "./src/physics/world.ts"; export * as goals from "./src/robots/goals.ts"; export * as brain from "./src/robots/brain.ts"; export * as model from "./src/robots/model.ts"; export * as evolve from "./src/robots/evolve.ts"; export * as challenges from "./src/robots/challenges.ts"; export * as parts from "./src/robots/parts.ts"; export { starters } from "./src/robots/starters.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
writeFileSync(join(folder, "core.mjs"), built.outputFiles[0].text);
const { world, goals, brain, model, evolve, challenges, parts, starters } = await import(pathToFileURL(join(folder, "core.mjs")).href);
await world.ready();

/** @param {any} value */
const copy = (value) => JSON.parse(JSON.stringify(value));
const far = goals.goalOf("far");
/** @param {any} robot @param {any} [goal] @param {any} [watch] */
const run = (robot, goal = far, watch = {}) => {
  const sim = world.createSim(robot, goal.scene);
  try {
    return goals.evaluate(sim, brain.driveOf(robot), goal, watch);
  } finally {
    sim.free();
  }
};
/** @param {any} robot @param {number[]} mids */
const driven = (robot, mids) => ({ ...copy(robot), brain: { kind: "pattern", hz: 1, waves: mids.map((mid) => ({ amp: 0, phase: 0, mid })) } });

test("every starter stands still on its own with a still brain, and nothing breaks", () => {
  for (const starter of starters) {
    const seen = run(starter.robot, { ...far, seconds: 2 });
    assert.deepEqual([seen.broke, seen.fell], [false, null], starter.id);
    assert.ok(Math.abs(seen.distance) < 0.02 && seen.upright === 1, `${starter.id} drifted ${seen.distance}`);
  }
});

test("the same robot run twice gives exactly the same answer", () => {
  const robot = driven(starters[0].robot, [0.3, -0.5, 0.1, 0.4, -0.2, 0.6, 0, -0.3]);
  robot.brain.waves.forEach((/** @type {any} */ wave, /** @type {number} */ at) => ((wave.amp = 0.4), (wave.phase = at)));
  const one = run(robot);
  assert.deepEqual(run(robot), one);
  assert.notEqual(one.distance, 0);
});

test("a wheel on a turning servo goes no faster than the datasheet's speed allows, forwards and back", () => {
  const top = parts.motors.fs90r.speed * 0.03;
  const forward = run(driven(starters[1].robot, [1, 1]), { ...far, seconds: 4 });
  assert.ok(Math.abs(forward.distance) > top * 4 * 0.6 && Math.abs(forward.distance) < top * 4 * 1.02, `went ${forward.distance} m where full speed for 4 s is ${top * 4} m`);
  const back = run(driven(starters[1].robot, [-1, -1]), { ...far, seconds: 4 });
  assert.ok(forward.distance > 0 && back.distance < 0 && Math.abs(back.distance) > top * 4 * 0.6, "full ahead goes forwards");
  const half = run(driven(starters[1].robot, [0.5, 0.5]), { ...far, seconds: 4 });
  assert.ok(Math.abs(half.distance) < Math.abs(forward.distance) * 0.65);
});

test("a servo moves no faster than its datasheet speed and pushes no harder than its stall torque", () => {
  const arm = copy(starters[3].robot);
  arm.parts = arm.parts.filter((/** @type {any} */ part) => part.id !== "ball");
  arm.joints = arm.joints.filter((/** @type {any} */ joint) => joint.id !== "jball");
  const sim = world.createSim(arm, far.scene);
  const pose = [];
  const tipAngle = () => {
    pose.length = 0;
    sim.pose(pose);
    const upper = arm.parts.findIndex((/** @type {any} */ part) => part.id === "upper");
    const [x, y, z, w] = pose.slice(upper * 7 + 3, upper * 7 + 7).map((/** @type {number} */ v) => v / 10000);
    return 2 * Math.atan2(Math.hypot(x, y, z), w);
  };
  for (let step = 0; step < 6; step += 1) sim.step([0, 1, 0]);
  const moved = tipAngle();
  sim.free();
  const most = parts.motors.sg90.speed * (6 / 120);
  assert.ok(moved > most * 0.3 && moved <= most * 1.05, `turned ${moved} rad in 6 steps, where the servo's top speed allows ${most}`);
});

test("a servo holds what its datasheet's stall torque allows at arm's length and gives way past it, whatever the reach", () => {
  const limit = parts.motors.sg90.torque;
  /** @param {number} share @param {number} reach */
  const sag = (share, reach) => {
    const grams = Math.round(((share * limit) / (9.81 * (reach / 1000))) * 10000) / 10;
    const rig = { v: 1, parts: [{ id: "body", kind: "plate", at: [0, 0, 0], size: [200, 20, 200], axis: "y", grams: 3000, ref: null }, { id: "post", kind: "beam", at: [0, 60, 0], size: [20, 100, 20], axis: "y", grams: 50, ref: null }, { id: "arm", kind: "beam", at: [10 + reach / 2, 100, 0], size: [reach, 10, 10], axis: "x", grams: 2, ref: null }, { id: "tip", kind: "weight", at: [10 + reach, 100, 0], size: [10, 10, 10], axis: "y", grams, ref: null }], joints: [{ id: "j0", a: "body", b: "post", at: [0, 10, 0], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 }, { id: "j1", a: "post", b: "arm", at: [10, 100, 0], axis: "z", kind: "servo", motor: "sg90", min: -90, max: 90 }, { id: "j2", a: "arm", b: "tip", at: [10 + reach, 100, 0], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 }], brain: { kind: "pattern", hz: 1, waves: [{ amp: 0, phase: 0, mid: 0 }] } };
    assert.equal(model.readRobot(copy(rig)).problem, undefined);
    const sim = world.createSim(rig, far.scene);
    const pose = [];
    for (let step = 0; step < 360; step += 1) sim.step([0]);
    sim.pose(pose);
    const stalled = sim.state().stalled / 360;
    sim.free();
    return { degrees: (-2 * Math.atan2(pose[14 + 5], pose[14 + 6]) * 180) / Math.PI, stalled };
  };
  for (const reach of [40, 100]) {
    const light = sag(0.6, reach);
    const over = sag(1.2, reach);
    assert.ok(light.degrees < 5 && light.stalled < 0.1, `0.6 of the datasheet's stall torque at ${reach} mm is held: it sagged ${light.degrees} degrees`);
    assert.ok(over.degrees > 15 && over.stalled > 0.5, `1.2 times the datasheet's stall torque at ${reach} mm is not: it sagged only ${over.degrees} degrees`);
  }
  assert.equal(world.servoShare, 0.7, "a servo is set to 70% of its stall torque, because a held joint here can take up to about half as much again as it's set to");
});

test("sensors read what's there: tilt when it leans, touch when it's on the floor, distance to a wall", () => {
  const robot = copy(starters[1].robot);
  robot.parts.push({ id: "tilt1", kind: "tilt", at: [0, 26, 0], size: [21, 3, 16], axis: "y", grams: null, ref: null }, { id: "eye", kind: "distance", at: [55, 10, 0], size: [20, 15, 45], axis: "y", grams: null, ref: null }, { id: "toe", kind: "touch", at: [-36, -37, 0], size: [13, 4, 6], axis: "y", grams: null, ref: null }, { id: "top", kind: "touch", at: [-30, 30, 0], size: [13, 6, 6], axis: "y", grams: null, ref: null });
  robot.joints.push({ id: "jt", a: "pico", b: "tilt1", at: [0, 25, 0], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 }, { id: "je", a: "body", b: "eye", at: [45, 3, 0], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 }, { id: "jo", a: "skid", b: "toe", at: [-36, -35, 0], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 }, { id: "jp", a: "pico", b: "top", at: [-30, 25, 0], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 });
  assert.equal(model.readRobot(copy(robot)).problem, undefined);
  const wall = { ...far.scene, blocks: [{ at: [300, 200, 0], size: [20, 400, 2000] }] };
  const sim = world.createSim(robot, wall);
  const senses = [];
  for (let step = 0; step < 120; step += 1) sim.step([0, 0]);
  sim.senses(senses);
  assert.equal(senses.length, 5);
  assert.ok(Math.abs(senses[0]) < 0.08 && Math.abs(senses[1]) < 0.03, `nearly level: ${senses[0]}, ${senses[1]}`);
  assert.ok(Math.abs(senses[2] * 4 - 0.235) < 0.02, `the wall is about 0.235 m from the sensor, read as ${senses[2] * 4}`);
  assert.deepEqual([senses[3], senses[4]], [1, 0], "the toe is on the floor and the one on top isn't");
  sim.free();
  const open = world.createSim(robot, far.scene);
  open.step([0, 0]);
  open.senses(senses);
  assert.equal(senses[2], 1, "nothing within 4 m reads as far as it can see");
  open.free();
  const tipped = copy(robot);
  tipped.parts.find((/** @type {any} */ part) => part.id === "skid").size = [10, 12, 10];
  tipped.parts.find((/** @type {any} */ part) => part.id === "skid").at = [-36, -9, 0];
  tipped.joints = tipped.joints.filter((/** @type {any} */ joint) => joint.id !== "jo");
  tipped.parts = tipped.parts.filter((/** @type {any} */ part) => part.id !== "toe");
  const lean = world.createSim(tipped, far.scene);
  for (let step = 0; step < 120; step += 1) lean.step([0, 0]);
  lean.senses(senses);
  lean.free();
  assert.ok(senses[0] > 0.1, `with a short skid its nose points up, and the tilt sensor says so: ${senses[0]}`);
});

test("goals score what they say: a shove knocks a tall thing over, a load is carried, stairs are climbed by height", () => {
  const tall = { v: 1, parts: [{ id: "body", kind: "plate", at: [0, 0, 0], size: [20, 200, 20], axis: "y", grams: 60, ref: null }], joints: [], brain: { kind: "pattern", hz: 1, waves: [] } };
  const pushed = run(tall, goals.goalOf("push"));
  assert.ok(pushed.fell !== null && pushed.fell.t > 1.5 && pushed.fell.t < 6, "a post survives until a shove is hard enough");
  assert.ok(["left", "right", "forward", "back"].includes(pushed.fell.way));
  assert.ok(pushed.score < 7);
  const flat = { v: 1, parts: [{ id: "body", kind: "plate", at: [0, 0, 0], size: [200, 10, 200], axis: "y", grams: 300, ref: null }], joints: [], brain: { kind: "pattern", hz: 1, waves: [] } };
  const stood = run(flat, goals.goalOf("push"));
  assert.deepEqual([stood.fell, stood.score > 10], [null, true]);
  assert.equal(goals.groundAt(goals.goalOf("step").scene, 200, 0), 4);
  assert.equal(goals.groundAt(goals.goalOf("step").scene, 290, 0), 10);
  assert.equal(goals.groundAt(goals.goalOf("step").scene, 100, 0), 0);
  assert.deepEqual(goals.goals.map((/** @type {any} */ goal) => goal.id), ["far", "fast", "step", "push", "turn", "carry", "energy", "explore"]);
  const seen = { distance: 1.2, side: 0.1, climbed: 0, upright: 0.5, fell: null, energy: 2, stalled: 0, crossed: 4, reached: 0.5, seconds: 6, broke: false };
  assert.deepEqual([far.score(seen), goals.goalOf("fast").score(seen), goals.goalOf("turn").score(seen), goals.goalOf("energy").score(seen)].map((/** @type {number} */ value) => Math.round(value * 1000) / 1000), [0.57, 0.125, 0.25, 0.3]);
  assert.equal(Math.round(far.score({ ...seen, fell: { t: 1, way: "left", tilt: 80 } }) * 1000) / 1000, 0.07, "falling costs half a metre");
});

test("evolution with the real physics makes the four-legger walk further than it started, and its best ancestor replays to its score", { timeout: 120000 }, () => {
  const base = starters[0].robot;
  let state = evolve.begin(base, { ...evolve.defaults, size: 8 }, 2);
  for (let gen = 0; gen < 8; gen += 1) state = evolve.generation(state, base, (/** @type {any} */ robot) => run(robot));
  const best = evolve.bestNode(state);
  assert.ok(best.score > 0.25, `best after 8 generations was ${best.score} m`);
  assert.ok(best.score > state.nodes[0].score);
  const frames = { every: 6, parts: 0, data: [] };
  const again = run(evolve.robotFor(base, state.settings, best.genome), far, { frames });
  assert.equal(Math.round(again.score * 10000) / 10000, best.score);
  assert.deepEqual([frames.parts, frames.data.length], [base.parts.length, 120 * base.parts.length * 7]);
});

test("challenges: a thrown ball is measured where it lands, the arm has to stay put, and holding 5 kg needs something that doesn't sag", { timeout: 60000 }, () => {
  const arm = starters[3].robot;
  const make = (/** @type {any} */ robot) => (/** @type {any} */ scene) => world.createSim(robot, scene);
  const still = challenges.attempt(make(arm), brain.driveOf(arm), arm, challenges.challengeOf("throw"));
  assert.deepEqual(still, { score: 0, why: null, facts: "The ball never left." });
  const fling = { ...copy(arm), brain: { kind: "pattern", hz: 1, waves: [{ amp: 0, phase: 0, mid: 0 }, { amp: 1, phase: 0, mid: 0 }, { amp: 1, phase: 0, mid: 0 }] } };
  const thrown = challenges.attempt(make(fling), brain.driveOf(fling), fling, challenges.challengeOf("throw"));
  assert.ok(thrown.score !== null && thrown.score > 0.05 && thrown.score < 2, `threw it ${thrown.score} m`);
  assert.equal(challenges.attempt(make(starters[0].robot), brain.driveOf(starters[0].robot), starters[0].robot, challenges.challengeOf("throw")).why, "It needs a ball resting on it: add one from a part's top.");
  const legs = challenges.attempt(make(starters[0].robot), brain.driveOf(starters[0].robot), starters[0].robot, challenges.challengeOf("hold"));
  assert.equal(legs.score, null, "SG90 legs can't hold 5 kg");
  assert.match(legs.why, /sagged|went over|low end/);
  const table = { v: 1, parts: [{ id: "body", kind: "plate", at: [0, 0, 0], size: [80, 8, 80], axis: "y", grams: null, ref: null }], joints: [], brain: { kind: "pattern", hz: 1, waves: [] } };
  for (const [name, x, z] of [["a", 30, 30], ["b", 30, -30], ["c", -30, 30], ["d", -30, -30]]) {
    table.parts.push({ id: `leg${name}`, kind: "beam", at: [x, -24, z], size: [14, 40, 14], axis: "y", grams: null, ref: null });
    table.joints.push({ id: `j${name}`, a: "body", b: `leg${name}`, at: [x, -4, z], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 });
  }
  const held = challenges.attempt(make(table), brain.still, table, challenges.challengeOf("hold"));
  assert.equal(held.score, model.plasticGrams(table));
  assert.equal(challenges.beats(challenges.challengeOf("hold"), 20, 30), true, "less plastic wins");
  const walk = challenges.attempt(make(starters[1].robot), brain.driveOf(driven(starters[1].robot, [1, 1])), starters[1].robot, challenges.challengeOf("sprint"));
  assert.ok(walk.score !== null && walk.score > 2.5 && walk.score < 6, `a metre took ${walk.score} s`);
  assert.equal(challenges.attempt(make(starters[1].robot), brain.still, starters[1].robot, challenges.challengeOf("sprint")).score, null);
  assert.equal(challenges.gapFloor().length, challenges.gapWidths.length + 1);
});

/** @param {any} robot @param {string} id @param {(t: number) => number[]} commands */
const attempted = (robot, id, commands) => challenges.attempt((/** @type {any} */ scene) => world.createSim(robot, scene), (/** @type {number} */ t, /** @type {number[]} */ _senses, /** @type {number[]} */ out) => commands(t).forEach((value, at) => (out[at] = value)), robot, challenges.challengeOf(id));

test("a metre is judged up to the line: what happens after it costs no joules and can't undo it", { timeout: 60000 }, () => {
  const wheels = starters[1].robot;
  const stopped = attempted(wheels, "thrift", (t) => (t < 3.05 ? [1, 1] : [0, 0]));
  const onwards = attempted(wheels, "thrift", () => [1, 1]);
  assert.ok(stopped.score !== null && onwards.score === stopped.score, `${onwards.score} J going on, ${stopped.score} J stopping there`);
  assert.match(onwards.facts, /^It took 3\.\d s; the joules stop at the line\.$/);
  const seen = { crossed: false };
  const tumbling = (/** @type {any} */ scene) => {
    const sim = world.createSim(wheels, scene);
    return { ...sim, state: () => {
      const now = sim.state();
      const after = seen.crossed && now.x > 1.02;
      seen.crossed ||= now.x >= 1;
      return after ? { ...now, up: -1 } : now;
    } };
  };
  for (const id of ["sprint", "thrift"]) {
    seen.crossed = false;
    const got = challenges.attempt(tumbling, brain.driveOf(driven(wheels, [1, 1])), wheels, challenges.challengeOf(id));
    assert.ok(got.score !== null, `${id}: falling over past the line doesn't undo it: ${got.why}`);
  }
  assert.match(attempted(wheels, "sprint", () => [0.1, 0.1]).why, /^It didn't cross the line upright: it got 0\.\d\d m\.$/);
});

test("the highest step is the one it's standing on at the end, not one it got to and came back down from", () => {
  const scene = challenges.challengeOf("step").scene;
  /** @param {{ x: number, up: number }[]} places */
  const climber = (places) => {
    let step = 0;
    const last = places.length - 1;
    const now = () => places[Math.min(last, Math.floor(step / 60))];
    return challenges.attempt(() => ({ dt: 1 / 60, motors: 2, step: () => (step += 1), senses: () => undefined, pose: () => undefined, free: () => undefined, state: () => ({ x: now().x, y: 0.05, z: 0, up: now().up, pitch: 0, roll: 0, energy: 0, stalled: 0 }) }), brain.still, starters[1].robot, challenges.challengeOf("step")).score;
  };
  const top = goals.groundAt(scene, 450, 0);
  assert.equal(top, 18);
  assert.equal(climber([{ x: 0, up: 1 }, { x: 0.2, up: 1 }, { x: 0.45, up: 1 }]), top);
  assert.equal(climber([{ x: 0, up: 1 }, { x: 0.45, up: 1 }, { x: 0.2, up: 1 }]), 4, "back down to the first");
  assert.equal(climber([{ x: 0, up: 1 }, { x: 0.45, up: 1 }, { x: 0.45, up: 0.1 }]), 0, "on its side at the end");
  assert.equal(climber([{ x: 0, up: 0.2 }, { x: 0, up: 0.2 }, { x: 0, up: 0.2 }, { x: 0, up: 0.2 }, { x: 0.45, up: 1 }]), top, "it's how it ends that counts");
});

test("if the physics engine doesn't start it's tried again the next time it's asked for, not given up on", async () => {
  const stub = 'let tries = 0; export default { init: async () => { tries += 1; if (tries === 1) throw new Error("no signal"); }, tries: () => tries };';
  const small = await build({ stdin: { contents: 'export { ready } from "./src/physics/world.ts"; export { default as engine } from "@dimforge/rapier3d-compat";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", plugins: [{ name: "stub", setup: (one) => (one.onResolve({ filter: /^@dimforge/ }, () => ({ path: "engine", namespace: "stub" })), one.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: stub, loader: "js" }))) }] });
  const { ready, engine } = await import(`data:text/javascript;base64,${Buffer.from(small.outputFiles[0].text).toString("base64")}`);
  await assert.rejects(ready(), /no signal/);
  await ready();
  await ready();
  assert.equal(engine.tries(), 2, "and only started once when it works");
});
