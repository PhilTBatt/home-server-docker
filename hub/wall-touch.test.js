// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { isTouchDrawer } from "./wall-preact.js";
import { statusOf } from "./wall-touch-show.js";
import { angleStep, createTouchReader, feltOf, feltWords, holdMs, mirrorAddress, mostZoom, noteWords, onRing, queueMost, queued, requestsFor, stagePoint, swipeLeast, swipeMostMs, tapMost, touchMode, touchOn, touchView, wandUnit, zoomFor, zoomPages, zoomTransform } from "./wall-touch.js";
import { readGesture } from "./wall-wand.js";
import { fakeCanvas, lookOf } from "./drive-rig.js";
import { PageElement } from "./page-dom.js";
import { usual as drive } from "./wall-look-fixtures/drive.js";
import { openWall } from "./wall-rig.js";

const ring = { cx: 640, cy: 375, rx: 440, ry: 245 };
/** @type {import("./wall-touch.js").Room} */
const orbitRoom = { ring, count: 6, zoomable: false };
/** @type {import("./wall-touch.js").Room} */
const mapRoom = { ring: null, count: 0, zoomable: true };
/** @type {import("./wall-touch.js").Room} */
const pageRoom = { ring: null, count: 0, zoomable: false };

test("touch mode is only wall.html?touch=1, and touch only counts as on with the picture's touch: true", () => {
  assert.equal(touchMode("?touch=1"), true);
  assert.equal(touchMode("?debug=1&touch=1"), true);
  for (const search of ["", "?touch=0", "?touch=yes", "?touch"]) assert.equal(touchMode(search), false, search);
  assert.equal(touchOn({ touch: true }), true);
  for (const picture of [null, {}, { touch: "true" }, [true], { touch: 1 }]) assert.equal(touchOn(picture), false, JSON.stringify(picture));
});

test("a touch on a letterboxed phone lands on the wall's own 1280 by 720 stage, and the bars are outside it", () => {
  assert.deepEqual(stagePoint(640, 360, 1280, 720), { x: 640, y: 360 });
  const phone = { width: 915, height: 412 };
  const scale = 412 / 720;
  const left = (915 - 1280 * scale) / 2;
  const middle = stagePoint(915 / 2, 206, phone.width, phone.height);
  assert.ok(middle !== null && Math.abs(middle.x - 640) < 1e-9 && Math.abs(middle.y - 360) < 1e-9);
  assert.equal(stagePoint(left - 2, 100, phone.width, phone.height), null, "a touch in the side bar isn't on the wall");
  assert.deepEqual(stagePoint(left - 50, -5, phone.width, phone.height, true), { x: 0, y: 0 }, "a finger already down is held to the edge");
  assert.deepEqual(wandUnit({ x: 0, y: 0 }), { x: -1, y: -1 });
  assert.deepEqual(wandUnit({ x: 1280, y: 720 }), { x: 1, y: 1 });
  assert.deepEqual(wandUnit({ x: 640, y: 360 }), { x: 0, y: 0 });
  assert.deepEqual(wandUnit({ x: 2000, y: -10 }), { x: 1, y: -1 });
  assert.equal(mirrorAddress(7), "/api/wall/wand?after=7", "the phone's copy never tells the hub what it points at");
});

test("a quick touch that hardly moves is a tap where it started; the wall's pointer goes there first, then the tap", () => {
  const reader = createTouchReader();
  assert.deepEqual(reader.down(1, { x: 300, y: 200 }, 0, pageRoom), []);
  assert.deepEqual(reader.move(1, { x: 300 + tapMost - 1, y: 200 }, 50, pageRoom), []);
  assert.deepEqual(reader.up(1, { x: 310, y: 205 }, 200), [{ kind: "tap", x: 300, y: 200 }]);
  let n = 10;
  assert.deepEqual(requestsFor({ kind: "tap", x: 960, y: 180 }, () => n++), [
    { path: "/api/wand/move", body: { seq: 10, x: 0.5, y: -0.5 } },
    { path: "/api/wand/gesture", body: { seq: 11, kind: "tap" } },
  ]);
  assert.deepEqual(reader.mode(), "idle");
});

