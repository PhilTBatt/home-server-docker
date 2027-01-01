// @ts-check
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;
const folder = mkdtempSync(join(tmpdir(), "robots-studio-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const pretendPhysics = 'const seen = globalThis.physics; export const ready = async () => { seen.asked += 1; if (seen.broken) throw new Error("no signal"); }; export const createSim = (robot, scene) => { seen.scenes.push(scene); const mine = { dt: seen.ticks.shift() ?? 1 / 120, steps: 0 }; seen.sims.push(mine); return { dt: mine.dt, motors: 2, step(commands) { mine.steps += 1; seen.commands.push([...commands]); }, senses(out) { out.length = 0; }, state: () => ({ x: seen.x, y: 0, z: 0, up: 1, pitch: 0, roll: 0, energy: 0, stalled: 0 }), pose(out) { for (const _part of robot.parts) out.push(0, 0, 0, 0, 0, 0, 10000); }, free() {} }; };';
const pretendPico = 'export const startPico = async (handlers) => { await globalThis.picoFiles; const mine = { closed: false, close() { mine.closed = true; }, state: () => "running", pins: () => [], setImu(imus) { mine.imus = imus; }, setMotion() {}, setKit() {}, setInput() {}, run() { handlers.onState("running"); } }; globalThis.picos.push(mine); setTimeout(() => handlers.onState("ready"), 20); return mine; };';
/** @type {any[]} */
const picos = [];
Object.assign(globalThis, { picos });
const built = await build({
  stdin: { contents: 'export { Studio } from "./src/robots/ui/studio.tsx"; export { createHub } from "./src/robots/api.ts"; export * as keeper from "./src/robots/keeper.ts"; export * as autosave from "./src/studio/autosave.ts"; export * as store from "./src/robots/store.ts"; export * as evolve from "./src/robots/evolve.ts"; export * as words from "./src/robots/ui/studio.tsx"; export * as api from "./src/robots/api.ts"; export { goalOf } from "./src/robots/goals.ts"; export { driveOf } from "./src/robots/brain.ts"; export { starters } from "./src/robots/starters.ts"; export { h, render } from "preact";', resolveDir: here, loader: "ts" },
  bundle: true,
  format: "esm",
  write: false,
  logLevel: "silent",
  absWorkingDir: here,
  jsx: "automatic",
  jsxImportSource: "preact",
  plugins: [{ name: "pretend-physics", setup: (one) => (one.onResolve({ filter: /pico-client\.js$/ }, () => ({ path: "pico", namespace: "pretend" })), one.onLoad({ filter: /^pico$/, namespace: "pretend" }, () => ({ contents: pretendPico, loader: "js" })), one.onResolve({ filter: /physics\/world\.js$/ }, () => ({ path: "world", namespace: "pretend" })), one.onLoad({ filter: /.*/, namespace: "pretend" }, () => ({ contents: pretendPhysics, loader: "js" }))) }],
});

class Thing {
  constructor(/** @type {number} */ nodeType, /** @type {string} */ localName) {
    this.nodeType = nodeType;
    this.localName = localName;
    this.nodeName = localName;
    this.namespaceURI = "http://www.w3.org/1999/xhtml";
    this.data = "";
    this.hidden = false;
    this.disabled = false;
    /** @type {any} */
    this.parentNode = null;
    /** @type {any[]} */
    this.childNodes = [];
    /** @type {Map<string, string>} */
    this.held = new Map();
    /** @type {Map<string, Set<any>>} */
    this.heard = new Map();
    this.style = {};
    /** @type {Record<string, string>} */
    this.dataset = {};
  }
  get ownerDocument() {
    return doc;
  }
  get attributes() {
    return [...this.held].map(([name, value]) => ({ name, value }));
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get nextSibling() {
    return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null;
  }
  get isConnected() {
    return true;
  }
  /** @returns {string} */
  get textContent() {
    return this.nodeType === 3 ? this.data : this.childNodes.map((one) => one.textContent).join("");
  }
  set textContent(value) {
    this.childNodes = [Object.assign(new Thing(3, "#text"), { data: value, parentNode: this })];
  }
  insertBefore(/** @type {any} */ child, /** @type {any} */ before) {
    child.remove();
    child.parentNode = this;
    this.childNodes.splice(before === null || before === undefined ? this.childNodes.length : this.childNodes.indexOf(before), 0, child);
    return child;
  }
  appendChild(/** @type {any} */ child) {
    return this.insertBefore(child, null);
  }
  remove() {
    const all = this.parentNode?.childNodes;
    if (all !== undefined) all.splice(all.indexOf(this), 1);
    this.parentNode = null;
  }
  setAttribute(/** @type {string} */ name, /** @type {any} */ value) {
    this.held.set(name, String(value));
  }
  removeAttribute(/** @type {string} */ name) {
    this.held.delete(name);
  }
  getAttribute(/** @type {string} */ name) {
    return this.held.get(name) ?? null;
  }
  addEventListener(/** @type {string} */ type, /** @type {any} */ work) {
    this.heard.set(type, (this.heard.get(type) ?? new Set()).add(work));
  }
  removeEventListener(/** @type {string} */ type, /** @type {any} */ work) {
    this.heard.get(type)?.delete(work);
  }
  fire(/** @type {string} */ type) {
    for (const work of this.heard.get(type) ?? []) work.call(this, { type, target: this, currentTarget: this, preventDefault: () => undefined, stopPropagation: () => undefined });
  }
  contains() {
    return true;
  }
  focus() {}
  setPointerCapture() {}
  select() {}
  scrollIntoView() {}
  querySelector(/** @type {string} */ wanted) {
    const fits = (/** @type {any} */ one) => (wanted.startsWith("#") ? one.getAttribute?.("id") === wanted.slice(1) : String(one.getAttribute?.("class") ?? "").split(" ").includes(wanted.slice(1)));
    return all(fits, this)[0] ?? null;
  }
  querySelectorAll() {
    return [];
  }
  getClientRects() {
    return [];
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 360, height: 240 };
  }
  getContext() {
    return new Proxy({}, { get: () => () => undefined, set: () => true });
  }
}

Object.assign(Thing.prototype, { onclick: null, oninput: null, onsubmit: null, onchange: null, onkeydown: null });

const doc = /** @type {any} */ (new Thing(9, "#document"));
Object.assign(doc, { hidden: false, visibilityState: "visible", activeElement: null, body: null, createElementNS: (/** @type {string} */ _space, /** @type {string} */ name) => new Thing(1, name), createElement: (/** @type {string} */ name) => new Thing(1, name), createTextNode: (/** @type {any} */ data) => Object.assign(new Thing(3, "#text"), { data: String(data) }) });
const windowHeard = new Thing(9, "#window");
/** @type {Map<string, string>} */
const session = new Map();
/** @type {any[]} */
const workers = [];
const physics = { broken: false, asked: 0, x: 0, ticks: /** @type {number[]} */ ([]), sims: /** @type {any[]} */ ([]), scenes: /** @type {any[]} */ ([]), commands: /** @type {number[][]} */ ([]) };
class Worked {
  constructor() {
    this.sent = /** @type {any[]} */ ([]);
    workers.push(this);
  }
  postMessage(/** @type {any} */ message) {
    this.sent.push(message.type);
  }
  terminate() {
    this.ended = true;
  }
}
const clock = { at: Date.parse("2026-12-25T10:00:00.000Z"), next: 1 };
/** @type {Map<number, { at: number, every: number, work: () => void }>} */
const timers = new Map();
const later = (/** @type {number} */ every) => (/** @type {() => void} */ work, /** @type {number} */ ms = 0) => (timers.set(clock.next, { at: clock.at + ms, every: every * ms, work }), clock.next++);
const never = (/** @type {number} */ id) => void timers.delete(id);
Object.assign(globalThis, {
  document: doc,
  window: globalThis,
  physics,
  HTMLElement: Thing,
  Worker: Worked,
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  history: { state: null, pushState: () => undefined, back: () => undefined, go: () => undefined },
  setTimeout: later(0),
  clearTimeout: never,
  setInterval: later(1),
  clearInterval: never,
  requestAnimationFrame: (/** @type {any} */ work) => later(0)(() => work(clock.at), 16),
  cancelAnimationFrame: never,
  addEventListener: windowHeard.addEventListener.bind(windowHeard),
  removeEventListener: windowHeard.removeEventListener.bind(windowHeard),
});
Date.now = () => clock.at;
Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (/** @type {string} */ key) => session.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => session.set(key, value) } });
writeFileSync(join(folder, "studio.mjs"), built.outputFiles[0].text);
const { Studio, createHub, keeper, autosave, store, evolve, words, api, goalOf, driveOf, starters, h, render } = await import(pathToFileURL(join(folder, "studio.mjs")).href);

/** @param {number} ms */
async function go(ms) {
  for (let gone = 0; gone < ms; gone += 8) {
    clock.at += 8;
    for (const [id, one] of [...timers]) {
      if (one.at > clock.at || !timers.has(id)) continue;
      if (one.every > 0) one.at += one.every;
      else timers.delete(id);
      one.work();
    }
    for (let turn = 0; turn < 3; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  }
}

function server() {
  const at = "2026-12-25T10:00:00.000Z";
  /** @type {any} */
  const made = { robots: new Map(), open: null, down: false, out: false, slow: "", arrive: null, asked: [], runs: [], boards: [], wall: { shown: true, say: "It's on the wall." }, broken: null, sticks: {}, driven: {}, next: 1 };
  const summary = (/** @type {any} */ one) => ({ id: one.id, name: one.name, rev: one.rev, changed: at, parts: one.robot.parts.length, motors: 2, grams: 100 });
  made.put = (/** @type {string} */ name, /** @type {any} */ robot) => {
    const id = String(made.next++).padStart(8, "0");
    made.robots.set(id, { id, name, rev: 1, changed: at, robot: JSON.parse(JSON.stringify(robot)) });
    return id;
  };
  made.elsewhere = (/** @type {string} */ id, /** @type {any} */ robot) => Object.assign(made.robots.get(id), { rev: made.robots.get(id).rev + 1, robot: JSON.parse(JSON.stringify(robot)) });
  const answer = (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
    const id = /^\/api\/robots\/([0-9a-f]{8})$/.exec(path)?.[1];
    const one = id === undefined ? undefined : made.robots.get(id);
    if (path === "/api/robots" && method === "GET") return [200, { robots: [...made.robots.values()].map(summary), open: made.open, most: 30 }];
    if (path === "/api/robots" && method === "POST") {
      made.open = made.put(body.name, body.robot);
      return [201, { robot: summary(made.robots.get(made.open)), rev: 1 }];
    }
    if (path === "/api/robots/open") return (made.open = body.id), [200, { open: body.id }];
    if (path === "/api/robots/challenges") return [200, { challenges: made.boards }];
    if (path === "/api/robots/wall") return [200, made.wall];
    const sticks = /^\/api\/robots\/([0-9a-f]{8})\/controls$/.exec(path)?.[1];
    if (sticks !== undefined && method === "PUT") made.sticks[sticks] = body.controls;
    if (sticks !== undefined) return [200, { controls: made.sticks[sticks] ?? null }];
    if (path === "/api/robots/drive") return [200, { driving: null, pad: "none", padSay: "No controller is connected yet.", ...made.driven }];
    if (path === "/api/robots/runs") return [200, { runs: made.runs, going: null, paused: false, down: false, most: 24 }];
    if (path.startsWith("/api/robots/runs/")) {
      const run = made.runs.find((/** @type {any} */ one) => path.endsWith(one.id));
      if (run === undefined) return [404, { error: "There's no run with that id" }];
      if (method === "DELETE") made.runs = made.runs.filter((/** @type {any} */ one) => one !== run);
      return [200, method === "DELETE" ? { runs: [] } : run];
    }
    if (id !== undefined && one === undefined) return [404, { error: "There's no saved robot with that id" }];
    if (method === "PUT" && body.rev !== one.rev) return [409, { error: "That robot has changed since it was read", current: { rev: one.rev, name: one.name, robot: one.robot } }];
    if (method === "DELETE") return made.robots.delete(id), [200, { robots: [...made.robots.values()].map(summary), open: null, most: 30 }];
    if (method === "PUT") {
      Object.assign(one, { rev: one.rev + 1, name: body.name ?? one.name, robot: JSON.parse(JSON.stringify(body.robot ?? one.robot)) });
      return [200, { robot: summary(one), rev: one.rev }];
    }
    return [200, one];
  };
  made.damaged = false;
  made.keys = new Map();
  made.lose = null;
  made.hub = createHub(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body, /** @type {any} */ saving) => {
    made.asked.push(`${method} ${path}`);
    if (made.down) return null;
    if (made.out) return { status: 401, json: { error: "Log in first" } };
    if (made.broken !== null) return made.broken;
    if (made.damaged) return { status: 409, json: { error: "The file can't be read", damaged: true } };
    const known = method === "POST" && path === "/api/robots" && saving?.key !== undefined ? made.keys.get(saving.key) : undefined;
    if (known !== undefined && made.robots.get(known).rev !== 1) return { status: 409, json: { error: "That robot has changed since it was read", current: JSON.parse(JSON.stringify(made.robots.get(known))) } };
    if (known !== undefined) Object.assign(made.robots.get(known), { rev: made.robots.get(known).rev + 1, name: body.name, robot: body.robot });
    const [status, json] = JSON.parse(JSON.stringify(known === undefined ? answer(method, path, body) : [201, { robot: summary(made.robots.get(known)), rev: made.robots.get(known).rev }]));
    if (method === "POST" && path === "/api/robots" && known === undefined && saving?.key !== undefined) made.keys.set(saving.key, json.robot.id);
    if (made.lose?.test(`${method} ${path}`)) return null;
    if (made.slow === `${method} ${path}`) await new Promise((resolve) => (made.arrive = resolve));
    return { status, json };
  });
  return made;
}

