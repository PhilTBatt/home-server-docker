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
const pretendPhysics = 'const seen = globalThis.physics; export const ready = async () => { seen.asked += 1; if (seen.broken) throw new Error("no signal"); }; export const createSim = (robot, scene) => { seen.scenes.push(scene); const mine = { dt: seen.ticks.shift() ?? 1 / 120, steps: 0 }; seen.sims.push(mine); return { dt: mine.dt, motors: 2, step(commands) { mine.steps += 1; seen.commands.push([...commands]); }, senses(out) { out.length = 0; }, state: () => ({ x: 0, y: 0, z: 0, up: 1, pitch: 0, roll: 0, energy: 0, stalled: 0 }), pose(out) { for (const _part of robot.parts) out.push(0, 0, 0, 0, 0, 0, 10000); }, free() {} }; };';
const built = await build({
  stdin: { contents: 'export { Studio } from "./src/robots/ui/studio.tsx"; export { createHub } from "./src/robots/api.ts"; export * as keeper from "./src/robots/keeper.ts"; export * as store from "./src/robots/store.ts"; export * as evolve from "./src/robots/evolve.ts"; export * as words from "./src/robots/ui/studio.tsx"; export * as api from "./src/robots/api.ts"; export { goalOf } from "./src/robots/goals.ts"; export { driveOf } from "./src/robots/brain.ts"; export { starters } from "./src/robots/starters.ts"; export { h, render } from "preact";', resolveDir: here, loader: "ts" },
  bundle: true,
  format: "esm",
  write: false,
  logLevel: "silent",
  absWorkingDir: here,
  jsx: "automatic",
  jsxImportSource: "preact",
  plugins: [{ name: "pretend-physics", setup: (one) => (one.onResolve({ filter: /physics\/world\.js$/ }, () => ({ path: "world", namespace: "pretend" })), one.onLoad({ filter: /.*/, namespace: "pretend" }, () => ({ contents: pretendPhysics, loader: "js" }))) }],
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
  select() {}
  scrollIntoView() {}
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
const physics = { broken: false, asked: 0, ticks: /** @type {number[]} */ ([]), sims: /** @type {any[]} */ ([]), scenes: /** @type {any[]} */ ([]), commands: /** @type {number[][]} */ ([]) };
class Worked {
  constructor() {
    this.sent = /** @type {any[]} */ ([]);
    workers.push(this);
  }
  postMessage(/** @type {any} */ message) {
    this.sent.push(message.type);
  }
  terminate() {}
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
  history: { state: null, pushState: () => undefined, back: () => undefined },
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
const { Studio, createHub, keeper, store, evolve, words, api, goalOf, driveOf, starters, h, render } = await import(pathToFileURL(join(folder, "studio.mjs")).href);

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
  const made = { robots: new Map(), open: null, down: false, out: false, slow: "", arrive: null, asked: [], runs: [], boards: [], wall: { shown: true, say: "It's on the wall." }, broken: null, next: 1 };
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
    if (path === "/api/robots/drive") return [200, { driving: null, pad: "none", padSay: "No controller is connected yet." }];
    if (path === "/api/robots/runs") return [200, { runs: made.runs, going: null, paused: false, down: false, most: 24 }];
    if (path.startsWith("/api/robots/runs/")) return [200, made.runs.find((/** @type {any} */ run) => path.endsWith(run.id))];
    if (id !== undefined && one === undefined) return [404, { error: "There's no saved robot with that id" }];
    if (method === "PUT" && body.rev !== one.rev) return [409, { error: "That robot has changed since it was read", current: { rev: one.rev, name: one.name, robot: one.robot } }];
    if (method === "DELETE") return made.robots.delete(id), [200, { robots: [...made.robots.values()].map(summary), open: null, most: 30 }];
    if (method === "PUT") {
      Object.assign(one, { rev: one.rev + 1, name: body.name ?? one.name, robot: JSON.parse(JSON.stringify(body.robot ?? one.robot)) });
      return [200, { robot: summary(one), rev: one.rev }];
    }
    return [200, one];
  };
  made.hub = createHub(async (/** @type {string} */ method, /** @type {string} */ path, /** @type {any} */ body) => {
    made.asked.push(`${method} ${path}`);
    if (made.down) return null;
    if (made.out) return { status: 401, json: { error: "Log in first" } };
    if (made.broken !== null) return made.broken;
    const [status, json] = JSON.parse(JSON.stringify(answer(method, path, body)));
    if (made.slow === `${method} ${path}`) await new Promise((resolve) => (made.arrive = resolve));
    return { status, json };
  });
  return made;
}

/** @type {any} */
let shown = null;
/** @param {any} on @param {string | null} [open] */
async function page(on, open = null) {
  if (shown !== null) render(null, shown);
  shown = new Thing(1, "main");
  render(h(Studio, { hub: on.hub, open }), shown);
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
  await tap(classed("rb-name")[0]);
  await go(40);
  between();
  await tap(classed("rb-line").find((one) => one.textContent.startsWith(name)));
  await go(200);
}
const troubled = () => classed("rb-trouble").map((one) => [one.childNodes[0].textContent, one.childNodes[1]?.getAttribute("href") ?? null]);
const isBad = () => classed("rb-live")[0].getAttribute("class").split(" ").includes("rb-live-bad");
const status = () => classed("rb-status")[0].textContent;
const title = () => classed("rb-name-only")[0].textContent;
const kept = () => JSON.parse(session.get("rb-robot") ?? "null");
const motors = (/** @type {any} */ robot) => robot.joints.filter((/** @type {any} */ one) => one.motor !== null).length;
const heavier = (/** @type {any} */ robot, /** @type {number} */ grams) => ({ ...robot, parts: robot.parts.map((/** @type {any} */ one, /** @type {number} */ at) => (at === 0 ? { ...one, grams } : one)) });
const weighed = (/** @type {any} */ robot) => robot.parts[0].grams;
const wheels = starters[1].robot;
const crawler = starters[2].robot;

async function beat(/** @type {number} */ hz) {
  await tap(button("Brain"));
  const slide = all((one) => one.localName === "input" && one.parentNode.textContent.startsWith("Beat"))[0];
  slide.value = String(hz);
  slide.fire("input");
  await go(40);
}

beforeEach(async () => {
  if (shown !== null) render(null, shown);
  shown = null;
  session.clear();
  workers.length = 0;
  Object.assign(physics, { broken: false, asked: 0, scenes: [], commands: [] });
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
  await tap(button("More"));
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
  await tap(classed("rb-name")[0]);
  await tap(button("New"));
  await tap(classed("rb-pick")[1]);
  await go(100);
  assert.deepEqual([status(), motors(kept().robot)], ["Not saved yet", 2]);
  on.down = false;
  await go(3000);
  assert.deepEqual([status(), on.robots.size], ["Saved", 1]);
});

test("a tab left open shows a robot changed on another screen within seconds, and the next change there is made to the newer one", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.elsewhere(on.open, heavier(wheels, 80));
  await go(keeper.lookEveryMs + 100);
  assert.deepEqual([weighed(kept().robot), status(), live()], [80, "Saved", "Another screen changed this robot. Undo goes back to how it was here."]);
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
  await tap(classed("rb-name")[0]);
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
  await tap(classed("rb-name")[0]);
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
  await tap(classed("rb-name")[0]);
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
  await tap(classed("rb-name")[0]);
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
  await tap(button("Evolve"));
  await go(200);
  await tap(classed("rb-line")[0]);
  await go(200);
  await tap(all((one) => one.localName === "g")[0]);
  await tap(button("Make it my robot"));
  assert.deepEqual([live(), kept().robot.brain.hz], [store.tooFar, 2], "nor one the evolver stretched");
  await tap(all((one) => one.localName === "g")[1]);
  await tap(button("Make it my robot"));
  assert.match(live(), /^Your robot took generation \d's body and brain\. Undo puts it back\.$/);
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
  await tap(button("Play"));
  await go(200);
  assert.equal(live(), "The physics didn't load, so nothing can play yet. Check your signal, then press Play to try again.");
  assert.equal(isBad(), true);
  assert.deepEqual([physics.asked, physics.scenes.length], [1, 0], "it stops, and isn't asked for again and again");
  physics.broken = false;
  await tap(button("Play"));
  await go(200);
  assert.deepEqual([physics.asked, physics.scenes.length, button("Pause") !== undefined, live()], [2, 1, true, ""]);
});

test("a replay is run on the ground its run was for: the stairs, the shoves, the weight and the mark", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  on.runs = ["step", "push", "carry", "turn", "step"].map((goal, at) => ran(wheels, goal, `0000000${at + 1}`));
  await page(on);
  await tap(button("Evolve"));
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
  await tap(button("Evolve"));
  await go(200);
  await tap(classed("rb-line")[0]);
  await go(200);
  await tap(all((one) => one.localName === "g")[0]);
  await tap(button("Lounge"));
  Object.assign(physics, { scenes: [], sims: [] });
  await tap(button("Replay it"));
  await go(400);
  assert.deepEqual(physics.scenes.map((one) => one.room.name), ["Lounge"]);
  assert.match(classed("rb-readout")[0].textContent, /% of the floor$/);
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
  await tap(button("Evolve"));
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
  await tap(button("Evolve"));
  await go(200);
  const tray = () => classed("rb-body")[0].textContent;
  assert.match(tray(), /Couldn't read the server's lines\. The hub didn't answer\./);
  assert.doesNotMatch(tray(), /No lines yet/, "it can't say there are none when it couldn't look");
  await tap(button("Challenges"));
  await go(200);
  assert.match(tray(), /Couldn't read the scores\. The hub didn't answer\./);
  assert.doesNotMatch(tray(), /Nobody has scored yet/);
  await beat(2.4);
  await go(1200);
  assert.deepEqual([troubled(), status()], [[[words.awayUnsavedWords, null]], "Not saved"]);
  await tap(button("More"));
  await tap(button("Watch runs on the TV"));
  assert.deepEqual([live(), isBad()], ["The hub didn't answer.", true]);
  await tap(classed("rb-name")[0]);
  await go(100);
  assert.deepEqual(troubled().length, 1, "it's on the sheet that covers it, and only there");
  assert.match(classed("rb-sheet-body")[0].textContent, /Can't reach the hub.*Couldn't read the saved robots\. The hub didn't answer\./);
  on.down = false;
  await go(keeper.lookEveryMs + 200);
  assert.deepEqual([troubled(), status(), on.robots.get(on.open).robot.brain.hz], [[], "Saved", 2.4], "what waited is saved the moment it's back");
  assert.doesNotMatch(classed("rb-sheet-body")[0].textContent, /Couldn't read/, "and the list is read again by itself");
  await tap(button("Close"));
  assert.doesNotMatch(live(), /didn't answer/);
  await tap(button("Challenges"));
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
  globalThis.fetch = real;
  assert.deepEqual(sent, [["/api/robots", true]]);
});

test("when the login has run out there's a way to log in on the page and on every sheet, and it goes once he has", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  on.out = true;
  await go(keeper.lookEveryMs + 100);
  assert.deepEqual([troubled(), status()], [[[api.loginWords, "/#robots"]], "Not logged in"]);
  await tap(classed("rb-name")[0]);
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
  await tap(button("More"));
  await tap(button("Watch runs on the TV"));
  assert.deepEqual([live(), isBad()], [on.wall.say, true]);
  on.wall = { shown: true, say: "It's on the wall." };
  await tap(button("More"));
  await tap(button("Watch runs on the TV"));
  assert.deepEqual([live(), isBad()], ["It's on the wall.", false]);
  on.wall = { shown: false, say: "The hub's in guest mode, so no robot goes on the TV until that's off." };
  await tap(button("More"));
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
  await tap(button("Evolve"));
  await go(100);
  await tap(button("Run on the server"));
  assert.deepEqual([live(), isBad()], ["This robot is new, so it saves on its first change. Change something, then try again.", true]);
});

test("a failed copy or bin is said on the sheet it was pressed on, and one tap copies once", async () => {
  const on = server();
  on.open = on.put("Wheels", wheels);
  await page(on);
  await tap(classed("rb-name")[0]);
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
