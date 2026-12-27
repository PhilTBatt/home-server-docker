// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { cantWords, fellWords, runPretend, startPretend, workerFile } from "./drive-pretend.js";
import { createPage, paceWords, realWords, stateWords, whyNot } from "./drive-pretend-page.js";

const here = new URL(".", import.meta.url).pathname;
const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const html = read("./drive-pretend.html");
/** @typedef {import("./drive-pretend.js").State} State */
/** @type {State} */
const state = { on: true, problem: null, slow: false, dead: false, stopped: null, canDraw: true, robot: { aSecond: 12.1, makeMs: 20, wanted: true }, room: { aSecond: 0, makeMs: null, wanted: false }, at: { x: 0, y: 0, turn: 0 }, touching: null, bumps: 0 };

function fakeWorker() {
  /** @type {any[]} */
  const sent = [];
  let ended = 0;
  return { sent, ended: () => ended, postMessage: (/** @type {any} */ message) => void sent.push(message), terminate: () => void (ended += 1), onmessage: /** @type {any} */ (null), onerror: /** @type {any} */ (null) };
}

test("it hands back a stop, asks the worker to finish tidily, and says nothing about a stop it was asked for", () => {
  const worker = fakeWorker();
  /** @type {string[]} */
  const why = [];
  const run = runPretend({ make: () => worker, onStop: (words) => void why.push(words) });
  run.fault("slow", true);
  run.stop();
  run.stop();
  run.fault("lost", true);
  assert.deepEqual(worker.sent, [{ type: "fault", fault: "slow", on: true }, { type: "stop" }]);
  assert.deepEqual(why, []);
  assert.equal(worker.ended(), 0, "it's let to finish by itself, so its last request is let go of");
});

test("it says why once when it stops by itself, or couldn't start", async () => {
  /** @type {string[]} */
  const why = [];
  const taken = fakeWorker();
  runPretend({ make: () => taken, onStop: (words) => void why.push(words) });
  const listen = taken.onmessage;
  listen({ data: { type: "stopped", why: "Another one has started" } });
  assert.deepEqual([why, taken.ended(), taken.onmessage], [["Another one has started"], 1, null]);
  const missing = fakeWorker();
  runPretend({ make: () => missing, onStop: (words) => void why.push(words) });
  missing.onerror({});
  const fell = fakeWorker();
  runPretend({ make: () => fell, onStop: (words) => void why.push(words) });
  fell.onmessage({ data: { type: "state", state } });
  fell.onerror({});
  runPretend({ make: () => { throw new Error("none"); }, onStop: (words) => void why.push(words) });
  await Promise.resolve();
  assert.deepEqual(why.slice(1), [cantWords, fellWords, cantWords]);
});

test("the way in for the drive page is exactly what the contract says", () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  /** @type {{ address: URL, options: object }[]} */
  const made = [];
  Object.defineProperty(globalThis, "Worker", { configurable: true, value: class { constructor(/** @type {URL} */ address, /** @type {object} */ options) { made.push({ address, options }); Object.assign(this, fakeWorker()); } } });
  try {
    const got = startPretend({ onStop: () => undefined });
    assert.deepEqual(Object.keys(got), ["stop"]);
    got.stop();
    startPretend().stop();
  } finally {
    if (had === undefined) Reflect.deleteProperty(globalThis, "Worker");
    else Object.defineProperty(globalThis, "Worker", had);
  }
  assert.equal(made[0]?.address.href, new URL(workerFile, import.meta.url).href);
  assert.deepEqual(made[0]?.options, { type: "module" });
});

test("the page keeps to the hub's security header: its own files, nothing inline", () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map(([, attributes = "", inner = ""]) => [attributes.trim(), inner.trim()]), [['type="module" src="drive-pretend-page.js"', ""]]);
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, name]) => name), ["style.css", "drive-pretend.css"]);
  assert.doesNotMatch(html, /\sstyle=|\son\w+=|https?:/);
  for (const name of readdirSync(here).filter((one) => one.endsWith(".css") && one !== "drive-pretend.css")) assert.doesNotMatch(read(`./${name}`), /\.dp-/, name);
  const css = read("./drive-pretend.css");
  for (const [, name] of html.matchAll(/class="(dp-[a-z]+)"/g)) assert.ok(css.includes(`.${name}`) || ["dp-now", "dp-head"].includes(String(name)), String(name));
});

