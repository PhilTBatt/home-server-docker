// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}


const evolve = await bundled("./src/robots/evolve.ts");
const model = await bundled("./src/robots/model.ts");
const { starters } = await bundled("./src/robots/starters.ts");
const store = await bundled("./src/robots/store.ts");

/** @param {any} value */
const copy = (value) => JSON.parse(JSON.stringify(value));
const base = starters[2].robot;
/** @param {any} robot */
const score = (robot) => {
  const sum = robot.brain.kind === "pattern" ? robot.brain.waves.reduce((/** @type {number} */ total, /** @type {any} */ wave) => total + wave.amp - Math.abs(wave.mid), 0) : robot.brain.weights.reduce((/** @type {number} */ total, /** @type {number} */ weight) => total - Math.abs(weight - 1), 0);
  const long = robot.parts.find((/** @type {any} */ part) => part.id === "arml").size[1];
  const value = Math.round((sum + long / 100) * 1000) / 1000;
  return { score: value, distance: value, side: 0, climbed: 0, upright: 1, fell: null, energy: 1, stalled: 0, crossed: null, reached: 0, seconds: 6, broke: false };
};
/** @param {any} run @param {number} count @param {any} [from] */
const go = (run, count, from = base) => {
  for (let at = 0; at < count; at += 1) run = evolve.generation(run, from, score);
  return run;
};

test("the same seed gives the same run, a different seed a different one, and a run carried on from its saved copy matches one never stopped", () => {
  const settings = { ...evolve.defaults, size: 8 };
  const one = go(evolve.begin(base, settings), 12);
  const two = go(evolve.begin(base, settings), 12);
  assert.deepEqual(one, two);
  assert.notDeepEqual(go(evolve.begin(base, { ...settings, seed: 2 }), 12).nodes, one.nodes);
  const half = evolve.readRun(copy(go(evolve.begin(base, settings), 5)));
  assert.notEqual(half, null);
  assert.deepEqual(go(half, 7), one);
  assert.equal(one.gen, 12);
});

test("it gets better: each branch keeps its best, a node is added only when the best is beaten, and each knows what it came from", () => {
  const run = go(evolve.begin(base, { ...evolve.defaults, size: 10 }), 25);
  assert.equal(run.branches.length, 3);
  for (const branch of run.branches) {
    assert.equal(branch.scores.length, 25);
    for (let at = 1; at < branch.scores.length; at += 1) assert.ok(branch.scores[at] >= branch.scores[at - 1], "the two best are carried over unchanged, so a branch never gets worse");
    const own = run.nodes.filter((/** @type {any} */ node) => node.branch === branch.id);
    assert.ok(own.length >= 2);
    for (let at = 1; at < own.length; at += 1) assert.deepEqual([own[at].parent, own[at].score > own[at - 1].score], [own[at - 1].id, true]);
    assert.deepEqual([own[0].parent, own[0].from, branch.best], [null, -1, own[own.length - 1].id]);
  }
  const best = evolve.bestNode(run);
  assert.ok(best.score > run.nodes[0].score + 0.5);
  assert.equal(score(evolve.robotFor(base, run.settings, best.genome)).score, best.score, "an ancestor replays to its own score");
  assert.deepEqual(evolve.lineOf(run, best.id).at(-1), best);
  assert.equal(evolve.lineOf(run, best.id)[0].parent, null);
});

test("he steers it: a branch can be stopped but never the last, a new one starts from any ancestor, and both are limited", () => {
  let run = go(evolve.begin(base, { ...evolve.defaults, size: 6 }), 4);
  const stopped = evolve.stopBranch(run, 1);
  assert.deepEqual([stopped.branches[1].alive, stopped.branches[1].pool, evolve.aliveCount(stopped)], [false, [], 2]);
  assert.equal(evolve.stopBranch(stopped, 1), null);
  assert.equal(evolve.stopBranch(evolve.stopBranch(stopped, 0), 2), null, "the last one going can't be stopped");
  const after = go(stopped, 3);
  assert.deepEqual([after.branches[1].scores.length, after.branches[0].scores.length], [4, 7]);
  const from = run.nodes[0];
  const split = evolve.splitAt(run, base, from.id);
  assert.deepEqual([split.branches.length, split.branches[3].from, split.branches[3].born, split.branches[3].pool[0]], [4, from.id, 4, from.genome]);
  assert.equal(evolve.splitAt(split, base, from.id), null, "four going at once is the most");
  assert.equal(evolve.splitAt(run, base, "99-9"), null);
  const grown = go(split, 2);
  const first = grown.nodes.find((/** @type {any} */ node) => node.branch === 3);
  assert.equal(first.parent, from.id, "the new branch's first best hangs off the ancestor it came from");
  assert.notEqual(evolve.readRun(copy(grown)), null);
});

