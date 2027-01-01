// @ts-check
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { manifold, part } from "./forge-rig.js";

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
/** @type {{ clip: string, at: number, stopped: boolean }[]} */
const speaking = [];
let speakers = 0;
class Speaker {
  constructor() {
    this.state = "running";
    this.destination = {};
    speakers += 1;
  }
  get currentTime() {
    return clock.at / 1000;
  }
  createGain() {
    return { connect() {} };
  }
  createBufferSource() {
    const one = { clip: "", at: 0, stopped: false };
    return { set buffer(/** @type {any} */ clip) { one.clip = clip.words; }, connect() {}, start(/** @type {number} */ at) { one.at = at; speaking.push(one); }, stop() { one.stopped = true; } };
  }
  async resume() {}
  async close() {
    speakers -= 1;
  }
}
const voices = () => speaking.filter((one) => !one.stopped).map((one) => one.clip);
let still = false;
const stage = {
  document: page,
  history: past,
  sessionStorage: { getItem: (/** @type {string} */ key) => session.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void session.set(key, value), removeItem: (/** @type {string} */ key) => void session.delete(key) },
  performance: { now: () => clock.at },
  requestAnimationFrame: (/** @type {(at: number) => void} */ work) => (frames.set(clock.next, work), clock.next++),
  cancelAnimationFrame: (/** @type {number} */ id) => void frames.delete(id),
  AudioContext: Speaker,
  HTMLElement: Thing,
  HTMLButtonElement: class {},
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  fetch: async () => assert.fail("the page asks only through what it was handed"),
};
const window = Object.assign(screenEvents, stage, { setTimeout: later(0), clearTimeout: never, setInterval: later(1), clearInterval: never, devicePixelRatio: 1, matchMedia: (/** @type {string} */ asked) => ({ matches: still && asked.includes("reduced-motion") }) });
Object.assign(globalThis, { explainerStage: { ...stage, window } });

const made = await build({
  stdin: { contents: 'export { render, h, options } from "preact"; export { Studio } from "./src/explainer/ui/studio.tsx"; export { createHub } from "./src/explainer/api.ts"; export { createPictures } from "./src/explainer/film-pictures.ts"; export { emptyDesign } from "./src/forge/model.ts"; export { createEngine } from "./src/forge/engine.ts"; export { runDesign } from "./src/forge/running.ts"; export { readExplanation } from "./src/explainer/format.ts"; export { readyMade } from "./src/explainer/ready.ts"; export { packed } from "./src/explainer/worked.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" },
  banner: { js: `const { ${[...Object.keys(stage), "window"].join(", ")} } = globalThis.explainerStage;` },
  bundle: true,
  format: "esm",
  write: false,
  logLevel: "silent",
  absWorkingDir: new URL(".", import.meta.url).pathname,
});
const { render, h, options, Studio, createHub, createPictures, emptyDesign, createEngine, runDesign, readExplanation, readyMade, packed } = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
options.requestAnimationFrame = (/** @type {() => void} */ work) => void Promise.resolve().then(work);
const engine = createEngine(await manifold());
const maker = {
  async draw(/** @type {any} */ design) {
    const built = engine.build(design);
    const parts = built.parts.map((/** @type {any} */ one) => engine.draw(one));
    built.free();
    return { kind: "drawn", parts, stats: [], problems: built.problems };
  },
  async run(/** @type {any} */ design) {
    const built = engine.build(design);
    const tape = runDesign(built, design, () => 0, 1);
    built.free();
    return { kind: "ran", tape };
  },
};

const pot = { ...emptyDesign(), parts: [part("base", { kind: "box", size: [30, 30, 10] }), part("lid", { kind: "box", size: [30, 30, 4] }, [0, 0, 10])] };
/** @param {string} id @param {string} say @param {any} [more] */
const moment = (id, say, more = {}) => ({ id, title: `Step ${id}`, say, look: "real", view: { on: ["everything"], from: [-60, 25] }, ...more });
/** @param {string} name @param {any[]} [moments] */
const filmOf = (name, moments = [moment("one", `${name} is a pot.`), moment("two", `${name} has a lid, and the lid sits on top of the base, which is why nothing falls into it when it's left out in the rain.`, { look: "technical", light: ["lid"] }), moment("three", `${name} is done.`)]) => ({ v: 1, name, about: `About ${name}.`, from: { design: pot }, moments });
const lockFilm = filmOf("Example lock");
const saysOf = (/** @type {any} */ film) => film.moments.map((/** @type {any} */ one) => one.say);

const outOf = { error: "The hub's in guest mode, so your saved explanations stay hidden until that's off" };
/** @param {Record<string, any>} [saved] */
function house(saved = {}) {
  const at = "2026-12-28T10:00:00.000Z";
  const keyOf = (/** @type {string} */ words) => createHash("sha256").update(words).digest("hex").slice(0, 32);
  /** @type {any} */
  const one = {
    refuses: null, damaged: null, guest: false, locked: false, away: false, full: false, most: 30, jarvis: "ready", next: 0xb0,
    films: new Map(Object.entries(saved).map(([id, explanation]) => [id, { id, name: explanation.name, rev: 1, changed: at, explanation }])),
    asked: /** @type {string[]} */ ([]),
    bodies: /** @type {any[]} */ ([]),
    spoken: new Set(),
    wanted: new Set(),
    desk: /** @type {any} */ (null),
    his: /** @type {Map<string, boolean>} */ (new Map()),
    gates: /** @type {{ match: RegExp, open: Promise<void> }[]} */ ([]),
  };
  const summary = (/** @type {any} */ film) => ({ id: film.id, name: film.name, rev: film.rev, changed: film.changed, moments: film.explanation.moments.length, ...(one.his.has(film.id) ? { by: "jarvis", opened: one.his.get(film.id) } : {}) });
  const view = (/** @type {any} */ film) => {
    const lines = Object.fromEntries(film.moments.filter((/** @type {any} */ each) => (each.say ?? "") !== "").map((/** @type {any} */ each) => [each.id, one.spoken.has(each.say) ? { clip: keyOf(each.say), ms: 900 } : null]));
    return { lines, waiting: new Set(saysOf(film).filter((/** @type {string} */ words) => one.wanted.has(words) && !one.spoken.has(words))).size, jarvis: one.jarvis };
  };
  const answer = (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
    if (one.away) return null;
    if (one.locked) return [423, { error: "The hub's locked down, so saved explanations aren't read or changed until that's undone" }];
    const voiced = /^\/api\/explainer\/voice\/([a-z0-9]+)$/.exec(path)?.[1] ?? (path === "/api/explainer/voice" ? body.film : null);
    if (voiced !== null) {
      if (one.guest && (voiced !== "lock" || method !== "GET")) return [409, outOf];
      const film = voiced === "lock" ? lockFilm : one.films.get(voiced)?.explanation;
      if (film === undefined) return [404, { error: "There's no film by that name or id" }];
      if (one.his.get(voiced) === false) return [409, { error: "Open it first: Jarvis doesn't read out a film he made until you've watched it", unopened: true }];
      if (method === "POST") {
        if (one.full) return [409, { error: "There's no room for more of Jarvis's clips: remove a saved explanation first" }];
        for (const words of saysOf(film)) one.wanted.add(words);
      }
      return [200, view(film)];
    }
    if (path === "/api/explainer" && method === "GET") return [200, one.guest ? { guest: true, explanations: [], most: 30 } : { guest: false, explanations: [...one.films.values()].map(summary), most: 30 }];
    if (path === "/api/explainer/films" && one.desk === null) return [404, { error: "Not found" }];
    if (one.guest) return [409, outOf];
    if (path === "/api/explainer/films") {
      if (one.damaged !== null) return [409, { error: one.damaged, damaged: true }];
      if (method === "GET") return [200, one.desk];
      if (method === "DELETE") {
        const stopped = one.desk.work !== null;
        if (stopped) one.ends("stopped", "You stopped that one, so nothing was saved.");
        return [200, { stopped }];
      }
      one.bodies.push(body);
      if (one.refuses !== null) return [409, { error: one.refuses }];
      Object.assign(one.desk, { today: one.desk.today + 1, last: null, work: { work: "a".repeat(16), what: body.what, ask: body.ask, state: "waiting", go: 1, since: at } });
      return [202, { work: "a".repeat(16), what: body.what, of: null, usd: 0.6, most: 2, minutes: 8, left: 1 }];
    }
    const opened = /^\/api\/explainer\/([0-9a-f]{8})\/opened$/.exec(path)?.[1];
    if (opened !== undefined) {
      if (!one.films.has(opened)) return [404, { error: "There's no saved explanation with that id" }];
      if (one.his.has(opened)) one.his.set(opened, true);
      return [200, { opened: true }];
    }
    if (path === "/api/explainer" && method === "POST") {
      if (one.films.size >= one.most) return [409, { error: "At most 30 explanations can be saved, and 6 MB of them in all: remove one first", full: true }];
      const id = (one.next++).toString(16).padStart(8, "0");
      const film = { id, name: body.explanation.name, rev: 1, changed: at, explanation: body.explanation };
      one.films.set(id, film);
      return [201, summary(film)];
    }
    const film = one.films.get(path.split("/").at(-1));
    if (film === undefined) return [404, { error: "There's no saved explanation with that id" }];
    if (method === "GET") return [200, film];
    if (method === "DELETE") return one.films.delete(film.id), [200, { explanations: [] }];
    if (body.rev !== film.rev) return [409, { error: "That explanation has changed since it was read", current: { rev: film.rev, name: film.name, explanation: film.explanation, by: "phone" } }];
    Object.assign(film, { rev: film.rev + 1, name: body.explanation.name, explanation: body.explanation });
    return [200, summary(film)];
  };
  const wait = async (/** @type {string} */ line) => {
    for (const gate of one.gates) if (gate.match.test(line)) await gate.open;
  };
  one.hold = (/** @type {RegExp} */ match) => {
    let release = () => {};
    const gate = { match, open: new Promise((done) => (release = () => done(undefined))) };
    one.gates.push(gate);
    return () => (one.gates.splice(one.gates.indexOf(gate), 1), release());
  };
  one.hub = createHub(
    async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
      one.asked.push(`${method} ${path}`);
      const given = answer(method, path, body);
      const reply = given === null ? null : { status: Number(given[0]), json: JSON.parse(JSON.stringify(given[1])) };
      await wait(`${method} ${path}`);
      return reply;
    },
    async (/** @type {string} */ path) => {
      one.asked.push(`GET ${path}`);
      const words = [...one.spoken].find((each) => path.endsWith(keyOf(each)));
      return words === undefined || one.away ? null : new TextEncoder().encode(words).buffer;
    },
  );
  one.designs = { list: async () => (one.asked.push("GET designs"), await wait("GET designs"), { ok: true, value: { designs: [{ id: "000000d1", name: "Example pot", rev: 1, changed: at, by: "phone", parts: 2, joints: 0 }, { id: "000000d2", name: "Bare", rev: 1, changed: at, by: "phone", parts: 0, joints: 0 }], open: null, most: 40 } }), get: async () => (one.asked.push("GET design"), { ok: true, value: { id: "000000d1", name: "Example pot", rev: 1, changed: at, by: "phone", design: pot } }) };
  one.ends = (/** @type {string} */ ended, /** @type {string} */ says, /** @type {string | null} */ film = null) => {
    one.desk.last = { seq: (one.seq = (one.seq ?? 0) + 1), what: one.desk.work.what, ask: one.desk.work.ask, ended, says, film, at };
    one.desk.work = null;
  };
  one.count = (/** @type {RegExp} */ match) => one.asked.filter((/** @type {string} */ line) => match.test(line)).length;
  one.film = (/** @type {string} */ id) => one.films.get(id)?.explanation;
  return one;
}

