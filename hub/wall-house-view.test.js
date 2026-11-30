// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { houseView } from "./wall-house.js";
import { isHouseMapDrawer } from "./wall-preact.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, style?: Record<string, string>, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ HouseMap: (props: { view: import("./wall-house.js").HouseView }) => Node, drawHouseMap: unknown, forgetHouseMap: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-house-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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

/** @returns {import("./wall-house.js").HouseMapPage} */
function page() {
  return {
    kind: "house",
    guest: false,
    grid: { width: 48, height: 27 },
    home: "home",
    scout: "ok",
    rooms: [{ name: "Lounge", x: 0, y: 0, width: 20, height: 12, placed: 2, online: 1 }],
    placed: [
      { id: "aaaaaaaaaaa1", name: "Example TV", kind: "tv", online: true, x: 2, y: 3, room: "Lounge" },
      { id: "aaaaaaaaaaa2", name: "Radio", kind: "speaker", online: false, x: 5, y: 26, room: null },
    ],
    waiting: [{ id: "aaaaaaaaaaa3", name: "Example Speaker", kind: "speaker", online: true, found: "Could play music on it", uses: ["speaker"] }],
    more: 0,
    heardOnly: 0,
    counts: { placed: 2, waiting: 1, online: 2, onlinePlaced: 1 },
  };
}

test("the house map draws the rooms, one glow layer for the online dots, every placed dot with its name, the waiting tray and the note", async () => {
  const { HouseMap } = await views();
  const view = houseView(page(), {});
  assert.deepEqual(tree(HouseMap({ view })), [
    { tag: "div", class: "hm-head", children: [{ tag: "span", class: "hm-home hm-t-home", text: "You're home" }, { tag: "span", class: "hm-count", text: "1 glowing" }, { tag: "span", class: "hm-sub", text: "2 devices on the map · 1 room" }] },
    {
      tag: "div",
      class: "hm-plan",
      style: { width: "864px", height: "486px" },
      children: [
        { tag: "div", class: "hm-room", style: { left: "0px", top: "0px", width: "360px", height: "216px" }, children: [{ tag: "span", class: "hm-room-name", text: "Lounge" }, { tag: "span", class: "hm-room-line", text: "1 of 2 on" }] },
        { tag: "div", class: "hm-glows", hidden: "true", children: [{ tag: "span", class: "hm-glow", style: { left: "45px", top: "63px" } }] },
        { tag: "div", class: "hm-dot hm-on", style: { left: "45px", top: "63px" }, children: [{ tag: "span", class: "hm-pip", hidden: "true" }, { tag: "span", class: "hm-label hm-start", text: "Example TV" }] },
        { tag: "div", class: "hm-dot hm-off", style: { left: "99px", top: "477px" }, children: [{ tag: "span", class: "hm-pip", hidden: "true" }, { tag: "span", class: "hm-label hm-above", text: "Radio" }] },
      ],
    },
    { tag: "aside", class: "hm-tray", label: "Waiting to be placed", children: [{ tag: "span", class: "hm-tray-title", text: "Waiting to be placed · 1" }, { tag: "div", class: "hm-wait hm-on hm-found", children: [{ tag: "span", class: "hm-wait-name", text: "Example Speaker" }, { tag: "span", class: "hm-wait-line", text: "Found by the explorer. Could play music on it" }] }] },
    { tag: "p", class: "hm-note", text: view.note },
  ]);
});

test("an empty map says what to do, a stale scout and guest mode say so, and nothing glows without a fresh look", async () => {
  const { HouseMap } = await views();
  const shown = tree(HouseMap({ view: houseView({ ...page(), rooms: [], placed: [], scout: "stale", counts: { ...page().counts, placed: 0, onlinePlaced: 0 } }, { guestNow: true }) }));
  const plan = shown.find((one) => one.class === "hm-plan");
  assert.deepEqual(plan?.children?.map((one) => one.class), ["hm-glows", "hm-empty"]);
  assert.equal(plan?.children?.[0].children, undefined, "no glows");
  assert.ok(shown.some((one) => one.class === "hm-scout"));
  assert.ok(shown.some((one) => one.class === "hm-guest"));
  assert.ok(!shown.some((one) => one.class.startsWith("hm-home")), "no home or away in guest mode");
});

test("names go in as text, never as markup, and the style prop is only ever an object", async () => {
  const { HouseMap } = await views();
  const odd = page();
  odd.placed[0].name = "<img src=x>";
  odd.rooms[0].name = "<b>Lounge</b>";
  const shown = JSON.stringify(tree(HouseMap({ view: houseView(odd, {}) })));
  assert.ok(shown.includes('"text":"<img src=x>"') && shown.includes('"text":"<b>Lounge</b>"'));
  const source = readFileSync(new URL("./src/wall-house-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|eval\(|new Function|style="|style=\{`/);
});

test("the views file exports the draw and forget pair the wall's guard checks", async () => {
  const module = await views();
  assert.ok(isHouseMapDrawer(module));
  assert.equal(isHouseMapDrawer({ drawHouseMap: () => {} }), false);
});
