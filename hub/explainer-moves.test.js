// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundledText, manifold, part } from "./forge-rig.js";

const kit = await bundledText(`
export { createMovesKept, engineFiles, engineWords, movesMost } from "./src/explainer/moves-kept.ts";
export { prepare } from "./src/explainer/prepare.ts";
export { readExplanation } from "./src/explainer/format.ts";
export { emptyDesign } from "./src/forge/model.ts";
export { createEngine } from "./src/forge/engine.ts";
export { runDesign } from "./src/forge/running.ts";
`);
const engine = kit.createEngine(await manifold());

const film = (to = 20) => {
  const design = {
    ...kit.emptyDesign(),
    parts: [part("base", { kind: "box", size: [30, 30, 10] }), { ...part("lid", { kind: "box", size: [30, 30, 4] }, [0, 0, 10]), name: "Secret lid" }],
    joints: [{ id: "lift", part: "lid", on: "base", kind: "slide", at: [0, 0, 0], axis: "z", min: null, max: null, spring: "none", free: false }],
    drive: [{ joint: "lift", by: "hand", from: 0, to, rpm: 10 }],
  };
  const moment = (/** @type {string} */ id, /** @type {any} */ more = {}) => ({ id, title: "A private title", say: "Private words.", look: "real", view: { on: ["everything"], from: [-60, 25] }, ...more });
  const read = kit.readExplanation({ v: 1, name: "A private name", about: "Private.", from: { design }, runs: [{ name: "open" }], moments: [moment("one"), moment("two", { run: { name: "open", to: 1 } })] });
  assert.equal(read.problem, undefined);
  return read;
};

function device() {
  /** @type {Map<string, string>} */
  const box = new Map();
  let runs = 0;
  /** @type {string[]} */
  let notes = [];
  let words = "engine one";
  const pageOpened = () =>
    kit.createMovesKept({
      open: async () => ({
        match: async (/** @type {string} */ key) => (box.has(key) ? new Response(box.get(key)) : undefined),
        put: async (/** @type {string} */ key, /** @type {Response} */ response) => void box.set(key, await response.text()),
        keys: async () => [...box.keys()],
        delete: async (/** @type {string} */ key) => box.delete(key),
      }),
      engine: async () => {
        if (words === "") throw new Error("no answer");
        return words;
      },
    });
  const maker = {
    async draw(/** @type {any} */ design) {
      const built = engine.build(design);
      const parts = built.parts.map((/** @type {any} */ one) => engine.draw(one));
      built.free();
      return { kind: "drawn", parts, stats: [], problems: built.problems };
    },
    async run(/** @type {any} */ design) {
      runs += 1;
      const built = engine.build(design);
      const tape = kit.runDesign(built, design, () => 0);
      built.free();
      return { kind: "ran", tape: { ...tape, notes } };
    },
  };
  return {
    box,
    set notes(/** @type {string[]} */ now) {
      notes = now;
    },
    set engine(/** @type {string} */ now) {
      words = now;
    },
    page: pageOpened,
    async open(/** @type {any} */ { explanation, design }, moves = pageOpened()) {
      const before = runs;
      const ready = await kit.prepare(explanation, design, maker, { device: moves });
      assert.equal(ready.problem, undefined);
      await new Promise((done) => setTimeout(done, 5));
      return { film: ready.film, ran: runs - before };
    },
  };
}

test("a film's moves are worked out once and are the same the next time the page opens it", async () => {
  const phone = device();
  const first = await phone.open(film());
  const second = await phone.open(film());
  assert.deepEqual([first.ran, second.ran], [1, 0]);
  for (let t = 0; t <= first.film.total; t += first.film.total / 40) assert.deepEqual(second.film.at(t, { aspect: 1.5 }), first.film.at(t, { aspect: 1.5 }), String(t));
});