/** @type {{ t: number, orbit: any }[]} */
const drawn = [];
/** @type {number[][]} */
const sizes = [];
const makeScreen = () => {
  /** @type {any} */
  let film = null;
  return { drawer: {}, load: (/** @type {any} */ next) => (film = next), size: (/** @type {number[]} */ ...size) => sizes.push(size), draw: (/** @type {number} */ t, /** @type {any} */ orbit) => (drawn.push({ t, orbit }), film.at(t, { aspect: 2 })), lost: () => false, close() {} };
};
const getFilm = async (/** @type {string} */ path) => {
  if (path === "explainer/lock.json") return JSON.parse(JSON.stringify(lockFilm));
  throw new Error("404");
};

/** @type {any[]} */
const mounted = [];
async function unmount() {
  for (const root of mounted.splice(0)) render(null, root);
  await pass(20);
}
/** @param {import("node:test").TestContext} t @param {any} home @param {any} [more] */
async function studio(t, home, more = {}) {
  await unmount();
  session.clear();
  Object.assign(past, { states: [{ app: true }], at: 0, went: [] });
  speaking.length = drawn.length = sizes.length = 0;
  page.visibilityState = "visible";
  const root = new Thing("main");
  mounted.push(root);
  t.after(async () => {
    await unmount();
    still = false;
  });
  render(h(Studio, { open: null, hub: home.hub, maker, pictures: { read: async () => null, draw: async () => null, stop() {} }, get: getFilm, designs: home.designs, pieces: async () => ({ failed: "not read", says: "Couldn't read this model." }), ask: async (/** @type {string} */ path) => (home.asked.push(`GET ${path}`), { models: [{ id: "example-stand", name: "Example stand" }] }), makeScreen, decode: async (/** @type {ArrayBuffer} */ bytes) => { const words = new TextDecoder().decode(bytes); return { words, duration: words.length / 20 }; }, ...more }), root);
  await pass(20);
  return root;
}

const showing = (/** @type {any} */ one) => {
  for (let up = one; up !== null; up = up.parentNode) if (up.hidden === true) return false;
  return true;
};
const classed = (/** @type {string} */ name) => (/** @type {any} */ one) => String(one.attributes.class ?? "").split(" ").includes(name);
/** @param {any} root @param {string} name */
const find = (root, name) => root.all((/** @type {any} */ one) => showing(one) && classed(name)(one))[0] ?? null;
/** @param {any} root @param {string} name */
const text = (root, name) => find(root, name)?.textContent.trim() ?? null;
/** @param {any} root @param {string} name */
const button = (root, name) => root.all((/** @type {any} */ one) => showing(one) && ["button", "a"].includes(one.localName) && (one.attributes["aria-label"] === name || one.textContent.trim() === name || (one.attributes["aria-label"] === undefined && one.all((/** @type {any} */ inner) => ["b", "span"].includes(inner.localName) && inner.textContent.trim() === name).length > 0)))[0] ?? null;
/** @param {any} root @param {string} name */
const up = (root, name) => find(root, name) !== null;
/** @param {any} root @param {string} name */
const offers = (root, name) => button(root, name) !== null;
/** @param {any} root @param {string} name @param {number} [ms] */
async function tap(root, name, ms = 10) {
  const found = button(root, name);
  assert.ok(found, `there's no '${name}' to tap: ${root.textContent}`);
  assert.equal(found.disabled, false, `'${name}' can be tapped`);
  found.fire("click");
  await pass(ms);
}
const title = (/** @type {any} */ root) => text(root, "stu-title-words") ?? root.all((/** @type {any} */ one) => one.localName === "h1")[0]?.textContent ?? null;
const said = (/** @type {any} */ root) => find(root, "xp-under")?.childNodes[0].data ?? text(root, "stu-status");
const cards = (/** @type {any} */ root) => find(root, "stu-ways")?.all(classed("stu-card")) ?? [];
const ready = (/** @type {any} */ root) => cards(root).map((/** @type {any} */ one) => one.all(classed("stu-card-name"))[0].textContent).filter((/** @type {string} */ name) => name !== "Make one");
const makeCard = (/** @type {any} */ root) => cards(root).find((/** @type {any} */ one) => one.all(classed("stu-card-name"))[0].textContent === "Make one") ?? null;
const yours = (/** @type {any} */ root) => (find(root, "stu-yours")?.all(classed("stu-piece-name")) ?? []).map((/** @type {any} */ one) => one.textContent);
/** @param {any} root */
async function makeOne(root) {
  makeCard(root).fire("click");
  await pass(10);
}
const change = (/** @type {any} */ root) => tap(root, "Make one");
/** @param {any} root */
async function openMenu(root) {
  find(root, "stu-title-button").fire("click");
  await pass(10);
}
/** @param {any} root @param {string} name */
async function menu(root, name) {
  await openMenu(root);
  await tap(root, name);
}
/** @param {any} root @param {string} words */
async function retype(root, words) {
  const field = find(root, "xp-text");
  field.value = words;
  field.fire("input");
  await pass(10);
  field.fire("blur");
  await pass(10);
}
const names = (/** @type {any} */ root, /** @type {string} */ name) => root.all(classed(name)).map((/** @type {any} */ one) => one.all((/** @type {any} */ b) => b.localName === "b")[0]?.textContent ?? one.textContent);
const items = async (/** @type {any} */ root) => {
  await openMenu(root);
  const all = root.all(classed("xp-menu-item")).map((/** @type {any} */ one) => one.textContent);
  await openMenu(root);
  return all;
};
const phoneBack = async () => {
  past.back();
  await pass(10);
};
const order = (/** @type {any} */ film) => film.moments.map((/** @type {any} */ one) => one.id);
const mineA = () => ({ "0000000a": filmOf("Example film") });

test("the front door has the films that come with the hub and his own, and tapping one plays it with its name at the top", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  assert.deepEqual(ready(root), ["Locks", "My hub"]);
  assert.equal(up(root, "stu-tabs"), false, "and none of the tabs until he's picked one");
  assert.deepEqual(yours(root), ["Example film"]);
  assert.ok(makeCard(root) !== null);
  assert.equal(find(root, "stu-back").attributes.href, "/#studios");
  await tap(root, "Locks", 300);
  assert.equal(title(root), "Example lock");
  assert.ok(offers(root, "Pause"), "it plays by itself, since a tap asked for it");
  assert.ok(drawn.length > 3);
  await tap(root, "Back to all the films");
  await tap(root, "Example film", 300);
  assert.equal(title(root), "Example film");
  assert.equal(home.count(/^GET \/api\/explainer\/0000000a$/), 1);
  assert.equal(home.count(/^(PUT|POST) (?!\/api\/explainer\/0000000a\/opened$)/), 0, "watching one saves nothing");
});

test("with nothing saved yet there's nothing to carry on with or call his, just the films that come with the hub and Make one", async (t) => {
  const root = await studio(t, house());
  assert.deepEqual([up(root, "stu-last"), up(root, "stu-yours")], [false, false]);
  assert.ok(makeCard(root) !== null);
  assert.equal(ready(root).length, 2);
});

test("a film asked for in the address opens, and one that's gone says so", async (t) => {
  assert.equal(title(await studio(t, house(mineA()), { open: "0000000a" })), "Example film");
  assert.equal(title(await studio(t, house(), { open: "lock" })), "Example lock");
  const root = await studio(t, house(), { open: "0000000f" });
  assert.deepEqual([title(root), text(root, "xp-problem")], ["Explainers", "There's no saved explanation with that id"]);
});

test("every word that's said is on the screen as it's said, in order, and nothing else is", async (t) => {
  const root = await studio(t, house());
  await tap(root, "Locks");
  /** @type {string[]} */
  const seen = [];
  const caption = () => root.all(classed("xp-caption"))[0];
  for (let step = 0; step < 400 && offers(root, "Pause"); step += 1) {
    const words = caption().textContent.trim();
    if (words !== "" && seen.at(-1) !== words) seen.push(words);
    await pass(100);
  }
  assert.equal(seen.join(" "), saysOf(lockFilm).join(" "));
  assert.ok(seen.length > 3, "a long one comes a piece at a time");
  assert.ok(offers(root, "Play"), "and it stopped at the end");
  assert.ok(showing(caption()));
  await tap(root, "Turn the words off");
  assert.equal(showing(caption()), false);
  await tap(root, "Turn the words on");
  assert.equal(showing(caption()), true);
});

test("stepping through it paused gives each step its settled picture and all of its words", async (t) => {
  const root = await studio(t, house());
  await tap(root, "Locks");
  await tap(root, "Pause");
  for (const [k, words] of [[1, saysOf(lockFilm)[1]], [2, saysOf(lockFilm)[2]]]) {
    await tap(root, "Next step");
    assert.deepEqual([text(root, "xp-caption"), root.all((/** @type {any} */ one) => one.attributes["aria-current"] === "step")[0].textContent], [words, `${Number(k) + 1}Step ${["one", "two", "three"][Number(k)]}`]);
  }
  await tap(root, "2Step two");
  assert.equal(text(root, "xp-caption"), saysOf(lockFilm)[1], "and so does picking one from the list");
});

test("with movement turned down nothing plays by itself, and Play goes a still step at a time with the whole of its words", async (t) => {
  still = true;
  const root = await studio(t, house());
  await tap(root, "Locks", 1000);
  assert.equal(frames.size, 0);
  assert.ok(offers(root, "Play"));
  await tap(root, "Play");
  /** @type {Set<string>} */
  const seen = new Set();
  for (let step = 0; step < 200 && offers(root, "Pause"); step += 1) {
    seen.add(String(text(root, "xp-caption")));
    await pass(200);
  }
  assert.deepEqual([...seen], saysOf(lockFilm));
  assert.equal(frames.size, 0);
});