/** @type {any} */
let shown = null;
/** @param {any} on @param {string | null} [open] @param {any} [start] */
async function page(on, open = null, start = undefined) {
  if (shown !== null) render(null, shown);
  shown = new Thing(1, "main");
  render(h(Studio, { hub: on.hub, open, start }), shown);
  await go(200);
}
/** @param {(one: any) => boolean} fits @param {any} [from] @returns {any[]} */
const all = (fits, from = shown) => from.childNodes.flatMap((/** @type {any} */ one) => [...(fits(one) ? [one] : []), ...all(fits, one)]);
const button = (/** @type {string} */ words) => all((one) => one.localName === "button" && (one.textContent === words || one.getAttribute("aria-label") === words))[0];
const tap = async (/** @type {any} */ one) => {
  assert.ok(one !== undefined, "it's there to tap");
  if (one.disabled !== true) one.fire("click");
  await go(40);
};
const classed = (/** @type {string} */ name) => all((one) => String(one.className ?? one.getAttribute?.("class") ?? "").split(" ").includes(name));
const live = () => classed("rb-live")[0].textContent.trim();
/** @param {string} name @param {() => void} [between] */
async function opening(name, between = () => undefined) {
  await saved();
  await go(40);
  between();
  await tap(classed("rb-line").find((one) => one.textContent.startsWith(name)));
  await go(200);
}
const troubled = () => classed("rb-trouble").map((one) => [one.childNodes[0].textContent, one.childNodes[1]?.getAttribute("href") ?? null]);
const isBad = () => classed("rb-live")[0].getAttribute("class").split(" ").includes("rb-live-bad");
const status = () => classed("stu-status")[0].textContent;
const title = () => classed("stu-title-words")[0].textContent;
const menu = () => tap(classed("stu-title-button")[0]);
const saved = async () => (await menu(), await tap(button("All your robots")));
const view = async (/** @type {string} */ name) => (await tap(button("Try it")), await tap(button(name)));
const kept = () => JSON.parse(session.get("rb-robot") ?? "null");
const motors = (/** @type {any} */ robot) => robot.joints.filter((/** @type {any} */ one) => one.motor !== null).length;
const heavier = (/** @type {any} */ robot, /** @type {number} */ grams) => ({ ...robot, parts: robot.parts.map((/** @type {any} */ one, /** @type {number} */ at) => (at === 0 ? { ...one, grams } : one)) });
const weighed = (/** @type {any} */ robot) => robot.parts[0].grams;
const wheels = starters[1].robot;
const crawler = starters[2].robot;

async function beat(/** @type {number} */ hz) {
  await view("Brain");
  const slide = all((one) => one.localName === "input" && one.parentNode.textContent.startsWith("Beat"))[0];
  slide.value = String(hz);
  slide.fire("input");
  await go(40);
}

const away = /** @type {any} */ (async () => Promise.reject(new Error("no hub to ask")));
const guestsAt = /** @type {any} */ (async () => new Response(JSON.stringify({ mode: "guest" }), { headers: { "content-type": "application/json" } }));
const atDoor = { inside: false, tab: "build", moved: false };

beforeEach(async () => {
  if (shown !== null) render(null, shown);
  shown = null;
  session.clear();
  globalThis.fetch = away;
  workers.length = 0;
  Object.assign(physics, { broken: false, asked: 0, x: 0, scenes: [], commands: [] });
  await go(400);
});

test("a robot that can't be saved stays on screen when another is opened or a new one is picked, and says why", async () => {
  const on = server();
  const [first, second] = [on.put("Wheels", wheels), on.put("Crawler", crawler)];
  on.open = first;
  await page(on);
  assert.deepEqual([title(), status()], ["Wheels", "Saved"]);
  await beat(3.3);
  await opening("Crawler", () => (on.down = true));
  assert.equal(title(), "Wheels");
  assert.equal(live(), "Wheels hasn't saved yet: the hub didn't answer. It's staying open, so nothing's lost. Try again once it says Saved.");
  assert.equal(kept().robot.brain.hz, 3.3);
  await menu();
  await tap(button("New robot"));
  await tap(classed("rb-pick")[0]);
  await go(200);
  assert.deepEqual([title(), kept().robot.brain.hz, on.robots.get(first).robot.brain.hz], ["Wheels", 3.3, 1], "a new robot waits for it too");
  on.down = false;
  await go(6000);
  assert.deepEqual([status(), live(), on.robots.get(first).robot.brain.hz], ["Saved", "Saved", 3.3], "the words asking him to wait go once it's saved");
  await opening("Crawler");
  assert.deepEqual([title(), on.open, on.robots.get(second).rev], ["Crawler", second, 1]);
});

test("one starter makes way for another before anything's done to it, with nothing saved from the first", async () => {
  const on = server();
  await page(on);
  assert.ok(button("Close") !== undefined, "the starters are offered when nothing's saved");
  on.down = true;
  await tap(classed("rb-pick")[0]);
  await saved();
  await tap(button("New"));
  await tap(classed("rb-pick")[1]);
  await go(100);
  assert.deepEqual([status(), motors(kept().robot)], ["Not saved yet", 2]);
  on.down = false;
  await go(3000);
  assert.deepEqual([status(), on.robots.size], ["Saved", 1]);
  assert.deepEqual([...on.robots.values()].map((/** @type {any} */ one) => one.name), ["Two-wheeler"], "it's named after the starter he picked");
});

test("a tab left open shows a robot changed on another screen within seconds, and the next change there is made to the newer one", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.elsewhere(on.open, heavier(wheels, 80));
  await go(keeper.lookEveryMs + 100);
  assert.deepEqual([weighed(kept().robot), status(), live()], [80, "Saved", "Another screen changed this robot. Undo goes back to how it was here."]);
  assert.equal(isBad(), false, "that's news, not a fault");
  await beat(2.2);
  await go(1200);
  const { robot, rev } = on.robots.get(on.open);
  assert.deepEqual([weighed(robot), robot.brain.hz, rev], [80, 2.2, 3]);
  doc.visibilityState = "hidden";
  on.elsewhere(on.open, heavier(robot, 90));
  const before = on.asked.length;
  await go(keeper.lookEveryMs * 2);
  assert.equal(on.asked.length, before, "a page nobody's looking at asks for nothing");
  doc.visibilityState = "visible";
  doc.fire("visibilitychange");
  await go(80);
  assert.equal(weighed(kept().robot), 90, "coming back to the tab looks at once");
});

test("when both screens have changed it, his stays and is saved, the other is one Undo away, and the words stay long enough to read", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.elsewhere(on.open, heavier(wheels, 80));
  await beat(2.2);
  await go(3000);
  assert.deepEqual([status(), live()], ["Saved", "Another screen changed this robot too. Yours stays, and Undo shows the other one."]);
  assert.deepEqual([weighed(on.robots.get(on.open).robot), on.robots.get(on.open).robot.brain.hz], [null, 2.2]);
  await tap(button("Undo"));
  await go(1200);
  assert.deepEqual([weighed(on.robots.get(on.open).robot), on.robots.get(on.open).robot.brain.hz], [80, 1]);
});

test("a slow answer never undoes what's happened since: a change made while another robot was on its way, a second pick, a save, or the bin", async () => {
  const on = server();
  const [first, second] = [on.put("Wheels", wheels), on.put("Crawler", crawler)];
  on.open = first;
  await page(on);
  on.slow = `GET /api/robots/${second}`;
  await opening("Crawler");
  await beat(2.2);
  on.arrive();
  await go(200);
  assert.deepEqual([title(), on.robots.get(first).robot.brain.hz], ["Crawler", 2.2], "it was saved before the other came up");
  on.slow = `GET /api/robots/${first}`;
  await opening("Wheels");
  await opening("Crawler");
  on.arrive();
  await go(200);
  assert.equal(title(), "Crawler", "the last one picked is the one that's shown");
  await opening("Wheels");
  await beat(2.4);
  on.down = true;
  on.arrive();
  await go(200);
  assert.deepEqual([title(), kept().robot.brain.hz], ["Crawler", 2.4], "a change that then can't be saved keeps its robot open");
  assert.match(live(), /^Crawler hasn't saved yet: the hub didn't answer\. It's staying open/);
  on.down = false;
  on.slow = "";
  await go(6000);
  assert.equal(status(), "Saved");
  on.slow = `GET /api/robots/${second}`;
  on.elsewhere(second, heavier(crawler, 55));
  const before = on.asked.length;
  await go(keeper.lookEveryMs * 3);
  assert.deepEqual(on.asked.slice(before), [on.slow], "one look at a time, however long it takes");
  await opening("Wheels");
  on.arrive();
  await go(40);
  assert.deepEqual([title(), kept().robot.parts.length], ["Wheels", wheels.parts.length], "a look at the one before isn't put in this one's place");
  on.robots.get(second).rev = 1;
  on.slow = "";
  await opening("Crawler");
  on.slow = `GET /api/robots/${second}`;
  on.elsewhere(second, heavier(crawler, 60));
  await go(keeper.lookEveryMs);
  await beat(3.1);
  await go(2400);
  assert.deepEqual([on.robots.get(second).rev, status()], [3, "Saved"]);
  on.slow = "";
  on.arrive();
  await go(200);
  assert.deepEqual([kept().robot.brain.hz, kept().rev], [3.1, 3], "a look from before the save doesn't put the old one back");
  on.slow = `PUT /api/robots/${second}`;
  await beat(3.4);
  await go(1000);
  await saved();
  await go(40);
  const row = classed("rb-saved-row").find((one) => one.textContent.startsWith("Crawler"));
  await tap(all((one) => one.localName === "button" && one.textContent === "Bin", row)[0]);
  await tap(button("Bin it"));
  await go(40);
  assert.equal(title(), keeper.newName);
  on.slow = "";
  on.arrive();
  await go(40);
  assert.deepEqual([kept().id, status()], [null, "Not saved yet"], "the binned one's save doesn't give its place to the new one");
  await go(2000);
  assert.deepEqual([[...on.robots.values()].map((/** @type {any} */ one) => one.name).sort(), status()], [["New robot", "Wheels"], "Saved"]);
});

test("something built before the hub's list has arrived isn't put away by it, and a page opened with the hub away finds his robot the next time", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.slow = "GET /api/robots";
  await page(on);
  await beat(2.6);
  on.arrive();
  await go(1200);
  assert.deepEqual([title(), status(), on.robots.size], [keeper.newName, "Saved", 2]);
  on.slow = "";
  session.clear();
  on.open = "00000001";
  on.down = true;
  await page(on);
  assert.deepEqual([title(), live()], [keeper.newName, "Couldn't read your saved robots: the hub didn't answer."]);
  on.down = false;
  await page(on);
  assert.equal(title(), "Wheels");
  await saved();
  await go(40);
  const row = classed("rb-saved-row").find((one) => one.textContent.startsWith("New robot"));
  await tap(all((one) => one.localName === "button" && one.textContent === "Bin", row)[0]);
  await tap(button("Bin it"));
  await go(100);
  assert.deepEqual([title(), kept().id, on.robots.size], ["Wheels", "00000001", 1], "binning another robot leaves this one open");
});

test("logged out, a change waits and says so, and is saved as soon as the page is looked at again after logging in", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.out = true;
  await beat(2.7);
  await go(1200);
  const asked = on.asked.length;
  await go(keeper.lookEveryMs * 3);
  assert.deepEqual([status(), on.asked.length], ["Not logged in", asked], "it isn't tried over and over");
  on.out = false;
  doc.fire("visibilitychange");
  await go(80);
  assert.deepEqual([status(), on.robots.get(on.open).robot.brain.hz], ["Saved", 2.7]);
});

test("logged out while another screen saved, a change here still settles once he's back: it says Saved and the next change is sent too", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.out = true;
  await beat(2.7);
  await go(1200);
  assert.equal(status(), "Not logged in");
  on.elsewhere(on.open, heavier(wheels, 70));
  on.out = false;
  doc.fire("visibilitychange");
  await go(2400);
  assert.deepEqual([status(), on.robots.get(on.open).robot.brain.hz], ["Saved", 2.7]);
  await beat(3);
  await go(1200);
  assert.deepEqual([status(), on.robots.get(on.open).robot.brain.hz], ["Saved", 3]);
});

test("a new name waiting through a reload is still his when another screen has saved since", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await saved();
  await tap(button("Rename"));
  const field = all((one) => one.localName === "input")[0];
  field.value = "Racer";
  field.fire("input");
  await go(40);
  all((one) => one.localName === "form")[0].fire("submit");
  await go(40);
  on.elsewhere(on.open, heavier(wheels, 90));
  await page(on);
  await go(2400);
  const { name, robot } = on.robots.get(on.open);
  assert.deepEqual([title(), name, weighed(robot), status()], ["Racer", "Racer", 90, "Saved"]);
});

test("tapping the robot that's already open keeps what's being changed on it", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.slow = `GET /api/robots/${on.open}`;
  await opening("Wheels");
  await beat(2.4);
  await go(1200);
  on.slow = "";
  on.arrive?.();
  await go(2400);
  assert.deepEqual([title(), kept().robot.brain.hz, status(), on.robots.get(on.open).robot.brain.hz], ["Wheels", 2.4, "Saved", 2.4]);
});

test("a name typed here is kept when the robot changed on another screen, and the other screen's is taken when it isn't", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.elsewhere(on.open, heavier(wheels, 80));
  on.robots.get(on.open).name = "Rollers";
  await go(keeper.lookEveryMs + 100);
  assert.equal(title(), "Rollers");
  await saved();
  await tap(button("Rename"));
  const field = all((one) => one.localName === "input")[0];
  field.value = "Racer";
  field.fire("input");
  await go(40);
  on.elsewhere(on.open, heavier(wheels, 90));
  all((one) => one.localName === "form")[0].fire("submit");
  await go(2400);
  const { name, robot } = on.robots.get(on.open);
  assert.deepEqual([title(), name, weighed(robot), status()], ["Racer", "Racer", 90, "Saved"], "a new name never puts an older robot back over the other screen's");
});

test("a robot binned on another screen says so and isn't put back by itself, but a change to it is kept as a new one", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.robots.clear();
  await go(keeper.lookEveryMs + 1200);
  assert.deepEqual([live(), on.robots.size, status()], [keeper.binnedWords, 0, "New: saves on its first change"]);
  await beat(2);
  await go(1200);
  assert.deepEqual([[...on.robots.values()].map((one) => [one.name, one.robot.brain.hz]), status()], [[["Wheels", 2]], "Saved"]);
  on.robots.clear();
  await beat(2.5);
  await go(2400);
  assert.deepEqual([[...on.robots.values()].map((one) => one.robot.brain.hz), live()], [[2.5], keeper.againWords]);
});

