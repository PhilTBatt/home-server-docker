// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { pageEvent } from "./page-dom.js";
import { roomWallView } from "./room-twin.js";
import { openWall } from "./wall-rig.js";

/**
 * @typedef {{ tag: string, class: string, label?: string, hidden?: string, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 * @typedef {{ position: { x: number, y: number, z: number }, rotation: { x: number, y: number }, userData: Record<string, unknown>, children: Three[], geometry?: { parameters?: Record<string, number> }, material?: { opacity: number, transparent: boolean } }} Three
 */

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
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

const homePage = { kind: "look", id: "home", title: "Home", under: "", bar: "tabs", at: "", opens: "next", guest: false, tabs: [{ id: "next", name: "Next", body: { kick: "Next", big: "Nothing", sub: "", rows: [], state: "ok", tone: "next", draw: null } }] };
const home = { kind: "home", home: homePage, notes: [], morning: null, leave: null, night: null };
const room = { width: 400, depth: 500, height: 250 };
const hit = (/** @type {number} */ x, /** @type {number} */ z) => ({ x, y: 0, z, on: "back wall", item: null });
/** @type {import("./room-twin.js").Layout} */
const layout = {
  id: "0a1b2c3d",
  name: "Now",
  by: "app",
  current: true,
  shown: true,
  items: [
    { id: "i1", kind: "desk", name: "", x: 200, y: 100, z: 0, width: 140, depth: 70, height: 75, turn: 90, outside: false },
    { id: "i2", kind: "door", name: "Door", x: 20, y: 300, z: 0, width: 85, depth: 4, height: 200, turn: 90, outside: false },
  ],
  devices: [
    { id: "0123456789ab", x: 200, y: 100, z: 75, name: "Example TV", kind: "tv", online: true, known: true },
    { id: "ba9876543210", x: 50, y: 50, z: 0, name: "Example speaker", kind: "speaker", online: false, known: true },
  ],
  projector: { x: 200, y: 400, z: 120, aim: 90, tilt: 10, throw: 1.2, parts: [{ kind: "clock", left: 0.75, top: 0.05, width: 0.2, height: 0.25 }] },
  beam: { lens: { x: 200, y: 400, z: 120 }, centre: hit(200, 120), corners: [hit(33, 214), hit(367, 214), hit(367, 26), hit(33, 26)], distance: 400, width: 333, height: 188, surface: "back wall", landsOn: ["back wall"], fits: true, parts: [{ kind: "clock", corners: [hit(283, 205), hit(350, 205), hit(350, 158), hit(283, 158)], landsOn: ["back wall"] }] },
  beamWhy: null,
};

test("the wall's room panel says the layout, the size and the beam on the left and holds the 3D canvas and its labels on the right", async () => {
  const { RoomPanel } = await bundled("./src/wall-room-view.tsx");
  const view = roomWallView({ kind: "room", guest: false, room, layout, layouts: 1, devices: "ok" }, { guestNow: false });
  assert.deepEqual(tree(RoomPanel({ view })), [
    {
      tag: "aside",
      class: "rt-side",
      children: [
        { tag: "span", class: "rt-layout", text: "How the room is now: Now" },
        { tag: "span", class: "rt-size", text: "4.0 m by 5.0 m, 2.5 m high" },
        { tag: "p", class: "rt-line", text: "Picture 333 by 188 cm on the back wall, 4.0 m away." },
        { tag: "p", class: "rt-line", text: "Clock lands on the back wall." },
        { tag: "p", class: "rt-line", text: "1 of 2 devices on now." },
        { tag: "p", class: "rt-note", text: "Built by hand from your measurements. Nothing here moves anything in the room." },
      ],
    },
    { tag: "div", class: "rt-stage", children: [{ tag: "canvas", class: "rt-canvas", label: "The room in 3D" }, { tag: "div", class: "rt-labels", hidden: "true" }] },
  ]);
  const empty = roomWallView({ kind: "room", guest: true, room: null, layout: null, layouts: 0, devices: "off" }, { guestNow: false });
  const parts = tree(RoomPanel({ view: empty }));
  assert.deepEqual(parts[1], { tag: "div", class: "rt-stage", children: [{ tag: "p", class: "rt-empty", text: empty.empty }] });
  assert.ok(JSON.stringify(parts[0]).includes('"rt-guest"'));
});

