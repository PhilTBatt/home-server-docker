// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const built = await build({ entryPoints: [new URL("./src/studio/back.ts", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
const { arrive, backLink, createBack, goBack, pastOver, stayedMs, stepsToApp } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

/**
 * @param {unknown[]} [states]
 */
function page(states = [null]) {
  const entries = [...states];
  let at = entries.length - 1;
  let left = false;
  /** @type {(() => void)[]} */
  const waiting = [];
  /** @type {(() => void)[]} */
  const heard = [];
  /** @type {(() => void)[]} */
  const slow = [];
  let pushes = 0;
  const go = (/** @type {number} */ by) => waiting.push(() => {
    if (at + by < 0) left = true;
    else if (at + by < entries.length) {
      at += by;
      for (const work of heard) work();
    }
  });
  const history = {
    get state() {
      return entries[at];
    },
    pushState: (/** @type {unknown} */ state) => {
      entries.splice(at + 1, entries.length, state);
      at += 1;
      pushes += 1;
    },
    back: () => go(-1),
    go,
  };
  const open = createBack({
    history,
    addEventListener: (/** @type {string} */ _type, /** @type {() => void} */ work) => heard.push(work),
    setTimeout: (/** @type {() => void} */ work, /** @type {number} */ ms) => (ms === 0 ? waiting : slow).push(work),
  });
  const settle = () => {
    for (let turn = 0; turn < 50 && waiting.length > 0; turn++) waiting.shift()?.();
    assert.equal(waiting.length, 0, "it settles");
  };
  /** @type {string[]} */
  const up = [];
  const layer = (/** @type {string} */ name) => {
    up.push(name);
    const gone = open(() => {
      up.splice(up.indexOf(name), 1);
      gone();
    });
    return () => {
      up.splice(up.indexOf(name), 1);
      gone();
    };
  };
  return { layer, settle, up, back: (times = 1) => {
    for (let time = 0; time < times; time++) go(-1);
    settle();
  }, history, wait: () => (waiting.push(...slow.splice(0)), settle()), pushes: () => pushes, steps: () => [at, entries.length], state: () => entries[at], left: () => left };
}

test("any studio's Back closes the top sheet first and leaves only when nothing's open", () => {
  const one = page();
  one.layer("Saved builds");
  one.layer("Sources");
  one.settle();
  assert.deepEqual([one.steps(), one.state()], [[2, 3], { over: true, deep: 2 }], "each sheet has a step of its own");
  one.back();
  assert.deepEqual([one.up, one.steps()[0]], [["Saved builds"], 1]);
  one.back();
  assert.deepEqual([one.up, one.steps()[0], one.left()], [[], 0, false]);
  one.back();
  assert.equal(one.left(), true);
});

test("a Back never has to put a step in again, because Chrome's own Back button jumps over a page that did that untouched and leaves the studio", () => {
  const one = page([{ app: true }]);
  one.layer("inside");
  one.layer("a part");
  one.layer("menu");
  one.settle();
  assert.deepEqual([one.pushes(), stepsToApp(one.state())], [3, -4], "and the arrow still knows its way over all of them");
  one.back();
  one.back();
  assert.deepEqual([one.up, one.steps()[0], one.pushes()], [["inside"], 1, 3]);
});

test("two Backs with no gap close two things, and don't leave", () => {
  const one = page();
  one.layer("inside");
  one.layer("a part");
  one.settle();
  one.back(2);
  assert.deepEqual([one.up, one.steps()[0], one.left()], [[], 0, false]);
  one.back();
  assert.equal(one.left(), true);
});

test("several closed at once take all their steps back, and so does a reload with several open", () => {
  const one = page();
  const inside = one.layer("inside");
  const part = one.layer("a part");
  one.settle();
  part();
  inside();
  one.settle();
  assert.deepEqual([one.steps()[0], one.left()], [0, false]);
  const again = page([null, { over: true }, { over: true, deep: 2 }]);
  again.layer("inside");
  again.settle();
  assert.deepEqual([again.up, again.steps()[0]], [["inside"], 1]);
});

test("going to another studio takes every step back first, and if he's asked and stays, what's open has its steps again", () => {
  const one = page();
  one.layer("inside");
  one.layer("menu");
  one.settle();
  /** @type {number[]} */
  const at = [];
  pastOver({ history: one.history }, () => at.push(/** @type {number} */ (one.steps()[0])));
  one.settle();
  assert.deepEqual([at, one.up, one.steps()[0]], [[0], ["inside", "menu"], 0], "nothing's put back while the page is going");
  one.wait();
  assert.ok(stayedMs >= 1000);
  assert.equal(one.steps()[0], 2);
  one.back();
  assert.deepEqual([one.up, one.left()], [["inside"], false]);
});

test("closing a sheet by hand takes its step back with it", () => {
  const one = page();
  const shut = one.layer("Parts");
  one.settle();
  shut();
  one.settle();
  assert.deepEqual(one.steps(), [0, 2]);
});