test("a robot changed just before a reload, or with the hub away, comes back not saved, and saves itself when it can", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await beat(2.2);
  await page(on);
  assert.deepEqual([kept().robot.brain.hz, status()], [2.2, "Not saved yet"]);
  await go(1200);
  assert.deepEqual([status(), on.robots.get(on.open).robot.brain.hz], ["Saved", 2.2]);
  on.down = true;
  await beat(3);
  await go(1200);
  assert.equal(status(), "Not saved");
  await page(on);
  await go(1200);
  assert.deepEqual([title(), kept().robot.brain.hz, status()], ["Wheels", 3, "Not saved"]);
  on.down = false;
  windowHeard.fire("online");
  await go(80);
  assert.deepEqual([status(), on.robots.get(on.open).robot.brain.hz], ["Saved", 3]);
  on.elsewhere(on.open, heavier(wheels, 70));
  await page(on);
  assert.deepEqual([weighed(kept().robot), status()], [70, "Saved"], "and a saved one is looked at again, not taken from the copy in the tab");
});

test("opening a robot from the app saves the one that was waiting first, and doesn't open it if that can't be done", async () => {
  const on = server();
  const [first, second] = [on.put("Wheels", wheels), on.put("Crawler", crawler)];
  on.open = first;
  await page(on);
  await beat(2.2);
  await page(on, second);
  assert.deepEqual([title(), on.robots.get(first).robot.brain.hz, on.open], ["Crawler", 2.2, second]);
  await beat(3.1);
  on.down = true;
  await page(on, first);
  assert.deepEqual([title(), kept().robot.brain.hz, live()], ["Crawler", 3.1, "Crawler hasn't saved yet: the hub didn't answer. It's open in place of the one you asked for, so nothing's lost. Try again once it says Saved."]);
  on.down = false;
  await go(6000);
  assert.equal(on.robots.get(second).robot.brain.hz, 3.1);
});

test("when the robot that was asked for has gone, the studio says so and says which one this is", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on, "0000dead");
  assert.deepEqual([title(), live()], ["Wheels", "The robot you asked for isn't there any more. This is Wheels."]);
  await page(on, "0000dead");
  assert.deepEqual([title(), live()], ["Wheels", "The robot you asked for isn't there any more. This is Wheels."], "the same when it's the tab's own copy that's shown");
  on.down = true;
  await page(on, "0000dead");
  assert.equal(live(), "Couldn't open the robot you asked for: the hub didn't answer. This is Wheels.");
  on.down = false;
  session.clear();
  on.robots.clear();
  on.open = null;
  await page(on, "0000dead");
  assert.equal(classed("rb-sheet-body")[0].childNodes[0].textContent, `${keeper.goneWords}.`, "with nothing saved it's said on the starters");
});

test("a robot too big for the hub to keep is never made: it's said, nothing changes and what comes after still saves", async () => {
  const on = server();
  const far = [180, 200].reduce((robot, _at, n) => {
    const state = store.initial(robot);
    const pad = store.padsOf(robot, n === 0 ? "body" : "strut1").filter((/** @type {any} */ one) => one.face === "+x").at(-1);
    const added = store.add({ ...state, mirror: false }, pad, "strut");
    return store.resize(added, added.robot.parts.at(-1).id, 0, n === 0 ? 400 : 250).robot;
  }, wheels);
  assert.ok(far.parts.at(-1).at[0] > 500 && far.parts.at(-1).at[0] <= 600);
  on.open = on.put("Long", far);
  await page(on);
  const state = store.initial(far);
  const last = far.parts.at(-1).id;
  const more = store.add(state, store.padsOf(far, last).find((/** @type {any} */ one) => one.face === "+x"), "arm");
  assert.deepEqual([more.robot, more.said, more.past.length], [far, store.tooFar, 0]);
  const longer = store.resize(state, last, 0, 400);
  assert.deepEqual([longer.robot, longer.said], [far, store.tooFar]);
  assert.match(store.replace(state, { ...far, brain: { kind: "pattern", hz: 1, waves: [] } }, "took a brain").said, /^The hub can't keep that: the pattern has 0 waves for 2 motors\. It's as it was\.$/);
  await beat(2);
  await go(1200);
  assert.deepEqual([status(), on.robots.get(on.open).robot.brain.hz], ["Saved", 2]);
  const grown = ran(far, "far", "00000001");
  grown.tree[0].genome.body.fill(1.6);
  on.runs = [grown];
  await view("Evolve");
  await go(200);
  await tap(classed("rb-line")[0]);
  await go(200);
  await tap(all((one) => one.localName === "g")[0]);
  await tap(button("Make it my robot"));
  assert.deepEqual([live(), isBad(), kept().robot.brain.hz], [store.tooFar, true, 2], "nor one the evolver stretched");
  await tap(all((one) => one.localName === "g")[1]);
  await tap(button("Make it my robot"));
  assert.match(live(), /^Your robot took generation \d's body and brain\. Undo puts it back\.$/);
  assert.equal(isBad(), false);
});

/** @param {any} base @param {string} goal @param {string} id */
function ran(base, goal, id) {
  let run = evolve.begin(base, { ...evolve.defaults, goal, size: 4, bodies: true });
  for (let gen = 0; gen < 3; gen += 1) run = evolve.generation(run, base, (/** @type {any} */ robot) => ({ score: robot.brain.hz, distance: 1, side: 0, climbed: 0, upright: 1, fell: null, energy: 1, stalled: 0, crossed: null, reached: 0, seconds: 6, broke: false }));
  const best = evolve.bestNode(run);
  return { id, name: `${goal} run`, robot: "0000000a", robotName: "Wheels", parent: null, goal, kind: "pattern", hidden: 6, bodies: true, seed: 1, size: 4, state: "done", why: null, gen: 3, until: { gen: 3, at: null }, best: best.score, bestNode: best.id, alive: 3, nodes: run.nodes.length, started: "", changed: "", perMinute: null, memory: null, base, tree: run.nodes, branches: run.branches.map((/** @type {any} */ one) => ({ id: one.id, alive: one.alive, born: one.born, from: one.from, best: one.best, scores: one.scores })) };
}

test("if the physics doesn't load Play says so, and the next Play tries again", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  physics.broken = true;
  await tap(button("Try it"));
  await tap(button("Play"));
  await go(200);
  assert.equal(live(), "The physics didn't load, so nothing can play yet. Check your signal, then press Play to try again.");
  assert.equal(isBad(), true);
  assert.deepEqual([physics.asked, physics.scenes.length], [1, 0], "it stops, and isn't asked for again and again");
  physics.broken = false;
  await tap(button("Play"));
  await go(200);
  assert.deepEqual([physics.asked, physics.scenes.length, button("Stop") !== undefined, live()], [2, 1, true, ""]);
});

test("a replay is run on the ground its run was for: the stairs, the shoves, the weight and the mark", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.runs = ["step", "push", "carry", "turn", "step"].map((goal, at) => ran(wheels, goal, `0000000${at + 1}`));
  await page(on);
  await view("Evolve");
  await go(200);
  for (const [at, goal] of ["step", "push", "carry", "turn"].entries()) {
    Object.assign(physics, { scenes: [], commands: [] });
    await tap(classed("rb-line")[at]);
    await go(200);
    await tap(all((one) => one.localName === "g")[0]);
    await tap(button("Replay it"));
    await go(200);
    assert.deepEqual(physics.scenes, [goalOf(goal).scene], goal);
    if (goal === "step") {
      await go(1500);
      const drive = driveOf(evolve.robotFor(wheels, { ...evolve.defaults, goal, size: 4, bodies: true }, on.runs[0].tree[0].genome));
      assert.ok(physics.commands.length > 150);
      physics.commands.forEach((sent, step) => {
        /** @type {number[]} */
        const want = [];
        drive(step * (1 / 120), [], want);
        assert.deepEqual(sent, want, "each step is asked for at the very moment the run asked for it");
      });
    }
    await tap(button("Back to my robot"));
  }
  await tap(classed("rb-line")[0]);
  await go(200);
  const race = async (/** @type {string} */ against, /** @type {number} */ which) => {
    physics.scenes = [];
    await tap(classed("rb-pill").filter((one) => one.textContent === against)[which]);
    await tap(button("Race them"));
    await go(200);
    return physics.scenes;
  };
  assert.deepEqual(await race("step run", 0), [goalOf("step").scene, goalOf("step").scene]);
  assert.deepEqual((await race("push run", 0)).map((one) => [one.blocks, one.pushes]), [[[], []], [[], []]], "two lines bred for different things race on the flat");
});

test("a run that explores is replayed in the room he picks, and two that race there keep the same time whatever each one's step is", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.runs = [ran(wheels, "explore", "00000001"), { ...ran(wheels, "explore", "00000002"), name: "other run" }];
  await page(on);
  await view("Evolve");
  await go(200);
  await tap(classed("rb-line")[0]);
  await go(200);
  await tap(all((one) => one.localName === "g")[0]);
  await tap(button("Lounge"));
  Object.assign(physics, { scenes: [], sims: [] });
  await tap(button("Replay it"));
  await go(400);
  assert.deepEqual(physics.scenes.map((one) => one.room.name), ["Lounge"]);
  assert.match(classed("rb-readout")[0].textContent, /^\d+%$/);
  assert.equal(classed("rb-read")[0].childNodes[0].textContent, "Floor covered");
  await tap(button("Back to my robot"));
  Object.assign(physics, { scenes: [], sims: [], ticks: [1 / 60, 1 / 120] });
  await tap(classed("rb-pill").filter((one) => one.textContent === "other run")[0]);
  await tap(button("Race them"));
  await go(1500);
  const [first, second] = physics.sims;
  assert.ok(first.steps > 40 && Math.abs(first.steps * 2 - second.steps) <= 2, `${first.steps} and ${second.steps}`);
});

test("a second tap in the same place after Evolve here or Carry on here doesn't stop what the first one started", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await view("Evolve");
  await go(100);
  const twice = async (/** @type {string} */ words) => {
    const first = button(words);
    const row = first.parentNode;
    const place = row.childNodes.indexOf(first);
    await tap(first);
    await tap(row.childNodes[place]);
  };
  await twice("Evolve here");
  assert.deepEqual(workers.map((one) => one.sent), [["start"]]);
  assert.deepEqual([button("Evolve here").disabled, button("Carry on here").disabled], [true, true]);
  await tap(button("Stop"));
  assert.deepEqual(workers.map((one) => one.sent), [["start", "stop"]], "Stop still stops it");
  workers[0].onmessage({ data: { type: "done", why: "stopped" } });
  await go(40);
  assert.equal(button("Stop"), undefined);
  await twice("Carry on here");
  assert.deepEqual(workers.map((one) => one.sent), [["start", "stop"], ["start"]]);
});

test("with the hub away the studio says so within seconds, whichever tab he's on, and stops saying it once it's back", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  assert.deepEqual(troubled(), []);
  on.down = true;
  await go(keeper.lookEveryMs + 100);
  assert.deepEqual([troubled(), status()], [[[words.awayWords, null]], "Saved"]);
  await view("Evolve");
  await go(200);
  const tray = () => classed("stu-rest")[0].textContent;
  assert.match(tray(), /Couldn't read the server's lines\. The hub didn't answer\./);
  assert.doesNotMatch(tray(), /No lines yet/, "it can't say there are none when it couldn't look");
  await view("Challenges");
  await go(200);
  assert.match(tray(), /Couldn't read the scores\. The hub didn't answer\./);
  assert.doesNotMatch(tray(), /Nobody has scored yet/);
  await beat(2.4);
  await go(1200);
  assert.deepEqual([troubled(), status()], [[[words.awayUnsavedWords, null]], "Not saved"]);
  await menu();
  await tap(button("Watch runs on the TV"));
  assert.deepEqual([live(), isBad()], ["The hub didn't answer.", true]);
  await saved();
  await go(100);
  assert.deepEqual(troubled().length, 1, "it's on the sheet that covers it, and only there");
  assert.match(classed("rb-sheet-body")[0].textContent, /Can't reach the hub.*Couldn't read the saved robots\. The hub didn't answer\./);
  on.down = false;
  await go(keeper.lookEveryMs + 200);
  assert.deepEqual([troubled(), status(), on.robots.get(on.open).robot.brain.hz], [[], "Saved", 2.4], "what waited is saved the moment it's back");
  assert.doesNotMatch(classed("rb-sheet-body")[0].textContent, /Couldn't read/, "and the list is read again by itself");
  await tap(button("Close"));
  assert.doesNotMatch(live(), /didn't answer/);
  await view("Challenges");
  await go(200);
  assert.match(tray(), /Nobody has scored yet/);
});

test("a hub that starts again behind its page counts as away, and one that opens on it finds his robot by itself when it's back", async () => {
  const on = server();
  on.open = on.put("Crawler", crawler);
  on.broken = { status: 502, json: null };
  await page(on);
  assert.deepEqual([title(), troubled(), live(), isBad()], [keeper.newName, [[words.awayWords, null]], "Couldn't read your saved robots: the hub didn't answer.", true]);
  on.broken = null;
  await go(keeper.lookEveryMs + 200);
  assert.deepEqual([title(), troubled(), live()], ["Crawler", [], ""]);
  on.broken = { status: 500, json: { error: "The saved robots couldn't be saved" } };
  await beat(2.2);
  await go(1200);
  assert.deepEqual([troubled(), status()], [[["This isn't saved yet. The saved robots couldn't be saved.", null]], "Not saved"], "a hub that answers isn't called away: its own reason is given");
});

test("a slow hub is said to be loading rather than showing a robot that isn't his as if it were, and a question it never answers is given up on", async () => {
  const on = server();
  on.open = on.put("Crawler", crawler);
  on.slow = "GET /api/robots";
  await page(on);
  assert.equal(classed("rb-wait").length, 0, "a quick answer flashes nothing up");
  await go(words.slowMs);
  assert.equal(classed("rb-wait")[0].textContent, "Loading your robots…");
  on.slow = "";
  on.arrive();
  await go(200);
  assert.deepEqual([title(), classed("rb-wait").length], ["Crawler", 0]);
  assert.deepEqual([api.waitFor("GET", "/api/robots/00000001"), api.waitFor("GET", "/api/robots/runs/00000001"), api.waitFor("PUT", "/api/robots/00000001"), api.waitFor("POST", "/api/robots/challenges/step/tries")], [10_000, 30_000, 30_000, 80_000], "a try is given longer than the server gives its evolver");
  const real = globalThis.fetch;
  /** @type {any[]} */
  const sent = [];
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path, /** @type {any} */ init) => (sent.push([path, init.signal instanceof AbortSignal]), Promise.reject(new Error("timed out"))));
  const bare = createHub();
  assert.deepEqual([(await bare.list()).why, bare.reach.now()], ["offline", "away"]);
  assert.deepEqual([(await api.uploadModel("leg.stl", new Uint8Array(84))).ok, await api.modelBytes("leg", "stl"), await api.modelBytes("leg", "3mf")], [false, null, null]);
  globalThis.fetch = real;
  assert.deepEqual(sent, [["/api/robots", true], ["/api/model-library/upload", true], ["/api/model-library/leg/file", true], ["/api/model-library/leg/mesh/first", true]], "a model file on its way isn't waited on for ever either");
});

test("when the login has run out there's a way to log in on the page and on every sheet, and it goes once he has", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.out = true;
  await go(keeper.lookEveryMs + 100);
  assert.deepEqual([troubled(), status()], [[[api.loginWords, "/#robots"]], "Not logged in"]);
  await saved();
  await go(100);
  assert.deepEqual(troubled(), [[api.loginWords, "/#robots"]]);
  await tap(button("Close"));
  on.out = false;
  doc.fire("visibilitychange");
  await go(100);
  assert.deepEqual([troubled(), status()], [[], "Saved"]);
  session.clear();
  on.out = true;
  await page(on);
  assert.deepEqual([title(), troubled()], [keeper.newName, [[api.loginWords, "/#robots"]]]);
  on.out = false;
  doc.fire("visibilitychange");
  await go(200);
  assert.deepEqual([title(), troubled(), status()], ["Wheels", [], "Saved"], "one that opened logged out shows his robot after it");
});