test("holding still is a long-press: hold-start once, at the spot, then hold-end on letting go", () => {
  const reader = createTouchReader();
  reader.down(1, { x: 500, y: 300 }, 0, pageRoom);
  assert.deepEqual(reader.held(holdMs - 1), []);
  assert.deepEqual(reader.held(holdMs), [{ kind: "hold-start", x: 500, y: 300 }]);
  assert.deepEqual(reader.held(holdMs + 100), [], "only once");
  assert.deepEqual(reader.up(1, { x: 500, y: 300 }, holdMs + 400), [{ kind: "hold-end" }]);
  reader.down(2, { x: 500, y: 300 }, 1_000, pageRoom);
  reader.move(2, { x: 600, y: 300 }, 1_100, pageRoom);
  assert.deepEqual(reader.held(1_000 + holdMs), [], "a finger that moved isn't a long-press");
  reader.up(2, { x: 600, y: 300 }, 1_000 + holdMs);
  reader.down(3, { x: 500, y: 300 }, 2_000, pageRoom);
  reader.held(2_000 + holdMs);
  assert.deepEqual(reader.cancel(3), [{ kind: "hold-end" }], "a cancelled hold still ends on the wall");
  let n = 0;
  assert.deepEqual(requestsFor({ kind: "hold-start", x: 640, y: 360 }, () => n++).map((one) => one.body), [{ seq: 0, x: 0, y: 0 }, { seq: 1, kind: "hold-start" }]);
});

test("a long press past the hold time is never also a tap", () => {
  const reader = createTouchReader();
  reader.down(1, { x: 500, y: 300 }, 0, pageRoom);
  assert.deepEqual(reader.up(1, { x: 500, y: 300 }, holdMs + 5), []);
});

test("a quick sideways slide is a swipe: left for the next page, right for the one before; slow, short or up-and-down ones aren't", () => {
  /**
   * @param {number} dx
   * @param {number} dy
   * @param {number} ms
   */
  const swipe = (dx, dy, ms) => {
    const reader = createTouchReader();
    reader.down(1, { x: 640, y: 360 }, 0, pageRoom);
    reader.move(1, { x: 640 + dx / 2, y: 360 + dy / 2 }, ms / 2, pageRoom);
    return reader.up(1, { x: 640 + dx, y: 360 + dy }, ms);
  };
  assert.deepEqual(swipe(-swipeLeast, 0, 300), [{ kind: "swipe", way: "next" }]);
  assert.deepEqual(swipe(swipeLeast + 40, 30, 300), [{ kind: "swipe", way: "back" }]);
  assert.deepEqual(swipe(-(swipeLeast - 1), 0, 300), []);
  assert.deepEqual(swipe(-200, 150, 300), []);
  assert.deepEqual(swipe(-200, 0, swipeMostMs + 1), []);
  let n = 4;
  assert.deepEqual(requestsFor({ kind: "swipe", way: "next" }, () => n++), [{ path: "/api/wand/gesture", body: { seq: 4, kind: "swipe", way: "next" } }]);
});