test("a robot with a brain already carries it into the first generation, so a fork starts from where its ancestor was", () => {
  const run = go(evolve.begin(base, { ...evolve.defaults, size: 6 }), 10);
  const best = evolve.bestNode(run);
  const robot = evolve.robotFor(base, run.settings, best.genome);
  const fork = evolve.begin(robot, { ...run.settings, goal: "push", seed: 9 });
  for (const branch of fork.branches) assert.deepEqual(branch.pool[0].brain, best.genome.brain);
  assert.ok(go(fork, 1, robot).nodes[0].score >= best.score);
  const fresh = evolve.begin(base, evolve.defaults);
  assert.notDeepEqual(fresh.branches[0].pool[0], fresh.branches[0].pool[1], "a still robot starts from random brains");
});

test("bodies change only when ticked, both sides together, within limits, and the changed body is still a robot", () => {
  assert.deepEqual(evolve.bodyGroups(base), [["arml", "armr"], ["skid"]]);
  assert.deepEqual(evolve.bodyGroups(starters[0].robot).map((/** @type {string[]} */ group) => group.length), [2, 2, 2, 2]);
  const plain = go(evolve.begin(base, { ...evolve.defaults, size: 8 }), 6);
  for (const node of plain.nodes) assert.deepEqual(node.genome.body, []);
  const run = go(evolve.begin(base, { ...evolve.defaults, size: 12, bodies: true }), 30);
  const best = evolve.bestNode(run);
  assert.equal(best.genome.body.length, 2);
  assert.ok(best.genome.body[0] > 1.15, "longer arms score more here, so they grow");
  for (const node of run.nodes) for (const scale of node.genome.body) assert.ok(scale >= evolve.scaleLow && scale <= evolve.scaleHigh);
  const robot = evolve.robotFor(base, run.settings, best.genome);
  assert.equal(model.readRobot(copy(robot)).problem, undefined);
  const arm = (/** @type {string} */ id) => robot.parts.find((/** @type {any} */ part) => part.id === id);
  assert.deepEqual(arm("arml").size, arm("armr").size);
  assert.equal(arm("arml").at[1] - arm("arml").size[1] / 2, arm("padl").at[1] + 2, "the foot is still on the end of the arm");
  assert.equal(evolve.reshaped(base, [1, 1]).parts, base.parts);
});

test("a net evolves too, and a saved run is read strictly", () => {
  const settings = { ...evolve.defaults, kind: "net", hidden: 3, size: 8 };
  const run = go(evolve.begin(base, settings), 15);
  assert.equal(run.nodes[0].genome.brain.length, 1 + model.netShape(base, 3).weights);
  assert.ok(evolve.bestNode(run).score > run.nodes[0].score);
  assert.equal(evolve.robotFor(base, settings, run.nodes[0].genome).brain.kind, "net");
  assert.equal(evolve.fits(run, base), true);
  assert.equal(evolve.fits(run, starters[0].robot), false, "a run only fits the body it was made for");
  const good = copy(run);
  for (const change of [(/** @type {any} */ r) => (r.extra = 1), (/** @type {any} */ r) => (r.settings.goal = "fly"), (/** @type {any} */ r) => (r.settings.size = 400), (/** @type {any} */ r) => (r.gen = -1), (/** @type {any} */ r) => (r.nodes[1].parent = "77-7"), (/** @type {any} */ r) => (r.nodes[0].genome.brain[0] = "x"), (/** @type {any} */ r) => (r.nodes[0].outcome.fell = { t: 1 }), (/** @type {any} */ r) => r.branches[0].pool.pop(), (/** @type {any} */ r) => (r.branches[0].best = "nope"), (/** @type {any} */ r) => (r.rand = 1.5)]) {
    const broken = copy(good);
    change(broken);
    assert.equal(evolve.readRun(broken), null);
  }
  assert.deepEqual(evolve.readSettings({ goal: "far", seed: 1, size: 16, kind: "pattern", hidden: 6, bodies: false }), evolve.defaults);
  assert.equal(evolve.readSettings({ ...evolve.defaults, extra: 1 }), null);
});

