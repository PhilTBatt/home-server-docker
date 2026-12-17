// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { geoPageView, mapCssFile, mapStatusWords, mapWorkerFile } from "./wall-geo.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * @param {unknown} node
 * @returns {Tree[]}
 */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", class: "", text: String(node) }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") return tree(one.type(one.props));
  if (one.type === undefined || typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  /** @type {Tree} */
  const out = { tag: one.type, class: String(one.props.class ?? "") };
  if (typeof one.props["aria-label"] === "string") out.label = one.props["aria-label"];
  if (typeof one.props["aria-hidden"] === "string") out.hidden = one.props["aria-hidden"];
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

const view = geoPageView({ kind: "map" });
const frame = { tag: "div", class: "geo-frame", children: [{ tag: "div", class: "geo-canvas", label: "The map" }, { tag: "span", class: "geo-veil", hidden: "true" }] };
const note = { tag: "p", class: "geo-note", text: view.note };

test("the panel is the map's frame, an empty box MapLibre draws into, the caption's veil, and a status line only until the map is drawn", async () => {
  const { GeoPanel, drawGeo, forgetGeo, geoMapOf } = await bundled("./src/wall-geo-view.tsx");
  assert.deepEqual([typeof drawGeo, typeof forgetGeo, typeof geoMapOf], ["function", "function", "function"]);
  assert.deepEqual(tree(GeoPanel({ view, status: "drawn" })), [frame, note]);
  for (const status of ["loading", "no-file", "no-webgl", "failed"]) {
    assert.deepEqual(tree(GeoPanel({ view, status })), [frame, { tag: "p", class: "geo-status", text: mapStatusWords[/** @type {keyof typeof mapStatusWords} */ (status)] }, note], status);
  }
});

test("only geo-map-gl.ts imports MapLibre and pmtiles, and only geo-map.ts loads it, and only when a map is made", () => {
  const sources = readdirSync(new URL("./src/", import.meta.url), { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name);
  for (const name of sources) {
    const text = readFileSync(new URL(`./src/${name}`, import.meta.url), "utf8");
    const mapLibre = /from "maplibre-gl"|from "pmtiles"/.test(text);
    assert.equal(mapLibre, name === "geo-map-gl.ts", name);
    const gl = [...text.matchAll(/["']\.\/geo-map-gl\.js["']/g)].length;
    if (name === "geo-map.ts") {
      assert.match(text, /import\("\.\/geo-map-gl\.js"\)/);
      assert.match(text, /^import type \{ GeoMapGl \} from "\.\/geo-map-gl\.js";$/m);
      assert.equal(gl, 2);
    } else assert.equal(gl, 0, name);
  }
  const gl = readFileSync(new URL("./src/geo-map-gl.ts", import.meta.url), "utf8");
  assert.match(gl, /setWorkerUrl\(new URL\(`\.\/\$\{mapWorkerFile\}`, import\.meta\.url\)\.href\)/, "the worker comes from the hub's own dist folder, never a blob");
  assert.match(gl, /pixelRatio: 1,/);
  assert.match(gl, /powerPreference: "low-power"/);
  assert.doesNotMatch(gl + readFileSync(new URL("./src/wall-geo-view.tsx", import.meta.url), "utf8"), /innerHTML|dangerouslySetInnerHTML|eval\(|new Function|https?:\/\//);
});

test("the build puts MapLibre in a chunk of its own that no page imports up front, and copies its worker and stylesheet beside it", async () => {
  const entries = readdirSync(new URL("./src/", import.meta.url)).filter((name) => name.endsWith(".tsx")).map((name) => `src/${name}`);
  const built = await build({ entryPoints: entries, bundle: true, splitting: true, format: "esm", target: "es2020", minify: true, legalComments: "none", chunkNames: "chunk-[hash]", outdir: "out", write: false, logLevel: "silent", absWorkingDir: here });
  const files = built.outputFiles.map((file) => ({ name: file.path.slice(file.path.lastIndexOf("/") + 1), text: file.text }));
  const gl = files.filter((file) => file.text.includes("maplibre_preloaded_worker_pool"));
  assert.equal(gl.length, 1, "MapLibre is in one file");
  const glName = gl[0].name;
  assert.match(glName, /^chunk-/);
  assert.ok(gl[0].text.length < 1_300_000, `${gl[0].text.length} bytes`);
  for (const file of files) {
    assert.ok(!file.text.includes(`from"./${glName}"`) && !file.text.includes(`import"./${glName}"`), `${file.name} doesn't load MapLibre up front`);
  }
  const loaders = files.filter((file) => file.text.includes(`import("./${glName}")`)).map((file) => file.name);
  assert.equal(loaders.length, 1);
  const geoEntry = files.find((file) => file.name === "wall-geo-view.js");
  assert.ok(geoEntry !== undefined);
  const staticChunks = (/** @type {{ text: string }} */ file) => files.filter((one) => file.text.includes(`from"./${one.name}"`) || file.text.includes(`import"./${one.name}"`));
  const party = files.find((file) => file.name === "wall-party-view.js");
  assert.ok(party !== undefined);
  const shared = new Set(staticChunks(party).map((file) => file.name));
  const own = staticChunks(geoEntry).filter((file) => !shared.has(file.name));
  const upFront = [geoEntry, ...own].reduce((sum, file) => sum + file.text.length, 0);
  assert.ok(upFront < 20_000, `the map page costs ${upFront} bytes beyond Preact before a map is made`);
  const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
  const copy = `cp node_modules/maplibre-gl/dist/${mapWorkerFile} node_modules/maplibre-gl/dist/${mapCssFile} dist/`;
  assert.ok(pkg.scripts.build.endsWith(` && ${copy}`));
  assert.ok(pkg.scripts.watch.startsWith(`${copy} && esbuild `));
  for (const file of [mapWorkerFile, mapCssFile]) assert.ok(statSync(new URL(`./node_modules/maplibre-gl/dist/${file}`, import.meta.url)).size > 10_000, file);
});