test("only what was done is said in green: a refusal, a fault and a wall that's off are not", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await beat(2.2);
  await go(1200);
  assert.deepEqual([live(), isBad()], ["Saved", false]);
  await tap(button("Undo"));
  assert.deepEqual([live(), isBad()], ["Undid: changed the beat", false]);
  await go(1200);
  on.wall = { shown: false, say: "The wall is switched off, so there's nowhere to show it." };
  await menu();
  await tap(button("Watch runs on the TV"));
  assert.deepEqual([live(), isBad()], [on.wall.say, true]);
  on.wall = { shown: true, say: "It's on the wall." };
  await menu();
  await tap(button("Watch runs on the TV"));
  assert.deepEqual([live(), isBad()], ["It's on the wall.", false]);
  on.wall = { shown: false, say: "The hub's in guest mode, so no robot goes on the TV until that's off." };
  await menu();
  await tap(button("Watch runs on the TV"));
  assert.equal(live(), on.wall.say);
  await go(31_000);
  assert.equal(live(), "", "it goes by itself, so it never outlives the guests or turns up in a lockdown");
  const printed = (/** @type {any} */ sent, /** @type {any} */ listed) => words.sendToPrint({ toPrintList: async () => listed, linkPrint: async () => ({ ok: true, value: true }) }, async () => sent, wheels, "Wheels");
  const lost = { ok: false, why: "offline", words: api.offlineWords };
  const taken = { ok: true, value: { id: "gear" } };
  assert.deepEqual([(await printed(lost, lost)).bad, (await printed(taken, lost)).bad, (await printed(taken, taken)).bad], [true, true, false], "nor parts that didn't get to the print list");
  assert.deepEqual([api.sentence("the hub said no"), api.sentence("Stop it first."), api.sentence("")], ["The hub said no.", "Stop it first.", ""]);
});

test("a robot that's new and hasn't been changed is told what makes it save, not to wait for a save that never comes", async () => {
  const on = server();
  await page(on);
  await tap(button("Close"));
  assert.equal(status(), "New: saves on its first change");
  await view("Evolve");
  await go(100);
  await tap(button("Run on the server"));
  const told = "This robot is new, so it saves on its first change. Change something, then try again.";
  assert.deepEqual([live(), isBad()], [told, true]);
  await view("Challenges");
  await go(100);
  await tap(all((one) => one.localName === "button" && one.textContent === "Try my robot")[1]);
  assert.deepEqual([classed("rb-said").map((one) => one.textContent), physics.scenes.length], [[told], 0]);
  await tap(button("For real"));
  await tap(button("Open the wiring in the Circuit studio"));
  assert.ok(classed("rb-note-warn").some((one) => one.textContent === told));
  session.set("rb-robot", JSON.stringify({ id: null, name: keeper.newName, rev: 0, robot: wheels, dirty: false, savedName: keeper.newName }));
  await page(on);
  await tap(button("Close"));
  await menu();
  await tap(button("Drive it on the TV"));
  await go(100);
  assert.match(classed("rb-sheet-body")[0].textContent, /This robot is new, so it saves on its first change\. Then this button works\./);
});

test("a branch's late answer never leaves the line he's picked since stuck on being read, whether it was started or stopped", async () => {
  for (const [press, ask] of /** @type {const} */ ([["Branch from here", "split"], ["Stop this branch", "stopBranch"]])) {
    const on = server();
    on.open = on.put("Wheels", wheels);
    on.runs = [ran(wheels, "far", "00000001"), ran(wheels, "push", "00000002")];
    await page(on);
    await view("Evolve");
    await go(200);
    await tap(classed("rb-line")[0]);
    await go(100);
    const first = await on.hub.run("00000001");
    /** @type {() => void} */
    let answer = () => undefined;
    on.hub[ask] = () => new Promise((done) => (answer = () => done(first)));
    await tap(all((one) => one.localName === "g").at(-1));
    assert.equal(button(press).disabled, false, press);
    await tap(button(press));
    await tap(classed("rb-line")[1]);
    await go(100);
    const tray = () => classed("stu-rest")[0].textContent;
    assert.match(tray(), /push run: generation 3/, press);
    answer();
    await go(2000);
    assert.deepEqual([/push run: generation 3/.test(tray()), /Reading it/.test(tray())], [true, false], press);
  }
});

test("an Undo made while the change is still on its way to the hub is saved as well, before another robot opens or the page is left", async () => {
  const on = server();
  const [first, second] = [on.put("Wheels", wheels), on.put("Crawler", crawler)];
  on.open = first;
  await page(on);
  const was = on.robots.get(first).robot.brain.hz;
  for (const way of ["opening another", "leaving"]) {
    on.slow = `PUT /api/robots/${first}`;
    await beat(2.2);
    await go(900);
    assert.equal(status(), "Saving…", way);
    await tap(button("Undo"));
    assert.equal(happens("beforeunload"), true, `${way}: the hub has the change and not the Undo, so leaving asks`);
    on.slow = "";
    if (way === "leaving") happens("pagehide");
    else await opening("Crawler");
    on.arrive();
    await go(way === "leaving" ? 40 : 400);
    assert.equal(on.robots.get(first).robot.brain.hz, was, way);
    if (way === "leaving") continue;
    assert.equal(title(), "Crawler", "and then the other one opens");
    await opening("Wheels");
  }
  assert.equal(on.robots.get(second).rev, 1);
});

test("everything Evolve refuses or can't do is said as a sentence in the warning colour, and what it does isn't", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.runs = [ran(wheels, "far", "00000001"), ran(wheels, "push", "00000002")];
  await page(on);
  await view("Evolve");
  await go(200);
  const said = () => [live(), isBad()];
  on.hub.start = async () => ({ ok: false, why: "refused", words: "the evolver is busy" });
  await tap(button("Run on the server"));
  assert.deepEqual(said(), ["The evolver is busy.", true]);
  await tap(button("Evolve here"));
  workers.at(-1).onerror();
  await go(40);
  assert.deepEqual(said(), ["The evolution stopped: its worker couldn't start.", true]);
  await tap(button("Evolve here"));
  workers.at(-1).onmessage({ data: { type: "done", why: "failed" } });
  await go(40);
  assert.deepEqual(said(), ["The evolution stopped: the physics didn't load.", true]);
  await tap(button("Evolve here"));
  const run = evolve.generation(evolve.begin(wheels, { ...evolve.defaults, size: 4 }), wheels, (/** @type {any} */ robot) => ({ score: robot.brain.hz, distance: 1, side: 0, climbed: 0, upright: 1, fell: null, energy: 1, stalled: 0, crossed: null, reached: 0, seconds: 6, broke: false }));
  workers.at(-1).onmessage({ data: { type: "gen", run, ms: 1000 } });
  await go(40);
  await tap(all((one) => one.localName === "g")[0]);
  await tap(button("Branch from here"));
  assert.deepEqual(said(), ["Stop it first, then change its branches.", true]);
  workers.at(-1).onmessage({ data: { type: "done", why: "reached" } });
  await go(40);
  await tap(button("Branch from here"));
  assert.deepEqual(said(), ["A new branch starts from there next time it runs.", false]);
  await tap(button("Branch from here"));
  assert.deepEqual(said(), ["That can't be done here.", true], "four is the most that go at once");
  await tap(button("Carry on here"));
  assert.equal(classed("rb-node-card").length, 1, "the one he'd picked is still picked when it carries on");
  workers.at(-1).onmessage({ data: { type: "done", why: "reached" } });
  await go(40);
  const real = on.hub.run;
  await tap(classed("rb-pill").filter((one) => one.textContent === "push run")[0]);
  on.hub.run = async () => ({ ok: false, why: "offline", words: api.offlineWords });
  await tap(button("Race them"));
  assert.deepEqual(said(), ["The hub didn't answer.", true]);
  on.hub.run = async () => ({ ok: true, value: { ...on.runs[1], tree: [] } });
  await tap(button("Race them"));
  assert.deepEqual(said(), ["That line has nothing to race yet.", true]);
  on.hub.run = real;
  await tap(classed("rb-line")[1]);
  await go(200);
  await tap(all((one) => one.localName === "g")[0]);
  on.hub.attempt = async () => ({ ok: true, value: { scored: false, why: "It never got on the stairs.", facts: "" } });
  await tap(button("Enter: Climb the highest step"));
  assert.deepEqual(said(), ["Climb the highest step: It never got on the stairs.", true]);
  on.hub.attempt = async () => ({ ok: true, value: { scored: true, score: 20, facts: "", place: 0, board: [] } });
  await tap(button("Enter: Climb the highest step"));
  assert.deepEqual(said(), ["Climb the highest step: 20 mm, number 1 on the board.", false]);
});

test("what couldn't be copied or sent to print is said in the warning colour, wherever it was pressed", async () => {
  const on = server();
  on.open = on.put("Crawler", crawler);
  on.boards = [{ id: "step", name: "Climb", rules: [], unit: "mm", better: "more", mark: null, board: [{ id: "0000000b", challenge: "step", who: "you", name: "Crawler", score: 30, facts: "", at: "" }] }];
  await page(on);
  const said = () => [live(), isBad()];
  await tap(button("For real"));
  await tap(button("Copy the program"));
  assert.deepEqual(said(), ["Couldn't copy it. Select the program and copy it by hand.", true]);
  await tap(button("Copy the centring program"));
  assert.deepEqual(said(), ["Couldn't copy it.", true]);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => undefined } });
  await tap(button("Copy the program"));
  assert.deepEqual(said(), ["Copied the program.", false]);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  const real = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (async () => Promise.reject(new Error("no signal")));
  await tap(button("Send to the print list"));
  await go(100);
  globalThis.fetch = real;
  assert.match(live(), /^Couldn't send .* to the model library\. The hub didn't answer\.$/);
  assert.equal(isBad(), true);
  await view("Challenges");
  await go(100);
  on.hub.tried = async () => ({ ok: false, why: "gone", words: "There's no such try" });
  await tap(button("To the print list"));
  assert.deepEqual(said(), ["There's no such try.", true]);
  on.hub.attempt = async () => ({ ok: false, why: "login", words: api.loginWords });
  await tap(all((one) => one.localName === "button" && one.textContent === "Try my robot")[1]);
  assert.deepEqual(classed("rb-said").map((one) => one.textContent), [`No score. ${api.loginWords}`]);
  const bare = { ...wheels, parts: wheels.parts.filter((/** @type {any} */ one) => one.kind === "battery") };
  assert.deepEqual(await words.sendToPrint(on.hub, async () => assert.fail("nothing to send"), bare, "Wheels"), { words: "It has no printed parts.", bad: true });
});

test("Saved isn't left on the page once it isn't true, a save that hangs is noticed, and what's waited longest is saved the moment the hub's back", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  const saves = async (/** @type {number} */ hz) => {
    await beat(hz);
    await go(1200);
  };
  await saves(2);
  assert.deepEqual([live(), status()], ["Saved", "Saved"]);
  on.broken = { status: 500, json: { error: "The saved robots couldn't be saved" } };
  await saves(2.1);
  assert.deepEqual([live(), status()], ["", "Not saved"]);
  on.broken = null;
  await go(6000);
  await saves(2.2);
  assert.equal(live(), "Saved");
  on.down = true;
  await go(keeper.lookEveryMs + 100);
  assert.deepEqual([live(), troubled().length], ["", 1]);
  await saves(2.3);
  await go(40_000);
  const slowest = on.asked.length;
  await go(keeper.lookEveryMs + 100);
  assert.ok(!on.asked.slice(slowest).some((/** @type {string} */ one) => one.startsWith("PUT")), "by now it's only tried twice a minute");
  on.down = false;
  await go(keeper.lookEveryMs + 200);
  assert.deepEqual([on.robots.get(on.open).robot.brain.hz, status()], [2.3, "Saved"], "but it doesn't wait for that");
  on.slow = `PUT /api/robots/${on.open}`;
  await saves(2.4);
  assert.deepEqual([status(), troubled()], ["Saving…", []]);
  on.down = true;
  await go(keeper.lookEveryMs + 100);
  assert.deepEqual(troubled(), [[words.awayUnsavedWords, null]]);
  on.slow = "";
  on.down = false;
  on.arrive();
  await go(keeper.lookEveryMs + 200);
  assert.deepEqual([troubled(), status()], [[], "Saved"]);
});

