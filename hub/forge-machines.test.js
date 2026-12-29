// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled, manifold, part } from "./forge-rig.js";

const model = await bundled("./src/forge/model.ts");
const motion = await bundled("./src/forge/motion.ts");
const pose = await bundled("./src/forge/pose.ts");
const machines = await bundled("./src/forge/machines.ts");
const running = await bundled("./src/forge/running.ts");
const shelf = await bundled("./src/forge/shelf.ts");
const checking = await bundled("./src/forge/checking.ts");
const panel = await bundled("./src/forge/ui/machines-panel.tsx");
const { dragged } = await bundled("./src/forge/ui/stage.tsx");
const { createEngine } = await bundled("./src/forge/engine.ts");
const wasm = await manifold();
const engine = createEngine(wasm);

/** @param {any} design */
function read(design) {
  const done = model.readDesign(JSON.parse(JSON.stringify(design)));
  assert.equal(done.problem, undefined);
  return done.design;
}
/** @param {any} design */
function run(design) {
  const ready = read(design);
  const built = engine.build(ready);
  assert.deepEqual(built.problems, []);
  const tape = running.runDesign(built, ready);
  const checks = checking.checkDesign(wasm, built, ready);
  built.free();
  /** @param {string} id */
  const of = (id) => tape.frames.map((/** @type {number[]} */ frame) => frame[tape.joints.indexOf(id)]);
  return { tape, of, checks, design: ready };
}
/** @param {string} id */
const made = (id) => machines.assemblyDesign(model.emptyDesign(), machines.machines.find((/** @type {any} */ one) => one.id === id).make());
const boxAt = (/** @type {number[]} */ min, /** @type {number[]} */ max) => ({ min, max });
/** @param {number} a @param {number} b @param {number} within */
const close = (a, b, within) => assert.ok(Math.abs(a - b) <= within, `${a} is not within ${within} of ${b}`);
const joint = (/** @type {string} */ id, /** @type {string} */ partId, /** @type {string | null} */ on, /** @type {string} */ kind, /** @type {number[]} */ at, /** @type {string} */ axis, more = {}) => ({ id, part: partId, on, kind, at, axis, min: null, max: null, spring: "none", free: false, ...more });

test("a part turns about its joint, slides along it, and rides on whatever its joint sits on", () => {
  const design = read({ ...model.emptyDesign(), parts: [part("arm", { kind: "box", size: [40, 4, 4] }, [20, 0, 0]), part("hand", { kind: "box", size: [4, 4, 4] }, [40, 0, 0]), part("still", { kind: "box", size: [4, 4, 4] }, [0, 50, 0])], joints: [joint("arm-turn", "arm", null, "turn", [0, 0, 0], "z"), joint("hand-slide", "hand", "arm", "slide", [0, 0, 0], "x")] });
  const poses = motion.posesOf(design, { "arm-turn": 90, "hand-slide": 5 });
  const at = (/** @type {string} */ id) => pose.apply(poses[id], [0, 0, 0]).map((/** @type {number} */ one) => Math.round(one * 1000) / 1000);
  assert.deepEqual(at("arm"), [0, 20, 0]);
  assert.deepEqual(at("hand"), [0, 45, 0], "the hand slides along the arm's own length, wherever the arm has turned to");
  assert.deepEqual(at("still"), [0, 50, 0]);
  assert.deepEqual(motion.posesOf(design, {}).arm, pose.placed([20, 0, 0], [0, 0, 0]));
});

