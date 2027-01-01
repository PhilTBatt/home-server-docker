// @ts-check
import "./quick-clock.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { part } from "./forge-rig.js";
import { Thing, kept } from "./studio-dom.js";

const made = await build({ stdin: { contents: 'export { render, h } from "preact"; export { Studio, readyDrawing } from "./src/forge/ui/studio.tsx"; export { placeAt } from "./src/studio/place.ts"; export { tabIds } from "./src/forge/ui/door.tsx"; export { createPainter, snug } from "./src/forge/ui/pictures.tsx"; export { sameSpan } from "./src/forge/ui/stage.tsx"; export { fit, project, startCam } from "./src/forge/camera.ts"; export { useIdeasWith } from "./src/forge/ui/ideas-panel.tsx"; export { machines } from "./src/forge/machines.ts"; export { things } from "./src/forge/shelf.ts"; export { cases } from "./src/forge/cases.ts"; export { makers } from "./src/forge/makers.ts"; export { emptyDesign } from "./src/forge/model.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
const lib = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
const { render, h, placeAt, tabIds, emptyDesign } = lib;
const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
const quiet = console.error;
console.error = (...words) => (/WebGL/.test(String(words[0])) ? undefined : quiet(...words));
let mode = "normal";
Object.assign(globalThis, { ResizeObserver: class { observe() {} disconnect() {} }, fetch: async (/** @type {string} */ path) => (path === "/api/mode" ? { ok: true, status: 200, json: async () => ({ mode }) } : { ok: false, status: 404, json: async () => ({}) }) });

const box = (/** @type {string} */ name) => ({ ...emptyDesign(), parts: [part(name, { kind: "box", size: [20, 20, 20] })] });
const mine = { "0000000a": { name: "Coat hook", design: box("one") }, "0000000b": { name: "Lamp foot", design: box("two") } };
/** @param {Record<string, any>} saved @param {any} [more] */
function hubWith(saved, more = {}) {
  /** @type {string[]} */
  const got = [];
  const list = () => Object.entries(saved).map(([id, one], at) => ({ id, name: one.name, rev: 1, changed: `2026-12-24T12:00:0${9 - at}.000Z`, by: "phone", parts: one.design.parts.length, joints: 0 }));
  return { got, list: async () => ({ ok: true, value: { designs: list(), open: Object.keys(saved)[0] ?? null, most: 40 } }), get: async (/** @type {string} */ id) => (got.push(id), saved[id] === undefined ? { ok: false, why: "gone", words: "gone" } : { ok: true, value: { id, rev: 1, by: "phone", changed: "", ...saved[id] } }), open: async () => ({ ok: true, value: true }), add: async () => ({ ok: false, why: "offline", words: "" }), ...more };
}
const check = async () => ({ kind: "checked", checks: [{ id: "bed", group: "print", answer: "fine", say: "It fits the bed.", parts: ["one"], at: null }, { id: "over", group: "fit", answer: "problem", say: "Two parts overlap.", parts: ["one"], at: null }, { id: "hole-one-1", group: "fit", answer: "fine", say: "An M3 screw goes through.", parts: ["one"], at: null }, { id: "cost", group: "cost", answer: "fine", say: "Roughly 8 g of filament.", parts: [], at: null }] });
const engine = () => ({ build: () => new Promise(() => {}), draw: () => new Promise(() => {}), check, stop() {} });
/** @param {import("node:test").TestContext} t @param {string} address @param {any} [props] @param {boolean} [clean] */
async function page(t, address, props = {}, clean = true) {
  if (clean) kept.clear();
  const at = new URL(address, "https://hub.home/forge.html");
  const root = new Thing("main");
  render(h(lib.Studio, { start: placeAt(tabIds, at), open: at.searchParams.get("open"), hub: hubWith(mine), forge: engine(), ...props }), root);
  t.after(() => render(null, root));
  await wait(60);
  return root;
}
const classed = (/** @type {string} */ name) => (/** @type {Thing} */ one) => String(one.attributes.class ?? "").split(" ").includes(name);
const act = (/** @type {string} */ name) => (/** @type {Thing} */ one) => one.attributes["data-act"] === name;
const words = (/** @type {string} */ what) => (/** @type {Thing} */ one) => one.localName === "button" && one.textContent === what;
/** @param {Thing} root @param {(one: Thing) => boolean} wanted @returns {Thing[]} */
const all = (root, wanted) => [...(wanted(root) ? [root] : []), ...root.childNodes.flatMap((/** @type {any} */ one) => (one.childNodes === undefined ? [] : all(one, wanted)))];
/** @param {Thing} root @param {(one: Thing) => boolean} wanted */
async function tap(root, wanted) {
  const found = root.find(wanted);
  assert.ok(found, "there's nothing to tap there");
  found.fire("click");
  await wait(30);
}
const tab = (/** @type {string} */ name) => (/** @type {Thing} */ one) => one.attributes.role === "tab" && one.textContent === name;
const on = (/** @type {Thing} */ root) => root.find((one) => one.attributes.role === "tab" && one.attributes["aria-selected"] === "true")?.textContent ?? null;
const door = (/** @type {Thing} */ root) => root.find(classed("stu-door"));
const title = (/** @type {Thing} */ root) => root.find(classed("stu-grip-words"))?.textContent ?? null;
const called = (/** @type {Thing} */ root) => root.find(classed("stu-title-words"))?.textContent ?? null;
const back = (/** @type {Thing} */ one) => one.localName === "button" && classed("stu-back")(one);

test("a plain opening is the front door: the last design to carry on with, a tab at a time, the ways in, then his others", async (t) => {
  const root = await page(t, "/forge.html");
  const shown = /** @type {Thing} */ (door(root));
  assert.match(shown.textContent, /^Design studio.*Coat hookBuildTry itFor realReady-madeChange oneTake apartSee insideEmptyStart freshYoursCoat hookLamp foot$/);
  assert.equal(root.find(classed("fg-canvas")), null, "nothing of the 3D view is made until he's inside");
  await tap(root, words("Try it"));
  assert.deepEqual([door(root), called(root), on(root)], [null, "Coat hook", "Try it"]);
  const again = await page(t, "/forge.html");
  await tap(again, (one) => classed("stu-card")(one) && one.textContent === "Lamp foot");
  await wait(60);
  assert.deepEqual([called(again), on(again)], ["Lamp foot", "Build"]);
});

test("the tab he was on is still the one after going to the front door and back, and the stage is only ever made once inside", async (t) => {
  const root = await page(t, "/forge.html");
  await tap(root, words("Build"));
  const canvas = root.find(classed("fg-canvas"));
  for (const name of ["Try it", "For real"]) {
    await tap(root, tab(name));
    assert.deepEqual([on(root), root.find(classed("fg-canvas")) === canvas], [name, true]);
  }
  await tap(root, back);
  assert.ok(door(root));
  await tap(root, (one) => one.attributes["aria-label"] === "Carry on with Coat hook");
  assert.deepEqual([door(root), on(root)], [null, "For real"]);
});

test("a design is still there after going to the front door and back, though the engine doesn't send a shape it's sent before twice", async (t) => {
  /** @type {Set<string>} */
  const sent = new Set();
  const build = async (/** @type {any} */ design) => {
    const ids = design.parts.map((/** @type {any} */ one) => one.id);
    const fresh = ids.filter((/** @type {string} */ id) => !sent.has(id));
    for (const id of fresh) sent.add(id);
    return { kind: "built", parts: fresh.map((/** @type {string} */ id) => ({ id, min: [-10, -10, -10], max: [10, 10, 10] })), same: ids.filter((/** @type {string} */ id) => !fresh.includes(id)), problems: [], took: 1 };
  };
  const root = await page(t, "/forge.html#real", { forge: { ...engine(), build } });
  const row = () => root.find((one) => one.attributes["data-print"] === "one")?.textContent;
  assert.equal(row(), "Example one20 × 20 × 20 mm");
  await tap(root, back);
  await tap(root, words("For real"));
  assert.equal(row(), "Example one20 × 20 × 20 mm");
});

test("a design asked for in the address, or a hash, goes straight inside, on the tab the hash names", async (t) => {
  for (const [address, name, tabbed] of [["/forge.html?open=0000000b", "Lamp foot", "Build"], ["/forge.html?from=app&open=0000000b", "Lamp foot", "Build"], ["/forge.html?open=0000000b#real", "Lamp foot", "For real"], ["/forge.html#try", "Coat hook", "Try it"], ["/forge.html#x", "Coat hook", "Build"]]) {
    const root = await page(t, address);
    assert.deepEqual([door(root), called(root), on(root)], [null, name, tabbed], address);
  }
});

test("Build's shelf is his parts and Add; Add has every shape, every machine and the way to ask Claude, and a part picked has its own settings", async (t) => {
  lib.useIdeasWith({ view: async () => ({ jarvis: true, today: 1, most: 20, work: null, done: null, failed: null, tree: null, photo: false }), tree: async () => null });
  t.after(() => lib.useIdeasWith(null));
  const root = await page(t, "/forge.html#build");
  assert.deepEqual([title(root), all(root, (one) => one.attributes["data-part"] !== undefined).length], ["1 part", 1]);
  assert.equal(root.find(words("Ideas from Claude")), null, "it isn't a panel that's always there");
  assert.equal(root.find((one) => one.attributes["data-maker"] !== undefined), null);
  await tap(root, act("add"));
  assert.deepEqual(all(root, (one) => one.attributes["data-maker"] !== undefined).map((one) => one.attributes["data-maker"]).sort(), lib.makers.map((/** @type {any} */ one) => one.id).sort());
  for (const machine of lib.machines) assert.ok(root.find((one) => one.localName === "button" && one.attributes["data-machine"] === machine.id || one.textContent === machine.name), machine.name);
  await tap(root, act("ideas"));
  assert.match(root.find(classed("fg-sheet"))?.textContent ?? "", /^Ideas from Claude/);
  await tap(root, (one) => one.attributes["aria-label"] === "Close");
  await tap(root, (one) => classed("fg-step-back")(one));
  await tap(root, (one) => one.attributes["data-part"] === "one");
  const shelf = root.find(classed("stu-rest"))?.textContent ?? "";
  for (const one of ["Example one", "Rename", "Copy", "Remove", "Where it sits", "Turn X", "Colour"]) assert.ok(shelf.includes(one), one);
});

test("Try it has the checks with a way to be shown each, and what each part does; For real has printing, files, screws and what's still wrong", async (t) => {
  const root = await page(t, "/forge.html#try");
  await wait(600);
  const rest = () => root.find(classed("stu-rest"))?.textContent ?? "";
  assert.match(rest(), /Will it print.*It fits the bed\..*Two parts overlap\..*What each part does.*Example one/);
  assert.doesNotMatch(rest(), /filament/, "what it costs to print is on For real");
  assert.ok(root.find((one) => one.attributes["aria-label"] === "Show me: Two parts overlap."));
  await tap(root, tab("For real"));
  assert.match(rest(), /^1 problem to look at first.*Add to the print listSave 3MFSave STLOn the wall.*PrintExample one.*Roughly 8 g of filament\..*Screws and parts to get.*An M3 screw goes through\./);
  await tap(root, act("look-first"));
  assert.equal(on(root), "Try it");
});

test("the empty studio has a plain line on each tab and a way to add a shape", async (t) => {
  const root = await page(t, "/forge.html", { hub: hubWith({}) });
  assert.equal(root.find(classed("stu-last")), null);
  await tap(root, (one) => classed("stu-card")(one) && one.textContent.startsWith("Empty"));
  assert.deepEqual([title(root), on(root)], ["Add a shape", "Build"]);
  for (const name of ["Try it", "For real"]) {
    await tap(root, tab(name));
    assert.match(root.find(classed("fg-nothing"))?.textContent ?? "", /^Add a shape in Build, then .*Add a shape$/);
  }
  await tap(root, words("Add a shape"));
  assert.equal(on(root), "Build");
});

test("with guests here nothing of his is shown, asked for by its address or not, but they can still start one of their own", async (t) => {
  mode = "guest";
  t.after(() => (mode = "normal"));
  for (const address of ["/forge.html", "/forge.html?open=0000000b", "/forge.html#try"]) {
    const root = await page(t, address);
    assert.ok(door(root), address);
    assert.doesNotMatch(root.textContent, /Coat hook|Lamp foot|Yours|Carry on/, address);
    assert.equal(all(root, (one) => /Coat hook|Lamp foot/.test(String(one.attributes["aria-label"] ?? ""))).length, 0);
    await tap(root, (one) => classed("stu-card")(one) && one.textContent.startsWith("Empty"));
    await wait(40);
    await tap(root, (one) => one.attributes["data-maker"] === "box");
    assert.equal(door(root), null, "their own stays open");
    await tap(root, classed("stu-title-button"));
    assert.doesNotMatch(root.textContent, /Coat hook|Lamp foot|Saved designs|Ideas from Claude/);
  }
});

test("guests coming while his design is open puts it away", async (t) => {
  /** @type {(() => void)[]} */
  const looks = [];
  const target = /** @type {any} */ (globalThis).window;
  const was = target.setInterval;
  target.setInterval = (/** @type {() => void} */ work, /** @type {number} */ ms) => (ms === 10_000 ? looks.push(work) : 0);
  t.after(() => Object.assign(target, { setInterval: was }));
  const root = await page(t, "/forge.html#build");
  assert.equal(called(root), "Coat hook");
  mode = "guest";
  t.after(() => (mode = "normal"));
  for (const look of looks) look();
  await wait(60);
  assert.ok(door(root));
  assert.doesNotMatch(root.textContent, /Coat hook|Lamp foot/);
});

test("before the hub has said whether guests are here, an address that asks for his design shows no name of it", async (t) => {
  const was = globalThis.fetch;
  Object.assign(globalThis, { fetch: () => new Promise(() => {}) });
  t.after(() => Object.assign(globalThis, { fetch: was }));
  const root = await page(t, "/forge.html?open=0000000b");
  assert.deepEqual([root.textContent, door(root)], ["Loading your designs…", null]);
});

test("a hub that can't be reached is said on the front door, with every way in still there", async (t) => {
  const root = await page(t, "/forge.html", { hub: hubWith(mine, { list: async () => ({ ok: false, why: "offline", words: "the hub didn't answer" }) }) });
  assert.equal(root.find(classed("stu-note"))?.textContent, "Couldn't load your saved designs: the hub didn't answer. You can still build: it saves when the hub answers.");
  await tap(root, (one) => classed("stu-card")(one) && one.textContent.startsWith("Empty"));
  assert.equal(on(root), "Build");
});

test("Ready-made opens a machine on Try it and a case on For real, and Take apart opens a real mechanism on Try it", async (t) => {
  for (const [card, wanted, tabbed] of [["Ready-made", ["data-machine", "hinge"], "Try it"], ["Ready-made", ["data-case", "clip-on"], "For real"], ["Take apart", ["data-thing", "planetary"], "Try it"]]) {
    const root = await page(t, "/forge.html");
    await tap(root, (one) => classed("stu-card")(one) && one.textContent.startsWith(String(card)));
    await tap(root, (one) => one.attributes[/** @type {string} */ (wanted[0])] === wanted[1]);
    await wait(60);
    assert.deepEqual([on(root), root.find(classed("fg-sheet"))], [tabbed, null], String(wanted[1]));
    assert.ok(JSON.parse(kept.get("fg-unsaved")).design.parts.length > 1);
  }
  const root = await page(t, "/forge.html");
  await tap(root, (one) => classed("stu-card")(one) && one.textContent.startsWith("Take apart"));
  assert.equal(all(root, (one) => one.attributes["data-thing"] !== undefined).length, lib.things.length);
});

test("leaving Try it stops what's running and puts the parts back together", async (t) => {
  const joined = { ...emptyDesign(), parts: [part("one", { kind: "box", size: [20, 20, 20] }), part("two", { kind: "box", size: [20, 20, 20] })], joints: [{ id: "slide", part: "two", on: null, kind: "slide", at: [0, 0, 0], axis: "x", min: null, max: null, spring: "none", free: false }], drive: [{ joint: "slide", by: "hand", from: 0, to: 9, rpm: 20 }], back: true };
  const frames = Array.from({ length: 400 }, (_, at) => [at]);
  const run = async () => ({ kind: "ran", tape: { joints: ["slide"], frames, seconds: frames.map(() => 0.04), stop: null, notes: [] } });
  const root = await page(t, "/forge.html#try", { hub: hubWith({ "0000000a": { name: "Slider", design: joined } }), forge: { ...engine(), run } });
  await tap(root, act("run"));
  await tap(root, act("apart"));
  await wait(100);
  assert.deepEqual([root.find(act("run"))?.textContent, root.find(act("apart"))?.textContent], ["Pause", "Put it back"]);
  await tap(root, tab("Build"));
  await tap(root, tab("Try it"));
  assert.deepEqual([root.find(act("run"))?.textContent, root.find(act("apart"))?.textContent, root.find(classed("fg-run-scrub"))?.attributes.value ?? 0], ["Run", "Pull it apart", 0]);
});

test("pictures of solid shapes are made one at a time, each after the page has a moment to itself, and the view they share is let go", async (t) => {
  let [going, most, views, gone] = [0, 0, 0, 0];
  const mesh = { min: [0, 0, 0], max: [20, 20, 20] };
  const forge = { draw: async (/** @type {any} */ design) => {
    going += 1;
    most = Math.max(most, going);
    await wait(20);
    going -= 1;
    return { kind: "drawn", parts: design.parts.map((/** @type {any} */ one) => ({ id: one.id, ...mesh })) };
  } };
  const view = { resize() {}, setParts() {}, setCam() {}, render() {}, dispose: () => (gone += 1) };
  const was = document.createElement;
  t.after(() => Object.assign(document, { createElement: was }));
  Object.assign(document, { createElement: () => ({}) });
  const painter = lib.createPainter(forge, () => ((views += 1), view));
  const stop = new AbortController();
  const room = { wide: 320, tall: 240, signal: stop.signal, canvas: () => ({ getContext: () => null }) };
  const done = await Promise.all([1, 2, 3].map(() => painter.paint({ design: box("one") }, room)));
  assert.deepEqual([done.length, done.every((one) => one !== null), most, views, gone], [3, true, 1, 1, 0]);
  await wait(3200);
  assert.equal(gone, 1);
  stop.abort();
  assert.equal(await painter.paint({ design: box("one") }, room), null, "one nobody's waiting for isn't drawn");
  assert.equal(most, 1);
});

test("a picture frames the whole of a thing, tall or flat, and above the name on the big one", () => {
  const screen = { width: 960, height: 720 };
  const band = { side: 0.08, top: 0.2, foot: 0.66 };
  for (const size of [[70, 5, 40], [10, 10, 120], [120, 120, 4]]) {
    const corners = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => [x * size[0], y * size[1], z * size[2]])));
    const cam = lib.snug(corners, lib.fit([0, 0, 0], size, screen, screen.height, lib.startCam, 8), screen, band);
    const seen = corners.map((one) => lib.project(cam, one, screen));
    assert.ok(Math.min(...seen.map((one) => one.y)) > screen.height * 0.18 && Math.max(...seen.map((one) => one.y)) < screen.height * 0.68, String(size));
    assert.ok(Math.min(...seen.map((one) => one.x)) > 40 && Math.max(...seen.map((one) => one.x)) < 920, String(size));
  }
});

