// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { departuresView } from "./wall-departures.js";

const now = Date.parse("2026-11-22T08:05:00.000Z");

/** @type {import("./wall-departures.js").DeparturesPage} */
const page = {
  kind: "departures",
  state: "ok",
  station: "GGG",
  name: "Gamma",
  at: "2026-11-22T08:04:30.000Z",
  rows: [
    { due: "08:14", destination: "Delta", via: "via Epsilon", platform: "16", expected: "On time", cancelled: false },
    { due: "08:25", destination: "<b>Theta</b>", via: null, platform: null, expected: "Cancelled", cancelled: true },
  ],
  buses: 0,
  messages: 1,
};

/**
 * @typedef {{ tag: string, props: Record<string, unknown>, text: string, children: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ DeparturesBoard: (props: { view: import("./wall-departures.js").DeparturesView }) => Node, drawDepartures: unknown, forgetDepartures: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-departures-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * @param {unknown} node
 * @returns {Tree[]}
 */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", props: {}, text: String(node), children: [] }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") return tree(one.type(one.props));
  if (one.type === undefined || typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  const { children: _, ...props } = one.props;
  return [{ tag: one.type, props, text: children.filter((child) => child.tag === "#text").map((child) => child.text).join(""), children: children.filter((child) => child.tag !== "#text") }];
}

/**
 * @param {Tree[]} nodes
 * @returns {Tree[]}
 */
function all(nodes) {
  return nodes.flatMap((node) => [node, ...all(node.children)]);
}

/**
 * @param {Tree[]} nodes
 * @param {string} name
 * @returns {Tree[]}
 */
function withClass(nodes, name) {
  return all(nodes).filter((node) => String(node.props.class ?? "").split(" ").includes(name));
}

/**
 * @param {import("./wall-departures.js").DeparturesPage} shown
 */
async function board(shown) {
  const { DeparturesBoard } = await views();
  return tree(DeparturesBoard({ view: departuresView(shown, now) }));
}

test("the views file draws and forgets the page, as the wall's guard expects", async () => {
  const loaded = await views();
  assert.equal(typeof loaded.drawDepartures, "function");
  assert.equal(typeof loaded.forgetDepartures, "function");
});

test("the board draws the station, the clock, the column heads, a line per train with its blanks, and the notes under it", async () => {
  const drawn = await board(page);
  assert.equal(withClass(drawn, "sbd-title")[0].text, "Gamma");
  assert.equal(withClass(drawn, "sbd-clock")[0].text, "08:05");
  assert.equal(withClass(drawn, "sbd-kicker")[0].text, "Departures");
  const lines = withClass(drawn, "sbd-line").filter((node) => !String(node.props.class).includes("sbd-blank"));
  assert.equal(lines.length, 2);
  assert.deepEqual(withClass(lines, "sbd-destination").map((node) => node.text), ["Delta", "<b>Theta</b>"], "names go in only as text");
  assert.deepEqual(withClass(lines, "sbd-via").map((node) => node.text), ["via Epsilon"]);
  assert.deepEqual(withClass(lines, "sbd-status").map((node) => node.text), ["On time", "Cancelled"]);
  assert.deepEqual(withClass(lines, "sbd-platform").map((node) => node.text), ["16", ""]);
  assert.equal(withClass(drawn, "sbd-first").length, 1);
  assert.equal(withClass(drawn, "sbd-cancelled").length, 1);
  assert.equal(withClass(drawn, "sbd-late").length, 1);
  assert.equal(withClass(drawn, "sbd-blank").length, departuresView(page, now).blanks);
  assert.deepEqual(withClass(drawn, "sbd-note").map((node) => node.text), ["1 notice on the board"]);
  assert.equal(withClass(drawn, "sbd-dots").length, 1);
});

test("a board with nothing to show says why on its first line", async () => {
  const drawn = await board({ ...page, state: "none", station: null, name: null, rows: [], messages: 0 });
  assert.equal(withClass(drawn, "sbd-empty")[0].text, "Say show me the board for a station");
  assert.equal(withClass(drawn, "sbd-time").length, 1, "only the column head");
});

test("nothing is set as HTML, no className, and no style strings", async () => {
  for (const node of all(await board(page))) {
    assert.ok(!("dangerouslySetInnerHTML" in node.props), node.tag);
    assert.ok(!("className" in node.props), node.tag);
    assert.ok(!("style" in node.props), node.tag);
  }
});