test("a full family tree still takes every later best: the smallest step in it makes room, and what's left still joins up and reads back", () => {
  const { nodes: most } = evolve.limits;
  const rising = () => {
    let tried = 0;
    return (/** @type {any} */ _robot) => {
      tried += 1;
      return { ...score(base), score: tried * 0.001 + (tried > 1000 ? 50 : 0) };
    };
  };
  const long = (/** @type {number} */ count, /** @type {number} */ stopAt) => {
    const each = rising();
    let run = evolve.begin(base, { ...evolve.defaults, size: 4 });
    for (let at = 0; at < count; at += 1) {
      if (at === stopAt) run = evolve.readRun(copy(run));
      run = evolve.generation(run, base, each);
      if (at === 239) assert.equal(run.nodes.length, most, "it's full here");
    }
    return run;
  };
  const run = long(300, -1);
  assert.equal(run.nodes.length, most);
  for (const branch of run.branches) assert.ok(run.nodes.find((/** @type {any} */ node) => node.id === branch.best).gen >= 295, "each branch's newest best is there");
  assert.ok(evolve.bestNode(run).gen >= 295);
  const ids = new Set();
  for (const node of run.nodes) {
    assert.ok(node.parent === null || ids.has(node.parent), `${node.id} still hangs off one that's there`);
    ids.add(node.id);
  }
  assert.deepEqual(run.nodes.filter((/** @type {any} */ node) => node.parent === null).map((/** @type {any} */ node) => node.id), ["0-0", "0-1", "0-2"], "where each branch began stays");
  const jump = run.nodes.filter((/** @type {any} */ node) => node.score > 50 && node.parent !== null && run.nodes.find((/** @type {any} */ one) => one.id === node.parent).score < 50);
  assert.deepEqual(jump.map((/** @type {any} */ node) => node.gen).every((/** @type {number} */ gen) => gen >= 83 && gen <= 84), true, "a big step is never the one to go");
  assert.equal(jump.length, 3);
  assert.deepEqual(evolve.lineOf(run, evolve.bestNode(run).id)[0].parent, null);
  assert.notEqual(evolve.readRun(copy(run)), null);
  assert.deepEqual(long(300, 270), run, "the same seed gives the same tree, stopped and carried on or not");
  let split = evolve.splitAt(evolve.stopBranch(run, 0), base, run.nodes[10].id);
  const each = rising();
  for (let at = 0; at < 5; at += 1) split = evolve.generation(split, base, each);
  assert.ok(split.nodes.some((/** @type {any} */ node) => node.id === run.nodes[10].id), "an ancestor a branch was started from stays");
  assert.notEqual(evolve.readRun(copy(split)), null);
});

test("the biggest run there can be, of the robot with the most to its net, is inside what the hub and the evolver will read", () => {
  const { motors, parts, hidden } = model.limits;
  let genes = 0;
  for (let motor = 1; motor <= motors; motor += 1) for (let tilts = 0; motor + tilts < parts; tilts += 1) genes = Math.max(genes, 1 + model.weightCount(model.clockInputs + 2 * tilts, hidden, motor));
  const gene = JSON.stringify(-0.12345678901234567).length + 1;
  const { nodes, alive, sizeHigh, branches, generations, bytes } = evolve.limits;
  const outcome = { score: 1.2345, distance: 1.234, side: 0.123, climbed: 123.456, upright: 0.123, fell: { t: 1.23, way: "forward", tilt: 179 }, energy: 12.345, stalled: 0.123, crossed: 1.234, reached: 0.123, seconds: 12.345, broke: false, rooms: Array(evolve.limits.rooms).fill({ covered: 0.123, bumps: 123, touching: 0.123, went: 12.345 }) };
  const node = JSON.stringify({ id: "4999-11", gen: 4999, branch: 11, parent: "4998-11", from: 47, score: 1.2345, outcome, genome: { brain: [], body: Array(parts).fill(1.234) } }).length;
  const most = nodes * (node + genes * gene) + alive * sizeHigh * (genes * gene + parts * 6 + 30) + branches * generations * 9 + 200_000;
  assert.ok(most < bytes, `${Math.round(most / 1e6)} MB`);
  assert.ok(bytes < most * 1.3, "and no bigger than that needs, since it's also the most an answer may be");
});