test("dragging along the orbit spins it a slot at a time, clockwise as round and anticlockwise as back; off the ring it's a slide", () => {
  assert.equal(onRing({ x: 1080, y: 375 }, ring), true);
  assert.equal(onRing({ x: 640, y: 375 }, ring), false);
  assert.ok(Math.abs(angleStep(3, -3) - (2 * Math.PI - 6)) < 1e-9);
  const reader = createTouchReader();
  reader.down(1, { x: 1080, y: 375 }, 0, orbitRoom);
  /** @type {import("./wall-touch.js").Touch[]} */
  const out = [];
  for (let i = 1; i <= 20; i++) {
    const angle = (i / 20) * (Math.PI / 2);
    out.push(...reader.move(1, { x: 640 + 440 * Math.cos(angle), y: 375 + 245 * Math.sin(angle) }, i * 10, orbitRoom));
  }
  const turned = out.reduce((sum, one) => sum + (one.kind === "twist" ? one.turns : 0), 0);
  assert.ok(out.every((one) => one.kind === "twist" && one.turns > 0), "down the right side is clockwise, so round");
  assert.ok(Math.abs(turned - 1 / 6) < 1e-3, `a quarter turn moves one of six slots, not ${turned}`);
  assert.deepEqual(reader.up(1, { x: 640, y: 620 }, 300), [], "letting go after a spin is nothing more");
  const back = createTouchReader();
  back.down(1, { x: 1080, y: 375 }, 0, orbitRoom);
  const backOut = [];
  for (let i = 1; i <= 20; i++) {
    const angle = -(i / 20) * (Math.PI / 2);
    backOut.push(...back.move(1, { x: 640 + 440 * Math.cos(angle), y: 375 + 245 * Math.sin(angle) }, i * 10, orbitRoom));
  }
  assert.ok(backOut.length > 0 && backOut.every((one) => one.kind === "twist" && one.turns < 0));
  const pageOpen = createTouchReader();
  pageOpen.down(1, { x: 1080, y: 375 }, 0, pageRoom);
  assert.deepEqual(pageOpen.move(1, { x: 1080, y: 500 }, 50, pageRoom), [], "with a page open the ring isn't there to spin");
});

test("two fingers pinch only on a map page: zoom from 1 to 3, about where the fingers are, and moving both looks around", () => {
  const reader = createTouchReader();
  reader.down(1, { x: 540, y: 360 }, 0, mapRoom);
  assert.deepEqual(reader.down(2, { x: 740, y: 360 }, 10, mapRoom), []);
  assert.deepEqual(reader.move(2, { x: 940, y: 360 }, 50, mapRoom), [{ kind: "pinch", zoom: 2, x: -0.1562, y: 0 }], "the bit under the fingers stays under them");
  const looked = reader.move(1, { x: 640, y: 360 }, 60, mapRoom);
  assert.equal(looked.length, 1);
  const moved = looked[0];
  assert.ok(moved.kind === "pinch" && moved.zoom < 2);
  reader.move(2, { x: 4000, y: 360 }, 70, mapRoom);
  const most = reader.move(1, { x: 0, y: 360 }, 80, mapRoom);
  assert.ok(most.length === 0 || (most[0].kind === "pinch" && most[0].zoom === mostZoom));
  assert.deepEqual(reader.up(1, { x: 0, y: 360 }, 90), [], "lifting one finger after a pinch isn't a tap");
  assert.deepEqual(reader.up(2, { x: 1280, y: 360 }, 95), []);
  const flat = createTouchReader();
  flat.down(1, { x: 540, y: 360 }, 0, pageRoom);
  flat.down(2, { x: 740, y: 360 }, 10, pageRoom);
  assert.deepEqual(flat.move(2, { x: 940, y: 360 }, 50, pageRoom), [], "nothing to zoom on other pages");
  assert.deepEqual(flat.up(2, { x: 940, y: 360 }, 60), []);
  assert.deepEqual(flat.up(1, { x: 540, y: 360 }, 70), []);
  const held = createTouchReader();
  held.down(1, { x: 540, y: 360 }, 0, mapRoom);
  held.held(holdMs);
  assert.deepEqual(held.down(2, { x: 740, y: 360 }, holdMs + 10, mapRoom), [{ kind: "hold-end" }], "a second finger ends a long-press");
  let n = 1;
  assert.deepEqual(requestsFor({ kind: "pinch", zoom: 2, x: 0.5, y: 0 }, () => n++), [{ path: "/api/wand/gesture", body: { seq: 1, kind: "pinch", zoom: 2, x: 0.5, y: 0 } }]);
});

