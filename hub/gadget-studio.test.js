// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { manifold } from "./forge-rig.js";

class Thing {
  /** @param {string} name */
  constructor(name) {
    this.localName = name;
    this.nodeName = name;
    this.nodeType = name === "#text" ? 3 : 1;
    this.namespaceURI = "http://www.w3.org/1999/xhtml";
    this.data = "";
    this.hidden = false;
    this.disabled = false;
    /** @type {any} */
    this.value = "";
    /** @type {any} */
    this.parentNode = null;
    /** @type {any[]} */
    this.childNodes = [];
    /** @type {Record<string, any>} */
    this.attributes = {};
    /** @type {Map<string, Set<any>>} */
    this.heard = new Map();
    this.style = {};
    this.isConnected = true;
    this.offsetTop = 0;
    this.clientHeight = 0;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get nextSibling() {
    return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null;
  }
  get children() {
    return this.childNodes.filter((one) => one.nodeType === 1);
  }
  /** @returns {string} */
  get textContent() {
    return this.nodeType === 3 ? this.data : this.childNodes.map((one) => one.textContent).join("");
  }
  /** @param {any} child @param {any} before */
  insertBefore(child, before) {
    child.remove();
    child.parentNode = this;
    this.childNodes.splice(before === null || before === undefined ? this.childNodes.length : this.childNodes.indexOf(before), 0, child);
    return child;
  }
  remove() {
    const all = this.parentNode?.childNodes;
    if (all?.includes(this)) all.splice(all.indexOf(this), 1);
    this.parentNode = null;
  }
  /** @param {string} name @param {any} value */
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  /** @param {string} name */
  removeAttribute(name) {
    delete this.attributes[name];
  }
  /** @param {string} type @param {any} work */
  addEventListener(type, work) {
    this.heard.set(type, (this.heard.get(type) ?? new Set()).add(work));
  }
  /** @param {string} type @param {any} work */
  removeEventListener(type, work) {
    this.heard.get(type)?.delete(work);
  }
  /** @param {string} type @param {any} [more] */
  fire(type, more = {}) {
    let stopped = false;
    for (const work of [...(this.heard.get(type) ?? [])]) work.call(this, { type, target: this, currentTarget: this, preventDefault: () => (stopped = true), stopPropagation() {}, ...more });
    return stopped;
  }
  /** @param {(one: any) => boolean} wanted @returns {any[]} */
  all(wanted) {
    return [...(wanted(this) ? [this] : []), ...this.childNodes.flatMap((one) => one.all(wanted))];
  }
  contains() {
    return true;
  }
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  getClientRects() {
    return [];
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 400, height: 200 };
  }
  focus() {}
  scrollIntoView() {}
  scrollTo() {}
  setPointerCapture() {}
}
Object.assign(Thing.prototype, Object.fromEntries(["click", "input", "submit", "blur", "keydown", "pointerdown", "pointermove", "pointerup", "pointercancel", "wheel"].map((name) => [`on${name}`, null])));

const clock = { at: 5000, next: 1 };
/** @type {Map<number, { at: number, every: number, work: () => void }>} */
const timers = new Map();
/** @type {Map<number, (at: number) => void>} */
const frames = new Map();
const quiet = async () => {
  for (let turn = 0; turn < 5; turn += 1) await new Promise((done) => setImmediate(done));
};
/** @param {number} ms @param {number} [every] */
async function pass(ms, every = 50) {
  const end = clock.at + ms;
  for (;;) {
    await quiet();
    const due = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
    const next = Math.min(end, due?.[1].at ?? Infinity, frames.size > 0 ? clock.at + every : Infinity);
    clock.at = Math.max(clock.at, next);
    if (due !== undefined && due[1].at <= clock.at) {
      if (due[1].every > 0) due[1].at += due[1].every;
      else timers.delete(due[0]);
      due[1].work();
      continue;
    }
    if (clock.at >= end) break;
    const now = [...frames.values()];
    frames.clear();
    for (const work of now) work(clock.at);
  }
  await quiet();
}
const later = (/** @type {number} */ again) => (/** @type {() => void} */ work, /** @type {number} */ ms = 0) => (timers.set(clock.next, { at: clock.at + ms, every: again * ms, work }), clock.next++);
const never = (/** @type {number} */ id) => void timers.delete(id);