test("with no hub to ask, the films that come with it still play, and his own list says why it's not there", async (t) => {
  const home = house(mineA());
  home.away = true;
  const root = await studio(t, home);
  assert.match(root.textContent, /The hub can't be reached just now\./);
  assert.deepEqual([yours(root), makeCard(root) !== null], [[], false]);
  await tap(root, "Locks", 200);
  assert.ok(offers(root, "Pause"));
  home.away = false;
  await tap(root, "Back to all the films");
  await pass(10_000);
  assert.deepEqual(yours(root), ["Example film"], "it looks again by itself");
});

test("a film that can't be fetched, or whose file is wrong, says so on the shelf and leaves nothing half open", async (t) => {
  const root = await studio(t, house());
  await tap(root, "My hub");
  assert.deepEqual([title(root), text(root, "xp-problem")], ["Explainers", "Couldn't fetch this film from the hub. Is it reachable?"]);
  await tap(root, "Locks");
  await tap(root, "Back to all the films");
  assert.equal(text(root, "xp-problem"), null, "it's gone once something else has opened");
  const wrong = await studio(t, house(), { get: async (/** @type {string} */ path) => (path.endsWith("kept.json") ? {} : { ...lockFilm, moments: [moment("one", "Hello.", { light: ["handle"] })] }) });
  await tap(wrong, "Locks");
  assert.match(String(text(wrong, "xp-problem")), /^How a lock knows its key: Moment 1, 'Step one': 'light' names 'handle', and there's nothing called that/);
  const engineless = await studio(t, house(), { maker: { draw: async () => ({ kind: "failed", words: "The shape engine didn't start." }), run: maker.run } });
  await tap(engineless, "Locks");
  assert.equal(text(engineless, "xp-problem"), "How a lock knows its key: The shape engine didn't start.");
  assert.equal(past.at, 0, "and Back goes to the workshop");
});

test("a browser that can't draw 3D shows the words on their own, every one, and offers no video", async (t) => {
  const root = await studio(t, house(), { makeScreen: () => null });
  await tap(root, "Locks");
  assert.match(String(text(root, "xp-trouble")), /can't draw 3D here/);
  for (const words of saysOf(lockFilm)) assert.ok(String(text(root, "xp-trouble")).includes(words), words);
  assert.deepEqual([offers(root, "Play"), up(root, "xp-caption"), up(root, "xp-steps")], [false, false, false]);
  assert.equal((await items(root)).includes("Save it as a video"), false);
});

test("guests see the films that come with the hub and nothing of his, and nothing of his is asked for", async (t) => {
  const home = house(mineA());
  home.guest = true;
  const root = await studio(t, home);
  assert.deepEqual([ready(root).length, yours(root), makeCard(root) !== null], [2, [], false]);
  assert.match(root.textContent, /Guest mode is on, so your own films stay hidden until it's off\./);
  await tap(root, "Locks", 200);
  assert.deepEqual(await items(root), ["Save it as a video"]);
  await pass(25_000, 500);
  assert.deepEqual([...new Set(home.asked)].sort(), ["GET /api/explainer", "GET /api/explainer/voice/lock"]);
});

test("when guests arrive his film is put away within ten seconds, and nothing of it stays on the page or in the browser", async (t) => {
  const home = house(mineA());
  for (const words of saysOf(home.film("0000000a"))) home.spoken.add(words);
  const root = await studio(t, home);
  await tap(root, "Example film", 500);
  assert.ok(voices().length > 0);
  await change(root);
  await menu(root, "Its name");
  assert.match(root.textContent, /Example film/);
  home.guest = true;
  await pass(10_000, 500);
  assert.doesNotMatch(root.textContent, /Example/);
  assert.equal(root.all((/** @type {any} */ one) => [...Object.values(one.attributes), String(one.value)].some((value) => /Example/.test(String(value)))).length, 0);
  assert.deepEqual([[...session.keys()], voices(), title(root)], [[], [], "Explainers"]);
  const before = home.asked.length;
  await pass(20_000, 500);
  assert.deepEqual([...new Set(home.asked.slice(before))], ["GET /api/explainer"]);
  home.guest = false;
  await pass(10_000);
  assert.deepEqual(yours(root), ["Example film"]);
});

test("guests who arrive while a film that comes with the hub is playing change nothing", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Locks", 200);
  home.guest = true;
  await pass(10_000, 500);
  assert.equal(title(root), "Example lock");
});

test("his film that's still opening, being made or listed when guests arrive never comes up, and a late answer from before doesn't bring anything back", async (t) => {
  const opening = house(mineA());
  const root = await studio(t, opening);
  const film = opening.hold(/^GET \/api\/explainer\/0000000a$/);
  await tap(root, "Example film");
  opening.guest = true;
  await pass(10_000);
  film();
  await pass(500);
  assert.deepEqual([title(root), /Example/.test(root.textContent)], ["Explainers", false]);

  const listing = house(mineA());
  const list = await studio(t, listing);
  const old = listing.hold(/^GET \/api\/explainer$/);
  await pass(10_000);
  listing.gates.length = 0;
  listing.guest = true;
  await pass(10_000);
  assert.doesNotMatch(list.textContent, /Example/);
  old();
  await pass(500);
  assert.doesNotMatch(list.textContent, /Example/, "the answer from before they came is dropped");

  const making = house();
  /** @type {() => void} */
  let go = () => {};
  const held = new Promise((done) => (go = () => done(undefined)));
  const shop = await studio(t, making, { maker: { draw: async (/** @type {any} */ design) => (await held, maker.draw(design)), run: maker.run } });
  await makeOne(shop);
  assert.match(shop.textContent, /Example pot/);
  await tap(shop, "Example pot");
  making.guest = true;
  await pass(10_000);
  assert.doesNotMatch(shop.textContent, /Example/, "the list of his designs goes too");
  go();
  await pass(500);
  assert.deepEqual([title(shop), /Example/.test(shop.textContent), up(shop, "xp-player"), making.films.size], ["New film", false, false, 0]);
  assert.match(shop.textContent, /Guest mode is on/);
});

test("a message that names his film goes when guests arrive, and one about a film that comes with the hub doesn't", async (t) => {
  const home = house({ "0000000a": { ...filmOf("Example film"), moments: [] } });
  const root = await studio(t, home);
  await tap(root, "Example film");
  assert.match(String(text(root, "xp-problem")), /^Example film: 'moments' needs at least 1\.$/);
  home.guest = true;
  await pass(10_000);
  assert.doesNotMatch(root.textContent, /Example/);
  await tap(root, "My hub");
  await pass(20_000);
  assert.match(String(text(root, "xp-problem")), /Couldn't fetch this film/);
});

test("Make one asks who's here before it asks for his designs", async (t) => {
  const home = house();
  const root = await studio(t, home);
  home.guest = true;
  await makeOne(root);
  assert.deepEqual([home.count(/designs|model-library/), up(root, "xp-sheet")], [0, false]);
  assert.match(root.textContent, /Guest mode is on/);
});

test("a change made just before guests arrived is kept, and saved once they've gone", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  await pass(9000 - (clock.at % 10), 500);
  home.guest = true;
  await retype(root, "Said just in time.");
  await pass(12_000, 500);
  assert.equal(title(root), "Explainers");
  assert.notEqual(home.film("0000000a").moments[0].say, "Said just in time.");
  assert.doesNotMatch(root.textContent, /just in time/);
  home.guest = false;
  await pass(10_500);
  assert.equal(order(home.film("0000000a")).length, 3);
  assert.ok(saysOf(home.film("0000000a")).includes("Said just in time."));
});

test("in a lockdown his own films say why they're shut, and the ones that come with the hub still play without a voice", async (t) => {
  const home = house(mineA());
  for (const words of saysOf(lockFilm)) home.spoken.add(words);
  home.locked = true;
  const root = await studio(t, home);
  assert.match(root.textContent, /locked down, so saved explanations aren't read or changed/);
  assert.deepEqual([yours(root), makeCard(root) !== null], [[], false]);
  await tap(root, "Locks", 500);
  assert.ok(offers(root, "Pause"));
  assert.deepEqual([voices(), offers(root, "Turn Jarvis's voice off")], [[], false]);
});

test("a lockdown in the middle of changing one says the change isn't saved", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  home.locked = true;
  await retype(root, "Something else.");
  await pass(1000);
  assert.match(String(said(root)), /locked down/);
  assert.ok(classed("xp-under-bad")(find(root, "xp-under")));
  await pass(10_000);
  assert.deepEqual([find(root, "xp-player") === null, root.textContent.includes("Example film")], [true, false], "and within ten seconds it's put away");
  assert.match(root.textContent, /locked down, so your film was put away/);
  home.locked = false;
  await pass(10_100);
  assert.equal(home.film("0000000a").moments[0].say, "Something else.", "what was changed is saved once that's undone");
});

test("a film Jarvis has read out plays in his voice, each line at its own moment, and it can be turned off and on", async (t) => {
  const home = house();
  for (const words of saysOf(lockFilm)) home.spoken.add(words);
  const root = await studio(t, home);
  await tap(root, "Locks", 100);
  assert.deepEqual(voices(), saysOf(lockFilm));
  assert.equal(home.count(/clips/), 3);
  const gaps = speaking.slice(-3).map((one) => one.at);
  assert.ok(gaps[0] < gaps[1] && gaps[1] < gaps[2]);
  await tap(root, "Turn Jarvis's voice off");
  assert.deepEqual(voices(), []);
  await tap(root, "Turn Jarvis's voice on");
  assert.deepEqual(voices(), saysOf(lockFilm));
  await tap(root, "Pause");
  assert.deepEqual(voices(), []);
  assert.equal((await items(root)).includes("Have Jarvis read it"), false, "there's nothing left for him to read");
});

test("the voice stops when the page is hidden, when the film's closed and when the page is left", async (t) => {
  const home = house();
  for (const words of saysOf(lockFilm)) home.spoken.add(words);
  const root = await studio(t, home);
  await tap(root, "Locks", 100);
  assert.equal(voices().length, 3);
  page.visibilityState = "hidden";
  page.fire("visibilitychange");
  await pass(10);
  assert.deepEqual([voices(), offers(root, "Pause")], [[], false]);
  page.visibilityState = "visible";
  page.fire("visibilitychange");
  await pass(10);
  assert.deepEqual(voices(), [], "and it waits to be asked");
  await tap(root, "Play");
  assert.ok(voices().length > 0);
  await tap(root, "Back to all the films");
  assert.deepEqual(voices(), []);
  await tap(root, "Locks", 100);
  const open = speakers;
  render(null, root);
  await pass(10);
  assert.deepEqual([voices(), speakers, frames.size], [[], open - 1, 0]);
});

test("asked to read one out, it says how many lines are to go, and plays them once he's done", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film", 100);
  assert.equal(offers(root, "Turn Jarvis's voice off"), false);
  await menu(root, "Have Jarvis read it");
  assert.equal(said(root), "Jarvis is reading it out: 3 to go", "his own film says so too, over 'Saved'");
  home.spoken.add(saysOf(home.film("0000000a"))[0]);
  await pass(4100);
  assert.equal(said(root), "Jarvis is reading it out: 2 to go");
  for (const words of saysOf(home.film("0000000a"))) home.spoken.add(words);
  await pass(4100);
  assert.equal(said(root), "Saved");
  assert.ok(offers(root, "Turn Jarvis's voice off"));
  const asked = home.count(/voice/);
  await pass(20_000, 500);
  assert.equal(home.count(/voice/), asked, "and it stops asking");
});

test("with Jarvis not running, his voice off or no room for more, it says so and the words carry it", async (t) => {
  for (const [jarvis, words] of [["away", "Jarvis isn't running, so the words carry it"], ["voiceless", "Jarvis's voice is off, so the words carry it"]]) {
    const home = house();
    home.jarvis = jarvis;
    const root = await studio(t, home);
    await tap(root, "Locks", 100);
    await menu(root, "Have Jarvis read it");
    assert.equal(said(root), words);
    assert.ok(up(root, "xp-caption"));
  }
  const full = house();
  full.full = true;
  const root = await studio(t, full);
  await tap(root, "Locks", 100);
  await menu(root, "Have Jarvis read it");
  assert.match(String(said(root)), /There's no room for more of Jarvis's clips/);
});

test("a voice that's slow to fetch doesn't hold the film up, and joins in when it comes without losing his place", async (t) => {
  const home = house();
  for (const words of saysOf(lockFilm)) home.spoken.add(words);
  const slow = home.hold(/voice\/lock/);
  const root = await studio(t, home);
  await tap(root, "Locks", 5900);
  assert.ok(up(root, "xp-loading"));
  await pass(200);
  assert.ok(offers(root, "Pause"), "after six seconds it plays without");
  await tap(root, "Next step", 1000);
  slow();
  await pass(100);
  assert.deepEqual(voices(), saysOf(lockFilm).slice(1));
  assert.equal(root.all((/** @type {any} */ one) => one.attributes["aria-current"] === "step")[0].textContent, "2Step two");
  assert.ok(offers(root, "Pause"));
});

test("one of his designs becomes a film: it's saved by itself, plays, can be read out, and is on the shelf after", async (t) => {
  const home = house();
  const root = await studio(t, home);
  await makeOne(root);
  assert.ok(names(root, "xp-row-button").includes("Example pot") && names(root, "xp-row-button").includes("Pair of gears") && names(root, "xp-row-button").includes("Example stand"));
  assert.equal(names(root, "xp-row-button").includes("Bare"), false, "one with nothing in it isn't offered");
  await tap(root, "Example pot", 100);
  assert.deepEqual([title(root), up(root, "xp-sheet"), home.films.size, said(root)], ["Example pot", false, 1, "Saved"]);
  const [film] = [...home.films.values()];
  assert.deepEqual(film.explanation.from.design.parts.map((/** @type {any} */ one) => one.id), ["base", "lid"]);
  assert.ok((await items(root)).includes("Have Jarvis read it"), "without leaving it first");
  assert.ok((await items(root)).includes("Bin it"));
  await tap(root, "Back to all the films");
  assert.deepEqual(yours(root), ["Example pot"]);
});

test("a ready-made machine and a pasted file become films with their whole design in them, which is all the hub keeps", async (t) => {
  const home = house();
  const root = await studio(t, home);
  await makeOne(root);
  await tap(root, "Pair of gears", 100);
  assert.equal(title(root), "Pair of gears");
  await tap(root, "Back to all the films");
  await makeOne(root);
  await tap(root, "Paste one that's already written");
  await retype(root, `\`\`\`json\n${JSON.stringify({ v: 1, name: "Two gears", from: { ready: "gears" }, moments: [moment("one", "Two gears.")] })}\n\`\`\``);
  await tap(root, "Open it", 100);
  assert.equal(title(root), "Two gears");
  for (const { explanation } of home.films.values()) assert.ok("design" in explanation.from, explanation.name);
  assert.equal(home.films.size, 2);
});

test("a pasted file with a mistake says what's wrong and where, keeps what was pasted, and saves nothing", async (t) => {
  const home = house();
  const root = await studio(t, home);
  await makeOne(root);
  await tap(root, "Paste one that's already written");
  assert.equal(button(root, "Open it").disabled, true);
  const wrong = JSON.stringify(filmOf("Pasted", [moment("one", "Hello."), moment("two", "Look.", { look: "shiny" })]));
  await retype(root, wrong);
  await tap(root, "Open it");
  assert.match(String(text(root, "xp-problem")), /^Moment 2, 'Step two': 'look' is 'shiny': it has to be one of real, technical\.$/);
  assert.equal(find(root, "xp-text").value, wrong);
  await retype(root, wrong.slice(0, -4));
  await tap(root, "Open it");
  assert.match(String(text(root, "xp-problem")), /isn't a whole explanation file/);
  assert.equal(home.films.size, 0);
});

test("a model that can't be read says why and leaves the list up to pick another", async (t) => {
  const root = await studio(t, house());
  await makeOne(root);
  await tap(root, "Example stand");
  assert.equal(text(root, "xp-problem"), "Couldn't read this model.");
  assert.ok(offers(root, "Example pot"));
  await tap(root, "Paste one that's already written");
  assert.equal(text(root, "xp-problem"), null, "the next window starts clean");
});

test("a film that comes with the hub is copied to change, voice and all, and the copy's his", async (t) => {
  const home = house();
  for (const words of saysOf(lockFilm)) home.spoken.add(words);
  const root = await studio(t, home);
  await tap(root, "Locks", 100);
  await change(root);
  await tap(root, "Make a copy to change");
  await pass(100);
  assert.deepEqual([title(root), said(root), home.films.size], ["Example lock, mine", "Saved", 1]);
  assert.ok(up(root, "xp-editor"));
  await tap(root, "Watch");
  assert.ok(offers(root, "Turn Jarvis's voice off"), "the words are the same, so he needn't read them again");
});

test("every film that comes with the hub reads the same a second time, which is what copying, changing and saving one does", () => {
  const folder = new URL("./explainer/", import.meta.url);
  const films = readdirSync(folder).filter((name) => name.endsWith(".json") && !name.endsWith(".kept.json"));
  assert.ok(films.includes("lock.json"));
  for (const name of films) {
    const first = readExplanation(JSON.parse(readFileSync(new URL(name, folder), "utf8")), readyMade);
    assert.equal(first.problem, undefined, name);
    const again = readExplanation(JSON.parse(JSON.stringify(first.explanation)), readyMade);
    assert.equal(again.problem, undefined, name);
    assert.deepEqual(again.explanation, first.explanation, name);
  }
});

test("changing the words changes the film and saves it, and only that line needs reading out again", async (t) => {
  const home = house(mineA());
  for (const words of saysOf(home.film("0000000a"))) home.spoken.add(words);
  const root = await studio(t, home);
  await tap(root, "Example film", 100);
  await tap(root, "Pause");
  await change(root);
  await tap(root, "Step two");
  await retype(root, "  A lid   on a pot. ");
  await pass(900);
  assert.equal(home.film("0000000a").moments[1].say, "A lid on a pot.");
  assert.equal(text(root, "xp-caption"), "A lid on a pot.");
  await tap(root, "Step one");
  await tap(root, "Play");
  assert.deepEqual(voices(), ["Example film is a pot.", "Example film is done."]);
  assert.ok((await items(root)).includes("Have Jarvis read it"));
  await menu(root, "Have Jarvis read it");
  assert.equal(said(root), "Jarvis is reading it out: 1 to go");
});

test("words that can't be used say so, and what was typed stays there to put right", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  await retype(root, "A <b>pot</b>.");
  assert.match(String(text(root, "xp-problem")), /has '<' in it, which can't be used/);
  assert.equal(find(root, "xp-text").value, "A <b>pot</b>.");
  await pass(1000);
  assert.equal(home.count(/^PUT/), 0);
  await retype(root, "A pot.");
  assert.equal(text(root, "xp-problem"), null);
});

test("words typed and not finished with are kept when the box goes away under them, as the phone's Back does", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  const field = find(root, "xp-text");
  field.value = "Typed and left.";
  field.fire("input");
  await pass(10);
  await phoneBack();
  assert.equal(up(root, "xp-editor"), false);
  await pass(900);
  assert.equal(home.film("0000000a").moments[0].say, "Typed and left.");
});

test("a moment that's moved stays the open one, so it can be moved again, and undo and redo put it back and forth", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await tap(root, "Pause");
  await change(root);
  await tap(root, "Step three");
  const open = () => find(root, "xp-moment-now").all((/** @type {any} */ one) => one.localName === "b")[0].textContent;
  const now = () => names(root, "xp-moment-head");
  await tap(root, "Move it earlier");
  assert.deepEqual([open(), now()], ["Step three", ["Step one", "Step three", "Step two"]]);
  await tap(root, "Move it earlier");
  assert.deepEqual([open(), now()], ["Step three", ["Step three", "Step one", "Step two"]]);
  assert.equal(button(root, "Move it earlier").disabled, true);
  await tap(root, "Undo");
  assert.deepEqual([now(), text(root, "xp-news")], [["Step one", "Step three", "Step two"], "Undid: the order"]);
  await tap(root, "Undo");
  assert.deepEqual([now(), button(root, "Undo").disabled], [["Step one", "Step two", "Step three"], true]);
  await tap(root, "Redo");
  assert.deepEqual(now(), ["Step one", "Step three", "Step two"]);
  await tap(root, "Step one");
  await tap(root, "Move it later");
  await tap(root, "Move it later");
  assert.deepEqual([open(), now(), button(root, "Redo").disabled], ["Step one", ["Step three", "Step two", "Step one"], true]);
  await pass(900);
  assert.deepEqual(order(home.film("0000000a")), ["three", "two", "one"]);
});

test("a moment tapped is the one that opens, there and back again, with nothing changed in between", async (t) => {
  const root = await studio(t, house(mineA()));
  await tap(root, "Example film");
  await change(root);
  const open = () => find(root, "xp-moment-now").all((/** @type {any} */ one) => one.localName === "b")[0].textContent;
  for (const name of ["Step three", "Step one", "Step two", "Step one"]) {
    await tap(root, name);
    assert.equal(open(), name);
  }
});

test("how long, the look, a copy and taking one out all change the film, and seconds tapped one after another undo as one", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  const saved = async () => (await pass(900), home.film("0000000a").moments);
  await tap(root, "Example film");
  await change(root);
  await tap(root, "Step one");
  assert.equal(button(root, "Shorter").disabled, true, "it's already as short as its words");
  for (let k = 0; k < 3; k += 1) await tap(root, "Longer");
  const seconds = (await saved())[0].seconds;
  assert.ok(seconds >= 5, String(seconds));
  await tap(root, "Undo");
  assert.deepEqual([(await saved())[0].seconds, button(root, "Undo").disabled], [undefined, true]);
  await tap(root, "Make it technical");
  assert.equal((await saved())[0].look, "technical");
  await tap(root, "Copy");
  assert.deepEqual(order({ moments: await saved() }), ["one", "one-2", "two", "three"]);
  for (let k = 0; k < 3; k += 1) await tap(root, "Take out");
  assert.deepEqual(order({ moments: await saved() }), ["three"], "what's left is what's opened next");
  assert.equal(button(root, "Take out").disabled, true, "the last one has to stay");
});

