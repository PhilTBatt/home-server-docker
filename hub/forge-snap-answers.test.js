// @ts-check
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { bundled, bundledText, part, source } from "./forge-rig.js";
import { breaking, client, CrossSection, engine, faces, hookShape, made, madeOf, Manifold, model, near, panel, picture, pose, screws, snap, snapHook, stronger, sum, view3d, words } from "./forge-snap-rig.js";

test("it says it can't tell rather than guess", () => {
  const block = madeOf(Manifold.cube([40, 10, 10]));
  const end = { at: [0, 5, 5], facing: [-1, 0, 0] };
  assert.match(snap(block, { held: [], push: end }).cant, /where it's held/);
  assert.match(snap(block, { held: [end], push: null }).cant, /where it's pushed/);
  assert.match(snap(block, { held: [end], push: end }).cant, /right where it's held/);
  const apart = madeOf(Manifold.cube([10, 10, 10]).add(Manifold.cube([10, 10, 10]).translate([30, 0, 0])));
  assert.match(snap(apart, { held: [end], push: { at: [40, 5, 5], facing: [1, 0, 0] } }).cant, /isn't joined to where it's held/);
  const crumb = madeOf(Manifold.cube([40, 10, 10]).add(Manifold.cube([3, 3, 3]).translate([60, 0, 0])));
  assert.match(snap(crumb, { held: [end], push: { at: [63, 1.5, 1.5], facing: [1, 0, 0] } }).cant, /What's pushed isn't joined/, "however small the loose bit is");
  const spare = madeOf(Manifold.cube([40, 10, 10]).add(Manifold.cube([20, 10, 10]).translate([60, 0, 0])));
  assert.match(snap(spare, { held: [end], push: { at: [40, 5, 5], facing: [1, 0, 0] }, way: [0, 0, -1] }).cant, /isn't joined to where it's held/, "a loose bit nobody pushed");
  /** @param {number} thick @param {number} degrees */
  const ramp = (thick, degrees) => {
    const [across, up] = [Math.cos((degrees * Math.PI) / 180) * 30, Math.sin((degrees * Math.PI) / 180) * 30];
    const lump = Manifold.cube([60, 20, thick], true).transform(pose.rotation("y", degrees)).add(Manifold.cube([10, 20, 10], true).translate([-across, 0, up])).add(Manifold.cube([10, 20, 10], true).translate([across, 0, -up]));
    return snap(madeOf(lump), { held: [{ at: [-across - 5, 0, up], facing: [-1, 0, 0] }], push: { at: [across + 5, 0, -up], facing: [1, 0, 0] }, way: [0, 0, -1] });
  };
  for (const [thick, degrees] of [[1, 45], [1.7, 20], [2.2, 35]]) assert.match(ramp(thick, degrees).cant ?? "a figure", new RegExp(`pulled hardest where it's only about ${thick} mm thick`), `a ${thick} mm skin at ${degrees} degrees isn't given a figure`);
  assert.equal(ramp(3, 20).cant, undefined, "and one thick enough is");
  assert.ok(screws.snapLimits.spread <= 1.6);
  assert.equal(faces.guessOf(faces.facesOf(breaking.skinOf(Manifold.sphere(20, 64)))), null, "a ball has no face to start from");
});

test("a face is what a finger means by it: a whole side, a whole hole, never half of one", () => {
  const lump = Manifold.cube([40, 20, 6]).subtract(Manifold.cylinder(10, 2.25, 2.25, 48).translate([10, 10, -2]));
  const all = faces.facesOf(breaking.skinOf(lump));
  const holes = all.faces.filter((/** @type {any} */ face) => face.kind === "hole");
  assert.equal(holes.length, 1);
  near(holes[0].area, Math.PI * 4.5 * 6, 0.01, "the whole wall of the hole");
  near(holes[0].across, 4.5, 0.02, "how wide it is");
  assert.equal(all.faces.length, 7);
  const top = faces.faceAt(all, { at: [30, 5, 6], facing: [0, 0, 1] });
  assert.equal(faces.faceWords(all, top, [0, 0, 1]), "the top, 20 by 40 mm");
  assert.equal(faces.faceAt(all, { at: [30, 5, 6], facing: [0, 0.8, 0.6] }), null, "nothing there faces that way");
  const inHole = faces.faceAt(all, { at: [12.2, 10, 3], facing: [-1, 0, 0] });
  assert.equal(faces.faceWords(all, inHole, [0, 0, 0]), "the 4.5 mm hole");
  const eased = new CrossSection([[0, 0], [30, 0], [30, 5], [5, 5], [5, 45], [0, 45]]).offset(-2, "Round", 2, 24).offset(4, "Round", 2, 24).offset(-2, "Round", 2, 24).extrude(15);
  const kinds = faces.facesOf(breaking.skinOf(eased)).faces.map((/** @type {any} */ face) => face.kind);
  assert.ok(kinds.includes("round") && !kinds.includes("hole"), "a rounded inside corner isn't a hole to hang it by");
  assert.deepEqual(faces.guessOf(all).held.length, 1, "a screw hole is the first guess at what holds it");
  assert.equal(faces.faceWords(all, faces.faceAt(all, faces.guessOf(all).held[0]), [0, 0, 0]), "the 4.5 mm hole");
});

test("the answer: fine with room to spare, can't tell when it's close, a problem once it could go", () => {
  const found = { part: "it", low: 6, high: 14, where: "in the inside corner, 6 mm from where it's held", droop: 0.1, long: 50, stress: 2, spread: 1.1, box: { min: [0, 0, 0], max: [1, 1, 1] } };
  assert.deepEqual([1, 3, 3.1, 5.9, 6, 13, 14, 25].map((kg) => words.verdictOf(found, kg).answer), ["fine", "fine", "unknown", "unknown", "problem", "problem", "problem", "problem"]);
  assert.match(words.verdictOf(found, 10).say, /6 to 14 kg to break it, so 10 kg is too close\. It'd go in the inside corner/);
  const floppy = { ...found, droop: 3 };
  assert.deepEqual([1, 1.6, 2, 8, 9, 25].map((kg) => words.verdictOf(floppy, kg).answer), ["fine", "fine", "unknown", "unknown", "problem", "problem"], "past a tenth of its length the sum isn't right any more");
  for (const kg of [1, 1.6, 2, 9, 25]) assert.doesNotMatch(words.verdictOf(floppy, kg).say, /to break it|14/, `${kg} kg: no breaking figure for a part that folds up first`);
  assert.match(words.verdictOf(floppy, 9).say, /bend right over/);
  assert.equal(words.verdictOf({ ...found, droop: 0.9 }, 2).answer, "fine");
  assert.equal(words.verdictOf({ ...found, droop: 0.9 }, 4).answer, "unknown");
  assert.deepEqual([[0.3, 0.8], [6.04, 14.2], [9.96, 31], [30, 80], [60, 90], [2, 2.02]].map(([low, high]) => words.rangeWords(low, high)), ["300 g to 800 g", "6 to 14 kg", "10 to 31 kg", "30 kg or more", "over 50 kg", "about 2 kg"]);
  assert.deepEqual([0.2, 1, 2, 10].map(words.likeWords), ["about a phone", "about a bag of sugar", "about a 2 litre bottle of water", "about a packed rucksack"]);
  assert.equal(words.slowWords(found, 2), null);
  assert.match(words.slowWords(found, 5), /slowly give.*10 MPa/);
  assert.ok(Math.max(...words.loads) <= 25, "nothing near a person's weight is offered");
});

test("it's one check in the list, in words the hub will take, and it always says what it's not for", () => {
  const explain = source("../api/src/modules/forge/explain.ts");
  const pattern = new RegExp(/const sayPattern = \/(.+)\/u;/.exec(explain)?.[1] ?? "never", "u");
  const idPattern = new RegExp(/const checkId = \/(.+)\/;/.exec(explain)?.[1] ?? "never");
  assert.match(explain, /const groups: readonly string\[\] = \[[^\]]*"snap"/);
  const { one, free } = made(hookShape);
  const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false });
  const found = snapHook(one);
  for (const name of ["Hook", "A name as long as a part can have, 40 on", "Caf\u00e9 hook"]) for (const kg of [0.2, 2, 12, 25]) for (const got of [found, { ...found, by: "fold", low: 1.2, high: 1.9, where: "" }, { cant: "Two goes at the sum, one coarse and one fine, didn't agree, so there's something in this shape too small for it to see." }]) {
    const [check, ...others] = words.snapCheck(name, marks, got, kg);
    assert.deepEqual([others.length, check.group, check.parts], [0, "snap", ["it"]]);
    assert.match(check.say, pattern);
    assert.match(check.id, idPattern);
    assert.match(check.say, /\. Rough, and not for holding a person up\.$/, "a long one is cut at the end of a sentence, never in the middle of a word");
  }
  assert.deepEqual(words.snapCheck("Hook", marks, null, 2), []);
  assert.match(words.neverWords, /holds a person up/);
  assert.match(words.neverWords, /could hurt someone/);
  const dock = source("./src/forge/ui/break-panel.tsx");
  assert.match(dock, /\{picking === null \? <p class="fg-snap-never">\{neverWords\}<\/p> : null\}/, "the warning is on the check itself, above the answer");
  assert.ok(dock.indexOf("fg-snap-never") < dock.indexOf("fg-verdict"));
  free();
});

test("the change it suggests was tried with the same sum, and one that closes up a hole isn't offered", () => {
  const { one, design, free } = made(hookShape);
  const before = snapHook(one);
  const changes = stronger.changesFor(design, design.parts[0], 2);
  assert.deepEqual(changes.map((/** @type {any} */ change) => change.id), ["walls", "-h", "-fat", "-round"]);
  const list = changes.map((/** @type {any} */ change) => {
    const next = change.ops.length === 0 ? { design } : model.applyOps(design, change.ops);
    assert.equal(next.problem, undefined, change.words);
    const built = engine.build(next.design);
    const after = snap(built.parts[0], { walls: change.walls, quick: true });
    built.free();
    assert.equal(after.cant, undefined);
    return stronger.tried(change, before, after);
  });
  for (const each of list) assert.ok(each.gain > 0.8, `${each.words}: ${each.gain}`);
  const fat = list.find((/** @type {any} */ each) => each.id === "-fat");
  assert.ok(fat.gain > 1.25 && fat.gain < 2.1, `arms of 7 mm for 5: ${fat.gain}`);
  const [first] = stronger.ranked(list);
  const next = first.ops.length === 0 ? { design } : model.applyOps(design, first.ops);
  const built = engine.build(next.design);
  const best = stronger.proved(first, before, snap(built.parts[0], { walls: first.walls }));
  built.free();
  assert.ok(best.gain >= stronger.leastGain, "it holds up on the finer sum too");
  assert.equal(stronger.proved(first, before, { ...before, loops: before.loops + 1 }).gain, 0);
  assert.match(stronger.gainWords(best), /it'd take about \d(\.\d)? times as much before it breaks, for (\d+% more|about the same) plastic\.$/);
  assert.deepEqual(stronger.ranked(list.map((/** @type {any} */ each) => ({ ...each, gain: 1.1 }))), [], "a small gain isn't worth saying");
  assert.equal(stronger.tried(changes[0], { rough: 1, used: 1, loops: 1 }, { low: 3, used: 1, loops: 0 }).gain, 0, "a hole that no longer goes through");
  assert.deepEqual(stronger.fatter([[0, 0], [10, 0], [10, 4], [0, 4]], 1), [[-1, -1], [11, -1], [11, 5], [-1, 5]]);
  assert.deepEqual(stronger.fatter([[0, 4], [10, 4], [10, 0], [0, 0]], 1), [[-1, 5], [11, 5], [11, -1], [-1, -1]], "either way round");
  free();
});

test("a named size is changed by its name, and a sum of sizes is left alone", () => {
  const read = model.readDesign({ ...model.emptyDesign(), sizes: [{ name: "wall", value: 3 }], parts: [part("it", { kind: "box", size: ["wall", 20, "wall*2"] })] });
  const changes = stronger.changesFor(read.design, read.design.parts[0], 6);
  assert.deepEqual(changes.map((/** @type {any} */ change) => [change.words, change.ops[0]]), [["Make wall 4 mm instead of 3", { op: "size", name: "wall", value: 4 }], ["Make it 25 mm deep instead of 20", { op: "set", id: "it", path: [], key: "size.1", value: 25 }]]);
});

test("the way it's pushed: into the face, away, or sideways, and sideways goes round all four", () => {
  const push = { at: [0, 0, 0], facing: [0, 0, 1] };
  assert.deepEqual([[0, 0, -1], [0, 0, 1], [1, 0, 0], null].map((way) => panel.wayKind({ held: [], push, way, spot: false })), ["in", "out", "side", "in"]);
  const seen = new Set();
  let way = null;
  for (let turn = 0; turn < 4; turn += 1) {
    way = panel.sideways(push.facing, way);
    assert.equal(panel.wayKind({ held: [], push, way, spot: false }), "side");
    seen.add(way.map(Math.round).join());
  }
  assert.equal(seen.size, 4);
  const yaw = panel.yawFor({ held: [{ at: [0, 0, 0], facing: [-1, 0, 0] }], push: { at: [90, 0, 2], facing: [0, 0, 1] }, way: [0, 0, -1], spot: false }, pose.identity);
  assert.ok(Math.abs(Math.sin((yaw * Math.PI) / 180)) > 0.8, `a shelf is looked at from its side, where the bend shows, not end on: ${yaw}`);
});

test("the little pictures draw the layers level whichever way up the part is", () => {
  const { one, free } = made(hookShape);
  const got = snapHook(one);
  for (const way of got.ways) {
    const facets = picture.facetsOf(got.plain, way.pose);
    const lines = facets.flatMap((/** @type {any} */ facet) => facet.lines);
    assert.ok(facets.length > 20 && lines.length > 20, way.id);
    for (let at = 1; at < facets.length; at += 1) assert.ok(facets[at].far >= facets[at - 1].far, "far ones first");
  }
  free();
});

test("every figure the sum leans on names a page somebody opened", () => {
  const { plastic, sources } = screws;
  assert.deepEqual([plastic.along, plastic.across], [{ pull: 39, most: 59, bend: 76 }, { pull: 17, most: 35, bend: 68 }]);
  for (const id of ["pla", "bond", "infill", "corner", "creep"]) assert.match(sources[id].url, /^https:\/\//, id);
  assert.ok(plastic.home <= 0.8, "a print at home is never taken to be as good as a test piece");
  assert.ok(plastic.across.pull < plastic.along.pull && plastic.across.bend < plastic.along.bend, "layers pull apart before plastic tears");
});

test("the range is widened by just as much as the coarse go and the fine one differ", () => {
  const { one, free } = made(hookShape);
  const got = snapHook(one);
  const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false });
  const about = { held: marks.held.map((/** @type {any} */ patch) => patch.pick), push: marks.push.pick, way: marks.way, spot: marks.spot };
  const [coarse, fine] = [screws.snapLimits.quick, screws.snapLimits.cells].map((cells) => {
    const each = sum(one, about, { cells, walls: 2 });
    return breaking.closest(each, 2, breaking.bendsOf(each));
  });
  const apart = Math.max(coarse.low / fine.low, fine.low / coarse.low);
  assert.ok(apart > 1.1, `this hook is one they differ on: ${apart}`);
  near(got.spread, apart, 0.001, "how far apart they came out");
  near(got.low, fine.low / apart, 0.001, "the low end");
  near(got.high, fine.high * apart, 0.001, "the high end");
  free();
});

test("a part with too much detail, or a thin frame right across the bed, can't be told, and says why", () => {
  const { one, free } = made(hookShape);
  const { detail, grid } = screws.snapLimits;
  assert.match(snap({ ...one, triangles: detail + 1 }).cant, /more than 40,000 little flat faces.*too much for a phone/);
  assert.equal(snap({ ...one, triangles: detail }, { quick: true }).cant, undefined);
  assert.ok(detail <= 40000 && grid <= 4e6, "both were measured: about 250 MB on top at most");
  const [big, thick] = [250, 1.6];
  const far = (big - thick) / 2;
  const bars = [[-far, -far], [-far, far], [far, -far], [far, far]].flatMap(([a, b]) => [Manifold.cube([big, thick, thick], true).translate([0, a, b]), Manifold.cube([thick, big, thick], true).translate([a, 0, b]), Manifold.cube([thick, thick, big], true).translate([a, b, 0])]);
  const frame = madeOf(Manifold.union(bars));
  assert.match(snap(frame, { held: [{ at: [0, -far, -big / 2], facing: [0, 0, -1] }], push: { at: [0, far, big / 2], facing: [0, 0, 1] }, way: [0, 0, -1] }).cant, /thin shape spread over a lot of space/);
  free();
});

test("what's said on the check never has a long tail of decimals, at any load", () => {
  const found = { part: "it", by: "plastic", low: 6, high: 14, where: "on the top, 6 mm from where it's held", stress: 2, spread: 1.1 };
  assert.equal(words.moveWords({ ...found, droop: 0.375, long: 100 }, 10), "It bends about 3.8 mm there, drawn 3 times bigger.");
  assert.equal(words.moveWords({ ...found, droop: 0.375, long: 100 }, 25), "It bends about 9.4 mm there, drawn 3 times bigger.");
  assert.equal(words.moveWords({ ...found, droop: 0.15, long: 100, low: 1, high: 2 }, 25), "It bends about 3.8 mm there, drawn 9.3 times bigger.");
  let odd = 0;
  for (const droop of [0.0007, 0.013, 0.09, 0.15, 0.31, 0.77, 2.9]) for (const long of [37, 100, 163]) for (const low of [0.7, 1, 6]) for (const by of ["plastic", "fold"]) for (const kg of words.loads) {
    const each = { ...found, by, droop, long, low, high: low * 2.3 };
    if (!Number.isInteger(words.drawnBy(each, kg))) odd += 1;
    for (const said of [words.moveWords(each, kg), words.verdictOf(each, kg).head, words.verdictOf(each, kg).say]) assert.doesNotMatch(said, /\d\.\d\d|NaN|Infinity|undefined/, said);
  }
  assert.ok(odd > 100, "plenty of them needed rounding");
  const dock = source("./src/forge/ui/break-panel.tsx");
  assert.match(dock, /\{moveWords\(seen, kg\)\}/);
  assert.equal(dock.match(/drawnBy\(/g)?.length, 1, "how much bigger is only ever said through moveWords");
});

test("letting go of a face drops that one and keeps one added while the worker was busy", () => {
  /** @param {number} x @returns {any} */
  const pickAt = (x) => ({ at: [x, 5, 0], facing: [0, 0, -1] });
  /** @param {number} x @returns {any} */
  const face = (x) => ({ words: "", pick: pickAt(x), tris: new Float32Array([x - 5, 0, 0, x - 5, 10, 0, x + 5, 10, 0, x - 5, 0, 0, x + 5, 10, 0, x + 5, 0, 0]) });
  const [first, second, fresh] = [pickAt(0), pickAt(20), pickAt(40)];
  const marks = { held: [face(0), face(20)] };
  const elsewhere = { at: [3, 8, 0], facing: [0, 0, -1] };
  assert.deepEqual(panel.heldAfter([first, second, fresh], marks, elsewhere), [second, fresh], "tapped somewhere else on the first face");
  assert.deepEqual(panel.heldAfter([first, elsewhere, fresh], marks, pickAt(0)), [fresh], "both taps on that face go");
  assert.deepEqual(panel.heldAfter([first, second], marks, fresh), [first, second, fresh]);
  assert.deepEqual(panel.heldAfter([second], marks, first), [second, first], "one let go of a moment ago can be held again");
  assert.deepEqual(panel.heldAfter([first, fresh], null, fresh), [first], "with nothing back from the worker yet");
  assert.equal(panel.heldAfter([0, 20, 40, 60, 80, 100].map(pickAt), null, pickAt(120)).length, 6);
});

test("the bent part stands in for the real one, moved and coloured by the load, and goes when it's over", () => {
  /** @type {any} */
  let world = null;
  const renderer = { setPixelRatio() {}, setClearColor() {}, setSize() {}, dispose() {}, forceContextLoss() {}, render: (/** @type {any} */ scene) => (world = scene) };
  const view = view3d.createView3d(/** @type {any} */ ({}), () => renderer);
  const shape = { positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]), normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), indices: new Uint32Array([0, 1, 2]) };
  const meshes = () => {
    view.render();
    /** @type {any[]} */
    const all = [];
    world.traverse((/** @type {any} */ one) => one.isMesh && all.push(one));
    return all;
  };
  view.setCam({ yaw: 0, pitch: 30, dist: 200, target: [0, 0, 0] });
  const before = new Set(meshes());
  view.setParts([{ id: "it", colour: "grey", drawn: { id: "it", ...shape }, pose: pose.identity }, { id: "other", colour: "grey", drawn: { id: "other", ...shape }, pose: pose.identity }]);
  const [mine, other] = meshes().filter((one) => !before.has(one));
  const plain = new Set(meshes());
  const look = { ...shape, moves: new Float32Array([0, 0, 0, 0, 0, -0.1, 0, 0, -0.2]), near: new Float32Array([0, 0.1, 0.2]) };
  const held = [new Float32Array([0, 0, 0, 0, 10, 0, 10, 0, 0])];
  const strain = { id: "it", pose: pose.identity, look, kg: 2, drawn: 5, held, push: held[0], at: [0, 10, 0], way: [0, 0, -1], long: 10, inwards: true, yaw: null };
  view.setStrain(strain);
  const [bent] = meshes().filter((one) => !plain.has(one) && one.geometry.getAttribute("color") !== undefined);
  assert.deepEqual([mine.visible, other.visible], [false, true], "only the part being pushed is swapped");
  const heights = () => [2, 5, 8].map((at) => Number(bent.geometry.getAttribute("position").array[at].toFixed(4)));
  assert.deepEqual(heights(), [0, -1, -2], "how far it moves, times the load, times how much bigger it's drawn");
  const colours = () => {
    const want = new Float32Array(3);
    words.heatOf(0.2 * strain.kg, want, 0);
    return [want, bent.geometry.getAttribute("color").array.slice(6, 9)];
  };
  assert.deepEqual(...colours());
  const added = meshes().filter((one) => !plain.has(one)).length;
  assert.equal(added, 3, "the bent part, where it's held, and the arrow");
  strain.kg = 5;
  view.setStrain({ ...strain });
  assert.deepEqual(heights(), [0, -2.5, -5], "more load, more bend, from the same sum");
  assert.deepEqual(...colours());
  assert.equal(meshes().filter((one) => !plain.has(one)).length, added, "nothing is left behind");
  view.setStrain({ ...strain, look: null });
  assert.equal(mine.visible, true, "while it's being worked out the real part shows");
  view.setStrain(null);
  assert.deepEqual([mine.visible, meshes().filter((one) => !plain.has(one)).length], [true, 0]);
  view.dispose();
  const stage = source("./src/forge/ui/stage.tsx");
  assert.match(stage, /view\.current\?\.setStrain\(strain === null \? null : \{ \.\.\.strain, drawn: strain\.drawn \* grown\.current\.by \}\)/);
});

