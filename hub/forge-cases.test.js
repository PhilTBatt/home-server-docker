// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled, manifold } from "./forge-rig.js";

const model = await bundled("./src/forge/model.ts");
const cases = await bundled("./src/forge/cases.ts");
const checking = await bundled("./src/forge/checking.ts");
const pose = await bundled("./src/forge/pose.ts");
const { pico } = await bundled("./src/forge/screws.ts");
const panel = await bundled("./src/forge/ui/shelf-panel.tsx");
const { usedSizes } = await bundled("./src/forge/ui/sizes-sheet.tsx");
const { createEngine } = await bundled("./src/forge/engine.ts");
const wasm = await manifold();
const engine = createEngine(wasm);
const clipOn = cases.cases.find((/** @type {any} */ one) => one.id === "clip-on");

/** @param {Record<string, number>} [sizes] */
function made(sizes = {}) {
  const design = Object.entries(sizes).reduce((/** @type {any} */ now, [name, value]) => {
    const next = model.applyOps(now, [{ op: "size", name, value }]);
    assert.equal(next.problem, undefined, `${name} at ${value}`);
    return next.design;
  }, clipOn.make());
  const env = model.envOf(design);
  const n = (/** @type {string} */ sum) => model.evalNum(sum, env);
  const built = engine.build(design);
  assert.deepEqual(built.problems, [], JSON.stringify(sizes));
  const at = clipOn.together(design);
  const local = (/** @type {string} */ id) => built.parts.find((/** @type {any} */ part) => part.id === id).local;
  const placed = (/** @type {string} */ id) => local(id).transform(at[id]);
  const rim = n("floor+jumper_depth+board+screen_thick+spare_room");
  const lidOn = (/** @type {number} */ lift = 0, /** @type {number} */ turn = 0) => local("lid").transform(pose.placed([0, 0, rim + n("lid") + lift], [180, 0, turn]));
  return { design, n, built, at, local, placed, rim, lidOn };
}
/** @param {any} a @param {any} b */
const shared = (a, b) => a.intersect(b).volume();
/** @param {number[]} size @param {number[]} middle */
const block = (size, middle) => wasm.Manifold.cube(size, true).translate(middle);
/** @param {any} env */
const rowOf = (env) => env.n("(wire_room+pico_wide)/2+pico_room");

/** @param {any} env @param {1 | -1} side @param {number} [lift] */
function picoIn(env, side, lift = 0) {
  const y = -side * rowOf(env);
  const under = env.n("floor+jumper_depth") + lift;
  const depth = env.n("jumper_depth") - 0.05;
  const board = block([pico.long, pico.wide, pico.thick], [0, y, under + pico.thick / 2]);
  const socket = block([7, 7.6, 2.6], [side * (pico.long / 2 + 1.3 - 3.5), y, under + pico.thick + env.n("socket_up")]);
  const wires = [-1, 1].map((edge) => block([48.3, 2.6, depth], [0, y + edge * 8.89, under - depth / 2]));
  return { board, socket, all: wasm.Manifold.union([board, socket, ...wires]), y, axis: under + pico.thick + env.n("socket_up") };
}

/** @param {any} env */
function screenIn(env) {
  const [long, deep, thick] = ["screen_long", "screen_deep", "screen_thick"].map(env.n);
  const far = env.n("wire_room") / 2 - 0.5;
  return { board: block([long, deep, thick], [0, far - deep / 2, env.rim - thick / 2 - 0.001]), pins: block([10.2, 2.6, 16.5], [0, far - 1.6, env.rim - thick - 8.25]), middle: far - deep / 2 };
}

/** @param {any} env @param {1 | -1} side @param {number} [way] @param {number} [down] */
function plugIn(env, side, way = side, down = 0) {
  const { y, axis } = picoIn(env, side);
  return block([20, env.n("plug_wide") - 0.02, env.n("plug_tall") - 0.02], [way * (pico.long / 2 + 1.35 + 10), y, axis - down]);
}

