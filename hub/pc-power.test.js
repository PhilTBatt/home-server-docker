// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/** @type {typeof import("./src/pc/model.js")} */
const model = await bundled("./src/pc/model.ts");
/** @type {typeof import("./src/pc/power.js")} */
const power = await bundled("./src/pc/power.ts");

/**
 * @param {string} id
 * @param {string} kind
 * @param {Record<string, unknown>} facts
 */
function part(id, kind, facts = {}) {
  return { id, kind, name: `Example ${kind}`, ref: null, guess: false, have: "need", paid: null, at: null, facts: { ...model.nullFacts(/** @type {any} */ (kind)), ...facts } };
}

/**
 * @param {any[]} parts
 * @returns {any}
 */
function built(parts) {
  return { v: 1, parts, plugs: [], standoffs: false, budget: null };
}

test("every typical figure in use has a source, and the spare rule is the 20% PSU makers suggest", () => {
  for (const [what, figure] of Object.entries(power.typical)) {
    if (figure.watts === null) assert.equal(figure.source, null, what);
    else assert.match(String(figure.source), /^https:\/\//, what);
  }
  assert.deepEqual([power.typical.rest.watts, power.typical.hdd.watts, power.typical.cpu.watts, power.typical.gpu.watts], [150, 10.1, null, null]);
  assert.equal(power.spare.fraction, 0.2);
  assert.match(power.spare.source, /^https:\/\/seasonic\.com\//);
});

test("the CPU and graphics card draw what their facts say; each hard drive adds its figure; the rest of the system is one sourced lump", () => {
  const found = power.powerOf(built([part("cpu1", "cpu", { watts: 88 }), part("gpu1", "gpu", { watts: 170 }), part("disk1", "storage", { type: "hdd" }), part("disk2", "storage", { type: "ssd" }), part("psu1", "psu", { watts: 650 }), part("case1", "case")]));
  assert.deepEqual(found.parts, [
    { id: "cpu1", watts: 88, from: "facts", source: null },
    { id: "gpu1", watts: 170, from: "facts", source: null },
    { id: "disk1", watts: 10.1, from: "typical", source: power.typical.hdd.source },
    { id: "rest", watts: 150, from: "typical", source: power.typical.rest.source },
  ]);
  assert.equal(found.total, 418.1);
  assert.equal(found.known, 418.1);
  assert.equal(found.psu, 650);
  assert.ok(Math.abs((found.headroom ?? 0) - (650 - 418.1) / 650) < 1e-12);
  assert.equal(found.enough, "fits");
});

test("an unknown figure is never a pass: the total is unknown unless what's known already passes the supply", () => {
  const unknownCpu = power.powerOf(built([part("cpu1", "cpu"), part("psu1", "psu", { watts: 650 })]));
  assert.deepEqual([unknownCpu.total, unknownCpu.known, unknownCpu.headroom, unknownCpu.enough], [null, 150, null, "unknown"]);
  assert.deepEqual(unknownCpu.parts[0], { id: "cpu1", watts: null, from: "typical", source: null });
  const over = power.powerOf(built([part("cpu1", "cpu"), part("gpu1", "gpu", { watts: 450 }), part("psu1", "psu", { watts: 550 })]));
  assert.deepEqual([over.total, over.known, over.enough], [null, 600, "no"]);
  const noPsu = power.powerOf(built([part("cpu1", "cpu", { watts: 65 })]));
  assert.deepEqual([noPsu.total, noPsu.psu, noPsu.headroom, noPsu.enough], [215, null, null, "unknown"]);
  const unknownPsu = power.powerOf(built([part("cpu1", "cpu", { watts: 65 }), part("psu1", "psu")]));
  assert.equal(unknownPsu.enough, "unknown");
});

test("20% spare fits, less doesn't, and a build of only a case and a supply draws nothing", () => {
  const at = (/** @type {number} */ psu) => power.powerOf(built([part("cpu1", "cpu", { watts: 250 }), part("psu1", "psu", { watts: psu })]));
  assert.equal(at(500).enough, "fits");
  assert.equal(at(499).enough, "no");
  assert.equal(at(400).enough, "no");
  assert.equal(at(500).headroom, 0.2);
  const empty = power.powerOf(built([part("case1", "case"), part("psu1", "psu", { watts: 300 })]));
  assert.deepEqual([empty.parts, empty.total, empty.enough], [[], 0, "fits"]);
});

test("a 3.5-inch drive whose type isn't known counts as a hard drive, while a 2.5-inch or M.2 one of unknown type adds nothing", () => {
  const found = power.powerOf(built([part("disk1", "storage", { form: "3.5" }), part("disk2", "storage", { form: "2.5" }), part("disk3", "storage", { form: "m2" }), part("psu1", "psu", { watts: 300 })]));
  assert.deepEqual(found.parts.map((/** @type {any} */ one) => [one.id, one.watts]), [["disk1", 10.1], ["rest", 150]]);
  assert.equal(found.total, 160.1);
});

test("a CPU described by hand asks for its most power, PPT or Max Turbo Power, not its TDP", async () => {
  /** @type {typeof import("./src/pc/picker.js")} */
  const picker = await bundled("./src/pc/picker.ts");
  const field = picker.addFields.cpu.find((one) => one.fact === "watts");
  assert.match(field?.label ?? "", /PPT or Max Turbo Power, not TDP/);
});
