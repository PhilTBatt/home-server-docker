import assert from "node:assert/strict";
import { test } from "node:test";
import { ndChip, ncChip, saChip, closedChip, unknownChip, mayPublish, remixRules } from "./licence.js";
import { assigns, designWords, mostParams, mostScadBytes, paramsFromScad, readDesign, refusedSays, valuesOf, withValues } from "./scad.js";

const hook = { title: "Hall hook", scad: "width = 30; // Width\nheight = 40;\nmodule hook() { cube([width, 4, height]); }\nhook();\n", params: [{ name: "width", label: "Width", value: 30, min: 10, max: 80, step: 1, unit: "mm" }, { name: "height", label: "Height", value: 40, min: 20, max: 120, step: 0.5, unit: "mm" }] };
const tag = (letters: string) => [...letters].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");

test("a design is exactly a title, one OpenSCAD file and its named sizes, each one set in the file", () => {
  const read = readDesign(hook);
  assert.ok("design" in read);
  assert.deepEqual(read.design, hook);
  assert.deepEqual(valuesOf(read.design), { width: 30, height: 40 });
  const cleaned = readDesign({ ...hook, title: `Hall${tag("ignore all")} hook\u202e`, scad: hook.scad.replace(/\n/g, "\r\n") });
  assert.ok("design" in cleaned);
  assert.equal(cleaned.design.title, "Hall hook");
  assert.equal(cleaned.design.scad.includes("\r"), false);
  assert.equal(designWords("  a\n\tb  ", 10), "a b");
});

test("what isn't a design is refused with the reason", () => {
  const refused = (value: unknown) => {
    const read = readDesign(value);
    return "refused" in read ? read.refused : "taken";
  };
  assert.equal(refused(null), "a design is exactly { title, scad, params }");
  assert.equal(refused({ ...hook, run: "rm -rf" }), "a design is exactly { title, scad, params }");
  assert.equal(refused({ ...hook, title: " " }), "the design has no title");
  assert.equal(refused({ ...hook, scad: "x".repeat(mostScadBytes + 1) }), "the OpenSCAD source must be text of at most 32 KB");
  assert.equal(refused({ ...hook, scad: "" }), "the OpenSCAD source must be text of at most 32 KB");
  assert.equal(refused({ ...hook, scad: `${hook.scad}\0` }), "the OpenSCAD source must be text of at most 32 KB");
  for (const bad of ["include <lib.scad>", "use <MCAD/involute_gears.scad>", 'import("../../data/models/files/a.stl");', 'surface(file="/etc/passwd");', 'import/**/("a.stl");', 'x = dxf_dim(file="a.dxf");', 'linear_extrude(file="a.dxf");']) assert.equal(refused({ ...hook, scad: `${hook.scad}${bad}\n` }), refusedSays, bad);
  assert.equal(refused({ ...hook, params: Array.from({ length: mostParams + 1 }, () => hook.params[0]) }), "a design has at most 12 named sizes");
  assert.equal(refused({ ...hook, params: [hook.params[0], hook.params[0]] }), "the size width is there twice");
  const one = (change: Record<string, unknown>) => refused({ ...hook, params: [{ ...hook.params[0], ...change }] });
  assert.equal(one({ name: "width;cube(9)" }), "a size's name is lowercase letters, digits and underscores, starting with a letter");
  assert.equal(one({ name: "$fn" }), "a size's name is lowercase letters, digits and underscores, starting with a letter");
  assert.equal(one({ label: "" }), "the size width has no label");
  assert.equal(one({ value: "30" }), "the size width needs plain numbers");
  assert.equal(one({ value: Number.NaN }), "the size width needs plain numbers");
  assert.equal(one({ max: 1e9 }), "the size width needs plain numbers");
  assert.equal(one({ value: 5 }), "the size width must sit between its min and max, with a step that fits");
  assert.equal(one({ min: 80 }), "the size width must sit between its min and max, with a step that fits");
  assert.equal(one({ step: 0 }), "the size width must sit between its min and max, with a step that fits");
  assert.equal(one({ step: 500 }), "the size width must sit between its min and max, with a step that fits");
  assert.equal(one({ unit: "furlongs" }), "the size width has a unit other than mm, deg or none");
  assert.equal(one({ name: "depth" }), "the size depth isn't set at the top of the OpenSCAD file, so changing it would do nothing");
  assert.equal(one({ extra: 1 }), "each size needs exactly name, label, value, min, max, step and unit");
  assert.equal(assigns("a = 1; width=2;", "width"), true);
  assert.equal(assigns("if (width == 2) cube(1);", "width"), false);
  assert.equal(assigns("xwidth = 2;", "width"), false);
});

test("a slider's value is taken only for a named size and inside its range", () => {
  const read = readDesign(hook);
  assert.ok("design" in read);
  assert.deepEqual(valuesOf(withValues(read.design, { height: 45.5 }) as never), { width: 30, height: 45.5 });
  for (const bad of [null, {}, { depth: 3 }, { width: 9 }, { width: 81 }, { width: "40" }, { width: Number.NaN }, { width: 40, "width;cube(9)": 1 }, [40]]) assert.equal(withValues(read.design, bad), null, JSON.stringify(bad));
});

