// @ts-check
import { build } from "esbuild";

/** @type {Map<string, Set<(event: any) => void>>} */
const listening = new Map();
/** @type {WeakSet<(event: any) => void>} */
const early = new WeakSet();
/** @type {Map<string, string>} */
export const kept = new Map();
const on = (/** @type {string} */ type, /** @type {(event: any) => void} */ work, /** @type {unknown} */ first = false) => {
  if (first === true) early.add(work);
  (listening.get(type) ?? listening.set(type, new Set()).get(type))?.add(work);
};
const off = (/** @type {string} */ type, /** @type {(event: any) => void} */ work) => void listening.get(type)?.delete(work);

/** @param {string} type @param {any} [more] */
export function happens(type, more = {}) {
  for (const work of [...(listening.get(type) ?? [])].sort((one, other) => Number(early.has(other)) - Number(early.has(one)))) work({ type, target: null, preventDefault() {}, stopPropagation() {}, ...more });
}

export class Thing {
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
    this.scrolled = 0;
    this.classList = { toggle() {}, add() {}, remove() {} };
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
  /** @param {Thing} child @param {Thing | null} [before] */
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
  scrollIntoView() {
    this.scrolled += 1;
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
  /** @param {string} type @param {any} [more] */
  fire(type, more = {}) {
    this.heard[type]?.call(this, { type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...more });
  }
}

const listens = { addEventListener: on, removeEventListener: off };
const page = { ...listens, querySelector: () => null, visibilityState: "visible", hidden: false, activeElement: null, documentElement: new Thing("html"), body: new Thing("body"), createElement: (/** @type {string} */ name) => new Thing(name), createElementNS: (/** @type {string} */ _space, /** @type {string} */ name) => new Thing(name), createTextNode: (/** @type {string} */ text) => Object.assign(new Thing("#text"), { data: text }) };
Object.assign(globalThis, { document: page, HTMLElement: Thing, Node: Thing, ResizeObserver: class { observe() {} disconnect() {} }, history: { state: null, pushState() {}, replaceState() {}, back() {}, go() {} }, location: { hash: "", search: "", pathname: "/circuits.html" }, sessionStorage: { getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => kept.set(key, value), removeItem: (/** @type {string} */ key) => kept.delete(key) } });
Object.assign(globalThis, { window: Object.assign(Object.create(globalThis), listens, { visualViewport: null, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }), innerHeight: 640, innerWidth: 360, devicePixelRatio: 1, setTimeout, setInterval: () => 0, clearTimeout, clearInterval() {} }), requestAnimationFrame: (/** @type {() => void} */ work) => setTimeout(work, 0), cancelAnimationFrame: clearTimeout, fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }) });

const made = await build({ stdin: { contents: 'export { render, h } from "preact"; export { Studio, tabIds } from "./src/circuits/ui/studio.tsx"; export { Inspector } from "./src/circuits/ui/inspector.tsx"; export { KitControls } from "./src/circuits/ui/kit-controls.tsx"; export { starters } from "./src/circuits/starters.ts"; export { lessons } from "./src/circuits/lessons.ts"; export { kitChecks } from "./src/circuits/kit-checks.ts"; export { catalogue, emptyCircuit, footprint, kinds } from "./src/circuits/model.ts"; export { damaged, loginWords } from "./src/circuits/api.ts"; export { placeAt } from "./src/studio/place.ts"; export { partInfo } from "./src/circuits/part-info.ts"; export { hiddenEnds, wireGroups } from "./src/circuits/wire-steps.ts"; export { AddToProject } from "./src/projects/add-to-project.tsx";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
export const lib = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
const pause = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
export const wait = async (/** @type {number} */ ms) => {
  await pause(ms);
  for (let turn = 0; turn < 8; turn += 1) await pause(0);
};
export const classed = (/** @type {string} */ name) => (/** @type {Thing} */ one) => String(one.attributes.class ?? "").split(" ").includes(name);
export const says = (/** @type {string} */ words, /** @type {string} */ tag = "button") => (/** @type {Thing} */ one) => one.nodeName === tag && one.textContent === words;
export const labelled = (/** @type {string} */ words) => (/** @type {Thing} */ one) => one.attributes["aria-label"] === words;

/** @param {Record<string, { name: string, circuit: any }>} saved @param {any} [more] */
export function hubWith(saved, more = {}) {
  const list = () => Object.entries(saved).map(([id, one]) => ({ id, name: one.name, rev: 1, changed: "2026-12-24T12:00:00.000Z", by: "phone", parts: one.circuit.parts.length, wires: one.circuit.wires.length }));
  const away = async () => ({ ok: false, why: "offline", words: "the hub didn't answer" });
  return { list: async () => ({ ok: true, value: { circuits: list(), open: Object.keys(saved)[0] ?? null, most: 30, lessons: [] } }), get: async (/** @type {string} */ id) => ({ ok: true, value: { id, rev: 1, by: "phone", changed: "", ...saved[id] } }), open: async () => ({ ok: true, value: true }), live: away, putLive: away, add: away, save: away, lessons: away, drawer: async () => null, ...more };
}

/** @param {import("node:test").TestContext} t @param {any} props @param {{ start?: unknown, hash?: string, session?: Record<string, unknown>, unsaved?: { name: string, circuit: any, id: string | null } }} [more] */
export async function studio(t, props, { start = { inside: true, tab: "build", moved: false }, hash = "", session = {}, unsaved } = {}) {
  kept.clear();
  for (const [key, value] of Object.entries(session)) kept.set(key, typeof value === "string" ? value : JSON.stringify(value));
  /** @type {any} */ (globalThis).location.hash = hash;
  if (unsaved !== undefined) kept.set("cs-unsaved", JSON.stringify({ v: 1, doc: { id: unsaved.id, name: unsaved.name, rev: unsaved.id === null ? 0 : 1 }, circuit: unsaved.circuit, dirty: true }));
  const root = new Thing("main");
  lib.render(lib.h(lib.Studio, { ...(start === null ? {} : { start }), ...props }), root);
  t.after(() => lib.render(null, root));
  await wait(30);
  return root;
}

/** @param {Thing} root @param {(one: Thing) => boolean} wanted */
export function tap(root, wanted) {
  const found = root.find(wanted);
  if (found === null) throw new Error("there's nothing to tap there");
  found.fire("click", { detail: 1 });
}