const page = Object.assign(new Thing("#document"), { visibilityState: "visible", activeElement: null, body: null, createElement: (/** @type {string} */ name) => new Thing(name), createElementNS: (/** @type {string} */ _space, /** @type {string} */ name) => new Thing(name), createTextNode: (/** @type {any} */ data) => Object.assign(new Thing("#text"), { data: String(data) }) });
const screenEvents = new Thing("#window");
/** @type {{ states: any[], at: number, went: number[], state: any, pushState: any, back: any, go: any }} */
const past = {
  states: [{ app: true }],
  at: 0,
  went: [],
  get state() {
    return past.states[past.at];
  },
  pushState(/** @type {any} */ state) {
    past.states = [...past.states.slice(0, past.at + 1), state];
    past.at += 1;
  },
  back() {
    past.go(-1);
  },
  go(/** @type {number} */ steps) {
    if (past.at + steps < 0) return void past.went.push(steps);
    past.at += steps;
    later(0)(() => screenEvents.fire("popstate"));
  },
};
/** @type {Map<string, string>} */
const session = new Map();
let still = false;
const stage = {
  document: page,
  history: past,
  sessionStorage: { getItem: (/** @type {string} */ key) => session.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void session.set(key, value), removeItem: (/** @type {string} */ key) => void session.delete(key) },
  performance: { now: () => clock.at },
  requestAnimationFrame: (/** @type {(at: number) => void} */ work) => (frames.set(clock.next, work), clock.next++),
  cancelAnimationFrame: (/** @type {number} */ id) => void frames.delete(id),
  HTMLElement: Thing,
  HTMLButtonElement: class {},
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  fetch: async () => assert.fail("the page asks only through what it was handed"),
};
const window = Object.assign(screenEvents, stage, { setTimeout: later(0), clearTimeout: never, setInterval: later(1), clearInterval: never, devicePixelRatio: 1, matchMedia: (/** @type {string} */ asked) => ({ matches: still && asked.includes("reduced-motion") }) });
Object.assign(globalThis, { gadgetStage: { ...stage, window } });

