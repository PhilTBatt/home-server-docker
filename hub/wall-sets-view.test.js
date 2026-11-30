// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { setChooserView, setShowView } from "./wall-sets.js";

/**
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 * @typedef {{ tag: string, class: string, text?: string, label?: string, style?: Record<string, string>, children?: Tree[] }} Tree
 */

/** @returns {Promise<{ SetChooser: (props: { view: import("./wall-sets.js").SetChooserView }) => Node, SetShow: (props: { view: import("./wall-sets.js").SetShowView }) => Node, drawSetChooser: unknown, forgetSetChooser: unknown, drawSetShow: unknown, forgetSetShow: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-sets-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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
  if (typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  /** @type {Tree} */
  const out = { tag: one.type, class: String(one.props.class ?? "") };
  if (typeof one.props["aria-label"] === "string") out.label = one.props["aria-label"];
  if (typeof one.props.style === "object" && one.props.style !== null) out.style = /** @type {Record<string, string>} */ (one.props.style);
  if (children.length === 1 && children[0].tag === "#text") out.text = children[0].text;
  else if (children.length > 0) out.children = children;
  return [out];
}

const page = { kind: /** @type {const} */ ("sets"), guest: false, gapSeconds: 20, sets: [{ id: "network", name: "Network", say: ["show me network stuff"], pages: [{ id: "network", title: "The network", private: false }, { id: "mail", title: "Your email", private: true }], skipped: 1 }] };

test("look A draws each set as a card with its name, count, a dot per page (hollow when private), its pages and its words, over static spokes, with styles only as objects in px", async () => {
  const { SetChooser, drawSetChooser, forgetSetChooser } = await views();
  assert.equal(typeof drawSetChooser, "function");
  assert.equal(typeof forgetSetChooser, "function");
  const drawn = tree(SetChooser({ view: setChooserView(page) }));
  assert.equal(drawn[0].tag, "svg");
  assert.deepEqual(drawn[0].children?.map((one) => one.class), ["ps-spoke ps-t-network"]);
  assert.deepEqual(drawn[1], {
    tag: "section",
    class: "ps-card ps-t-network",
    label: "Network",
    style: { left: "900px", top: "500px" },
    children: [
      { tag: "div", class: "ps-card-head", children: [{ tag: "span", class: "ps-card-name", text: "Network" }, { tag: "span", class: "ps-card-count", text: "2 pages" }] },
      { tag: "div", class: "ps-dots", children: [{ tag: "span", class: "ps-dot" }, { tag: "span", class: "ps-dot ps-private" }] },
      { tag: "span", class: "ps-card-list", text: "The network · Your email" },
      { tag: "span", class: "ps-card-say", text: "“Show me network stuff”" },
    ],
  });
});

test("look B draws the heading, the frame round the live page and the still tiles, with no inline styles", async () => {
  const { SetShow } = await views();
  const show = { name: "Network", sets: ["network"], page: { id: "network", title: "The network" }, position: 1, count: 2, upNext: [{ id: "devices", title: "Every device" }], gapSeconds: 20, order: /** @type {const} */ ("in order"), held: /** @type {const} */ ("stay"), leftSeconds: null, minutesLeft: 60, by: /** @type {const} */ ("words") };
  const drawn = tree(SetShow({ view: setShowView(show, null) }));
  assert.deepEqual(drawn, [
    { tag: "div", class: "ps-show-top", children: [{ tag: "span", class: "ps-show-heading", text: "Network set" }, { tag: "span", class: "ps-show-place", text: "1 of 2" }, { tag: "span", class: "ps-live", text: "The network \u00b7 live" }] },
    { tag: "div", class: "ps-frame ps-held" },
    { tag: "span", class: "ps-headline", text: "The network" },
    { tag: "div", class: "ps-stills", children: [{ tag: "section", class: "ps-still", label: "Every device", children: [{ tag: "span", class: "ps-still-kicker", text: "Next" }, { tag: "span", class: "ps-still-title", text: "Every device" }, { tag: "span", class: "ps-still-line", text: "Page 2 of 2" }] }] },
    { tag: "span", class: "ps-hint", text: "Say next, back, pause, stay on this one, carry on or stop" },
  ]);
});