test("turning the picture and saying See it from here keeps that view, once, and shows it settled", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  await tap(root, "Step two");
  assert.equal(button(root, "See it from here").disabled, true);
  const over = find(root, "xp-over");
  over.fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 100 });
  over.fire("pointermove", { pointerId: 1, clientX: 0, clientY: 150 });
  over.fire("pointerup", { pointerId: 1, clientX: 0, clientY: 150 });
  await pass(10);
  assert.deepEqual([Math.round(drawn.at(-1)?.orbit.yaw), Math.round(drawn.at(-1)?.orbit.pitch)], [38, 15]);
  await tap(root, "See it from here");
  assert.deepEqual(drawn.at(-1)?.orbit, { yaw: 0, pitch: 0, zoom: 1 }, "the turn is in the film now, so it isn't added again");
  const [, two] = home.film("0000000a").moments;
  assert.deepEqual(two.view.from, [-60, 25], "not saved yet");
  await pass(900);
  assert.deepEqual(home.film("0000000a").moments[1].view.from, [338, 40]);
  assert.equal(text(root, "xp-caption"), saysOf(home.film("0000000a"))[1], "still on that moment's settled picture");
  assert.equal(button(root, "See it from here").disabled, true);
});

test("its name is changed from the menu, and one that can't be used says so and stays there to put right", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await menu(root, "Its name");
  const write = async (/** @type {string} */ name) => {
    const field = find(root, "xp-input");
    field.value = name;
    field.fire("input");
    await pass(10);
    root.all((/** @type {any} */ one) => one.localName === "form")[0].fire("submit");
    await pass(10);
  };
  await write("Pot @ home");
  assert.match(String(text(root, "xp-problem")), /Its name has '@' in it/);
  await write("Pot at home");
  assert.deepEqual([up(root, "xp-sheet"), title(root)], [false, "Pot at home"]);
  await pass(900);
  assert.equal(home.films.get("0000000a").name, "Pot at home");
});

test("a change made on another screen first is said, and his can be kept as a new film", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  home.films.get("0000000a").rev = 7;
  await retype(root, "Mine.");
  await pass(900);
  assert.match(String(said(root)), /has changed since it was read/);
  await tap(root, "Save it as a new one");
  assert.deepEqual([said(root), home.films.size, home.film("0000000a").moments[0].say], ["Saved", 2, "Example film is a pot."]);
  assert.equal([...home.films.values()].at(-1).explanation.moments[0].say, "Mine.");
});

test("with the hub away a change isn't offered as a second film, it's saved when the hub's back", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  home.away = true;
  await retype(root, "While it was away.");
  await pass(900);
  assert.equal(said(root), "The hub can't be reached just now.");
  assert.equal(offers(root, "Save it as a new one"), false);
  home.away = false;
  await pass(2100);
  assert.deepEqual([said(root), home.film("0000000a").moments[0].say, home.films.size], ["Saved", "While it was away.", 1]);
});

test("going back straight after a change still saves it, and with the hub away it's saved later while the page is open", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  await retype(root, "First change.");
  await tap(root, "Back to all the films");
  assert.equal(home.film("0000000a").moments[0].say, "First change.");
  await tap(root, "Example film");
  await change(root);
  assert.equal(find(root, "xp-text").value, "First change.");
  home.away = true;
  await retype(root, "Second change.");
  await tap(root, "Back to all the films");
  assert.equal(screenEvents.fire("beforeunload"), true, "leaving the page now asks first");
  home.away = false;
  await pass(10_500);
  assert.equal(home.film("0000000a").moments[0].say, "Second change.");
  assert.equal(screenEvents.fire("beforeunload"), false);
});