const settleFor = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));

test("closing the check stops everything: no edit sets it off again, and opening it works it out afresh", async () => {
  const world = /** @type {any} */ (globalThis);
  const kept = { window: world.window, document: world.document };
  world.window = globalThis;
  world.document ??= {};
  const page = await bundledText('export { h, render } from "preact"; export { breakPanel, settleMs } from "./src/forge/ui/break-panel.tsx";');
  const { design, one, free } = made(hookShape);
  const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false });
  const answered = { part: "it", by: "plastic", folds: 900, low: 6, high: 14, rough: 6, used: 1, loops: 0, spread: 1, where: "on the top, 1 mm from where it's held", droop: 0.1, long: 50, stress: 2, box: { min: [0, 0, 0], max: [1, 1, 1] }, ways: [], look: null, plain: null, walls: 2 };
  /** @type {{ kind: string, ask: any, stop: AbortSignal, answer: () => void }[]} */
  const asked = [];
  const about = (/** @type {string} */ kind, /** @type {any} */ reply) => (/** @type {any} */ _design, /** @type {any} */ ask, /** @type {AbortSignal} */ stop) => new Promise((done) => asked.push({ kind, ask, stop, answer: () => done(reply) }));
  const forge = { mark: about("mark", { kind: "marked", marks }), snap: about("snap", { kind: "snapped", found: answered, ms: 1 }) };
  const context = { design, forge, boxes: {}, built: null, tried: /** @type {any[]} */ ([]), state: { opened: 0, tool: null, selected: null }, edit() {} };
  /** @type {any} */
  let mine = null;
  const Probe = () => {
    context.tried = [];
    mine = page.breakPanel.use(context);
    return null;
  };
  const root = /** @type {any} */ ({ childNodes: [], firstChild: null, ownerDocument: world.document, insertBefore() {}, appendChild() {}, removeChild() {} });
  const draw = () => page.render(page.h(Probe, { at: Math.random() }), root);
  const quiet = async () => {
    draw();
    await settleFor(page.settleMs + 180);
  };
  const last = () => /** @type {(typeof asked)[number]} */ (asked.at(-1));
  const openUpToTheSum = async () => {
    const from = asked.length;
    mine.open("it");
    for (let turn = 0; turn < 20 && (asked.length === from || last().kind !== "snap"); turn += 1) {
      if (asked.length > from) last().answer();
      await quiet();
    }
    assert.equal(last().kind, "snap");
  };
  try {
    await quiet();
    assert.equal(asked.length, 0, "nothing runs until it's opened");
    await openUpToTheSum();
    assert.deepEqual([last().ask.quick, last().stop.aborted, mine.busy], [false, false, true]);
    mine.close();
    await quiet();
    assert.deepEqual([last().stop.aborted, mine.part, mine.busy], [true, null, false], "what was running is dropped");
    const count = asked.length;
    last().answer();
    for (const at of [[1, 0, 0], [2, 0, 0], [3, 0, 0]]) {
      context.design = { ...design, parts: [{ ...design.parts[0], at }] };
      await quiet();
    }
    assert.equal(asked.length, count, "edits with it closed ask for nothing");
    await openUpToTheSum();
    last().answer();
    await quiet();
    assert.deepEqual([mine.found, last().ask.quick, last().ask.stout, context.tried.length], [answered, true, true, 1], "an answer, and it's gone on to the changes, which skip the folding");
    const trying = last();
    mine.close();
    await quiet();
    assert.ok(trying.stop.aborted && context.tried.length === 1, "the changes stop too, and the answer stays in the list");
    context.design = design;
    await quiet();
    assert.deepEqual([mine.found, context.tried.length], [null, 0], "until the part changes, when it's no longer true");
    const before = asked.length;
    mine.open("it");
    await quiet();
    assert.ok(asked.length > before && !last().stop.aborted, "opening it again starts afresh");
  } finally {
    page.render(null, root);
    Object.assign(world, kept);
    free();
  }
});

