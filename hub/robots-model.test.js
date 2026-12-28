// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const model = await bundled("./src/robots/model.ts");
const parts = await bundled("./src/robots/parts.ts");
const sources = await bundled("./src/robots/sources.ts");
const { starters, emptyRobot } = await bundled("./src/robots/starters.ts");
const shape = await bundled("./src/robots/shape.ts");
const brains = await bundled("./src/robots/brain.ts");

/** @param {any} value */
const copy = (value) => JSON.parse(JSON.stringify(value));
/** @param {any} value */
const problem = (value) => model.readRobot(value).problem ?? null;
const walker = () => copy(starters[0].robot);

test("every starter is a robot the reader takes whole, with real weights and at most a Pico's worth of motors", () => {
  assert.deepEqual(starters.map((/** @type {any} */ one) => one.id), ["four-legger", "two-wheeler", "crawler", "arm", "omni-rover", "printed-rover"]);
  for (const starter of starters) {
    const read = model.readRobot(copy(starter.robot));
    assert.equal(read.problem, undefined, starter.id);
    assert.deepEqual(read.robot, starter.robot, starter.id);
    assert.ok(model.totalGrams(starter.robot) > 100 && model.totalGrams(starter.robot) < (starter.id === "printed-rover" ? 1200 : 400), starter.id);
    assert.ok(model.motorJoints(starter.robot).length <= model.limits.motors);
  }
  assert.equal(problem(emptyRobot()), null);
  assert.deepEqual([model.motorJoints(starters[0].robot).length, model.motorJoints(starters[1].robot).length, model.motorJoints(starters[3].robot).length], [8, 2, 3]);
});

test("the reader is strict: an extra key, a loop, a loose part, a wrong motor or a brain that doesn't fit the body is refused in words", () => {
  const cases = [
    [(/** @type {any} */ r) => (r.extra = 1), "a robot needs exactly v, parts, joints and brain"],
    [(/** @type {any} */ r) => (r.v = 2), "this studio reads version 1 robots"],
    [(/** @type {any} */ r) => (r.parts[1].colour = "red"), "part 2 needs exactly id, kind, at, size, axis, grams and ref"],
    [(/** @type {any} */ r) => (r.parts[1].id = "Bad Id"), "part 2 needs an id of a small letter then up to 11 small letters or digits"],
    [(/** @type {any} */ r) => (r.parts[1].size = [0, 5, 5]), "part 2 has to be 1 to 400 mm each way"],
    [(/** @type {any} */ r) => (r.parts[1].at = [0, 9999, 0]), "part 2 has to sit within 600 mm of the middle"],
    [(/** @type {any} */ r) => (r.parts[1].kind = "laser"), "part 2 has a kind this studio doesn't know"],
    [(/** @type {any} */ r) => (r.parts[1].ref = "thing"), "part 2 isn't a model, so its ref has to be null"],
    [(/** @type {any} */ r) => r.joints.pop(), "a robot has one joint fewer than it has parts, so every part hangs off another"],
    [(/** @type {any} */ r) => (r.joints[0].b = r.joints[1].b), "part pico hangs off two parts"],
    [(/** @type {any} */ r) => (r.joints[0].b = "body"), "joint 1 has to join two different parts"],
    [(/** @type {any} */ r) => (r.joints[2].motor = "fs90r"), "joint 3: a FS90R turning servo can't be used as a servo"],
    [(/** @type {any} */ r) => (r.joints[2].motor = "v8"), "joint 3 needs a motor this studio knows"],
    [(/** @type {any} */ r) => (r.joints[2].max = 120), "joint 3 is a servo, so min has to be under max and both within 90 degrees of the middle"],
    [(/** @type {any} */ r) => (r.joints[0].min = -10), "joint 1 doesn't swing, so min and max have to be 0"],
    [(/** @type {any} */ r) => (r.joints[0].motor = "sg90"), "joint 1 has no motor, so its motor has to be null"],
    [(/** @type {any} */ r) => r.brain.waves.pop(), "the pattern has 7 waves for 8 motors"],
    [(/** @type {any} */ r) => (r.brain.waves[0].amp = 2), "each wave needs amp from 0 to 1, phase, and mid from -1 to 1"],
    [(/** @type {any} */ r) => (r.brain = { kind: "net", hz: 1, hidden: 6, weights: [0] }), "the net has 1 weights where this body needs 74"],
    [(/** @type {any} */ r) => (r.brain = { kind: "code", source: "x".repeat(6001) }), "a code brain needs its source, up to 6000 characters"],
    [(/** @type {any} */ r) => (r.brain = { kind: "magic" }), "the brain has to be a pattern, a net or code"],
  ];
  for (const [change, words] of cases) {
    const robot = walker();
    /** @type {any} */ (change)(robot);
    assert.equal(problem(robot), words);
  }
  const looped = walker();
  looped.joints.find((/** @type {any} */ j) => j.b === "flup").a = "fllow";
  looped.joints.find((/** @type {any} */ j) => j.b === "fllow").a = "flfoot";
  looped.joints.find((/** @type {any} */ j) => j.b === "flfoot").a = "flup";
  assert.equal(problem(looped), "every part has to hang off the body, one way or another");
  const resting = copy(starters[3].robot);
  resting.joints.find((/** @type {any} */ j) => j.id === "jtray").kind = "rest";
  assert.equal(problem(resting), "joint jtray: only a ball or a weight can rest on a part");
  const many = walker();
  for (let n = 0; n < 5; n += 1) {
    many.parts.push({ id: `x${n}`, kind: "beam", at: [0, 30 + n, 0], size: [10, 10, 10], axis: "y", grams: null, ref: null });
    many.joints.push({ id: `jx${n}`, a: "body", b: `x${n}`, at: [0, 3, 0], axis: "z", kind: "servo", motor: "sg90", min: -10, max: 10 });
  }
  many.brain = model.stillBrain(many);
  assert.equal(problem(many), "a robot has at most 12 motors");
});

