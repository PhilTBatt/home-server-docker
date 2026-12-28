// @ts-check
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const folder = mkdtempSync(join(tmpdir(), "robots-drive-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const built = await build({ stdin: { contents: 'export * as world from "./src/physics/world.ts"; export * as goals from "./src/robots/goals.ts"; export * as brain from "./src/robots/brain.ts"; export * as model from "./src/robots/model.ts"; export * as controls from "./src/robots/controls.ts"; export * as gait from "./src/robots/gait.ts"; export * as steer from "./src/robots/steer.ts"; export { starters } from "./src/robots/starters.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
writeFileSync(join(folder, "drive.mjs"), built.outputFiles[0].text);
const { world, goals, brain, model, controls, gait, steer, starters } = await import(pathToFileURL(join(folder, "drive.mjs")).href);
await world.ready();
const phone = await build({ stdin: { contents: 'export * as sheet from "./src/robots/ui/drive-sheet.tsx"; export * as api from "./src/robots/api.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
writeFileSync(join(folder, "phone.mjs"), phone.outputFiles[0].text);
const { sheet, api } = await import(pathToFileURL(join(folder, "phone.mjs")).href);

/** @param {any} value */
const copy = (value) => JSON.parse(JSON.stringify(value));
const robotOf = (/** @type {string} */ id) => copy(starters.find((/** @type {any} */ one) => one.id === id).robot);
const wheels = robotOf("two-wheeler");
const legs = robotOf("four-legger");
const arm = robotOf("arm");
const crawler = { ...robotOf("crawler"), brain: { kind: "pattern", hz: 1.5, waves: [{ amp: 0.9, phase: 0, mid: 0 }, { amp: 0.9, phase: 0, mid: 0 }] } };
const rests = model.motorJoints(crawler).map((/** @type {any} */ joint) => gait.restOf(joint) + 0);
const none = [0, 0, 0, 0, 0, 0];

/** @param {any} robot @param {any} set @param {[number, number[]][]} moves @param {any} [learnt] */
function driven(robot, set, moves, learnt) {
  const sim = world.createSim(robot, goals.flat);
  try {
    const hands = steer.createSteer(robot, set);
    if (learnt !== undefined) hands.use(learnt);
    const out = new Array(sim.motors).fill(0);
    /** @type {number[]} */
    const senses = [];
    /** @type {number[]} */
    const pose = [];
    let turned = 0;
    let before = 0;
    let least = 1;
    const seen = [];
    for (const [seconds, sticks] of moves) {
      const from = { ...sim.state() };
      const was = turned;
      for (let step = 0; step < Math.round(seconds / sim.dt); step += 1) {
        sim.senses(senses);
        hands.drive(sticks, sim.dt, senses, out);
        sim.step(out);
        pose.length = 0;
        sim.pose(pose);
        const heading = gait.headingOf(pose);
        turned += Math.atan2(Math.sin(heading - before), Math.cos(heading - before));
        before = heading;
        least = Math.min(least, sim.state().up);
      }
      const at = sim.state();
      seen.push({ x: at.x - from.x, z: at.z - from.z, turned: turned - was, out: [...out], least });
    }
    return seen;
  } finally {
    sim.free();
  }
}

test("what each motor does to begin with: wheels drive and steer, legs walk, and an arm's joints are on the right stick, the triggers and then the left", () => {
  assert.deepEqual(controls.firstControls(wheels), { axlel: { to: "left", flip: false }, axler: { to: "right", flip: false } });
  assert.deepEqual([...new Set(Object.values(controls.firstControls(legs)).map((/** @type {any} */ one) => one.to))], ["walk"]);
  assert.deepEqual(Object.values(controls.firstControls(arm)).map((/** @type {any} */ one) => one.to), ["rx", "ry", "triggers"]);
  assert.deepEqual([controls.controlRows(wheels, controls.firstControls(wheels)), controls.controlRows(legs, controls.firstControls(legs))], [[["Left stick", "Drives and steers"]], [["Left stick", "Drives and steers"]]]);
  assert.deepEqual(controls.controlRows(arm, controls.firstControls(arm)).map((/** @type {string[]} */ row) => row[0]), ["Right stick", "Triggers"]);
  assert.deepEqual(controls.walkersOf(legs, controls.firstControls(legs)), new Array(8).fill(true));
  for (const robot of [wheels, legs, arm]) {
    for (const joint of model.motorJoints(robot)) {
      const choices = controls.choicesFor(robot, joint);
      assert.ok(choices.includes(controls.firstControls(robot)[joint.id].to) && choices.includes("none"), joint.id);
      assert.equal(choices.includes("walk"), joint.kind === "servo", "only a servo can walk");
      assert.equal(choices.includes("left"), joint.kind === "spin", "only a wheel is a wheel");
    }
  }
  for (const id of controls.controlIds) assert.ok(controls.controlNames[id].length > 3, id);
});

test("a robot that can't be driven says why in plain words: no motors, legs with no beat yet, its own code, or nothing put on a stick", () => {
  const first = (/** @type {any} */ robot) => controls.cantDrive(robot, controls.firstControls(robot));
  const slab = { v: 1, parts: [wheels.parts[0]], joints: [], brain: { kind: "pattern", hz: 1, waves: [] } };
  assert.deepEqual([first(slab), first(legs), first(wheels), first(arm), first(crawler)], [controls.noMotorsSaid, controls.noBeatSaid, null, null, null]);
  assert.equal(first({ ...legs, brain: { kind: "code", source: "print(1)" } }), controls.codeSaid);
  assert.equal(first({ ...legs, brain: model.emptyNet(legs, 4) }), controls.noBeatSaid, "a net nobody has bred yet does nothing");
  const net = model.emptyNet(legs, 4);
  assert.equal(first({ ...legs, brain: { ...net, weights: net.weights.map(() => 0.5) } }), null);
  const off = Object.fromEntries(Object.keys(controls.firstControls(wheels)).map((id) => [id, { to: "none", flip: false }]));
  assert.equal(controls.cantDrive(wheels, off), controls.nothingSetSaid);
  const oneLeg = { ...controls.firstControls(legs), [model.motorJoints(legs)[0].id]: { to: "ry", flip: false } };
  assert.equal(controls.cantDrive(legs, oneLeg), null, "one joint on a stick is something to move");
});

test("the left stick drives and steers a robot with wheels: up is ahead, down is back, left turns left and right turns right, and let go it stops", () => {
  const set = controls.firstControls(wheels);
  const [ahead, back] = driven(wheels, set, [[1.5, [0, 1, 0, 0, 0, 0]], [2.5, [0, -1, 0, 0, 0, 0]]]);
  assert.ok(ahead.x > 0.2 && back.x < -0.2, `${ahead.x} then ${back.x} m`);
  const [left] = driven(wheels, set, [[1, [-1, 0, 0, 0, 0, 0]]]);
  const [right] = driven(wheels, set, [[1, [1, 0, 0, 0, 0, 0]]]);
  assert.ok(left.turned < -0.5 && right.turned > 0.5, `${left.turned} and ${right.turned}`);
  const [, away] = driven(wheels, set, [[0.25, [-1, 0, 0, 0, 0, 0]], [1, [0, 1, 0, 0, 0, 0]]]);
  assert.ok(away.z < -0.05, `after a turn to the left it goes off to its left, which is where its left wheel is: ${away.z} m`);
  assert.equal(gait.sideOf(model.motorJoints(wheels)[0]), "left");
  const [, stopped] = driven(wheels, set, [[1, [0, 1, 0, 0, 0, 0]], [1, none]]);
  assert.ok(Math.abs(stopped.x) < 0.04 && stopped.out.every((/** @type {number} */ one) => one === 0), `rolled on ${stopped.x} m`);
  const [still] = driven(wheels, set, [[1, [0.1, -0.1, 1, 1, 1, 1]]]);
  assert.ok(Math.abs(still.x) < 0.002, "a stick resting off its middle, and the sticks it isn't on, do nothing");
  const [turned] = driven(wheels, { axlel: { to: "left", flip: true }, axler: { to: "right", flip: true } }, [[1.5, [0, 1, 0, 0, 0, 0]]]);
  assert.ok(turned.x < -0.2, "the other way round is the other way round");
});

test("two wheels never get more than they can do: ahead and turning share the push, and neither passes full speed", () => {
  assert.deepEqual([steer.wheelsFrom(1, 0), steer.wheelsFrom(-1, 0), steer.wheelsFrom(0, 0)], [{ left: 1, right: 1 }, { left: -1, right: -1 }, { left: 0, right: 0 }]);
  for (let ahead = -1; ahead <= 1; ahead += 0.25) {
    for (let turn = -1; turn <= 1; turn += 0.25) {
      const { left, right } = steer.wheelsFrom(ahead, turn);
      assert.ok(Math.abs(left) <= 1 && Math.abs(right) <= 1 && Math.sign(left - right) === Math.sign(turn), `${ahead} ${turn}`);
    }
  }
  assert.deepEqual([steer.eased(steer.deadZone), steer.eased(1), steer.eased(-1), steer.eased(NaN)], [0, 1, -1, 0]);
  assert.ok(steer.eased(0.5) < 0.5, "gentle in the middle, so small pushes are small moves");
});

test("with a controller on the server and one on the browser, whichever's pushed drives, neither one's resting stops the other, and A is counted for each on its own", () => {
  const hands = steer.createHands();
  const full = [0, 1, 0, 0, 0, 0];
  assert.deepEqual(hands.now(0), none);
  assert.equal(hands.take("hub", none, 7, 0), false, "the first count heard is where it starts, not a press");
  assert.equal(hands.take("own", full, 0, 0), false);
  assert.equal(hands.take("hub", none, 7, 10), false, "two counts that differ aren't a press");
  assert.deepEqual(hands.now(10), full);
  assert.equal(hands.take("hub", none, 8, 20), true);
  assert.equal(hands.take("own", full, 0, 20), false);
  hands.take("hub", none, 8, 20 + steer.lostMs);
  assert.deepEqual([hands.now(20 + steer.lostMs), hands.now(21 + steer.lostMs)], [full, none], "one that's gone quiet lets go");
});

test("an arm goes where the stick pushes it and stays there when it's let go, and the two triggers push opposite ways", () => {
  const [first, second, third] = model.motorJoints(arm).map((/** @type {any} */ joint) => joint.id);
  const set = { [first]: { to: "rx", flip: false }, [second]: { to: "ry", flip: true }, [third]: { to: "triggers", flip: false } };
  const start = driven(arm, set, [[0.1, none]])[0].out;
  const [pushed, held, back] = driven(arm, set, [[0.3, [0, 0, 1, 1, 0, 1]], [0.5, none], [0.3, [0, 0, 0, 0, 1, 0]]]);
  assert.ok(pushed.out[0] > start[0] + 0.3 && pushed.out[1] < start[1] - 0.3 && pushed.out[2] > start[2] + 0.3, JSON.stringify([start, pushed.out]));
  assert.deepEqual(held.out, pushed.out);
  assert.ok(back.out[2] < held.out[2] - 0.3 && back.out[0] === held.out[0]);
  const [far] = driven(arm, set, [[5, [0, 0, 1, 0, 0, 0]]]);
  assert.equal(far.out[0], 1, "and stops at the end of its range");
});

test("legs walk to their own brain's beat, exactly as they do in the studio when they're pushed straight ahead, and stand as they were built with the stick let go", () => {
  const walk = gait.walkOf(crawler);
  const own = brain.driveOf(crawler);
  for (const t of [0, 0.13, 0.5, 2.2]) {
    /** @type {number[]} */
    const a = [];
    /** @type {number[]} */
    const b = [];
    walk(t, gait.plain.ahead, 1, 1, [], a);
    own(t, [], b);
    a.forEach((one, at) => assert.ok(Math.abs(one - b[at]) < 1e-12, `${t}: ${a} and ${b}`));
    walk(t, gait.plain.ahead, 1, 0, [], a);
    assert.deepEqual(a.map((one) => one + 0), rests);
  }
});

test("a robot with legs is tried at different strides until it goes each way, the same ones every time, and then the stick steers it: left, right, ahead and back, without falling over", () => {
  const simOf = () => world.createSim(crawler, goals.flat);
  const learnt = gait.findGait(simOf, crawler, [true, true]);
  assert.deepEqual(gait.findGait(simOf, crawler, [true, true]), learnt);
  assert.deepEqual(gait.readGait(copy(learnt)), learnt);
  const set = controls.firstControls(crawler);
  const go = (/** @type {number} */ x, /** @type {number} */ y) => driven(crawler, set, [[3, [x, y, 0, 0, 0, 0]]], learnt)[0];
  const [ahead, back, left, right] = [go(0, 1), go(0, -1), go(-1, 0), go(1, 0)];
  assert.ok(ahead.x > 0.08, `ahead ${ahead.x} m`);
  assert.ok(back.x < -0.03, `back ${back.x} m`);
  assert.ok(left.turned < -0.25 && right.turned > 0.25, `left ${left.turned}, right ${right.turned}`);
  for (const one of [ahead, back, left, right]) assert.ok(one.least > gait.standsAbove, `it tipped to ${one.least}`);
  const [, still] = driven(crawler, set, [[1, [0, 1, 0, 0, 0, 0]], [1, none]], learnt);
  assert.deepEqual(still.out.map((/** @type {number} */ one) => one + 0), rests, "it stands again when it's let go");
});

test("only a gait in its own shape and range is taken", () => {
  assert.deepEqual(gait.readGait(gait.plain), gait.plain);
  for (const bad of [null, [], {}, { ...gait.plain, up: gait.plain.ahead }, { ...gait.plain, left: null }, { ...gait.plain, left: { ...gait.plain.left, left: 9 } }, { ...gait.plain, left: { ...gait.plain.left, beat: NaN } }, { ...gait.plain, left: { ...gait.plain.left, apart: -0.1 } }, { ...gait.plain, left: { ...gait.plain.left, more: 1 } }]) assert.equal(gait.readGait(bad), null, JSON.stringify(bad));
});

test("the phone reads only its own kind of answer about a drive, and says what's on the TV and whether the controller's there in the hub's own words", async () => {
  const now = { driving: { robot: "0000000a", name: "Walker", since: "x" }, pad: "there", padSay: "Your controller's connected." };
  assert.deepEqual(api.readDriveNow(now), { driving: { robot: "0000000a", name: "Walker" }, padSay: "Your controller's connected." });
  assert.deepEqual(api.readDriveNow({ driving: null, padSay: "None yet." }), { driving: null, padSay: "None yet." });
  for (const bad of [null, {}, { driving: null }, { driving: 7, padSay: "x" }, { driving: { robot: "../x" }, padSay: "x" }]) assert.equal(api.readDriveNow(bad), null, JSON.stringify(bad));
  assert.equal(api.readDriveOn(now), null, "starting one always says what came of it");
  assert.equal(api.readDriveOn({ ...now, say: "It's on." })?.say, "It's on.");
  assert.deepEqual([sheet.nowWords(api.readDriveNow(now), "0000000a"), sheet.nowWords(api.readDriveNow(now), "0000000b"), sheet.nowWords({ driving: null, padSay: "x" }, "0000000a"), sheet.nowWords(null, null)], ["It's on the TV now. Your controller's connected.", "Walker is on the TV now. Your controller's connected.", null, null]);
  const own = { axlel: { to: "rx", flip: true } };
  assert.deepEqual([api.readKeptControls({ controls: null }), api.readKeptControls({ controls: own }), api.readKeptControls({ controls: null, aside: "2026-12-28T08:00:00.000Z" }), api.readKeptControls({ controls: { axlel: { to: "fly", flip: true } } }), api.readKeptControls({})], [{ controls: null }, { controls: own }, { controls: null, aside: "2026-12-28T08:00:00.000Z" }, null, null]);
  assert.deepEqual([sheet.controlWords({ to: "rx", flip: true }), sheet.controlWords({ to: "rx", flip: false }), sheet.controlWords({ to: "walk", flip: true }), sheet.controlWords({ to: "none", flip: true })], ["Right stick, side to side, the other way round", "Right stick, side to side", "Walks to its own beat", "Stays still"], "a leg's beat has no other way round, so none is offered");
});

test("the phone asks for each thing at its own address, with only what the hub takes, and says the hub's own words when it's refused", async () => {
  /** @type {any[]} */
  const asked = [];
  /** @type {any} */
  let answer = { status: 200, json: { driving: null, padSay: "None yet.", say: "It's on the wall.", controls: null } };
  const hub = api.createHub(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => (asked.push([method, path, body]), answer));
  await hub.driveNow();
  await hub.driveOn("0000000a");
  await hub.driveStop();
  await hub.controls("0000000a");
  await hub.setControls("0000000a", null);
  assert.deepEqual(await hub.onWall("0000000b"), { ok: true, value: "It's on the wall." });
  await hub.onWall(null);
  assert.deepEqual(asked, [["GET", "/api/robots/drive", undefined], ["POST", "/api/robots/drive", { robot: "0000000a" }], ["POST", "/api/robots/drive/stop", {}], ["GET", "/api/robots/0000000a/controls", undefined], ["PUT", "/api/robots/0000000a/controls", { controls: null }], ["POST", "/api/robots/wall", { run: "0000000b" }], ["POST", "/api/robots/wall", {}]]);
  answer = { status: 409, json: { error: controls.noBeatSaid } };
  assert.deepEqual(await hub.driveOn("0000000a"), { ok: false, why: "refused", words: controls.noBeatSaid });
});
