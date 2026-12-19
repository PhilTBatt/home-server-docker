// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const built = await build({ entryPoints: [new URL("./src/studio/back.ts", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
const { arrive, createBack, goBack, stepsToApp } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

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
  const go = (/** @type {number} */ by) => waiting.push(() => {
    if (at + by < 0) left = true;
    else if (at + by < entries.length) {
      at += by;
      for (const work of heard) work();
    }
  });
  const open = createBack({
    history: {
      get state() {
        return entries[at];
      },
      pushState: (/** @type {unknown} */ state) => {
        entries.splice(at + 1, entries.length, state);
        at += 1;
      },
      back: () => go(-1),
    },
    addEventListener: (/** @type {string} */ _type, /** @type {() => void} */ work) => heard.push(work),
    setTimeout: (/** @type {() => void} */ work) => waiting.push(work),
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
  return { layer, settle, up, back: () => (go(-1), settle()), steps: () => [at, entries.length], state: () => entries[at], left: () => left };
}

test("any studio's Back closes the top sheet first and leaves only when nothing's open", () => {
  const one = page();
  one.layer("Saved builds");
  one.layer("Sources");
  one.settle();
  assert.deepEqual(one.steps(), [1, 2], "two sheets share one step");
  one.back();
  assert.deepEqual([one.up, one.steps()[0]], [["Saved builds"], 1]);
  one.back();
  assert.deepEqual([one.up, one.steps()[0], one.left()], [[], 0, false]);
  one.back();
  assert.equal(one.left(), true);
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
