// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled, manifold, part, source } from "./forge-rig.js";

const model = await bundled("./src/forge/model.ts");
const { createEngine } = await bundled("./src/forge/engine.ts");
const checking = await bundled("./src/forge/checking.ts");
const screws = await bundled("./src/forge/screws.ts");
const words = await bundled("./src/forge/checks.ts");
const wasm = await manifold();
const engine = createEngine(wasm);

/**
 * @param {any[]} parts
 * @param {any} [more]
 * @returns {any[]}
 */
function check(parts, more = {}) {
  const read = model.readDesign({ ...model.emptyDesign(), parts, ...more });
  assert.equal(read.problem, undefined);
  const built = engine.build(read.design);
  assert.deepEqual(built.problems, []);
  const checks = checking.checkDesign(wasm, built, read.design);
  built.free();
  return checks;
}
/** @param {any[]} checks @param {string} id */
const one = (checks, id) => checks.find((/** @type {any} */ each) => each.id === id);
/** @param {any[]} checks */
const bad = (checks) => checks.filter((/** @type {any} */ each) => each.answer !== "fine" && each.group !== "cost").map((/** @type {any} */ each) => each.id);

test("a plain box on the bed passes every check, each in a plain sentence, with a rough figure for filament and time", () => {
  const checks = check([part("box", { kind: "box", size: [40, 30, 20] })]);
  assert.deepEqual(bad(checks), []);
  assert.equal(one(checks, "bed").say, "It fits the bed: 40 by 30 by 20 mm of 256 by 256 by 256.");
  assert.equal(one(checks, "sits").say, "It sits flat on the bed.");
  assert.equal(one(checks, "overhang").say, "Nothing hangs out past 45 degrees, so it needs no supports.");
  assert.equal(one(checks, "walls").say, "No wall is thinner than 0.8 mm, two widths of the nozzle.");
  assert.equal(one(checks, "stand").say, "It stands: its weight sits over its base.");
  const estimate = one(checks, "estimate");
  assert.match(estimate.say, /^Roughly [\d.]+ g of filament \(about [\d.]+ m\) and around (\d+ minutes|1 hour|\d+ hours?( \d+ minutes)?)\. A rough sum from its volume and surface, not a slice: it could be out by half\.$/);
  assert.equal(estimate.group, "cost");
  assert.deepEqual(words.summaryOf(checks), { problems: 0, unknown: 0, fine: 5, words: "Everything checked is fine" });
});

test("two pieces are judged as the part really sits, turned and all", () => {
  const pair = (/** @type {number[]} */ at) => ({ kind: "join", of: [{ kind: "box", size: [10, 10, 10] }, { kind: "box", size: [10, 10, 10], at }] });
  assert.equal(one(check([{ ...part("two", pair([0, 0, 30])), turn: [90, 0, 0], at: [0, 0, 5] }]), "pieces-two"), undefined, "one above the other, laid down, both sit on the bed");
  assert.match(one(check([{ ...part("two", pair([0, 30, 0])), turn: [90, 0, 0], at: [0, 0, 5] }]), "pieces-two")?.say ?? "", /separate pieces/, "side by side, stood up, one's in the air");
});

test("a rough time is said as a person would, never 1 hours or 1.25 hours", () => {
  assert.deepEqual([2, 48, 55, 62, 74, 90, 200].map(checking.timeWords), ["5 minutes", "50 minutes", "1 hour", "1 hour", "1 hour 15 minutes", "1 hour 30 minutes", "3 hours 15 minutes"]);
});

test("the rest is only called fine when something was", () => {
  const each = (/** @type {string} */ answer) => ({ id: answer, group: "print", answer, say: "", parts: [], at: null });
  assert.equal(words.summaryOf([each("unknown")]).words, "1 can't tell");
  assert.equal(words.summaryOf([each("unknown"), each("fine")]).words, "1 can't tell, the rest fine");
});

