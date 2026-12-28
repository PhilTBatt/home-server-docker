// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled, bundledText, manifold } from "./forge-rig.js";

/** @type {Map<number, () => void>} */
const frames = new Map();
let next = 0;
Object.assign(globalThis, {
  window: {
    requestAnimationFrame: (/** @type {() => void} */ work) => (frames.set((next += 1), work), next),
    cancelAnimationFrame: (/** @type {number} */ id) => void frames.delete(id),
  },
  document: { createElement: () => ({ width: 0, height: 0, getContext: () => null }) },
});
const { createGadgetView } = await bundled("./src/gadget/view.ts");
const { made, shortcutPad } = await bundledText('export { made } from "./src/gadget/made.ts"; export { shortcutPad } from "./src/gadget/ready.ts";');
const { createEngine } = await bundled("./src/forge/engine.ts");
const engine = createEngine(await manifold());

const shown = () => {
  const all = made(shortcutPad);
  const built = engine.build({ ...all.shell.look, parts: all.shell.look.parts.filter((/** @type {any} */ one) => one.id === "base" || one.id === "lid") });
  const [base, lid] = built.parts.map((/** @type {any} */ one) => engine.draw(one));
  built.free();
  return { made: all, base, lid };
};
const draw = () => {
  const due = [...frames.values()];
  frames.clear();
  for (const work of due) work();
};

test("everything drawn for a gadget is let go of when the next is shown and when the page is done with it", () => {
  /** @type {any} */
  let world = null;
  let ended = 0;
  const view = createGadgetView(/** @type {any} */ ({}), () => ({ setPixelRatio() {}, setClearColor() {}, setSize() {}, render: (/** @type {any} */ scene) => (world = scene), dispose: () => (ended += 1), forceContextLoss() {} }));
  view.resize(400, 300, 1);
  const watched = () => {
    const things = new Set();
    world.traverse((/** @type {any} */ one) => {
      if (one.geometry !== undefined) things.add(one.geometry);
      for (const material of [one.material ?? []].flat()) things.add(material);
    });
    const gone = new Set();
    for (const one of things) one.addEventListener("dispose", () => gone.add(one));
    return { things, gone };
  };
  view.show(shown());
  view.look({ turn: 0.5, tilt: 0.6, near: 1 });
  draw();
  const first = watched();
  assert.ok(first.things.size > 10, String(first.things.size));
  view.show(shown());
  assert.equal(first.gone.size, first.things.size, "the first gadget is still held");
  draw();
  const second = watched();
  view.pull(1);
  view.stop();
  assert.equal(second.gone.size, second.things.size, "the last gadget is still held");
  assert.equal(ended, 1);
  draw();
  assert.equal(frames.size, 0);
});