const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => String(id));
/** @param {(method: string, path: string) => { status: number, body: unknown } | null} hub @param {(path: string) => Promise<void> | undefined} [hold] */
function openPage(hub, hold = () => undefined) {
  /** @type {Record<string, any>} */
  const parts = Object.fromEntries(ids.map((id) => [id, { focus: () => void (focused = id), hidden: false, disabled: false, textContent: "", heard: /** @type {Record<string, () => void>} */ ({}), addEventListener(/** @type {string} */ name, /** @type {() => void} */ run) { this.heard[name] = run; } }]));
  const boxes = [...html.matchAll(/data-fault="(\w+)"/g)].map(([, fault]) => ({ dataset: { fault }, checked: false, heard: /** @type {Record<string, () => void>} */ ({}), addEventListener(/** @type {string} */ name, /** @type {() => void} */ run) { this.heard[name] = run; } }));
  let focused = "";
  /** @type {string[]} */
  const asked = [];
  /** @type {any[]} */
  const runs = [];
  let awake = 0;
  let shown = () => {};
  const page = createPage({
    find: (id) => {
      assert.ok(parts[id] !== undefined, `${id} is on the page`);
      return parts[id];
    },
    faults: () => boxes,
    run: (given = {}) => {
      const one = { given, stopped: 0, faults: /** @type {any[]} */ ([]), stop: () => void (one.stopped += 1), fault: (/** @type {string} */ fault, /** @type {boolean} */ on) => void one.faults.push([fault, on]) };
      runs.push(one);
      return one;
    },
    fetch: async (address, init = {}) => {
      const line = `${init.method} ${address}${init.body === undefined ? "" : ` ${init.body}`}`;
      asked.push(line);
      await hold(address);
      const got = hub(String(init.method), address);
      if (got === null) throw new Error("away");
      return new Response(JSON.stringify(got.body), { status: got.status });
    },
    awake: async () => {
      awake += 1;
      return { release: async () => void (awake -= 1) };
    },
    whenShown: (run) => (shown = run),
  });
  return { focused: () => focused, page, parts, boxes, asked, runs, awake: () => awake, shown: () => shown(), hiddenIds: () => ["dp-start", "dp-stop", "dp-drive", "dp-views", "dp-faults", "dp-slow"].filter((id) => parts[id].hidden) };
}
const off = { status: 200, body: { on: false, want: "real" } };
const on = { status: 200, body: { on: true, want: "pretend" } };

test("start turns drive mode on with the pretend robot and runs it, and stop puts both away", async () => {
  let look = off;
  const it = openPage((method, path) => (path === "/api/drive/start" ? (look = on) : path === "/api/drive/stop" ? off : look));
  assert.deepEqual([it.parts["dp-state"].textContent, it.hiddenIds()], ["Not running", ["dp-stop", "dp-drive", "dp-views", "dp-faults", "dp-slow"]]);
  await it.page.start();
  assert.deepEqual(it.asked, ["GET /api/drive", 'POST /api/drive/start {"robot":"pretend"}']);
  assert.deepEqual([it.runs.length, it.hiddenIds()], [1, ["dp-start", "dp-slow"]]);
  await it.page.start();
  assert.equal(it.runs.length, 1, "never two");
  await Promise.resolve();
  assert.equal(it.awake(), 1, "the screen's kept awake");
  it.runs[0].given.onState({ ...state, slow: true });
  assert.deepEqual([it.parts["dp-state"].textContent, it.parts["dp-robot"].textContent, it.parts["dp-room"].textContent, it.parts["dp-slow"].hidden], ["Ready to drive", "12 pictures a second", "Nobody's watching", false]);
  const box = /** @type {any} */ (it.boxes.find((one) => one.dataset.fault === "tipped"));
  box.checked = true;
  box.heard.change();
  assert.deepEqual(it.runs[0].faults, [["tipped", true]]);
  await it.page.stop();
  assert.deepEqual([it.runs[0].stopped, box.checked, it.awake(), it.asked.at(-1)], [1, false, 0, "POST /api/drive/stop {}"]);
  assert.equal(it.parts["dp-state"].textContent, "Stopped");
  it.runs[0].given.onState(state);
  assert.equal(it.parts["dp-state"].textContent, "Stopped", "a late word from it changes nothing");
});

test("started again straight after a stop, it waits for the stop to land first", async () => {
  /** @type {() => void} */
  let land = () => {};
  const it = openPage((_, path) => (path === "/api/drive/start" || path === "/api/drive" ? on : off), (path) => (path.endsWith("/stop") ? new Promise((done) => (land = () => done(undefined))) : undefined));
  await it.page.start();
  const stopping = it.page.stop();
  const starting = it.page.start();
  await new Promise((done) => setImmediate(done));
  assert.equal(it.asked.at(-1), "POST /api/drive/stop {}");
  land();
  await Promise.all([stopping, starting]);
  assert.equal(it.asked.at(-1), 'POST /api/drive/start {"robot":"pretend"}');
  assert.equal(it.focused(), "dp-stop", "and whoever's using a keyboard is on the button that's there now");
});

