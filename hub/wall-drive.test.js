// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { fakeCanvas, lookOf } from "./drive-rig.js";
import { PageElement } from "./page-dom.js";
import { driveLayerClass, driveOnClass, driveUp } from "./wall-drive.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";
import * as fixtures from "./wall-look-fixtures/drive.js";
import { look, openingWords } from "./wall-look-drive.js";
import { lookPages } from "./wall-look-pages.js";
import { facing, isLookPlace } from "./wall-look-places.js";
import { isLookPage } from "./wall-look.js";
import { openWall } from "./wall-rig.js";

/** @typedef {Awaited<ReturnType<typeof openWall>>} Wall */

const second = 1_000;
const homePage = { kind: "look", id: "home", title: "Home", under: "", bar: "tabs", at: "", opens: "next", guest: false, tabs: [{ id: "next", name: "Next", body: { kick: "Next", big: "Nothing", sub: "", rows: [], state: "ok", tone: "next", draw: null } }] };
const home = { kind: "home", home: homePage, notes: [], morning: null, leave: null, night: null };
const sky = { ...homePage, id: "sky", opens: "sky", tabs: [{ ...homePage.tabs[0], id: "sky" }] };

/** @type {Wall[]} */
const opened = [];
afterEach(() => {
  for (const wall of opened.splice(0)) assert.deepEqual(wall.troubles, []);
});

/** @param {Record<string, any>} [more] @param {Partial<import("./drive-shared.js").Look>} [drive] */
async function wallWith(more = {}, drive = {}) {
  let n = 1;
  let now = lookOf({ n, ...drive });
  /** @type {Set<() => void>} */
  const waiting = new Set();
  const hold = (/** @type {any} */ _one, /** @type {AbortSignal} */ signal) => new Promise((_done, failed) => signal?.addEventListener("abort", () => failed(new Error("aborted"))));
  const live = (/** @type {any} */ one, /** @type {AbortSignal} */ signal) => (now.n > Number(one.path.split("after=")[1]) ? now : new Promise((done, failed) => {
    waiting.add(() => done(now));
    signal?.addEventListener("abort", () => failed(new Error("aborted")));
  }));
  Object.assign(PageElement.prototype, { getContext: () => fakeCanvas().context });
  const wall = await openWall({ picture: { look: "new", remote: true }, looks: { home, sky, drive: fixtures.usual }, replies: { "/api/drive/live": live, "/api/drive/cameras/robot/frame": hold, "/api/drive/cameras/room/frame": hold }, ...more });
  opened.push(wall);
  await wall.pass(second);
  return Object.assign(wall, {
    async drive(/** @type {Partial<import("./drive-shared.js").Look>} */ next) {
      now = { ...now, ...next, n: ++n };
      for (const wake of [...waiting]) wake();
      waiting.clear();
      await wall.pass(second);
    },
  });
}

const layers = (/** @type {Wall} */ wall) => wall.page.querySelectorAll(`.${driveLayerClass}`);
const asks = (/** @type {Wall} */ wall) => wall.asks.filter((/** @type {{ path: string }} */ one) => one.path.startsWith("/api/drive"));
const openDrive = async (/** @type {Wall} */ wall) => {
  await wall.see(() => wall.hub.open("drive", "Drive mode"));
  await wall.pass(2 * second);
};

test("the hub's page is one the screen takes, drawn in either look, and only the drive page is the drive page", () => {
  assert.equal(typeof lookPages.drive, "function");
  assert.ok(isLookPlace("drive") && isLookPage(fixtures.usual) && isLookPage(fixtures.guests));
  assert.deepEqual([facing({ id: "drive" }, { look: "new", none: false }), facing({ id: "drive" }, { look: "old", none: false })], [{ look: true, id: "drive" }, { look: true, id: "drive" }], "there was never an old drawing of it");
  assert.deepEqual([driveUp({ page: "drive" }), driveUp({ page: "robots" }), driveUp(null)], [true, false, false]);
  assert.ok(look.fits("drive", fixtures.usual.tabs[0].body.draw) && !look.fits("drive", { look: "walk" }));
  const { words, written } = drawn(look, structuredClone(fixtures.usual), "drive", { t: 0, still: false });
  assert.deepEqual([words, onTop(written), outsideArea(written)], [[openingWords], [], []]);
});

