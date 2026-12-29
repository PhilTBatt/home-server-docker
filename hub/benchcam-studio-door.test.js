// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { Thing } from "./studio-dom.js";

const built = await build({ stdin: { contents: 'export * from "./build-door.tsx"; export { loginWords } from "../api.ts"; export { render, h } from "preact";', resolveDir: new URL("./src/circuits/ui/", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: new URL(".", import.meta.url).pathname });
const D = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
const circuit = { v: 1, board: "half", parts: [{ id: "r1", kind: "resistor", at: ["a1", "a5"], value: 470 }], wires: [], code: "" };

test("Build it for real saves his circuit first, then opens it on the bench camera's page", async () => {
  /** @type {string[]} */
  const went = [];
  /** @type {any[]} */
  const asked = [];
  let saved = true;
  const press = (/** @type {any} */ over) => D.openBuild({ circuit, name: "Mine", id: "0a1b2c3d", save: async () => (asked.push("save"), saved), go: (/** @type {string} */ to) => went.push(to), ask: async (/** @type {any[]} */ ...one) => (asked.push(one), { status: 201, json: { open: {} } }), ...over });
  assert.equal(await press({}), null);
  assert.deepEqual([asked, went], [["save"], ["benchcam.html?from=studio#circuit=0a1b2c3d"]]);
  saved = false;
  assert.equal(await press({}), D.unsavedWords);
  assert.equal(went.length, 1, "an old copy is never built");
  assert.equal(await press({ loggedOut: () => true }), D.loginWords, "logged out it never saves by itself, so it isn't told to wait for Saved");
  assert.equal(went.length, 1);
  assert.equal(await press({ id: null }), null);
  assert.deepEqual([asked.at(-1), went.at(-1)], [["POST", "/api/guides/open", { circuit, title: "Mine" }], "benchcam.html?from=studio"], "a lesson's board, or a starter he hasn't changed, is sent as it is");
  assert.equal(await press({ id: null, ask: async () => null }), "Couldn't open it to build: the hub didn't answer.");
  assert.equal(await press({ id: null, ask: async () => ({ status: 401, json: null }) }), D.loginWords);
  assert.equal(await press({ id: null, ask: async () => ({ status: 409, json: { error: "There's nothing on that board to build" } }) }), "Couldn't open it to build: There's nothing on that board to build.");
});

test("it's one line in the studio's menu, after What you'd need, there only with something on the board, and it opens a sheet like On the wall does", () => {
  const read = (/** @type {string} */ name) => readFileSync(new URL(`./src/circuits/ui/${name}.tsx`, import.meta.url), "utf8");
  const bar = read("top-bar");
  assert.equal(bar.split("Build it for real").length, 2);
  assert.ok(bar.indexOf("What you'd need") < bar.indexOf("Build it for real") && bar.indexOf("Build it for real") < bar.indexOf("<span>Lessons</span>"));
  assert.match(bar, /\{props\.onBuild !== undefined \? \(\s*<button type="button" class="cs-menu-item" role="menuitem"/);
  const studio = read("studio");
  assert.match(studio, /onBuild=\{\s*state\.circuit\.parts\.length > 0\s*\? \(\) => \{\s*setMenu\(false\);\s*setSheet\("build"\);/);
  assert.match(studio, /\{sheet === "build" \? <BuildSheet circuit=\{state\.circuit\} name=\{lesson\?\.title \?\? state\.doc\.name\} id=\{lesson === null \? state\.doc\.id : null\} save=\{settled\}/, "a lesson's board is never saved over one of his");
});

test("closing the sheet while it's still opening stays in the studio, and one left open goes when the hub answers", async (t) => {
  Object.assign(globalThis, { ResizeObserver: class { observe() {} disconnect() {} } });
  for (const closes of [true, false]) {
    /** @type {string[]} */
    const went = [];
    /** @type {(saved: boolean) => void} */
    let saved = () => undefined;
    const root = new Thing("main");
    D.render(D.h(D.BuildSheet, { circuit, name: "Mine", id: "0a1b2c3d", save: () => new Promise((done) => (saved = done)), go: (/** @type {string} */ to) => went.push(to), onClose() {} }), root);
    await new Promise((done) => setTimeout(done, 20));
    if (closes) D.render(null, root);
    else t.after(() => D.render(null, root));
    await new Promise((done) => setTimeout(done, 50));
    saved(true);
    await new Promise((done) => setTimeout(done, 20));
    assert.deepEqual(went, closes ? [] : ["benchcam.html?from=studio#circuit=0a1b2c3d"]);
  }
});