test("a view with no shapes, looks or sky is drawn as it always was: the room's shell and floor, a box per item with its turned size, a dot per device, the projector aimed, and the beam with its parts", async () => {
  const { buildScene, colours } = await bundled("./src/room-scene.ts");
  const view = roomWallView({ kind: "room", guest: false, room, layout, layouts: 1, devices: "ok" }, { guestNow: false });
  assert.ok(view.scene !== null);
  const { looks: _looks, sky: _sky, ...old } = view.scene;
  const plain = { ...old, boxes: old.boxes.map(({ shape: _shape, turn: _turn, width: _width, depth: _depth, colour: _colour, live: _live, ...box }) => box) };
  /** @type {Three} */
  const group = buildScene(plain);
  const keyed = group.children.filter((one) => typeof one.userData.key === "string");
  assert.deepEqual(keyed.map((one) => one.userData.key), ["item-i1", "item-i2", "device-0123456789ab", "device-ba9876543210"]);
  const desk = keyed[0];
  assert.deepEqual(desk.geometry?.parameters, { width: 70, height: 75, depth: 140, widthSegments: 1, heightSegments: 1, depthSegments: 1 }, "turned a quarter: 70 across, 140 along");
  assert.deepEqual([desk.position.x, desk.position.y, desk.position.z], [200, 37.5, 100], "three.js has y up, so the plan's y is its z");
  assert.equal(keyed[1].material?.transparent, true, "doors and windows are see-through");
  const shell = group.children.find((one) => one.userData.shell === true);
  assert.deepEqual([shell?.position.x, shell?.position.y, shell?.position.z], [200, 125, 250]);
  const floor = group.children[1];
  assert.ok(floor.position.y + /** @type {any} */ (floor.geometry?.parameters).height / 2 > 0, "the floor's top isn't level with the shell's own, or the two flicker through each other");
  const projector = group.children.find((one) => one.children.some((child) => child.userData.key === "projector"));
  assert.ok(projector !== undefined);
  assert.deepEqual([projector.position.x, projector.position.y, projector.position.z], [200, 120, 400]);
  assert.ok(Math.abs(projector.rotation.y + Math.PI / 2) < 1e-9 && Math.abs(projector.rotation.x - Math.PI / 18) < 1e-9, "aim 90 turns it to the right wall, tilt 10 tips it up");
  assert.equal(group.children.length, 3 + 2 * 2 + 2 + 1 + 3 + 1, "shell, floor, outline; a box and its edges per item; a dot per device; the projector; the beam's rays, picture and edge; one outline per part");
  assert.equal(colours.on, "#5fe0b7");
  const none = buildScene({ ...plain, beam: null, projector: null, boxes: [], dots: [] });
  assert.equal(none.children.length, 3);
});

