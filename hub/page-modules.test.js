// @ts-check
import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { afterEach, mock, test } from "node:test";
import { setFlagsFromString } from "node:v8";
import vm from "node:vm";
import { pageModules } from "./page-modules.js";
import { openPage } from "./page-rig.js";
import { openWall } from "./wall-rig.js";

const real = fs.readFileSync;

afterEach(() => {
  mock.restoreAll();
  syncBuiltinESMExports();
  mock.timers.reset();
});

/** @param {Record<string, string>} made */
function withFiles(made) {
  mock.method(fs, "readFileSync", (/** @type {any} */ from, /** @type {any} */ how) => made[String(from).split("/").at(-1) ?? ""] ?? real(from, how));
  syncBuiltinESMExports();
}

/** @returns {{ bring: (specifier: string) => Promise<any>, asked: string[] }} */
function page() {
  /** @type {string[]} */
  const asked = [];
  return { bring: pageModules(async (url) => void asked.push(url.split("/").at(-1) ?? "")), asked };
}

test("however many pages a test opens, its page is taken apart once and each file is compiled once", async () => {
  const compiled = mock.method(vm, "compileFunction");
  const taken = mock.method(String.prototype, "matchAll");
  syncBuiltinESMExports();
  const big = () => taken.mock.calls.filter((one) => String(one.this).length > 5_000 && String(one.arguments[0]).includes("doctype")).length;
  for (const [open, files] of /** @type {const} */ ([[openPage, 100], [openWall, 100]])) {
    const [before, parsed] = [compiled.mock.callCount(), big()];
    await open();
    const first = compiled.mock.callCount() - before;
    assert.ok(first > files, `${first} files`);
    await open();
    await open();
    assert.deepEqual([compiled.mock.callCount() - before, big() - parsed], [first, 1]);
  }
});

test("a file brought a second way gives what Node says it gives, whichever way it's written", async () => {
  for (const file of ["wall-geo.js", "wall-geo-marks.js", "drive-sticks.js", "notebook-tab.js", "wall-look-printer.js", "wall-look-timer.js", "save-key.js"]) {
    const { bring, asked } = page();
    const [got, node] = [await bring(`./${file}`), await import(`./${file}`)];
    assert.deepEqual([Object.keys(got).sort(), asked], [Object.keys(node).sort(), []], file);
    for (const [name, one] of Object.entries(node)) assert.equal(String(got[name]).replaceAll("$bring(", "import("), String(one), `${file} ${name}`);
  }
});

test("two files that need each other both work", async () => {
  const { bring } = page();
  const [marks, geo] = [await bring("./wall-geo-marks.js"), await bring("./wall-geo.js")];
  const node = await import("./wall-geo-marks.js");
  const given = { by: "someone", title: "A  made-up map", seq: 1, shapes: [{ kind: "pin", at: [-1.5, 53.8], label: "Here" }], held: null };
  assert.deepEqual(marks.readGeoMarks(given), node.readGeoMarks(given));
  assert.equal(typeof geo.shapesMost, "number");
});

test("each page has its files to itself, and shares them between everything on it", async () => {
  withFiles({
    "made-box.js": "export const box = { count: 0 };\nexport const Named = class {};\nexport async function later() {\n  return 1;\n}",
    "made-page.js": 'import { box as mine, later } from "./made-box.js";\nimport * as all from "./made-box.js";\nmine.count += 1;\nexport { mine as box, later };\nexport { Named as Other } from "./made-box.js";\nexport const whole = all;\nexport const again = () => import("./made-box.js");\nexport const wrong = () => {\n  throw new Error("made up");\n};',
  });
  const [one, two] = [page(), page()];
  const [first, second] = [await one.bring("./made-page.js"), await two.bring("./made-page.js")];
  assert.notEqual(first.box, second.box);
  assert.deepEqual([first.box.count, second.box.count, await one.bring("./made-page.js") === first, first.box.count], [1, 1, true, 1]);
  const again = await first.again();
  assert.deepEqual([again.box === first.box, first.whole === again, first.Other === again.Named, await first.later()], [true, true, true, 1]);
  assert.throws(() => first.wrong(), (/** @type {any} */ error) => error.stack.includes("/hub/made-page.js:9:"), "a fault still says its own file and line");
  assert.throws(() => (again.box = null), TypeError);
  assert.deepEqual([one.asked, two.asked], [[], []]);
});

test("a file written in a way this can't read, or that's wrong, goes to Node whole", async () => {
  const about = { "made-other.js": "export const here = 1;" };
  let tried = 0;
  for (const [why, source] of Object.entries({
    "a name the other file doesn't give": 'import { gone } from "./made-other.js";\nexport const a = gone;',
    "a file that isn't there": 'import { gone } from "./made-nowhere.js";',
    "a value that changes": "export let count = 0;\nexport const up = () => (count += 1);",
    "a main thing": "export default 1;",
    "everything another gives": 'export * from "./made-other.js";',
    "several at once": "export const { a, b } = { a: 1, b: 2 };",
    "where it is": "export const at = import.meta.url;",
    "a wait": 'const got = await import("./made-other.js");\nexport const here = got.here;',
    "a slip": "export const a = ;",
    "a value that changes, given at the end": "let seen = 0;\nexport const look = () => (seen += 1);\nexport { seen };",
    "the same name twice": 'export const here = 1;\nfunction helper() {\n  return "old";\n}\nfunction helper() {\n  return "new";\n}\nexport const said = helper();',
    "an end that isn't one": "export const here = 1;\nreturn;",
    "one of Node's own": 'import { readFileSync } from "node:fs";',
  })) {
    tried += 1;
    withFiles({ ...about, [`made-first-${tried}.js`]: source });
    const { bring, asked } = page();
    await bring(`./made-first-${tried}.js`);
    assert.equal(asked.length, 1, why);
    mock.restoreAll();
  }
});

test("a page that's finished with is let go, so a long test file doesn't fill the memory", async () => {
  setFlagsFromString("--expose-gc");
  const sweep = vm.runInNewContext("gc");
  for (const open of [openPage, openWall]) {
    const opened = [];
    for (let at = 0; at < 6; at++) opened.push(new WeakRef((await open()).page));
    mock.timers.reset();
    await new Promise((done) => setImmediate(done));
    sweep();
    const kept = opened.filter((one) => one.deref() !== undefined).length;
    assert.ok(kept <= 2, `${kept} of 6 pages are still in memory`);
  }
});
