// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundledText, source } from "./forge-rig.js";

const { rover, wheel, body } = await bundledText(`
export * as rover from "./src/forge/rover.ts";
export * as wheel from "./src/forge/rover-wheel.ts";
export * as body from "./src/forge/rover-body.ts";
`);
const guide = source("../docs/printed-robot.md");
const program = source("circuits/boards/drive_mix.py");
const rows = (/** @type {string} */ first) => {
  const lines = guide.split("\n");
  const from = lines.findIndex((/** @type {string} */ line) => line.startsWith(`| ${first} |`));
  assert.ok(from > 0, first);
  const end = lines.findIndex((/** @type {string} */ line, /** @type {number} */ k) => k > from && !line.startsWith("|"));
  return lines.slice(from + 2, end).map((/** @type {string} */ line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
};

test("the guide's table of motors is its own sum: the speed, the push it takes and how hard each one works", () => {
  const weight = 1.05;
  assert.match(guide, /weighs about 1\.05 kg/);
  assert.match(guide, /takes a quarter of a second to bring a wheel up to flat out/);
  const rises = Number(/^def ramp\(.*up=(\d+)/m.exec(program)?.[1]) / 1000;
  assert.equal(rises, 0.25);
  const faces = /^AT = \(([^)]+)\)$/m.exec(program)?.[1]?.split(",").map(Number) ?? [];
  const least = Math.max(...faces.map((turn) => Math.abs(Math.sin((turn * Math.PI) / 180))));
  assert.match(guide, new RegExp(`only need ${least.toFixed(2)} of that, so it's there in ${(rises * least).toFixed(2)} s`));
  const table = rows("`motor`");
  assert.equal(table.length, 5);
  for (const [number, name, fast, push, stalls, share] of table) {
    const turns = Number(/^(\d+) turns/.exec(fast)?.[1]);
    const speed = (Math.PI * 2 * wheel.wheel.r * turns) / 60000;
    const each = ((weight * speed) / (rises * least) + (2 / 3) * 0.15 * weight * 9.81) / Math.sqrt(3);
    const twist = (each * wheel.wheel.r) / 1000 / 0.0980665;
    assert.ok(Math.abs(Number(/, ([\d.]+) m\/s/.exec(fast)?.[1]) - speed) < 0.006, `${name} goes ${speed} m/s`);
    assert.ok(Math.abs(Number.parseFloat(push) - twist) < 0.011, `${name} pushes ${twist} kg·cm`);
    assert.ok(Math.abs(Number.parseFloat(share) - (100 * Number.parseFloat(push)) / Number.parseFloat(stalls)) < 1.6, `${number} ${name} ${share}`);
  }
});

test("the guide lists the files the studio has, the sizes they start at, and as many screws as there are holes for", () => {
  assert.deepEqual(rows("File").map((row) => row[0]), rover.prints.map((/** @type {{ name: string }} */ one) => one.name));
  const screws = Object.fromEntries(rows("Thing").filter((row) => row[0].startsWith("M3 screws")).map((row) => [Number(/(\d+) mm/.exec(row[0])?.[1]), Number(row[1])]));
  const { hullBolts, pillars, holderBolts, panelBolts, roofBolts, hoodBolts, doorBolts } = body;
  assert.deepEqual(screws, { 20: 3 * 3, 10: hullBolts.length + pillars.length + holderBolts.length, 8: panelBolts.length + 1 + roofBolts.length + hoodBolts.length + doorBolts.length });
  const starts = Object.fromEntries(rows("Name").map((row) => [row[0].replaceAll("`", ""), row[1]]));
  const { axle, spline, motor, phonelong, phonewide, phonethick } = rover.roverSizes;
  assert.deepEqual(starts, { "the gap": `${rover.roverGap} mm`, motor: `${motor}`, spline: `${spline} mm`, axle: `${axle} mm`, "phonelong, phonewide, phonethick": `${phonelong}, ${phonewide}, ${phonethick} mm` });
  assert.match(guide, new RegExp(`filament \\| 36 pieces, ${wheel.wheel.pin} mm long`));
});