test("a zoom is drawn as a transform about its centre, only on the page it was made on, and not at all at 1", () => {
  assert.equal(zoomTransform(null), "");
  assert.equal(zoomTransform({ zoom: 1, x: 0, y: 0 }), "");
  assert.equal(zoomTransform({ zoom: 2, x: 0, y: 0 }), "translate(-640px, -360px) scale(2)");
  assert.equal(zoomTransform({ zoom: 3, x: -1, y: -1 }), "translate(0px, 0px) scale(3)");
  assert.equal(zoomTransform({ zoom: 9, x: 1, y: 1 }), "translate(-2560px, -1440px) scale(3)");
  assert.deepEqual(zoomPages, ["network", "server"]);
  const zoom = { page: "network", zoom: 2, x: 0, y: 0 };
  assert.equal(zoomFor(zoom, "network"), zoom);
  assert.equal(zoomFor(zoom, "server"), null);
  assert.equal(zoomFor(zoom, null), null);
  assert.equal(zoomFor({ ...zoom, page: "deals" }, "deals"), null);
});

test("queued spins add up and pinches keep only the newest, so a fast finger never floods the hub's 10 a second", () => {
  assert.deepEqual(queued([{ kind: "twist", turns: 0.25 }], { kind: "twist", turns: 0.25 }), [{ kind: "twist", turns: 0.5 }]);
  assert.deepEqual(queued([{ kind: "twist", turns: 0.75 }], { kind: "twist", turns: 0.75 }), [{ kind: "twist", turns: 1 }]);
  assert.deepEqual(queued([{ kind: "pinch", zoom: 2, x: 0, y: 0 }], { kind: "pinch", zoom: 2.5, x: 0.1, y: 0 }), [{ kind: "pinch", zoom: 2.5, x: 0.1, y: 0 }]);
  assert.deepEqual(queued([{ kind: "hold-end" }], { kind: "tap", x: 1, y: 2 }), [{ kind: "hold-end" }, { kind: "tap", x: 1, y: 2 }]);
  /** @type {import("./wall-touch.js").Touch[]} */
  let queue = [];
  for (let i = 0; i < 30; i++) queue = queued(queue, { kind: "swipe", way: i % 2 === 0 ? "next" : "back" });
  assert.equal(queue.length, queueMost);
});

test("the hub's answers: 401 asks for a login, 404 is off, a refused swipe or private page is fine, anything else failed", () => {
  assert.deepEqual([200, 401, 404, 409, 403, 429, 500, 0].map(statusOf), ["ok", "refused", "off", "ok", "ok", "failed", "failed", "failed"]);
});

test("the phone's own layer says what a touch did, and its note wins: login, then off, then failed", () => {
  assert.deepEqual(feltOf({ kind: "twist", turns: -0.2 }), { kind: "spin", way: "back" });
  assert.deepEqual([feltOf({ kind: "hold-start", x: 0, y: 0 }), feltOf({ kind: "hold-end" })], [{ kind: "hold", way: "on" }, { kind: "hold", way: "off" }]);
  assert.equal(feltWords(feltOf({ kind: "swipe", way: "next" })), "Next page");
  assert.equal(feltWords(feltOf({ kind: "pinch", zoom: 2.04, x: 0, y: 0 })), "Zoom 2x");
  assert.equal(feltWords(feltOf({ kind: "tap", x: 0, y: 0 })), "Tap: opening what's nearest");
  const felt = feltOf({ kind: "tap", x: 0, y: 0 });
  assert.equal(touchView({ on: true, refused: true, failed: true, felt, zoomable: false }).note, "login");
  assert.equal(touchView({ on: false, refused: false, failed: true, felt, zoomable: false }).note, "off");
  assert.equal(touchView({ on: true, refused: false, failed: true, felt, zoomable: false }).note, "failed");
  const fine = touchView({ on: true, refused: false, failed: false, felt, zoomable: true });
  assert.deepEqual([fine.note, fine.felt, fine.hints.map((one) => one.word)], ["", felt, ["Tap", "Drag the orbit", "Swipe", "Pinch", "Long-press"]]);
  assert.equal(touchView({ on: false, refused: false, failed: false, felt, zoomable: false }).felt, null);
  assert.ok(!touchView({ on: true, refused: false, failed: false, felt: null, zoomable: false }).hints.some((one) => one.word === "Pinch"));
  for (const note of /** @type {const} */ (["login", "off", "failed"])) assert.ok(noteWords(note).length > 10);
  assert.equal(noteWords(""), "");
});

