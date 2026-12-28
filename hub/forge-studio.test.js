// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { part } from "./forge-rig.js";

class Thing {
  /** @param {string} name */
  constructor(name) {
    this.nodeName = name;
    this.localName = name;
    this.nodeType = name === "#text" ? 3 : 1;
    /** @type {Thing[]} */
    this.childNodes = [];
    /** @type {Record<string, any>} */
    this.attributes = {};
    /** @type {Record<string, (event: any) => void>} */
    this.heard = {};
    /** @type {Thing | null} */
    this.parentNode = null;
    this.data = "";
    this.dataset = {};
    this.style = { setProperty() {} };
    this.isConnected = true;
    this.offsetWidth = 0;
    this.offsetHeight = 0;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get nextSibling() {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get parentElement() {
    return this.parentNode;
  }
  /** @returns {string} */
  get textContent() {
    return this.nodeType === 3 ? this.data : this.childNodes.map((one) => one.textContent).join("");
  }
  /** @param {Thing} child @param {Thing | null} before */
  insertBefore(child, before) {
    child.remove();
    this.childNodes.splice(before === null || before === undefined ? this.childNodes.length : this.childNodes.indexOf(before), 0, child);
    child.parentNode = this;
    return child;
  }
  /** @param {Thing} child */
  appendChild(child) {
    return this.insertBefore(child, null);
  }
  /** @param {Thing} child */
  removeChild(child) {
    child.remove();
  }
  remove() {
    const all = this.parentNode?.childNodes ?? [];
    if (all.includes(this)) all.splice(all.indexOf(this), 1);
    this.parentNode = null;
  }
  /** @param {string} name @param {any} value */
  setAttribute(name, value) {
    this.attributes[name] = value;
  }
  /** @param {string} name */
  removeAttribute(name) {
    delete this.attributes[name];
  }
  /** @param {string} name @param {(event: any) => void} work */
  addEventListener(name, work) {
    this.heard[name.toLowerCase()] = work;
  }
  removeEventListener() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 360, height: 640 };
  }
  getContext() {
    return null;
  }
  focus() {}
  blur() {}
  select() {}
  contains() {
    return true;
  }
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  /** @param {(one: Thing) => boolean} wanted @returns {Thing | null} */
  find(wanted) {
    if (wanted(this)) return this;
    for (const one of this.childNodes) {
      const found = one.find(wanted);
      if (found !== null) return found;
    }
    return null;
  }
  /** @param {string} type @param {any} [target] */
  fire(type, target = this) {
    this.heard[type]?.call(this, { type, target, preventDefault() {}, stopPropagation() {} });
  }
}

const listens = { addEventListener() {}, removeEventListener() {} };
const page = { ...listens, querySelector: () => null, visibilityState: "visible", activeElement: null, documentElement: new Thing("html"), body: new Thing("body"), createElement: (/** @type {string} */ name) => new Thing(name), createElementNS: (/** @type {string} */ _space, /** @type {string} */ name) => new Thing(name), createTextNode: (/** @type {string} */ text) => Object.assign(new Thing("#text"), { data: text }) };
/** @type {any} */
const kept = new Map();
Object.assign(globalThis, { document: page, HTMLElement: Thing, history: { state: null, pushState() {}, back() {} }, sessionStorage: { getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => kept.set(key, value), removeItem: (/** @type {string} */ key) => kept.delete(key) } });
Object.assign(globalThis, { window: Object.assign(Object.create(globalThis), listens, { visualViewport: null, innerHeight: 640, devicePixelRatio: 1, setTimeout, setInterval: () => 0, clearTimeout, clearInterval() {} }), requestAnimationFrame: (/** @type {() => void} */ work) => setTimeout(work, 0), cancelAnimationFrame: clearTimeout });

