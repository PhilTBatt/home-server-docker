// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const made = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
}

const { starters, emptyCase } = await bundled("./src/pc/starters.ts");
const model = await bundled("./src/pc/model.ts");
const { checkBuild } = await bundled("./src/pc/check.ts");
const { readCatalogue } = await bundled("./src/pc/catalogue.ts");
const { powerOf } = await bundled("./src/pc/power.ts");

/** @type {Map<string, Map<string, any>>} */
const lists = new Map();
/** @param {string} kind */
const listOf = (kind) => {
  if (!lists.has(kind)) {
    const read = readCatalogue(JSON.parse(readFileSync(new URL(`./pc/opendb/${kind}.json`, import.meta.url), "utf8")), kind);
    assert.ok(!("problem" in read), `the ${kind} list reads`);
    lists.set(kind, new Map(read.catalogue.parts.map((/** @type {any} */ row) => [row.id, row])));
  }
  return /** @type {Map<string, any>} */ (lists.get(kind));
};

test("there are three starters and an empty case, and every one reads as a build", () => {
  assert.deepEqual(starters.map((/** @type {any} */ one) => one.name), ["Coding PC", "Quiet home server", "PC with a graphics card"]);
  for (const one of [...starters, emptyCase]) assert.ok(!("problem" in model.readBuild(one.build)), one.name);
  assert.deepEqual(emptyCase.build, model.emptyBuild());
});

test("every part is a real row of the parts lists, with exactly that row's name and facts", () => {
  for (const one of starters) {
    for (const part of one.build.parts) {
      assert.ok(part.ref !== null, `${one.name}: ${part.id} comes from the list`);
      const row = listOf(part.kind).get(part.ref);
      assert.ok(row !== undefined, `${one.name}: ${part.id} (${part.ref}) is in ${part.kind}.json`);
      assert.equal(part.name, row.name, `${one.name}: ${part.id}'s name`);
      assert.deepEqual(part.facts, row.facts, `${one.name}: ${part.id}'s facts`);
      assert.deepEqual([part.guess, part.have, part.paid], [false, "need", null]);
    }
  }
});

test("each starter checks clean but for what it says it can't tell, and why", () => {
  for (const one of starters) {
    const checks = checkBuild(one.build);
    assert.deepEqual(checks.filter((/** @type {any} */ check) => check.result === "no").map((/** @type {any} */ check) => check.say), [], `${one.name} has no problems`);
    assert.deepEqual(checks.filter((/** @type {any} */ check) => check.result === "unknown").map((/** @type {any} */ check) => check.rule).sort(), one.unknowns.map((/** @type {any} */ unknown) => unknown.rule).sort(), `${one.name}: its can't-tells are the ones it lists`);
    for (const unknown of one.unknowns) assert.match(unknown.why, /^Whether .+: .+\.$/, unknown.rule);
    assert.equal(powerOf(one.build).enough, "fits", `${one.name} has enough power`);
  }
});

test("each starter is fitted and cabled: nothing on the bench, both power sockets, a fan header for every fan, data and power for every SATA drive, and a monitor", () => {
  for (const one of starters) {
    const build = one.build;
    assert.equal(build.standoffs, true);
    for (const part of build.parts) assert.ok(part.kind === "case" ? part.at === null : part.at !== null, `${one.name}: ${part.id} is fitted`);
    const into = new Set(build.plugs.map((/** @type {any} */ plug) => plug.to));
    for (const socket of model.socketsOf(build).filter((/** @type {any} */ spot) => spot.part === "board1" && (spot.socket === "atx24" || spot.socket.startsWith("eps-") || spot.socket === "cpu-fan" || spot.socket === "front-panel"))) assert.ok(into.has(socket.id), `${one.name}: ${socket.id}`);
    for (const socket of model.socketsOf(build).filter((/** @type {any} */ spot) => spot.part !== "board1" && spot.socket !== "data" && spot.socket !== "video")) assert.ok(into.has(socket.id), `${one.name}: ${socket.id}`);
    for (const drive of build.parts.filter((/** @type {any} */ part) => part.kind === "storage" && part.facts.form !== "m2")) assert.ok(build.plugs.some((/** @type {any} */ plug) => plug.kind === "sata-data" && plug.from === drive.id), `${one.name}: ${drive.id} has a data cable`);
    for (const fan of build.parts.filter((/** @type {any} */ part) => part.kind === "fan")) assert.ok(build.plugs.some((/** @type {any} */ plug) => plug.from === fan.id), `${one.name}: ${fan.id} is plugged in`);
    assert.equal(build.plugs.filter((/** @type {any} */ plug) => plug.kind === "monitor").length, 1);
  }
});

test("they are what they say: DDR4 with two slots free for 64 GB, a server with built-in graphics and 3.5-inch bays, and one with a graphics card", () => {
  const [coding, server, graphics] = starters.map((/** @type {any} */ one) => one.build);
  const of = (/** @type {any} */ build, /** @type {string} */ kind) => build.parts.filter((/** @type {any} */ part) => part.kind === kind);
  for (const build of [coding, server, graphics]) {
    assert.equal(of(build, "board")[0].facts.memory, "DDR4");
    assert.equal(of(build, "board")[0].facts.memorySlots, 4);
    assert.ok(of(build, "board")[0].facts.maxMemoryGb >= 64 && of(build, "cpu")[0].facts.maxMemoryGb >= 64);
    assert.equal(of(build, "memory").reduce((/** @type {number} */ sum, /** @type {any} */ kit) => sum + kit.facts.sticks, 0), 2, "two slots left for two more sticks");
    assert.notEqual(of(build, "case")[0].facts.boards.includes("Mini-ITX") && !of(build, "case")[0].facts.boards.includes("ATX"), true, "not small form factor");
  }
  assert.equal(of(coding, "gpu").length, 0);
  assert.equal(of(coding, "cpu")[0].facts.graphics, true);
  assert.equal(of(server, "gpu").length, 0);
  assert.equal(of(server, "cpu")[0].facts.graphics, true);
  assert.ok(of(server, "case")[0].facts.bays35 >= 4);
  assert.equal(of(server, "storage").filter((/** @type {any} */ drive) => drive.facts.form === "3.5").length, 2);
  assert.equal(of(graphics, "gpu").length, 1);
  assert.equal(of(graphics, "cpu")[0].facts.graphics, false, "the picture has to come from the card");
});
