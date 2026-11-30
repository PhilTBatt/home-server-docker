// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { dealWatchView } from "./wall-dealwatch.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, style?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ DealWatchRows: (props: { view: import("./wall-dealwatch.js").DealWatchView }) => Node }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-dealwatch-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
  if (typeof one.props.style === "object" && one.props.style !== null) out.style = /** @type {Record<string, string>} */ (one.props.style);
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

/** @returns {import("./wall-dealwatch.js").DealWatchPage} */
function page() {
  return {
    kind: "dealwatch",
    guest: false,
    at: "2026-11-30T11:55:00.000Z",
    watching: 2,
    worth: 1,
    great: 1,
    more: 0,
    wide: { state: "none", why: "No UK deals feed yet" },
    rows: [
      { id: "ram", name: "DDR4 RAM", group: "ram", source: "ebay", snoozed: false, problem: false, matches: 2, best: 7900, under: 21, verdict: "great", guide: 10000, history: [{ pence: 12000, from: "2026-10-01" }, { pence: 10000, from: "2026-11-20" }] },
      { id: "case", name: "Tower case", group: null, source: "hotukdeals", snoozed: false, problem: true, matches: 1, best: 3000, under: null, verdict: "none", guide: null, history: [] },
    ],
  };
}

test("the Preact rows draw each search's name, kind, history, meter, prices and verdict, with the meter's widths as styles", async () => {
  const { DealWatchRows } = await views();
  assert.deepEqual(tree(DealWatchRows({ view: dealWatchView(page()) })), [
    {
      tag: "li",
      class: "dw-row dw-t-mint",
      label: "DDR4 RAM",
      children: [
        { tag: "div", class: "dw-words", children: [{ tag: "span", class: "dw-name", text: "DDR4 RAM" }, { tag: "span", class: "dw-kind", text: "ram" }, { tag: "span", class: "dw-history", text: "Normal since 20 Nov, was \u00a3120" }] },
        { tag: "div", class: "dw-meter", hidden: "true", children: [{ tag: "span", class: "dw-fill", style: { width: "52.7%" } }, { tag: "span", class: "dw-tick", style: { left: "66.7%" } }] },
        { tag: "div", class: "dw-prices", children: [{ tag: "span", class: "dw-best", text: "\u00a379" }, { tag: "span", class: "dw-normal", text: "Normal \u00a3100" }] },
        { tag: "span", class: "dw-verdict", text: "Great deal" },
      ],
    },
    {
      tag: "li",
      class: "dw-row dw-t-grey",
      label: "Tower case",
      children: [
        { tag: "div", class: "dw-words", children: [{ tag: "span", class: "dw-name", text: "Tower case" }, { tag: "span", class: "dw-kind", text: "HotUKDeals \u00b7 has a problem" }, { tag: "span", class: "dw-history", text: "" }] },
        { tag: "div", class: "dw-meter", hidden: "true", children: [{ tag: "span", class: "dw-fill", style: { width: "0%" } }] },
        { tag: "div", class: "dw-prices", children: [{ tag: "span", class: "dw-best", text: "\u00a330" }, { tag: "span", class: "dw-normal", text: "No normal price set" }] },
        { tag: "span", class: "dw-verdict", text: "No normal price" },
      ],
    },
  ]);
});

test("a guest's page draws no rows, and words go in as text, never as markup", async () => {
  const { DealWatchRows } = await views();
  assert.deepEqual(tree(DealWatchRows({ view: dealWatchView({ ...page(), guest: true, rows: [], watching: 0, worth: 0, great: 0, at: null }) })), []);
  const odd = page();
  odd.rows[0].name = "<img src=x>";
  assert.ok(JSON.stringify(tree(DealWatchRows({ view: dealWatchView(odd) }))).includes('"text":"<img src=x>"'));
  const source = readFileSync(new URL("./src/wall-dealwatch-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function/);
  assert.doesNotMatch(source, /style="|style=\{`/, "styles only as objects");
});
