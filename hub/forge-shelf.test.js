// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled, manifold } from "./forge-rig.js";

const model = await bundled("./src/forge/model.ts");
const shelf = await bundled("./src/forge/shelf.ts");
const running = await bundled("./src/forge/running.ts");
const panel = await bundled("./src/forge/ui/shelf-panel.tsx");
const { createEngine } = await bundled("./src/forge/engine.ts");
const wasm = await manifold();
const engine = createEngine(wasm);

/** @param {any} design */
function run(design) {
  const done = model.readDesign(JSON.parse(JSON.stringify(design)));
  assert.equal(done.problem, undefined);
  const built = engine.build(done.design);
  assert.deepEqual(built.problems, []);
  const tape = running.runDesign(built, done.design);
  built.free();
  const column = (/** @type {string} */ id) => tape.frames.map((/** @type {number[]} */ frame) => frame[tape.joints.indexOf(id)]);
  return { tape, column, design: done.design };
}

test("everything on the shelf is a real design: read strictly, every part says what it does, and it says what's simplified, what's left out and where its facts are from", () => {
  assert.deepEqual(shelf.things.map((/** @type {any} */ thing) => thing.id), ["lock", "escapement", "planetary", "spanner", "valve", "omni-wheel", "rover", "rover-wheel-rollers", "rover-wheel-hub", "rover-wheel-cap", "rover-motor-plates", "rover-body", "rover-deck", "rover-top", "rover-trim", "rover-phone-holder"]);
  for (const thing of shelf.things) {
    const done = model.readDesign(JSON.parse(JSON.stringify(thing.make())));
    assert.equal(done.problem, undefined, thing.id);
    const design = done.design;
    assert.equal(design.sure, thing.own === true ? "mine" : "known", thing.id);
    assert.match(design.note, /Simplified: /, thing.id);
    assert.ok(design.parts.every((/** @type {any} */ part) => part.does.length > 20), `${thing.id}: every part says what it does`);
    assert.deepEqual([...thing.order].sort(), design.parts.map((/** @type {any} */ part) => part.id).sort(), `${thing.id}: the order to build it up names every part once`);
    assert.ok(thing.simplified.length > 10 && thing.left.length > 10 && thing.about.length > 10 && thing.watch.length > 10, thing.id);
    assert.ok(thing.sources.length >= 1 && thing.sources.every((/** @type {any} */ source) => /^https:\/\/[a-z0-9.-]+\//i.test(source.url) && source.title.length > 5), thing.id);
    assert.equal(shelf.thingFor(design)?.id, thing.id);
  }
  assert.equal(shelf.thingFor({ note: "Something else", sure: "known" }), null);
  assert.equal(shelf.thingFor({ note: shelf.things[0].make().note, sure: "guess" }), null);
  assert.ok(shelf.notMade.length >= 3);
});

test("the lock: the right key lifts every pin to the line and the plug slides; a key with two cuts swapped leaves pins across the line and the plug stops", () => {
  const right = run(shelf.pinLock());
  assert.equal(right.tape.stop, null);
  assert.equal(right.column("plug-slide").at(-1), 8);
  const keyIn = right.column("key-slide").indexOf(0);
  for (const name of ["one", "two", "three"]) {
    const locked = right.column(`driver-${name}-slide`)[0];
    assert.ok(locked < -1.5, `with no key, driver ${name} hangs ${locked} mm across the line`);
    const set = right.column(`key-pin-${name}-slide`)[keyIn];
    assert.ok(Math.abs(set) < 0.2, `key pin ${name} is ${set} mm off the line with the key in`);
    assert.ok(Math.abs(right.column(`driver-${name}-slide`)[keyIn] - set) < 0.05, "the driver rests on its key pin");
  }
  const wrong = run(shelf.pinLock([shelf.lockCuts[0], shelf.lockCuts[2], shelf.lockCuts[1]]));
  assert.notEqual(wrong.tape.stop, null);
  assert.equal(wrong.column("key-slide").at(-1), 0, "the wrong key still goes in");
  assert.ok(wrong.column("plug-slide").at(-1) < 2, "but the plug doesn't move");
  assert.match(wrong.tape.stop.say, /Plug|Housing/);
});

test("the escapement lets the wheel through exactly one tooth for each full swing of the anchor", () => {
  const { tape, column } = run(shelf.escapement());
  assert.equal(tape.stop, null);
  const anchor = column("anchor-turn");
  const wheel = column("wheel-turn");
  const ends = anchor.map((/** @type {number} */ value, /** @type {number} */ at) => (value === 4 ? wheel[at] : null)).filter((/** @type {number | null} */ one) => one !== null);
  assert.equal(ends.length, 4);
  for (let at = 1; at < ends.length; at += 1) assert.ok(Math.abs(ends[at] - ends[at - 1] + 360 / shelf.escapeTeeth) < 0.3, `one tooth a swing: ${ends.join(", ")}`);
  const halves = anchor.map((/** @type {number} */ value, /** @type {number} */ at) => (value === -4 ? wheel[at] : null)).filter((/** @type {number | null} */ one) => one !== null);
  assert.ok(halves[0] < ends[0] && halves[0] > ends[1], "and half way at the other end of the swing");
});

test("the planetary gearbox turns the carrier once for four turns of the sun with no tooth touching, the spanner clicks then locks, and the cam opens the valve", () => {
  const planet = run(shelf.planetary());
  assert.equal(planet.tape.stop, null);
  assert.equal(planet.column("sun-turn").at(-1), 1440);
  assert.equal(planet.column("carrier-turn").at(-1), 360);
  assert.equal(shelf.planetTeeth.sun / (shelf.planetTeeth.sun + shelf.planetTeeth.ring), 0.25);
  const spanner = run(shelf.ratchetSpanner());
  assert.equal(spanner.design.ends, "stops");
  assert.match(spanner.tape.stop.say, /Drive gear hits Pawl/);
  assert.ok(Math.max(...spanner.column("wheel-turn")) >= 90);
  const valve = run(shelf.camAndValve());
  assert.equal(valve.tape.stop, null);
  const lift = valve.column("follower-slide");
  assert.ok(Math.max(...lift) - Math.min(...lift) > 6);
});

test("building it up goes in the shelf's order then any part it doesn't name, and the about bar shows only for a model with something to say", () => {
  const lock = shelf.pinLock();
  const thing = shelf.thingFor(lock);
  assert.deepEqual(panel.orderOf(lock, thing).slice(0, 2), ["housing", "plug"]);
  assert.equal(panel.orderOf(lock, thing).at(-1), "key");
  const extra = { ...lock, parts: [...lock.parts, { ...lock.parts[0], id: "extra" }] };
  assert.equal(panel.orderOf(extra, thing).at(-1), "extra");
  assert.deepEqual(panel.orderOf(extra, null), extra.parts.map((/** @type {any} */ part) => part.id));
  assert.equal(panel.aboutShown(lock), true);
  const plain = { ...model.emptyDesign(), parts: [{ ...lock.parts[0], does: "" }] };
  assert.equal(panel.aboutShown(plain), false);
  assert.equal(panel.aboutShown({ ...plain, sure: "guess" }), true);
  assert.equal(panel.aboutShown({ ...model.emptyDesign(), note: "Example", sure: "guess" }), false, "nothing to show with no parts");
});