test("binning one asks first, takes it off the hub and the shelf, and one that couldn't be binned stays open and goes on saving", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await menu(root, "Bin it");
  assert.match(root.textContent, /Bin 'Example film'\? A binned film can't be brought back\./);
  await tap(root, "Keep it");
  assert.equal(home.films.size, 1);
  home.away = true;
  await menu(root, "Bin it");
  await tap(root, "Bin it");
  assert.equal(text(root, "xp-problem"), "The hub can't be reached just now.");
  home.away = false;
  await tap(root, "Keep it");
  await change(root);
  await retype(root, "Still here.");
  await pass(900);
  assert.equal(home.film("0000000a").moments[0].say, "Still here.");
  await menu(root, "Bin it");
  await tap(root, "Bin it");
  assert.deepEqual([home.films.size, title(root), yours(root)], [0, "Explainers", []]);
  assert.equal(home.count(/^DELETE/), 2);
});

test("going back while a film's still being made ready leaves him on the shelf, and it doesn't open behind him", async (t) => {
  /** @type {() => void} */
  let go = () => {};
  const held = new Promise((done) => (go = () => done(undefined)));
  const root = await studio(t, house(), { maker: { draw: async (/** @type {any} */ design) => (await held, maker.draw(design)), run: maker.run } });
  await tap(root, "Locks");
  assert.deepEqual([title(root), text(root, "xp-loading")], ["How a lock knows its key", "Making the shapes."]);
  await phoneBack();
  assert.equal(title(root), "Explainers");
  go();
  await pass(200);
  assert.deepEqual([title(root), up(root, "xp-player"), past.at], ["Explainers", false, 0]);
});

test("the phone's Back closes one thing at a time, the newest first, and only then goes back to the workshop", async (t) => {
  const root = await studio(t, house(mineA()));
  await tap(root, "Example film");
  await change(root);
  await tap(root, "Full screen");
  assert.ok(up(root, "xp-wide"));
  await phoneBack();
  assert.deepEqual([up(root, "xp-wide"), up(root, "xp-editor")], [false, true]);
  await menu(root, "Its name");
  assert.ok(up(root, "xp-sheet"));
  await phoneBack();
  assert.deepEqual([up(root, "xp-sheet"), up(root, "xp-editor")], [false, true]);
  await openMenu(root);
  assert.ok(up(root, "xp-menu"));
  await phoneBack();
  assert.deepEqual([up(root, "xp-menu"), up(root, "xp-editor")], [false, true]);
  await tap(root, "Watch");
  await change(root);
  await phoneBack();
  assert.deepEqual([up(root, "xp-player"), title(root), past.at], [false, "Explainers", 0]);
  await phoneBack();
  assert.deepEqual(past.went, [-1]);
});

test("closing the video window gives the picture its size back", async (t) => {
  const root = await studio(t, house());
  await tap(root, "Locks", 100);
  await menu(root, "Save it as a video");
  assert.match(root.textContent, /Save it as a video/);
  sizes.push([1920, 944, 1]);
  await tap(root, "Close");
  assert.deepEqual(sizes.at(-1), [400, 200, 1]);
});

test("under the film it says what's made up and where the facts are from", async (t) => {
  const film = { ...lockFilm, notes: ["The pot is an example."], sources: [{ title: "Example source", url: "https://example.com/pots" }] };
  const root = await studio(t, house(), { get: async (/** @type {string} */ path) => (path.endsWith("kept.json") ? {} : film) });
  await tap(root, "Locks");
  assert.match(String(text(root, "xp-about")), /About Example lock\..*The pot is an example\..*Example source/);
  const link = root.all((/** @type {any} */ one) => one.localName === "a" && one.textContent === "Example source")[0];
  assert.deepEqual([link.attributes.href ?? link.href, link.attributes.rel ?? link.rel], ["https://example.com/pots", "noreferrer noopener"]);
});

test("a film's file can be copied out whole, to hand to Claude or paste back in, and a browser that won't says so", async (t) => {
  const root = await studio(t, house(mineA()));
  await tap(root, "Example film");
  /** @type {string[]} */
  const copied = [];
  const was = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  t.after(() => (was === undefined ? delete (/** @type {any} */ (globalThis).navigator) : Object.defineProperty(globalThis, "navigator", was)));
  const allow = (/** @type {boolean} */ yes) => Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: async (/** @type {string} */ words) => (yes ? void copied.push(words) : Promise.reject(new Error("no"))) } } });
  allow(true);
  await menu(root, "Copy its file");
  await pass(10);
  const again = readExplanation(JSON.parse(copied[0]));
  assert.equal(again.problem, undefined);
  assert.equal(again.explanation.name, "Example film");
  allow(false);
  await menu(root, "Copy its file");
  await pass(10);
  assert.match(String(root.textContent), /This browser wouldn't let it be copied/);
});

test("a new film the hub has no room for isn't lost: he can go back, bin another, and it's saved", async (t) => {
  const home = house(mineA());
  home.most = 1;
  const root = await studio(t, home);
  await makeOne(root);
  await tap(root, "Example pot", 1000);
  assert.match(String(said(root)), /At most 30/);
  await tap(root, "Back to all the films", 50);
  assert.match(String(text(root, "xp-problem")), /isn't saved yet.*At most 30.*as soon as there's room/);
  await tap(root, "Example film", 50);
  await menu(root, "Bin it");
  await tap(root, "Bin it", 50);
  await pass(10_100);
  assert.deepEqual([...home.films.values()].map((one) => one.name), ["Example pot"]);
  await pass(10_100);
  assert.equal(up(root, "xp-problem"), false, "and it stops saying that it isn't");
});

test("lines that arrive while a video is being made wait until its window closes, so the film being drawn doesn't change under it", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film", 50);
  await menu(root, "Have Jarvis read it");
  await menu(root, "Save it as a video");
  for (const words of saysOf(home.film("0000000a"))) home.spoken.add(words);
  await pass(9000);
  assert.equal(offers(root, "Turn Jarvis's voice off"), false);
  await tap(root, "Close", 20);
  assert.equal(offers(root, "Turn Jarvis's voice off"), true);
});

