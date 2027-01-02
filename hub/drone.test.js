// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test, { mock } from "node:test";
import { buttons } from "./drive-shared.js";
import { createEars, earWords, howTo, mainButton, noWords, paces, rcOf, startDrone, stateWords, usedKind } from "./drone.js";
import { createDrone } from "./drone-pretend.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const held = (more = {}) => /** @type {any} */ ({ kind: "keys", name: "Keyboard", go: true, drive: 0, slide: 0, spin: 0, buttons: 0, ...more });
const look = (more = {}) => ({ ...createDrone().look(), ...more });
const settle = async () => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
};
test.afterEach(() => mock.timers.reset());

test("the sticks are turned into the drone's own words, and only while they're held to go", () => {
  assert.equal(rcOf(null, 1), "rc 0 0 0 0");
  assert.equal(rcOf(held({ go: false, drive: 1, y: 1 }), 1), "rc 0 0 0 0");
  assert.equal(rcOf(held({ slide: -0.5, drive: 1, y: 0.25, spin: -1 }), 1), "rc -50 100 25 -100");
  assert.equal(rcOf(held({ drive: 1 }), paces[0]?.share ?? 0), "rc 0 35 0 0");
  assert.equal(rcOf(held({ drive: 7 }), 1), "rc 0 100 0 0");
});

test("the big button does what makes sense now, and what's wrong is said in plain words", () => {
  assert.deepEqual(mainButton(look()), { words: "Take off", does: "takeoff", ready: true });
  assert.deepEqual(mainButton(look({ phase: "rising" })), { words: "Land", does: "land", ready: true });
  assert.equal(mainButton(look({ phase: "landing" })).ready, false);
  assert.deepEqual(mainButton(look({ phase: "knocked" })), { words: "Pick it up", does: "again", ready: true });
  assert.equal(mainButton(look({ phase: "falling" })).ready, false);
  assert.equal(stateWords(look(), false), null);
  for (const [state, lost, words] of /** @type {[any, boolean, RegExp][]} */ ([[look({ phase: "knocked" }), false, /^Knocked down/], [look({ why: "battery", phase: "landing" }), false, /landing itself/], [look({ why: "battery" }), false, /too low/], [look({ why: "quiet" }), false, /landed itself/], [look(), true, /^Lost signal/], [look({ touched: "ceiling" }), false, /ceiling/], [look({ touched: "wall" }), false, /something/]])) assert.match(stateWords(state, lost)?.words ?? "", words);
  assert.notEqual(noWords("error low battery"), "");
  assert.equal(noWords("error busy"), "");
});

test("how to fly it is for what's in your hand, and the words match what the sticks do", () => {
  const there = (/** @type {any[]} */ ...kinds) => kinds.map((kind) => ({ kind }));
  assert.equal(usedKind(there("keys", "touch"), null), "touch");
  assert.equal(usedKind(there("keys", "pad"), null), "pad");
  assert.equal(usedKind(there("pad", "nunchuk"), null), "nunchuk");
  assert.equal(usedKind(there("pad"), held()), "keys");
  assert.equal(usedKind([], null), "keys");
  for (const { rows } of Object.values(howTo)) for (const name of ["Fly", "Up and down", "Turn"]) assert.ok(rows.some(([what]) => what === name), name);
});

/** @param {(path: string, body: any, signal?: AbortSignal) => any} answer @param {(word: string) => Promise<string>} [tell] */
function earsWith(answer, tell = async () => "ok") {
  /** @type {any[]} */
  const asked = [], /** @type {any[]} */ changes = [], /** @type {any[]} */ heard = [];
  /** @type {number[]} */
  const waits = [];
  let named = 0;
  const ears = createEars({
    name: () => `page-one-${(named += 1)}`,
    tell,
    heard: (word, reply) => void heard.push([word, reply]),
    changed: (now) => void changes.push(now),
    ask: async (path, body, signal) => {
      asked.push([path, body, signal]);
      return (await answer(path, body, signal)) ?? new Promise((_, no) => signal?.addEventListener("abort", () => no(new Error("aborted"))));
    },
    pause: async (ms, signal) => {
      waits.push(ms);
      if (waits.length > 1) await new Promise((done) => signal.addEventListener("abort", done));
    },
  });
  return { ears, asked, changes, heard, waits };
}

