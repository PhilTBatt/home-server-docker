// @ts-check
import "./quick-clock.js";
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { part } from "./forge-rig.js";
import { Thing, kept, listens } from "./studio-dom.js";

const made = await build({ stdin: { contents: 'export { render, h } from "preact"; export { Studio } from "./src/forge/ui/studio.tsx"; export { NumberRow } from "./src/forge/ui/number-row.tsx"; export { Sizes } from "./src/forge/ui/sizes.tsx"; export { placeAt } from "./src/studio/place.ts"; export { tabIds } from "./src/forge/ui/door.tsx"; export { useIdeasWith } from "./src/forge/ui/ideas-panel.tsx"; export { lostWords, waitingWords } from "./src/forge/ideas.ts"; export { emptyDesign } from "./src/forge/model.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
const { render, h, Studio, NumberRow, Sizes, placeAt, tabIds, useIdeasWith, lostWords, waitingWords, emptyDesign } = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
Object.assign(globalThis, { ResizeObserver: class { observe() {} disconnect() {} } });
const quiet = console.error;
console.error = (...words) => (/WebGL/.test(String(words[0])) ? undefined : quiet(...words));

/** @type {{ id: string, rev: number, says: string[] }[]} */
const told = [];
Object.assign(globalThis, {
  fetch: async (/** @type {string} */ path, /** @type {any} */ sent) => {
    const id = /designs\/([0-9a-f]{8})\/checks$/.exec(path)?.[1];
    const body = sent?.body === undefined ? null : JSON.parse(sent.body);
    if (id !== undefined) told.push({ id, rev: body.rev, says: body.checks.map((/** @type {any} */ one) => one.say) });
    return { status: path === "/api/forge/ideas" ? 404 : 200, json: async () => ({}) };
  },
});

const box = (/** @type {string} */ name) => ({ ...emptyDesign(), parts: [part(name, { kind: "box", size: [20, 20, 20] })] });
/** @param {Record<string, { name: string, design: any }>} saved @param {any} [more] */
function hubWith(saved, more = {}) {
  const list = () => Object.entries(saved).map(([id, one]) => ({ id, name: one.name, rev: 1, changed: "2026-12-24T12:00:00.000Z", by: "phone", parts: one.design.parts.length, joints: 0 }));
  return { list: async () => ({ ok: true, value: { designs: list(), open: Object.keys(saved)[0] ?? null, most: 40 } }), get: async (/** @type {string} */ id) => ({ ok: true, value: { id, rev: 1, by: "phone", changed: "", ...saved[id] } }), open: async () => ({ ok: true, value: true }), add: async () => ({ ok: false, why: "offline", words: "" }), ...more };
}
/** @param {import("node:test").TestContext} t @param {any} props */
async function studio(t, props) {
  kept.clear();
  const root = new Thing("main");
  render(h(Studio, { start: placeAt(tabIds, { search: "", hash: "#build" }), forge: { build: () => new Promise(() => {}), check: async (/** @type {any} */ design) => ({ kind: "checked", checks: [{ id: "bed", group: "print", answer: "fine", say: `Checked ${design.parts[0].name}.`, parts: [], at: null }] }), stop() {} }, ...props }), root);
  t.after(() => render(null, root));
  await wait(30);
  return root;
}
/** @param {Thing} root @param {(one: Thing) => boolean} wanted */
function tap(root, wanted) {
  const found = root.find(wanted);
  assert.ok(found, "there's nothing to tap there");
  found.fire("click");
}
const classed = (/** @type {string} */ name) => (/** @type {Thing} */ one) => String(one.attributes.class ?? "").split(" ").includes(name);
/** @param {Thing} root @param {string} maker */
async function add(root, maker) {
  const tile = (/** @type {Thing} */ one) => one.attributes["data-maker"] === maker;
  if (root.find(tile) === null) {
    tap(root, (one) => one.attributes["data-act"] === "add");
    await wait(20);
  }
  tap(root, tile);
}
const words = (/** @type {string} */ what) => (/** @type {Thing} */ one) => one.localName === "button" && one.textContent === what;
/** @param {Thing} root @param {string} what */
async function fromMenu(root, what) {
  tap(root, classed("stu-title-button"));
  await wait(20);
  tap(root, words(what));
  await wait(20);
}
/** @param {Thing} root @param {string} name */
async function toTab(root, name) {
  tap(root, (one) => one.attributes.role === "tab" && one.textContent === name);
  await wait(20);
}
/** @param {Thing} root */
async function toDoor(root) {
  tap(root, (one) => one.localName === "button" && classed("stu-back")(one));
  await wait(20);
}
/** @param {Thing} root @param {string} card */
async function fromDoor(root, card) {
  if (root.find(classed("stu-door")) === null) await toDoor(root);
  tap(root, (one) => classed("stu-card")(one) && one.textContent.startsWith(card));
  await wait(20);
}
const says = (/** @type {Thing} */ root) => root.find(classed("fg-line-say"))?.textContent ?? null;

test("shapes added one after another, before the engine has drawn any of them, each get a place of their own", async (t) => {
  const root = await studio(t, { hub: hubWith({}) });
  const chip = (/** @type {string} */ maker) => (/** @type {Thing} */ one) => one.attributes["data-maker"] === maker;
  tap(root, chip("box"));
  tap(root, chip("box"));
  await wait(20);
  tap(root, chip("cylinder"));
  await wait(20);
  const { parts } = JSON.parse(kept.get("fg-unsaved")).design;
  assert.deepEqual(parts.map((/** @type {any} */ one) => [one.id, one.at]), [["box", [0, 0, 0]], ["box-2", [28, 0, 0]], ["cylinder", [-28, 0, 0]]]);
});

test("a case to print is under Ready-made on the front door: a tap opens it as a new design on For real, says what to measure first, and lists every size there with its guess", async (t) => {
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", design: box("one") } }) });
  const row = (/** @type {Thing} */ one) => one.attributes["data-case"] === "clip-on";
  const act = (/** @type {string} */ name) => (/** @type {Thing} */ one) => one.attributes["data-act"] === name;
  await fromDoor(root, "Ready-made");
  assert.match(root.find(row)?.textContent ?? "", /^Controller clip-on case.*Never printed: measure first\.$/);
  tap(root, row);
  await wait(100);
  const { design, doc } = JSON.parse(kept.get("fg-unsaved"));
  assert.deepEqual([doc.id, doc.name, design.parts.map((/** @type {any} */ one) => one.id), design.sure], [null, "Controller clip-on case", ["left-clip", "right-clip", "box", "lid"], "guess"]);
  assert.equal(root.find(row), null, "the list has closed");
  assert.match(says(root) ?? "", /^Nobody has printed this\. Measure these before you do: .*body_thick.*jumper_depth.*All 15 sizes are listed here/);
  const listed = design.sizes.filter((/** @type {any} */ size) => root.find((one) => one.attributes["data-measure"] === size.name)?.textContent.startsWith(`${size.name}${size.value} mmA guess, `));
  assert.equal(listed.length, 15);
  tap(/** @type {Thing} */ (root.find((one) => one.attributes["data-measure"] === "body_thick")), classed("fg-numrow"));
  await wait(20);
  assert.ok(root.find((one) => one.attributes["data-measure"] === "body_thick")?.find(classed("fg-numrow-edit")), "and each is typed in right there");
  await toTab(root, "Try it");
  assert.match(root.find(classed("fg-about-line"))?.textContent ?? "", /^Never printed, and its sizes are guesses until you measure them\./);
  assert.equal(root.find(act("apart"))?.textContent, "Assemble");
  tap(root, act("apart"));
  await wait(20);
  assert.equal(root.find(act("apart"))?.textContent, "Lay it out");
  tap(root, act("about"));
  await wait(20);
  assert.match(root.find(classed("fg-sheet"))?.textContent ?? "", /What's simplified/);
  assert.doesNotMatch(root.find(classed("fg-sheet"))?.textContent ?? "", /Claude built this|guess at the insides/);
});

test("a case doesn't open over changes that haven't saved: it stays on them and says so", async (t) => {
  const root = await studio(t, { hub: hubWith({}) });
  await add(root, "box");
  await wait(20);
  await fromDoor(root, "Ready-made");
  tap(root, (one) => one.attributes["data-case"] === "clip-on");
  await wait(250);
  assert.deepEqual(JSON.parse(kept.get("fg-unsaved")).design.parts.map((/** @type {any} */ one) => one.id), ["box"]);
  assert.match(root.find(classed("fg-note"))?.textContent ?? "", /hasn't saved yet/);
});

test("the hub is only told what was found for the design it was found for, and an empty one is told nothing", async (t) => {
  told.length = 0;
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", design: box("one") }, "0000000b": { name: "Second", design: box("two") }, "0000000c": { name: "Bare", design: emptyDesign() } }) });
  const open = async (/** @type {string} */ name) => {
    await fromMenu(root, "Saved designs");
    tap(root, (one) => classed("fg-saved-card-open")(one) && one.textContent.startsWith(name));
    await wait(100);
  };
  await wait(500);
  assert.deepEqual(told, [{ id: "0000000a", rev: 1, says: ["Checked Example one."] }]);
  await open("Second");
  assert.equal(told.length, 1, "nothing yet: the second one hasn't been checked");
  await toTab(root, "Try it");
  assert.equal(root.find(classed("stu-grip-words"))?.textContent, "Checking…", "and the page doesn't show the first one's either");
  await wait(500);
  assert.deepEqual(told.slice(1), [{ id: "0000000b", rev: 1, says: ["Checked Example two."] }]);
  await open("Bare");
  await wait(500);
  assert.equal(told.length, 2);
});

test("a change that's saved before it's been checked again isn't sent with the last version's results", async (t) => {
  told.length = 0;
  /** @type {(() => void)[]} */
  const waiting = [];
  const check = (/** @type {any} */ design) => new Promise((done) => (design.parts.length === 1 ? (/** @type {() => void} */ work) => work() : (/** @type {() => void} */ work) => waiting.push(work))(() => done({ kind: "checked", checks: [{ id: "bed", group: "print", answer: "fine", say: `Checked ${design.parts.length}.`, parts: [], at: null }] })));
  const save = async (/** @type {string} */ id, /** @type {number} */ rev) => ({ ok: true, value: { design: { id }, rev: rev + 1 } });
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", design: box("one") } }, { save }), forge: { build: () => new Promise(() => {}), check, stop() {} } });
  await wait(500);
  await add(root, "box");
  await wait(1100);
  assert.deepEqual([told, waiting.length], [[{ id: "0000000a", rev: 1, says: ["Checked 1."] }], 1], "it's saved as the next version, and nothing's been found for that yet");
  waiting[0]?.();
  await wait(50);
  assert.deepEqual(told.slice(1), [{ id: "0000000a", rev: 2, says: ["Checked 2."] }]);
});

test("a design that was asked for and has gone is said to have gone, with the one that's open instead", async (t) => {
  const saved = { "0000000a": { name: "First", design: box("one") }, "0000000b": { name: "Second", design: box("two") } };
  const asked = async (/** @type {any} */ props) => says(await studio(t, props));
  assert.equal(await asked({ hub: hubWith(saved), open: "00000fff" }), "The design you asked for isn't there any more. This is 'First'.");
  assert.equal(await asked({ hub: hubWith({}), open: "00000fff" }), "The design you asked for isn't there any more. Here's an empty one.");
  assert.equal(await asked({ hub: hubWith(saved), open: "0000000b" }), null);
  assert.equal(await asked({ hub: hubWith(saved) }), null);
  const flaky = (/** @type {string} */ why) => hubWith(saved, { get: async (/** @type {string} */ id) => (id === "0000000b" ? { ok: false, why, words: "" } : hubWith(saved).get(id)) });
  assert.equal(await asked({ hub: flaky("gone"), open: "0000000b" }), "The design you asked for isn't there any more. This is 'First'.");
  assert.equal(await asked({ hub: flaky("offline"), open: "0000000b" }), "The design you asked for couldn't be opened just now. This is 'First'.");
});

test("Back goes to the Studios page, and Log in to the Design studio's own card", async (t) => {
  const root = await studio(t, { start: placeAt(tabIds, { search: "", hash: "" }), hub: hubWith({}, { list: async () => ({ ok: false, why: "login", words: "" }) }) });
  const links = [classed("stu-back"), (/** @type {Thing} */ one) => one.nodeName === "a" && one.textContent === "Log in"].map((wanted) => root.find(wanted)?.attributes.href);
  assert.deepEqual(links, ["/#studios", "/#forge"]);
});

test("opening something off the shelf says to press Run only when it has something to run: a file to print doesn't", async (t) => {
  const opened = async (/** @type {string} */ id) => {
    const root = await studio(t, { hub: hubWith({}) });
    await fromDoor(root, "Take apart");
    tap(root, (one) => one.attributes["data-thing"] === id);
    await wait(20);
    return says(root);
  };
  assert.match((await opened("lock")) ?? "", /Press Run\.$/);
  assert.equal(await opened("rover-body"), "This is for the printer. Once is enough for one rover.");
});

test("a number's box brings up the number keys, and abc brings up the letters for a sum without closing it", async (t) => {
  /** @type {any[]} */
  const set = [];
  const root = new Thing("main");
  t.after(() => render(null, root));
  const show = (/** @type {any} */ more) => render(h(NumberRow, { label: "Wide", value: 20, env: { wall: 2, gap: 0.3 }, onSet: (/** @type {any} */ value) => set.push(value), ...more }), root);
  show({ sums: true });
  const field = () => /** @type {Thing} */ (root.find((one) => one.nodeName === "input"));
  const letters = classed("fg-numrow-letters");
  tap(root, classed("fg-numrow"));
  await wait(10);
  assert.equal(field().attributes.inputMode, "decimal");
  tap(root, letters);
  await wait(10);
  assert.deepEqual([field().attributes.inputMode, root.find(letters), set], ["text", null, []]);
  field().fire("input", { value: "min(wall*4, 12)" });
  await wait(10);
  root.find((one) => one.nodeName === "form")?.fire("submit");
  await wait(10);
  assert.deepEqual(set, ["min(wall*4, 12)"]);
  show({ sums: false });
  tap(root, classed("fg-numrow"));
  await wait(10);
  assert.equal(root.find(letters), null, "a box that only takes a number offers no letters");
});

/** @param {import("node:test").TestContext} t */
function heardBy(t) {
  /** @type {Record<string, Set<() => void>>} */
  const all = {};
  const on = (/** @type {string} */ type, /** @type {() => void} */ work) => void (all[type] ??= new Set()).add(work);
  const off = (/** @type {string} */ type, /** @type {() => void} */ work) => void all[type]?.delete(work);
  const target = /** @type {any} */ (globalThis).window;
  Object.assign(target, { addEventListener: on, removeEventListener: off });
  t.after(() => Object.assign(target, listens));
  return (/** @type {string} */ type) => [...(all[type] ?? [])].forEach((work) => work());
}
const bad = (/** @type {Thing} */ root) => root.find(classed("fg-line-bad"))?.textContent ?? null;

test("a hub that was away as the studio opened is asked again, and the design that was asked for opens then", async (t) => {
  const happens = heardBy(t);
  let away = true;
  const saved = { "0000000a": { name: "First", design: box("one") }, "0000000b": { name: "Second", design: box("two") } };
  const good = hubWith(saved);
  const root = await studio(t, { open: "0000000b", hub: { ...good, list: async () => (away ? { ok: false, why: "offline", words: "the hub didn't answer" } : good.list()) } });
  assert.equal(bad(root), "Couldn't load your saved designs: the hub didn't answer. You can still build: it saves when the hub answers.");
  await fromMenu(root, "Saved designs");
  const sheet = () => root.find(classed("fg-sheet"))?.textContent ?? "";
  assert.match(sheet(), /Couldn't load your saved designs: the hub didn't answer\./);
  assert.doesNotMatch(sheet(), /Loading/, "it isn't loading: it's failed");
  away = false;
  happens("online");
  await wait(60);
  assert.deepEqual([bad(root), root.find(classed("stu-title-words"))?.textContent], [null, "Second"]);
  assert.match(sheet(), /Saved · 2/);
  assert.doesNotMatch(sheet(), /Couldn't load/);
});

test("the saved designs offer a way to log in when that's what's wrong", async (t) => {
  const good = hubWith({ "0000000a": { name: "First", design: box("one") } });
  const happens = heardBy(t);
  let before = true;
  const shut = await studio(t, { hub: { ...good, list: async () => (before ? { ok: false, why: "login", words: "" } : good.list()) } });
  assert.equal(bad(shut), "Log in on the hub's main page first, then come back.Log in");
  before = false;
  happens("pageshow");
  await wait(40);
  assert.deepEqual([bad(shut), shut.find(classed("stu-title-words"))?.textContent], [null, "First"], "a page the browser brings back asks again");
  const gone = await studio(t, { hub: { ...good, get: async () => ({ ok: false, why: "gone", words: "" }) } });
  assert.equal(bad(gone), null, "one that's been binned as it opened isn't the hub in trouble");
  let out = false;
  const root = await studio(t, { hub: { ...good, list: async () => (out ? { ok: false, why: "login", words: "" } : good.list()) } });
  out = true;
  await fromMenu(root, "Saved designs");
  const sheet = /** @type {Thing} */ (root.find(classed("fg-sheet")));
  assert.equal(sheet.find((one) => one.nodeName === "a" && one.textContent === "Log in")?.attributes.href, "/#forge");
  assert.equal(root.find(classed("stu-status"))?.textContent, "Not logged in");
  assert.equal(bad(root), "Log in on the hub's main page first, then come back.Log in");
  out = false;
  tap(sheet, (one) => one.attributes["aria-label"] === "Close");
  await fromMenu(root, "Saved designs");
  assert.deepEqual([root.find(classed("stu-status"))?.textContent, bad(root)], ["Saved", null], "and it goes once he's back in");
});

test("the saved list says at once that it couldn't be read, finds his last design once it can be, and isn't asked for again after that", async (t) => {
  const happens = heardBy(t);
  let [away, asked] = [true, 0];
  /** @type {(value?: unknown) => void} */
  let come = () => undefined;
  let held = Promise.resolve();
  const mine = { "0000000a": { name: "First", design: box("one") } };
  const good = hubWith(mine);
  const list = async () => {
    asked += 1;
    await held;
    return away ? { ok: false, why: "offline", words: "the hub didn't answer" } : good.list();
  };
  const root = await studio(t, { hub: { ...good, list } });
  held = new Promise((done) => (come = /** @type {any} */ (done)));
  await fromMenu(root, "Saved designs");
  const sheet = () => /** @type {Thing} */ (root.find(classed("fg-sheet")));
  assert.match(sheet().textContent, /Couldn't load your saved designs: the hub didn't answer\./, "before the look it takes as it opens has come back");
  assert.doesNotMatch(sheet().textContent, /Loading/);
  assert.equal(sheet().find(classed("fg-load-bad"))?.attributes.role, "alert");
  away = false;
  come();
  await wait(60);
  assert.deepEqual([bad(root), root.find(classed("stu-title-words"))?.textContent, asked], [null, "First", 3]);
  assert.doesNotMatch(sheet().textContent, /Couldn't load/);
  for (const event of ["online", "pageshow", "visibilitychange"]) happens(event);
  await wait(30);
  assert.equal(asked, 3);
  Object.assign(mine, { "0000000b": { name: "Second", design: box("two") } });
  tap(sheet(), (one) => one.attributes["aria-label"] === "Close");
  await fromMenu(root, "Saved designs");
  assert.match(sheet().textContent, /Saved · 2.*Second/, "one saved on another screen since is there when he looks");
});

test("a list that comes late never swaps away what he's started since", async (t) => {
  /** @type {(value: any) => void} */
  let come = () => undefined;
  const good = hubWith({ "0000000a": { name: "Design 1", design: box("one") } });
  const root = await studio(t, { hub: { ...good, list: () => new Promise((done) => (come = done)) } });
  const late = come;
  await fromMenu(root, "New design");
  late(await good.list());
  await wait(40);
  assert.equal(root.find(classed("stu-title-words"))?.textContent, "Design 1 2", "and it's told apart from one saved with that name");
  assert.equal(JSON.parse(kept.get("fg-unsaved")).design.parts.length, 0);
});

test("a second new design has a name of its own, though the first was only just saved", async (t) => {
  /** @type {string[]} */
  const added = [];
  const root = await studio(t, { hub: hubWith({}, { add: async (/** @type {string} */ name, /** @type {any} */ design) => (added.push(name), { ok: true, value: { rev: 1, design: { id: `0000000${added.length}`, name, rev: 1, changed: "", by: "phone", parts: design.parts.length, joints: 0 } } }) }) });
  for (let turn = 0; turn < 3; turn += 1) {
    await add(root, "box");
    await wait(20);
    await fromMenu(root, "New design");
    await wait(40);
  }
  assert.deepEqual([added.length, new Set(added).size], [3, 3], added.join(", "));
});

test("Claude's change to a design that isn't open is said to be waiting, and goes in when that one's opened", async (t) => {
  /** @type {any} */
  let now = { ...takesView, work: { ...takesView.work, kind: "change" } };
  const saved = { "0000000a": { name: "First", design: box("one") }, "0000000b": { name: "Second", design: box("two") } };
  /** @type {string[]} */
  const landed = [];
  const { root, sheet, look } = await asksClaude(t, { view: async () => now, landed: async (/** @type {string} */ id) => void landed.push(id) }, { hub: hubWith(saved) });
  now = { ...takesView, work: null, done: { id: "fedcba9876543210", kind: "change", design: "0000000b", rev: 1, ops: [{ op: "rename", id: "two", name: "Renamed by Claude" }], words: ["Renamed it."] } };
  await look();
  assert.match(sheet().textContent, /Claude's change is ready, for a design that isn't open\./);
  assert.deepEqual(landed, []);
  tap(root, (one) => one.attributes["aria-label"] === "Close");
  await wait(20);
  await fromMenu(root, "Saved designs");
  tap(root, (one) => classed("fg-saved-card-open")(one) && one.textContent.startsWith("Second"));
  await wait(120);
  assert.deepEqual([landed, JSON.parse(kept.get("fg-unsaved")).design.parts[0].name], [["fedcba9876543210"], "Renamed by Claude"]);
});

test("a size half typed for one part never goes to the next one picked, and what's opened over another design is framed once it's drawn", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (/** @type {string} */ name) => readFileSync(new URL(`./src/forge/ui/${name}`, import.meta.url), "utf8");
  assert.deepEqual([...read("inspector.tsx").matchAll(/<NumberRow key=\{([^}]*\}[^}]*\}[^}]*)\}/g)].map((one) => one[1].startsWith("`${part.id}:")), [true, true]);
  const stage = read("stage.tsx");
  assert.match(stage, /if \(document\.activeElement instanceof HTMLElement\) document\.activeElement\.blur\(\);/);
  assert.match(stage, /if \(fitted\.current === latest\.current\.fitKey \|\| shownOf\.current !== latest\.current\.design\) return false;\s*fitted\.current = latest\.current\.fitKey;\s*fitNow\(\);/);
  assert.match(stage, /if \(!fitOwed\(\) && shownKey > 0/);
});

test("a line that stays, like the hub being away, never covers Run or Pull it apart, and opening a shelf thing over an unsaved one says why not", async (t) => {
  const design = { ...box("one"), note: "A thing." };
  const good = hubWith({ "0000000a": { name: "First", design } }, { save: async () => ({ ok: false, why: "offline", words: "the hub didn't answer" }) });
  const root = await studio(t, { hub: good });
  const over = () => /** @type {Thing} */ (root.find(classed("fg-over")));
  assert.equal(bad(root), null);
  await add(root, "box");
  await wait(900);
  assert.match(String(bad(root)), /^Couldn't save: the hub didn't answer/);
  assert.deepEqual(over().childNodes.filter((one) => one.nodeType === 1).map((one) => one.attributes.class), ["fg-lines", "fg-bars"], "in one column, so the bars start below the line");
  await fromDoor(root, "Take apart");
  tap(root, (one) => one.attributes["data-thing"] === "lock" || one.attributes["data-thing"] !== undefined);
  await wait(200);
  assert.equal(root.find(classed("fg-sheet"))?.find((one) => one.attributes.role === "alert")?.textContent, "This design hasn't saved yet, so it's staying open. Try again when it says Saved.");
  assert.equal(JSON.parse(kept.get("fg-unsaved")).design.note, "A thing.");
});

const titled = (/** @type {Thing} */ root) => root.find(classed("stu-grip-words"))?.textContent;

test("a changed design is never still called all fine while it's being checked again, nor when the checks couldn't run", { timeout: 20000 }, async (t) => {
  told.length = 0;
  /** @type {(answer: any) => void} */
  let done = () => undefined;
  const fine = { kind: "checked", checks: [{ id: "bed", group: "print", answer: "fine", say: "It fits the bed.", parts: [], at: null }] };
  const check = (/** @type {any} */ design) => (design.parts.length === 1 ? Promise.resolve(fine) : new Promise((answer) => (done = answer)));
  const save = async (/** @type {string} */ id, /** @type {number} */ rev) => ({ ok: true, value: { design: { id }, rev: rev + 1 } });
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", design: box("one") } }, { save }), forge: { build: () => new Promise(() => {}), check, stop() {} } });
  await wait(500);
  await toTab(root, "Try it");
  assert.equal(titled(root), "Everything checked is fine");
  await toTab(root, "Build");
  await add(root, "box");
  await wait(500);
  assert.equal(titled(root), "2 parts");
  await toTab(root, "Try it");
  assert.equal(titled(root), "Checking…");
  done({ kind: "failed", words: "The shape engine stopped part way." });
  await wait(1000);
  assert.equal(titled(root), "1 can't tell");
  const sheet = root.find(classed("stu-rest"))?.textContent ?? "";
  assert.match(sheet, /Not checked\. The shape engine stopped part way\./);
  assert.doesNotMatch(sheet, /It fits the bed|rest fine/);
  assert.equal(told.length, 1, "and the hub, and so Jarvis, isn't told this version has been checked");
});

const takesView = { jarvis: true, today: 1, most: 20, work: { id: "0123456789abcdef", kind: "takes", state: "waiting" }, done: null, failed: null, tree: null, photo: false };

/** @param {import("node:test").TestContext} t @param {any} ideas @param {any} [props] @param {string} [open] */
async function asksClaude(t, ideas, props = {}, open = "Ideas from Claude") {
  const [set, clear] = [globalThis.setInterval, globalThis.clearInterval];
  /** @type {(() => void) | null} */
  let tick = null;
  Object.assign(globalThis, { setInterval: (/** @type {() => void} */ work) => ((tick = work), 1), clearInterval: () => (tick = null) });
  t.after(() => {
    useIdeasWith(null);
    Object.assign(globalThis, { setInterval: set, clearInterval: clear });
  });
  useIdeasWith({ tree: async () => null, ...ideas });
  const root = await studio(t, { hub: hubWith({}), ...props });
  if (open !== "") await fromMenu(root, open);
  return { root, sheet: () => /** @type {Thing} */ (root.find(classed("fg-ideas"))), look: async () => (tick?.(), await wait(10), tick !== null) };
}

test("one or two looks that miss aren't lost touch, three in a row are, on the sheet as well as over the bed, and what failed has one full stop", async (t) => {
  /** @type {any} */
  let now = takesView;
  const { root, sheet, look } = await asksClaude(t, { view: async () => now });
  const said = () => [root.find(classed("fg-ideas-strip"))?.textContent, sheet().find(classed("fg-ideas-working"))?.textContent];
  for (const next of [null, null, takesView, null, null]) {
    now = next;
    await look();
    assert.deepEqual(said(), [waitingWords, waitingWords]);
  }
  await look();
  assert.deepEqual(said(), [lostWords, lostWords]);
  now = { ...takesView, work: null, failed: { kind: "takes", says: "Claude couldn't draw that one." } };
  await look();
  assert.equal(sheet().find(classed("fg-ideas-note"))?.textContent, "Claude couldn't draw that one.");
  assert.equal(await look(), false, "nothing's going, so it stops asking");
});

test("ideas from Claude, and the ones from before, turn up by themselves when the hub was away as the studio opened", async (t) => {
  /** @type {any} */
  let now = null;
  const tree = { request: "A hook", nodes: [{ id: "n1", parent: null, name: "Take one", why: "Because", design: box("two") }] };
  const { root, look } = await asksClaude(t, { view: async () => now, tree: async () => (now === null ? undefined : tree) }, {}, "");
  const item = async () => {
    tap(root, classed("stu-title-button"));
    await wait(20);
    return root.find(words("Ideas from Claude"));
  };
  assert.equal((await item())?.textContent, undefined);
  tap(root, classed("stu-title-button"));
  assert.equal(await look(), true, "it goes on asking till it knows");
  now = { ...takesView, work: null };
  assert.equal(await look(), false);
  (await item())?.fire("click");
  await wait(20);
  assert.match(String(root.find(classed("fg-ideas"))?.textContent), /Take one/);
});

test("ideas from Claude are asked about once at a time, however long the hub takes to answer", async (t) => {
  let asked = 0;
  /** @type {(value: any) => void} */
  let answer = () => undefined;
  const { look } = await asksClaude(t, { view: () => new Promise((done) => ((asked += 1), (answer = done))) }, {}, "");
  for (let turn = 0; turn < 5; turn += 1) await look();
  assert.equal(asked, 1);
  answer(null);
  await wait(10);
  await look();
  assert.equal(asked, 2, "and again once it's had its answer");
});

test("ideas that are switched off aren't asked about again, even when the hub was away first", async (t) => {
  /** @type {any} */
  let now = null;
  const { look } = await asksClaude(t, { view: async () => now }, {}, "");
  for (let turn = 0; turn < 3; turn += 1) assert.equal(await look(), true);
  now = "off";
  assert.equal(await look(), false);
});

test("a request the hub took but can't be asked about says so and keeps looking, and one it didn't take leaves his words in the box", async (t) => {
  /** @type {any} */
  let now = { ...takesView, work: null };
  let took = false;
  const thing = async () => (took ? { ok: true } : { ok: false, words: "The hub didn't answer." });
  const { sheet, look } = await asksClaude(t, { view: async () => now, thing, change: thing }, { hub: hubWith({ "0000000a": { name: "First", design: box("one") } }) });
  const field = (/** @type {string} */ id) => /** @type {Thing} */ (sheet().find((one) => one.attributes.id === id));
  const ask = async (/** @type {string} */ id, /** @type {string} */ words) => {
    field(id).fire("input", { value: words });
    await wait(10);
    field(id).parentNode?.fire("submit");
    await wait(30);
    return [field(id).attributes.value, sheet().find(classed("fg-ideas-note"))?.textContent];
  };
  assert.deepEqual(await ask("fg-ideas-thing", "A stapler"), ["A stapler", "The hub didn't answer."]);
  assert.deepEqual(await ask("fg-ideas-change", "Make that 5 mm thicker"), ["Make that 5 mm thicker", "The hub didn't answer."]);
  took = true;
  now = null;
  assert.deepEqual(await ask("fg-ideas-thing", "A stapler"), ["", lostWords]);
  const go = () => sheet().find((one) => one.nodeName === "button" && one.textContent === "Change it")?.attributes.disabled === true;
  assert.equal(go(), true, "nothing more is asked for till it's known how that one's getting on");
  now = { ...takesView, work: null };
  assert.equal(await look(), false);
  assert.equal(go(), false);
  assert.equal(sheet().find(classed("fg-ideas-note"))?.textContent, undefined);
});

test("opening one of Claude's takes over a design that can't save shuts the sheet, so why it's staying open can be read", async (t) => {
  const tree = { request: "A hook", nodes: [{ id: "a1", parent: null, name: "Take one", why: "Because", design: box("two") }] };
  const { root, sheet } = await asksClaude(t, { view: async () => ({ ...takesView, work: null }), tree: async () => tree }, { hub: hubWith({ "0000000a": { name: "First", design: box("one") } }, { save: async () => ({ ok: false, why: "offline", words: "the hub didn't answer" }) }) });
  await add(root, "box");
  await wait(20);
  tap(sheet(), (one) => one.nodeName === "button" && one.textContent === "Open");
  await wait(200);
  assert.equal(root.find(classed("fg-ideas"))?.textContent, undefined);
  assert.equal(says(root), "This design hasn't saved yet, so it's staying open. Try again when it says Saved.");
});

test("the words on an empty bed don't say the shapes are below, since they're beside it on a phone turned round", async (t) => {
  const { root } = await asksClaude(t, { view: async () => "off" }, {}, "");
  assert.equal(root.find(classed("fg-line-start"))?.textContent, "Tap a shape to put it on the bed. Drag empty space to look round, pinch to zoom.");
  assert.equal(root.find(classed("stu-grip-words"))?.textContent, "Add a shape");
  assert.doesNotMatch(root.textContent, /below|tray/);
});

test("what Claude's doing isn't said for good when the hub stops answering or he's logged out, and comes back by itself", { timeout: 20000 }, async (t) => {
  t.after(() => useIdeasWith(null));
  const view = { jarvis: true, today: 1, most: 20, work: { id: "0123456789abcdef", kind: "takes", state: "waiting" }, done: null, failed: null, tree: null, photo: false };
  /** @type {any} */
  let now = view;
  useIdeasWith({ view: async () => now, tree: async () => null });
  const root = await studio(t, { hub: hubWith({}) });
  const strip = () => root.find(classed("fg-ideas-strip"))?.textContent;
  await wait(100);
  assert.equal(strip(), waitingWords);
  now = "login";
  await wait(1700);
  assert.equal(strip(), "Log in on the hub's main page first, then come back.");
  now = view;
  await wait(1700);
  assert.equal(strip(), waitingWords);
  now = null;
  await wait(4800);
  assert.equal(strip(), lostWords);
  now = { ...view, work: null };
  await wait(1700);
  assert.equal(strip(), undefined);
});

test("words and a photo for Claude that didn't go are still there to send again, and with guests here no photo is taken for nothing", async (t) => {
  t.after(() => useIdeasWith(null));
  const page = /** @type {any} */ (globalThis);
  const [was, wasBitmap] = [page.fetch, page.createImageBitmap];
  let mode = "normal";
  page.fetch = async (/** @type {string} */ path, /** @type {any} */ more) => (path === "/api/mode" ? { ok: true, status: 200, json: async () => ({ mode }) } : was(path, more));
  page.createImageBitmap = async () => ({ width: 800, height: 600, close() {} });
  t.after(() => Object.assign(page, { fetch: was, createImageBitmap: wasBitmap }));
  const view = { jarvis: true, today: 1, most: 20, work: null, done: null, failed: null, tree: null, photo: true };
  let ok = false;
  const answer = async () => (ok ? { ok: true } : { ok: false, words: "The hub didn't answer." });
  useIdeasWith({ view: async () => view, tree: async () => null, thing: answer, change: answer, photo: answer });
  const open = async (then = "normal") => {
    const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", design: box("one") } }) });
    await wait(100);
    mode = then;
    await fromMenu(root, "Ideas from Claude");
    return /** @type {Thing} */ (root.find(classed("fg-sheet")));
  };
  const sheet = await open();
  const line = (/** @type {string} */ id) => /** @type {any} */ (sheet.find((one) => one.attributes.id === id));
  const ask = async (/** @type {string} */ id, /** @type {string} */ words) => {
    line(id).fire("input", { value: words });
    await wait(10);
    line(id).parentNode.fire("submit");
    await wait(30);
    return line(id).attributes.value;
  };
  assert.deepEqual([await ask("fg-ideas-thing", "A stapler"), await ask("fg-ideas-change", "Make it thicker")], ["A stapler", "Make it thicker"]);
  const canvas = /** @type {any} */ (sheet.find((one) => one.nodeName === "canvas" && classed("fg-ideas-shot")(one)));
  Object.assign(canvas, { getContext: () => ({ drawImage() {} }), toBlob: (/** @type {(blob: Blob) => void} */ done) => done(new Blob(["photo"])) });
  const file = /** @type {any} */ (sheet.find((one) => one.attributes.type === "file"));
  file.heard.change.call(file, { currentTarget: { files: [{}], value: "x" } });
  await wait(20);
  const send = async () => {
    tap(sheet, (one) => one.attributes["data-act"] === "send-photo");
    await wait(30);
  };
  await send();
  assert.match(sheet.textContent, /The hub didn't answer\. The photo's still here to send again\./);
  assert.equal(canvas.width, 800);
  ok = true;
  await send();
  assert.equal(canvas.width, 1);
  assert.deepEqual([await ask("fg-ideas-thing", "A stapler"), await ask("fg-ideas-change", "Make it thicker")], ["", ""], "and what did go is cleared");
  const shut = await open("guest");
  assert.match(shut.textContent, /The hub's in guest mode, so no photo is sent to Claude until that's off\./);
  assert.equal(shut.find((one) => one.nodeName === "button" && one.textContent === "Or photograph one")?.attributes.disabled, true);
  const guest = await studio(t, { hub: hubWith({ "0000000a": { name: "First", design: box("one") } }) });
  await wait(100);
  assert.equal(guest.find(words("Ideas from Claude")), null, "and once the page knows guests are here there's no way in at all");
});

test("the whole name is on the bar and in its own words for a screen reader, however long, and a new design just says New", async (t) => {
  const bar = async (/** @type {string} */ name) => (await studio(t, { hub: hubWith({ "0000000a": { name, design: box("one") } }) })).find(classed("stu-title-button"))?.textContent;
  for (const name of ["Hook", "Gear and rack", "A hook for the coats in the hall"]) assert.equal(await bar(name), name);
  assert.equal((await studio(t, { hub: hubWith({}) })).find(classed("stu-status"))?.textContent, "New");
});

test("a size that's refused says why right where it was typed in, with what was typed still there, and so does a sum where only a number goes", async (t) => {
  const shell = { ...emptyDesign(), sizes: [{ name: "wall", value: 2 }], parts: [part("one", { kind: "box", size: ["40-2*wall", 40, 30] })] };
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "Shell", design: shell } }) });
  tap(root, (one) => one.attributes["data-act"] === "sizes");
  await wait(20);
  const sheet = () => /** @type {Thing} */ (root.find(classed("fg-sizes")));
  const type = async (/** @type {string} */ text) => {
    /** @type {any} */ (sheet().find((one) => one.nodeName === "input")).fire("input", { value: text });
    await wait(10);
    sheet().find((one) => one.nodeName === "form")?.fire("submit");
    await wait(20);
    return sheet().find(classed("fg-rename-problem"))?.textContent ?? null;
  };
  tap(sheet(), classed("fg-numrow"));
  await wait(20);
  assert.match(String(await type("30")), /^Example one: a box's size has to be from 0\.05 to 1000 mm, not -20\.$/);
  assert.equal(await type("40/8"), "This one takes a plain number, not a sum.");
  assert.equal(await type("3"), null);
  assert.equal(sheet().find(classed("fg-numrow"))?.textContent, "wall3 mm");
});