test("a sum that's been dropped stops at its next step in the worker, one that never started doesn't start, and what's behind them goes ahead", async () => {
  const world = /** @type {any} */ (globalThis);
  const kept = { self: world.self, cuts: world.cuts };
  const home = mkdtempSync(join(tmpdir(), "forge-worker-"));
  copyFileSync(new URL("./node_modules/manifold-3d/manifold.js", import.meta.url), join(home, "real.js"));
  copyFileSync(new URL("./node_modules/manifold-3d/manifold.wasm", import.meta.url), join(home, "forge-manifold.wasm"));
  writeFileSync(join(home, "package.json"), '{ "type": "module" }');
  writeFileSync(join(home, "forge-manifold.js"), 'import real from "./real.js"; export default async () => { const wasm = await real({ locateFile: () => new URL("forge-manifold.wasm", import.meta.url).pathname }); const { setup } = wasm; wasm.setup = () => { setup(); const kind = Object.getPrototypeOf(wasm.Manifold.cube(1)); const { slice } = kind; kind.slice = function (...from) { globalThis.cuts += 1; return slice.apply(this, from); }; }; return wasm; };');
  world.cuts = 0;
  /** @type {any[]} */
  const posted = [];
  /** @type {any} */
  const near = { onmessage: null, onerror: null, terminate() {}, postMessage: (/** @type {any} */ message) => void setTimeout(() => world.self.onmessage({ data: structuredClone(message) }), 0) };
  world.self = { onmessage: null, location: { href: pathToFileURL(join(home, "forge-worker.js")).href }, postMessage: (/** @type {any} */ message) => void (posted.push(message), setTimeout(() => near.onmessage({ data: message }), 0)) };
  try {
    await bundled("./src/forge-worker.tsx");
    const forge = client.createForge(() => near);
    const { design, one, free } = made(hookShape);
    const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false });
    free();
    const ask = { part: "it", held: [marks.held[0].pick], push: marks.push.pick, way: marks.way, spot: false, walls: 2, quick: false };
    const whole = await forge.snap(design, ask);
    const all = world.cuts;
    assert.ok(whole.kind === "snapped" && whole.found.low > 0 && all > 20, `${all} cuts`);
    world.cuts = 0;
    posted.length = 0;
    const [running, queued] = [new AbortController(), new AbortController()];
    const first = forge.snap(design, ask, running.signal);
    const second = forge.snap(design, ask, queued.signal);
    const build = forge.build(design);
    queued.abort();
    while (world.cuts === 0) await settleFor(0);
    running.abort();
    assert.deepEqual([(await first).kind, (await second).kind], ["failed", "failed"], "nobody is left waiting for them");
    assert.equal((await build).kind, "built");
    assert.deepEqual(posted.map((one) => one.body.kind), ["built"]);
    assert.ok(world.cuts > 0 && world.cuts < all * 0.6, `${world.cuts} cuts of the ${all} a whole answer takes`);
    const late = new AbortController();
    late.abort();
    assert.equal((await forge.snap(design, ask, late.signal)).kind, "failed", "dropped before it was asked");
    assert.equal(posted.length, 1);
  } finally {
    Object.assign(world, kept);
    rmSync(home, { recursive: true, force: true });
  }
});
