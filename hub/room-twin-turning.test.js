// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { Thing } from "./studio-dom.js";

/** @type {number[][]} */
const turns = [];
const scene = { onRender() {}, draw() {}, resize() {}, dispose() {}, labels: () => [], pick: () => null, floorAt: () => null, zoomBy() {}, orbitBy: (/** @type {number} */ x, /** @type {number} */ y) => turns.push([x, y]) };
const app = new Thing("main");
const layout = { id: "0a1b2c3d", name: "Now", by: "app", current: true, shown: true, items: [], devices: [], projector: null, beam: null, beamWhy: null };
const body = { kind: "room", guest: false, room: { width: 400, depth: 500, height: 250 }, current: layout.id, shown: layout.id, layouts: [layout], devices: { state: "ok", list: [] }, counts: { layouts: 1, drafts: 0 } };
Object.assign(document, { getElementById: (/** @type {string} */ id) => (id === "rp-app" ? app : null) });
Object.assign(globalThis, { pretendScene: scene, fetch: async () => ({ ok: true, status: 200, json: async () => body }) });

const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));

test("lifting one finger after a pinch leaves the view where it is, whichever finger it was and however it went, and the other goes on turning it from there", async () => {
  const made = await build({ entryPoints: [new URL("./src/room-twin.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname, plugins: [{ name: "pretend-scene", setup: (one) => (one.onResolve({ filter: /room-scene\.js$/ }, () => ({ path: "scene", namespace: "pretend" })), one.onLoad({ filter: /.*/, namespace: "pretend" }, () => ({ contents: "export const createRoomScene = () => globalThis.pretendScene;", loader: "js" }))) }] });
  await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
  await wait(60);
  const canvas = /** @type {Thing} */ (app.find((one) => one.localName === "canvas"));
  assert.ok(canvas, app.textContent);
  const finger = (/** @type {string} */ type, /** @type {number} */ pointerId, /** @type {number} */ clientX, /** @type {number} */ clientY) => canvas.heard[type].call(canvas, { type, target: canvas, pointerId, clientX, clientY, preventDefault() {} });
  for (const how of ["pointerup", "pointercancel"]) {
    for (const [lifted, left, x] of [[1, 2, 300], [2, 1, 60]]) {
      turns.length = 0;
      finger("pointerdown", 1, 100, 100);
      finger("pointerdown", 2, 250, 100);
      finger("pointermove", 1, 60, 100);
      finger("pointermove", 2, 300, 100);
      finger(how, lifted, lifted === 1 ? 60 : 300, 100);
      finger("pointermove", left, x + 3, 104);
      finger("pointermove", left, x + 5, 104);
      assert.deepEqual(turns, [[3, 4], [2, 0]], `${how} of finger ${lifted}`);
      finger("pointerup", left, x + 5, 104);
    }
  }
});