test("a ball, a weight and a library model need their weight, a model its id, and a wheel is round", () => {
  const robot = copy(starters[3].robot);
  robot.parts.find((/** @type {any} */ p) => p.id === "ball").grams = null;
  assert.equal(problem(robot), "part 12 needs its weight in grams");
  const wheels = copy(starters[1].robot);
  wheels.parts.find((/** @type {any} */ p) => p.id === "wheell").size = [60, 50, 10];
  assert.equal(problem(wheels), "part 4 is a wheel, so it has to be as tall as it is long across its axle");
  const withModel = walker();
  withModel.parts.push({ id: "m1", kind: "model", at: [0, 40, 0], size: [20, 20, 20], axis: "y", grams: 4, ref: "Bad Ref" });
  withModel.joints.push({ id: "jm1", a: "body", b: "m1", at: [0, 30, 0], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 });
  assert.equal(problem(withModel), "part 16 is a model, so it needs the model's id from the library");
  withModel.parts[15].ref = "my-bracket-2";
  assert.equal(problem(withModel), null);
});

test("weights come from the datasheets' figures, the plastic's density and what was typed in", () => {
  assert.deepEqual([parts.motors.sg90.grams, parts.motors.mg90s.grams, parts.motors.fs90r.grams, parts.motors.tt.grams], [9, 13.4, 9, 30.6]);
  assert.ok(Math.abs(parts.motors.sg90.torque - 0.1765) < 0.0001, "1.8 kgf cm is 0.1765 N m");
  assert.ok(Math.abs(parts.motors.sg90.speed - 10.472) < 0.001, "0.1 s per 60 degrees is 10.47 rad/s");
  assert.ok(Math.abs(parts.motors.fs90r.speed - 11.519) < 0.001 && Math.abs(parts.motors.tt.torque - 0.0785) < 0.0001);
  for (const id of Object.keys(parts.motors)) assert.match(sources.motorSources[id], /^https:\/\//, `${id} names the sheet its numbers came from`);
  assert.doesNotMatch(readFileSync(new URL("./src/robots/parts.ts", import.meta.url), "utf8"), /https?:/, "the addresses live in sources.ts, which only the page loads: parts.ts is copied into the API, where every outside address has to be a connection the hub makes");
  assert.deepEqual([parts.pla.density, parts.pla.along, parts.pla.across, parts.pla.floor], [1.24, 76, 35, 17]);
  const plate = { id: "p", kind: "plate", at: [0, 0, 0], size: [100, 6, 60], axis: "y", grams: null, ref: null };
  assert.equal(model.gramsOf(plate), 20.1, "36 cm3 at 1.24 g/cm3 and 45% of solid");
  assert.equal(model.gramsOf({ ...plate, grams: 31.5 }), 31.5);
  assert.equal(model.gramsOf({ ...plate, kind: "battery" }), 105);
  const wheel = { ...plate, kind: "wheel", size: [60, 60, 10], axis: "z" };
  assert.equal(model.gramsOf(wheel), 15.8, "a wheel is a disc, not a box");
  const robot = starters[0].robot;
  const sum = robot.parts.reduce((/** @type {number} */ total, /** @type {any} */ part) => total + model.gramsOf(part), 0) + 8 * 9;
  assert.ok(Math.abs(model.totalGrams(robot) - sum) < 0.06);
});

test("parts fixed together move as one, the net's size follows the sensors and motors, and a brain's genes go there and back", () => {
  const robot = starters[0].robot;
  const groups = model.groupsOf(robot);
  assert.equal(groups.length, 9);
  assert.deepEqual(groups[0], ["body", "battery", "pico"]);
  assert.ok(groups.some((/** @type {string[]} */ group) => group.join() === "fllow,flfoot"));
  assert.deepEqual(model.netShape(robot, 6), { inputs: 3, hidden: 6, outputs: 8, weights: 74 });
  const sensing = copy(robot);
  sensing.parts.push({ id: "tilt1", kind: "tilt", at: [0, 30, 0], size: [21, 3, 16], axis: "y", grams: null, ref: null });
  sensing.joints.push({ id: "jt", a: "pico", b: "tilt1", at: [0, 25, 0], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 });
  assert.equal(model.netShape(sensing, 6).inputs, 5, "a tilt sensor is two inputs");
  const pattern = { kind: "pattern", hz: 2, waves: [{ amp: 0.5, phase: 1, mid: -0.25 }, { amp: 0.1, phase: 2, mid: 0.5 }] };
  assert.deepEqual(brains.withGenes(pattern, brains.genesOf(pattern)), pattern);
  const out = [0, 0];
  brains.patternDrive(pattern)(0.125, [], out);
  assert.ok(Math.abs(out[0] - (-0.25 + 0.5 * Math.sin(Math.PI / 2 + 1))) < 1e-9);
  brains.patternDrive({ kind: "pattern", hz: 1, waves: [{ amp: 1, phase: 0, mid: 1 }, { amp: 0, phase: 0, mid: 0 }] })(0.25, [], out);
  assert.equal(out[0], 1, "a command never goes past the motor's range");
  const net = { kind: "net", hz: 1, hidden: 1, weights: [0, 0, 0, 3, 2, 0.5] };
  const one = [0];
  brains.netDrive(net, 4, 1)(0, [1], one);
  assert.ok(Math.abs(one[0] - Math.tanh(2 * Math.tanh(3) + 0.5)) < 1e-9, "inputs, one hidden cell, then the output's own bias");
});

test("stretching a part keeps its joint end still and carries everything hanging from it", () => {
  const robot = starters[0].robot;
  const longer = shape.resized(robot, "flup", 1, 50);
  const at = (/** @type {any} */ body, /** @type {string} */ id) => body.parts.find((/** @type {any} */ p) => p.id === id).at[1];
  assert.deepEqual([at(longer, "flup"), at(longer, "fllow"), at(longer, "flfoot")], [-25, -70, -92]);
  assert.equal(longer.joints.find((/** @type {any} */ j) => j.id === "flknee").at[1], -50);
  assert.equal(longer.joints.find((/** @type {any} */ j) => j.id === "flhip").at[1], 0);
  assert.equal(at(longer, "frup"), -17.5, "the other legs stay");
  assert.equal(model.readRobot({ ...copy(robot), parts: longer.parts, joints: longer.joints }).problem, undefined);
  assert.equal(shape.resized(robot, "flup", 1, 0.5).parts.find((/** @type {any} */ p) => p.id === "flup").size[1], 3, "never thinner than 3 mm");
  assert.equal(shape.mirrorOf(robot, "flup").id, "frup");
  assert.equal(shape.mirrorOf(robot, "body"), null);
  assert.equal(shape.mirrorJoint(robot, "flhip").id, "frhip");
  const wheels = shape.resized(starters[1].robot, "wheell", 0, 80);
  assert.deepEqual(wheels.parts.find((/** @type {any} */ p) => p.id === "wheell").size, [80, 80, 10]);
});