test("the wall reads swipe and pinch from the hub's feed, pinch held to 1 to 3 and the centre to the stage", () => {
  assert.deepEqual(readGesture({ seq: 1, kind: "pinch", zoom: 2, x: 0.5, y: -0.5 }), { seq: 1, kind: "pinch", page: null, turns: 0, zoom: 2, x: 0.5, y: -0.5 });
  assert.deepEqual(readGesture({ seq: 1, kind: "pinch", zoom: 9, x: 4, y: -4 }), { seq: 1, kind: "pinch", page: null, turns: 0, zoom: 3, x: 1, y: -1 });
  assert.equal(readGesture({ seq: 1, kind: "pinch", zoom: 2, x: 0 }), null);
  assert.equal(readGesture({ seq: 1, kind: "pinch", zoom: "2", x: 0, y: 0 }), null);
  assert.deepEqual(readGesture({ seq: 2, kind: "swipe", way: "next", page: "server" }), { seq: 2, kind: "swipe", page: "server", turns: 0 });
  assert.deepEqual(readGesture({ seq: 2, kind: "swipe", way: "next", page: "<b>" }), { seq: 2, kind: "swipe", page: null, turns: 0 });
});

test("the guard knows a touch drawer", () => {
  assert.equal(isTouchDrawer({ drawTouch: () => {}, forgetTouch: () => {} }), true);
  assert.equal(isTouchDrawer({ drawTouch: () => {} }), false);
  assert.equal(isTouchDrawer(null), false);
});

/**
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/**
 * @param {unknown} node
 * @returns {unknown[]}
 */
function flat(node) {
  if (Array.isArray(node)) return node.flatMap(flat);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") return flat(/** @type {(props: unknown) => unknown} */ (one.type)(one.props));
  const children = flat(one.props.children);
  if (typeof one.type !== "string") return children;
  return [{ tag: one.type, class: String(one.props.class ?? ""), children }];
}