test("a gear link sets one joint from another, and a planet's turn is measured from its carrier", () => {
  const design = read({ ...model.emptyDesign(), parts: ["a", "b", "c"].map((id, at) => part(id, { kind: "cylinder", r: 4, h: 4 }, [at * 20, 0, 0])), joints: ["a", "b", "c"].map((id, at) => joint(`${id}-turn`, id, null, "turn", [at * 20, 0, 0], "z")), links: [{ kind: "ratio", from: "a-turn", to: "b-turn", ratio: 0.25, frame: null }, { kind: "ratio", from: "a-turn", to: "c-turn", ratio: -2, frame: "b-turn" }] });
  const joined = motion.linked(design, { "a-turn": 100, "b-turn": 0, "c-turn": 0 }, new Set(["a-turn"]));
  assert.deepEqual([joined.problem, joined.values["b-turn"], joined.values["c-turn"]], [null, 25, -150]);
  assert.deepEqual(motion.ratioWords({ ...design, drive: [{ joint: "a-turn", by: "motor", from: 0, to: 360, rpm: 60 }] }), ["For each turn of Example a, Example b turns 0.25 times the same way. At 60 turns a minute, Example b does 15.", "For each turn of Example a, Example c turns twice the other way, both measured from Example b. At 60 turns a minute, Example c does 90, measured from Example b."]);
});

test("the speed said for a planet on a turning carrier is the one it turns at, not the sun's times its ratio", () => {
  const design = read(shelf.things.find((/** @type {any} */ one) => /planet/i.test(one.name)).make());
  const words = motion.ratioWords(design).filter((/** @type {string} */ one) => /planet/i.test(one.split(",")[1]) && /measured from/.test(one));
  assert.ok(words.length > 0);
  for (const line of words) assert.match(line, /At 60 turns a minute, .* does 45, measured from /);
});

test("a design that had a ratchet in it isn't still meant to stop once the ratchet's gone and something else drives it", () => {
  const added = (/** @type {any} */ design, /** @type {string} */ id) => model.applyOps(design, machines.assemblyOps(design, machines.machines.find((/** @type {any} */ one) => one.id === id).make(), [0, 0, 0])).design;
  const ratchet = added(model.emptyDesign(), "ratchet");
  assert.equal(ratchet.ends, "stops");
  const bare = model.applyOps(ratchet, ratchet.parts.map((/** @type {any} */ one) => ({ op: "remove", id: one.id }))).design;
  assert.deepEqual([bare.parts, bare.drive, bare.ends], [[], [], "stops"]);
  assert.equal(added(bare, "gears").ends, "runs");
  assert.equal(added(bare, "ratchet").ends, "stops");
  assert.equal(added(ratchet, "gears").ends, "stops", "a second machine beside a working ratchet leaves it be");
  const gear = (/** @type {string} */ id, /** @type {number} */ x) => part(id, { kind: "gear", teeth: 16, module: 1.5, h: 6, bore: 4 }, [x, 0, 0]);
  const rack = part("bar", { kind: "rack", teeth: 12, module: 1.5, h: 6, back: 4 }, [0, 60, 0]);
  const loose = read({ ...bare, parts: [gear("a", 0), gear("b", 40), rack] });
  for (const to of ["b", "bar"]) {
    const meshed = machines.meshOps(loose, "a", to);
    assert.equal(meshed.problem, undefined);
    assert.equal(model.applyOps(loose, meshed.ops).design.ends, "runs", to);
  }
  const turned = ratchet.drive[0].joint;
  const wheel = ratchet.joints.find((/** @type {any} */ one) => one.id === turned);
  const slid = machines.jointOps(ratchet, wheel.part, "slide", "x", null, boxAt([-10, -10, 0], [10, 10, 6]));
  assert.equal(model.applyOps(ratchet, slid.ops).design.ends, "runs", "its own drive swapped for a plain slide");
  const jointed = machines.jointOps(loose, "a", "turn", "z", null, boxAt([-10, -10, 0], [10, 10, 6]));
  assert.equal(model.applyOps(loose, jointed.ops).design.ends, "runs");
});