const bundle = await build({
  stdin: { contents: 'export { render, h, options } from "preact"; export { Studio, fileName, studioStart } from "./src/gadget/ui/studio.tsx"; export { drawerWords, PartsPanel } from "./src/gadget/ui/panels.tsx"; export { createHub } from "./src/gadget/api.ts"; export { shortcutPad, freshNamed } from "./src/gadget/ready.ts"; export { createEngine } from "./src/forge/engine.ts"; export { readDesign } from "./src/forge/model.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" },
  banner: { js: `const { ${[...Object.keys(stage), "window"].join(", ")} } = globalThis.gadgetStage;` },
  bundle: true,
  format: "esm",
  write: false,
  logLevel: "silent",
  absWorkingDir: new URL(".", import.meta.url).pathname,
});
const { render, h, options, Studio, fileName, studioStart, drawerWords, PartsPanel, createHub, shortcutPad, freshNamed, createEngine, readDesign } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`);
options.requestAnimationFrame = (/** @type {() => void} */ work) => void Promise.resolve().then(work);
const engine = createEngine(await manifold());
const at = "2026-12-28T10:00:00.000Z";
const deskBox = { v: 1, name: "Desk box", board: "auto", first: "vcc", parts: ["oled"], sizes: {}, copies: {} };

/** @param {Record<string, any>} [saved] */
function house(saved = {}) {
  /** @type {any} */
  const one = {
    guest: false, locked: false, away: false, full: false, out: false, next: 0xb0,
    gadgets: new Map(Object.entries(saved).map(([id, gadget]) => [id, { id, name: gadget.name, rev: 1, changed: at, gadget }])),
    asked: /** @type {string[]} */ ([]),
    went: /** @type {string[]} */ ([]),
    given: /** @type {any[]} */ ([]),
    films: /** @type {any[]} */ ([]),
    built: /** @type {any[]} */ ([]),
    circuits: new Map(),
    designs: new Map(),
  };
  const summary = (/** @type {any} */ all) => ({ id: all.id, name: all.name, rev: all.rev, changed: at, parts: all.gadget.parts.length });
  const answer = (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
    if (one.away) return null;
    if (one.out) return [401, { error: "Not logged in" }];
    if (one.locked) return [423, { error: "The hub's locked down, so saved gadgets aren't read or changed until that's undone" }];
    if (path === "/api/gadget-studio" && method === "GET") return [200, { guest: one.guest, gadgets: one.guest ? [] : [...one.gadgets.values()].map(summary), most: one.full ? one.gadgets.size : 30 }];
    if (one.guest) return [409, { error: "The hub's in guest mode, so your saved gadgets stay hidden until that's off" }];
    if (method === "POST") {
      if (one.full) return [409, { error: "At most 30 gadgets can be saved: bin one first", full: true }];
      const id = (one.next++).toString(16).padStart(8, "0");
      const all = { id, name: body.gadget.name, rev: 1, changed: at, gadget: body.gadget };
      one.gadgets.set(id, all);
      return [201, summary(all)];
    }
    const all = one.gadgets.get(path.split("/").at(-1));
    if (all === undefined) return [404, { error: "There's no saved gadget with that id" }];
    if (method === "GET") return [200, all];
    if (method === "DELETE") return one.gadgets.delete(all.id), [200, { gadgets: [] }];
    if (body.rev !== all.rev) return [409, { error: "That gadget has changed since it was read", current: { rev: all.rev, name: all.name, gadget: all.gadget, by: "phone" } }];
    Object.assign(all, { rev: all.rev + 1, name: body.gadget.name, gadget: body.gadget });
    return [200, summary(all)];
  };
  one.hub = createHub(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
    one.asked.push(`${method} ${path}`);
    const given = answer(method, path, body);
    return given === null ? null : { status: Number(given[0]), json: JSON.parse(JSON.stringify(given[1])) };
  });
  const studio = (/** @type {Map<string, any>} */ store, /** @type {string} */ kind) => ({
    get: async (/** @type {string} */ id) => (store.has(id) ? { ok: true, value: store.get(id) } : { ok: false, why: "gone", words: "no" }),
    add: async (/** @type {string} */ name, /** @type {any} */ thing) => {
      const id = (one.next++).toString(16).padStart(8, "0");
      store.set(id, { id, name, rev: 1, [kind]: JSON.parse(JSON.stringify(thing)) });
      return { ok: true, value: { [kind]: { id }, rev: 1 } };
    },
    save: async (/** @type {string} */ id, /** @type {number} */ rev, /** @type {any} */ fields) => {
      Object.assign(store.get(id), { rev: rev + 1, [kind]: JSON.parse(JSON.stringify(fields[kind])) });
      return { ok: true, value: { [kind]: { id }, rev: rev + 1 } };
    },
  });
  one.drawer = [{ id: "00000001", name: "4x4 matrix keypad", count: 1, place: null }];
  one.props = {
    hub: one.hub,
    circuits: { ...studio(one.circuits, "circuit"), drawer: async () => one.drawer },
    designs: studio(one.designs, "design"),
    films: { add: async (/** @type {any} */ explanation) => (one.films.push(explanation), { ok: true, value: { id: "000000f1" } }) },
    go: (/** @type {string} */ address) => one.went.push(address),
    build: async (/** @type {any} */ asked) => (one.built.push(asked), null),
    give: (/** @type {string} */ name, /** @type {Uint8Array} */ bytes) => one.given.push({ name, bytes }),
    forge: {
      draw: async (/** @type {any} */ design) => {
        const built = engine.build(design);
        const parts = built.parts.map((/** @type {any} */ each) => engine.draw(each));
        built.free();
        return { kind: "drawn", parts, stats: [], problems: built.problems };
      },
      check: async () => ({ kind: "checked", checks: [{ id: "a", group: "print", answer: "fine", say: "Fine.", parts: [], at: null }], ms: 1 }),
      file: async (/** @type {any} */ design, /** @type {string} */ as) => ({ kind: "exported", as, bytes: new Uint8Array([design.parts.length]), triangles: 1, parts: 1 }),
      ask: async () => ({ kind: "failed", words: "not asked" }),
      stop() {},
    },
  };
  return one;
}

/** @type {any[]} */
const painted = [];
/** @type {any} */
let view = null;
const makeView = () => {
  view = { shown: [], pulls: [], chosen: null, hit: null, stopped: false, show: (/** @type {any} */ next) => view.shown.push(next), pull: (/** @type {number} */ by) => view.pulls.push(by), look() {}, ring() {}, choose: (/** @type {any} */ id) => (view.chosen = id), tapped: () => view.hit, resize() {}, stop: () => (view.stopped = true) };
  return view;
};
/** @param {any} home @param {any} [more] */
async function opened(home, more = {}) {
  past.states = [{ app: true }];
  past.at = 0;
  timers.clear();
  still = true;
  const root = new Thing("main");
  render(h(Studio, { open: null, makeView, studios: [], painter: { paint: (/** @type {any} */ scene) => (painted.push(scene), null), stop() {} }, ...home.props, ...more }), root);
  await pass(50);
  /** @param {string} words */
  const button = (words) => {
    const found = root.all((one) => ["button", "a"].includes(one.localName) && (one.attributes["aria-label"] ?? one.textContent).startsWith(words));
    assert.ok(found.length > 0, `no "${words}" in: ${root.textContent}`);
    return found[0];
  };
  return {
    root,
    button,
    says: () => root.textContent,
    has: (/** @type {string} */ words) => root.all((one) => one.localName === "button" && one.textContent.startsWith(words)).length > 0,
    async tap(/** @type {string} */ words) {
      const one = button(words);
      assert.notEqual(one.disabled, true, `"${words}" is off`);
      one.fire("click");
      await pass(100);
    },
    async open(/** @type {string} */ words) {
      const found = root.all((one) => one.localName === "button" && String(one.attributes.class ?? one.className ?? "").includes("gt-step-button") && one.textContent.includes(words));
      assert.equal(found.length, 1, `one step called "${words}"`);
      if (found[0].attributes["aria-expanded"] === "true") return;
      found[0].fire("click");
      await pass(100);
      assert.equal(found[0].attributes["aria-expanded"], "true");
    },
    async add(/** @type {string} */ words) {
      if (root.all((one) => one.attributes["aria-label"] === "All the parts").length > 0) await this.tap("All the parts");
      await this.tap("Add a part");
      await this.tap(words);
    },
    async type(/** @type {number} */ which, /** @type {string} */ words) {
      const field = root.all((one) => one.localName === "input" && one.attributes.type !== "range" && one.type !== "range")[which];
      field.value = words;
      field.fire("input");
      await pass(60);
    },
    async done() {
      render(null, root);
      await quiet();
      await pass(20);
    },
  };
}
const saveMs = 1000;

test("the shortcut pad opens as the finished thing in 3D at the measured sizes, and nothing is saved until it's changed", async () => {
  const home = house();
  const page = await opened(home);
  await page.tap("Ready-made");
  assert.equal(view.shown.length, 1);
  assert.deepEqual(Object.keys(view.shown[0].made.laid.ids), ["oled", "keypad"]);
  assert.equal(view.shown[0].base.id, "base");
  assert.equal(view.shown[0].lid.id, "lid");
  for (const [part, size] of [["Keypad", /70 × 78 mm/], ["Small screen", /28 × 22 mm/]]) {
    await page.tap(String(part));
    assert.match(page.says(), /** @type {RegExp} */ (size));
    await page.tap("All the parts");
  }
  await pass(saveMs * 3);
  assert.equal(home.gadgets.size, 0);
  await page.tap("Try it");
  assert.equal(view.pulls.at(-1), 0);
  await page.tap("Open it up");
  assert.equal(view.pulls.at(-1), 1);
  assert.ok(page.has("Close it up"));
  await page.done();
  assert.equal(view.stopped, true);
});

test("the ready robot opens on the shelf's word, with a print for each of its pieces and its own steps", async () => {
  const home = house();
  const page = await opened(home);
  await page.tap("Robot");
  const [one] = view.shown;
  assert.deepEqual(one.others.map((/** @type {any} */ each) => each.id).sort(), ["holder", "skid"]);
  assert.match(page.says(), /Wheels and motors/);
  view.hit = "wheels";
  const canvas = page.root.all((each) => each.localName === "canvas")[0];
  canvas.fire("pointerdown", { pointerId: 1, clientX: 50, clientY: 50 });
  canvas.fire("pointerup", { pointerId: 1, clientX: 50, clientY: 50 });
  await pass(60);
  assert.match(page.says(), /Wheels, motors and battery boxes/);
  assert.match(page.says(), /the body follows/);
  assert.match(page.says(), /for the motor's sizes only/);
  await page.tap("All the parts");
  await page.tap("For real");
  await page.open("Print the body");
  assert.doesNotMatch(page.says(), /lid that clicks on/);
  await page.tap("Get the body");
  await page.tap("Get the lid and skid");
  await page.tap("Get the phone holder");
  assert.deepEqual(home.given.map((/** @type {any} */ each) => each.name), ["two-wheeled-robot-body.3mf", "two-wheeled-robot-lid-and-skid.3mf", "two-wheeled-robot-phone-holder.3mf"]);
  await page.open("What you need");
  assert.match(page.says(), /2 × FS90R turning motors/);
  assert.doesNotMatch(page.says(), /Hobby servo/);
  assert.match(page.says(), /First go, with its wheels in the air/);
  await page.tap("Try it");
  await page.tap("Make the film");
  assert.equal(home.films[0].name, "Two-wheeled robot");
  await page.done();
});

test("changing a size saves it, redraws the case around it, and undo puts both back", async () => {
  const home = house();
  const page = await opened(home);
  await page.tap("Ready-made");
  const before = view.shown[0].made.shell.outside;
  view.hit = "keypad";
  const canvas = page.root.all((one) => one.localName === "canvas")[0];
  canvas.fire("pointerdown", { pointerId: 1, clientX: 50, clientY: 50 });
  canvas.fire("pointerup", { pointerId: 1, clientX: 50, clientY: 50 });
  await pass(60);
  assert.equal(view.chosen, "keypad", "a tap on the picture opens that part");
  await page.type(0, "7");
  assert.match(page.says(), /50 to 110 mm\./);
  await page.type(0, "90");
  await pass(saveMs);
  assert.equal([...home.gadgets.values()][0].gadget.sizes.keypad.wide, 90);
  assert.ok(view.shown.at(-1).made.shell.outside[0] > before[0]);
  await page.tap("All the parts");
  await page.tap("Undo");
  await pass(saveMs);
  assert.equal([...home.gadgets.values()][0].gadget.sizes.keypad.wide, 70);
  assert.deepEqual(view.shown.at(-1).made.shell.outside, before);
  assert.equal(home.gadgets.size, 1);
  await page.done();
});

test("a drag turns the gadget and never counts as a tap on a part", async () => {
  const page = await opened(house());
  await page.tap("Ready-made");
  view.hit = "oled";
  const canvas = page.root.all((one) => one.localName === "canvas")[0];
  canvas.fire("pointerdown", { pointerId: 1, clientX: 50, clientY: 50 });
  canvas.fire("pointermove", { pointerId: 1, clientX: 90, clientY: 50 });
  canvas.fire("pointerup", { pointerId: 1, clientX: 90, clientY: 50 });
  await pass(60);
  assert.equal(view.chosen, null);
  await page.done();
});

test("a new gadget starts from its parts, keeps the sizes already measured, and is saved straight away", async () => {
  const home = house();
  const page = await opened(home);
  await page.tap("Empty");
  assert.equal(page.button("Make it").disabled, true);
  await page.tap("Second dial");
  assert.match(page.says(), /A second dial needs a first one/);
  await page.tap("Second dial");
  await page.tap("Keypad");
  await page.type(0, "Example box");
  page.root.all((one) => one.localName === "form")[0].fire("submit");
  await pass(100);
  await pass(saveMs);
  const [saved] = [...home.gadgets.values()];
  assert.deepEqual([saved.name, saved.gadget.parts, saved.gadget.sizes], ["Example box", ["keypad"], { keypad: { wide: 70, deep: 78 } }]);
  await page.done();
});

test("the print files, the build steps, the film and both other studios all come from the one gadget", async () => {
  const home = house();
  const page = await opened(home);
  await page.tap("Ready-made");
  await page.tap("For real");
  await page.open("Print the case");
  await page.tap("Get the print file");
  assert.equal(home.given[0].name, "shortcut-pad.3mf");
  await page.tap("Open it in the Design studio");
  const [design] = [...home.designs.values()];
  assert.equal(home.went.at(-1), `forge.html?open=${design.id}`);
  await page.tap("Try it");
  await page.tap("Open its circuit");
  const [circuit] = [...home.circuits.values()];
  assert.equal(home.went.at(-1), `circuits.html?open=${circuit.id}`);
  await page.tap("For real");
  await page.open("Wire it up");
  await page.tap("Wire it step by step");
  assert.equal(JSON.stringify(home.built[0].circuit), JSON.stringify(circuit.circuit), "the steps are for the circuit that's drawn");
  await page.tap("Try it");
  await page.tap("Make the film");
  assert.equal(home.films[0].name, "Shortcut pad");
  assert.equal(home.went.at(-1), "explainer.html?open=000000f1");
  const [saved] = [...home.gadgets.values()];
  assert.deepEqual(saved.gadget.copies, { circuit: { id: circuit.id, rev: 1 }, design: { id: design.id, rev: 1 } });
  await page.done();
});

test("a circuit that was changed by hand in its own studio is never written over", async () => {
  const home = house();
  const page = await opened(home);
  await page.tap("Ready-made");
  await page.tap("Try it");
  await page.tap("Open its circuit");
  const [first] = [...home.circuits.values()];
  Object.assign(first, { rev: 2, circuit: { mine: true } });
  await page.tap("Open its circuit");
  assert.deepEqual(first.circuit, { mine: true });
  assert.equal(home.circuits.size, 2);
  assert.equal(home.went.length, 1, "it says so before it goes anywhere");
  assert.match(page.says(), /that's left as it is and this is a new one/);
  await page.done();
});

test("when guests come the gadget is put away, with the list and the drawer's marks, and a change made just before is still saved after", async () => {
  const home = house({ "000000a1": deskBox });
  const page = await opened(home);
  await page.tap("Desk box");
  await page.add("Keypad");
  home.guest = true;
  await pass(10_100);
  assert.match(page.says(), /Guest mode is on/);
  assert.doesNotMatch(page.says(), /Desk box|drawer/);
  home.guest = false;
  await pass(10_100);
  await pass(saveMs);
  assert.deepEqual(home.gadgets.get("000000a1").gadget.parts, ["keypad", "oled"]);
  assert.match(page.says(), /Desk box/);
  await page.done();
});

test("a lockdown puts it away too", async () => {
  const home = house({ "000000a1": deskBox });
  const page = await opened(home, { open: "000000a1" });
  assert.match(page.says(), /Small screen/);
  home.locked = true;
  await pass(10_100);
  assert.doesNotMatch(page.says(), /Desk box|Small screen/);
  assert.match(page.says(), /locked down/);
  await page.done();
});

test("a gadget changed on another screen isn't written over: mine can be kept as a new one, or theirs opened", async () => {
  const home = house({ "000000a1": deskBox });
  const page = await opened(home, { open: "000000a1" });
  Object.assign(home.gadgets.get("000000a1"), { rev: 5, gadget: { ...deskBox, parts: ["dial"] } });
  await page.add("Keypad");
  await pass(saveMs);
  assert.match(page.says(), /changed on another screen/);
  assert.deepEqual(home.gadgets.get("000000a1").gadget.parts, ["dial"]);
  await page.tap("Save mine as a new one");
  assert.equal(home.gadgets.size, 2);
  assert.deepEqual([...home.gadgets.values()][1].gadget.parts, ["keypad", "oled"]);
  await page.done();
});

test("if the other one can't be fetched mine stays, says so and can still be kept, and once it can it's opened", async () => {
  const home = house({ "000000a1": deskBox });
  const page = await opened(home, { open: "000000a1" });
  Object.assign(home.gadgets.get("000000a1"), { rev: 5, gadget: { ...deskBox, parts: ["dial"] } });
  await page.add("Keypad");
  await pass(saveMs);
  home.away = true;
  await page.tap("Open the other one");
  assert.match(page.says(), /yours is still here/);
  assert.ok(page.has("Save mine as a new one"));
  home.away = false;
  await page.tap("Save mine as a new one");
  assert.deepEqual([...home.gadgets.values()][1].gadget.parts, ["keypad", "oled"]);
  await page.add("Dial");
  await pass(saveMs);
  assert.deepEqual([...home.gadgets.values()][1].gadget.parts, ["keypad", "oled", "dial"], "and it goes on saving");
  Object.assign([...home.gadgets.values()][1], { rev: 9, gadget: { ...deskBox, name: "Theirs", parts: ["light"] } });
  await page.tap("Undo");
  await pass(saveMs);
  await page.tap("Open the other one");
  assert.match(page.says(), /Theirs/);
  assert.doesNotMatch(page.says(), /changed on another screen/);
  await page.done();
});

test("a change made while logged out, or with no room left, saves by itself once that's put right", async () => {
  for (const wrong of ["out", "full"]) {
    const home = house();
    const page = await opened(home);
    await page.tap("Ready-made");
    home[wrong] = true;
    await page.add("Dial");
    await pass(saveMs);
    assert.equal(home.gadgets.size, 0);
    home[wrong] = false;
    await pass(10_100);
    assert.deepEqual([...home.gadgets.values()].map((one) => one.gadget.parts), [["keypad", "oled", "dial"]], wrong);
    await page.done();
  }
});

test("undo keeps the copies in the other studios, so opening them again makes no second one", async () => {
  const home = house();
  const page = await opened(home);
  await page.tap("Ready-made");
  await page.add("Dial");
  await page.tap("Try it");
  await page.tap("Open its circuit");
  await page.tap("For real");
  await page.open("Print the case");
  await page.tap("Open it in the Design studio");
  await page.tap("Build");
  await page.tap("Undo");
  await page.tap("For real");
  await page.open("Print the case");
  await page.tap("Open it in the Design studio");
  await page.tap("Try it");
  await page.tap("Open its circuit");
  assert.deepEqual([home.circuits.size, home.designs.size], [1, 1]);
  assert.equal([...home.circuits.values()][0].circuit.parts.some((/** @type {any} */ one) => one.kind === "dial"), false);
  await page.done();
});

test("a design the hub hands back in another order still counts as the same one", async () => {
  const home = house();
  const page = await opened(home);
  await page.tap("Ready-made");
  await page.tap("For real");
  await page.open("Print the case");
  await page.tap("Open it in the Design studio");
  const [design] = [...home.designs.values()];
  design.design = readDesign(design.design).design;
  design.rev = 2;
  await page.tap("Open it in the Design studio");
  assert.equal(home.designs.size, 1);
  assert.doesNotMatch(page.says(), /You've changed/);
  await page.done();
});

test("leaving with a change that isn't saved is asked about, and with everything saved it isn't", async () => {
  const home = house();
  const page = await opened(home);
  await page.tap("Ready-made");
  assert.equal(screenEvents.fire("beforeunload"), false);
  home.away = true;
  await page.add("Dial");
  assert.equal(screenEvents.fire("beforeunload"), true);
  home.away = false;
  await pass(8000);
  assert.equal(screenEvents.fire("beforeunload"), false);
  await page.done();
});

test("For real says which way round the screen is wired, that lid parts go on leads and how many, and to put the program on before the power", async () => {
  const page = await opened(house());
  await page.tap("Ready-made");
  await page.tap("For real");
  await page.open("What you need");
  await page.open("Wire it up");
  assert.match(page.says(), /first pin says VCC/);
  assert.match(page.says(), /4 × leads with a socket at one end and a pin at the other, for the small screen/);
  assert.match(page.says(), /8 × leads with a pin at both ends, for the keypad's ribbon/);
  assert.match(page.says(), /the lid holds them\. Run a lead from each pin/);
  assert.match(page.says(), /do step 2 first/);
  await page.done();
});

test("while the hub's away the page says so and saves once it's back", async () => {
  const home = house();
  const page = await opened(home);
  await page.tap("Ready-made");
  home.away = true;
  await page.add("Dial");
  await pass(saveMs);
  assert.match(page.says(), /can't be reached/);
  home.away = false;
  await pass(6000);
  assert.deepEqual([...home.gadgets.values()][0].gadget.parts, ["keypad", "oled", "dial"]);
  await page.done();
});

test("binning asks first, and takes only this gadget", async () => {
  const home = house({ "000000a1": deskBox, "000000a2": shortcutPad });
  const page = await opened(home, { open: "000000a1" });
  await page.tap("Desk box");
  await page.tap("Bin it");
  assert.equal(home.gadgets.size, 2);
  await page.tap("Bin it");
  assert.deepEqual([...home.gadgets.keys()], ["000000a2"]);
  await pass(saveMs * 2);
  assert.equal(home.gadgets.size, 1, "and nothing saves it back");
  await page.done();
});

test("a print file's name is plain letters, and says which half it is when there are two", () => {
  assert.equal(fileName("My box (2)", 0, 1, "3mf"), "my-box-2.3mf");
  assert.equal(fileName("My box", 0, 2, "stl"), "my-box-bottom.stl");
  assert.equal(fileName("My box", 1, 2, "stl"), "my-box-lid.stl");
  assert.equal(fileName("My robot", 1, 3, "stl", ["body", "lid and skid", "phone holder"]), "my-robot-lid-and-skid.stl");
});

test("a small servo in the drawer isn't taken for the robot's turning motors, and a phone isn't looked for there", () => {
  const drawer = [{ id: "00000001", name: "SG90 servo", count: 2, place: null }, { id: "00000002", name: "4x4 matrix keypad", count: 1, place: null }];
  assert.equal(drawerWords("wheels", drawer), null);
  assert.equal(drawerWords("phone", drawer), null);
  assert.equal(drawerWords("keypad", drawer), "In your drawer.");
});

test("a robot that could nose over says so with its parts, and one that couldn't doesn't", async () => {
  const told = async (/** @type {boolean} */ tippy) => {
    const root = new Thing("main");
    render(h(PartsPanel, { gadget: { ...shortcutPad, parts: ["wheels"], sizes: {} }, made: { shell: { robot: { tippy } } }, pictures: { thumbs: { kept: () => null, want: () => () => {}, stop() {} }, rev: 0 }, onPart() {}, onAdd() {} }), root);
    await quiet();
    const words = root.textContent;
    render(null, root);
    return words;
  };
  assert.match(await told(true), /nose over when it stops/);
  assert.doesNotMatch(await told(false), /nose over/);
});

const tabOn = (/** @type {any} */ page) => page.root.all((/** @type {any} */ one) => one.attributes.role === "tab" && one.attributes["aria-selected"] === "true")[0]?.textContent;
const atDoor = (/** @type {any} */ page) => page.root.all((/** @type {any} */ one) => String(one.attributes.class ?? one.className ?? "").split(" ").includes("stu-door")).length === 1;

test("a plain open is the front door, with carry on for the newest, a ready one, a robot, an empty one and his own", async () => {
  const page = await opened(house({ "000000a1": deskBox, "000000a2": shortcutPad }));
  assert.ok(atDoor(page));
  for (const one of ["Carry on with Desk box", "Build", "Try it", "For real", "Ready-made", "Robot", "Empty", "Desk box", "Shortcut pad"]) page.button(one);
  assert.equal(view?.stopped ?? true, true, "and nothing is drawn on a stage yet");
  await page.tap("For real");
  assert.ok(!atDoor(page));
  assert.equal(tabOn(page), "For real");
  assert.match(page.says(), /4 steps/);
  await page.done();
});

test("with nothing saved the door says so and still has all three ways to start", async () => {
  const page = await opened(house());
  assert.match(page.says(), /Nothing of yours yet/);
  assert.equal(page.root.all((/** @type {any} */ one) => (one.attributes["aria-label"] ?? "").startsWith("Carry on")).length, 0);
  for (const one of ["Ready-made", "Robot", "Empty"]) page.button(one);
  await page.done();
});

test("a guest's door has no names, no pictures and no lists, and says why", async () => {
  const home = house({ "000000a1": deskBox });
  home.guest = true;
  painted.length = 0;
  const page = await opened(home);
  await pass(500);
  assert.match(page.says(), /Guest mode is on/);
  assert.doesNotMatch(page.says(), /Desk box|drawer|Yours/);
  assert.equal(painted.length, 0);
  assert.ok(!home.asked.some((/** @type {string} */ one) => one.includes("000000a1")));
  await page.done();
});

test("a link to one goes straight inside, on the tab it asks for, and one that's gone lands on the door with why", async () => {
  assert.deepEqual(studioStart("?open=000000a1", "#try"), { open: "000000a1", start: { inside: true, tab: "try", moved: false } });
  assert.deepEqual(studioStart("?open=nonsense", ""), { open: null, start: { inside: false, tab: "build", moved: false } });
  assert.equal(studioStart("?from=app", "").start.inside, false);
  const home = house({ "000000a1": deskBox });
  const page = await opened(home, studioStart("?open=000000a1", "#try"));
  assert.ok(!atDoor(page));
  assert.equal(tabOn(page), "Try it");
  await page.done();
  const lost = await opened(home, studioStart("?open=000000ff", ""));
  assert.ok(atDoor(lost));
  assert.match(lost.root.all((/** @type {any} */ one) => one.attributes.role === "alert").map((/** @type {any} */ one) => one.textContent).join(), /no saved gadget/);
  await lost.done();
});

test("Back shuts a part, then goes to the door, and carrying on is on the tab he left", async () => {
  const page = await opened(house({ "000000a1": deskBox }));
  await page.tap("Carry on with Desk box");
  await page.tap("Small screen");
  assert.match(page.says(), /What for/);
  past.back();
  await pass(100);
  assert.doesNotMatch(page.says(), /What for/);
  assert.ok(!atDoor(page));
  await page.tap("Try it");
  past.back();
  await pass(100);
  assert.ok(atDoor(page));
  await page.tap("Carry on with Desk box");
  assert.equal(tabOn(page), "Try it");
  await page.done();
});

test("the shelf counts the parts, and a part says what it's for, where it goes, what it needs and whether he has one", async () => {
  const page = await opened(house());
  await page.tap("Ready-made");
  assert.match(page.says(), /4 parts, \d to get/);
  await page.tap("Keypad");
  for (const words of [/What for/, /Goes/, /Needs/, /In your drawer\./]) assert.match(page.says(), words);
  await page.tap("All the parts");
  await page.tap("The case");
  await page.tap("See the print");
  assert.equal(tabOn(page), "For real");
  assert.ok(page.root.all((/** @type {any} */ one) => one.attributes["aria-expanded"] === "true" && one.textContent.includes("Print the case")).length === 1, "with that step open");
  await page.done();
});

test("a part's sheet offers the sizes he's saved, one tap sets them, and a hub without any offers nothing", async () => {
  const home = house();
  home.props.circuits.measured = async () => [{ id: "0000000a", name: "My keypad", long: 77, wide: 70, thick: null }];
  const page = await opened(home);
  await page.tap("Ready-made");
  await page.tap("Keypad");
  assert.match(page.says(), /The keypad, from your saved sizes/);
  await page.tap("My keypad");
  const pressed = page.root.all((/** @type {any} */ one) => one.textContent === "My keypad" && one.attributes["aria-pressed"] === "true");
  assert.equal(pressed.length, 1);
  assert.match(page.says(), /70 × 77 mm/);
  await page.done();
  const without = await opened(house());
  await without.tap("Ready-made");
  await without.tap("Keypad");
  assert.doesNotMatch(without.says(), /saved sizes/);
  await without.done();
});

test("looking at the breadboard opens the lid, leaving it shuts it again, and the stage is never made twice", async () => {
  let made = 0;
  const page = await opened(house(), { makeView: () => ((made += 1), makeView()) });
  await page.tap("Ready-made");
  await page.tap("Pico and breadboard");
  await pass(1000);
  assert.equal(view.pulls.at(-1), 1);
  assert.equal(view.chosen, "board");
  await page.tap("All the parts");
  await pass(1000);
  assert.equal(view.pulls.at(-1), 0);
  for (const tab of ["Try it", "For real", "Build"]) await page.tap(tab);
  assert.equal(made, 1);
  await page.done();
});

test("Try it is honest that nothing runs there, and leaves the filament sum to the print step", async () => {
  const home = house();
  home.props.forge.check = async () => ({ kind: "checked", checks: [{ id: "a", group: "print", answer: "problem", say: "Too thin to print.", parts: [], at: null }, { id: "b", group: "cost", answer: "unknown", say: "Roughly 81 g.", parts: [], at: null }], ms: 1 });
  const page = await opened(home);
  await page.tap("Ready-made");
  await page.tap("Try it");
  assert.match(page.says(), /can't be run here/);
  assert.match(page.says(), /Too thin to print/);
  assert.doesNotMatch(page.says(), /81 g/);
  await page.tap("For real");
  await page.open("Print the case");
  assert.match(page.says(), /Too thin to print/);
  assert.match(page.says(), /81 g/);
  await page.done();
});

test("a second ready-made one gets a name of its own", () => {
  assert.equal(freshNamed(shortcutPad, []).name, "Shortcut pad");
  assert.equal(freshNamed(shortcutPad, ["Shortcut pad", "Shortcut pad 2"]).name, "Shortcut pad 3");
});

test("a part opens at its top however far down the list was, the list is where he left it, and See the print puts the focus on its step", async () => {
  const page = await opened(house());
  await page.tap("Ready-made");
  const rest = page.root.all((/** @type {any} */ one) => String(one.attributes.class ?? one.className ?? "").split(" ").includes("stu-rest"))[0];
  const work = page.root.all((/** @type {any} */ one) => String(one.attributes.class ?? one.className ?? "").split(" ").includes("stu-work"))[0];
  work.querySelector = (/** @type {string} */ name) => (name === ".stu-rest" ? rest : null);
  rest.scrollTop = 140;
  await page.tap("Keypad");
  assert.equal(rest.scrollTop, 0);
  rest.scrollTop = 90;
  await page.tap("All the parts");
  assert.equal(rest.scrollTop, 140);
  await page.tap("Add a part");
  assert.equal(rest.scrollTop, 0);
  rest.scrollTop = 200;
  await page.tap("Dial");
  assert.equal(rest.scrollTop, 0, "one just added is read from its top");
  await page.tap("All the parts");
  await page.tap("The case");
  /** @type {string[]} */
  const did = [];
  const { focus, scrollIntoView } = Thing.prototype;
  Thing.prototype.focus = function () {
    did.push(`focus ${this.textContent}`);
  };
  Thing.prototype.scrollIntoView = function () {
    did.push(`shown ${this.textContent.slice(0, 20)}`);
  };
  await page.tap("See the print");
  Object.assign(Thing.prototype, { focus, scrollIntoView });
  assert.ok(did.some((one) => one.startsWith("focus 3Print the case")), did.join("; "));
  assert.ok(did.some((one) => one.startsWith("shown 3Print the case")), did.join("; "));
  await page.done();
});

test("undoing a part that's open goes back to the list, so the next Back is the door", async () => {
  const page = await opened(house());
  await page.tap("Ready-made");
  await page.add("Dial");
  assert.match(page.says(), /What for/);
  await page.tap("Undo");
  assert.doesNotMatch(page.says(), /What for/);
  past.back();
  await pass(100);
  assert.ok(atDoor(page));
  await page.done();
});
