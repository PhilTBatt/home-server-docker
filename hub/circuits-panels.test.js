// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { Thing } from "./studio-dom.js";

const made = await build({ stdin: { contents: 'export { render, h } from "preact"; export { useState } from "preact/hooks"; export { CodePanel } from "./src/circuits/ui/code-panel.tsx"; export { Inspector } from "./src/circuits/ui/inspector.tsx"; export { BoardView } from "./src/circuits/ui/board-view.tsx"; export { ScopePanel } from "./src/circuits/ui/scope-panel.tsx"; export { initialState } from "./src/circuits/store.ts"; export { holePoint } from "./src/circuits/geometry.ts"; export { createRunController } from "./src/circuits/ui/run-controller.ts"; export { starters } from "./src/circuits/starters.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact" });
const { render, h, useState, CodePanel, Inspector, BoardView, ScopePanel, initialState, holePoint, createRunController, starters } = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
Object.assign(globalThis, { ResizeObserver: class {
  observe() {}
  disconnect() {}
} });
Object.assign(Thing.prototype, { setSelectionRange() {}, scrollTo() {} });
const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
const labelled = (/** @type {string} */ label) => (/** @type {Thing} */ one) => one.attributes["aria-label"] === label;

/** @param {import("node:test").TestContext} t @param {any} what */
async function shown(t, what) {
  const root = new Thing("main");
  render(what, root);
  t.after(() => render(null, root));
  await wait(20);
  return root;
}
/** @param {Thing} root @param {(one: Thing) => boolean} wanted */
function found(root, wanted) {
  const one = root.find(wanted);
  assert.ok(one, "it isn't there");
  return /** @type {any} */ (one);
}

/** @param {import("node:test").TestContext} t @param {string} code */
async function codePanel(t, code) {
  const controller = createRunController({ v: 1, board: "half", parts: [], wires: [], code: "" }, { worker: "w.js", files: "f/" });
  /** @type {any} */
  const seen = { code, snap: controller.snapshot(), set: null };
  const Panel = () => {
    const [state, setState] = useState({ code, before: /** @type {string[]} */ ([]), snap: seen.snap, typing: false });
    Object.assign(seen, { code: state.code, set: (/** @type {any} */ more) => setState((/** @type {any} */ old) => ({ ...old, ...more })) });
    return h(CodePanel, { code: state.code, controller, snap: state.snap, canUndo: true, canRedo: false, typing: state.typing, onRedo() {}, onCode: (/** @type {string} */ text) => setState((/** @type {any} */ old) => ({ ...old, code: text, before: [...old.before, old.code] })), onUndo: () => setState((/** @type {any} */ old) => ({ ...old, code: old.before.at(-1) ?? old.code, before: old.before.slice(0, -1) })) });
  };
  const root = await shown(t, h(Panel, {}));
  return { root, seen, area: () => found(root, labelled("The Pico's MicroPython code")) };
}

test("Undo pressed straight after typing puts the saved program back on the screen", async (t) => {
  const { root, seen, area } = await codePanel(t, "a = 1\n");
  const box = area();
  box.value = "a = 2\n";
  box.fire("input");
  await wait(5);
  found(root, (one) => /^Undo/.test(String(one.attributes["aria-label"] ?? ""))).fire("click");
  await wait(20);
  assert.deepEqual([seen.code, box.value], ["a = 1\n", "a = 1\n"]);
});

test("the program ending while its send box is being typed in never hides the code", async (t) => {
  const { root, seen, area } = await codePanel(t, "input()\n");
  const running = { ...seen.snap, mode: "run", running: true, pico: { ...seen.snap.pico, status: "running", ranCode: "input()\n" } };
  seen.set({ snap: running, typing: true });
  await wait(10);
  found(root, labelled("A line to send to the running program")).fire("focus");
  await wait(10);
  const hidden = () => root.find((one) => one.style.display === "none") !== null;
  assert.equal(hidden(), true, "it makes room while he types to it");
  seen.set({ snap: { ...running, pico: { ...running.pico, status: "ready" } } });
  await wait(20);
  assert.equal(hidden(), false);
  assert.ok(area());
});

test("a common value tapped after one was typed is the one that stays", async (t) => {
  const circuit = { v: 1, board: "half", parts: [{ id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 }], wires: [], code: "" };
  /** @type {number[]} */
  const set = [];
  const Panel = () => {
    const [value, setValue] = useState(330);
    return h(Inspector, { circuit: { ...circuit, parts: [{ ...circuit.parts[0], value }] }, selected: { what: "part", id: "r1" }, brief: false, onSize() {}, actions: { setField: (/** @type {string} */ _id, /** @type {string} */ _field, /** @type {number} */ next) => (set.push(next), setValue(next)) } });
  };
  const root = await shown(t, h(Panel, {}));
  const box = found(root, labelled("Resistance"));
  box.value = "555";
  box.fire("input");
  await wait(5);
  box.fire("change");
  found(root, (one) => one.localName === "button" && one.textContent.startsWith("10 k")).fire("click");
  await wait(320);
  assert.equal(set.at(-1), 10_000);
  box.value = "555";
  box.fire("input");
  await wait(5);
  box.fire("change");
  await wait(320);
  assert.equal(set.at(-1), 555_000, "left alone, what was typed is still saved");
});

test("Enter and Space on the board's Fit button press it, and never put anything on the board", async (t) => {
  const { circuit } = starters[1];
  const root = await shown(t, h(BoardView, { circuit, label: "Board", fitKey: "1", actions: {} }));
  const board = found(root, (one) => one.heard.keydown !== undefined);
  const fit = found(root, (one) => one.localName === "button" && /fit/i.test(`${one.attributes["aria-label"] ?? ""}${one.textContent}`));
  for (const [target, stopped] of [[fit, false], [board, true]]) for (const key of ["Enter", " "]) {
    let prevented = false;
    board.heard.keydown.call(board, { type: "keydown", key, target, currentTarget: board, preventDefault: () => (prevented = true) });
    assert.equal(prevented, stopped, `${key} on ${target === fit ? "the button" : "the board"}`);
  }
});

test("the scope folded away and opened again still watches the size of the trace that's on the screen", async (t) => {
  const { ResizeObserver: plain } = /** @type {any} */ (globalThis);
  /** @type {Set<any>} */
  const watched = new Set();
  Object.assign(globalThis, { ResizeObserver: class {
    /** @param {any} one */
    observe(one) {
      this.one = one;
      watched.add(one);
    }
    disconnect() {
      watched.delete(this.one);
    }
  } });
  t.after(() => Object.assign(globalThis, { ResizeObserver: plain }));
  const { circuit } = starters[1];
  const controller = createRunController(circuit, { worker: "w.js", files: "f/" });
  const root = await shown(t, h(ScopePanel, { controller, snap: controller.snapshot(), circuit, onClose() {} }));
  found(root, labelled("Fold the trace away")).fire("click");
  await wait(20);
  found(root, labelled("Show the trace")).fire("click");
  await wait(20);
  assert.deepEqual([watched.size, watched.has(found(root, (one) => one.localName === "canvas"))], [1, true]);
});

/** @param {import("node:test").TestContext} t @param {any} props */
async function board(t, props) {
  /** @type {any} */
  const seen = { state: null, set: null, views: [] };
  const Page = () => {
    const [state, setState] = useState(initialState(props.circuit));
    Object.assign(seen, { state, set: setState });
    return h(BoardView, { fitKey: 1, overlay: (/** @type {any} */ context) => (seen.views.push(context.view), null), edit: { state, apply: setState }, ...props, circuit: state.circuit });
  };
  const root = await shown(t, h(Page, {}));
  const frame = found(root, (one) => one.heard.keydown !== undefined);
  const point = (/** @type {string} */ type, /** @type {number} */ x, /** @type {number} */ y, more = {}) => frame.heard[type].call(frame, { type, pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y, target: frame, currentTarget: frame, preventDefault() {}, stopPropagation() {}, ...more });
  const key = (/** @type {string} */ type, /** @type {string} */ name) => frame.heard[type].call(frame, { type, key: name, target: frame, currentTarget: frame, preventDefault() {} });
  return { root, seen, point, key };
}

test("a part in hand or a wire that's put down from the keyboard takes its ghost off the board with it", async (t) => {
  const { root, seen, point } = await board(t, { circuit: { v: 1, board: "half", parts: [], wires: [], code: "" } });
  for (const started of [{ hand: "resistor" }, { wireFrom: "a5" }]) {
    seen.set((/** @type {any} */ state) => ({ ...state, ...started }));
    await wait(20);
    const before = count(root);
    point("pointermove", 180, 320);
    await wait(20);
    assert.ok(count(root) > before, "the ghost is there under the mouse");
    seen.set((/** @type {any} */ state) => ({ ...state, hand: null, wireFrom: null }));
    await wait(20);
    const after = count(root);
    point("pointerleave", 180, 320);
    await wait(20);
    assert.equal(after, count(root), "nothing's left for the mouse to take off as it goes");
  }
});

/** @param {Thing} one @returns {number} */
const count = (one) => 1 + one.childNodes.reduce((sum, child) => sum + count(child), 0);

test("a tap that stops the board part way through a glide leaves it settled where it stopped", async (t) => {
  const { matchMedia, getComputedStyle, requestAnimationFrame: frames } = /** @type {any} */ (globalThis);
  Object.assign(globalThis, { matchMedia: () => ({ matches: false }), getComputedStyle: () => ({ fontFamily: "sans-serif", getPropertyValue: () => "" }), requestAnimationFrame: (/** @type {(at: number) => void} */ work) => setTimeout(() => work(now), 0) });
  const real = performance.now;
  let now = 1_000;
  performance.now = () => now;
  t.after(() => {
    performance.now = real;
    Object.assign(globalThis, { matchMedia, getComputedStyle, requestAnimationFrame: frames });
  });
  const { seen, point, key } = await board(t, { circuit: starters[1].circuit });
  for (let turn = 0; turn < 4; turn += 1) {
    key("keydown", "+");
    now += 1_000;
    await wait(20);
  }
  const from = seen.views.at(-1);
  key("keydown", "+");
  now += 60;
  await wait(20);
  assert.equal(seen.views.at(-1).k, from.k, "still gliding");
  point("pointerdown", 180, 320);
  point("pointerup", 180, 320);
  now += 1_000;
  await wait(20);
  const stopped = seen.views.at(-1);
  assert.ok(stopped.k > from.k && stopped.k < from.k * 1.2, `what's drawn over the board knows where it stopped: ${from.k} to ${stopped.k}`);
});

test("a button held with Space is let go with it, even when the board was tapped in between", async (t) => {
  const circuit = starters.find((/** @type {any} */ one) => one.circuit.parts.some((/** @type {any} */ part) => part.kind === "button")).circuit;
  const button = circuit.parts.find((/** @type {any} */ part) => part.kind === "button");
  /** @type {any[]} */
  const pressed = [];
  const { root, point, key } = await board(t, { circuit, run: { press: (/** @type {string} */ id, /** @type {boolean} */ down) => pressed.push([id, down]), pick() {} } });
  key("keydown", "Enter");
  await wait(20);
  const ring = () => found(root, (one) => one.attributes.class === "cs-key-ring").childNodes[0].attributes;
  const leg = holePoint(button.at[0]);
  for (let turn = 0; turn < 90 && (ring().cx !== leg.x || ring().cy !== leg.y); turn += 1) {
    key("keydown", ring().cx < leg.x ? "ArrowRight" : ring().cx > leg.x ? "ArrowLeft" : ring().cy < leg.y ? "ArrowDown" : "ArrowUp");
    await wait(5);
  }
  key("keydown", " ");
  assert.deepEqual(pressed, [[button.id, true]]);
  point("pointerdown", 2, 2);
  point("pointerup", 2, 2);
  await wait(20);
  key("keyup", " ");
  assert.deepEqual(pressed, [[button.id, true], [button.id, false]]);
});