test("the views file draws into a box the plain code leaves alone, lets the graphics go when forgotten, and says so when the screen can't draw 3D", () => {
  const source = readFileSync(new URL("./src/wall-room-view.tsx", import.meta.url), "utf8");
  assert.match(source, /export function drawRoomTwin\(box: HTMLElement, view: RoomWallView\): void/);
  assert.match(source, /export function forgetRoomTwin\(box: HTMLElement\): void/);
  assert.match(source, /createRoomScene\(canvas, \{ pixelRatio: 1 \}\)/, "one pixel per pixel on the projector");
  assert.match(source, /scene\.dispose\(\)/);
  assert.match(source, /\(view\.live \?\? \[\]\)\.map/, "a wall left open from before the live rows still draws the room");
  assert.match(source, /catch \{\n    scenes\.set\(box, "failed"\);/);
  const scene = readFileSync(new URL("./src/room-scene.ts", import.meta.url), "utf8");
  assert.doesNotMatch(scene, /setAnimationLoop|setInterval/, "it draws only when something changes, never in a loop");
  assert.match(scene, /powerPreference: "low-power"/);
  assert.match(scene, /renderer\.forceContextLoss\(\);\n\s*renderer\.dispose\(\);/, "the WebGL context is let go at once, not left for the browser to collect");
});

test("labels never sit on each other: the picked one first, then devices, then items, up to the most, skipping any that would overlap", async () => {
  const { labelsShown } = await bundled("./src/room-labels.ts");
  const at = (/** @type {string} */ key, /** @type {number} */ left, /** @type {number} */ top, picked = false) => ({ key, label: "Twelve chars", left, top, picked });
  const labels = [at("item-a", 100, 100), at("device-b", 110, 105), at("item-c", 400, 100), at("item-d", 405, 300, true), at("item-e", 410, 305)];
  assert.deepEqual(labelsShown(labels, 10, 8, 24).map((/** @type {{ key: string }} */ one) => one.key), ["item-d", "device-b", "item-c"]);
  assert.deepEqual(labelsShown(labels, 2, 8, 24).map((/** @type {{ key: string }} */ one) => one.key), ["item-d", "device-b"]);
});

test("a live thing's row on the wall opens its page by the highlight's A, through the hub, and there's nothing to choose once the page shuts or for a page that's private", async () => {
  /** @type {any[]} */
  const sent = [];
  const live = { guest: false, at: "2027-01-01T20:00:00.000Z", sky: null, tv: { state: "on", title: "Weather", under: "" }, server: { state: "good", words: "All good" }, printer: null };
  const things = [["i3", "TV"], ["i4", "Server"]].map(([id, name]) => ({ ...layout.items[0], id, name, kind: "box" }));
  const page = { kind: "room", guest: false, room, layout: { ...layout, items: things }, layouts: 1, devices: "ok", live, looks: { room: null, items: {} } };
  const wall = await openWall({ picture: { look: "new", remote: true }, looks: { home }, details: { room: page }, replies: { "/api/controls/do": (/** @type {any} */ ask) => (sent.push(ask.body), { ok: true }), "/api/controls/menu": { sections: [] } } });
  await wall.see(() => wall.hub.open("room", "Your room in 3D"));
  await wall.pass(2_000);
  const view = wall.drawn.findLast((one) => one.name === "drawRoomTwin")?.given[1];
  assert.deepEqual(view?.live.map((/** @type {any} */ row) => [row.kind, row.page]), [["tv", null], ["server", "server"]]);
  const row = Object.assign(wall.page.createElement("p"), { textContent: "Server: all good" });
  row.dataset.rtPage = "server";
  wall.page.getElementById("rt-body")?.append(row);
  const press = async (/** @type {string} */ key) => {
    wall.view.dispatchEvent(pageEvent("keydown", { key, keyCode: 0 }));
    await wall.pass(300);
  };
  await press("ArrowDown");
  await press("Enter");
  assert.deepEqual(sent.map((one) => [one.open, one.press]), [["server", null]]);
  sent.length = 0;
  await wall.see(() => {
    wall.hub.privateNow = ["server"];
    wall.hub.moved();
  });
  await press("Enter");
  assert.deepEqual(sent, [], "a private page isn't offered");
  assert.deepEqual(wall.troubles, []);
});

test("a tap of the wand on a live row asks the hub too, and the rows say where they go", async () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /if \(reached\?\.kind === "page"\) void askControls\("do", [^\n]*open: reached\.key \}\) \}\)\.catch\(\(\) => null\);/);
  const { RoomPanel } = await bundled("./src/wall-room-view.tsx");
  const base = roomWallView({ kind: "room", guest: false, room, layout, layouts: 1, devices: "ok" }, { guestNow: false });
  const rows = /** @type {import("./room-live.js").LiveRow[]} */ ([{ kind: "tv", name: "TV", words: "on, Weather", tone: "on", page: null }, { kind: "server", name: "Server", words: "all good", tone: "on", page: "server" }]);
  const side = tree(RoomPanel({ view: { ...base, live: rows } }))[0].children?.slice(2, 4);
  assert.deepEqual(side?.map((one) => one.class), ["rt-live rt-is-on", "rt-live rt-is-on rt-opens"]);
  assert.match(JSON.stringify(side), /"TV"[^]*on, Weather[^]*"Server"[^]*all good/);
});