test("it never takes over from the real robot without a second tap, and stopping never turns the real one off", async () => {
  let look = { status: 200, body: { on: true, want: "real" } };
  const it = openPage((_, path) => (path === "/api/drive/start" ? on : look));
  await it.page.start();
  assert.deepEqual([it.runs.length, it.parts["dp-state"].textContent, it.parts["dp-start"].textContent], [0, realWords, "Use the pretend one instead"]);
  assert.equal(it.asked.some((line) => line.startsWith("POST")), false);
  await it.page.start();
  assert.equal(it.runs.length, 1);
  await it.page.stop();
  assert.equal(it.asked.some((line) => line.includes("/stop")), false, "somebody put the real one back meanwhile");
});

test("guests, a lockdown, the switch being off, no login and no hub are each said, with nothing started", async () => {
  /** @type {[{ status: number, body: unknown } | null, string][]} */
  const cases = [
    [{ status: 409, body: { error: "Not while guests are here" } }, "Not while guests are here"],
    [{ status: 423, body: { error: "The hub is locked down" } }, "The hub is locked down"],
    [{ status: 404, body: { error: "Drive mode is switched off" } }, "Drive mode is switched off"],
    [{ status: 401, body: {} }, "This device isn't logged in to the hub"],
    [null, "Can't reach the hub"],
  ];
  for (const [answer, words] of cases) {
    for (const path of ["/api/drive", "/api/drive/start"]) {
      const it = openPage((_, asked) => (asked === path ? answer : off));
      await it.page.start();
      assert.deepEqual([it.parts["dp-state"].textContent, it.runs.length, it.parts["dp-start"].hidden, it.parts["dp-start"].disabled, it.awake()], [words, 0, false, false, 0]);
    }
  }
  assert.equal(whyNot({ code: 500, body: null }), "The hub said no (500)");
});

test("when it stops by itself the page says why and offers Start again", async () => {
  const it = openPage((_, path) => (path === "/api/drive/start" ? on : off));
  await it.page.start();
  it.runs[0].given.onStop("A pretend robot has started somewhere else");
  assert.deepEqual([it.parts["dp-state"].textContent, it.parts["dp-start"].hidden, it.page.running()], ["A pretend robot has started somewhere else", false, false]);
  it.shown();
  await Promise.resolve();
  assert.equal(it.awake(), 0);
});

test("the words for how it's doing", () => {
  assert.equal(stateWords({ ...state, on: false }).words, "Waiting for drive mode");
  assert.equal(stateWords({ ...state, problem: "The hub is locked down" }).words, "The hub is locked down");
  assert.equal(stateWords({ ...state, stopped: "tipped" }).words, "It's tipped over");
  assert.equal(paceWords({ aSecond: 3.4, makeMs: 200, wanted: true }, true), "3.4 pictures a second");
  assert.equal(paceWords({ aSecond: 0, makeMs: null, wanted: true }, true), "Getting ready");
  assert.equal(paceWords({ aSecond: 0, makeMs: null, wanted: true }, false), "This device can't draw it");
});

test("the 3D and the robot are in the worker's file alone, which names no other site, keeps nothing and uses no engine of the studio's", async () => {
  const built = await build({ entryPoints: ["src/drive-pretend-worker.tsx"], bundle: true, minify: true, format: "esm", target: "es2020", legalComments: "none", write: false, logLevel: "silent", absWorkingDir: here, metafile: true });
  const inputs = Object.keys(built.metafile.inputs);
  assert.ok(inputs.some((name) => name.includes("node_modules/three/")));
  assert.deepEqual([...new Set(inputs.filter((name) => name.startsWith("node_modules/")).map((name) => name.split("/")[1]))], ["three"], "no other package");
  assert.equal(inputs.some((name) => /rapier|physics|src\/robots/.test(name)), false);
  const mine = inputs.filter((name) => !name.startsWith("node_modules/")).map((name) => read(`./${name}`));
  for (const text of [...mine, read("./drive-pretend.js"), read("./drive-pretend-page.js")]) {
    assert.doesNotMatch(text, /https?:|localStorage|indexedDB|caches|console\.|\.innerHTML|WebSocket|RTCPeer/);
    assert.doesNotMatch(text, /^\s*\/\/(?! @ts-check)|\/\*(?!\*)/m, "no comments");
  }
  for (const name of ["./drive-pretend.js", "./drive-pretend-page.js"]) assert.doesNotMatch(read(name), /from "three|dist\/(?!drive-pretend-worker)/);
});