test("the drive is cut into small steps, capped, with the time each takes from its speed", () => {
  const design = read({ ...made("gears"), drive: [{ joint: "gear-a-turn", by: "motor", from: 0, to: 90, rpm: 30 }] });
  const frames = motion.framesOf(design);
  assert.deepEqual([frames.length, frames[0].value, frames[30].value], [31, 0, 90]);
  close(motion.secondsOf(design, frames)[1], 3 / 180, 1e-9);
  const long = motion.framesOf({ ...design, drive: [{ joint: "gear-a-turn", by: "motor", from: 0, to: 36000, rpm: 30 }] });
  assert.ok(long.length <= motion.mostFrames + 1, `${long.length} frames`);
});

test("the pair of gears runs two whole turns without touching, and stops with the place when the gears are pushed too close", () => {
  const good = run(made("gears"));
  assert.deepEqual([good.tape.stop, good.tape.frames.length], [null, 241]);
  close(good.of("gear-b-turn")[240], -360, 1e-6);
  assert.deepEqual(good.checks.filter((/** @type {any} */ one) => one.answer !== "fine" && one.group !== "cost"), []);
  assert.match(good.checks.find((/** @type {any} */ one) => one.id.startsWith("teeth-")).say, /^Small gear and Big gear have 0\.\d+ mm of play between their teeth: right for gears printed apart and put together, too close to print in place\.$/);
  assert.deepEqual(panel.runCheck(good.design, good.tape).map((/** @type {any} */ one) => [one.answer, one.say]), [["fine", "It runs all the way with nothing in the way."]]);
  const tight = made("gears");
  tight.parts[1].at = [34.5, 0, 0];
  tight.joints[1].at = [34.5, 0, 0];
  const bad = run(tight);
  assert.deepEqual([bad.tape.stop.frame, bad.tape.stop.say], [0, "Small gear and Big gear are in each other's way before it starts."]);
  assert.ok(bad.tape.stop.at.min[0] > 5 && bad.tape.stop.at.max[0] < 20, "the place is between the two gears");
  assert.equal(panel.runCheck(bad.design, bad.tape)[0].answer, "problem");
});