test("a list that's still coming says it's being read, scores come back with the hub, and why a run ended is a sentence that's only a warning for a fault", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.runs = [{ ...ran(wheels, "far", "00000001"), why: "it reached the time you set" }, { ...ran(wheels, "push", "00000002"), state: "failed", why: "the simulation broke" }];
  const tray = () => classed("stu-rest")[0].textContent;
  const warned = () => classed("rb-note-warn").map((one) => one.textContent);
  await page(on);
  on.slow = "GET /api/robots/runs";
  await view("Evolve");
  assert.match(tray(), /Reading the server's lines…/);
  assert.doesNotMatch(tray(), /No lines yet/);
  on.slow = "";
  on.arrive();
  await go(100);
  assert.doesNotMatch(tray(), /Reading the server's lines…/);
  await tap(classed("rb-line")[0]);
  await go(200);
  assert.match(tray(), /It reached the time you set\./);
  assert.ok(!warned().includes("It reached the time you set."));
  await tap(classed("rb-line")[1]);
  await go(200);
  assert.ok(warned().includes("The simulation broke."));
  on.slow = "GET /api/robots/challenges";
  await view("Challenges");
  assert.match(tray(), /Reading the scores…/);
  assert.doesNotMatch(tray(), /Nobody has scored yet/);
  on.slow = "";
  on.arrive();
  await go(100);
  assert.match(tray(), /Nobody has scored yet/);
  on.boards = [{ id: "step", name: "Climb", rules: [], unit: "mm", better: "more", mark: null, board: [{ id: "0000000b", challenge: "step", who: "you", name: "Wheels", score: 30, facts: "", at: "" }] }];
  on.down = true;
  await go(keeper.lookEveryMs + 100);
  on.down = false;
  await go(keeper.lookEveryMs + 200);
  assert.match(tray(), /30 mmYou: Wheels/, "without leaving the tab");
});

test("once a drive has ended, by itself, with B or in a lockdown, nothing goes on saying the robot's on the wall", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await menu();
  await tap(button("Drive it on the TV"));
  await go(100);
  const body = () => classed("rb-sheet-body")[0];
  const start = () => all((one) => one.localName === "button" && one.textContent === "Drive it on the TV", body())[0];
  const driven = { driving: { robot: on.open, name: "Wheels" }, padSay: "Your controller's connected." };
  on.hub.driveOn = async () => ((on.driven = driven), { ok: true, value: { ...driven, say: "Wheels is on the wall. Your controller's connected." } });
  await tap(start());
  assert.match(body().textContent, /It's on the TV now\. Your controller's connected\./);
  assert.ok(all((one) => one.getAttribute("role") === "status", body()).some((one) => one.textContent.startsWith("It's on the TV now")), "and it's read out");
  on.driven = {};
  await go(2200);
  assert.ok(start() !== undefined);
  assert.doesNotMatch(`${body().textContent} ${live()}`, /on the wall|on the TV now/);
  on.hub.driveOn = async () => ({ ok: true, value: { driving: null, padSay: "None.", say: "It's ready, but that page is private while guests are here." } });
  await tap(start());
  assert.deepEqual([live(), isBad()], ["It's ready, but that page is private while guests are here.", true]);
  assert.match(body().textContent, /It's ready, but that page is private/);
});

test("the drive sheet stops saying what's on the TV when it can't tell, and a drive that couldn't start says why", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.driven = { driving: { robot: on.open, name: "Wheels" }, padSay: "Your controller's connected." };
  await page(on);
  await menu();
  await tap(button("Drive it on the TV"));
  await go(100);
  const sheet = () => classed("rb-sheet-body")[0].textContent;
  assert.match(sheet(), /It's on the TV now/);
  on.down = true;
  await go(2200);
  assert.match(sheet(), /Couldn't read what's on the TV\. The hub didn't answer\./);
  assert.doesNotMatch(sheet(), /It's on the TV now|controller's connected/);
  on.hub.driveOn = async () => ({ ok: false, why: "offline", words: api.offlineWords });
  await tap(all((one) => one.localName === "button" && one.textContent === "Drive it on the TV", classed("rb-sheet-body")[0])[0]);
  assert.deepEqual([live(), isBad()], ["The hub didn't answer.", true]);
});

test("a failed copy or bin is said on the sheet it was pressed on, and one tap copies once", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await saved();
  await go(100);
  on.broken = { status: 409, json: { error: "At most 30 robots can be saved: remove one first" } };
  await tap(button("Copy"));
  await go(100);
  assert.match(classed("rb-sheet-body")[0].textContent, /It wasn't copied\. At most 30 robots can be saved: remove one first\./);
  await tap(button("Bin"));
  await tap(button("Bin it"));
  await go(100);
  assert.match(classed("rb-sheet-body")[0].textContent, /It wasn't binned\. At most 30/);
  on.broken = null;
  on.slow = `POST /api/robots/${on.open}/copy`;
  await tap(button("Copy"));
  assert.equal(button("Copy").disabled, true, "a second tap waits for the first");
  on.slow = "";
  on.arrive();
  await go(200);
  assert.equal(button("Copy").disabled, false);
});

test("a run on this page carries on while he's on another tab, and what he'd picked for it is still there", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await view("Evolve");
  await go(100);
  await tap(button("Climb a step"));
  classed("stu-rest")[0].scrollTop = 340;
  await tap(button("Evolve here"));
  const [worker] = workers;
  await tap(button("Build"));
  assert.equal(classed("stu-rest")[0].scrollTop, 0, "each tab opens at its own top");
  assert.doesNotMatch(classed("stu-rest")[0].textContent, /What to get good at/, "and Evolve's isn't drawn under it");
  await beat(2.1);
  let run = evolve.begin(wheels, { ...evolve.defaults, goal: "step", size: 4 });
  run = evolve.generation(run, wheels, (/** @type {any} */ robot) => ({ score: robot.brain.hz, distance: 1, side: 0, climbed: 0, upright: 1, fell: null, energy: 1, stalled: 0, crossed: null, reached: 0, seconds: 6, broke: false }));
  const asked = on.asked.length;
  await go(7000);
  assert.ok(!on.asked.slice(asked).includes("GET /api/robots/runs"), "a tab that isn't up asks for nothing");
  worker.onmessage({ data: { type: "gen", run, ms: 1000 } });
  await go(40);
  await view("Evolve");
  await go(100);
  assert.equal(worker.ended, undefined);
  assert.equal(classed("stu-rest")[0].scrollTop, 340);
  const tray = classed("stu-rest")[0].textContent;
  assert.match(tray, /On this pageClimb a step, generation 1, going/);
  assert.match(tray, /as long as this page stays open/, "and it says what would end it");
  assert.equal(button("Climb a step").getAttribute("aria-pressed"), "true");
  await tap(button("Stop"));
  assert.equal(button("Stopping…").disabled, true, "it says it heard, since the generation it's on is finished first");
  worker.onmessage({ data: { type: "done", why: "stopped" } });
  await go(40);
  assert.ok(button("Stopping…") === undefined);
  render(null, shown);
  shown = null;
  await go(40);
  assert.equal(worker.ended, true);
});

test("a line from the server isn't binned by one tap, one that can't be read says so, and one that's gone goes", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.runs = [ran(wheels, "far", "00000001"), ran(wheels, "push", "00000002")];
  await page(on);
  await view("Evolve");
  await go(200);
  on.slow = "GET /api/robots/runs/00000001";
  await tap(classed("rb-line")[0]);
  await go(40);
  assert.match(classed("stu-rest")[0].textContent, /far runReading it…$/);
  on.slow = "";
  on.arrive();
  await go(100);
  on.runs[0].gen = 2;
  await go(6100);
  assert.match(classed("rb-line")[0].textContent, /generation 3 of 3/, "the list and the line below it never say two different generations");
  await tap(button("Bin this line"));
  assert.equal(on.runs.length, 2);
  await tap(button("Keep it"));
  assert.ok(button("Bin this line") !== undefined);
  await tap(button("Bin this line"));
  await tap(button("Bin it"));
  await go(100);
  assert.deepEqual([on.runs.map((/** @type {any} */ one) => one.id), live()], [["00000002"], "far run is binned."]);
  on.broken = { status: 500, json: { error: "the hub is unwell" } };
  await tap(classed("rb-line")[0]);
  await go(100);
  assert.match(classed("stu-rest")[0].textContent, /Couldn't read that line\. The hub is unwell\./);
  on.broken = null;
  on.runs = [];
  await tap(classed("rb-line")[0]);
  await go(200);
  assert.deepEqual([live(), isBad(), classed("rb-line").length], ["That line isn't there any more.", true, 0]);
});

test("a line's answer that comes after another was picked changes nothing, a line can't be raced against itself, and off the tab no line is asked for", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.runs = [ran(wheels, "far", "00000001"), ran(wheels, "push", "00000002")];
  await page(on);
  await view("Evolve");
  await go(200);
  on.slow = "GET /api/robots/runs/00000001";
  await tap(classed("rb-line")[0]);
  await tap(classed("rb-line")[1]);
  await go(100);
  const tray = () => classed("stu-rest")[0].textContent;
  assert.match(tray(), /push run: generation 3/);
  on.slow = "";
  on.arrive();
  await go(100);
  assert.match(tray(), /push run: generation 3/, "the one he picked last is the one that's shown");
  await tap(classed("rb-pill").filter((one) => one.textContent === "far run")[0]);
  assert.equal(button("Race them").disabled, false);
  await tap(classed("rb-line")[0]);
  await go(100);
  assert.match(tray(), /far run: generation 3/);
  assert.equal(button("Race them").disabled, true);
  const before = on.asked.length;
  await tap(button("Build"));
  await go(200);
  assert.deepEqual(on.asked.slice(before).filter((/** @type {string} */ one) => one.includes("/runs")), []);
  const most = evolve.limits.nodes;
  evolve.limits.nodes = on.runs[0].tree.length;
  await view("Evolve");
  await go(200);
  assert.match(tray(), /The tree is full, so the smallest steps in it make way for new bests\./);
  evolve.limits.nodes = most;
});

test("taking a robot from a line says when its body changes too, even when only the brain was bred", async () => {
  const on = server();
  on.open = on.put("Crawler", crawler);
  const plain = ran(wheels, "far", "00000001");
  plain.bodies = false;
  for (const node of plain.tree) node.genome.body = [];
  on.runs = [plain];
  await page(on);
  await view("Evolve");
  await go(200);
  await tap(classed("rb-line")[0]);
  await go(200);
  await tap(all((one) => one.localName === "g")[0]);
  await tap(button("Make it my robot"));
  await go(2000);
  assert.deepEqual([live(), status()], ["Your robot took generation 0's body and brain. Undo puts it back.", "Saved"]);
  await tap(all((one) => one.localName === "g")[1]);
  await tap(button("Make it my robot"));
  assert.match(live(), /^Your robot took generation \d's brain\. Undo puts it back\.$/);
});

test("the phone reads a run as strictly as a robot: one wrong thing in it and it's refused, not half drawn", () => {
  const good = JSON.parse(JSON.stringify(ran(wheels, "explore", "00000001")));
  assert.deepEqual(api.readRunView(good), good);
  const from = (/** @type {(run: any) => void} */ change) => {
    const bad = JSON.parse(JSON.stringify(good));
    change(bad);
    return bad;
  };
  for (const change of [(/** @type {any} */ r) => (r.goal = "fly"), (/** @type {any} */ r) => (r.kind = "code"), (/** @type {any} */ r) => (r.hidden = 0), (/** @type {any} */ r) => (r.bodies = "yes"), (/** @type {any} */ r) => (r.seed = -1), (/** @type {any} */ r) => (r.gen = 1.5), (/** @type {any} */ r) => (r.nodes = "3"), (/** @type {any} */ r) => (r.robot = "../x"), (/** @type {any} */ r) => (r.parent = { run: "00000002" }), (/** @type {any} */ r) => (r.best = null), (/** @type {any} */ r) => (r.perMinute = "fast"), (/** @type {any} */ r) => (r.until = { gen: "3", at: null }), (/** @type {any} */ r) => delete r.why]) {
    assert.equal(api.readRunSummary(from(change)), null, String(change));
    assert.equal(api.readRuns({ runs: [from(change)], going: null }), null);
  }
  for (const change of [(/** @type {any} */ r) => delete r.tree[0].outcome.distance, (/** @type {any} */ r) => (r.tree[1].parent = "77-7"), (/** @type {any} */ r) => r.tree[0].genome.brain.pop(), (/** @type {any} */ r) => (r.tree[0].from = null), (/** @type {any} */ r) => (r.branches[0].best = "9-9"), (/** @type {any} */ r) => (r.branches[0].alive = 1), (/** @type {any} */ r) => (r.branches[1].id = 0), (/** @type {any} */ r) => (r.branches = []), (/** @type {any} */ r) => (r.base.parts[0].kind = "engine")]) assert.equal(api.readRunView(from(change)), null, String(change));
});

test("a robot that drove off is back in the middle of the picture when it's stopped, and the button that puts it back to the start says Stop", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  const canvas = () => classed("rb-canvas")[0];
  await tap(button("Try it"));
  const still = canvas().dataset.parts;
  await tap(button("Play"));
  await go(200);
  physics.x = 3;
  await go(1500);
  assert.ok(button("Pause") === undefined);
  await tap(button("Stop"));
  await go(100);
  assert.deepEqual([canvas().dataset.playing, canvas().dataset.parts], ["no", still]);
});

test("a net that had learnt something is never emptied without a word: a new sensor, more cells or another kind of brain each say so, and one Undo brings it back", async () => {
  const on = server();
  const learnt = { ...crawler, brain: { kind: "net", hz: 0.9692877862816576, hidden: 3, weights: Array(3 * 3 + 2 * (3 + 1)).fill(0.5) } };
  on.open = on.put("Crawler", learnt);
  await page(on);
  const brain = () => kept().robot.brain;
  assert.deepEqual(brain(), learnt.brain);
  await view("Brain");
  const tray = () => classed("stu-rest")[0].textContent;
  assert.match(tray(), /Beat0\.97 a second/, "a beat evolution found is a number he can read");
  assert.match(tray(), /Evolution has filled it in\./);
  await tap(button("Pattern"));
  assert.deepEqual([live(), isBad(), brain().kind], [store.brainGoneWords, true, "pattern"]);
  await go(2000);
  assert.deepEqual([live(), status()], [store.brainGoneWords, "Saved"], "it isn't gone again a second later, when it saves");
  await tap(button("Undo"));
  assert.deepEqual(brain(), learnt.brain);
  const cells = all((one) => one.localName === "input" && one.parentNode.textContent.startsWith("Cells"))[0];
  for (const more of ["4", "5", "6"]) {
    cells.value = more;
    cells.fire("input");
    await go(40);
  }
  assert.deepEqual([live(), isBad(), brain().hidden], [store.netGoneWords, true, 6]);
  assert.match(tray(), /It's empty, so it does nothing until evolution fills it in\./);
  await go(9500);
  cells.value = "7";
  cells.fire("input");
  await go(2000);
  assert.deepEqual([live().trim(), status()], [store.netGoneWords, "Saved"], "they're up for ten seconds from the last of the slide");
  await tap(button("Undo"));
  assert.deepEqual(brain(), learnt.brain, "a whole slide is one step back");
  const state = store.initial(learnt);
  const pad = store.padsOf(learnt, "body").find((/** @type {any} */ one) => one.face === "+y");
  assert.deepEqual([store.add(state, pad, "tilt").said, store.add(state, pad, "plate").said], [store.netGoneWords, null]);
  const patterned = { ...crawler, brain: { kind: "pattern", hz: 1, waves: [{ amp: 0.5, phase: 0, mid: 0 }, { amp: 0, phase: 0, mid: 0 }] } };
  assert.equal(store.setWave(store.initial(patterned), 0, { amp: 0 }).said, null, "turning a swing down himself needs no telling");
  assert.equal(store.setBrain(store.initial(crawler), { kind: "net", hz: 1, hidden: 3, weights: learnt.brain.weights.map(() => 0) }, "x").said, null, "nor does a brain with nothing in it");
});

test("the simulated Pico goes with the robot it was started for, and with the program", async () => {
  const on = server();
  const coded = (/** @type {any} */ robot) => ({ ...robot, brain: { kind: "code", source: "print(1)" } });
  on.open = on.put("Wheels", coded(wheels));
  on.put("Crawler", coded(crawler));
  await page(on);
  picos.length = 0;
  await view("Brain");
  await tap(button("Run on the simulated Pico"));
  await go(200);
  assert.ok(button("Stop the Pico") !== undefined);
  await opening("Crawler");
  assert.equal(title(), "Crawler");
  await view("Brain");
  assert.deepEqual([picos[0].closed, button("Stop the Pico") === undefined, button("Run on the simulated Pico") !== undefined], [true, true, true], "the other robot's program isn't shown as running on this one");
  await tap(button("Pattern"));
  await tap(button("Undo"));
  await tap(button("Run on the simulated Pico"));
  await go(200);
  assert.equal(picos[1].closed, false);
  await tap(button("Redo"));
  await go(40);
  assert.deepEqual([picos[1].closed, kept().robot.brain.kind], [true, "pattern"], "a brain with no program isn't driven by one");
});

test("what he'd set on the sticks is never written over because it couldn't be read", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  const [left, right] = wheels.joints.filter((/** @type {any} */ one) => one.motor !== null).map((/** @type {any} */ one) => one.id);
  on.sticks[on.open] = { [left]: { to: "rx", flip: true }, [right]: { to: "ry", flip: false } };
  const set = JSON.parse(JSON.stringify(on.sticks[on.open]));
  await page(on);
  const real = on.hub.controls;
  let fails = 1;
  on.hub.controls = (/** @type {string} */ id) => (fails-- > 0 ? Promise.resolve({ ok: false, why: "offline", words: api.offlineWords }) : real(id));
  await menu();
  await tap(button("Drive it on the TV"));
  await go(100);
  const motor = () => all((one) => one.localName === "button" && one.getAttribute("data-motor") === left)[0];
  assert.deepEqual([motor().disabled, motor().textContent], [true, "Left wheelNot known yet"]);
  assert.match(classed("rb-sheet-body")[0].textContent, /Couldn't read what you'd set here, so it can't be changed just now\. The hub didn't answer\./);
  await go(2200);
  assert.deepEqual([motor().disabled, motor().textContent], [false, `Left wheelRight stick, side to side, the other way round`], "it's read again by itself");
  await tap(motor());
  const flip = all((one) => one.localName === "input", classed("rb-stick-set")[0])[0];
  flip.checked = false;
  flip.fire("change");
  await go(100);
  assert.deepEqual(on.sticks[on.open], { ...set, [left]: { to: "rx", flip: false } }, "the other wheel's is still there");
});

test("a robot whose own sticks couldn't be read isn't called one that can't be driven", async () => {
  const on = server();
  on.open = on.put("Crawler", crawler);
  const legs = crawler.joints.filter((/** @type {any} */ one) => one.motor !== null).map((/** @type {any} */ one) => one.id);
  on.sticks[on.open] = Object.fromEntries(legs.map((/** @type {string} */ id) => [id, { to: "rx", flip: false }]));
  await page(on);
  const real = on.hub.controls;
  on.hub.controls = async () => ({ ok: false, why: "offline", words: api.offlineWords });
  await menu();
  await tap(button("Drive it on the TV"));
  await go(100);
  const start = () => all((one) => one.localName === "button" && one.textContent === "Drive it on the TV", classed("rb-sheet-body")[0])[0];
  assert.doesNotMatch(classed("rb-sheet-body")[0].textContent, /hasn't got one yet/, "that's only so of the sticks a robot starts with");
  on.hub.controls = real;
  await go(2200);
  assert.doesNotMatch(classed("rb-sheet-body")[0].textContent, /hasn't got one yet/);
  assert.equal(start().disabled, false);
  delete on.sticks[on.open];
  await tap(button("Close"));
  await menu();
  await tap(button("Drive it on the TV"));
  await go(100);
  assert.match(classed("rb-sheet-body")[0].textContent, /hasn't got one yet/);
});

test("every tilt sensor on his robot is on the simulated Pico his program runs on, and nothing says otherwise", async () => {
  const on = server();
  const two = ["tilt", "tilt"].reduce((robot, kind) => store.add({ ...store.initial(robot), mirror: false }, store.padsOf(robot, "body").find((/** @type {any} */ one) => one.face === "+y"), kind).robot, wheels);
  const names = two.parts.filter((/** @type {any} */ one) => one.kind === "tilt").map((/** @type {any} */ one) => one.id);
  assert.equal(names.length, 2);
  on.open = on.put("Tilter", { ...two, brain: { kind: "code", source: "print(1)" } });
  await page(on);
  await view("Brain");
  assert.deepEqual(classed("rb-note-warn").map((one) => one.textContent), []);
  assert.match(classed("stu-rest")[0].textContent, new RegExp(`GP16 and GP17: ${names[0]}, an MPU-6050 at 0x68GP16 and GP17: ${names[1]}, an MPU-6050 at 0x69`));
  picos.length = 0;
  await tap(button("Run on the simulated Pico"));
  await go(100);
  assert.deepEqual(picos[0].imus, [{ id: names[0], sda: 16, scl: 17, ad0: false }, { id: names[1], sda: 16, scl: 17, ad0: true }]);
});

test("a try's answer that comes after he's left Challenges is said where he is", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await view("Challenges");
  await go(100);
  on.hub.attempt = () => new Promise((resolve) => setTimeout(() => resolve({ ok: true, value: { scored: false, why: "It fell off the edge.", facts: "" } }), 500));
  await tap(all((one) => one.localName === "button" && one.textContent === "Try my robot")[1]);
  await tap(button("Build"));
  await go(700);
  assert.deepEqual([live(), isBad()], ["Climb the highest step: It fell off the edge.", true]);
});

test("a tap anywhere else shuts the menu", async () => {
  const on = server();
  await page(on);
  await tap(button("Close"));
  await menu();
  assert.equal(classed("rb-menu").length, 1);
  await tap(button("Close the list"));
  assert.equal(classed("rb-menu").length, 0);
});

test("a model that couldn't be fetched is said to be that, not one with no shape, and one tap adds one", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.hub.models = async () => ({ ok: true, value: [{ id: "gear", title: "Gear", type: "stl" }] });
  await page(on);
  const canvas = classed("rb-canvas")[0];
  const [, x, y] = JSON.parse(canvas.dataset.parts).find((/** @type {any[]} */ one) => one[0] === "body");
  for (let near = 0; near < 60 && button("Add a model from the library") === undefined; near += 4) {
    for (const type of ["pointerdown", "pointerup"]) for (const one of canvas.heard.get(type)) one({ pointerId: 1, isPrimary: true, clientX: x + near, clientY: y + near / 2, timeStamp: 1 });
    await go(40);
  }
  await tap(button("Add a model from the library"));
  await go(40);
  const real = globalThis.fetch;
  /** @type {(value: any) => void} */
  let answer = () => undefined;
  globalThis.fetch = /** @type {any} */ (() => new Promise((resolve) => (answer = resolve)));
  await tap(classed("rb-pick")[0]);
  assert.equal(classed("rb-pick")[0].disabled, true);
  answer({ ok: false });
  await go(40);
  globalThis.fetch = real;
  assert.deepEqual([classed("rb-said")[0].textContent, classed("rb-pick")[0].disabled], ["That model couldn't be fetched from the hub. Tap it to try again.", false]);
});

test("a model still being measured when its sheet is closed isn't put on the robot afterwards", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.hub.models = async () => ({ ok: true, value: [{ id: "gear", title: "Gear", type: "stl" }] });
  await page(on);
  const parts = () => JSON.parse(classed("rb-canvas")[0].dataset.parts).length;
  const canvas = classed("rb-canvas")[0];
  const stl = new Uint8Array(84 + 4 * 50);
  const view = new DataView(stl.buffer);
  view.setUint32(80, 4, true);
  const corners = [[0, 0, 0], [20, 0, 0], [0, 20, 0], [0, 0, 20]];
  [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]].forEach((face, at) => face.forEach((corner, k) => corners[corner].forEach((value, axis) => view.setFloat32(84 + at * 50 + 12 + k * 12 + axis * 4, value, true))));
  const real = globalThis.fetch;
  /** @type {(value: any) => void} */
  let answer = () => undefined;
  const picked = async () => {
    const [, x, y] = JSON.parse(canvas.dataset.parts).find((/** @type {any[]} */ one) => one[0] === "body");
    for (let near = 0; near < 60 && button("Add a model from the library") === undefined; near += 4) {
      for (const type of ["pointerdown", "pointerup"]) for (const one of canvas.heard.get(type)) one({ pointerId: 1, isPrimary: true, clientX: x + near, clientY: y + near / 2, timeStamp: 1 });
      await go(40);
    }
    await tap(button("Add a model from the library"));
    await go(40);
    globalThis.fetch = /** @type {any} */ (() => new Promise((resolve) => (answer = resolve)));
    await tap(classed("rb-pick")[0]);
  };
  const good = () => answer({ ok: true, status: 200, headers: new Headers(), arrayBuffer: async () => stl.buffer });
  const before = parts();
  try {
    await picked();
    await tap(button("Close"));
    good();
    await go(80);
    assert.equal(parts(), before);
    globalThis.fetch = real;
    await picked();
    good();
    await go(80);
    assert.equal(parts(), before + 1, "and one that's waited for is");
  } finally {
    globalThis.fetch = real;
  }
});

