// @ts-check
import { Thing } from "./studio-dom.js";
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { pictures, shortNames } from "./place-map.js";
import { inside } from "./sections.js";

const here = new URL(".", import.meta.url).pathname;
const built = await build({
  stdin: { contents: 'export * from "./src/studios/drawn.tsx"; export { StudioStrip } from "./src/studio/strip.tsx"; export { h, render } from "preact";', resolveDir: here, loader: "ts" },
  bundle: true,
  format: "esm",
  write: false,
  logLevel: "silent",
  absWorkingDir: here,
  jsx: "automatic",
  jsxImportSource: "preact",
});
const { h, render, studios, StudioStrip } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

test("a studio's own strip has the same six as the Studios page, by the same short names, each with its own drawing", (t) => {
  assert.deepEqual(studios.map((/** @type {any} */ one) => [one.id, one.name, one.file]), inside("studios").map((page) => [page.id, shortNames[page.id], page.file]));
  assert.equal(studios.length, 6);
  const root = /** @type {any} */ (new Thing("main"));
  t.after(() => render(null, root));
  render(h(StudioStrip, { studios, on: "robots" }), root);
  /** @type {string[]} */
  const drawn = [];
  root.find((/** @type {any} */ one) => (one.localName === "canvas" && drawn.push(one.dataset.art), false));
  assert.deepEqual(drawn, inside("studios").map((page) => pictures[page.id]));
});
