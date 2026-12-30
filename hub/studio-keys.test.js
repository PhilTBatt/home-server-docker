// @ts-check
import "./quick-clock.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { classed, hubWith, studio, Thing, wait } from "./pc-rig.js";

/** @type {Record<string, Set<() => void>>} */
const heard = { resize: new Set(), scroll: new Set() };
const port = { height: 640, scale: 1, offsetTop: 0, addEventListener: (/** @type {string} */ type, /** @type {() => void} */ work) => heard[type]?.add(work), removeEventListener: (/** @type {string} */ type, /** @type {() => void} */ work) => heard[type]?.delete(work) };
const change = async (/** @type {Partial<typeof port>} */ next, type = "resize") => {
  Object.assign(port, { height: 640, scale: 1, offsetTop: 0 }, next);
  for (const work of [...(heard[type] ?? [])]) work();
  await wait(20);
};

test("with the phone's keys up the studio keeps to the room above them, and the box being typed in is brought into view", async (t) => {
  /** @type {any} */ (globalThis).window.visualViewport = port;
  t.after(() => Object.assign(/** @type {any} */ (globalThis).window, { visualViewport: null }));
  const root = await studio(t, { hub: hubWith({}) });
  const whole = /** @type {any} */ (root.find(classed("pc-studio")));
  const field = new Thing("input");
  /** @type {any} */ (globalThis).document.activeElement = field;
  t.after(() => Object.assign(/** @type {any} */ (globalThis).document, { activeElement: null }));
  await change({ height: 360 });
  assert.equal(whole.style.height, "360px");
  assert.ok(classed("pc-typing")(whole));
  assert.equal(field.scrolled, 1);
  assert.equal(whole.scrolled, 0);
  await change({ height: 360, offsetTop: 200 }, "scroll");
  assert.equal(whole.scrolled, 1, "a page the browser has pushed up is brought back down, or its top is off the screen");
  await change({});
  assert.deepEqual([whole.style.height, classed("pc-typing")(whole), whole.scrolled], ["", false, 1]);
  await change({ offsetTop: 200 });
  assert.equal(whole.scrolled, 1, "with the keys away the page is his to scroll");
  whole.contains = () => false;
  field.scrolled = 0;
  await change({ height: 360 });
  assert.equal(field.scrolled, 0, "a box that isn't the studio's isn't the studio's to move");
});

test("a box taller than the room above the keys, like a whole program, is left where it is", async (t) => {
  /** @type {any} */ (globalThis).window.visualViewport = port;
  t.after(() => Object.assign(/** @type {any} */ (globalThis).window, { visualViewport: null }));
  await studio(t, { hub: hubWith({}) });
  const field = new Thing("textarea");
  field.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 4000 });
  /** @type {any} */ (globalThis).document.activeElement = field;
  t.after(() => Object.assign(/** @type {any} */ (globalThis).document, { activeElement: null }));
  await change({ height: 360 });
  assert.equal(field.scrolled, 0);
  await change({});
});

test("pinching to zoom isn't taken for the keys coming up, so nothing's put away or moved", async (t) => {
  /** @type {any} */ (globalThis).window.visualViewport = port;
  t.after(() => Object.assign(/** @type {any} */ (globalThis).window, { visualViewport: null }));
  const root = await studio(t, { hub: hubWith({}) });
  const whole = /** @type {any} */ (root.find(classed("pc-studio")));
  await change({ height: 320, scale: 2, offsetTop: 150 });
  assert.deepEqual([whole.style.height ?? "", classed("pc-typing")(whole), whole.scrolled], ["", false, 0]);
});

test("a sheet stays above the keys too, in both studios that share this", () => {
  for (const [file, prefix] of [["pc.css", "pc"], ["forge.css", "fg"]]) {
    const css = readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
    assert.match(css, new RegExp(`\\.${prefix}-typing \\.${prefix}-sheet-layer \\{\\n {2}position: absolute;`), file);
    assert.match(css, new RegExp(`\\.${prefix}-typing \\.${prefix}-sheet \\{\\n {2}max-height: 100%;`), file);
    assert.match(css, new RegExp(`\\.${prefix}-typing \\.${prefix}-sheet-full \\{\\n {2}height: 100%;`), file);
  }
});