const made = await build({ stdin: { contents: 'export { render, h } from "preact"; export { Studio } from "./src/forge/ui/studio.tsx"; export { NumberRow } from "./src/forge/ui/number-row.tsx"; export { emptyDesign } from "./src/forge/model.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
const { render, h, Studio, NumberRow, emptyDesign } = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
const quiet = console.error;
console.error = (...words) => (/WebGL/.test(String(words[0])) ? undefined : quiet(...words));

/** @type {{ id: string, rev: number, says: string[] }[]} */
const told = [];
Object.assign(globalThis, {
  fetch: async (/** @type {string} */ path, /** @type {any} */ sent) => {
    const id = /designs\/([0-9a-f]{8})\/checks$/.exec(path)?.[1];
    const body = sent?.body === undefined ? null : JSON.parse(sent.body);
    if (id !== undefined) told.push({ id, rev: body.rev, says: body.checks.map((/** @type {any} */ one) => one.say) });
    return { status: 200, json: async () => ({}) };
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
  render(h(Studio, { forge: { build: () => new Promise(() => {}), check: async (/** @type {any} */ design) => ({ kind: "checked", checks: [{ id: "bed", group: "print", answer: "fine", say: `Checked ${design.parts[0].name}.`, parts: [], at: null }] }), stop() {} }, ...props }), root);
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

test("the hub is only told what was found for the design it was found for, and an empty one is told nothing", async (t) => {
  told.length = 0;
  const root = await studio(t, { hub: hubWith({ "0000000a": { name: "First", design: box("one") }, "0000000b": { name: "Second", design: box("two") }, "0000000c": { name: "Bare", design: emptyDesign() } }) });
  const open = async (/** @type {string} */ name) => {
    tap(root, classed("fg-name"));
    await wait(20);
    tap(root, (one) => classed("fg-saved-card-open")(one) && one.textContent.startsWith(name));
    await wait(100);
  };
  await wait(500);
  assert.deepEqual(told, [{ id: "0000000a", rev: 1, says: ["Checked Example one."] }]);
  await open("Second");
  assert.equal(told.length, 1, "nothing yet: the second one hasn't been checked");
  assert.equal(root.find(classed("fg-chip-short"))?.textContent, "…", "and the page doesn't show the first one's either");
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
  tap(root, (one) => one.attributes["data-maker"] === "box");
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

test("Back goes to the workshop, and Log in to the Design studio's own card", async (t) => {
  const root = await studio(t, { hub: hubWith({}, { list: async () => ({ ok: false, why: "login", words: "" }) }) });
  const links = [classed("fg-back"), (/** @type {Thing} */ one) => one.nodeName === "a" && one.textContent === "Log in"].map((wanted) => root.find(wanted)?.attributes.href);
  assert.deepEqual(links, ["/#workshop", "/#forge"]);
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
  tap(root, classed("fg-name"));
  await wait(20);
  const sheet = () => root.find(classed("fg-sheet"))?.textContent ?? "";
  assert.match(sheet(), /Couldn't load your saved designs: the hub didn't answer\./);
  assert.doesNotMatch(sheet(), /Loading/, "it isn't loading: it's failed");
  away = false;
  happens("online");
  await wait(60);
  assert.deepEqual([bad(root), root.find(classed("fg-name-only"))?.textContent], [null, "Second"]);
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
  assert.deepEqual([bad(shut), shut.find(classed("fg-name-only"))?.textContent], [null, "First"], "a page the browser brings back asks again");
  const gone = await studio(t, { hub: { ...good, get: async () => ({ ok: false, why: "gone", words: "" }) } });
  assert.equal(bad(gone), null, "one that's been binned as it opened isn't the hub in trouble");
  let out = false;
  const root = await studio(t, { hub: { ...good, list: async () => (out ? { ok: false, why: "login", words: "" } : good.list()) } });
  out = true;
  tap(root, classed("fg-name"));
  await wait(20);
  const sheet = /** @type {Thing} */ (root.find(classed("fg-sheet")));
  assert.equal(sheet.find((one) => one.nodeName === "a" && one.textContent === "Log in")?.attributes.href, "/#forge");
  assert.equal(root.find(classed("fg-status"))?.textContent, "Not logged in");
  assert.equal(bad(root), "Log in on the hub's main page first, then come back.Log in");
  out = false;
  tap(sheet, (one) => one.attributes["aria-label"] === "Close");
  tap(root, classed("fg-name"));
  await wait(20);
  assert.deepEqual([root.find(classed("fg-status"))?.textContent, bad(root)], ["Saved", null], "and it goes once he's back in");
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
  tap(root, classed("fg-name"));
  await wait(20);
  const sheet = () => /** @type {Thing} */ (root.find(classed("fg-sheet")));
  assert.match(sheet().textContent, /Couldn't load your saved designs: the hub didn't answer\./, "before the look it takes as it opens has come back");
  assert.doesNotMatch(sheet().textContent, /Loading/);
  assert.equal(sheet().find(classed("fg-load-bad"))?.attributes.role, "alert");
  away = false;
  come();
  await wait(60);
  assert.deepEqual([bad(root), root.find(classed("fg-name-only"))?.textContent, asked], [null, "First", 3]);
  assert.doesNotMatch(sheet().textContent, /Couldn't load/);
  for (const event of ["online", "pageshow", "visibilitychange"]) happens(event);
  await wait(30);
  assert.equal(asked, 3);
  Object.assign(mine, { "0000000b": { name: "Second", design: box("two") } });
  tap(sheet(), (one) => one.attributes["aria-label"] === "Close");
  tap(root, classed("fg-name"));
  await wait(20);
  assert.match(sheet().textContent, /Saved · 2.*Second/, "one saved on another screen since is there when he looks");
});

test("a list that comes late never swaps away what he's started since", async (t) => {
  /** @type {(value: any) => void} */
  let come = () => undefined;
  const good = hubWith({ "0000000a": { name: "Design 1", design: box("one") } });
  const root = await studio(t, { hub: { ...good, list: () => new Promise((done) => (come = done)) } });
  const late = come;
  tap(root, (one) => one.attributes["aria-label"] === "More");
  await wait(20);
  tap(root, (one) => one.attributes.role === "menuitem" && one.textContent === "New design");
  await wait(20);
  late(await good.list());
  await wait(40);
  assert.equal(root.find(classed("fg-name-only"))?.textContent, "Design 1 2", "and it's told apart from one saved with that name");
  assert.equal(JSON.parse(kept.get("fg-unsaved")).design.parts.length, 0);
});

test("a line that stays, like the hub being away, never covers Run or Pull it apart, and opening a shelf thing over an unsaved one says why not", async (t) => {
  const design = { ...box("one"), note: "A thing." };
  const good = hubWith({ "0000000a": { name: "First", design } }, { save: async () => ({ ok: false, why: "offline", words: "the hub didn't answer" }) });
  const root = await studio(t, { hub: good });
  const over = () => /** @type {Thing} */ (root.find(classed("fg-over")));
  assert.equal(classed("fg-over-told")(over()), false);
  tap(root, (one) => one.attributes["data-maker"] === "box");
  await wait(900);
  assert.match(String(bad(root)), /^Couldn't save: the hub didn't answer/);
  assert.equal(classed("fg-over-told")(over()), true);
  assert.deepEqual(over().childNodes.filter((one) => one.nodeType === 1).map((one) => one.attributes.class), ["fg-lines", "fg-bars"], "in one column, so the bars start below the line");
  tap(root, (one) => one.attributes["aria-label"] === "More");
  await wait(20);
  tap(root, (one) => one.attributes.role === "menuitem" && one.textContent === "Take things apart");
  await wait(20);
  tap(root, (one) => one.attributes["data-thing"] === "lock" || one.attributes["data-thing"] !== undefined);
  await wait(200);
  assert.equal(root.find(classed("fg-sheet"))?.textContent, undefined);
  assert.equal(says(root), "This design hasn't saved yet, so it's staying open. Try again when it says Saved.");
});