test("a word from Jarvis is flown and answered, and the next is asked for before that one's done, so a stop gets through", async () => {
  /** @type {((reply: string) => void)[]} */
  const done = [];
  const words = [{ n: 5, word: "forward 200" }, { n: 6, word: "stop" }];
  const one = earsWith((path) => (path === "next" ? (words.length > 0 ? { status: 200, body: words.shift() } : null) : { status: 200, body: {} }), () => new Promise((end) => done.push(end)));
  one.ears.start();
  one.ears.start();
  await settle();
  assert.deepEqual(one.asked.filter(([path]) => path === "next").map(([, body]) => body.after), [0, 5, 6]);
  assert.deepEqual(one.heard, [["forward 200", null], ["stop", null]]);
  done[1]?.("ok");
  await settle();
  assert.deepEqual(one.asked.at(-1), ["did", { id: "page-one-1", n: 6, reply: "ok" }, undefined]);
  assert.equal(one.changes.at(-1), "listening");
  one.ears.stop();
  await settle();
  assert.equal(one.asked.filter(([path]) => path === "next").length, 3, "a page that's stopped asks no more");
  done[0]?.("error landing");
  await settle();
  assert.deepEqual(one.asked.at(-1), ["did", { id: "page-one-1", n: 5, reply: "error landing" }, undefined], "how it went is still told, on a signal the stop doesn't end");
  one.ears.start();
  await settle();
  assert.equal(one.asked.at(-1)[1].id, "page-one-2", "shown again it's a new page, so it gets the drone back");
});

test("another page taking over ends it, a hub that's away is tried again soon, and one that says no is left longer", async () => {
  const gone = earsWith(() => ({ status: 200, body: { gone: true } }));
  gone.ears.start();
  await settle();
  assert.deepEqual([gone.asked.length, gone.changes.at(-1)], [1, "taken"]);
  for (const [status, ms] of /** @type {[number, number][]} */ ([[502, 3000], [409, 30_000], [401, 30_000]])) {
    const off = earsWith(() => ({ status, body: null }));
    off.ears.start();
    await settle();
    assert.deepEqual([off.changes.at(-1), off.waits[0]], ["off", ms], String(status));
    off.ears.stop();
  }
  for (const ears of /** @type {const} */ (["waiting", "listening", "taken", "off"])) assert.ok(earWords(ears).length > 20);
});

class Part extends EventTarget {
  textContent = "";
  hidden = false;
  disabled = false;
  checked = false;
  /** @type {Record<string, string>} */
  dataset = {};
  /** @type {Record<string, string>} */
  said = {};
  /** @type {Set<string>} */
  classes = new Set();
  classList = { toggle: (/** @type {string} */ name, /** @type {boolean} */ on) => void (on ? this.classes.add(name) : this.classes.delete(name)) };
  /** @type {any[]} */
  rows = [];
  setAttribute(/** @type {string} */ name, /** @type {string} */ value) {
    this.said[name] = value;
  }
  replaceChildren(/** @type {any[]} */ ...rows) {
    this.rows = rows;
  }
}

async function openPage({ draws = true } = {}) {
  mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: 1000 });
  const html = read("./drone.html");
  /** @type {Record<string, Part>} */
  const parts = Object.fromEntries([...html.matchAll(/id="(dro-[a-z]+)"([^>]*)/g)].map(([, id, rest]) => [id, Object.assign(new Part(), { hidden: /\bhidden\b/.test(rest ?? "") })]));
  const boxes = [...html.matchAll(/data-fault="([a-z]+)"/g)].map(([, fault]) => Object.assign(new Part(), { dataset: { fault } }));
  const page = /** @type {any} */ (new EventTarget());
  /** @type {(() => void)[]} */
  let frames = [];
  /** @type {any[]} */
  const drawn = [], /** @type {any[]} */ asked = [];
  page.document = Object.assign(new EventTarget(), { hidden: false, visibilityState: "visible", hasFocus: () => true, body: new Part(), getElementById: (/** @type {string} */ id) => parts[id] ?? null, querySelectorAll: () => boxes, createElement: () => new Part() });
  page.navigator = { getGamepads: () => [] };
  page.performance = { now: () => Date.now() };
  page.matchMedia = () => ({ matches: false });
  page.setInterval = setInterval;
  page.requestAnimationFrame = (/** @type {() => void} */ run) => void frames.push(run);
  page.fetch = (/** @type {string} */ address, /** @type {any} */ init) => {
    asked.push([address, JSON.parse(init.body)]);
    return new Promise((_, no) => init.signal.addEventListener("abort", () => no(new Error("aborted"))));
  };
  const ready = startDrone(page, { view: async () => {
    if (!draws) throw new Error("no graphics");
    return { draw: (state, eyes) => void drawn.push({ ...state, eyes }), free() {} };
  } });
  await ready;
  const go = async (/** @type {number} */ ms) => {
    for (let gone = 0; gone < ms; gone += 20) {
      mock.timers.tick(20);
      const now = frames;
      frames = [];
      if (!page.document.hidden) for (const run of now) run();
      else frames = now;
      await settle();
    }
  };
  const key = (/** @type {string} */ code, /** @type {boolean} */ on) => page.dispatchEvent(Object.assign(new Event(on ? "keydown" : "keyup", { cancelable: true }), { code, repeat: false }));
  const tap = async (/** @type {string} */ code) => {
    key(code, true);
    key(code, false);
    await go(60);
  };
  const click = (/** @type {string} */ id) => parts[id]?.dispatchEvent(new Event("click"));
  const hide = (/** @type {boolean} */ on) => {
    Object.assign(page.document, { hidden: on, visibilityState: on ? "hidden" : "visible" });
    page.document.dispatchEvent(new Event("visibilitychange"));
  };
  return { parts, boxes, page, drawn, asked, go, key, tap, click, hide };
}