test("while the TV has the robot from before a change, the sheet says so beside the button that starts it again", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.driven = { driving: { robot: on.open, name: "Wheels" }, padSay: "Your controller's connected." };
  await page(on);
  await menu();
  await tap(button("Drive it on the TV"));
  await go(100);
  const sheet = () => classed("rb-sheet-body")[0].textContent;
  assert.match(sheet(), /It's on the TV now\. Your controller's connected\./);
  assert.doesNotMatch(sheet(), /as it was/);
  on.driven = { ...on.driven, older: true };
  await go(2200);
  assert.match(sheet(), /You've changed this robot since\. The TV has it as it was: press Start it again to drive it as it is now\./);
  assert.ok(button("Start it again") !== undefined);
  on.driven = { ...on.driven, driving: { robot: "0000000f", name: "Other" } };
  await go(2200);
  assert.doesNotMatch(sheet(), /as it was/, "another robot that's on isn't this one's business");
});

/** @param {string} type @param {any} [target] */
function happens(type, target = null) {
  let stopped = false;
  for (const work of [...(windowHeard.heard.get(type) ?? []), ...(doc.heard.get(type) ?? [])]) work({ type, target, preventDefault: () => (stopped = true), stopPropagation: () => undefined });
  return stopped;
}

test("a damaged file is said to be damaged, never to be empty or binned: the robot stays, a change is kept in the tab, and it saves by itself once the file's mended", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.damaged = true;
  await go(5200);
  assert.deepEqual([title(), status(), kept().id], ["Wheels", "Can't save", on.open], "it isn't called binned");
  assert.match(troubled()[0][0], /^Your saved robots can't be read: .*damaged.*left as it is\. .*this tab only.*api\/data\/robots\.json/);
  await page(on);
  assert.deepEqual([title(), status(), troubled().length], ["Wheels", "Can't save", 1], "and a reload doesn't put it away");
  await beat(3.3);
  await go(900);
  assert.deepEqual([kept().dirty, kept().robot.brain.hz, on.robots.get(on.open).robot.brain.hz], [true, 3.3, 1]);
  assert.equal(happens("beforeunload"), true, "shutting the tab now would lose it, so it asks first");
  on.damaged = false;
  await go(31_000);
  assert.deepEqual([status(), troubled(), on.robots.get(on.open).robot.brain.hz], ["Saved", [], 3.3]);
});