test("while he's reading, changes don't start more and more asking: it's one question every four seconds, and each clip is fetched once", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film", 50);
  await menu(root, "Have Jarvis read it");
  await change(root);
  for (let turn = 0; turn < 6; turn += 1) {
    await tap(root, "Longer", 1000);
  }
  const before = home.count(/^GET \/api\/explainer\/voice\//);
  await pass(20_000);
  assert.ok(home.count(/^GET \/api\/explainer\/voice\//) - before <= 6, `${home.count(/^GET \/api\/explainer\/voice\//) - before} in twenty seconds`);
  for (const words of saysOf(home.film("0000000a"))) home.spoken.add(words);
  await pass(9000);
  assert.equal(home.count(/^GET \/api\/explainer\/clips\//), 3);
});

test("a line he can't make leaves the others to be heard", async (t) => {
  const home = house(mineA());
  const [one, two] = saysOf(home.film("0000000a"));
  for (const words of [one, two]) home.spoken.add(words);
  const root = await studio(t, home);
  await tap(root, "Example film", 100);
  assert.ok(offers(root, "Turn Jarvis's voice off"));
  assert.equal(home.count(/clips/), 2);
});

test("going back while a copy is being fetched means no copy", async (t) => {
  const home = house();
  /** @type {(() => void)[]} */
  const held = [];
  let slow = false;
  const root = await studio(t, home, { get: async (/** @type {string} */ path) => {
    if (slow) await new Promise((done) => held.push(() => done(undefined)));
    return getFilm(path);
  } });
  await tap(root, "Locks", 50);
  slow = true;
  await change(root);
  await tap(root, "Make a copy to change");
  await tap(root, "Back to all the films", 20);
  slow = false;
  for (const release of held) release();
  await pass(500);
  assert.deepEqual([find(root, "xp-player"), home.films.size], [null, 0]);
});

test("leaving a film while its shapes are still being made stops the making, so the next one doesn't wait behind it", async (t) => {
  let stopped = 0;
  const root = await studio(t, house(), { maker: { draw: () => new Promise(() => {}), run: maker.run, stop: () => (stopped += 1) } });
  await tap(root, "Locks", 50);
  await tap(root, "Back to all the films", 20);
  assert.equal(stopped, 1);
});

test("a copy of a film that took a long time to work out uses the ready-made one's, and isn't worked out on the phone", async (t) => {
  const moving = { ...pot, joints: [{ id: "lift", part: "lid", on: "base", kind: "slide", at: [0, 0, 0], axis: "z", min: null, max: null, spring: "none", free: false }], drive: [{ joint: "lift", by: "hand", from: 0, to: 20, rpm: 10 }] };
  const film = { ...lockFilm, from: { design: moving }, runs: [{ name: "open", fine: 4 }], moments: lockFilm.moments.map((/** @type {any} */ one, /** @type {number} */ at) => (at === 1 ? { ...one, run: { name: "open", to: 1 } } : one)) };
  /** @type {any[]} */
  const ran = [];
  const own = { draw: maker.draw, run: async (/** @type {any} */ design, /** @type {number} */ fine) => (ran.push(fine), maker.run(design)) };
  const kept = packed(readExplanation(film).design, { joints: ["lift"], progress: [0, 1], frames: [[0], [20]], stop: null }, 4);
  const get = async (/** @type {string} */ path) => (path === "explainer/lock.json" ? film : path === "explainer/lock.kept.json" ? { runs: { open: kept } } : Promise.reject(new Error("404")));
  await tap(await studio(t, house({ "0000000a": { ...film, name: "Example copy" } }), { maker: own, get }), "Example copy", 100);
  assert.deepEqual(ran, []);
  const other = { ...film, name: "Example other", from: { design: { ...moving, drive: [{ ...moving.drive[0], to: 25 }] } } };
  await tap(await studio(t, house({ "0000000a": other }), { maker: own, get }), "Example other", 100);
  assert.deepEqual(ran, [4], "another design is worked out here, as finely as its file asks");
});

test("one of his films is worked out once on a device, and the next time it's opened its moves are the ones kept there", async (t) => {
  const moving = { ...pot, joints: [{ id: "lift", part: "lid", on: "base", kind: "slide", at: [0, 0, 0], axis: "z", min: null, max: null, spring: "none", free: false }], drive: [{ joint: "lift", by: "hand", from: 0, to: 20, rpm: 10 }] };
  const film = { ...lockFilm, name: "Example mine", from: { design: moving }, runs: [{ name: "open" }], moments: lockFilm.moments.map((/** @type {any} */ one, /** @type {number} */ at) => (at === 1 ? { ...one, run: { name: "open", to: 1 } } : one)) };
  let ran = 0;
  const own = { draw: maker.draw, run: async (/** @type {any} */ design) => ((ran += 1), maker.run(design)) };
  /** @type {any[]} */
  const held = [];
  const moves = { find: async () => held[0] ?? null, keep: async (/** @type {any} */ _, /** @type {any} */ worked) => void held.push(worked) };
  for (const time of ["first", "second"]) {
    const root = await studio(t, house({ "0000000a": film }), { maker: own, moves });
    await tap(root, "Example mine", 100);
    assert.ok(up(root, "stu-title-button"), time);
    assert.deepEqual([ran, held.length], [1, 1], time);
  }
});

test("a copy of a ready-made film is as long as the film it came from, before Jarvis has read either", async (t) => {
  const kept = { voice: { one: 11, two: 13, three: 12 } };
  const root = await studio(t, house(), { get: async (/** @type {string} */ path) => (path.endsWith("kept.json") ? kept : getFilm(path)) });
  await tap(root, "Locks", 50);
  const long = () => /of (\d+:\d\d)/.exec(root.textContent)?.[1];
  const before = long();
  assert.equal(before, "0:38");
  await change(root);
  await tap(root, "Make a copy to change");
  await pass(100);
  assert.ok(offers(root, "Undo"));
  await tap(root, "Watch");
  assert.equal(long(), before);
});

const desk = () => ({ jarvis: true, able: true, today: 1, most: 3, usd: 3, usual: { new: { usd: 1.5, minutes: 8 }, change: { usd: 0.45, minutes: 4 } }, work: /** @type {any} */ (null), last: /** @type {any} */ (null) });
const asks = (/** @type {any} */ more = {}) => Object.assign(house(mineA()), { desk: { ...desk(), ...more } });
const filmsLook = /^GET \/api\/explainer\/films$/;
/** @param {any} root @param {string} words */
async function typeAsk(root, words) {
  const box = root.all((/** @type {any} */ one) => classed("xp-ask")(one)).at(-1);
  const field = box.all((/** @type {any} */ one) => one.localName === "input")[0];
  field.value = words;
  field.fire("input");
  await pass(10);
}
/** @param {any} root @param {string} words */
async function askFor(root, words) {
  await typeAsk(root, words);
  root.all(classed("xp-ask-form")).at(-1).fire("submit");
  await pass(10);
}

test("with asking for a film switched off there's no trace of it, and the hub's asked about it once", async (t) => {
  const home = house(mineA());
  const root = await studio(t, home);
  await pass(30_000, 500);
  assert.deepEqual([up(root, "xp-ask"), /Jarvis/.test(root.textContent), home.count(filmsLook)], [false, false, 1]);
});

test("the box says what a film costs, how long it takes and how many are left before it's asked, and sends his words once", async (t) => {
  const home = asks();
  const root = await studio(t, home);
  await makeOne(root);
  assert.equal(text(root, "xp-hint"), "About $1.50 and 8 minutes each, $3 at the very most. 2 of 3 left today.");
  assert.equal(button(root, "Ask Jarvis").disabled, true, "nothing to ask for yet");
  await askFor(root, " a ");
  assert.equal(home.bodies.length, 0, "one letter isn't a thing");
  await askFor(root, "  how a door handle works ");
  assert.deepEqual(home.bodies, [{ what: "new", ask: "how a door handle works", film: null }]);
  assert.deepEqual([up(root, "xp-ask-form"), offers(root, "Stop")], [false, true], "and the box becomes the one row");
  assert.match(root.textContent, /A film: 'how a door handle works'/);
});

test("while it's being made the row says where it's got to in plain words, every four seconds, and not at all while the page is hidden", async (t) => {
  const home = asks();
  const root = await studio(t, home);
  await makeOne(root);
  await askFor(root, "how a door handle works");
  const row = () => root.all(classed("xp-ask-doing"))[0].children[1].textContent;
  assert.equal(row(), "Waiting for Jarvis to pick it up.");
  home.desk.jarvis = false;
  await pass(4100);
  assert.equal(row(), "Waiting for Jarvis, who isn't running just now.");
  home.desk.jarvis = true;
  for (const [state, go, words] of [["looking up", 1, "Looking up how it really works."], ["drawing", 1, "Drawing it."], ["checking", 1, "Checking that it moves the way it should."], ["looking at it", 2, "Looking at pictures of it, to see if it's clear. This is go 2."], ["mending", 3, "Putting right what was wrong with it. This is go 3."]]) {
    Object.assign(home.desk.work, { state, go });
    await pass(4100);
    assert.equal(row(), words);
  }
  page.visibilityState = "hidden";
  const before = home.asked.length;
  await pass(60_000, 500);
  assert.equal(home.asked.length, before);
  page.visibilityState = "visible";
  const shown = home.count(filmsLook);
  await pass(20_000, 500);
  assert.ok(home.count(filmsLook) - shown >= 6);
  await tap(root, "Stop");
  assert.deepEqual([home.count(/^DELETE \/api\/explainer\/films$/), text(root, "xp-ask-said")], [1, "You stopped that one, so nothing was saved."]);
  const over = home.count(filmsLook);
  await pass(20_000, 500);
  assert.equal(home.count(filmsLook) - over, 2, "and it's back to every ten seconds");
});

test("when it's done the row and the front door say so, and the film's there marked as new until it's opened", async (t) => {
  const home = asks();
  const root = await studio(t, home);
  await makeOne(root);
  await askFor(root, "how a door handle works");
  home.films.set("0000000c", { id: "0000000c", name: "Door handle", rev: 1, changed: "2026-12-29T10:00:00.000Z", explanation: filmOf("Door handle") });
  home.his.set("0000000c", false);
  home.ends("made", "Your film about how a door handle works is ready, in Explainers.", "0000000c");
  await pass(4100);
  assert.equal(text(root, "xp-ask-good"), "Your film about how a door handle works is ready, in Explainers.");
  await tap(root, "Back to all the films");
  assert.deepEqual([yours(root), text(root, "stu-note")], [["Door handle", "Example film"], "Your film about how a door handle works is ready, in Explainers."], "the newest first");
  const fresh = () => find(root, "stu-yours").all(classed("stu-card")).map((/** @type {any} */ one) => up(one, "xp-new"));
  assert.deepEqual(fresh(), [true, false]);
  await makeOne(root);
  await tap(root, "Watch it", 300);
  assert.equal(title(root), "Door handle");
  assert.match(String(text(root, "xp-about")), /Jarvis made this film\./);
  await tap(root, "Back to all the films");
  assert.deepEqual([fresh(), up(root, "stu-note")], [[false, false], false]);
  await makeOne(root);
  assert.deepEqual([up(root, "xp-ask-good"), up(root, "xp-ask-form")], [false, true]);
});

test("one that failed says so in the hub's own words until the next ask", async (t) => {
  const home = asks();
  const root = await studio(t, home);
  await makeOne(root);
  await askFor(root, "how a door handle works");
  home.ends("not-good", "None of the goes came out right, so nothing was saved.");
  await pass(4100);
  await pass(30_000, 500);
  assert.equal(text(root, "xp-ask-bad"), "None of the goes came out right, so nothing was saved.");
  await askFor(root, "how a stapler works");
  assert.equal(up(root, "xp-ask-bad"), false);
  assert.equal(home.bodies.length, 2);
});

test("with today's used up, Jarvis not running or nothing for him to check one with, it says so before it's asked, and the button's off", async (t) => {
  for (const [more, words] of [[{ today: 3 }, "Today's 3 are used up. You can ask again tomorrow."], [{ jarvis: false }, "Jarvis isn't running, so there's nobody to make one just now."], [{ able: false }, "Jarvis hasn't got what he checks a film with. Restart him: home-hub-jarvis restart. If it still says this, build the pages first: bash host/hub-build.sh."]]) {
    const home = asks(more);
    const root = await studio(t, home);
    await makeOne(root);
    await askFor(root, "how a door handle works");
    assert.deepEqual([text(root, "xp-hint"), button(root, "Ask Jarvis").disabled, home.bodies.length], [words, true, 0]);
  }
});

test("an ask the hub won't take says why and keeps what was typed", async (t) => {
  const home = asks();
  home.refuses = "There are 30 films already: bin one first.";
  const root = await studio(t, home);
  await makeOne(root);
  await askFor(root, "how a door handle works");
  assert.equal(text(root, "xp-problem"), "There are 30 films already: bin one first.");
  assert.equal(root.all(classed("xp-ask"))[0].all((/** @type {any} */ one) => one.localName === "input")[0].value, "how a door handle works");
  home.refuses = null;
  root.all(classed("xp-ask-form"))[0].fire("submit");
  await pass(10);
  assert.deepEqual([up(root, "xp-problem"), offers(root, "Stop")], [false, true]);
});

test("a film he made isn't asked to be read out until it's been on the screen and the hub's been told, and then it plays like any other", async (t) => {
  const home = asks();
  home.his.set("0000000a", false);
  for (const words of saysOf(home.film("0000000a"))) home.spoken.add(words);
  const root = await studio(t, home);
  const slow = home.hold(/^GET \/api\/explainer\/0000000a$/);
  await tap(root, "Example film", 500);
  assert.equal(home.count(/opened$/), 0, "fetching it isn't watching it");
  const told = home.hold(/opened$/);
  slow();
  await pass(500);
  assert.equal(title(root), "Example film");
  assert.ok(drawn.length > 0);
  assert.deepEqual([home.count(/^POST \/api\/explainer\/0000000a\/opened$/), home.count(/voice\/0000000a$/)], [1, 0]);
  told();
  await pass(500);
  assert.equal(home.count(/voice\/0000000a$/), 1);
  assert.ok(voices().length > 0);
  await pass(20_000, 500);
  assert.equal(home.count(/opened$/), 1, "once");
  assert.deepEqual(await items(root), ["New film", "Its name", "Ask Jarvis to change it", "Save it as a video", "Copy its file", "Bin it"]);
});

test("a film opened behind a locked phone counts as watched when it's looked at, and one the hub couldn't be told about is told again", async (t) => {
  const home = asks();
  home.his.set("0000000a", false);
  const root = await studio(t, home);
  page.visibilityState = "hidden";
  await tap(root, "Example film", 20_000);
  assert.equal(home.count(/opened$/), 0);
  home.away = true;
  page.visibilityState = "visible";
  page.fire("visibilitychange");
  await pass(100);
  assert.deepEqual([home.count(/opened$/), home.count(/voice/)], [1, 0]);
  home.away = false;
  await pass(10_100, 500);
  assert.deepEqual([home.count(/opened$/), home.count(/voice\/0000000a$/) > 0, home.his.get("0000000a")], [2, true, true]);
  const own = asks();
  const other = await studio(t, own);
  await tap(other, "Example film", 100);
  assert.deepEqual([own.count(/voice\/0000000a$/), own.count(/opened$/)], [1, 1], "his own film is read out straight away, and the hub still knows it was the last one opened");
});

test("a film he made that's opened from a link is found out about before its voice is asked for", async (t) => {
  const home = asks();
  home.his.set("0000000a", false);
  const slow = home.hold(/^GET \/api\/explainer$/);
  const root = await studio(t, home, { open: "0000000a" });
  await pass(500);
  assert.equal(home.count(/voice|opened/), 0);
  slow();
  await pass(500);
  assert.equal(title(root), "Example film");
  assert.equal(home.count(/voice\/0000000a$/), 1);
  assert.ok(home.asked.findIndex((/** @type {string} */ line) => line.includes("/voice/")) > home.asked.findIndex((/** @type {string} */ line) => line.endsWith("/opened")));
});

test("guests and a lockdown take all of it off the page, and the answer to an ask that was on its way brings nothing back", async (t) => {
  for (const shut of ["guest", "locked"]) {
    const home = asks();
    const root = await studio(t, home);
    const slow = home.hold(/^POST \/api\/explainer\/films$/);
    home.refuses = "Something about door handles.";
    await makeOne(root);
    await askFor(root, "how a door handle works");
    home[shut] = true;
    await pass(10_000, 500);
    assert.deepEqual([up(root, "xp-ask"), /handle|Jarvis/.test(root.textContent)], [false, false], shut);
    const before = home.count(filmsLook);
    slow();
    await pass(100);
    assert.doesNotMatch(root.textContent, /handle|Jarvis/);
    await pass(20_000, 500);
    assert.equal(home.count(filmsLook), before, "and nothing's asked about it");
    home[shut] = false;
    home.refuses = null;
    await pass(10_100, 500);
    assert.deepEqual([up(root, "xp-ask"), /handle/.test(root.textContent)], [true, false]);
    await askFor(root, "how a door handle works");
    assert.match(root.textContent, /handle/);
    home[shut] = true;
    await pass(4100, 500);
    assert.doesNotMatch(root.textContent, /handle/, "a film being made goes within four seconds");
    const late = asks({ work: { work: "a".repeat(16), what: "new", ask: "how a door handle works", state: "drawing", go: 1, since: "2026-12-28T10:00:00.000Z" } });
    const again = await studio(t, late);
    await makeOne(again);
    const old = late.hold(filmsLook);
    await pass(4100);
    late.gates.length = 0;
    late[shut] = true;
    late.hold(filmsLook);
    await pass(10_000, 500);
    late.gates.length = 0;
    const looks = late.count(filmsLook);
    old();
    await pass(20_000, 500);
    assert.deepEqual([up(again, "xp-ask"), late.count(filmsLook)], [false, looks], "nor does an answer about one that was on its way");
  }
});

test("a saved film can be handed to Jarvis to change: he's sent what to change and that film, it's left alone, and the new one opens from there", async (t) => {
  const home = asks();
  const root = await studio(t, home);
  await tap(root, "Example film");
  const before = JSON.stringify(home.film("0000000a"));
  const focus = t.mock.method(Thing.prototype, "focus");
  await menu(root, "Ask Jarvis to change it");
  assert.ok(focus.mock.calls.some((one) => /** @type {any} */ (one.this).localName === "input"), "ready to type in");
  assert.match(String(text(root, "xp-sheet-body")), /makes a new film with your change in it and leaves this one alone/);
  assert.equal(text(root, "xp-hint"), "About $0.45 and 4 minutes each, $3 at the very most. 2 of 3 left today.");
  await askFor(root, "make it slower");
  assert.deepEqual(home.bodies, [{ what: "change", ask: "make it slower", film: "0000000a" }]);
  assert.match(String(text(root, "xp-ask-doing")), /^A change: 'make it slower'Waiting for Jarvis to pick it up\..*about 4 minutes\.$/);
  home.films.set("0000000c", { id: "0000000c", name: "Slower film", rev: 1, changed: "2026-12-29T10:00:00.000Z", explanation: filmOf("Slower film") });
  home.his.set("0000000c", false);
  home.ends("made", "Your new one is ready, in Explainers.", "0000000c");
  await pass(4100);
  await tap(root, "Watch it", 300);
  assert.deepEqual([title(root), up(root, "xp-sheet"), JSON.stringify(home.film("0000000a"))], ["Slower film", false, before]);
});

test("his own changes are saved before Jarvis is asked for more, and if they can't be he isn't asked", async (t) => {
  const home = asks();
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  await retype(root, "Said by hand.");
  home.asked.length = 0;
  await menu(root, "Ask Jarvis to change it");
  await askFor(root, "make it slower");
  const sent = home.asked.filter((/** @type {string} */ line) => /^(PUT|POST)/.test(line));
  assert.deepEqual(sent, ["PUT /api/explainer/0000000a", "POST /api/explainer/films"]);
  assert.equal(home.film("0000000a").moments[0].say, "Said by hand.");
  const other = asks();
  const stuck = await studio(t, other);
  await tap(stuck, "Example film");
  await change(stuck);
  other.films.get("0000000a").rev = 9;
  await retype(stuck, "Said by hand.");
  await menu(stuck, "Ask Jarvis to change it");
  await askFor(stuck, "make it slower");
  assert.match(String(text(find(stuck, "xp-sheet"), "xp-problem")), /^Your own changes to this film aren't saved yet, so he wasn't asked\. /);
  assert.equal(other.bodies.length, 0);
});

test("changing one is offered only for a saved film, and only when asking for films is switched on", async (t) => {
  const offered = async (/** @type {any} */ home, /** @type {string} */ film) => {
    const root = await studio(t, home);
    await tap(root, film);
    return (await items(root)).includes("Ask Jarvis to change it");
  };
  assert.deepEqual([await offered(asks(), "Example film"), await offered(asks(), "Locks"), await offered(house(mineA()), "Example film")], [true, false, false]);
});

test("the window for changing one goes when guests arrive, and an ask that was still saving his changes isn't sent", async (t) => {
  const home = asks();
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  await retype(root, "Said by hand.");
  const slow = home.hold(/^PUT/);
  await menu(root, "Ask Jarvis to change it");
  await askFor(root, "make it slower");
  home.guest = true;
  await pass(10_000, 500);
  assert.deepEqual([up(root, "xp-sheet"), /slower|Example/.test(root.textContent)], [false, false]);
  slow();
  await pass(500);
  assert.deepEqual([home.count(/^POST \/api\/explainer\/films$/), /slower|Example/.test(root.textContent)], [0, false]);
});

test("leaving a film for another while his changes are still being saved asks about the one he was on", async (t) => {
  const home = Object.assign(house({ ...mineA(), "0000000b": filmOf("Other film") }), { desk: desk() });
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  await retype(root, "Said by hand.");
  const slow = home.hold(/^PUT/);
  await menu(root, "Ask Jarvis to change it");
  await askFor(root, "make it slower");
  await phoneBack();
  await tap(root, "Back to all the films");
  home.gates.length = 0;
  await tap(root, "Other film");
  slow();
  await pass(500);
  assert.deepEqual(home.bodies, [{ what: "change", ask: "make it slower", film: "0000000a" }]);
});

test("a hub that doesn't say whether he can check a film counts as one where he can", async (t) => {
  const home = asks();
  delete home.desk.able;
  const root = await studio(t, home);
  await makeOne(root);
  await askFor(root, "how a door handle works");
  assert.equal(home.bodies.length, 1);
});

test("when the hub can't read which films Jarvis made, its whole sentence is where the box was, and the box is back once that's put right", async (t) => {
  const words = `The hub can't read which films Jarvis made, so this waits. ${"Put the file back from the newest backup. ".repeat(10)}`.trim().slice(0, -1);
  assert.ok(words.length > 400 && words.length < 500);
  const home = asks();
  home.damaged = words;
  const root = await studio(t, home);
  assert.deepEqual(yours(root), ["Example film"]);
  await makeOne(root);
  assert.deepEqual([text(root, "xp-problem"), up(root, "xp-ask")], [`${words}.`, false]);
  home.damaged = null;
  await pass(10_000, 500);
  assert.deepEqual([up(root, "xp-problem"), up(root, "xp-ask-form")], [false, true]);
  await tap(root, "Back to all the films");
  await tap(root, "Example film");
  await menu(root, "Ask Jarvis to change it");
  home.damaged = words;
  await askFor(root, "make it slower");
  assert.equal(text(find(root, "xp-sheet"), "xp-problem"), `${words}.`, "and it's said in the window he asked from");
  home.guest = true;
  await pass(10_000, 500);
  assert.deepEqual([up(root, "xp-sheet"), root.textContent.includes("can't read which films")], [false, false]);
  home.guest = false;
  await pass(10_000, 500);
  await makeOne(root);
  assert.equal(text(root, "xp-problem"), `${words}.`);
  home.locked = true;
  await pass(10_000, 500);
  assert.equal(root.textContent.includes("can't read which films"), false, "nor in a lockdown");
});

test("the window for changing one that went away with the rest doesn't come back by itself", async (t) => {
  const home = asks();
  const root = await studio(t, home);
  await tap(root, "Example film");
  await menu(root, "Ask Jarvis to change it");
  const { usual } = home.desk;
  home.desk.usual = null;
  await pass(10_000, 500);
  assert.equal(up(root, "xp-sheet"), false);
  home.desk.usual = usual;
  await pass(10_000, 500);
  assert.deepEqual([up(root, "xp-sheet"), title(root)], [false, "Example film"]);
});

test("inside, the three tabs share one film: the picture is never made again, it stays where it was, and Watch comes back to it", async (t) => {
  let made = 0;
  const root = await studio(t, house(mineA()), { makeScreen: () => ((made += 1), makeScreen()) });
  await tap(root, "Example film", 300);
  const canvas = find(root, "xp-canvas");
  const tabOn = () => root.all((/** @type {any} */ one) => one.attributes["aria-selected"] === "true")[0].textContent;
  assert.deepEqual([tabOn(), offers(root, "Where in the film"), up(root, "xp-scrub")], ["Watch", false, true]);
  await tap(root, "Next step");
  await tap(root, "How it works");
  assert.deepEqual([tabOn(), offers(root, "Play this step"), text(root, "stu-grip-words")], ["How it works", true, "2 of 3: Step two"]);
  await change(root);
  assert.deepEqual([tabOn(), up(root, "xp-editor"), up(root, "xp-scrub")], ["Make one", true, false]);
  await tap(root, "Watch");
  assert.deepEqual([find(root, "xp-canvas") === canvas, made, text(root, "stu-grip-words")], [true, 1, "Step two"]);
  await tap(root, "How it works");
  await openMenu(root);
  await tap(root, "Back to all the films");
  await tap(root, "Example film");
  assert.equal(tabOn(), "Watch", "a film picked at the door is one to watch");
});

test("a film picked from the menu keeps the tab he was on", async (t) => {
  const root = await studio(t, house({ ...mineA(), "0000000b": filmOf("Other film") }));
  await tap(root, "Example film");
  await tap(root, "How it works");
  await openMenu(root);
  const other = find(root, "stu-title-menu").all(classed("stu-card")).find((/** @type {any} */ one) => one.textContent.includes("Other film"));
  other.fire("click");
  await pass(50);
  assert.deepEqual([title(root), offers(root, "Play this step"), offers(root, "Pause")], ["Other film", true, false], "and nothing plays by itself there");
});

test("How it works plays one step and stops there, and the bar moves that step by hand without playing or moving on", async (t) => {
  const root = await studio(t, house(mineA()));
  await tap(root, "Example film");
  await tap(root, "How it works");
  await tap(root, "Next step");
  await tap(root, "Play this step", 300);
  assert.ok(offers(root, "Pause"));
  await pass(30_000);
  assert.deepEqual([offers(root, "Play this step"), text(root, "stu-grip-words")], [true, "2 of 3: Step two"], "it stops at the end of the step");
  const settled = drawn.at(-1)?.t ?? 0;
  const bar = find(root, "xp-scrub");
  const inputs = (/** @type {number} */ value) => ((bar.value = value), bar.fire("input"), pass(10));
  await inputs(0);
  const from = drawn.at(-1)?.t ?? 0;
  assert.ok(from < settled);
  await inputs(1.5);
  assert.equal(Math.round(((drawn.at(-1)?.t ?? 0) - from) * 100) / 100, 1.5);
  await inputs(1000);
  assert.deepEqual([text(root, "stu-grip-words"), offers(root, "Play this step")], ["2 of 3: Step two", true]);
});

test("the parts under How it works go to the step that shows them, and one no step picks out is only named", async (t) => {
  const root = await studio(t, house(mineA()));
  await tap(root, "Example film");
  await tap(root, "How it works");
  const parts = root.all(classed("xp-row-button"));
  assert.equal(parts.length, 1, "only the lid is ever lit");
  assert.match(String(text(root, "xp-about")), /Also in the picture/);
  parts[0].fire("click");
  await pass(10);
  assert.deepEqual([text(root, "stu-grip-words"), root.all(classed("xp-row-button"))[0].attributes["aria-current"]], ["2 of 3: Step two", "true"]);
});

test("the front door carries on with the film he left, from where he left it, and with nothing left yet it's his newest", async (t) => {
  const home = house({ ...mineA(), "0000000b": filmOf("Other film") });
  home.films.get("0000000b").changed = "2026-12-29T10:00:00.000Z";
  const root = await studio(t, home);
  assert.equal(text(root, "stu-last-name"), "Other film");
  await tap(root, "Example film", 50);
  await tap(root, "Next step", 1000);
  await tap(root, "Back to all the films");
  assert.equal(text(root, "stu-last-name"), "Example film");
  drawn.length = 0;
  await tap(root, "Carry on with Example film", 100);
  assert.deepEqual([text(root, "stu-grip-words"), offers(root, "Pause")], ["Step two", true]);
  assert.ok((drawn[0]?.t ?? 0) > 1);
  await tap(root, "Back to all the films");
  home.guest = true;
  await pass(10_000, 500);
  assert.deepEqual([up(root, "stu-last"), /Example|Other/.test(root.textContent)], [false, false]);
  home.guest = false;
  await pass(10_000, 500);
  assert.equal(text(root, "stu-last-name"), "Other film", "where he was isn't kept past guests");
});

test("an address that names a tab or a film starts inside, and any other starts at the front door", async (t) => {
  assert.ok(up(await studio(t, house()), "stu-door"));
  const make = await studio(t, house(), { start: { inside: true, tab: "make", moved: false } });
  assert.deepEqual([up(make, "stu-door"), title(make), up(make, "xp-row-button")], [false, "New film", true]);
  const none = await studio(t, house(mineA()), { start: { inside: true, tab: "watch", moved: false } });
  assert.match(String(text(none, "xp-about")), /Pick a film/);
  await tap(none, "Example film", 100);
  assert.ok(offers(none, "Pause"));
});

test("the door and the menu ask for pictures of his films, never with guests here, and they stop once a film is on", async (t) => {
  /** @type {string[]} */
  const asked = [];
  let stops = 0;
  const pictures = { read: async (/** @type {string} */ id) => (asked.push(id), null), draw: async () => null, stop: () => void (stops += 1) };
  const home = house(mineA());
  const root = await studio(t, home, { pictures });
  assert.deepEqual([...new Set(asked)], ["0000000a"]);
  await tap(root, "Example film", 100);
  assert.equal(stops, 1);
  const guests = house(mineA());
  guests.guest = true;
  asked.length = 0;
  await studio(t, guests, { pictures });
  assert.deepEqual(asked, []);
});

test("a film's picture is its own first look, drawn without working out how it moves", async () => {
  /** @type {any[]} */
  const loads = [];
  let ran = 0;
  let closed = 0;
  let halted = 0;
  const film = { ...filmOf("Example film"), runs: [], stage: "none" };
  const pictures = createPictures({
    hub: { get: async (/** @type {string} */ id) => (id === "0000000a" ? { ok: true, value: { id, name: "Example film", rev: 1, explanation: film } } : { ok: false, why: "gone", words: "Gone." }) },
    pieces: async () => ({ failed: "not read", says: "No." }),
    makeMaker: () => ({ draw: maker.draw, run: async () => ((ran += 1), { kind: "failed", words: "No." }), stop: () => void (halted += 1) }),
    makeScreen: () => ({ load: (/** @type {any} */ next) => loads.push(next), size() {}, draw() {}, lost: () => false, close: () => void (closed += 1) }),
  });
  const here = new AbortController();
  /** @type {any[]} */
  const copied = [];
  const room = { wide: 320, tall: 240, signal: here.signal, canvas: () => ({ width: 320, height: 240, getContext: () => ({ drawImage: (/** @type {any} */ ...what) => copied.push(what) }) }) };
  const read = await pictures.read("0000000a", here.signal);
  assert.equal(read.explanation.moments.length, 1);
  assert.ok(await pictures.draw(read, room));
  assert.deepEqual([loads.length, copied.length, ran], [1, 1, 0]);
  assert.equal(await pictures.read("0000000f", here.signal), null);
  here.abort();
  assert.equal(await pictures.draw(read, room), null, "one that's called off isn't drawn");
  pictures.stop();
  assert.deepEqual([closed, halted], [1, 1]);
});

const slide = async (/** @type {any} */ root, /** @type {number} */ value) => {
  const bar = find(root, "xp-scrub");
  bar.value = value;
  bar.fire("input");
  await pass(10);
};
const lately = () => drawn.at(-1)?.t ?? 0;

test("the bar under How it works always says where the picture is: after a part's tapped, and when the voice joins in", async (t) => {
  const home = house();
  const slow = home.hold(/voice\/lock/);
  for (const words of saysOf(lockFilm)) home.spoken.add(words);
  const root = await studio(t, home);
  await tap(root, "Locks", 6200);
  await tap(root, "How it works");
  await tap(root, "Next step");
  const bar = () => Number(find(root, "xp-scrub").value);
  const settled = bar();
  const from = lately() - settled;
  await slide(root, 0.4);
  assert.equal(Math.round((lately() - from) * 100) / 100, 0.4);
  root.all(classed("xp-row-button"))[0].fire("click");
  await pass(400);
  assert.equal(text(root, "stu-grip-words"), "2 of 3: Step two");
  assert.deepEqual([bar(), Math.round((lately() - from) * 100) / 100], [settled, Math.round(settled * 100) / 100]);
  await slide(root, 0.4);
  slow();
  await pass(600);
  assert.ok(Math.abs(bar() - 0.4) < 0.01, `still where his hand left it, not ${bar()}`);
});

test("a step moved by hand is where the film is when he turns to Watch, and Play carries on from there", async (t) => {
  const root = await studio(t, house(mineA()));
  await tap(root, "Example film");
  await tap(root, "How it works");
  await tap(root, "Next step");
  await slide(root, 1);
  const at = lately();
  await tap(root, "Watch");
  assert.ok(Math.abs(Number(find(root, "xp-scrub").value) - at) < 0.01);
  drawn.length = 0;
  await tap(root, "Play", 60);
  assert.ok((drawn[0]?.t ?? 0) >= at - 0.01);
});

test("full screen from How it works still works one step, with the bar for that step", async (t) => {
  const root = await studio(t, house(mineA()));
  await tap(root, "Example film");
  await tap(root, "How it works");
  await tap(root, "Full screen");
  assert.ok(offers(root, "Play this step"));
  assert.equal(find(root, "xp-scrub").attributes["aria-label"], "Move this step by hand");
  const bar = Object.assign(find(root, "xp-scrub"), { tagName: "INPUT" });
  let passed = 0;
  const event = { key: "ArrowRight", target: bar, stopPropagation: () => (passed += 1) };
  root.all(classed("xp-controls"))[0].fire("keydown", event);
  assert.equal(passed, 1, "and the arrow keys move the bar he's on, not the film");
});

test("with no 3D to draw, the parts and the steps to change still answer a tap", async (t) => {
  const root = await studio(t, house(mineA()), { makeScreen: () => null });
  await tap(root, "Example film");
  await tap(root, "How it works");
  assert.doesNotMatch(String(text(root, "xp-about")), /Slide the bar/);
  root.all(classed("xp-row-button"))[0].fire("click");
  await pass(10);
  assert.equal(text(root, "stu-grip-words"), "2 of 3: Step two");
  await change(root);
  root.all(classed("xp-moment-head"))[2].fire("click");
  await pass(10);
  assert.equal(root.all(classed("xp-moment-head"))[2].attributes["aria-expanded"], "true");
});

test("with movement turned down, turning to Watch puts the picture straight at once", async (t) => {
  still = true;
  const root = await studio(t, house(mineA()));
  await tap(root, "Example film");
  await tap(root, "How it works");
  const over = find(root, "xp-over");
  over.fire("wheel", { deltaY: 300 });
  await pass(10);
  assert.ok(offers(root, "Straighten"));
  await tap(root, "Watch");
  assert.equal(frames.size, 0);
  assert.equal(drawn.at(-1)?.orbit.zoom, 1);
});

test("words still in the box are kept when Back, guests or a hidden page take him away before he taps out of it", async (t) => {
  const typed = async (/** @type {any} */ root, /** @type {string} */ words) => {
    const field = find(root, "xp-text");
    field.value = words;
    field.fire("input");
    await pass(10);
  };
  const home = house(mineA());
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  await typed(root, "Left with Back.");
  await phoneBack();
  await pass(50);
  assert.equal(home.film("0000000a").moments[0].say, "Left with Back.");
  await tap(root, "Example film");
  await change(root);
  await typed(root, "Put in a pocket.");
  page.visibilityState = "hidden";
  page.fire("visibilitychange");
  await pass(50);
  page.visibilityState = "visible";
  assert.equal(home.film("0000000a").moments[0].say, "Put in a pocket.");
  await typed(root, "Guests at the door.");
  home.guest = true;
  await pass(10_000, 500);
  assert.equal(title(root), "Explainers");
  home.guest = false;
  await pass(10_000, 500);
  assert.equal(home.film("0000000a").moments[0].say, "Guests at the door.");
});

test("going straight from one of his films to another says so if the change to the first couldn't be saved", async (t) => {
  const home = house({ ...mineA(), "0000000b": filmOf("Other film") });
  const root = await studio(t, home);
  await tap(root, "Example film");
  await change(root);
  home.films.get("0000000a").rev = 9;
  await retype(root, "Too late.");
  await openMenu(root);
  find(root, "stu-title-menu").all(classed("stu-card")).find((/** @type {any} */ one) => one.textContent.includes("Other film")).fire("click");
  await pass(100);
  assert.equal(title(root), "Other film");
  assert.match(root.textContent, /The last change you made wasn't saved\./);
  await tap(root, "Back to all the films");
  await tap(root, "Locks", 50);
  assert.doesNotMatch(root.textContent, /wasn't saved/);
});

test("walking away while a first go is being made calls it off, and never takes him off what he went to", async (t) => {
  const home = house(mineA());
  /** @type {(value?: any) => void} */
  let go = () => {};
  const held = new Promise((done) => (go = done));
  let stops = 0;
  const root = await studio(t, home, { designs: { ...home.designs, get: async (/** @type {string} */ id) => (await held, home.designs.get(id)) }, maker: { ...maker, stop: () => void (stops += 1) } });
  await makeOne(root);
  await tap(root, "Example pot");
  assert.ok(up(root, "xp-busy"));
  await tap(root, "Back to all the films");
  assert.equal(stops, 1);
  await tap(root, "Example film", 50);
  go();
  await pass(300);
  assert.deepEqual([title(root), home.films.size], ["Example film", 1]);
  await tap(root, "Back to all the films");
  await makeOne(root);
  assert.equal(up(root, "xp-busy"), false);
  assert.equal(button(root, "Example pot").disabled, false);
});

test("what he's typed to ask Jarvis for is still there after a look at another tab or a moment with no hub, and never after guests", async (t) => {
  const home = asks();
  const root = await studio(t, home);
  const box = () => find(root, "xp-ask-form").all((/** @type {any} */ one) => one.localName === "input")[0];
  await makeOne(root);
  box().value = "how a tap works";
  box().fire("input");
  await tap(root, "Watch");
  await tap(root, "Make one");
  assert.equal(box().value, "how a tap works");
  home.away = true;
  await pass(10_000, 500);
  assert.equal(up(root, "xp-ask-form"), false);
  home.away = false;
  await pass(10_000, 500);
  assert.equal(box().value, "how a tap works");
  home.guest = true;
  await pass(10_000, 500);
  home.guest = false;
  await pass(10_000, 500);
  assert.equal(box().value, "");
});

test("a pasted film doesn't open behind a full shelf when the phone's keys go down after it", async (t) => {
  const port = Object.assign(new Thing("#port"), { height: 800, scale: 1, offsetTop: 0 });
  Object.assign(screenEvents, { visualViewport: port, innerHeight: 800, scrollY: 0 });
  Object.defineProperty(Thing.prototype, "clientHeight", { get: () => 600, set() {}, configurable: true });
  t.after(() => {
    Object.assign(screenEvents, { visualViewport: undefined });
    delete (/** @type {any} */ (Thing.prototype).clientHeight);
  });
  const root = await studio(t, house());
  const keys = async (/** @type {boolean} */ shown) => {
    port.height = shown ? 400 : 800;
    port.fire("resize");
    await pass(10);
  };
  await makeOne(root);
  await tap(root, "Paste one that's already written");
  await keys(true);
  await retype(root, JSON.stringify(filmOf("Pasted")));
  await tap(root, "Open it", 100);
  await keys(false);
  await pass(300);
  assert.deepEqual([title(root), find(root, "stu-shelf").style.height], ["Pasted", "300px"]);
});