test("the page takes off, flies with the keys, swaps its view and lands", async () => {
  const { parts, drawn, go, key, tap, click } = await openPage();
  await go(40);
  assert.deepEqual([parts["dro-go"]?.textContent, parts["dro-go"]?.disabled, parts["dro-wait"]?.hidden], ["Take off", false, true]);
  click("dro-go");
  await go(3500);
  assert.deepEqual([parts["dro-go"]?.textContent, parts["dro-high"]?.textContent, drawn.at(-1).phase], ["Land", "80 cm up", "flying"]);
  const was = drawn.at(-1);
  key("Space", true);
  key("KeyW", true);
  await go(1200);
  assert.ok(drawn.at(-1).y > was.y + 150, "forwards");
  assert.equal(parts["dro-hint"]?.hidden, true, "the hint goes once you've flown");
  key("KeyW", false);
  key("Space", false);
  await go(2000);
  assert.ok(drawn.at(-1).speed < 30, "let go and it stops");
  await tap("KeyV");
  assert.deepEqual([drawn.at(-1).eyes, parts["dro-eyes"]?.said["aria-pressed"]], [true, "true"]);
  await tap("Equal");
  assert.deepEqual([parts["dro-pace"]?.textContent, parts["dro-pace"]?.said["aria-label"]], ["Medium", "Speed: Medium"]);
  await tap("KeyM");
  await go(4000);
  assert.deepEqual([drawn.at(-1).phase, parts["dro-go"]?.textContent], ["down", "Take off"]);
});

test("hiding the page lands it and stops listening for Jarvis, and it listens again when it's back", async () => {
  const { asked, drawn, go, click, hide } = await openPage();
  await go(40);
  assert.deepEqual([asked.length, asked[0][0], asked[0][1].after], [1, "/api/drone/next", 0]);
  assert.match(asked[0][1].id, /^[a-z0-9-]{8,40}$/, "a name the hub takes");
  click("dro-go");
  await go(3000);
  hide(true);
  await go(4000);
  assert.equal(asked.length, 1);
  hide(false);
  await go(40);
  assert.equal(drawn.at(-1).phase, "down");
  assert.equal(asked.length, 2);
});

test("each thing that goes wrong is said, and Start again puts it all right", async () => {
  const { parts, boxes, drawn, go, click } = await openPage();
  await go(40);
  click("dro-go");
  await go(3000);
  const lost = boxes.find((box) => box.dataset.fault === "lost");
  assert.ok(lost !== undefined);
  lost.checked = true;
  lost.dispatchEvent(new Event("change"));
  await go(200);
  assert.deepEqual([parts["dro-said"]?.hidden, parts["dro-said"]?.dataset.warn], [false, "true"]);
  await go(7000);
  assert.equal(drawn.at(-1).phase, "down");
  click("dro-more");
  assert.equal(parts["dro-panel"]?.hidden, false);
  click("dro-again");
  await go(40);
  assert.deepEqual([lost.checked, parts["dro-said"]?.hidden, parts["dro-panel"]?.hidden, parts["dro-more"]?.said["aria-expanded"]], [false, true, true, "false"]);
  click("dro-go");
  await go(3000);
  assert.equal(drawn.at(-1).phase, "flying");
  assert.deepEqual(boxes.map((box) => box.dataset.fault), ["lost", "flat", "draught", "blind"]);
});

test("a browser that can't draw the room says so and never flies", async () => {
  const { parts, go, click } = await openPage({ draws: false });
  await go(40);
  assert.match(parts["dro-wait"]?.textContent ?? "", /can't draw/);
  assert.equal(parts["dro-go"]?.disabled, true);
  click("dro-go");
  await go(1000);
  assert.equal(parts["dro-high"]?.textContent, "0 cm up");
});

test("the page is joined up: every file it names is there, its drawing is built, and Drive mode has a way in", () => {
  const html = read("./drone.html");
  for (const [, file] of html.matchAll(/(?:href|src)="([a-z/-]+[a-z0-9-]*\.(?:css|js|html|png))"/g)) assert.ok(existsSync(new URL(`./${file}`, import.meta.url)), file);
  assert.ok(read("./drone.js").includes('import("./dist/drone-view.js")') && existsSync(new URL("./src/drone-view.tsx", import.meta.url)));
  assert.ok(read("./drive.html").includes('<a id="drv-drone" href="drone.html">') && read("./drive.js").includes('"drv-drone": "drone.html"'));
  assert.doesNotMatch(html, /<script(?![^>]* src=)|style=/);
  assert.equal(buttons.menu, 2);
});