test("as the shelf comes up the view he's turned keeps the same width of the bed in sight, however short the stage gets", () => {
  const phone = { width: 412, height: 700 };
  const half = { width: 412, height: 360 };
  assert.equal(lib.sameSpan(500, phone, half), 500 * (412 / 700));
  assert.ok(Math.abs(lib.sameSpan(lib.sameSpan(500, phone, half), half, phone) - 500) < 1e-6, "and comes back as it was");
});

test("everything the front door can draw has a drawing to make, and the entry keeps what other pages ask for", () => {
  for (const [kind, list] of [["machine", lib.machines], ["thing", lib.things], ["case", lib.cases]]) for (const one of list) assert.ok(lib.readyDrawing(`${kind}:${one.id}`).design.parts.length > 0, one.id);
  assert.equal(lib.readyDrawing("0000000a"), null);
  assert.equal(lib.readyDrawing("low:machine:gears").low, true);
  const entry = readFileSync(new URL("./src/forge.tsx", import.meta.url), "utf8");
  for (const wanted of ["placeAt(tabIds, window.location)", 'get("open")', 'place: "real"', 'name: "Add to a project"']) assert.ok(entry.includes(wanted), wanted);
});

test("a run that's still being worked out when he leaves Try it doesn't start by itself on another tab", async (t) => {
  const joined = { ...emptyDesign(), parts: [part("one", { kind: "box", size: [20, 20, 20] })], joints: [{ id: "slide", part: "one", on: null, kind: "slide", at: [0, 0, 0], axis: "x", min: null, max: null, spring: "none", free: false }], drive: [{ joint: "slide", by: "hand", from: 0, to: 9, rpm: 20 }], back: true };
  const frames = Array.from({ length: 400 }, (_, at) => [at]);
  /** @type {(answer: any) => void} */
  let answer = () => undefined;
  const root = await page(t, "/forge.html#try", { hub: hubWith({ "0000000a": { name: "Slider", design: joined } }), forge: { ...engine(), run: () => new Promise((done) => (answer = done)) } });
  await tap(root, act("run"));
  await tap(root, tab("Build"));
  answer({ kind: "ran", tape: { joints: ["slide"], frames, seconds: frames.map(() => 0.04), stop: null, notes: [] } });
  await wait(60);
  await tap(root, tab("Try it"));
  const run = /** @type {Thing} */ (root.find(act("run")));
  assert.deepEqual([run.textContent, run.attributes.disabled === true, root.find(classed("fg-run-scrub")) === null], ["Run", false, true]);
});