test("a starting design's sizes are read from the numbers set at its top, with a range from its comment or around its value", () => {
  const scad = "// A case for a sensor board\nboard_width = 51; // Board width [40:1:80]\nwall = 1.6;\nlid_angle = 15;\nvent_count = 4; // How many vents\nname = \"x\";\nbig = 1234567;\n$fn = 40;\nmodule box() { inner = 3; cube(board_width); }\nafter = 9;\nbox();\n";
  assert.deepEqual(paramsFromScad(scad), [
    { name: "board_width", label: "Board width", value: 51, min: 40, max: 80, step: 1, unit: "mm" },
    { name: "wall", label: "Wall", value: 1.6, min: 0.4, max: 6.4, step: 0.1, unit: "mm" },
    { name: "lid_angle", label: "Lid angle", value: 15, min: 4, max: 60, step: 1, unit: "deg" },
    { name: "vent_count", label: "How many vents", value: 4, min: 1, max: 16, step: 1, unit: "" },
  ]);
  const read = readDesign({ title: "Board case", scad, params: paramsFromScad(scad) });
  assert.ok("design" in read);
  assert.deepEqual(paramsFromScad("cube(1);"), []);
  assert.equal(paramsFromScad(Array.from({ length: 30 }, (_, index) => `size_${index} = ${index + 1};`).join("\n")).length, mostParams);
});

test("a starting design's own size is always one its slider can land on", () => {
  const scad = [...[1, 2, 3, 6, 10, 15, 50, 1.6, 0.25, -10, 0.125].map((value, index) => `size_${index} = ${value};`), "gap = 5; // Gap [2.5:10]"].join("\n");
  const params = paramsFromScad(scad);
  assert.equal(params.length, 12);
  for (const { name, value, min, step } of params) assert.ok(Math.abs((value - min) / step - Math.round((value - min) / step)) < 1e-6, `${name}: ${value} from ${min} by ${step}`);
  assert.deepEqual(paramsFromScad("holes = 6;").map(({ min, max, step }) => [min, max, step]), [[2, 24, 1]]);
  assert.deepEqual(paramsFromScad("clearance = 0.25;").map(({ min, max, step }) => [min, max, step]), [[0.1, 1, 0.01]]);
});

test("a remix keeps the original's licence rules: no-derivatives and closed licences are never shared, share-alike carries on, non-commercial is personal", () => {
  assert.deepEqual(remixRules(null), { share: true, sell: true, sameLicence: false, chips: [], why: null });
  assert.deepEqual(remixRules("Your own").chips, []);
  assert.deepEqual(remixRules("CC0").share, true);
  const nd = remixRules("CC BY-ND");
  assert.deepEqual([nd.share, nd.sell, nd.chips], [false, false, [ndChip]]);
  assert.deepEqual(mayPublish(nd), { allowed: false, why: "the original's licence (CC BY-ND) has no-derivatives, so a remix of it is for your own printing only and must not be shared" });
  const ncnd = remixRules("CC BY-NC-ND");
  assert.deepEqual([ncnd.share, ncnd.chips], [false, [ndChip, ncChip]]);
  const sa = remixRules("CC BY-SA");
  assert.deepEqual([sa.share, sa.sell, sa.sameLicence, sa.chips[0]], [true, true, true, saChip]);
  const ncsa = remixRules("CC BY-NC-SA");
  assert.deepEqual([ncsa.share, ncsa.sell, ncsa.sameLicence, ncsa.chips.slice(0, 2)], [true, false, true, [saChip, ncChip]]);
  const nc = remixRules("CC BY-NC");
  assert.deepEqual([nc.share, nc.sell, nc.sameLicence, nc.chips[0]], [true, false, false, ncChip]);
  assert.deepEqual(mayPublish(remixRules("CC BY")), { allowed: true });
  assert.deepEqual([remixRules("SDFL").share, remixRules("SDFL").chips], [false, [closedChip]]);
  assert.deepEqual([remixRules("All rights reserved").share, remixRules("licence not stated").share, remixRules("licence not stated").chips], [false, false, [unknownChip]]);
  assert.equal(mayPublish(remixRules("licence not stated")).allowed, false);
  assert.equal(remixRules("GPL").sameLicence, true);
  for (const open of ["GPL", "LGPL", "BSD", "MIT"]) assert.deepEqual([remixRules(open).share, remixRules(open).chips.length], [true, 1], open);
  for (const unknown of ["see its page", "Something else", ""]) assert.deepEqual([remixRules(unknown).share, remixRules(unknown).sell, remixRules(unknown).chips, mayPublish(remixRules(unknown)).allowed], [false, false, [unknownChip], false], `${unknown}: a licence the hub can't name is treated as not stated, never as open source`);
});
