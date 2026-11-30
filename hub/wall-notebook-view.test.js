// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { notebookView } from "./wall-notebook.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, src?: string, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ NotebookCards: (props: { view: import("./wall-notebook.js").NotebookView }) => Node }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-notebook-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
  if (typeof one.props.src === "string") out.src = one.props.src;
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

const now = Date.parse("2026-11-30T22:00:00.000Z");
const page = {
  kind: /** @type {const} */ ("notebook"),
  guest: false,
  count: 2,
  photos: 3,
  kinds: { board: 1, print: 1, simulation: 0, experiment: 0 },
  entries: [
    { id: "0123456789ab", kind: /** @type {const} */ ("print"), title: "Case", notes: "PLA, warped", at: "2026-11-30T21:14:00.000Z", photo: "0123456789abcdef", photos: 3 },
    { id: "0123456789ac", kind: /** @type {const} */ ("board"), title: "Blink", notes: "", at: "2026-11-29T09:00:00.000Z", photo: null, photos: 0 },
  ],
};

test("each card is the photo (or the kind's letter), then its kind, when, title and notes", async () => {
  const { NotebookCards } = await views();
  assert.deepEqual(tree(NotebookCards({ view: notebookView(page, now) })), [
    {
      tag: "article",
      class: "nbw-card nbw-print",
      label: "Case",
      children: [
        { tag: "div", class: "nbw-photo", hidden: "true", children: [{ tag: "img", class: "nbw-image", src: "/api/notebook/photos/0123456789abcdef" }, { tag: "span", class: "nbw-more", text: "+2" }] },
        { tag: "div", class: "nbw-words", children: [{ tag: "div", class: "nbw-top", children: [{ tag: "span", class: "nbw-kind", text: "Print" }, { tag: "span", class: "nbw-when", text: "Today 21:14" }] }, { tag: "span", class: "nbw-title", text: "Case" }, { tag: "span", class: "nbw-notes", text: "PLA, warped" }] },
      ],
    },
    {
      tag: "article",
      class: "nbw-card nbw-board",
      label: "Blink",
      children: [
        { tag: "div", class: "nbw-photo nbw-no-photo", hidden: "true", children: [{ tag: "span", class: "nbw-glyph", text: "B" }] },
        { tag: "div", class: "nbw-words", children: [{ tag: "div", class: "nbw-top", children: [{ tag: "span", class: "nbw-kind", text: "Board" }, { tag: "span", class: "nbw-when", text: "Yesterday 09:00" }] }, { tag: "span", class: "nbw-title", text: "Blink" }] },
      ],
    },
  ]);
});

test("guests and an empty notebook get one line, and no photo", async () => {
  const { NotebookCards } = await views();
  assert.deepEqual(tree(NotebookCards({ view: notebookView({ ...page, guest: true, entries: [] }, now) })), [{ tag: "p", class: "nbw-empty", text: "The lab notebook is private while guests are here." }]);
});

test("titles and notes go in as text, never as markup, and photos only from the hub's own address", async () => {
  const { NotebookCards } = await views();
  const shown = JSON.stringify(tree(NotebookCards({ view: notebookView({ ...page, entries: [{ ...page.entries[0], title: "<img src=x onerror=alert(1)>" }] }, now) })));
  assert.ok(shown.includes('"text":"<img src=x onerror=alert(1)>"'));
  assert.deepEqual([...shown.matchAll(/"src":"([^"]+)"/g)].map((match) => match[1]), ["/api/notebook/photos/0123456789abcdef"]);
  const source = readFileSync(new URL("./src/wall-notebook-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function|style=/);
});

test("the wall draws the notebook only through Preact, keyed by the drawing path, and takes it down when the page closes", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showNotebook("), wall.indexOf("function showMail("));
  assert.match(body, /const views = preactPages\.viewsFor\(state\.picture, "wall-notebook-view"\);/);
  assert.match(body, /const key = `\$\{drawer === null \? "plain" : "preact"\} \$\{JSON\.stringify\(view\)\}`;/);
  assert.match(body, /loaded\.forgetNotebook\(cards\)/);
  assert.match(body, /stage\.classList\.toggle\("nbw-shown", shown\)/);
  assert.match(wall, /export const fullPages = \[[^\]]*"nbw-shown"/);
});
