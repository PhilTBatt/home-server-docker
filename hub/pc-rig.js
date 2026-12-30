// @ts-check
import { build } from "esbuild";

/** @type {Map<string, Set<(event: any) => void>>} */
const listening = new Map();
/** @type {Map<string, string>} */
export const kept = new Map();
const on = (/** @type {string} */ type, /** @type {(event: any) => void} */ work) => void (listening.get(type) ?? listening.set(type, new Set()).get(type))?.add(work);
const off = (/** @type {string} */ type, /** @type {(event: any) => void} */ work) => void listening.get(type)?.delete(work);

/** @param {string} type */
export function happens(type) {
  for (const work of [...(listening.get(type) ?? [])]) work({ type, target: null, preventDefault() {}, stopPropagation() {} });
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

/** @type {any[]} */
const steps = [null];
const past = {
  get state() {
    return steps.at(-1);
  },
  pushState: (/** @type {any} */ state) => void steps.push(state),
  back: () => past.go(-1),
  go: (/** @type {number} */ by) => {
    steps.length = Math.max(1, steps.length + by);
    setTimeout(() => happens("popstate"), 0);
  },
};

const listens = { addEventListener: on, removeEventListener: off };
const page = { ...listens, querySelector: () => null, visibilityState: "visible", hidden: false, activeElement: null, documentElement: new Thing("html"), body: new Thing("body"), createElement: (/** @type {string} */ name) => new Thing(name), createElementNS: (/** @type {string} */ _space, /** @type {string} */ name) => new Thing(name), createTextNode: (/** @type {string} */ text) => Object.assign(new Thing("#text"), { data: text }) };
Object.assign(globalThis, { document: page, HTMLElement: Thing, Node: Thing, ResizeObserver: class { observe() {} disconnect() {} }, history: past, location: { hash: "", search: "", pathname: "/pc.html" }, sessionStorage: { getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => kept.set(key, value), removeItem: (/** @type {string} */ key) => kept.delete(key) } });
Object.assign(globalThis, { window: Object.assign(Object.create(globalThis), listens, { visualViewport: null, innerHeight: 640, innerWidth: 360, devicePixelRatio: 1, setTimeout, setInterval: () => 0, clearTimeout, clearInterval() {} }), requestAnimationFrame: (/** @type {() => void} */ work) => setTimeout(work, 0), cancelAnimationFrame: clearTimeout, fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }) });

const made = await build({ stdin: { contents: 'export { render, h } from "preact"; export { Studio } from "./src/pc/ui/studio.tsx"; export { powerWords } from "./src/pc/ui/checks-list.tsx"; export { PartPanel } from "./src/pc/ui/part-panel.tsx"; export { lessonKey, usePcLessons } from "./src/pc/ui/lessons-view.tsx"; export { lessons } from "./src/pc/lessons.ts"; export { toLessonKept } from "./src/pc/lesson-run.ts"; export { leftWords } from "./src/pc/ui/pc3d-lazy.tsx"; export { draftFacts, markFor, trialOf } from "./src/pc/picker.ts"; export { BenchView } from "./src/pc/ui/bench-view.tsx"; export { initialState } from "./src/pc/store.ts"; export { starters } from "./src/pc/starters.ts"; export { emptyBuild } from "./src/pc/model.ts"; export { powerOf } from "./src/pc/power.ts"; export { CostsView } from "./src/pc/ui/costs-view.tsx"; export { PcPhotoSheet } from "./src/pc/ui/photo-check.tsx"; export { lookForGuests } from "./src/studio/guests.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
export const lib = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
export const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
export const classed = (/** @type {string} */ name) => (/** @type {Thing} */ one) => String(one.attributes.class ?? "").split(" ").includes(name);

/** @param {Record<string, { name: string, build: any }>} saved @param {any} [more] */
export function hubWith(saved, more = {}) {
  const list = () => Object.entries(saved).map(([id, one]) => ({ id, name: one.name, rev: 1, changed: "2026-12-24T12:00:00.000Z", by: "phone", parts: one.build.parts.length, plugs: one.build.plugs.length }));
  return { list: async () => ({ ok: true, value: { builds: list(), open: Object.keys(saved)[0] ?? null, most: 30 } }), get: async (/** @type {string} */ id) => ({ ok: true, value: { id, rev: 1, by: "phone", changed: "", ...saved[id] } }), open: async () => ({ ok: true, value: true }), opened: async () => ({ ok: false, why: "offline", words: "" }), add: async () => ({ ok: false, why: "offline", words: "the hub didn't answer" }), drawer: async () => null, ...more };
}

/** @param {import("node:test").TestContext} t @param {any} props @param {{ name: string, build: any, id: string | null }} [unsaved] */
export async function studio(t, props, unsaved) {
  kept.clear();
  if (unsaved !== undefined) kept.set("pc-unsaved", JSON.stringify({ v: 1, doc: { id: unsaved.id, name: unsaved.name, rev: unsaved.id === null ? 0 : 1 }, build: unsaved.build, dirty: true }));
  const root = new Thing("main");
  lib.render(lib.h(lib.Studio, props), root);
  t.after(() => lib.render(null, root));
  await wait(30);
  return root;
}

/** @param {Thing} root @param {(one: Thing) => boolean} wanted */
export function tap(root, wanted) {
  const found = root.find(wanted);
  if (found === null) throw new Error("there's nothing to tap there");
  found.fire("click");
}