test("too big for the bed, off its edge and below it are each a problem with the place", () => {
  assert.equal(one(check([part("long", { kind: "box", size: [400, 20, 10] })]), "bed").say, "It's 400 by 20 by 10 mm, and the bed takes 256 by 256 by 256: it won't fit in one print, whichever side it sits on and however it's turned.");
  const off = one(check([part("box", { kind: "box", size: [40, 30, 20] }, [120, 0, 0])]), "bed");
  assert.deepEqual([off.answer, off.parts, off.at.max[0]], ["problem", ["box"], 140]);
  assert.match(off.say, /^Example box sticks out past the edge of the bed\. It all fits if it's moved back on/);
  const under = one(check([part("box", { kind: "box", size: [40, 30, 20] }, [0, 0, -3])]), "under-box");
  assert.equal(under.say, "Example box goes 3 mm below the bed: lift it so its underside is at 0.");
});

test("something too big as it lies isn't said to never fit when turning it, standing it on another side or moving its parts closer does it", () => {
  const bed = (/** @type {any[]} */ ...parts) => one(check(parts), "bed").say;
  const box = (/** @type {string} */ id, /** @type {number[]} */ size, /** @type {number[]} */ at = [0, 0, 0]) => part(id, { kind: "box", size }, at);
  assert.equal(bed(box("rail", [300, 20, 10])), "It's 300 by 20 by 10 mm as it is, and the bed takes 256 by 256 by 256. It does fit corner to corner, turned about 45 degrees on the bed: turn it before you print it.");
  assert.equal(bed(box("pole", [20, 20, 300])), "It's 20 by 20 by 300 mm as it is, and the bed takes 256 by 256 by 256. It does fit on another of its sides, turned about 45 degrees on the bed: turn it before you print it.");
  assert.equal(bed(box("board", [300, 240, 10])), "It's 300 by 240 by 10 mm as it is, and the bed takes 256 by 256 by 256. It does fit on another of its sides, turned about 45 degrees on the bed: turn it before you print it.");
  assert.equal(bed(box("a", [100, 20, 10], [-90, 0, 0]), box("b", [100, 20, 10], [90, 0, 0])), "Laid out like this it's 280 by 20 by 10 mm, and the bed takes 256 by 256 by 256. Each part fits by itself: move them closer together, or print them in more than one go.");
  assert.equal(bed(box("a", [100, 20, 10]), box("rail", [300, 20, 10], [0, 60, 0])).split(" as it is")[0], "Example rail is 300 by 20 by 10 mm");
  assert.match(bed(box("a", [300, 300, 300]), box("rail", [300, 20, 10], [0, 200, 0]), box("b", [257, 257, 257], [300, 0, 0])), /^Example a is 300 by 300 by 300 mm, .*however it's turned\. Nor will Example b\.$/);
  assert.equal(one(check([box("plate", [256, 256, 256])]), "bed").answer, "fine");
  const rail = (/** @type {number} */ long) => checking.turnToFit([[0, 0], [long, 0], [long, 20], [0, 20]]);
  assert.deepEqual([rail(256), rail(342), rail(343)], [0, 45, null], "342 mm is as long as a 20 mm rail can be corner to corner");
  const leaning = [[0, 0], [340, 0], [340, 20], [0, 20]].map(([x, y]) => [x * Math.cos(0.35) - y * Math.sin(0.35), x * Math.sin(0.35) + y * Math.cos(0.35)]);
  assert.equal(Math.round(checking.turnToFit(leaning)), 25, "one that lies 20 degrees round already needs 25 more, not 45");
});

test("a ball has no flat face to sit on, and a part in mid air floats, but a part resting on another doesn't", () => {
  const ball = check([part("ball", { kind: "sphere", r: 10 })]);
  assert.match(one(ball, "flat-ball").say, /^Example ball touches the bed on only [\d.]+ mm²: it needs a flat face to sit on/);
  assert.equal(one(ball, "sits"), undefined);
  const floats = check([part("base", { kind: "box", size: [40, 30, 20] }), part("up", { kind: "box", size: [10, 10, 10] }, [60, 0, 15])]);
  assert.equal(one(floats, "loose-up").say, "Example up floats 15 mm above the bed with nothing under it: it'd be printed on thin air.");
  const stacked = check([part("base", { kind: "box", size: [40, 30, 20] }), part("up", { kind: "box", size: [10, 10, 10] }, [0, 0, 20])]);
  assert.equal(one(stacked, "loose-up"), undefined);
  assert.equal(one(stacked, "sits").say, "Every part sits flat on the bed, or on another part that does.");
});

test("an overhang past 45 degrees is a problem when it's big and a can't-tell when it's small, and a 45 degree slope is fine", () => {
  const tee = check([part("tee", { kind: "join", of: [{ kind: "box", size: [10, 10, 30] }, { kind: "box", size: [50, 30, 5], at: [0, 0, 30] }] })]);
  const hang = one(tee, "overhang-tee");
  assert.deepEqual([hang.answer, hang.at.min[2]], ["problem", 30]);
  assert.match(hang.say, /^Example tee has 14 cm² hanging out past 45 degrees with nothing under it: it'll need supports/);
  const lip = one(check([part("lip", { kind: "join", of: [{ kind: "box", size: [10, 10, 30] }, { kind: "box", size: [12, 10, 5], at: [1, 0, 30] }] })]), "overhang-lip");
  assert.deepEqual([lip.answer, /may bridge, or may droop/.test(lip.say)], ["unknown", true]);
  const slope = check([part("slope", { kind: "extrude", h: 20, outline: [[0, 0], [10, 0], [30, 20], [20, 20]], turn: [90, 0, 0] })]);
  assert.equal(one(slope, "overhang").answer, "fine");
  assert.equal(one(check([part("cone", { kind: "cone", r: 10, top: 0, h: 15 })]), "overhang").answer, "fine");
});

test("a thing that flares out straight from the bed is said to hang out, by as much of it as is past the first few layers", () => {
  const cup = (/** @type {number} */ top) => check([part("cup", { kind: "cone", r: 8, top, h: 12 })]);
  assert.equal(one(cup(19), "overhang").answer, "fine", "under 45 degrees all the way");
  const flared = one(cup(30), "overhang-cup");
  assert.deepEqual([flared.answer, flared.at.min[2].toFixed(1), one(cup(30), "overhang")], ["problem", "0.8", undefined]);
  assert.match(flared.say, /^Example cup has 29(\.\d)? cm² hanging out past 45 degrees/);
  const [whole] = checking.overhangsOf({ numProp: 3, vertProperties: new Float32Array([0, 0, 5, 0, 10, 5, 10, 0, 5]), triVerts: new Uint32Array([0, 1, 2]), runIndex: new Uint32Array([0, 3]), runOriginalID: new Uint32Array([0]) });
  assert.equal(whole.area, 50);
  const slope = (/** @type {number} */ from) => checking.overhangsOf({ numProp: 3, vertProperties: new Float32Array([0, 0, 0, 0, 10, 0, 20, 0, 10]), triVerts: new Uint32Array([0, 1, 2]), runIndex: new Uint32Array([0, 3]), runOriginalID: new Uint32Array([0]) }, null, from);
  assert.deepEqual([slope(0)[0].area.toFixed(3), slope(5)[0].area.toFixed(3), slope(10)], [(100 * Math.hypot(1, 0.5)).toFixed(3), (25 * Math.hypot(1, 0.5)).toFixed(3), []]);
});

test("a plate across posts hangs out everywhere a post isn't, wherever the posts are, and one held all over needs nothing", () => {
  const on = (/** @type {number[][]} */ ...posts) => check([...posts.map((at, k) => part(`post-${k}`, { kind: "box", size: [6, 6, 20] }, [...at, 0])), part("plate", { kind: "box", size: [90, 90, 4] }, [0, 0, 20])]);
  for (const posts of [[[15, 15], [-15, -15]], [[-15, 15], [15, -15]], [[40, 0], [-40, 0]]]) {
    const hang = one(on(...posts), "overhang-plate");
    assert.match(hang?.say ?? "", /^Example plate has 80\.3 cm² hanging out past 45 degrees/, JSON.stringify(posts));
  }
  const held = (/** @type {number} */ wide) => check([part("block", { kind: "box", size: [90, 90, 20] }), part("plate", { kind: "box", size: [wide, 90, 4] }, [0, 0, 20.2])]);
  assert.equal(one(held(90), "overhang").answer, "fine");
  assert.match(one(held(91), "overhang-plate").say, /small overhang past 45 degrees \(90 mm²\)/, "half a millimetre proud each side");
});

test("a wall thinner than two nozzle widths is found whichever way it faces, and a wedge's sharp edge isn't called one", () => {
  const cup = (/** @type {number} */ wall) => part("cup", { kind: "cut", of: [{ kind: "box", size: [40, 30, 20] }, { kind: "box", size: [40 - 2 * wall, 30 - 2 * wall, 20], at: [0, 0, 2] }] });
  const thin = one(check([cup(0.5)]), "walls-cup");
  assert.equal(thin.say, "Example cup has a wall thinner than 0.8 mm, two widths of the 0.4 mm nozzle: it may print as one weak line, or not at all.");
  assert.ok(thin.at.max[2] > thin.at.min[2]);
  assert.equal(one(check([cup(0.8)]), "walls").answer, "fine");
  assert.equal(one(check([cup(2)]), "walls").answer, "fine");
  const floor = check([part("tray", { kind: "cut", of: [{ kind: "box", size: [40, 30, 20] }, { kind: "box", size: [36, 26, 20], at: [0, 0, 0.4] }] })]);
  assert.equal(one(floor, "walls-tray").answer, "problem", "a floor 0.4 mm thick");
  assert.equal(one(check([part("wedge", { kind: "wedge", size: [20, 10, 10] })]), "walls").answer, "fine");
  assert.equal(one(check([part("gear", { kind: "gear", teeth: 20, module: 1.5, h: 6, bore: 2.6 })]), "walls").answer, "fine");
});

test("a part with two pockets for a Pico says so once, and one that's the wrong size beside a right one is still found", () => {
  const holder = (/** @type {number} */ other) => check([part("case", { kind: "cut", of: [{ kind: "box", size: [60, 60, 8] }, { kind: "box", size: [51.5, 21.5, 8], at: [0, -13, 2] }, { kind: "box", size: [51.5, other, 8], at: [0, 13, 2] }] })]).filter((/** @type {any} */ each) => each.id === "pocket-case");
  assert.deepEqual(holder(21.5).map((/** @type {any} */ each) => each.answer), ["fine"]);
  assert.deepEqual(holder(21.1).map((/** @type {any} */ each) => each.answer), ["fine", "problem"]);
});

test("two parts that overlap are a problem with where, and parts meant to move need the gap between them", () => {
  const overlap = check([part("a", { kind: "box", size: [20, 20, 20] }), part("b", { kind: "box", size: [20, 20, 20] }, [15, 0, 0])]);
  const hit = one(overlap, "overlap-a-b");
  assert.equal(hit.say, "Example a and Example b overlap by 2000 mm³: printed like this they'd be one piece. Move one, or cut one out of the other.");
  assert.deepEqual([hit.at.min[0], hit.at.max[0]], [5, 10]);
  assert.equal(one(check([part("a", { kind: "box", size: [20, 20, 20] }), part("b", { kind: "box", size: [20, 20, 20] }, [40, 0, 0])]), "overlap").say, "No two parts overlap.");
  const hinge = (/** @type {number} */ r) => ({ parts: [part("plate", { kind: "cut", of: [{ kind: "box", size: [30, 30, 6] }, { kind: "cylinder", r: 4, h: 8, at: [0, 0, -1] }] }), part("pin", { kind: "cylinder", r, h: 6 })], joints: [{ id: "turn", part: "pin", on: "plate", kind: "turn", at: [0, 0, 0], axis: "z", min: null, max: null, spring: "none", free: false }] });
  const tight = check(hinge(3.9).parts, { joints: hinge(3.9).joints });
  assert.match(one(tight, "gap-pin-plate").say, /^Example pin and Example plate are meant to move, and there's only 0\.\d+ mm between them: under the gap of 0\.3 mm, so they may print stuck together\.$/);
  const loose = check(hinge(3.6).parts, { joints: hinge(3.6).joints });
  assert.equal(one(loose, "gaps").say, "The parts that move against each other have at least the gap of 0.3 mm.");
  assert.equal(one(loose, "gap-pin-plate"), undefined);
});

test("holes are held against real screws: a clearance hole is fine, an odd size can't be told, and the Pico's four holes and its pocket are recognised", () => {
  const plate = (/** @type {number[]} */ ...ds) => part("plate", { kind: "cut", of: [{ kind: "box", size: [80, 40, 4] }, ...ds.map((d, at) => ({ kind: "cylinder", r: d / 2, h: 6, at: [-30 + at * 15, 0, -1] }))] });
  const checks = check([plate(3.4, 3, 2.05)]);
  assert.deepEqual([one(checks, "hole-plate:3.40").answer, one(checks, "hole-plate:3.40").say], ["fine", "Example plate has a 3.4 mm hole: an M3 screw passes through (the normal fit)."]);
  assert.deepEqual([one(checks, "hole-plate:3.00").answer, one(checks, "hole-plate:3.00").say], ["fine", "Example plate has a 3 mm hole: an M2.5 screw passes through (between the close and loose fits)."]);
  assert.equal(one(checks, "hole-plate:2.05").say, "Example plate has a 2.05 mm hole, the size drilled for an M2.5 thread in metal: in a printed hole a screw may bite or may split it.");
  const odd = one(check([plate(4, 4, 1, 9)]), "hole-plate:4.00");
  assert.deepEqual([odd.answer, odd.say, odd.lookUp], ["unknown", "Example plate has 2 holes of 4 mm, which isn't a screw's size: an M3 rattles in it (it wants 3.2 to 3.6 mm) and an M4 won't pass (it wants 4.3 to 4.8 mm).", "Screw holes: M2 2.4, M2.5 2.9, M3 3.4, M4 4.5, M5 5.5 mm for the normal fit."]);
  assert.match(screws.holeFit(1).say, /too small for any screw on the list to pass: an M2 wants 2\.2 to 2\.6 mm/);
  assert.match(screws.holeFit(9).say, /bigger than any screw on the list needs/);
  for (const screw of screws.screws) assert.deepEqual([screws.holeFit(screw.normal).answer, screws.holeFit(screw.normal).screw], ["fine", screw.name]);
  const board = part("board", { kind: "cut", of: [{ kind: "box", size: [60, 30, 3] }, { kind: "repeat", count: 2, step: [47, 0, 0], at: [-23.5, -5.7, -1], of: { kind: "repeat", count: 2, step: [0, 11.4, 0], of: { kind: "cylinder", r: 1.2, h: 5 } } }] });
  const pico = check([board]);
  assert.equal(one(pico, "pico-board").say, "Example board has holes 11.4 by 47 mm apart: the Pico's mounting holes, which are 2.1 mm, for M2 screws.");
  assert.equal(pico.filter((/** @type {any} */ each) => each.id.startsWith("hole-")).length, 0);
  const pocket = (/** @type {number} */ w) => part("case", { kind: "cut", of: [{ kind: "box", size: [60, 30, 8] }, { kind: "box", size: [51.5, w, 8], at: [0, 0, 2] }] });
  assert.equal(one(check([pocket(21.5)]), "pocket-case").say, "A Pico (51 by 21 mm) drops into Example case with 0.25 mm to spare each side.");
  assert.deepEqual([one(check([pocket(21.1)]), "pocket-case").answer, /a Pico is 51 by 21, and wants 0\.25 mm of room each side/.test(one(check([pocket(21.1)]), "pocket-case").say)], ["problem", true]);
  assert.equal(one(check([part("case", { kind: "cut", of: [{ kind: "box", size: [60, 40, 8] }, { kind: "box", size: [30, 30, 8], at: [0, 0, 2] }] })]), "pocket-case"), undefined, "a pocket that isn't the Pico's size is nobody's business");
});

test("a screw is only said to pass through a hole that goes right through, and a hole that misses the part isn't one", () => {
  const block = (/** @type {any[]} */ ...cuts) => check([part("block", { kind: "cut", of: [{ kind: "box", size: [30, 30, 12] }, ...cuts] })]).filter((/** @type {any} */ each) => /^(hole|pico)-/.test(each.id));
  const hole = (/** @type {number} */ d, /** @type {number} */ h, /** @type {number[]} */ at, more = {}) => ({ kind: "cylinder", r: d / 2, h, at, ...more });
  const through = "Example block has a 3.4 mm hole: an M3 screw passes through (the normal fit).";
  const says = (/** @type {any[]} */ ...cuts) => block(...cuts).map((/** @type {any} */ each) => each.say);
  assert.deepEqual(says(hole(3.4, 14, [0, 0, -1])), [through]);
  assert.deepEqual(says(hole(3.4, 12, [0, 0, 0])), [through], "cut exactly as deep as the block");
  assert.deepEqual(says(hole(3.4, 40, [-20, 5, 6], { turn: [0, 90, 0] })), [through], "sideways");
  const [stops] = block(hole(3.4, 10, [0, 0, 7]));
  assert.deepEqual([stops.answer, stops.say, stops.id], ["unknown", "Example block has a 3.4 mm hole that stops part way, 5 mm deep: an M3 screw goes in (the normal fit), but not right through.", "hole-block:3.40:stops"]);
  assert.deepEqual(says(hole(3.4, 10, [80, 0, 0]), hole(3.4, 10, [0, 0, 30])), [], "beside it, and above it");
  assert.deepEqual(says(hole(3.4, 5, [0, 0, 3])), [], "shut in, with no way out");
  assert.deepEqual(says(hole(3.4, 14, [0, 0, -1]), hole(3.4, 10, [0, 0, 30])), [through], "one cut that misses isn't counted with the hole it's in line with");
  assert.deepEqual(says(hole(3.4, 14, [-8, 0, -1]), hole(3.4, 14, [8, 0, -1]), hole(3.4, 6, [0, 8, 8]), hole(3.4, 5, [0, -8, 8]), hole(3.4, 5, [90, 0, 0])), ["Example block has 2 holes of 3.4 mm: an M3 screw passes through (the normal fit).", "Example block has 2 holes of 3.4 mm that stop part way, 4 mm deep: an M3 screw goes in (the normal fit), but not right through."]);
  assert.deepEqual(says(hole(3.4, 8, [0, 0, -1]), hole(3.4, 8, [0, 0, 6])), ["Example block has 2 holes of 3.4 mm: an M3 screw passes through (the normal fit)."], "two cuts that meet in the middle go right through");
  assert.deepEqual(says(hole(3.4, 14, [0, 0, -1]), hole(6.5, 5, [0, 0, 9])).map((/** @type {string} */ say) => say.split(",")[0]), ["Example block has a 3.4 mm hole: an M3 screw passes through (the normal fit).", "Example block has a 6.5 mm hole that stops part way"], "a recess for the screw's head stops, and the hole under it doesn't");
  const box = [{ kind: "box", size: [26, 26, 12], at: [0, 0, 2] }];
  assert.deepEqual(says(...box, hole(3.4, 6, [-18, 0, 7], { turn: [0, 90, 0] })), [through], "through one wall of a hollow box, with the other wall behind it");
  assert.deepEqual(block({ kind: "repeat", count: 2, step: [47, 0, 0], at: [-23.5, -5.7, 40], of: { kind: "repeat", count: 2, step: [0, 11.4, 0], of: { kind: "cylinder", r: 1.2, h: 5 } } }), [], "four holes in thin air aren't the Pico's");
});

test("how far outside its base the weight sits is measured to the nearest of the base, whichever way it leans", () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
  for (const hull of [square, [...square].reverse(), [...square.slice(2), ...square.slice(0, 2)]]) {
    const margin = (/** @type {number} */ x, /** @type {number} */ y) => Number(checking.insideHull([x, y], hull).toFixed(3));
    assert.deepEqual([margin(5, 5), margin(2, 6), margin(13, 5), margin(-3, 5), margin(5, 14), margin(5, -4), margin(13, 14), margin(-3, -4)], [5, 2, -3, -3, -4, -4, -5, -5]);
  }
  const flag = (/** @type {number} */ x, /** @type {number} */ y) => one(check([part("flag", { kind: "join", of: [{ kind: "box", size: [10, 10, 40] }, { kind: "box", size: [x === 0 ? 10 : 60, y === 0 ? 10 : 60, 10], at: [x * 30, y * 30, 30] }] })]), "stand-flag").say;
  assert.equal(new Set([flag(1, 0), flag(-1, 0), flag(0, 1), flag(0, -1)]).size, 1);
});

test("something whose weight is outside its base would tip, one near the edge only just stands", () => {
  const tips = check([part("flag", { kind: "join", of: [{ kind: "box", size: [10, 10, 40] }, { kind: "box", size: [60, 10, 10], at: [30, 0, 30] }] })]);
  const stand = one(tips, "stand-flag");
  assert.deepEqual([stand.answer, /^Example flag would tip over: its weight sits [\d.]+ mm outside its base\.$/.test(stand.say)], ["problem", true]);
  const nearly = check([part("lean", { kind: "join", of: [{ kind: "box", size: [10, 10, 40] }, { kind: "box", size: [26, 10, 10], at: [8, 0, 30] }] })]);
  assert.deepEqual([one(nearly, "stand-lean").answer, /^Example lean only just stands: its weight is 1\.\d mm inside the edge of its base, so a knock would tip it\.$/.test(one(nearly, "stand-lean").say)], ["unknown", true]);
  const two = check([part("a", { kind: "box", size: [20, 20, 20] }), part("flag", { kind: "join", of: [{ kind: "box", size: [10, 10, 40] }, { kind: "box", size: [60, 10, 10], at: [30, 0, 30] }] }, [80, 0, 0])]);
  assert.equal(one(two, "stand"), undefined, "one part tipping means not every part stands");
  assert.equal(one(two, "stand-flag").answer, "problem");
});

test("every figure a check leans on has a page that was opened, and the checks free everything they make", () => {
  for (const [key, entry] of Object.entries(screws.sources)) assert.match(entry.url, /^https:\/\//, key);
  assert.deepEqual(Object.keys(screws.sources).sort(), ["a1", "bond", "clearance", "corner", "creep", "infill", "iso", "pico", "pla", "tap"]);
  assert.deepEqual([screws.pico.long, screws.pico.wide, screws.pico.holeD, screws.pico.holesWide, screws.pico.holesLong], [51, 21, 2.1, 11.4, 47]);
  const caseFile = source("./circuits/boards/cases/filament-box.scad");
  assert.match(caseFile, /^board_length = 51;$/m);
  assert.match(caseFile, /^board_width = 21;$/m);
  assert.match(caseFile, /^clearance = 0\.25;$/m);
  assert.deepEqual([screws.nozzle, screws.filament.d, screws.filament.density], [0.4, 1.75, 1.24]);
  assert.equal(model.bed.x, 256);
  for (let run = 0; run < 25; run += 1) check([part("cup", { kind: "cut", of: [{ kind: "box", size: [40, 30, 20] }, { kind: "box", size: [36, 26, 20], at: [0, 0, 2] }] }), part("pin", { kind: "cylinder", r: 3, h: 30 }, [40, 0, 0])]);
});