test("opened from the app, the mark rides on the step and the arrow goes back over it", () => {
  /** @type {string[]} */
  const put = [];
  const view = { location: { pathname: "/pc.html", search: "?from=app", hash: "" }, history: { state: /** @type {unknown} */ (null), replaceState: (/** @type {unknown} */ next, /** @type {string} */ _title, /** @type {string} */ address) => ((view.history.state = next), put.push(address)) } };
  arrive(view);
  assert.deepEqual([view.history.state, put], [{ app: true }, ["/pc.html"]]);
  const one = page([view.history.state]);
  one.layer("menu");
  one.settle();
  assert.deepEqual([one.state(), stepsToApp(one.state())], [{ over: true, app: true }, -2]);
  assert.equal(stepsToApp(null), null);

  /** @type {number[]} */
  const went = [];
  Object.defineProperty(globalThis, "history", { configurable: true, value: { state: { app: true }, go: (/** @type {number} */ by) => went.push(by) } });
  const click = (/** @type {object} */ keys = {}) => {
    let stopped = false;
    goBack({ ctrlKey: false, metaKey: false, shiftKey: false, ...keys, preventDefault: () => (stopped = true) });
    return stopped;
  };
  assert.deepEqual([click(), went], [true, [-1]]);
  assert.deepEqual([click({ ctrlKey: true }), click({ shiftKey: true }), went], [false, false, [-1]], "a new tab follows the link");
  globalThis.history.state = null;
  assert.deepEqual([click(), went], [false, [-1]], "opened some other way, the link is followed");
  Reflect.deleteProperty(globalThis, "history");
});

test("a double tap on the back arrow goes back once, in every studio, and the arrow still works when the page is come back to", () => {
  /** @type {any} */
  let heard = null;
  arrive({ location: { pathname: "/pc.html", search: "", hash: "" }, history: { state: null, replaceState() {} }, addEventListener: (/** @type {string} */ type, /** @type {unknown} */ work, /** @type {boolean} */ first) => (heard = [type, work, first]) });
  assert.deepEqual([heard[0], heard[2]], ["click", true], "it's heard before the arrow's own tap");
  const tap = (/** @type {number} */ timeStamp, back = true) => {
    /** @type {string[]} */
    const did = [];
    heard[1]({ timeStamp, target: { closest: (/** @type {string} */ link) => (back && link === backLink ? {} : null) }, preventDefault: () => did.push("held"), stopPropagation: () => did.push("stopped") });
    return did;
  };
  assert.deepEqual([tap(5000), tap(5200), tap(5900)], [[], ["held", "stopped"], ["held", "stopped"]]);
  assert.deepEqual([tap(5950, false), tap(9000)], [[], []], "nothing else on the page waits");
  const label = /^a\[(.+)\]$/.exec(backLink)?.[1] ?? "none";
  const holds = { circuits: "top-bar", pc: "top-bar", forge: "top-bar", robots: "top-bar", explainer: "top-bar", gadget: "studio" };
  for (const [studio, file] of Object.entries(holds)) assert.ok(readFileSync(new URL(`./src/${studio}/ui/${file}.tsx`, import.meta.url), "utf8").includes(`${label} onClick={goBack}`), studio);
});

test("a studio opened on one thing from the app drops the copy it kept of another and the lesson it was in, but never changes that aren't saved", async () => {
  const built = await build({ entryPoints: [new URL("./src/opened-from-app.ts", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent" });
  const { openAsked } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  /** @type {unknown[]} */
  const puts = [];
  const run = (/** @type {string} */ search, /** @type {Record<string, unknown>} */ kept) => {
    const shelf = new Map(Object.entries(kept).map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)]));
    puts.length = 0;
    const id = openAsked({ location: { search }, fetch: async (/** @type {string} */ url, /** @type {RequestInit} */ init) => void puts.push([url, init.method, init.body]), sessionStorage: { getItem: (/** @type {string} */ key) => shelf.get(key) ?? null, removeItem: (/** @type {string} */ key) => void shelf.delete(key) } }, { kept: "cs-unsaved", lesson: "cs-lesson", open: "/api/circuits/open" });
    return [id, [...shelf.keys()].sort()];
  };
  const old = { v: 1, doc: { id: "0a1b2c3d", name: "Night light", rev: 2 }, circuit: {}, dirty: false };
  const all = { "cs-unsaved": old, "cs-lesson": "blink", "cs-lesson-blink": {} };
  assert.deepEqual(run("?from=app&open=00000001", all), ["00000001", ["cs-lesson-blink"]]);
  assert.deepEqual(run("?from=app&open=0a1b2c3d", all), ["0a1b2c3d", ["cs-lesson-blink", "cs-unsaved"]]);
  assert.deepEqual(run("?from=app&open=00000001", { ...all, "cs-unsaved": { ...old, dirty: true } }), [null, ["cs-lesson", "cs-lesson-blink", "cs-unsaved"]]);
  assert.deepEqual(puts, [["/api/circuits/open", "PUT", '{"id":"0a1b2c3d"}']], "and the hub's told which one he's really looking at");
  for (const search of ["?from=app", "", "?open=../x", "?open=constructor"]) assert.deepEqual(run(search, all), [null, ["cs-lesson", "cs-lesson-blink", "cs-unsaved"]], search);
  assert.deepEqual(run("?open=00000001", { "cs-unsaved": "not json" }), ["00000001", []]);
  assert.equal(openAsked({ location: { search: "?open=00000001" }, get sessionStorage() { throw new Error("shut"); } }, { kept: "a", lesson: "b", open: "c" }), null);
  assert.deepEqual(puts, []);
  const read = (/** @type {string} */ file) => readFileSync(new URL(file, import.meta.url), "utf8");
  for (const [entry, studio, kept, lesson, lessons, open] of [["./src/circuits.tsx", "./src/circuits/ui/studio.tsx", "cs-unsaved", "cs-lesson", "./src/circuits/ui/studio.tsx", "/api/circuits/open"], ["./src/pc.tsx", "./src/pc/ui/studio.tsx", "pc-unsaved", "pc-lesson", "./src/pc/ui/lessons-view.tsx", "/api/pc/open"]]) {
    assert.ok(read(entry).includes(`openAsked(window, { kept: "${kept}", lesson: "${lesson}", open: "${open}" });\narrive(window);`), entry);
    assert.ok(read(studio).includes(`const keepKey = "${kept}";`) && read(lessons).includes(`const lessonKey = "${lesson}";`), `${studio} keeps them under those names`);
  }
});
