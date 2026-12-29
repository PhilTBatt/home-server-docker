// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { Thing } from "./studio-dom.js";

const made = await build({ stdin: { contents: 'export { render, h } from "preact"; export { useState } from "preact/hooks"; export { CodePanel } from "./src/circuits/ui/code-panel.tsx"; export { Inspector } from "./src/circuits/ui/inspector.tsx"; export { BoardView } from "./src/circuits/ui/board-view.tsx"; export { createRunController } from "./src/circuits/ui/run-controller.ts"; export { starters } from "./src/circuits/starters.ts";', resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact" });
const { render, h, useState, CodePanel, Inspector, BoardView, createRunController, starters } = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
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