test("a new size, taking one away and the gap each say why when they're refused, keep what was typed, and the same number again changes nothing", async (t) => {
  /** @type {any[]} */
  const asked = [];
  /** @type {string | null} */
  let no = "Example refusal.";
  const root = new Thing("main");
  t.after(() => render(null, root));
  render(h(Sizes, { design: { ...emptyDesign(), sizes: [{ name: "spare", value: 3 }] }, onOps: (/** @type {any[]} */ ops) => (asked.push(ops[0]), no) }), root);
  await wait(10);
  const why = () => root.find(classed("fg-rename-problem"))?.textContent ?? null;
  const name = () => /** @type {Thing} */ (root.find((one) => one.attributes["aria-label"] === "The new size's name"));
  const add = async () => {
    name().fire("input", { value: "arm" });
    await wait(10);
    name().parentNode?.fire("submit");
    await wait(10);
  };
  await add();
  assert.deepEqual([why(), name().attributes.value], ["Example refusal.", "arm"]);
  no = null;
  await add();
  assert.deepEqual([why(), name().attributes.value], [null, ""]);
  no = "Example refusal.";
  tap(root, (one) => one.nodeName === "button" && one.textContent === "Remove");
  await wait(10);
  assert.equal(why(), "Example refusal.");
  no = null;
  tap(root, (one) => one.nodeName === "button" && one.textContent === "Remove");
  await wait(10);
  const before = asked.length;
  const gap = async (/** @type {string} */ typed) => {
    if (root.find(classed("fg-numrow-edit")) === null) tap(root, (one) => one.attributes["data-number"] === "gap");
    await wait(10);
    const row = /** @type {Thing} */ (root.find(classed("fg-numrow-edit")));
    row.find((one) => one.nodeName === "input")?.fire("input", { value: typed });
    await wait(10);
    row.fire("submit");
    await wait(10);
  };
  await gap("0.3");
  assert.equal(asked.length, before, "the same number again isn't a change");
  no = "Example refusal.";
  await gap("9");
  assert.deepEqual([why(), asked.at(-1)], ["Example refusal.", { op: "gap", value: 9 }]);
});

