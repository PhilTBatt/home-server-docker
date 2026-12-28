// @ts-check
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const folder = mkdtempSync(join(tmpdir(), "robots-rooms-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const names = ["model", "goals", "brain", "evolve", "rooms", "parts", "controls", "steer", "pins", "real", "store", "shape", "view3d", "gait"];
const contents = `${names.map((name) => `export * as ${name} from "./src/robots/${name}.ts";`).join("\n")}
export * as world from "./src/physics/world.ts"; export * as rolling from "./src/physics/rolling.ts"; export * as story from "./src/robots/wall/story.ts"; export * as house from "./src/robots/wall/house.ts"; export * as tab from "./src/robots/ui/evolve-tab.tsx"; export { starters } from "./src/robots/starters.ts";`;
const built = await build({ stdin: { contents, resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact" });
writeFileSync(join(folder, "rooms.mjs"), built.outputFiles[0].text);
const { model, goals, brain, evolve, rooms, parts, controls, steer, pins, real, store, shape, view3d, gait, world, rolling, story, house, tab, starters } = await import(pathToFileURL(join(folder, "rooms.mjs")).href);
await world.ready();

/** @param {any} value */
const copy = (value) => JSON.parse(JSON.stringify(value));
const rover = starters.find((/** @type {any} */ one) => one.id === "omni-rover").robot;
const explore = goals.goalOf("explore");
const settings = { ...evolve.defaults, goal: "explore", kind: "net", hidden: 6, seed: 2 };
const empty = rooms.sceneOf({ name: "Empty", start: [600, 900], things: [] });
const near = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ by, /** @type {string} */ why = "") => assert.ok(Math.abs(a - b) <= by, `${why} ${a} against ${b}`);
const joints = model.motorJoints(rover).map((/** @type {any} */ one) => one.id);

/** @param {any} sim @param {number[]} commands @param {number} seconds */
function driven(sim, commands, seconds) {
  const from = sim.state();
  let turned = 0;
  let was = headingOf(sim);
  for (let step = 0; step < Math.round(seconds / sim.dt); step += 1) {
    sim.step(commands);
    const now = headingOf(sim);
    turned += Math.atan2(Math.sin(now - was), Math.cos(now - was));
    was = now;
  }
  const to = sim.state();
  return { x: to.x - from.x, z: to.z - from.z, turned, up: to.up };
}

/** @param {any} sim */
function headingOf(sim) {
  /** @type {number[]} */
  const pose = [];
  sim.pose(pose);
  return gait.headingOf(pose);
}

/** @param {number} ahead @param {number} side @param {number} turn */
const mixed = (ahead, side, turn) => {
  const ways = model.motorJoints(rover).map((/** @type {any} */ joint) => {
    const out = model.outOf(rover, joint);
    return [-out[2], out[0]];
  });
  return steer.omnisFrom(ways, ahead, side, turn);
};

test("the rover has three omni wheels a third of a turn apart, the measurements of the drawn one, and a clear top for the phone", () => {
  assert.deepEqual(joints, ["motorleft", "motorright", "motorback"]);
  const outs = model.motorJoints(rover).map((/** @type {any} */ joint) => model.outOf(rover, joint));
  for (const [at, out] of outs.entries()) {
    const next = outs[(at + 1) % 3];
    near(out[0] * next[0] + out[2] * next[2], -0.5, 1e-9, "120 degrees");
    const wheel = rover.parts.find((/** @type {any} */ one) => one.id === model.motorJoints(rover)[at].b);
    near(Math.hypot(wheel.at[0], wheel.at[2]), 80, 0.1, "80 mm from the middle");
  }
  const top = rover.parts[0].at[1] + rover.parts[0].size[1] / 2;
  assert.deepEqual(rover.parts.filter((/** @type {any} */ one) => one.at[1] > top).map((/** @type {any} */ one) => one.kind), ["distance"]);
  assert.equal(rolling.rollsOnly(rover), true);
});

test("a slant is for an omni wheel only: anything else on one, or an omni wheel that isn't on a turning motor along its axle, is refused", () => {
  const cases = [
    [(/** @type {any} */ r) => (r.parts[0].axis = "l"), /can't sit at a slant/],
    [(/** @type {any} */ r) => (r.parts.find((/** @type {any} */ one) => one.kind === "omni").axis = "y"), /axle has to be level/],
    [(/** @type {any} */ r) => (r.parts.find((/** @type {any} */ one) => one.kind === "omni").size = [25, 58, 40]), /as tall as it is long/],
    [(/** @type {any} */ r) => (r.joints.find((/** @type {any} */ one) => one.id === "motorleft").axis = "r"), /shaft is its axle/],
  ];
  for (const [change, words] of /** @type {[(r: any) => void, RegExp][]} */ (cases)) {
    const broken = copy(rover);
    change(broken);
    assert.match(model.readRobot(broken).problem ?? "", words);
  }
  assert.equal(model.readRobot(copy(rover)).problem, undefined);
});

test("an omni robot goes ahead, sideways and round on the spot, as fast as its motors turn and no faster, in a room and out of one", () => {
  const top = parts.motors.fs90r.speed * (parts.fixed.omni.size[1] / 2000);
  for (const [scene, name] of [[empty, "in a room"], [goals.flat, "on the flat"]]) {
    const go = (/** @type {number[]} */ commands) => {
      const sim = world.createSim(rover, scene);
      try {
        return driven(sim, commands, 1.5);
      } finally {
        sim.free();
      }
    };
    const ahead = go(mixed(1, 0, 0));
    assert.ok(ahead.x > 0.4 && ahead.x < 1.5 * top * 1.16, `${name}: ahead ${ahead.x}`);
    near(ahead.z, 0, 0.03, `${name}: straight`);
    const side = go(mixed(0, 1, 0));
    assert.ok(side.z > 0.35, `${name}: to the right ${side.z}`);
    near(side.x, 0, 0.09, `${name}: sideways`);
    const round = go([0.6, 0.6, 0.6]);
    assert.ok(round.turned > 1.5, `${name}: right ${round.turned}`);
    near(Math.hypot(round.x, round.z), 0, 0.02, `${name}: on the spot`);
    near(go([0, 0, 0]).x, 0, 0.002, `${name}: still`);
  }
});

test("the quick sum rooms use and the full physics agree on an open floor", () => {
  for (const commands of [mixed(1, 0, 0), mixed(0.4, 0.7, 0.3), [0.5, 0.5, 0.5], [1, 0, 0]]) {
    const [quick, full] = [empty, goals.flat].map((scene) => {
      const sim = world.createSim(rover, scene);
      try {
        return driven(sim, commands, 1.4);
      } finally {
        sim.free();
      }
    });
    near(quick.x, full.x, 0.05, `x of ${commands}`);
    near(quick.z, full.z, 0.05, `z of ${commands}`);
    near(quick.turned, full.turned, 0.25, `turn of ${commands}`);
  }
});

test("only a robot that stands on its omni wheels gets the quick sum: with a leg, a wheel off the floor or its weight outside them it's the full physics", () => {
  const changed = (/** @type {(r: any) => void} */ change) => {
    const robot = copy(rover);
    change(robot);
    return rolling.rollsOnly(robot);
  };
  assert.equal(changed((r) => (r.parts.find((/** @type {any} */ one) => one.id === "omniback").at[1] += 5)), false);
  assert.equal(changed((r) => (r.parts.find((/** @type {any} */ one) => one.id === "battery").at = [300, -20, 0])), false);
  assert.equal(changed((r) => (r.parts.find((/** @type {any} */ one) => one.id === "pico").at[1] = -61)), false, "something else touches the floor");
  for (const id of ["four-legger", "two-wheeler", "arm"]) assert.equal(rolling.rollsOnly(starters.find((/** @type {any} */ one) => one.id === id).robot), false, id);
});

test("it stops at a wall and at furniture whichever way it faces, says it's touching while it leans, and is let go when it backs off", () => {
  const box = rooms.sceneOf({ name: "Box", start: [600, 900], things: [{ x: 1200, z: 200, w: 400, d: 1400, h: 300, up: 0 }] });
  for (const [scene, most] of [[empty, 1.8], [box, 0.6]]) {
    for (const spin of [0, 0.35]) {
      const sim = world.createSim(rover, scene);
      if (spin > 0) driven(sim, [spin, spin, spin], 0.4);
      const heading = headingOf(sim);
      for (let step = 0; step < (scene === empty ? 420 : 150); step += 1) sim.step(mixed(Math.cos(heading), -Math.sin(heading), 0));
      assert.equal(sim.bumping(), true);
      const at = sim.state().x;
      assert.ok(at < most - 0.07 && at > most - 0.2, `${at} short of ${most}`);
      driven(sim, mixed(-Math.cos(heading), Math.sin(heading), 0), 0.5);
      assert.equal(sim.bumping(), false);
      sim.free();
    }
  }
});

test("the distance sensor hears the nearest thing in front of it, 15 degrees each way, about 15 times a second, and passes under a table top", () => {
  const far = (/** @type {any[]} */ things) => {
    const sim = world.createSim(rover, rooms.sceneOf({ name: "T", start: [600, 900], things }));
    /** @type {number[]} */
    const out = [];
    sim.senses(out);
    sim.free();
    return out[0] * parts.sensorReach;
  };
  near(far([]), 1800 - 65, 1, "the wall");
  near(far([{ x: 1100, z: 800, w: 100, d: 200, h: 300, up: 0 }]), 500 - 65, 1, "a box");
  assert.ok(far([{ x: 1400, z: 1030, w: 50, d: 50, h: 300, up: 0 }]) < 800, "a table leg off to one side");
  near(far([{ x: 1100, z: 1250, w: 100, d: 100, h: 300, up: 0 }]), 1735, 1, "outside its cone");
  near(far([{ x: 800, z: 600, w: 600, d: 600, h: 30, up: 400 }]), 1735, 1, "a table top");
  const sim = world.createSim(rover, empty);
  const heard = new Set();
  for (let step = 0; step < 60; step += 1) {
    /** @type {number[]} */
    const out = [];
    sim.senses(out);
    heard.add(out[0]);
    sim.step(mixed(1, 0, 0));
  }
  assert.ok(heard.size >= 12 && heard.size <= 16, `${heard.size} readings in a second`);
  sim.free();
});

test("floor counts once the robot's middle has been near it, furniture isn't floor, and the pictures and the score count the same squares", () => {
  const scene = rooms.sceneOf({ name: "Half", start: [500, 500], things: [{ x: 1200, z: 0, w: 1200, d: 1800, h: 500, up: 0 }] });
  const cover = rooms.coverOf(scene.room);
  assert.equal(cover.share(), 0);
  cover.mark(0, 0, 3);
  const one = cover.share();
  assert.ok(one > 0.015 && one < 0.06, `${one}`);
  cover.mark(0, 0, 9);
  assert.equal(cover.share(), one, "the same place twice is once");
  assert.equal(rooms.covered(cover, scene.room, 2), 0);
  assert.equal(rooms.covered(cover, scene.room, 3), one);
  for (let x = -500; x <= 1900; x += 50) for (let z = -500; z <= 1300; z += 50) cover.mark(x, z, 20);
  assert.equal(cover.share(), 1);
  assert.equal(cover.first.filter((at) => at !== -1).length, 12 * 18);
  assert.deepEqual(rooms.middleOf(scene.room, 0), [-450, -450]);
});

test("every room can be got round: the robot starts clear of everything, and most of the floor is open", () => {
  assert.equal(rooms.rooms.length, 4);
  for (const scene of rooms.rooms) {
    const sim = world.createSim(rover, scene);
    sim.step([0, 0, 0]);
    assert.equal(sim.bumping(), false, scene.room.name);
    sim.free();
    assert.ok(scene.room.free.filter(Boolean).length > 280, scene.room.name);
  }
});

test("a try goes through every room: the score is the floor covered, less for each bump and for leaning, and the rooms are averaged", () => {
  assert.equal(goals.roomScore({ covered: 0.5, bumps: 0, touching: 0, went: 3 }), 50);
  near(goals.roomScore({ covered: 0.5, bumps: 2, touching: 0.1, went: 3 }), 50 * 0.9 * 0.81, 1e-9);
  /** @param {any} drive */
  const tried = (drive) => goals.tryOut((/** @type {any} */ scene) => world.createSim(rover, scene), drive, explore);
  const still = tried(brain.still);
  assert.deepEqual([still.rooms.length, still.rooms.every((/** @type {any} */ one) => one.bumps === 0 && one.covered > 0 && one.covered < 0.05), still.seconds], [4, true, 180]);
  const straight = tried((/** @type {number} */ _t, /** @type {number[]} */ _s, /** @type {number[]} */ out) => mixed(1, 0, 0).forEach((one, at) => (out[at] = one)));
  assert.ok(straight.rooms.every((/** @type {any} */ one) => one.bumps >= 1 && one.touching > 0.4), "leaning on a wall is one bump and the time it leans");
  near(straight.score, straight.rooms.reduce((/** @type {number} */ sum, /** @type {any} */ one) => sum + goals.roomScore(one), 0) / 4, 1e-9);
  assert.equal(goals.exploredWords({ rooms: [{ covered: 0.4, bumps: 1, touching: 0, went: 1 }, { covered: 0.6, bumps: 0, touching: 0, went: 1 }] }), "50% of the floor, 1 bump");
  assert.equal(goals.tryOut((/** @type {any} */ scene) => world.createSim(rover, scene), brain.still, goals.goalOf("far")).rooms, undefined, "the other goals are as they were");
});

test("it learns: ten generations cover much more ground than the first, the same seed gives the same answer, and the wall can replay it exactly", { timeout: 120000 }, () => {
  const score = (/** @type {any} */ robot) => goals.tryOut((/** @type {any} */ scene) => world.createSim(robot, scene), brain.driveOf(robot), explore);
  let run = evolve.begin(rover, settings);
  for (let at = 0; at < 10; at += 1) run = evolve.generation(run, rover, score);
  const first = run.nodes.filter((/** @type {any} */ one) => one.gen === 0).reduce((/** @type {number} */ most, /** @type {any} */ one) => Math.max(most, one.score), 0);
  const best = evolve.bestNode(run);
  assert.ok(best.score > first * 1.4, `${first} to ${best.score}`);
  assert.deepEqual(goals.rounded(score(evolve.robotFor(rover, settings, best.genome))), best.outcome);
  assert.deepEqual(evolve.readRun(copy(run)), copy(run), "and it's kept and read back whole");
  const draw = { run: "0000000a", going: false, gens: run.gen, from: 0, base: rover, settings, walks: [{ id: best.id, gen: best.gen, until: run.gen, brain: best.genome.brain, body: best.genome.body, said: "", fell: "", out: best.outcome }] };
  const toured = (/** @type {number} */ slice) => {
    const guide = story.createGuide(draw, draw.walks[0], world.createSim);
    for (;;) {
      const done = guide.run(slice);
      if (done !== null) return done;
    }
  };
  const tour = toured(30);
  assert.equal(tour.same, true);
  assert.equal(tour.rooms.length, 4);
  near(tour.seconds, 45, 0.1);
  tour.rooms.forEach((/** @type {any} */ one, /** @type {number} */ at) => {
    near(rooms.covered({ first: one.first }, one.room, Infinity), best.outcome.rooms[at].covered, 0.001);
    assert.equal(one.hits.length, best.outcome.rooms[at].bumps);
  });
  assert.deepEqual(toured(7).rooms.map((/** @type {any} */ one) => one.recording.data), tour.rooms.map((/** @type {any} */ one) => one.recording.data), "however it's sliced");
  const off = copy(best.outcome);
  off.rooms[2].covered += 0.01;
  assert.equal(story.sameOutcome(best.outcome, off), false);
  assert.equal(story.sameOutcome(best.outcome, { ...best.outcome, rooms: undefined }), false);
});

test("only a net learning to explore starts bold: every other run's numbers are what they were", () => {
  assert.deepEqual([evolve.boldOf(settings), evolve.boldOf({ ...settings, kind: "pattern" }), evolve.boldOf({ ...settings, goal: "far" })], [evolve.boldness, 1, 1]);
  const spread = (/** @type {any} */ from) => {
    const all = evolve.begin(rover, from).branches.flatMap((/** @type {any} */ one) => one.pool.flatMap((/** @type {any} */ genome) => genome.brain.slice(1)));
    return Math.sqrt(all.reduce((/** @type {number} */ sum, /** @type {number} */ one) => sum + one * one, 0) / all.length);
  };
  near(spread({ ...settings, goal: "far" }), 1, 0.1);
  assert.ok(spread(settings) > 2.5);
});

test("what a run keeps of its rooms is read strictly", () => {
  const good = { score: 1, distance: 1, side: 0, climbed: 0, upright: 1, fell: null, energy: 1, stalled: 0, crossed: null, reached: 0, seconds: 180, broke: false, rooms: [{ covered: 0.5, bumps: 1, touching: 0, went: 2 }] };
  assert.deepEqual(evolve.readOutcome(good), good);
  for (const list of [undefined, null, [], [{ covered: 0.5, bumps: 1, touching: 0 }], [{ covered: "x", bumps: 1, touching: 0, went: 2 }], [{ covered: -1, bumps: 1, touching: 0, went: 2 }], [{ covered: 1.1, bumps: 1, touching: 0, went: 2 }], [{ covered: 0.5, bumps: 1.5, touching: 0, went: 2 }], new Array(9).fill(good.rooms[0])]) assert.equal(evolve.readOutcome({ ...good, rooms: list }), null, JSON.stringify(list));
});

test("the page's own worker takes a robot through every room too", { timeout: 60000 }, async () => {
  const worker = await build({ entryPoints: [new URL("./src/robots-worker.tsx", import.meta.url).pathname], bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
  writeFileSync(join(folder, "worker.mjs"), worker.outputFiles[0].text);
  /** @type {any[]} */
  const said = [];
  /** @type {any} */
  const scope = { onmessage: null, postMessage: (/** @type {any} */ message) => said.push(message) };
  Object.assign(globalThis, { self: scope });
  await import(pathToFileURL(join(folder, "worker.mjs")).href);
  scope.onmessage({ data: { type: "start", base: rover, run: evolve.begin(rover, { ...settings, size: 4 }), generations: 1 } });
  while (said.at(-1)?.type !== "done") await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(said.map((one) => one.type), ["gen", "done"]);
  assert.ok(said[0].run.nodes.every((/** @type {any} */ one) => one.outcome.rooms.length === 4));
});

test("an omni wheel is added facing straight out from the middle, one each side, and both sides stay a pair", () => {
  const slab = { v: 1, parts: [rover.parts[0]], joints: [], brain: { kind: "pattern", hz: 1, waves: [] } };
  const state = store.initial(slab);
  const pad = store.padsOf(slab, "body").find((/** @type {any} */ one) => one.face === "-z" && one.at[0] > 0 && one.at[1] === 0);
  const two = store.add(state, pad, "omni");
  assert.equal(two.said, null);
  const added = two.robot.parts.filter((/** @type {any} */ one) => one.kind === "omni");
  assert.deepEqual(added.map((/** @type {any} */ one) => one.axis).sort(), ["l", "r"]);
  for (const joint of model.motorJoints(two.robot)) {
    const wheel = two.robot.parts.find((/** @type {any} */ one) => one.id === joint.b);
    const out = model.outOf(two.robot, joint);
    assert.ok(out[0] * wheel.at[0] + out[2] * wheel.at[2] > 50 && Math.sign(out[2]) === Math.sign(wheel.at[2]), joint.id);
  }
  assert.equal(shape.mirrorOf(two.robot, added[0].id)?.id, added[1].id);
  assert.equal(store.remove(two, added[0].id).robot.parts.length, 1, "taking one off takes its twin");
  const back = store.add(two, store.padsOf(two.robot, "body").find((/** @type {any} */ one) => one.face === "-x" && one.at[1] === 0 && one.at[2] === 0), "omni");
  assert.equal(model.motorJoints(back.robot).length, 3);
  assert.equal(back.robot.parts.at(-1).axis, "x");
  assert.deepEqual(store.padsOf(back.robot, back.robot.parts.at(-1).id), [], "nothing hangs off one");
  assert.match(store.whyNot(slab, { part: "body", face: "+y", at: [0, 2.5, 0] }, "omni") ?? "", /axle is level/);
});

test("with a controller the left stick moves it any way and the right one turns it, and the real one's motors all face out so none is swapped", () => {
  const first = controls.firstControls(rover);
  assert.deepEqual(joints.map((/** @type {string} */ id) => first[id].to), ["any", "any", "any"]);
  assert.deepEqual(controls.controlRows(rover, first), [["Left stick", "Drives any way"], ["Right stick", "Turns"]]);
  assert.equal(controls.cantDrive(rover, first), null);
  const wheel = starters.find((/** @type {any} */ one) => one.id === "two-wheeler").robot;
  assert.ok(!controls.choicesFor(wheel, model.motorJoints(wheel)[0]).includes("any"), "an ordinary wheel can't");
  const push = (/** @type {number[]} */ sticks) => {
    const sim = world.createSim(rover, goals.flat);
    const steering = steer.createSteer(rover, first);
    const from = sim.state();
    /** @type {number[]} */
    const out = [];
    for (let step = 0; step < 120; step += 1) {
      steering.drive(sticks, sim.dt, [], out);
      sim.step(out);
    }
    const to = sim.state();
    const seen = { x: to.x - from.x, z: to.z - from.z, turned: headingOf(sim) };
    sim.free();
    return seen;
  };
  assert.ok(push([0, 1, 0, 0, 0, 0]).x > 0.25);
  assert.ok(push([1, 0, 0, 0, 0, 0]).z > 0.2);
  assert.ok(push([-1, 0, 0, 0, 0, 0]).z < -0.2);
  assert.ok(push([0, 0, 1, 0, 0, 0]).turned > 0.5);
  assert.deepEqual(pins.pinsOf(rover).motors.map((/** @type {any} */ one) => [one.pins, one.flip]), [[[0], false], [[1], false], [[2], false]], "GP0 front left, GP1 front right, GP2 back");
  assert.ok(real.partsList(rover).some((/** @type {any} */ line) => line.count === 3 && line.what === parts.fixed.omni.name));
  assert.ok(real.leftOut.some((/** @type {any} */ one) => /rollers/.test(one.say)));
});

test("an omni wheel at the back of an ordinary two-wheeler stays out of its steering, and holds only its share of the weight", () => {
  const mixed = copy(starters.find((/** @type {any} */ one) => one.id === "two-wheeler").robot);
  const skid = mixed.parts.filter((/** @type {any} */ one) => model.motorJoints(mixed).every((/** @type {any} */ joint) => joint.b !== one.id)).sort((/** @type {any} */ a, /** @type {any} */ b) => a.at[1] - a.size[1] / 2 - (b.at[1] - b.size[1] / 2))[0];
  const low = Math.min(...mixed.parts.map((/** @type {any} */ one) => one.at[1] - one.size[1] / 2));
  mixed.parts = mixed.parts.filter((/** @type {any} */ one) => one.id !== skid.id);
  mixed.joints = mixed.joints.filter((/** @type {any} */ one) => one.b !== skid.id);
  mixed.parts.push({ id: "tail", kind: "omni", at: [skid.at[0] - 20, low + 29, 0], size: [25, 58, 58], axis: "x", grams: null, ref: null });
  mixed.joints.push({ id: "jtail", a: mixed.parts[0].id, b: "tail", at: [skid.at[0] - 5, low + 29, 0], axis: "x", kind: "spin", motor: "fs90r", min: 0, max: 0 });
  mixed.brain = model.emptyNet(mixed);
  assert.equal(model.readRobot(copy(mixed)).problem, undefined);
  const first = controls.firstControls(mixed);
  assert.equal(first.jtail.to, "none");
  const sim = world.createSim(mixed, goals.flat);
  const steering = steer.createSteer(mixed, first);
  /** @type {number[]} */
  const out = [];
  for (let step = 0; step < 120; step += 1) {
    steering.drive([1, 0, 0, 0, 0, 0], sim.dt, [], out);
    sim.step(out);
  }
  near(headingOf(sim), 1.341, 0.006);
  sim.free();
});

test("it can't squeeze through a gap narrower than itself, however it turns, and can through one that's wider", () => {
  const farthest = (/** @type {number} */ gap, /** @type {number} */ spin) => {
    const sim = world.createSim(rover, rooms.sceneOf({ name: "Gap", start: [300, 130], things: [{ x: 600, z: gap, w: 100, d: 600, h: 300, up: 0 }] }));
    let most = 0;
    for (let step = 0; step < 900; step += 1) {
      const heading = headingOf(sim);
      const [ahead, side] = [1, Math.max(-1, Math.min(1, (gap / 2 - 130 - sim.state().z * 1000) / 60))];
      sim.step(mixed(ahead * Math.cos(heading) + side * Math.sin(heading), side * Math.cos(heading) - ahead * Math.sin(heading), spin));
      if (sim.state().z * 1000 + 130 < gap) most = Math.max(most, sim.state().x * 1000 + 300);
    }
    sim.free();
    return most;
  };
  for (const spin of [0, 0.15, 0.3, 0.45, 0.6, 0.75]) {
    for (const gap of [140, 150, 160]) assert.ok(farthest(gap, spin) < 700, `${gap} mm, turning ${spin}: ${farthest(gap, spin)}`);
  }
  assert.ok(farthest(200, 0.3) > 800, "it isn't kept out of a gap it fits");
});

test("a phone's weight on top still leaves it driving", () => {
  const sim = world.createSim(rover, { ...empty, load: 200 });
  const seen = driven(sim, mixed(1, 0, 0), 1.5);
  sim.free();
  assert.ok(seen.x > 0.4 && seen.up > 0.99, `${seen.x}`);
});

test("a room is drawn cut down so the robot's never hidden, all four fit the wall's clear part, and new floor glows before it settles", () => {
  for (const scene of rooms.rooms) {
    const cut = rooms.cutDown(scene);
    assert.ok(cut.every((/** @type {any} */ one) => one.at[1] + one.size[1] / 2 <= rooms.cutAt), scene.room.name);
    assert.ok(cut.slice(0, 4).every((/** @type {any} */ one) => one.size[1] === rooms.wallCut));
  }
  assert.ok(rooms.cutDown(rooms.rooms[1]).length < rooms.rooms[1].blocks.length, "table tops aren't drawn");
  assert.equal(rooms.cutDown(goals.goalOf("step").scene), goals.goalOf("step").scene.blocks, "the stairs are as they were");
  assert.deepEqual([house.tileOf(false, 5, 9, 90), house.tileOf(true, -1, 9, 90), house.tileOf(true, 10, 9, 90), house.tileOf(true, 9, 9, 90), house.tileOf(true, 9, 500, 90)], [house.under, house.dark, house.dark, house.fresh, house.lit]);
  const places = rooms.rooms.map((/** @type {any} */ scene, /** @type {number} */ at) => house.placeOf(at, scene.room));
  assert.equal(new Set(places.map((/** @type {any} */ one) => `${Math.sign(one.x)},${Math.sign(one.z)}`)).size, 4);
  for (const [wide, tall] of [[1920, 1080], [1280, 720], [3840, 2160], [1024, 768]]) {
    const look = house.houseLook(wide, tall);
    const focal = tall / 2 / Math.tan((28 * Math.PI) / 360);
    for (const one of places) {
      for (const [x, z] of [[-1200, -900], [1200, -900], [1200, 900], [-1200, 900]]) {
        const [a, b] = [((one.x + x) / 100) * house.houseScale - look.x, ((one.z + z) / 100) * house.houseScale - look.z];
        const deep = look.far - b * Math.cos(look.pitch);
        const at = [wide * 0.655 + (a * focal) / deep, tall * 0.56 + (b * Math.sin(look.pitch) * focal) / deep];
        assert.ok(at[0] > 470 && at[0] < wide - 40 && at[1] > 195 && at[1] < tall - 105, `${wide}x${tall}: ${at}`);
      }
    }
  }
});

test("on the phone a run's best can be watched in any of the rooms, says what it did in each, and a robot that can't see is told so", () => {
  assert.deepEqual([0, 1, 2, 3].map((at) => tab.sceneFor("explore", "explore", at).room.name), rooms.plans.map((/** @type {any} */ one) => one.name));
  assert.equal(tab.sceneFor("explore", "far", 1), goals.flat);
  assert.equal(tab.sceneFor("step"), goals.goalOf("step").scene);
  const outcome = { distance: 12.34, upright: 1, fell: null, stalled: 0, energy: 1, climbed: 0, rooms: [{ covered: 0.5, bumps: 0, touching: 0, went: 6 }, { covered: 0.3, bumps: 2, touching: 0, went: 6 }] };
  assert.deepEqual(tab.nodeFacts({ outcome, from: 0 }), ["40% of the floor, 2 bumps", "Bedroom: 50% of the floor, no bumps", "Study: 30% of the floor, 2 bumps", "12.3 m driven"]);
  assert.deepEqual([tab.blind(rover, settings), tab.blind(rover, { kind: "pattern" }), tab.blind(starters[1].robot, settings)], [false, true, true]);
  assert.deepEqual([rover, starters[0].robot].map(rolling.rollsOnly), [true, false], "who is told a generation takes minutes");
  const over = view3d.overRoom({ ...view3d.startCamera, width: 412, height: 330 }, rooms.rooms[0].room);
  for (const [x, z] of [[0, 0], [2400, 0], [2400, 1800], [0, 1800]]) {
    const at = view3d.project(over, [rooms.rooms[0].room.left + x, 0, rooms.rooms[0].room.back + z]);
    assert.ok(at.x > 0 && at.x < 412 && at.y > 0 && at.y < 330, `${at.x},${at.y}`);
  }
});

test("a slanted wheel is drawn on its slant and tapped where it's drawn", () => {
  const camera = view3d.framed({ ...view3d.startCamera, width: 400, height: 400 }, view3d.solidsOf(rover));
  const solids = view3d.solidsOf(rover).filter((/** @type {any} */ one) => one.id === "omniright");
  const straight = solids.map((/** @type {any} */ one) => ({ ...one, axis: "x" }));
  const span = (/** @type {any[]} */ list) => view3d.facesOf(camera, list).flatMap((/** @type {any} */ one) => one.points);
  assert.notDeepEqual(span(solids), span(straight));
  const out = [Math.cos(Math.PI / 3), 0, Math.sin(Math.PI / 3)];
  const rim = solids[0].at.map((/** @type {number} */ one, /** @type {number} */ at) => one + out[at] * 12 + [-out[2], 0, out[0]][at] * 26);
  const at = view3d.project(camera, rim);
  assert.deepEqual(view3d.pickParts(camera, solids, at.x, at.y), ["omniright"]);
});
