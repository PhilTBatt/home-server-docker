// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { connectionsView } from "./wall-connections.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, style?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ ConnectionTiles: (props: { view: import("./wall-connections.js").ConnectionsView }) => Node }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-connections-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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

const fixture = JSON.parse('{"kind":"connections","guest":false,"at":"2026-11-30T08:02:00.000Z","since":"2026-11-30T08:00:00.000Z","summary":"1 of 3 connections that are on isn\'t working: Gamma. Beta needs a look: a limit nearly used or a key near expiry.","counts":{"on":3,"ok":1,"failing":1,"waiting":1,"off":1,"needsLook":2},"rows":[{"id":"gamma","name":"Gamma","state":"failing","switches":["GAMMA"],"lastOkAt":"2026-11-30T08:01:00.000Z","lastFailedAt":"2026-11-30T08:02:00.000Z","lastFailure":"it didn\'t answer in time","limit":null,"expiry":null,"needsLook":true},{"id":"beta","name":"Beta","state":"waiting","switches":["BETA"],"lastOkAt":null,"lastFailedAt":null,"lastFailure":null,"limit":null,"expiry":{"daysLeft":10,"overdue":false,"near":true},"needsLook":true},{"id":"alpha","name":"Alpha","state":"ok","switches":["ALPHA"],"lastOkAt":"2026-11-30T08:00:00.000Z","lastFailedAt":null,"lastFailure":null,"limit":{"most":150,"per":"hour","used":40,"near":false},"expiry":null,"needsLook":false},{"id":"delta","name":"Delta","state":"off","switches":["DELTA"],"lastOkAt":null,"lastFailedAt":null,"lastFailure":null,"limit":null,"expiry":null,"needsLook":false}]}');

/**
 * @param {import("./wall-connections.js").ConnectionsView} view
 * @returns {Tree[]}
 */
function expected(view) {
  return view.tiles.map((tile) => {
    /** @type {Tree[]} */
    const children = [
      { tag: "div", class: "cn-tile-top", children: [{ tag: "span", class: `cn-dot cn-dot-${tile.state}`, hidden: "true" }, { tag: "span", class: "cn-name", text: tile.name }] },
      { tag: "span", class: "cn-state", text: tile.stateWords },
    ];
    if (tile.times !== "") children.push({ tag: "span", class: "cn-times", text: tile.times });
    if (tile.why !== "") children.push({ tag: "span", class: "cn-why", text: tile.why });
    if (tile.meter !== null) children.push({ tag: "div", class: `cn-meter${tile.meter.near ? " cn-near" : ""}`, children: [{ tag: "span", class: "cn-meter-bar", hidden: "true", children: [{ tag: "span", class: "cn-meter-fill", style: { transform: `scaleX(${tile.meter.share})` } }] }, { tag: "span", class: "cn-meter-text", text: tile.meter.text }] });
    if (tile.expiry !== "") children.push({ tag: "span", class: `cn-expiry${tile.expiryNear ? " cn-near" : ""}`, text: tile.expiry });
    children.push({ tag: "span", class: "cn-switches", text: tile.switches });
    return { tag: "section", class: `cn-tile cn-${tile.state}${tile.look ? " cn-look" : ""}`, label: tile.name, children };
  });
}

test("the Preact connections page draws one tile per connection, with its state, times, reason, limit meter, expiry and switches, and only what's there", async () => {
  const { ConnectionTiles } = await views();
  const view = connectionsView(fixture);
  assert.ok(view.tiles.some((tile) => tile.meter !== null) && view.tiles.some((tile) => tile.expiry !== "") && view.tiles.some((tile) => tile.why !== "") && view.tiles.some((tile) => tile.times === ""), "the fixture has a meter, an expiry, a reason and a tile with no times");
  const drawn = tree(ConnectionTiles({ view }));
  assert.deepEqual(drawn, expected(view));
  assert.equal(drawn.length, 4);
});

test("a guest's page draws no tiles", async () => {
  const { ConnectionTiles } = await views();
  assert.deepEqual(tree(ConnectionTiles({ view: connectionsView({ kind: "connections", guest: true, at: null, since: null, summary: "", counts: null, rows: [] }) })), []);
});

test("the connections' words go in as text, never as markup, and the source has no way to add markup", async () => {
  const { ConnectionTiles } = await views();
  const view = connectionsView({ ...fixture, rows: [{ ...fixture.rows[0], name: "<img src=x>" }] });
  assert.ok(JSON.stringify(tree(ConnectionTiles({ view }))).includes('"text":"<img src=x>"'));
  const source = readFileSync(new URL("./src/wall-connections-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function/);
  assert.match(source, /export function drawConnections\(box: HTMLElement, view: ConnectionsView\): void/);
  assert.match(source, /export function forgetConnections\(box: HTMLElement\): void/);
});