test("building by thumb: pads on a part's faces, a part added where one is tapped with its twin on the other side, and every step undone", () => {
  let state = store.initial(model.readRobot({ v: 1, parts: [{ id: "body", kind: "plate", at: [0, 0, 0], size: [90, 6, 60], axis: "y", grams: null, ref: null }], joints: [], brain: { kind: "pattern", hz: 1, waves: [] } }).robot);
  const pads = store.padsOf(state.robot, "body");
  assert.equal(pads.length, 9 * 2 + 3 * 4);
  const side = pads.find((/** @type {any} */ pad) => pad.face === "+z" && pad.at[0] > 0);
  assert.deepEqual(side.at, [37, 0, 30]);
  assert.equal(store.whyNot(state.robot, pads.find((/** @type {any} */ pad) => pad.face === "+y"), "wheel"), "A wheel goes on a side, so its axle is level.");
  assert.equal(store.whyNot(state.robot, side, "ball"), "It only rests on something's top.");
  state = store.add(state, side, "wheel");
  assert.deepEqual(state.robot.parts.map((/** @type {any} */ part) => [part.id, part.at]), [["body", [0, 0, 0]], ["wheel1", [37, 0, 35]], ["wheel2", [37, 0, -35]]]);
  assert.deepEqual(state.robot.joints.map((/** @type {any} */ joint) => [joint.kind, joint.motor, joint.axis, joint.at[2]]), [["spin", "fs90r", "z", 30], ["spin", "fs90r", "z", -30]]);
  assert.deepEqual([state.robot.brain.waves.length, state.selected, state.past.length], [2, { what: "part", id: "wheel1" }, 1]);
  assert.equal(model.readRobot(copy(state.robot)).problem, undefined);
  assert.equal(store.padsOf(state.robot, "body").some((/** @type {any} */ pad) => pad.at.join() === "37,0,30"), false, "a taken pad isn't offered again");
  const under = store.padsOf(state.robot, "body").find((/** @type {any} */ pad) => pad.face === "-y" && pad.at[0] < 0 && pad.at[2] === 0);
  state = store.add(state, under, "strut");
  assert.deepEqual(state.robot.parts.at(-1), { id: "strut1", kind: "beam", at: [-37, -18, 0], size: [12, 30, 12], axis: "y", grams: null, ref: null });
  assert.equal(state.robot.parts.length, 4, "a part on the middle line has no twin");
  state = store.setMirror(state, false);
  const leg = store.padsOf(state.robot, "body").find((/** @type {any} */ pad) => pad.face === "+z" && pad.at[0] < 0);
  state = store.add(state, leg, "leg");
  assert.equal(state.robot.parts.length, 5, "with Both sides off only one is added");
  assert.deepEqual([state.robot.joints.at(-1).kind, state.robot.joints.at(-1).min, state.robot.joints.at(-1).max, state.robot.brain.waves.length], ["servo", -60, 60, 3]);
  state = store.setWave(state, 0, { mid: 1 });
  state = store.setWave(state, 0, { mid: 0.5 });
  assert.equal(state.past.length, 4, "dragging one slider is one step of undo");
  state = store.remove(state, "wheel1");
  assert.deepEqual([state.robot.parts.length, state.robot.brain.waves.length, state.robot.brain.waves[0].mid], [4, 2, 0], "the brain keeps the waves of the motors that are left");
  assert.equal(store.remove(state, "body").said, "The body can't be taken off: everything hangs from it.");
  let back = state;
  for (let at = 0; at < 5; at += 1) back = store.undo(back);
  assert.deepEqual([back.robot.parts.length, back.past.length, back.future.length], [1, 0, 5]);
  for (let at = 0; at < 5; at += 1) back = store.redo(back);
  assert.deepEqual(back.robot, state.robot);
  assert.equal(store.isDirty(back), true);
  assert.equal(store.isDirty(store.markKept(back, back.robot)), false);
});

test("sizes and servo ranges change both sides, stay inside what a servo can do, and a library model sits on top", () => {
  let state = store.initial(starters[0].robot);
  state = store.resize(state, "flup", 1, 45);
  const part = (/** @type {string} */ id) => state.robot.parts.find((/** @type {any} */ one) => one.id === id);
  assert.deepEqual([part("flup").size[1], part("frup").size[1], part("blup").size[1], part("frfoot").at[1]], [45, 45, 35, -87]);
  state = store.setJoint(state, "flhip", { min: 80, max: 200 });
  const hip = (/** @type {string} */ id) => state.robot.joints.find((/** @type {any} */ one) => one.id === id);
  assert.deepEqual([hip("flhip").min, hip("flhip").max, hip("frhip").max], [80, 90, 90]);
  state = store.setJoint(state, "flhip", { motor: "fs90r" });
  assert.equal(hip("flhip").motor, "sg90", "a turning servo can't replace a positional one");
  state = store.setJoint(state, "flhip", { motor: "mg90s" });
  assert.deepEqual([hip("flhip").motor, hip("frhip").motor], ["mg90s", "mg90s"]);
  state = store.setGrams(state, "flup", 7.26);
  assert.equal(part("flup").grams, 7.3);
  state = store.addModel(state, "my-bracket", [20, 10, 30], 3.3);
  assert.deepEqual(state.robot.parts.at(-1), { id: "model1", kind: "model", at: [0, 28, 0], size: [20, 10, 30], axis: "y", grams: 3.3, ref: "my-bracket" });
  assert.equal(model.readRobot(copy(state.robot)).problem, undefined);
  const net = store.setBrain(store.initial(starters[1].robot), model.emptyNet(starters[1].robot, 2), "net");
  const kept = store.resize(net, "skid", 1, 40);
  assert.equal(kept.robot.brain.kind, "net");
  const more = store.add(kept, store.padsOf(kept.robot, "body").find((/** @type {any} */ pad) => pad.face === "+y"), "tilt");
  assert.equal(more.robot.brain.weights.length, model.netShape(more.robot, 2).weights, "a new sensor gives the net a new shape, started empty");
});