test("meshing two gears puts them the right distance apart with the teeth interlocked, wherever they were and however they were turned", () => {
  for (const [at, turn] of [[[40, 3, 0], 0], [[-25, 31, 0], 17], [[2, -60, 0], 123.4]]) {
    let design = read({ ...model.emptyDesign(), parts: [{ ...part("big", { kind: "gear", teeth: 30, module: 1.5, h: 6, bore: 2.6 }), turn: [0, 0, 7.3] }, { ...part("small", { kind: "gear", teeth: 14, module: 1.5, h: 6, bore: 2.6 }, at), turn: [0, 0, turn] }] });
    const meshed = machines.meshOps(design, "small", "big");
    assert.equal(meshed.problem, undefined);
    design = model.applyOps(design, meshed.ops).design;
    const small = design.parts[1];
    close(Math.hypot(small.at[0], small.at[1]), 1.5 * 22, 0.01);
    assert.deepEqual(design.links, [{ kind: "ratio", from: "big-turn", to: "small-turn", ratio: -2.142857, frame: null }]);
    const ran = run({ ...design, drive: [{ joint: "big-turn", by: "motor", from: 0, to: 360, rpm: 30 }] });
    assert.equal(ran.tape.stop, null, `at ${at} turned ${turn}`);
  }
  const odd = read({ ...model.emptyDesign(), parts: [part("a", { kind: "gear", teeth: 20, module: 1.5, h: 6, bore: 2 }), part("b", { kind: "gear", teeth: 20, module: 2, h: 6, bore: 2 }, [50, 0, 0]), part("box", { kind: "box", size: [5, 5, 5] }, [0, 50, 0])] });
  assert.match(machines.meshOps(odd, "a", "b").problem, /different sizes \(module 1\.5 and 2\), so they can't mesh/);
  assert.match(machines.meshOps(odd, "box", "b").problem, /Example box isn't a gear/);
  assert.match(machines.meshOps(odd, "a", "box").problem, /Example box isn't a gear or a rack/);
});

test("a gear meshed with a rack slides it without the teeth touching, and the ready-made one does the same", () => {
  let design = read({ ...model.emptyDesign(), parts: [part("rack", { kind: "rack", teeth: 20, module: 1.5, h: 6, back: 4 }, [10, 5, 0]), { ...part("gear", { kind: "gear", teeth: 18, module: 1.5, h: 6, bore: 2.6 }, [17.3, 40, 0]), turn: [0, 0, 33] }] });
  const meshed = machines.meshOps(design, "gear", "rack");
  assert.equal(meshed.problem, undefined);
  design = model.applyOps(design, meshed.ops).design;
  assert.deepEqual(design.parts[1].at.slice(0, 2), [17.3, 5 + 13.5]);
  const ran = run(design);
  assert.equal(ran.tape.stop, null);
  close(ran.of("rack-slide")[ran.tape.frames.length - 1] - ran.of("rack-slide")[0], (Math.PI * 1.5 * 18) / 2, 0.01);
  assert.equal(run(made("rack")).tape.stop, null);
  assert.deepEqual(motion.ratioWords(design), ["Each turn of Example gear moves Example rack 84.8 mm."]);
});

test("meshing again after the teeth change puts the new ratio in, whichever way round the pair was linked", () => {
  const pair = (/** @type {any} */ gear, /** @type {any} */ other) => read({ ...model.emptyDesign(), parts: [part("other", { module: 1.5, h: 6, ...other }), part("gear", { kind: "gear", teeth: 18, module: 1.5, h: 6, bore: 2.6, ...gear }, [0, 40, 0])] });
  const mesh = (/** @type {any} */ design) => {
    const meshed = machines.meshOps(design, "gear", "other");
    assert.equal(meshed.problem, undefined);
    return model.applyOps(design, meshed.ops).design;
  };
  const set = (/** @type {any} */ design, /** @type {string} */ id, /** @type {string} */ key, /** @type {number} */ value) => model.applyOps(design, [{ op: "set", id, path: [], key, value }]).design;
  const rack = { kind: "rack", teeth: 20, back: 4 };
  let design = mesh(pair({}, rack));
  close(design.links[0].ratio, (Math.PI * 1.5 * 18) / 360, 1e-6);
  design = mesh(set(set(design, "gear", "module", 2), "other", "module", 2));
  assert.equal(design.links.length, 1);
  close(design.links[0].ratio, (Math.PI * 2 * 18) / 360, 1e-6);
  assert.equal(run(design).tape.stop, null);
  const backwards = { ...design, links: [{ kind: "ratio", from: "other-slide", to: "gear-turn", ratio: 9, frame: null }] };
  const turned = mesh(backwards);
  assert.deepEqual([turned.links.length, turned.links[0].from], [1, "other-slide"]);
  close(turned.links[0].ratio, 360 / (Math.PI * 2 * 18), 1e-6);
  const gears = mesh(pair({}, { kind: "gear", teeth: 36, bore: 2.6 }));
  assert.equal(gears.links[0].ratio, -2);
  const fewer = { ...gears, parts: gears.parts.map((/** @type {any} */ one) => (one.id === "other" ? { ...one, shape: { ...one.shape, teeth: 27 } } : one)) };
  assert.deepEqual([mesh(fewer).links.map((/** @type {any} */ link) => link.ratio), run(mesh(fewer)).tape.stop], [[-1.5], null]);
  assert.equal(machines.meshOps(gears, "gear", "other").ops.some((/** @type {any} */ op) => op.op === "link" || op.op === "unlink"), false, "nothing changed, so the link is left alone");
});

test("a gear meshed with another is let go by the one it was with, and the drive follows it", () => {
  const gear = (/** @type {string} */ id, /** @type {number} */ teeth, /** @type {number[]} */ at) => part(id, { kind: "gear", teeth, module: 1.5, h: 6, bore: 2.6 }, at);
  const mesh = (/** @type {any} */ design, /** @type {string} */ mover, /** @type {string} */ other) => {
    const meshed = machines.meshOps(design, mover, other);
    assert.equal(meshed.problem, undefined);
    return model.applyOps(design, meshed.ops).design;
  };
  let design = read({ ...model.emptyDesign(), parts: [gear("a", 30, [0, 0, 0]), gear("b", 15, [40, 0, 0]), gear("c", 20, [100, 60, 0])] });
  design = mesh(design, "b", "a");
  assert.equal(design.drive[0].joint, "a-turn");
  design = mesh(design, "b", "c");
  assert.deepEqual(design.links.map((/** @type {any} */ link) => [link.from, link.to]), [["c-turn", "b-turn"]]);
  assert.deepEqual(design.drive.map((/** @type {any} */ phase) => phase.joint), ["c-turn"]);
  const ran = run(design);
  assert.equal(ran.tape.stop, null);
  assert.ok(Math.abs(ran.of("b-turn").at(-1)) > 700, "and it turns");
  const chain = mesh(mesh(read({ ...model.emptyDesign(), parts: [gear("a", 30, [0, 0, 0]), gear("b", 15, [40, 0, 0]), gear("c", 20, [100, 0, 0])] }), "b", "a"), "c", "b");
  assert.equal(chain.links.length, 2, "a third gear on the end of the train takes nothing away");
  assert.equal(mesh(chain, "b", "a").links.length, 2, "nor does meshing again what's already where it should be");
});

test("a rack or a gear that already moves another way is refused, and the ready-made pair stays inside the rack's own ends", () => {
  const pair = () => read({ ...model.emptyDesign(), parts: [part("rack", { kind: "rack", teeth: 12, module: 1.5, h: 6, back: 4 }), part("gear", { kind: "gear", teeth: 20, module: 1.5, h: 6, bore: 2.6 }, [0, 40, 0])] });
  const joint = (/** @type {string} */ id, /** @type {string} */ kind, /** @type {string} */ axis) => ({ id: `${id}-joint`, part: id, on: null, kind, at: [0, 0, 0], axis, min: null, max: null });
  for (const [id, kind, axis] of [["rack", "slide", "z"], ["rack", "slide", "y"], ["gear", "turn", "x"]]) assert.match(machines.meshOps({ ...pair(), joints: [joint(id, kind, axis)] }, "gear", "rack").problem, new RegExp(`Example ${id} already moves another way`));
  const meshed = machines.meshOps(pair(), "gear", "rack");
  const design = model.applyOps(pair(), meshed.ops).design;
  const { min, max } = design.joints.find((/** @type {any} */ one) => one.id === "rack-slide");
  const ran = run(design);
  assert.equal(ran.tape.stop, null);
  for (const at of ran.of("rack-slide")) assert.ok(at >= min - 1e-6 && at <= max + 1e-6, `${at} is past its ends`);
  assert.ok(Math.max(...ran.of("rack-slide")) > max - 0.5, "and uses nearly all of it");
});

test("a rack that only slides one way is driven the way it can go", () => {
  const start = read({ ...model.emptyDesign(), parts: [part("rack", { kind: "rack", teeth: 12, module: 1.5, h: 6, back: 4 }), part("gear", { kind: "gear", teeth: 20, module: 1.5, h: 6, bore: 2.6 }, [0, 40, 0])] });
  for (const [min, max] of [[0, 15], [-15, 0], [-15, 15]]) {
    const own = { id: "rack-joint", part: "rack", on: null, kind: "slide", at: [0, 0, 0], axis: "x", min, max, spring: "none", free: false };
    const meshed = machines.meshOps({ ...start, joints: [own] }, "gear", "rack");
    const applied = model.applyOps({ ...start, joints: [own] }, meshed.ops);
    assert.ok("design" in applied, JSON.stringify(applied));
    const design = applied.design;
    const ran = run(design);
    const at = ran.of("rack-joint");
    assert.ok(Math.max(...at) - Math.min(...at) > (max - min) * 0.9, `${min} to ${max} moves`);
    assert.ok(Math.min(...at) >= min - 1e-6 && Math.max(...at) <= max + 1e-6, `${min} to ${max} stays inside`);
  }
});

test("a part changed from turning to sliding is driven as a slide, and back again", () => {
  const box = boxAt([-10, -10, 0], [10, 10, 10]);
  let design = read({ ...model.emptyDesign(), parts: [part("block", { kind: "box", size: [20, 20, 10] })] });
  for (const [kind, from, to] of [["turn", 0, 360], ["slide", -20, 20], ["turn", 0, 360]]) {
    const { ops } = machines.jointOps(design, "block", kind, kind === "turn" ? "z" : "x", null, box);
    design = model.applyOps(design, ops).design;
    assert.deepEqual([design.joints.length, design.joints[0].kind, design.drive.map((/** @type {any} */ phase) => [phase.from, phase.to])], [1, kind, [[from, to]]]);
  }
});

test("a rod still reaches when the answer is closer to a joint's end than one step of the search", () => {
  const design = read({ ...model.emptyDesign(), parts: [part("arm", { kind: "box", size: [4, 4, 4] }), part("block", { kind: "box", size: [4, 4, 4] })], joints: [{ id: "arm-slide", part: "arm", on: null, kind: "slide", at: [0, 0, 0], axis: "x", min: null, max: null, spring: "none", free: false }, { id: "block-slide", part: "block", on: null, kind: "slide", at: [0, 0, 0], axis: "x", min: 0, max: 40, spring: "none", free: false }], links: [{ kind: "rod", from: { part: "arm", at: [0, 0, 0] }, to: { part: "block", at: [30, 0, 0] }, solve: "block-slide", rod: null }] });
  const near = motion.linked(design, { "arm-slide": 0.1, "block-slide": 0.3 }, new Set());
  assert.equal(near.problem, null);
  close(near.values["block-slide"], 0.1, 1e-6);
});

test("the hinge folds flat, the block slides its rail, and the crank turns a slider back and forth by twice its throw", () => {
  const hinge = run(made("hinge"));
  assert.deepEqual([hinge.tape.stop, hinge.of("leaf-b-turn")[hinge.tape.frames.length - 1]], [null, -180]);
  assert.deepEqual(hinge.checks.filter((/** @type {any} */ one) => one.answer === "problem"), []);
  assert.match(hinge.checks.find((/** @type {any} */ one) => one.id === "gaps").say, /at least the gap of 0\.3 mm/);
  const slider = run(made("slider"));
  assert.deepEqual([slider.tape.stop, slider.checks.filter((/** @type {any} */ one) => one.answer !== "fine" && one.group !== "cost")], [null, []]);
  const crank = run(made("crank"));
  assert.equal(crank.tape.stop, null);
  const travel = crank.of("piston-slide");
  close(Math.max(...travel) - Math.min(...travel), 24, 0.05);
  const tight = made("hinge");
  tight.gap = 0.05;
  const stuck = run(tight);
  assert.ok(stuck.checks.some((/** @type {any} */ one) => one.id.startsWith("gap-") && /only 0\.05 mm between them: under the gap/.test(one.say)) === false, "a design is held to its own gap");
});

test("a sprung follower rides the cam out and back by its lift, and is never pushed further in one step than a gentle push", () => {
  const cam = run(made("cam"));
  assert.equal(cam.tape.stop, null);
  const travel = cam.of("follower-slide");
  close(Math.max(...travel), 8 - 0.3, 0.35);
  close(Math.min(...travel), -0.2, 0.2);
  for (let at = 1; at < travel.length; at += 1) assert.ok(travel[at] - travel[at - 1] <= running.pushMost.slide + 1e-6, `pushed ${travel[at] - travel[at - 1]} mm in one step`);
  assert.deepEqual([running.pushMost.turn, running.pushMost.slide], [6, 0.8]);
});

test("a machine dragged by any of its parts goes as one and still works, and a part whose place is typed takes its own turning point", () => {
  for (const { id } of machines.machines) {
    const before = made(id);
    const drag = (/** @type {any} */ one) => motion.dragOps(before, one.id, [one.at[0] + 31.5, one.at[1] - 12, one.at[2]]);
    for (const one of before.parts) assert.deepEqual(drag(one), drag(before.parts[0]), `${id} by ${one.id}`);
    const after = model.applyOps(before, drag(before.parts[0])).design;
    assert.deepEqual(after.parts.map((/** @type {any} */ one, /** @type {number} */ at) => [0, 1].map((k) => Number((one.at[k] - before.parts[at].at[k]).toFixed(3)))), before.parts.map(() => [31.5, -12]));
    assert.equal(run(after).tape.stop?.say, id === "ratchet" ? "It stops here: Ratchet wheel hits Pawl." : undefined, id);
  }
  for (const thing of shelf.things) {
    const design = thing.make();
    for (const one of design.parts) assert.equal(motion.workingWith(design, one.id).length, design.parts.length, `${thing.id} by ${one.id}`);
  }
  const lifted = model.applyOps(made("crank"), motion.dragOps(made("crank"), "crank-base", [0, 0, 5])).design;
  assert.deepEqual([lifted.parts.map((/** @type {any} */ one) => one.at[2]), lifted.links[0].from.at, run(lifted).tape.stop], [[5, "3+gap+5", "3+gap+5", "7+2*gap+5"], [12, 0, 13], null]);
  const two = read({ ...model.emptyDesign(), parts: [part("base", { kind: "box", size: [60, 60, 4] }), part("door", { kind: "box", size: [30, 2, 30] }, [0, 0, 4]), part("loose", { kind: "box", size: [5, 5, 5] }, [50, 50, 0])], joints: [joint("door-turn", "door", "base", "turn", [-15, 0, 4], "z")] });
  assert.deepEqual([motion.workingWith(two, "door"), motion.workingWith(two, "base"), motion.workingWith(two, "loose")], [["base", "door"], ["base", "door"], ["loose"]]);
  const typed = model.applyOps(two, [{ op: "move", id: "door", at: [7, 3, 4] }]).design;
  assert.deepEqual([typed.joints[0].at, typed.parts[0].at], [[-8, 3, 4], [0, 0, 0]]);
  assert.deepEqual(model.applyOps(two, [{ op: "move", id: "base", at: [7, 3, 0] }]).design.joints[0].at, [-15, 0, 4], "typing the base's place moves the base and nothing else");
  assert.deepEqual(dragged(two, "loose", [60, 50, 0]), { ops: [{ op: "move", id: "loose", at: [60, 50, 0] }], more: {} });
  assert.equal(dragged(two, "door", [1, 0, 4]).more.say, "Both parts moved together. To move just one, tap More under its name and type its place.");
  assert.equal(dragged(made("crank"), "rod", [1, 0, 4]).more.label, "moved Connecting rod and what works with it");
});

test("a part fixed to something still is as still as it is, and one fixed to something that moves goes with it", () => {
  const design = { ...model.emptyDesign(), parts: [part("base", { kind: "box", size: [60, 60, 4] }), part("rim", { kind: "box", size: [60, 4, 8] }, [0, 28, 3]), part("arm", { kind: "box", size: [40, 4, 4] }, [0, 0, 5]), part("knob", { kind: "box", size: [4, 4, 4] }, [18, 0, 9])], joints: [joint("rim-held", "rim", "base", "fixed", [0, 0, 0], "z"), joint("arm-turn", "arm", "rim", "turn", [0, 0, 0], "z"), joint("knob-held", "knob", "arm", "fixed", [0, 0, 0], "z")], drive: [{ joint: "arm-turn", by: "hand", from: 0, to: 45, rpm: 20 }] };
  assert.equal(run(design).tape.stop, null, "the rim is sunk into the base it's fixed to, and neither moves");
  const stopped = run({ ...design, parts: [...design.parts, part("post", { kind: "box", size: [4, 4, 20] }, [14, 14, 0])] }).tape.stop;
  assert.equal(stopped.say, "It stops here: Example arm hits Example post.");
  const knob = run({ ...design, parts: [...design.parts, part("bar", { kind: "box", size: [4, 4, 4] }, [13, 13, 9.5])] }).tape.stop;
  assert.equal(knob.say, "It stops here: Example knob hits Example bar.");
});

test("the ratchet clicks round one way with the pawl riding over each tooth, and jams when it's turned back", () => {
  const ratchet = run(made("ratchet"));
  const wheel = ratchet.of("wheel-turn");
  const pawl = ratchet.of("pawl-turn");
  assert.ok(Math.max(...wheel) === 90, "it turns the whole quarter the free way");
  let drops = 0;
  for (let at = 1; at < 31; at += 1) if (pawl[at] - pawl[at - 1] > 5) drops += 1;
  assert.equal(drops, 3, "the pawl clicks down once a tooth: three teeth in 90 degrees");
  assert.equal(ratchet.tape.stop.say, "It stops here: Ratchet wheel hits Pawl.");
  assert.ok(wheel[wheel.length - 1] > 60 && wheel[wheel.length - 1] < 90, "it jams within a tooth of turning back");
  const check = panel.runCheck(ratchet.design, ratchet.tape)[0];
  assert.deepEqual([check.answer, check.say], ["fine", "It stops here: Ratchet wheel hits Pawl. That's what it's for."]);
  const noPawl = made("ratchet");
  noPawl.parts = noPawl.parts.filter((/** @type {any} */ one) => one.id !== "pawl");
  noPawl.joints = noPawl.joints.filter((/** @type {any} */ one) => one.part !== "pawl");
  const free = run(noPawl);
  assert.equal(free.tape.stop, null);
  assert.equal(panel.runCheck(free.design, free.tape)[0].say, "It ran all the way, and it's meant to stop part way: whatever should catch isn't catching.");
});

test("a ready-made machine goes onto a bed that already has one, beside it, with names of its own, as checked changes", () => {
  let design = made("gears");
  const ops = machines.assemblyOps(design, machines.machines.find((/** @type {any} */ one) => one.id === "gears").make(), [80, 0, 0]);
  const done = model.applyOps(design, ops);
  assert.equal(done.problem, undefined);
  design = done.design;
  assert.deepEqual(design.parts.map((/** @type {any} */ one) => [one.id, one.name, one.at[0]]), [["gear-a", "Small gear", 0], ["gear-b", "Big gear", 36], ["gear-a-2", "Small gear 2", 80], ["gear-b-2", "Big gear 2", 116]]);
  assert.deepEqual(design.joints.map((/** @type {any} */ one) => [one.id, one.part, one.at[0]]), [["gear-a-turn", "gear-a", 0], ["gear-b-turn", "gear-b", 36], ["gear-a-turn-2", "gear-a-2", 80], ["gear-b-turn-2", "gear-b-2", 116]]);
  assert.deepEqual(design.links[1], { kind: "ratio", from: "gear-a-turn-2", to: "gear-b-turn-2", ratio: -0.5, frame: null });
  assert.equal(design.drive[0].joint, "gear-a-turn", "what was driven before still is");
  const jointed = machines.jointOps(read({ ...model.emptyDesign(), parts: [part("door", { kind: "box", size: [30, 2, 40] })] }), "door", "turn", "z", null, { min: [-15, -1, 0], max: [15, 1, 40] });
  assert.deepEqual(jointed.ops[0].joint, { id: "door-turn", part: "door", on: null, kind: "turn", at: [0, 0, 20], axis: "z", min: null, max: null, spring: "none", free: false });
  assert.equal(jointed.say, "Example door now turns about z on the bed. Press Run.");
  assert.equal(machines.machines.length, 7);
  for (const machine of machines.machines) assert.equal(read(machines.assemblyDesign(model.emptyDesign(), machine.make())).parts.length > 0, true, machine.id);
});