test("a changed design or a newer shape engine is worked out again", async () => {
  const phone = device();
  await phone.open(film());
  assert.equal((await phone.open(film(15))).ran, 1);
  phone.engine = "engine two";
  assert.equal((await phone.open(film())).ran, 1);
  phone.engine = "engine one";
  assert.equal((await phone.open(film())).ran, 0);
});

test("what's kept is numbers alone, with no name or word of the film", async () => {
  const phone = device();
  await phone.open(film());
  const [[address, kept]] = [...phone.box];
  assert.match(address, /^\/film-moves\/[0-9a-f]{16}\/[0-9a-f]{16}$/);
  assert.deepEqual(Object.keys(JSON.parse(kept)), ["progress", "frames"]);
  assert.match(kept, /^\{"progress":[[\]\d.,e-]+,"frames":[[\]\d.,e-]+\}$/);
});

test("moves cut short by the time limit aren't kept, so the next opening tries again", async () => {
  const phone = device();
  phone.notes = ["It was taking too long to work out, so this is as far as it got."];
  await phone.open(film());
  assert.equal(phone.box.size, 0);
  phone.notes = [];
  assert.equal((await phone.open(film())).ran, 1);
  assert.equal(phone.box.size, 1);
});

test("with the engine's file out of reach, nothing kept, or a damaged copy, the film still opens", async () => {
  const phone = device();
  phone.engine = "";
  assert.equal((await phone.open(film())).ran, 1);
  assert.equal(phone.box.size, 0);
  phone.engine = "engine one";
  await phone.open(film());
  const [address] = [...phone.box.keys()];
  const good = phone.box.get(address);
  for (const bad of ["", "null", "{}", '{"progress":[],"frames":[]}', '{"progress":[0,1],"frames":[[0]]}', '{"progress":[0],"frames":[["0"]]}', '{"progress":[0],"frames":[[0,1]]}']) {
    phone.box.set(address, bad);
    assert.equal((await phone.open(film())).ran, 1, bad);
    assert.equal(phone.box.get(address), good, "and the damaged copy is replaced");
  }
  const { explanation, design } = film();
  const nowhere = kit.createMovesKept({ open: () => Promise.reject(new Error("no storage")), engine: async () => "engine one" });
  assert.equal(await nowhere.find(design), null);
  await nowhere.keep(design, { joints: ["lift"], progress: [0], frames: [[0]], stop: null });
  assert.equal(explanation.name, "A private name");
});

test("the oldest are let go once there are too many", async () => {
  const phone = device();
  for (let at = 0; at < kit.movesMost; at += 1) phone.box.set(`/film-moves/old/${at}`, "{}");
  await phone.open(film());
  assert.equal(phone.box.size, kit.movesMost);
  assert.equal(phone.box.has("/film-moves/old/0"), false);
  assert.equal(phone.box.has("/film-moves/old/1"), true);
});

test("the engine's mark covers every file its worker loads by a fixed name, and changes with any of them", async () => {
  const files = new Map(kit.engineFiles.map((/** @type {string} */ name) => [name, `inside ${name}`]));
  const get = async (/** @type {string} */ name) => (files.has(name) ? new Response(files.get(name)) : new Response("", { status: 404 }));
  const marks = new Set([await kit.engineWords(get)]);
  for (const name of kit.engineFiles) {
    files.set(name, "newer");
    marks.add(await kit.engineWords(get));
  }
  assert.equal(marks.size, kit.engineFiles.length + 1);
  files.delete(kit.engineFiles[2]);
  await assert.rejects(kit.engineWords(get), /404/);
  assert.deepEqual(kit.engineFiles, ["dist/forge-worker.js", "dist/forge-manifold.js", "dist/forge-manifold.wasm"]);
});

test("the engine is marked as the page opens, so an update that lands later never has old moves under its mark", async () => {
  const phone = device();
  const slow = phone.page();
  phone.engine = "engine two";
  await phone.open(film(), slow);
  assert.equal((await phone.open(film())).ran, 1);
});
