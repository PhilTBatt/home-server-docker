// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { ringOrder, ringTagView } from "./wall-orbit.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, key?: unknown, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown>, key?: unknown }} Node
 */

/** @returns {Promise<{ RingTag: (props: { view: import("./wall-orbit.js").RingTagView }) => Node }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-orbit-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
  if (one.type === "span") out.key = one.key;
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

test("the ring's tag names the ring, then lists the rings in order with this one lit", async () => {
  const { RingTag } = await views();
  assert.deepEqual(tree(RingTag({ view: ringTagView("gaming") })), [
    { tag: "span", class: "so-line", key: "gaming", text: "Gaming on the ring" },
    {
      tag: "ol",
      class: "so-stops",
      label: "Rings in order",
      children: ["Morning", "Home day", "Everyday", "Gaming", "Guests"].map((name) => ({ tag: "li", class: name === "Gaming" ? "so-stop on" : "so-stop", text: name })),
    },
  ]);
});

test("each ring's line is keyed by the ring, so a new ring fades its line in again and the same ring doesn't", async () => {
  const { RingTag } = await views();
  for (const set of ringOrder) {
    const line = tree(RingTag({ view: ringTagView(/** @type {import("./wall-orbit.js").RingSet} */ (set)) }))[0];
    assert.equal(line.key, set);
  }
});

test("the tag's words go in as text, never as markup, and it sets no style from a string", () => {
  const source = readFileSync(new URL("./src/wall-orbit-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function|style=/);
  assert.match(source, /export function drawRingTag\(box: HTMLElement, view: RingTagView\): void/);
  assert.match(source, /export function forgetRingTag\(box: HTMLElement\): void/);
});