test("a run paused on its way back carries on back, and one started again or moved by hand goes forwards", async (t) => {
  const design = { ...box("one"), joints: [{ id: "slide", part: "one", on: null, kind: "slide", at: [0, 0, 0], axis: "x", min: null, max: null, spring: "none", free: false }], drive: [{ joint: "slide", by: "hand", from: 0, to: 9, rpm: 20 }], back: true };
  const frames = Array.from({ length: 10 }, (_, at) => [at]);
  const run = async () => ({ kind: "ran", tape: { joints: ["slide"], frames, seconds: frames.map(() => 0.04), stop: null, notes: [] } });
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", design } }), forge: { build: () => new Promise(() => {}), check: () => new Promise(() => {}), run, stop() {} } });
  await toTab(root, "Try it");
  const go = (/** @type {Thing} */ one) => one.attributes["data-act"] === "run";
  const step = () => Number(/^Step (\d+) of 10$/.exec(root.find(classed("fg-run-words"))?.textContent ?? "")?.[1]);
  const until = async (/** @type {() => boolean} */ done) => {
    for (let tries = 0; tries < 400 && !done(); tries += 1) await wait(4);
    assert.ok(done(), `it got as far as step ${step()}`);
  };
  tap(root, go);
  await until(() => step() === 10);
  await until(() => step() === 7);
  tap(root, go);
  await wait(60);
  const paused = step();
  assert.ok(paused > 1 && paused <= 7);
  assert.equal(root.find(go)?.textContent, "Carry on");
  tap(root, go);
  await until(() => step() !== paused);
  assert.equal(step(), paused - 1);
  tap(root, go);
  await wait(60);
  const scrub = /** @type {Thing} */ (root.find(classed("fg-run-scrub")));
  scrub.fire("input", /** @type {any} */ ({ value: "4" }));
  await wait(20);
  assert.equal(step(), 5);
  tap(root, go);
  await until(() => step() !== 5);
  assert.equal(step(), 6);
});