test("guests who go straight in to an empty bed keep the shapes they put on it", async (t) => {
  mode = "guest";
  t.after(() => (mode = "normal"));
  const root = await page(t, "/forge.html#build", { hub: hubWith({}) });
  await tap(root, (one) => one.attributes["data-maker"] === "box");
  await tap(root, (one) => one.attributes["data-maker"] === "box");
  assert.deepEqual([door(root) === null, title(root)], [true, "2 parts"]);
});

test("with guests here nothing of his is read out either, and a model Claude finishes for him waits until they've gone", async (t) => {
  /** @type {(() => void)[]} */
  const looks = [];
  const target = /** @type {any} */ (globalThis).window;
  const was = target.setInterval;
  target.setInterval = (/** @type {() => void} */ work, /** @type {number} */ ms) => (ms === 10_000 ? looks.push(work) : 0);
  t.after(() => Object.assign(target, { setInterval: was }));
  /** @type {string[]} */
  const landed = [];
  const done = { id: "fedcba9876543210", kind: "thing", name: "His stapler", design: box("two") };
  let ready = false;
  lib.useIdeasWith({ view: async () => (ready ? { jarvis: true, today: 1, most: 20, work: null, done, failed: null, tree: null, photo: false } : null), tree: async () => null, landed: async (/** @type {string} */ id) => landed.push(id) });
  t.after(() => lib.useIdeasWith(null));
  mode = "guest";
  t.after(() => (mode = "normal"));
  const asked = await page(t, "/forge.html?open=00000fff");
  assert.doesNotMatch(asked.textContent, /Coat hook|Lamp foot/);
  ready = true;
  const root = await page(t, "/forge.html");
  await wait(40);
  assert.equal(door(root) === null, false, "a design of his opened");
  assert.doesNotMatch(root.textContent, /stapler/i);
  assert.deepEqual(landed, []);
  mode = "normal";
  for (const look of looks) look();
  await wait(80);
  assert.deepEqual([landed, called(root)], [["fedcba9876543210"], "His stapler"]);
});