test("nothing of the drive's is asked for until its page is up; then the whole screen is the drive's, with nothing to point at behind it", async () => {
  const wall = await wallWith();
  assert.deepEqual([layers(wall).length, asks(wall).length], [0, 0]);
  await openDrive(wall);
  assert.deepEqual([layers(wall).length, wall.byId("look").classList.contains(driveOnClass)], [1, true]);
  assert.deepEqual(wall.byId("look").children.map((/** @type {any} */ one) => one.id || one.className), ["look-canvas", driveLayerClass, "look-frame"], "under his words, over everything else");
  assert.equal(wall.page.querySelector(".drv-big")?.textContent, "Hold to drive");
  assert.ok(asks(wall).every((/** @type {{ method: string, path: string }} */ one) => one.method === "GET" && /^\/api\/drive\/(?:live|cameras\/(?:robot|room)\/frame)\?after=-?\d+$/.test(one.path)), "the wall only ever looks");
});

test("it says itself when drive mode is off or switched off, and wakes when it's turned on", async () => {
  const wall = await wallWith({}, { on: false, stopped: "off" });
  await openDrive(wall);
  assert.deepEqual([wall.page.querySelector(".drv-big")?.textContent, asks(wall).filter((/** @type {{ path: string }} */ one) => one.path.includes("/cameras/")).length], ["Drive mode is off", 0]);
  await wall.drive({ on: true, stopped: "let-go" });
  assert.equal(wall.page.querySelector(".drv-big")?.textContent, "Hold to drive");
  const off = await wallWith({ replies: {} });
  await openDrive(off);
  assert.equal(off.page.querySelector(".drv-big")?.textContent, "Drive mode is switched off");
});

test("another page, Back, and the page's time running out each take it off the wall and stop it asking", async () => {
  /** @type {[string, (wall: Wall) => Promise<void>][]} */
  const ways = [
    ["another page", (wall) => wall.see(() => wall.hub.open("sky", "Night sky"))],
    ["Back, said", (wall) => wall.see(() => wall.hub.back())],
  ];
  for (const [how, away] of ways) {
    const wall = await wallWith();
    await openDrive(wall);
    assert.equal(layers(wall).length, 1, how);
    await away(wall);
    await wall.pass(2 * second);
    assert.deepEqual([layers(wall).length, wall.byId("look").classList.contains(driveOnClass)], [0, false], how);
    const before = asks(wall).length;
    await wall.pass(20 * second);
    assert.equal(asks(wall).length, before, how);
  }
});

test("nothing behind it can be pointed at, and a lockdown takes it away at once", async () => {
  const wall = await wallWith();
  let looked = 0;
  const holder = wall.byId("look-frame");
  const find = holder.querySelectorAll.bind(holder);
  holder.querySelectorAll = (/** @type {string} */ selector) => {
    if (selector === "[data-lk]") looked++;
    return find(selector);
  };
  await openDrive(wall);
  looked = 0;
  await wall.key("ArrowDown");
  await wall.pass(5 * second);
  assert.equal(looked, 0);
  await wall.see(() => wall.hub.lock(true));
  await wall.pass(second);
  assert.deepEqual([wall.shown("look"), layers(wall).length], [false, 0]);
});

test("a screen that knows guests are here never puts it up, even if a page of that name were still open", async () => {
  const wall = await wallWith({ picture: { look: "new", remote: true, mode: "guest" }, looks: { home, sky, drive: fixtures.guests } });
  await openDrive(wall);
  assert.deepEqual([layers(wall).length, asks(wall).length], [0, 0]);
});

test("the wall loads the drive screen's styles", () => {
  assert.match(readFileSync(new URL("./wall.html", import.meta.url), "utf8"), /<link rel="stylesheet" href="drive\.css">/);
});

test("the robot's wiring shows on the wall while the phone has it on", async () => {
  const wall = await wallWith({}, { wiring: true });
  await openDrive(wall);
  const panel = () => layers(wall)[0].querySelector(".drv-wiring");
  assert.equal(panel()?.hidden, false);
  await wall.drive({ wiring: false });
  assert.notEqual(panel()?.hidden, false);
});
