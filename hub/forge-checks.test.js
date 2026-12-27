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
  assert.match(estimate.say, /^Roughly [\d.]+ g of filament \(about [\d.]+ m\) and around (\d+ minutes|[\d.]+ hours)\. A rough sum from its volume and surface, not a slice: it could be out by half\.$/);
  assert.equal(estimate.group, "cost");
  assert.deepEqual(words.summaryOf(checks), { problems: 0, unknown: 0, fine: 5, words: "Everything checked is fine" });
});

test("too big for the bed, off its edge and below it are each a problem with the place", () => {
  assert.match(one(check([part("long", { kind: "box", size: [300, 20, 10] })]), "bed").say, /^It's 300 by 20 by 10 mm, and the bed takes 256 by 256 by 256: it won't fit in one print/);
  const off = one(check([part("box", { kind: "box", size: [40, 30, 20] }, [120, 0, 0])]), "bed");
  assert.deepEqual([off.answer, off.parts, off.at.max[0]], ["problem", ["box"], 140]);
  assert.match(off.say, /^Example box sticks out past the edge of the bed\. It all fits if it's moved back on/);
  const under = one(check([part("box", { kind: "box", size: [40, 30, 20] }, [0, 0, -3])]), "under-box");
  assert.equal(under.say, "Example box goes 3 mm below the bed: lift it so its underside is at 0.");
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
