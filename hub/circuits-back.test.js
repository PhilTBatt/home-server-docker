// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const built = await build({ entryPoints: [new URL("./src/circuits/ui/back.ts", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
const { createBack } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

/**
 * @param {unknown[]} [states]
 */
function studio(states = [null]) {
  const entries = [...states];
  let at = entries.length - 1;
  let left = false;
  /** @type {(() => void)[]} */
  const waiting = [];
  /** @type {(() => void)[]} */
  const heard = [];
  const go = (/** @type {number} */ by) => waiting.push(() => waiting.push(() => {
    if (at + by < 0) left = true;
    else if (at + by < entries.length) {
      at += by;
      for (const work of heard) work();
    }
  }));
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
    addEventListener: (/** @type {string} */ type, /** @type {() => void} */ work) => {
      assert.equal(type, "popstate");
      heard.push(work);
    },
    setTimeout: (/** @type {() => void} */ work) => waiting.push(work),
  });
  const settle = () => {
    for (let turn = 0; turn < 50 && waiting.length > 0; turn++) waiting.shift()?.();
    assert.equal(waiting.length, 0, "it settles");
  };
  /** @type {string[]} */
  const up = [];
  /** @param {string} name */
  const layer = (name) => {
    up.push(name);
    const gone = open(() => shut(name));
    const shut = (/** @type {string} */ which) => {
      up.splice(up.indexOf(which), 1);
      gone();
    };
    return () => shut(name);
  };
  return { layer, settle, turn: () => waiting.shift()?.(), up, back: () => (go(-1), settle()), forward: () => (go(1), settle()), steps: () => [at, entries.length], left: () => left };
}

test("Back closes what's open over the board, and only then leaves the studio", () => {
  const page = studio();
  page.layer("Saved circuits");
  page.settle();
  assert.deepEqual(page.steps(), [1, 2]);
  page.back();
  assert.deepEqual([page.up, page.left(), page.steps()[0]], [[], false, 0]);
  page.back();
  assert.equal(page.left(), true);
});

test("closing it yourself leaves no step of Back behind", () => {
  const page = studio();
  for (let turn = 0; turn < 3; turn++) {
    const shut = page.layer("Lessons");
    page.settle();
    shut();
    page.settle();
    assert.equal(page.steps()[0], 0);
  }
  page.back();
  assert.equal(page.left(), true);
});

test("one sheet in place of another is still one step, whichever goes first", () => {
  const page = studio();
  const menu = page.layer("menu");
  page.settle();
  menu();
  const first = page.layer("Saved circuits");
  page.settle();
  assert.equal(page.steps()[0], 1);
  page.layer("Lessons");
  first();
  page.settle();
  assert.deepEqual([page.up, page.steps()], [["Lessons"], [1, 2]]);
  page.back();
  assert.deepEqual([page.up, page.steps()[0], page.left()], [[], 0, false]);
});

test("with one open over another, Back closes the top one and then the other", () => {
  const page = studio();
  page.layer("Lessons");
  page.layer("Sources");
  page.settle();
  page.back();
  assert.deepEqual([page.up, page.steps()[0]], [["Lessons"], 1]);
  page.back();
  assert.deepEqual([page.up, page.steps()[0], page.left()], [[], 0, false]);
});

test("opening one while the last one's step is still being taken back keeps its own step", () => {
  const page = studio();
  const shut = page.layer("menu");
  page.settle();
  shut();
  page.turn();
  assert.equal(page.steps()[0], 1, "on its way back");
  page.layer("Saved circuits");
  page.settle();
  assert.deepEqual([page.up, page.steps()], [["Saved circuits"], [1, 2]]);
  page.back();
  assert.deepEqual([page.up, page.steps()[0], page.left()], [[], 0, false]);
});

test("Forward to a sheet that's gone comes straight back, and so does a reload with one open", () => {
  const page = studio();
  page.layer("Lessons");
  page.settle();
  page.back();
  page.forward();
  assert.deepEqual([page.up, page.steps()[0]], [[], 0]);
  const again = studio([null, { over: true }]);
  again.settle();
  assert.equal(again.steps()[0], 0);
});

test("every sheet in the studio and its menu close on Back", () => {
  const read = (/** @type {string} */ name) => readFileSync(new URL(`./src/circuits/ui/${name}`, import.meta.url), "utf8");
  assert.match(read("sheet.tsx"), /useBack\(true, onClose\);/);
  assert.match(read("top-bar.tsx"), /useBack\(props\.menuOpen, \(\) => props\.onMenu\(false\)\);/);
  for (const name of ["photo-check.tsx", "circuits-sheet.tsx", "needs-sheet.tsx", "lesson-strip.tsx", "studio.tsx", "code-panel.tsx", "scope-panel.tsx", "board3d-panel.tsx", "diagram-view.tsx"]) assert.doesNotMatch(read(name), /role="dialog"|<dialog/, `${name}: a window over the board is a Sheet`);
});
