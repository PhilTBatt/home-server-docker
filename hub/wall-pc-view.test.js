// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { badBuildLine, nothingOpenLine, pcView } from "./wall-pc.js";

/**
 * @typedef {{ tag: string, class?: string, label?: string, text?: string, props?: Record<string, unknown>, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ PcWall: (props: { view: import("./wall-pc.js").PcView }) => Node, checked: (value: unknown) => unknown, sharpness: (shown: number, laid: number, ratio: number) => number }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-pc-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/** @returns {Promise<any>} */
async function starters() {
  const built = await build({ stdin: { contents: `export * from "./src/pc/starters.js";`, resolveDir: new URL(".", import.meta.url).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const pure = ["PcWall"];
const held = ["Still3d"];

/**
 * @param {unknown} node
 * @returns {Tree[]}
 */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", text: String(node) }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") {
    if (pure.includes(one.type.name)) return tree(one.type(one.props));
    if (!held.includes(one.type.name)) return tree(one.props.children);
    return [{ tag: one.type.name, props: one.props }];
  }
  if (typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  /** @type {Tree} */
  const out = { tag: one.type, class: String(one.props.class ?? "") };
  if (typeof one.props["aria-label"] === "string") out.label = one.props["aria-label"];
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

const { PcWall, checked, sharpness } = await views();
const { starters: list } = await starters();
const coding = list.find((/** @type {any} */ one) => one.id === "coding").build;
const total = { spent: 11500, paidParts: 2, unpaidParts: 0, toBuy: 12345, priced: 1, unpriced: 0, guessed: 0, budget: 50000, left: 26155, prices: /** @type {const} */ ("live") };
const page = { kind: /** @type {const} */ ("pc"), guest: false, name: "Example desk PC", build: coding, missing: ["drive"], parts: { all: coding.parts.length, fitted: coding.parts.length, toBuy: 8 }, total };

test("a build is drawn as its 3D scene, with what's missing, the counts and the money beside it", () => {
  const view = pcView(page);
  const [stack] = tree(PcWall({ view }));
  assert.equal(stack.class, "wpc-stack");
  const [scene, side] = /** @type {Tree[]} */ (stack.children);
  assert.equal(scene.class, "wpc-scene");
  const still = /** @type {Tree[]} */ (scene.children)[0];
  assert.equal(still.tag, "Still3d");
  assert.deepEqual(still.props?.build, coding, "the scene gets the build the model read");
  assert.deepEqual([side], [
    {
      tag: "div",
      class: "wpc-side",
      children: [
        { tag: "p", class: "wpc-missing wpc-missing-some", text: "Still missing: drive" },
        { tag: "p", class: "wpc-counts", text: "8 of 8 parts fitted · 8 still to buy" },
        { tag: "ul", class: "wpc-money", children: view.money.map((line) => ({ tag: "li", class: "wpc-sum", text: line })) },
      ],
    },
  ]);
});

test("guest mode draws the shape and what's missing with no money at all", () => {
  const guest = { ...page, guest: true, name: null, total: null, build: { ...coding, budget: null } };
  const out = JSON.stringify(tree(PcWall({ view: pcView(guest) })));
  assert.doesNotMatch(out, /wpc-money|£/);
  assert.match(out, /Still missing: drive/);
  assert.match(out, /Still3d/);
});

test("nothing open, or a build the model refuses, is one plain line", () => {
  assert.deepEqual(tree(PcWall({ view: pcView({ ...page, build: null, name: null, missing: [], parts: null, total: null }) })), [{ tag: "p", class: "wpc-empty", text: nothingOpenLine }]);
  const bad = { ...coding, parts: [{ ...coding.parts[1], at: "nowhere" }] };
  assert.equal(checked(bad), null);
  assert.deepEqual(tree(PcWall({ view: pcView({ ...page, build: bad, parts: { all: 1, fitted: 1, toBuy: 1 } }) })), [{ tag: "p", class: "wpc-empty", text: badBuildLine }]);
  assert.notEqual(checked(coding), null);
});

test("the scene is drawn sharp on the wall's scaled stage, never past twice the pixels", () => {
  assert.equal(sharpness(1200, 1200, 1), 1);
  assert.equal(sharpness(1800, 1200, 1), 1.5);
  assert.equal(sharpness(2400, 1200, 2), 2);
  assert.equal(sharpness(0, 0, Number.NaN), 1);
  assert.equal(sharpness(600, 1200, 1), 1);
});

test("the view draws once and still, takes no touches, and lets go of WebGL when the page closes", () => {
  const source = readFileSync(new URL("./src/wall-pc-view.tsx", import.meta.url), "utf8");
  assert.match(source, /createPc3d\(element, \{ still: true, /);
  assert.match(source, /view\.current\?\.dispose\(\);/);
  assert.match(source, /import\("\.\/pc\/scene3d-view\.js"\)/, "three is loaded only once there's a build to draw");
  assert.doesNotMatch(source, /^import \{[^}]*\} from "\.\/pc\/scene3d-view\.js"/m);
  assert.match(source, /export function forgetPc\(box: HTMLElement\): void \{\n\s+if \(!drawn\.has\(box\)\) return;\n\s+render\(null, box\);/);
  assert.doesNotMatch(source, /requestAnimationFrame|setInterval|setTimeout|innerHTML|dangerouslySetInnerHTML|className/);
  assert.doesNotMatch(source, /(^|[^:"'`])\/\/|\/\*/m, "no comments");
  for (const name of new Set([...source.matchAll(/class=\{?[`"]([^`"]+)[`"]/g)].flatMap((match) => match[1].replace(/\$\{[^}]*\}/g, "").split(" ")).filter(Boolean))) assert.match(name, /^wpc-/, name);
});