test("the Preact layer draws the felt chip and the hints as text, with tw- classes only", async () => {
  const built = await build({ entryPoints: [new URL("./src/wall-touch-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  /** @type {{ TouchLayer: (props: { view: import("./wall-touch.js").TouchView }) => unknown, drawTouch: unknown, forgetTouch: unknown }} */
  const views = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  assert.equal(isTouchDrawer(views), true);
  const view = touchView({ on: true, refused: false, failed: false, felt: { kind: "swipe", way: "next" }, zoomable: false });
  const drawn = flat(views.TouchLayer({ view }));
  assert.deepEqual(drawn[0], { tag: "span", class: "tw-felt tw-felt-swipe", children: ["Next page"] });
  assert.deepEqual(drawn[1], { tag: "div", class: "tw-hints", children: view.hints.map((hint) => ({ tag: "span", class: "tw-hint", children: [{ tag: "span", class: "tw-hint-word", children: [hint.word] }, " ", hint.does] })) });
  assert.equal(flat(views.TouchLayer({ view: { ...view, felt: null } })).length, 1, "no chip once it has faded");
  const source = readFileSync(new URL("./src/wall-touch-view.tsx", import.meta.url), "utf8");
  assert.ok(!source.includes("dangerouslySetInnerHTML") && !source.includes("className"));
});

test("wall.html: the touch layer sits outside the stage, so the real wall never draws it; the map layers that zoom are wrapped whole", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const stageEnd = html.indexOf('<section id="login"');
  const layer = html.indexOf('<section id="tw-touch" class="tw-touch"');
  assert.ok(layer > 0 && layer < stageEnd && html.lastIndexOf("</div>", layer) > html.indexOf('id="stage"'));
  assert.ok(/<section id="tw-touch"[^>]* hidden>/.test(html), "hidden unless the page is in touch mode");
  assert.ok(html.includes('<link rel="stylesheet" href="wall-touch.css">'));
  const network = html.slice(html.indexOf('<div id="nw-zoom" class="tw-zoom">'), html.indexOf('<p id="nw-empty"'));
  for (const id of ['id="nw-lines"', 'class="nw-core"', 'id="nw-devices"']) assert.ok(network.includes(id), id);
  const map = html.slice(html.indexOf('<div id="map-zoom" class="tw-zoom">'), html.indexOf('<div class="map-top">'));
  assert.ok(map.includes('id="map-city"'));
  assert.ok(!html.includes("style="));
});

test("tw- class names are new: none is used by the wall's, the phone's or the games' CSS", () => {
  const ours = readFileSync(new URL("./wall-touch.css", import.meta.url), "utf8");
  const classes = [...new Set([...ours.matchAll(/\.(tw-[a-z-]+)/g)].map((one) => one[1]))];
  assert.ok(classes.length >= 8);
  for (const file of ["wall.css", "wall-low-power.css", "wall-sky.css", "style.css"]) {
    const css = readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
    assert.ok(!/\.tw-/.test(css), file);
  }
  assert.ok(/body\.tw-touch \* \{[^}]*touch-action: none/.test(ours), "every element, or the browser takes a drag as a scroll and cancels it");
});

test("wall.js in touch mode: no voice, no pairing code, no keystone set-up, the plain letterbox, and pointing never sent", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.ok(wall.includes("if (!touching) void followVoice("));
  assert.ok(wall.includes("if (touchControl !== null) touchControl.refuse();\n  else if (login.hidden) showLogin();"));
  assert.ok(wall.includes("if (touching) return letterbox(window.innerWidth, window.innerHeight, width, height);"));
  assert.ok(wall.includes("if (touching || !setup.hidden || !login.hidden) return;"));
  assert.ok(wall.includes("function openSetup() {\n  if (touching) return;"), "a tap on the wall's fit chip opens the set-up there, never on the phone");
  assert.ok(wall.includes('if (touching || !login.hidden) return;'));
  assert.ok(wall.includes("fetch(touching ? mirrorAddress(after) : wandAddress(after, pointing)"));
  assert.ok(wall.includes("if (!touching && wand.asking !== null && pointing !== wand.sent) wand.asking.abort();"));
  assert.ok(wall.includes("if (touching) {\n  document.body.classList.add(\"tw-touch\");"));
});

test("the phone's Wall page offers Touch the wall only when the hub's features say touch, as a plain same-site link", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.ok(html.includes('<p id="touch-wall" hidden><a id="touch-wall-open" class="row door" href="/wall.html?touch=1">'));
  assert.ok(html.indexOf('id="touch-wall"') > html.indexOf('id="wand-on"'), "inside the wand's part, so it's only there with the wand");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(app.includes('byId("touch-wall").hidden = features.touch !== true;'));
});

test("in the new look a finger round a thing that turns turns it, two fingers bring it nearer, and the hints say so and nothing of the orbit", () => {
  const round = { cx: 833, cy: 360, rx: 230, ry: 230 };
  /** @type {import("./wall-touch.js").Room} */
  const thing = { ring: round, count: 24, zoomable: true, look: true };
  const reader = createTouchReader();
  reader.down(1, { x: 833 + 230, y: 360 }, 0, thing);
  const turned = reader.move(1, { x: 833, y: 360 + 230 }, 60, thing);
  assert.deepEqual(turned.map((one) => one.kind), ["twist"]);
  const near = createTouchReader();
  near.down(1, { x: 700, y: 360 }, 0, thing);
  near.down(2, { x: 900, y: 360 }, 10, thing);
  assert.deepEqual(near.move(2, { x: 1100, y: 360 }, 60, thing).map((one) => one.kind), ["pinch"]);
  const words = (/** @type {boolean} */ turns, zoomable = turns) => touchView({ on: true, refused: false, failed: false, felt: null, zoomable, turns, look: true }).hints.map((one) => one.word);
  assert.deepEqual(words(true), ["Tap", "Drag round it", "Swipe", "Pinch", "Long-press"]);
  assert.deepEqual(words(true, false), ["Tap", "Drag round it", "Swipe", "Long-press"]);
  assert.deepEqual(words(false), ["Tap", "Swipe", "Long-press"]);
});

test("the hints go once a touch has been made, and with only two on the orbit a short drag still spins it", () => {
  assert.deepEqual(touchView({ on: true, refused: false, failed: false, felt: null, zoomable: false, touched: true }).hints, []);
  assert.deepEqual(touchView({ on: false, refused: false, failed: false, felt: null, zoomable: false }).hints, [], "no hints under a note");
  const reader = createTouchReader();
  const two = { ring, count: 2, zoomable: false };
  reader.down(1, { x: 1080, y: 375 }, 0, two);
  /** @type {import("./wall-touch.js").Touch[]} */
  const out = [];
  for (let i = 1; i <= 10; i++) out.push(...reader.move(1, { x: 640 + 440 * Math.cos((i / 10) * (Math.PI / 3)), y: 375 + 245 * Math.sin((i / 10) * (Math.PI / 3)) }, i * 10, two));
  assert.deepEqual(out, [{ kind: "twist", turns: 0.1667 }]);
});

test("on a tablet the wall fills the screen, so the hints and Back go in its empty edges and not over the clock, and the ways out keep a 44 px tap", () => {
  const css = readFileSync(new URL("./wall-touch.css", import.meta.url), "utf8");
  const tablet = css.slice(css.indexOf("@media (min-width: 700px) and (min-height: 600px) and (pointer: coarse) {"));
  assert.ok(tablet.startsWith("@media"), "the tablet's own part, which no phone on its side is tall enough for");
  assert.match(tablet, /\.tw-felt-box \{\s*top: auto;\s*bottom: 4px;/);
  assert.match(tablet, /\.tw-hints \{\s*flex-direction: row;/);
  assert.match(tablet, /\.tw-back \{\s*left: 4px;\s*top: 2px;\s*min-height: 36px;/);
  assert.match(tablet, /\.tw-back::after \{\s*content: "";\s*position: absolute;\s*inset: -4px -6px -8px;/);
  assert.match(css, /\.tw-app::after \{\s*content: "";\s*position: absolute;\s*inset: -12px -5px -6px;/);
  assert.match(tablet, /\.tw-note \{\s*bottom: 40px;/, "a note sits above the hints");
});

const lookHome = { kind: "look", id: "home", title: "Home", under: "", bar: "tabs", at: "", opens: "next", guest: false, tabs: [{ id: "next", name: "Next", body: { kick: "Next", big: "Nothing", sub: "", rows: [], state: "ok", tone: "next", draw: null } }] };
const lookOne = (/** @type {string} */ id) => ({ ...lookHome, id, opens: id, tabs: [{ ...lookHome.tabs[0], id }] });

/** @param {Record<string, import("./page-rig.js").Reply>} [replies] */
async function touchWall(replies = {}) {
  Object.assign(PageElement.prototype, { getContext: () => fakeCanvas().context });
  const wall = await openWall({ search: "?touch=1", picture: { look: "new", wand: true, touch: true }, looks: { home: { kind: "home", home: lookHome, notes: [], morning: null, leave: null, night: null }, sky: lookOne("sky"), drive }, replies: { "/api/drive/live": lookOf({ n: 1, on: false, stopped: "off" }), "/api/drive/stop": { on: false }, "/api/controls/do": { ok: true }, ...replies } });
  await wall.pass(1_000);
  const back = wall.byId("tw-back");
  const sent = () => wall.asks.filter((/** @type {{ method: string, path: string }} */ one) => one.method === "POST" && ["/api/drive/stop", "/api/controls/do", "/api/wand/gesture"].includes(one.path));
  const open = async (/** @type {string} */ id) => {
    await wall.see(() => wall.hub.open(id, id));
    await wall.pass(2_000);
  };
  return Object.assign(wall, { back, sent, open });
}

test("the touch copy has a Back only while a page is up: it asks the hub for the page before, once a press, and never leaves the address", async () => {
  const wall = await touchWall();
  assert.equal(wall.back.hidden, true, "nothing to go back from on the wall's own page");
  await wall.open("sky");
  assert.deepEqual([wall.back.hidden, wall.back.textContent], [false, "Back"]);
  wall.back.click();
  wall.back.click();
  await wall.pass(500);
  const [ask, ...more] = wall.sent();
  assert.deepEqual([ask.path, { ...ask.body, screen: "" }, more], ["/api/controls/do", { screen: "", press: null, back: true }, []], "a second press before the hub has answered is the same press");
  assert.match(ask.body.screen, /^[a-z0-9]{12}$/);
  await wall.see(() => wall.hub.back());
  assert.equal(wall.back.hidden, true);
  assert.deepEqual(wall.troubles, []);
});

test("on the drive page it says Leave drive mode, on or off, and stops drive mode, which takes the page off", async () => {
  const wall = await touchWall();
  await wall.open("drive");
  assert.deepEqual([wall.back.hidden, wall.back.textContent], [false, "Leave drive mode"]);
  wall.back.click();
  await wall.pass(500);
  assert.deepEqual(wall.sent().map((/** @type {{ path: string, body: unknown }} */ one) => [one.path, one.body]), [["/api/drive/stop", {}]], "one ask, or the wall would go back twice");
});

test("a Back the hub didn't take says so and can be pressed again; one it won't take from this device says to log in, and Back stays for the next page", async () => {
  let status = 502;
  const wall = await touchWall({ "/api/drive/stop": () => new Response("{}", { status }) });
  await wall.open("drive");
  wall.back.click();
  await wall.pass(500);
  assert.deepEqual([wall.text("tw-note"), wall.back.hidden], [noteWords("failed"), false]);
  status = 403;
  wall.back.click();
  await wall.pass(500);
  assert.deepEqual([wall.text("tw-note"), wall.back.hidden, wall.sent().length], [noteWords("login"), false, 2]);
  await wall.open("sky");
  wall.back.click();
  await wall.pass(500);
  assert.deepEqual([wall.text("tw-note"), wall.sent().length], ["", 3], "a page the hub will take off for it still goes");
});

test("with drive mode switched off at the server its page still goes, by the ordinary Back", async () => {
  const wall = await touchWall({ "/api/drive/stop": () => new Response("{}", { status: 404 }) });
  await wall.open("drive");
  wall.back.click();
  await wall.pass(500);
  assert.deepEqual([wall.sent().map((/** @type {{ path: string }} */ one) => one.path), wall.text("tw-note")], [["/api/drive/stop", "/api/controls/do"], ""]);
});

test("the app's link says where it goes and sits away from Back, so a second tap on Back never leaves the wall", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.ok(html.includes('<a class="tw-app" href="/#wall/wand" aria-label="Go to the hub app">Hub app</a>'));
  assert.ok(html.includes('<button id="tw-back" class="tw-back" type="button" hidden>Back</button>'));
  const css = readFileSync(new URL("./wall-touch.css", import.meta.url), "utf8");
  assert.match(css, /\.tw-back \{\s*top: 6px;/);
  assert.match(css, /\.tw-app \{\s*bottom: 6px;/);
  assert.match(css, /body:has\(\.rs-sign:not\(\[hidden\]\)\) \.tw-app \{\s*bottom: calc\(max\(0px, \(100vh - 56\.25vw\) \/ 2\) \+ 48px\);/, "never over the sign that says Jarvis is looking through the robot");
});