test("once the file's mended the first answer that says so ends the trouble: a look, a save, another screen's change in the way, or a robot that isn't there", async () => {
  const puts = (/** @type {any} */ on) => on.asked.filter((/** @type {string} */ line) => /^(PUT|POST) \/api\/robots(\/\d+)?$/.test(line)).length;
  for (const answer of ["look", "gone look", "save", "stale", "gone"]) {
    session.clear();
    const on = server();
    on.open = on.put("Wheels", wheels);
    const id = on.open;
    await page(on);
    if (answer.endsWith("look")) {
      on.damaged = true;
      await go(5200);
      assert.equal(status(), "Can't save", answer);
      on.damaged = false;
      if (answer === "gone look") on.robots.delete(id);
      await go(5200);
      assert.deepEqual([status(), troubled()], [answer === "look" ? "Saved" : "New: saves on its first change", []], answer);
      continue;
    }
    await beat(3.3);
    on.damaged = true;
    await go(900);
    assert.deepEqual([status(), troubled().length], ["Can't save", 1], `${answer}: a save finds it out as well as a look`);
    on.damaged = false;
    if (answer === "stale") on.elsewhere(id, heavier(wheels, 90));
    if (answer === "gone") on.robots.delete(id);
    const before = puts(on);
    for (let turn = 0; turn < 400 && puts(on) === before; turn += 1) await go(8);
    await go(24);
    assert.deepEqual([status(), troubled()], [answer === "save" ? "Saved" : "Not saved yet", []], answer);
  }
});

test("with the file damaged, opening another says so shortly, whether this one's saved or not, and one that couldn't be read keeps asking once at a time until it can", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.put("Crawler", crawler);
  await page(on);
  await opening("Crawler", () => (on.damaged = true));
  assert.deepEqual([title(), status(), live()], ["Wheels", "Can't save", "Couldn't open it: the hub's file of your robots is damaged."]);
  on.damaged = false;
  await go(5200);
  await beat(3.3);
  await opening("Crawler", () => (on.damaged = true));
  assert.deepEqual([title(), live()], ["Wheels", "Wheels hasn't saved yet: the hub's file of your robots is damaged. It's staying open, so nothing's lost. Try again once it says Saved."]);

  session.clear();
  const other = server();
  const lists = () => other.asked.filter((/** @type {string} */ line) => line === "GET /api/robots").length;
  other.broken = { status: 500, json: { error: "Pretend trouble" } };
  await page(other);
  Object.assign(other, { broken: null, damaged: true });
  await go(5200);
  assert.equal(status(), "Can't save", "one that was in trouble and is damaged now says which");
  Object.assign(other, { damaged: false, slow: "GET /api/robots" });
  let before = lists();
  await go(11_000);
  assert.equal(lists(), before + 1, "one ask at a time");
  other.slow = "";
  other.arrive();
  await go(200);
  assert.deepEqual([status(), troubled()], ["New: saves on its first change", []]);
  before = lists();
  await go(11_000);
  assert.equal(lists(), before, "and no more once it's been read");
});

test("a robot started while the list couldn't be read isn't put away for the last one when it can", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.damaged = true;
  await page(on);
  await menu();
  await tap(all((one) => one.localName === "button" && one.textContent === "New robot", classed("rb-menu")[0])[0]);
  await tap(classed("rb-pick")[2]);
  await beat(2.2);
  await go(8000);
  on.damaged = false;
  await go(3000);
  assert.deepEqual([title(), kept().robot.brain.hz], ["Crawler", 2.2]);
  await go(20_000);
  assert.deepEqual([title(), status(), on.robots.size], ["Crawler", "Saved", 2]);
});

test("opened while the file's damaged, or while the hub's in trouble, his robot comes by itself once the list can be read", async () => {
  for (const trouble of [{ damaged: true }, { broken: { status: 500, json: { error: "Pretend trouble" } } }]) {
    session.clear();
    const on = server();
    on.open = on.put("Wheels", wheels);
    Object.assign(on, trouble);
    await page(on);
    assert.equal(title(), "New robot");
    assert.equal(button("Close"), undefined, "it doesn't offer the starters, as if nothing had ever been saved");
    Object.assign(on, { damaged: false, broken: null });
    await go(5200);
    assert.deepEqual([title(), status(), troubled()], ["Wheels", "Saved", []]);
    assert.doesNotMatch(live(), /Couldn't/);
  }
});

test("a new robot another screen has changed since its first save went unanswered is taken up, not sent for ever, and one binned under a change he's just undone is still kept as it says", async () => {
  const on = server();
  await page(on);
  on.lose = /^POST \/api\/robots$/;
  await tap(classed("rb-pick")[1]);
  await go(900);
  on.lose = null;
  const [first] = [...on.robots.values()];
  on.elsewhere(first.id, heavier(first.robot, 95));
  await go(9000);
  assert.deepEqual([on.robots.size, status(), kept().id], [1, "Saved", first.id]);

  session.clear();
  const other = server();
  other.open = other.put("Wheels", wheels);
  await page(other);
  await beat(2.2);
  other.robots.clear();
  other.slow = `PUT /api/robots/${other.open}`;
  await go(900);
  await tap(button("Undo"));
  other.slow = "";
  other.arrive();
  await go(1800);
  assert.deepEqual([other.robots.size, status()], [1, "Saved"]);
});

test("a copy of the hub's that he once sent is only his own while he's changing the robot: once he's done it's the hub's, and it's shown", async () => {
  const mark = autosave.markOf(crawler);
  let held = keeper.heldOf(wheels, { id: "0000000a", name: "Wheels", rev: 1, tried: [mark] }, false);
  const desk = keeper.createKeeper({ hub: { get: async () => ({ ok: true, value: { id: "0000000a", name: "Wheels", rev: 2, robot: crawler } }) }, read: () => held, write: (/** @type {any} */ next) => void (held = next), show: () => undefined, say: () => undefined, changed: () => undefined });
  await desk.look();
  assert.deepEqual([held.doc.rev, held.state.robot], [2, crawler]);
});

test("a new robot whose first save went unanswered is saved once, and a save that went unanswered isn't blamed on another screen, even after a reload", async () => {
  const on = server();
  await page(on);
  on.lose = /^POST \/api\/robots$/;
  await tap(classed("rb-pick")[1]);
  await go(900);
  assert.deepEqual([on.robots.size, status()], [1, "Not saved"]);
  await page(on);
  await beat(2.2);
  on.lose = null;
  await go(3000);
  assert.deepEqual([on.robots.size, status(), kept().key], [1, "Saved", undefined]);
  on.lose = /^PUT \/api\/robots\/\d+$/;
  await beat(3.3);
  await go(900);
  assert.equal(status(), "Not saved");
  await beat(3.9);
  on.lose = null;
  await page(on);
  await go(3000);
  const [robot] = [...on.robots.values()];
  assert.deepEqual([status(), robot.robot.brain.hz], ["Saved", 3.9]);
  assert.doesNotMatch(live(), /Another screen/);
});

test("a robot's last change is sent the moment the page is left or put away, and leaving asks first only when it can't be counted on to save", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  const hz = () => on.robots.get(on.open).robot.brain.hz;
  await beat(2.2);
  assert.deepEqual([hz(), happens("beforeunload")], [1, false]);
  happens("pagehide");
  await go(16);
  assert.equal(hz(), 2.2);
  await beat(3.3);
  doc.visibilityState = "hidden";
  happens("visibilitychange");
  doc.visibilityState = "visible";
  await go(16);
  assert.equal(hz(), 3.3);
  on.down = true;
  await beat(3.9);
  await go(900);
  assert.equal(happens("beforeunload"), true);
  happens("click", { closest: () => ({ textContent: "Log in" }) });
  assert.equal(happens("beforeunload"), false, "on the way to log in the tab keeps it");
  on.down = false;
  await go(6000);
  assert.deepEqual([hz(), happens("beforeunload")], [3.9, false]);
});

test("putting the page away with a save on its way keeps the change made since at once and sends it as soon as that's answered; a hub that said no isn't asked twice", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  const puts = () => on.asked.filter((/** @type {string} */ line) => line.startsWith("PUT /api/robots/0")).length;
  on.slow = `PUT /api/robots/${on.open}`;
  await beat(2.2);
  await go(900);
  assert.equal(status(), "Saving…");
  const slide = all((one) => one.localName === "input" && one.parentNode.textContent.startsWith("Beat"))[0];
  slide.value = "3.3";
  slide.fire("input");
  happens("pagehide");
  assert.equal(kept().robot.brain.hz, 3.3, "before the page has even drawn it");
  on.slow = "";
  on.arrive();
  await go(80);
  assert.equal(on.robots.get(on.open).robot.brain.hz, 3.3, "without waiting for the page's own timer");
  on.down = true;
  await beat(3.9);
  const before = puts();
  happens("pagehide");
  await go(80);
  assert.equal(puts(), before + 1);
  on.down = false;
  await go(6000);
});

test("leaving never asks or saves when there's nothing of his to lose, and asks when the hub's said it can't keep a change before it's tried, or it's too big to be sent without the page", async () => {
  const on = server();
  on.slow = "GET /api/robots";
  await page(on);
  happens("pagehide");
  assert.equal(kept(), null, "nothing's been opened yet, so there's nothing to keep");
  on.slow = "";
  on.arrive();
  await go(200);
  await tap(classed("rb-pick")[0]);
  const posts = () => on.asked.filter((/** @type {string} */ line) => line === "POST /api/robots").length;
  happens("pagehide");
  await go(16);
  assert.equal(posts(), 0, "a robot just as it was given isn't worth a place on his list");
  on.down = true;
  await go(900);
  assert.equal(happens("beforeunload"), false);
  on.down = false;

  for (const trouble of ["damaged", "out"]) {
    session.clear();
    const other = server();
    other.open = other.put("Wheels", wheels);
    await page(other);
    other[trouble] = true;
    await go(5200);
    assert.equal(happens("beforeunload"), false, trouble);
    await beat(2.2);
    assert.equal(happens("beforeunload"), true, trouble);
  }

  const held = (/** @type {number} */ size) => ({ ...keeper.heldOf(wheels, { id: "0000000a", name: "Wheels", rev: 1 }, true), state: { ...store.initial(wheels), robot: { ...wheels, more: "x".repeat(size) } } });
  const asks = (/** @type {number} */ size) => keeper.createKeeper({ hub: {}, read: () => held(size), write: () => undefined, show: () => undefined, say: () => undefined, changed: () => undefined }).unsure();
  assert.deepEqual([asks(1000), asks(autosave.mostKeptAlive)], [false, true]);
});

test("leaving asks first with no signal, and when the robot's been changed or named since the save that's on its way", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await beat(2.2);
  assert.equal(happens("beforeunload"), false);
  Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
  assert.equal(happens("beforeunload"), true, "it hasn't failed yet, but it can't get there");
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  on.slow = `PUT /api/robots/${on.open}`;
  await go(900);
  assert.deepEqual([status(), happens("beforeunload")], ["Saving…", false]);
  await beat(3.3);
  assert.equal(happens("beforeunload"), true, "only one save goes at a time, so this one would be left behind");
  on.slow = "";
  on.arrive();
  await go(1800);
  assert.deepEqual([status(), on.robots.get(on.open).robot.brain.hz], ["Saved", 3.3]);
  on.slow = `PUT /api/robots/${on.open}`;
  await beat(3.9);
  await go(900);
  await saved();
  await tap(button("Rename"));
  const field = classed("rb-rename-field")[0];
  field.value = "Racer";
  field.fire("input");
  await go(40);
  classed("rb-rename")[0].fire("submit");
  await go(16);
  assert.deepEqual([status(), happens("beforeunload")], ["Saving…", true], "a name alone is a change too");
  on.slow = "";
  on.arrive();
  await go(1800);
  assert.deepEqual([status(), on.robots.get(on.open).name, happens("beforeunload")], ["Saved", "Racer", false]);
});

test("a plain open shows the door: his last robot to carry on with, the three ways in and his others, and it goes in on the tab he taps", async () => {
  const on = server();
  on.put("Crawler", crawler);
  on.open = on.put("Wheels", wheels);
  await page(on, null, atDoor);
  assert.equal(classed("stu-work").length, 0, "nothing inside is made until he goes in");
  assert.deepEqual(classed("stu-last-name").map((one) => one.textContent), ["Wheels"]);
  assert.deepEqual(classed("stu-card-name").map((one) => one.textContent), ["Ready-made", "Challenges", "Empty"]);
  assert.deepEqual(classed("stu-piece-name").map((one) => one.textContent).sort(), ["Crawler", "Wheels"]);
  await tap(button("For real"));
  assert.equal(classed("stu-door").length, 0);
  assert.deepEqual([title(), button("For real").getAttribute("aria-selected")], ["Wheels", "true"]);
  await tap(button("Back to the front of the studio"));
  assert.deepEqual([classed("stu-door").length, classed("stu-work")[0].hidden], [1, true]);
  await tap(button("Crawler"));
  await go(200);
  assert.deepEqual([title(), button("For real").getAttribute("aria-selected"), on.open], ["Crawler", "true", "00000001"], "another of his opens on the tab he was last on");
});

test("the door's ways in: a ready-made one, the challenges, and one plate to start from, each inside where it belongs", async () => {
  const on = server();
  await page(on, null, atDoor);
  assert.deepEqual([classed("stu-last").length, classed("rb-sheet").length], [0, 0], "nothing to carry on with, and no sheet he didn't ask for");
  await tap(classed("stu-card")[1]);
  assert.deepEqual([button("Try it").getAttribute("aria-selected"), button("Challenges").getAttribute("aria-pressed")], ["true", "true"]);
  await tap(button("Back to the front of the studio"));
  await tap(classed("stu-card")[0]);
  await tap(classed("rb-pick")[1]);
  await go(100);
  assert.deepEqual([title(), button("Build").getAttribute("aria-selected")], ["Two-wheeler", "true"]);
  await tap(button("Back to the front of the studio"));
  await go(4000);
  await tap(classed("stu-card")[2]);
  await go(100);
  assert.deepEqual([title(), kept().robot.parts.length, button("Build").getAttribute("aria-selected")], ["New robot", 1, "true"]);
});