test("the clip-on case is a design the studio reads, every part says what it does, and it says it's untried in three places", () => {
  assert.deepEqual(cases.cases.map((/** @type {any} */ one) => one.id), ["clip-on"]);
  for (const one of cases.cases) {
    const done = model.readDesign(JSON.parse(JSON.stringify(one.make())));
    assert.equal(done.problem, undefined, one.id);
    const { design } = done;
    assert.equal(design.sure, "guess");
    assert.match(design.note, /Untried: nobody has printed it/);
    assert.match(one.about, /Never printed/);
    assert.match(one.first, /^Nobody has printed this\./);
    assert.ok(design.parts.every((/** @type {any} */ part) => part.does.length > 20));
    assert.ok(one.sources.every((/** @type {any} */ source) => /^https:\/\/[a-z0-9.-]+\//i.test(source.url) && source.name.length > 5));
    assert.equal(cases.caseFor(design)?.id, one.id);
    assert.equal(cases.caseFor({ ...design, sure: "known" }), null);
    assert.equal(cases.caseFor({ ...design, note: "Something else" }), null);
    assert.equal(panel.howSure(design), cases.untried);
    assert.equal(panel.howSure({ ...design, note: "Something else" }), "My best guess at the insides");
  }
});

test("every size to measure is a named size the case is built from, starts at the guess, says what to measure, and the first ones he's told of are among them", () => {
  const design = clipOn.make();
  const used = usedSizes(design);
  assert.deepEqual(design.sizes.slice(0, clipOn.measure.length).map((/** @type {any} */ size) => [size.name, size.value]), clipOn.measure.map((/** @type {any} */ one) => [one.size, one.guess]), "they come first in the Sizes sheet");
  for (const size of design.sizes) assert.ok(used.has(size.name), `${size.name} changes something`);
  for (const one of clipOn.measure) assert.ok(one.least < one.guess && one.guess < one.most && one.what.length > 25, one.size);
  const told = clipOn.first.match(/[a-z]+_[a-z_]+/g);
  assert.ok(told.length >= 3 && told.every((/** @type {string} */ name) => clipOn.measure.some((/** @type {any} */ one) => one.size === name)));
  const listed = cases.measured(clipOn, model.applyOps(design, [{ op: "size", name: "body_thick", value: 38 }]).design);
  assert.deepEqual([listed[0].now, listed[0].guessed, listed[1].guessed], [38, false, true]);
  const at = (/** @type {string} */ name) => design.sizes.find((/** @type {any} */ size) => size.name === name).value;
  assert.deepEqual([at("pico_long"), at("pico_wide"), at("board"), at("pico_room")], [pico.long, pico.wide, pico.thick, pico.clearance]);
});

test("laid out to print, every part is whole, closed and flat on the A1's bed, nothing needs supports and the studio's own checks find nothing wrong", () => {
  const { design, built } = made();
  assert.deepEqual(built.parts.map((/** @type {any} */ part) => part.id), ["left-clip", "right-clip", "box", "lid"]);
  for (const part of built.parts) {
    assert.equal(part.local.decompose().length, 1, `${part.id} is one piece`);
    assert.ok(part.volume > 0 && Math.abs(part.min[2]) < 0.001, `${part.id} sits on the bed`);
  }
  const checks = checking.checkDesign(wasm, built, design);
  assert.deepEqual(checks.filter((/** @type {any} */ one) => one.answer !== "fine").map((/** @type {any} */ one) => one.id), ["estimate"]);
  assert.match(checks.find((/** @type {any} */ one) => one.id === "overhang").say, /needs no supports/);
  assert.deepEqual(checks.filter((/** @type {any} */ one) => one.id === "pocket-box").map((/** @type {any} */ one) => one.say), ["A Pico (51 by 21 mm) drops into Box with 0.25 mm to spare each side."], "said once, though there are two");
  built.free();
});

test("put together, no two parts share any room, the lid goes in with the gap round it and clicks, and it won't go on back to front", () => {
  const env = made();
  const { built, at, placed, rim, lidOn, local } = env;
  const ids = built.parts.map((/** @type {any} */ part) => part.id);
  assert.deepEqual(Object.keys(at).sort(), [...ids].sort());
  const parts = ids.map(placed);
  parts.forEach((/** @type {any} */ a, /** @type {number} */ i) => parts.slice(i + 1).forEach((/** @type {any} */ b, /** @type {number} */ j) => assert.ok(shared(a, b) < 0.001, `${ids[i]} and ${ids[i + 1 + j]} share ${shared(a, b)} mm³`)));
  const box = local("box");
  assert.ok(Math.abs(lidOn().minGap(box, 2)) < 0.001, "the lid rests on the rim");
  const below = (/** @type {any} */ solid) => solid.trimByPlane([0, 0, -1], 0.4 - rim);
  const play = below(lidOn()).minGap(below(box), 2);
  assert.ok(play > 0.2 && play < 0.31, `${play} mm between the lip and the walls`);
  assert.ok(shared(lidOn(0.8), box) > 0.5, "lifting it has to push the ridges out of their grooves");
  assert.ok(shared(lidOn(0, 180), box) > 50, "turned round, its lip lands on the tall stop");
  const post = (/** @type {number} */ side) => shared(block([2, 8, 4], [side * 24.5, 0, rim - 3]), box);
  assert.ok(post(-1) > 50 && post(1) === 0, "the tall stop he holds the box by is at the left end, POWER's end");
  const [left, right] = ["left-clip", "right-clip"].map(placed);
  for (const clip of [left, right]) {
    const slack = clip.minGap(placed("box"), 2);
    assert.ok(slack > 0.14 && slack < 0.31, `the box's edge sits in the clip's rail with ${slack} mm to slide`);
  }
  built.free();
});

test("each Pico goes straight down into its place with its wires under it, comes to rest on its short ends, and its socket and plug line up with the opening at its own end only", () => {
  const env = made();
  const box = env.local("box");
  const lid = env.lidOn();
  for (const side of /** @type {const} */ ([1, -1])) {
    for (let lift = 0; lift <= env.rim; lift += 2) assert.ok(shared(picoIn(env, side, lift).all, box) < 0.01, `the ${side === 1 ? "controller's" : "power"} Pico ${lift} mm up`);
    assert.ok(shared(picoIn(env, side, -0.3).board, box) > 5, "its ends rest on something");
    assert.ok(shared(picoIn(env, side).all, lid) < 0.001);
    assert.ok(shared(picoIn(env, side, 1.3).board, lid) > 1, "and the lid's feet stop it lifting");
    assert.ok(shared(plugIn(env, side), box) < 0.001 && shared(plugIn(env, side), lid) < 0.001, "the plug's body goes in level with the socket");
    assert.ok(shared(plugIn(env, side, side, 0.5), box) > 1, "with nothing to spare underneath");
    assert.ok(shared(plugIn(env, side, -side), box) > 50, "and there's no opening at the other end");
  }
  env.built.free();
});

test("the window is over the part of the screen that lights up, the screen can't fall out of it, and its pins hang down between the Picos", () => {
  const env = made();
  const lid = env.lidOn();
  const box = env.local("box");
  const top = env.rim + env.n("lid");
  const { board: screen, pins, middle } = screenIn(env);
  const lit = block([21.74, 10.86, 10], [0, middle, top]);
  assert.ok(shared(screen, lid) < 0.001, "the board sits in its fence");
  assert.ok(shared(lit, lid) < 0.001, "nothing covers the lit part");
  assert.ok(shared(screen.translate([0, 0, 1]), lid) > 200, "but the board can't come out through the window");
  for (const other of [lid, box, picoIn(env, 1).all, picoIn(env, -1).all]) assert.ok(shared(pins, other) < 0.001);
  for (const side of /** @type {const} */ ([1, -1])) assert.ok(shared(screen, picoIn(env, side).all) < 0.001);
  env.built.free();
});

test("POWER and PAD are cut into the lid's face the right way round, each beside its own opening", () => {
  const env = made();
  const lid = env.lidOn();
  const words = (/** @type {string} */ text, /** @type {number} */ size, /** @type {number[]} */ at, /** @type {number} */ turn = 0) => {
    const built = engine.build({ ...model.emptyDesign(), parts: [{ id: "text", name: "Text", colour: "grey", at: [at[0], at[1], env.rim + env.n("lid") - 0.5], turn: [0, turn, 0], does: "", shape: { kind: "text", text, size, h: 0.4 } }] });
    const volume = shared(built.parts[0].world, lid);
    built.free();
    return volume;
  };
  assert.ok(words("POWER", 5, [-13, picoIn(env, -1).y]) < 0.001, "on the left, at the far Pico's socket");
  assert.ok(words("PAD", 4, [20.5, picoIn(env, 1).y]) < 0.001, "on the right, at the near Pico's socket");
  assert.ok(words("PAD", 5, [-13, picoIn(env, -1).y]) > 1, "and not some other word");
  env.built.free();
});

test("on the controller the clips leave the USB-C plug, the pairing button and the Xbox button clear, and the box's weight hangs past the edge so it pulls them tight", () => {
  const env = made();
  const { placed, at, n } = env;
  const parts = ["left-clip", "right-clip", "box", "lid"].map(placed);
  const onPad = (/** @type {number[]} */ size, /** @type {number[]} */ middle) => block(size, middle).transform(at["left-clip"]).translate([cases.clearOfMiddle + n("clip_wide"), 0, 0]);
  const face = -n("pad_thick");
  const slab = onPad([90, n("body_thick"), 150], [-45, face - n("body_thick") / 2, 0]);
  const plug = onPad([35, 10, 13], [17.5, face - 13.6, 0]);
  const pairing = onPad([15, 6, 6], [7.5, face - 6.9, -12]);
  const xbox = onPad([12, 25, 12], [-10.5, 12.5 + face, 0]);
  for (const [what, thing] of Object.entries({ slab, plug, pairing, xbox })) for (const [k, part] of parts.entries()) assert.ok(shared(thing, part) < 0.001, `part ${k} is clear of the ${what}`);
  const edge = slab.boundingBox().max[1];
  let weight = 0;
  let along = 0;
  for (const part of parts) {
    const { at: middle, volume } = checking.centroid(part.getMesh());
    weight += volume;
    along += volume * middle[1];
  }
  assert.ok(along / weight > edge + 10, `its middle is ${along / weight - edge} mm past the edge`);
  env.built.free();
});

test("every size to measure can go to either end of its range, alone or with the rest, and the box can lean less or more, and it's still whole, prints flat with no supports and goes together", () => {
  const { measure } = clipOn;
  /** @type {Record<string, number>[]} */
  const tries = measure.flatMap((/** @type {any} */ one) => [{ [one.size]: one.least }, { [one.size]: one.most }]);
  tries.push({ tilt_degrees: 0 }, { tilt_degrees: 35 });
  for (const end of ["least", "most"]) tries.push(Object.fromEntries(measure.map((/** @type {any} */ one) => [one.size, one[end]])));
  const usual = made();
  const drawn = (/** @type {any} */ built) => JSON.stringify(built.parts.map((/** @type {any} */ part) => [...part.local.getMesh().vertProperties]));
  const was = drawn(usual.built);
  usual.built.free();
  for (const sizes of tries) {
    const what = JSON.stringify(sizes);
    const env = made(sizes);
    const { built, design, lidOn, local, placed } = env;
    assert.equal(built.parts.length, 4, what);
    for (const part of built.parts) assert.equal(part.local.decompose().length, 1, `${part.id} in one piece: ${what}`);
    assert.notEqual(drawn(built), was, `${what} changes something`);
    const checks = checking.checkDesign(wasm, built, design);
    assert.deepEqual(checks.filter((/** @type {any} */ one) => one.answer === "problem" || one.id.startsWith("overhang-")).map((/** @type {any} */ one) => one.say), [], what);
    const box = local("box");
    assert.ok(shared(lidOn(), box) < 0.001, `the lid still goes on: ${what}`);
    for (const id of ["left-clip", "right-clip"]) for (const other of ["box", "lid"]) assert.ok(shared(placed(id), placed(other)) < 0.001, `${id} and ${other}: ${what}`);
    const { board: screen, pins } = screenIn(env);
    for (const side of /** @type {const} */ ([1, -1])) {
      const { all } = picoIn(env, side);
      assert.ok(shared(all, box) < 0.01 && shared(all, lidOn()) < 0.01, `the Pico still fits: ${what}`);
      assert.ok(shared(picoIn(env, side, -0.3).board, box) > 5, `and still rests on its ends: ${what}`);
      assert.ok(shared(plugIn(env, side), box) < 0.001 && shared(plugIn(env, side), lidOn()) < 0.001, `its plug still goes in: ${what}`);
      assert.ok(shared(screen, all) < 0.001 && shared(pins, all) < 0.001, `and the screen's still clear of it: ${what}`);
    }
    assert.ok(shared(screen, lidOn()) < 0.001 && shared(pins, box) < 0.001, `the screen still fits: ${what}`);
    built.free();
  }
});