test("the front door has what's been saved, renamed or binned elsewhere since the page opened, and one that's gone is said at the top", async (t) => {
  /** @type {Record<string, any>} */
  const saved = { ...mine };
  const root = await page(t, "/forge.html#build", { hub: hubWith(saved) });
  saved["0000000c"] = { name: "Spoken peg", design: box("three") };
  saved["0000000d"] = { name: "Spoken hook", design: box("four") };
  await tap(root, back);
  assert.match(root.find(classed("stu-yours"))?.textContent ?? "", /Spoken pegSpoken hook/);
  delete saved["0000000c"];
  await tap(root, (one) => classed("stu-card")(one) && one.textContent === "Spoken peg");
  assert.match(root.find(classed("stu-wrong"))?.textContent ?? "", /^Couldn't open it/);
  assert.doesNotMatch(root.find(classed("stu-yours"))?.textContent ?? "", /Spoken peg/);
  await tap(root, words("Build"));
  assert.doesNotMatch(root.textContent, /Couldn't open it/);
});

test("someone on the keys keeps their place as the shelf changes: in to a part, Add or Will it snap, and back out to where they were", async (t) => {
  const was = { querySelector: Thing.prototype.querySelector, focus: Thing.prototype.focus };
  t.after(() => Object.assign(Thing.prototype, was));
  /** @type {Thing[]} */
  const focused = [];
  Object.assign(Thing.prototype, {
    /** @this {Thing} @param {string} selector */
    querySelector(selector) {
      const [, name, value] = /^\[([a-z-]+)(?:="?([^"\]]*)"?)?\]$/.exec(selector) ?? [];
      return this.find(name === undefined ? classed(selector.slice(1)) : (one) => (value === undefined ? one.attributes[name] !== undefined : one.attributes[name] === value));
    },
    /** @this {Thing} */
    focus() {
      focused.push(this);
    },
  });
  const root = await page(t, "/forge.html#build");
  const last = () => {
    const one = focused.splice(0).pop();
    return one?.attributes["aria-label"] ?? one?.textContent;
  };
  last();
  await tap(root, (one) => one.attributes["data-part"] === "one");
  assert.equal(last(), "Done with this part");
  await tap(root, classed("fg-step-back"));
  assert.equal(last(), "Pick Example one");
  await tap(root, act("add"));
  assert.equal(last(), "All parts");
  await tap(root, classed("fg-step-back"));
  assert.equal(last(), "Add");
  await tap(root, tab("Try it"));
  await wait(600);
  last();
  await tap(root, (one) => one.attributes["data-offer"] !== undefined);
  assert.equal(last(), "Done with this check");
  await tap(root, act("snap-close"));
  assert.match(String(last()), /^(Try it|Look again)$/);
});
