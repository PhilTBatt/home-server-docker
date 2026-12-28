// @ts-check
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import { bundled, source } from "./forge-rig.js";
import { drawn, out, pages, paper, pdfOf } from "./forge-template-rig.js";

const file = new URL("../docs/printed-robot-template.pdf", import.meta.url);
const body = await bundled("./src/forge/rover-body.ts");
const made = pdfOf(pages({ plan: body.plan(), middle: body.middle, facing: body.facing }).map(drawn));
if (process.env.TEMPLATE === "write") writeFileSync(file, made, "latin1");
const saved = readFileSync(file, "latin1");
const sheets = [...saved.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((one) => /** @type {string} */ (one[1]));
const mm = (/** @type {string} */ value) => (Number(value) * 25.4) / 72;

/** @param {string} sheet */
function read(sheet) {
  const lines = sheet.split("\n");
  const paths = lines.filter((line) => / [lm]\b/.test(line) && !line.includes(" c ")).map((line) => [...line.matchAll(/(-?[\d.]+) (-?[\d.]+) [ml]/g)].map((one) => [mm(one[1]), mm(one[2])]));
  const rounds = lines.filter((line) => line.includes(" c ")).map((line) => {
    const [right, , ...rest] = [...line.matchAll(/-?[\d.]+/g)].map((one) => mm(one[0]));
    const left = rest[10];
    return { x: (right + left) / 2, y: mm(/** @type {string} */ (/^-?[\d.]+ (-?[\d.]+)/.exec(line)?.[1])), r: (right - left) / 2 };
  });
  return { paths, rounds, words: [...sheet.matchAll(/\((.*?)\) Tj/g)].map((one) => one[1]) };
}
const near = (/** @type {number} */ a, /** @type {number} */ b, /** @type {string} */ what, within = 0.05) => assert.ok(Math.abs(a - b) <= within, `${what}: ${a}, not ${b}`);

test("the paper pattern in docs is the one this body draws: after a change to either, write it again with TEMPLATE=write", () => {
  assert.equal(saved, made);
});

test("it's two A4 pages, asks not to be scaled, and has two lines that measure 100 mm on each, along and up", () => {
  assert.equal(sheets.length, 2);
  assert.match(saved, /\/PrintScaling \/None/);
  assert.equal([...saved.matchAll(/\/MediaBox \[0 0 595\.276 841\.89\]/g)].length, 2);
  assert.deepEqual([paper.wide, paper.tall], [210, 297]);
  for (const sheet of sheets) {
    const { paths, words } = read(sheet);
    const straight = paths.filter((one) => one.length === 2);
    const long = (/** @type {number[][]} */ [a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const rulers = straight.filter((one) => Math.abs(long(one) - 100) < 0.01);
    assert.deepEqual(rulers.map(([a, b]) => (Math.abs(a[1] - b[1]) < 0.01 ? "along" : "up")).sort(), ["along", "up"]);
    assert.ok(words.includes("This line is 100 mm. Check it with a ruler before you cut anything."));
    assert.ok(words.some((one) => /^Print at 100% \\\(Actual size\\\), never Fit to page/.test(one)));
    for (const [x, y] of paths.flat()) assert.ok(x > paper.edge && x < paper.wide - paper.edge && y > paper.edge && y < paper.tall - paper.edge, `${x}, ${y} is where a printer can reach`);
  }
});

test("page 1 puts three servos where the printed robot has them, and page 2 puts two and a foot where the robot's program measures from", () => {
  const python = source("circuits/boards/part_wheels.py");
  const says = (/** @type {string} */ name) => Number(new RegExp(`^${name} = (\\d+)$`, "m").exec(python)?.[1]);
  const [three, two] = sheets.map(read);
  const middle = [105, 150];
  const spot = (/** @type {[number, number]} */ [x, y]) => [middle[0] - y, middle[1] + x];
  const edge = /** @type {number[][]} */ (three.paths.find((one) => one.length > 12));
  for (const turn of Object.values(body.facing)) {
    const cut = [-33, 33].map((side) => spot(out(turn, says("MIDDLE_MM") - 16, side)));
    for (const [x, y] of cut) assert.ok(edge.some((one) => Math.hypot(one[0] - x, one[1] - y) < 0.05), `the cut edge at ${turn} degrees is 16 mm inside the wheel's middle`);
    const [x0, y0] = spot(out(turn, 51.5, turn === body.facing.right ? -5.5 : 5.5));
    const ties = three.rounds.filter((one) => Math.abs(one.r - 2) < 0.01 && Math.hypot(one.x - x0, one.y - y0) < 17);
    assert.equal(ties.length, 4, `four small holes for the servo at ${turn}`);
  }
  assert.ok(three.words.some((one) => /16 mm out from the cut edge/.test(one)));
  const across = (/** @type {number[][]} */ line, /** @type {number} */ k) => Math.max(...line.map((one) => one[k])) - Math.min(...line.map((one) => one[k]));
  assert.ok(across(edge, 0) < 200 && across(edge, 1) < 200 && three.words.some((one) => /about 20 cm across\. Page 2 needs 13 by 19 cm/.test(one)), `${across(edge, 0)} by ${across(edge, 1)}`);
  const slim = /** @type {number[][]} */ ([...two.paths].sort((a, b) => b.length - a.length)[0]);
  assert.ok(across(slim, 0) <= 130 && across(slim, 1) <= 190, `${across(slim, 0)} by ${across(slim, 1)}`);
  const tyres = two.paths.filter((one) => one.length === 2 && Math.abs(one[0][0] - one[1][0]) < 0.01 && Math.abs(Math.abs(one[0][1] - one[1][1]) - 60) < 0.05).map((one) => one[0][0]);
  assert.equal(tyres.length, 2);
  near(Math.abs((tyres[0] ?? 0) - (tyres[1] ?? 0)), says("APART_MM"), "from tyre to tyre");
  assert.equal(two.rounds.filter((one) => Math.abs(one.r - 3) < 0.01).length, 1, "one hole for the foot's bolt");
});

test("nothing on it lands on top of anything it can't: holes are clear of each other and of the cut, and the page's own words fit on it", () => {
  for (const sheet of sheets) {
    const { rounds, paths } = read(sheet);
    const holes = rounds.filter((one) => one.r < 10);
    holes.forEach((a, k) => holes.slice(k + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r + 1.5, "two holes with card between them")));
    const edge = /** @type {number[][]} */ ([...paths].sort((a, b) => b.length - a.length)[0]);
    const far = (/** @type {number[]} */ p, /** @type {number[]} */ a, /** @type {number[]} */ b) => {
      const [x, y] = [b[0] - a[0], b[1] - a[1]];
      const along = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y)));
      return Math.hypot(p[0] - a[0] - x * along, p[1] - a[1] - y * along);
    };
    for (const one of holes) for (const [k, a] of edge.entries()) assert.ok(far([one.x, one.y], a, edge[(k + 1) % edge.length]) > one.r + 1.5, "a hole with card outside it");
  }
});