test("the door says when his robots can't be read or opened, and stays put rather than going in on the wrong one", async () => {
  const on = server();
  on.put("Crawler", crawler);
  on.open = on.put("Wheels", wheels);
  await page(on, null, atDoor);
  const { get } = on.hub;
  on.hub.get = async () => ({ ok: false, why: "odd", words: "the hub is unwell" });
  await tap(button("Crawler"));
  await go(200);
  assert.deepEqual([classed("stu-work").length, classed("stu-note")[0].textContent], [0, "Couldn't open it: the hub is unwell."]);
  on.hub.get = get;
  on.out = true;
  await go(6000);
  assert.match(classed("stu-note")[0].textContent, /Log in/);
  assert.equal(all((one) => one.localName === "a", classed("stu-note")[0])[0].getAttribute("href"), "/#robots");
});

test("with guests here nothing of his is shown: not on the door, not inside, and what they start stays theirs to play with", async () => {
  const on = server();
  on.put("Crawler", crawler);
  on.open = on.put("Wheels", wheels);
  globalThis.fetch = guestsAt;
  await page(on, on.open);
  await go(100);
  assert.deepEqual([classed("stu-door").length, classed("stu-work")[0].hidden, classed("stu-last").length, classed("stu-pieces").length], [1, true, 0, 0], "an address with his robot in it comes back out to the door");
  assert.doesNotMatch(classed("stu-door")[0].textContent, /Wheels|Crawler/);
  assert.ok(!on.asked.includes("GET /api/parts"), "his parts drawer isn't asked for");
  await tap(classed("stu-card")[1]);
  await go(200);
  assert.deepEqual([classed("stu-door").length, title()], [0, "Four-legger"], "Challenges starts them on a ready-made one, never on his");
  await menu();
  const words = classed("stu-title-menu")[0].textContent;
  assert.match(words, /New robot/);
  assert.doesNotMatch(words, /Wheels|Crawler|All your robots|TV|project/);
});

test("Build lists the parts with how many of each, and the strip says what's to get only once it knows his drawer", async () => {
  const on = server();
  on.open = on.put("Four-legger", starters[0].robot);
  await page(on);
  const words = () => classed("stu-grip-words")[0].textContent;
  assert.equal(words(), "7 parts, 4 to print", "nothing is called missing on a guess");
  assert.deepEqual(classed("rb-tile").map((one) => one.getAttribute("aria-label") ?? one.textContent), ["Body", "Battery", "Pico", "35 mm beam, 4", "40 mm beam, 4", "Foot, 4", "SG90 servo, 8", "Add"]);
  on.hub.drawer = async () => ({ ok: true, value: [{ id: "a", name: "Raspberry Pi Pico", count: 1, place: "Drawer 1" }, { id: "b", name: "SG90 servo", count: 3, place: null }] });
  await tap(button("For real"));
  await go(40);
  assert.equal(words(), "4 to print, 2 to get", "three servos of eight and no battery box");
  assert.match(classed("stu-rest")[0].textContent, /8 × SG90 micro servoYou have 3 of the 8/);
  await tap(button("Build"));
  await tap(button("Pico"));
  assert.match(classed("rb-inspect")[0].textContent, /What forRuns its brainYoursYou have this \(Drawer 1\)/);
  await tap(button("All the parts"));
  await tap(button("SG90 servo, 8"));
  assert.match(classed("stu-rest")[0].textContent, /Front left hipGP\d+/);
});

test("a tap on Add picks the body, and a tap on one of its + marks lists what can go there, in the shelf", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await tap(button("Add"));
  assert.equal(classed("rb-inspect").length, 1);
  const canvas = classed("rb-canvas")[0];
  await go(100);
  const spots = JSON.parse(canvas.dataset.pads);
  assert.ok(spots.length > 0, canvas.dataset.pads);
  const [, x, y] = spots[0];
  const point = (/** @type {string} */ type) => canvas.heard.get(type).forEach((/** @type {any} */ work) => work({ type, clientX: x, clientY: y, pointerId: 1, isPrimary: true, timeStamp: 1, preventDefault: () => undefined }));
  point("pointerdown");
  point("pointerup");
  await go(40);
  assert.equal(classed("rb-sheet").length, 0, "no window over the robot");
  const before = kept().robot.parts.length;
  await tap(classed("rb-pick").find((one) => one.dataset.add === "strut" || one.getAttribute("data-add") === "strut"));
  assert.ok(kept().robot.parts.length > before);
  assert.equal(classed("rb-pick").length, 0);
});

test("leaving Try it stops what's playing, the stage is the same one on every tab, and a run in Evolve goes on even from the door", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  const canvas = classed("rb-canvas")[0];
  await view("Evolve");
  await tap(button("Evolve here"));
  const worker = workers.at(-1);
  await tap(button("Play"));
  await go(200);
  assert.equal(canvas.dataset.playing, "yes");
  await tap(button("Build"));
  await go(40);
  assert.deepEqual([canvas.dataset.playing, classed("rb-canvas")[0] === canvas], ["no", true]);
  await tap(button("Back to the front of the studio"));
  await go(100);
  assert.deepEqual([worker.ended, worker.sent], [undefined, ["start"]]);
  await tap(button("Try it"));
  assert.ok(button("Stop") !== undefined && classed("rb-canvas")[0] === canvas);
  assert.match(classed("stu-rest")[0].textContent, /as long as this page stays open/, "back where he left it");
});

/** @param {number} [face] */
async function tapPad(face = 0) {
  const canvas = classed("rb-canvas")[0];
  await go(100);
  const [, x, y] = JSON.parse(canvas.dataset.pads)[face];
  for (const type of ["pointerdown", "pointerup"]) for (const work of canvas.heard.get(type)) work({ type, clientX: x, clientY: y, pointerId: 1, isPrimary: true, timeStamp: 1, preventDefault: () => undefined });
  await go(40);
}
const guestsCome = async () => ((globalThis.fetch = guestsAt), await go(10_100));
const guestsGo = async () => ((globalThis.fetch = /** @type {any} */ (async () => new Response(JSON.stringify({ mode: "normal" }), { headers: { "content-type": "application/json" } }))), await go(10_100));

test("nothing starts playing after Try it is left: a Pico still starting is called off, a running one is stopped, and a race that was still being read stays off", async () => {
  const on = server();
  on.open = on.put("Wheels", { ...wheels, brain: { kind: "code", source: "print(1)" } });
  on.runs = [ran(wheels, "far", "00000001"), { ...ran(wheels, "far", "00000002"), name: "other run" }];
  await page(on);
  const playing = () => classed("rb-canvas")[0].dataset.playing;
  picos.length = 0;
  await view("Brain");
  await tap(button("Run on the simulated Pico"));
  await go(100);
  assert.deepEqual([playing(), picos[0].closed], ["yes", false]);
  await tap(button("Build"));
  await go(100);
  assert.deepEqual([playing(), picos[0].closed], ["no", true]);
  await view("Brain");
  /** @type {() => void} */
  let load = () => undefined;
  Object.assign(globalThis, { picoFiles: new Promise((resolve) => (load = () => resolve(undefined))) });
  await tap(button("Run on the simulated Pico"));
  await go(100);
  await tap(button("Build"));
  load();
  Object.assign(globalThis, { picoFiles: undefined });
  await go(300);
  assert.deepEqual([playing(), picos.at(-1).closed], ["no", true]);
  await view("Evolve");
  await go(200);
  await tap(classed("rb-line")[0]);
  await go(200);
  await tap(classed("rb-pill").filter((one) => one.textContent === "other run")[0]);
  on.slow = "GET /api/robots/runs/00000002";
  await tap(all((one) => one.localName === "button" && one.textContent.startsWith("Race"))[0]);
  await tap(button("Build"));
  on.arrive();
  await go(300);
  assert.deepEqual([playing(), button("Back to my robot") === undefined], ["no", true]);
});

test("Undo while a + is picked goes back to the parts, with nothing left that adds to a part that's gone", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await tap(button("Add"));
  await tapPad();
  await tap(classed("rb-pick").find((one) => !one.disabled));
  await tapPad();
  assert.ok(classed("rb-pick").length > 0);
  await tap(button("Undo"));
  assert.deepEqual([classed("rb-pick").length, classed("rb-tiles").length], [0, 1]);
});

test("a part says what a change there is done to: its twin too with Both sides on, and only itself with it off, and that's what happens", async () => {
  const on = server();
  on.open = on.put("Four-legger", starters[0].robot);
  await page(on);
  await tap(button("40 mm beam, 4"));
  const words = () => classed("rb-inspect")[0].textContent;
  const longs = () => kept().robot.parts.filter((/** @type {any} */ one) => one.kind === "beam").map((/** @type {any} */ one) => Math.max(...one.size)).sort();
  const tall = async (/** @type {string} */ to) => {
    const slide = all((one) => one.localName === "input" && one.parentNode.textContent.startsWith("Tall"))[0];
    slide.value = to;
    slide.fire("input");
    await go(40);
  };
  assert.match(words(), /40 mm beam × 4.*done to its twin on the other side too, all but the weight/);
  await tall("50");
  assert.deepEqual(longs(), [35, 35, 35, 35, 40, 40, 50, 50]);
  assert.match(words(), /50 mm beam × 2/);
  await tap(button("Both sides"));
  assert.match(words(), /done to this one only/);
  await tall("60");
  assert.deepEqual(longs(), [35, 35, 35, 35, 40, 40, 50, 60]);
  assert.doesNotMatch(words(), /60 mm beam × /);
});

test("guests who come while one of his is on its way, or while a run of his is up, never see either, and his run here is kept for him", async () => {
  const on = server();
  on.put("Crawler", crawler);
  on.open = on.put("Wheels", wheels);
  on.runs = [ran(wheels, "far", "00000009")];
  await page(on, null, atDoor);
  on.slow = "GET /api/robots/00000001";
  await tap(button("Crawler"));
  await guestsCome();
  on.slow = "";
  on.arrive();
  await go(200);
  assert.deepEqual([classed("stu-door").length, classed("stu-work").every((one) => one.hidden)], [1, true]);
  await guestsGo();
  await tap(button("Try it"));
  await tap(button("Evolve"));
  await tap(button("Evolve here"));
  const worker = workers.at(-1);
  await go(6000);
  on.slow = "GET /api/robots/runs";
  await go(6100);
  await guestsCome();
  await tap(classed("stu-card")[0]);
  await tap(classed("rb-pick")[1]);
  await view("Evolve");
  on.slow = "";
  on.arrive();
  await go(200);
  const tray = () => classed("stu-rest")[0].textContent;
  assert.doesNotMatch(tray(), /far run|On this page|generation 0/);
  assert.match(tray(), /The owner has a run on this page/);
  assert.deepEqual([button("Evolve here").disabled, worker.ended], [true, undefined]);
  await guestsGo();
  await view("Evolve");
  assert.match(tray(), /On this page/);
});

test("guests who come while a run of his is being replayed over a ready-made robot see that robot, and can change it without being put out", async () => {
  const on = server();
  on.runs = [ran(wheels, "far", "00000001")];
  await page(on);
  await tap(button("Close"));
  await view("Evolve");
  await go(200);
  await tap(classed("rb-line")[0]);
  await go(200);
  await tap(classed("rb-tree-node")[0]);
  await tap(button("Replay it"));
  await go(200);
  assert.ok(button("Back to my robot") !== undefined);
  await guestsCome();
  assert.deepEqual([button("Back to my robot") === undefined, classed("rb-canvas")[0].dataset.playing], [true, "no"]);
  await tap(button("Build"));
  await tap(button("Add"));
  await tapPad();
  await tap(classed("rb-pick").find((one) => !one.disabled));
  await go(100);
  assert.equal(classed("stu-door").length, 0, "their own change doesn't put them out");
});

test("a robot opened by its address isn't shown until the hub has said who's here", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  /** @type {(value: any) => void} */
  let say = () => undefined;
  globalThis.fetch = /** @type {any} */ (() => new Promise((resolve) => (say = resolve)));
  await page(on, on.open);
  const work = () => classed("stu-work")[0].getAttribute("class").split(" ").includes("rb-unsure");
  assert.equal(work(), true);
  say(new Response(JSON.stringify({ mode: "normal" }), { headers: { "content-type": "application/json" } }));
  await go(100);
  assert.deepEqual([work(), title()], [false, "Wheels"]);
});

test("a way in from the door that can't open yet, with his last change unsaved, says why", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.down = true;
  await beat(3.3);
  await go(900);
  await tap(button("Back to the front of the studio"));
  await tap(classed("stu-card")[2]);
  await go(200);
  assert.match(classed("stu-note")[0].textContent, /^Can't reach the hub.* Wheels hasn't saved yet: .*It's staying open, so nothing's lost/);
});

test("what keeps a real robot safe is in sight on For real, not folded away", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await tap(button("For real"));
  const folded = (/** @type {any} */ one) => (one === null ? false : (one.localName === "details" && one.open !== true && one.getAttribute("open") === null) || folded(one.parentNode));
  const seen = all((one) => one.nodeType === 3 && !folded(one)).map((one) => one.data).join("");
  assert.match(seen, /try yours in the air first/);
  assert.match(seen, /Don't feed that into the Pico's VSYS pin/);
  assert.match(seen, /Motors run from their own supply/);
});

test("shutting a part puts the keyboard back on its tile", async () => {
  const on = server();
  on.open = on.put("Four-legger", starters[0].robot);
  await page(on);
  /** @type {string[]} */
  const held = [];
  const { focus, querySelectorAll } = Object.getOwnPropertyDescriptors(Thing.prototype);
  Object.assign(Thing.prototype, {
    focus() {
      held.push(/** @type {any} */ (this).dataset.group ?? /** @type {any} */ (this).getAttribute("data-group") ?? "");
    },
    querySelectorAll(/** @type {string} */ wanted) {
      return all((one) => String(one.getAttribute?.("class") ?? "").split(" ").includes(wanted.slice(1)), this);
    },
  });
  try {
    await tap(button("Foot, 4"));
    held.length = 0;
    await tap(button("All the parts"));
    assert.match(held.at(-1) ?? "", /^foot:/);
  } finally {
    Object.defineProperties(Thing.prototype, { focus, querySelectorAll });
  }
});
