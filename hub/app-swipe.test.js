// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { openPage } from "./page-rig.js";
import { stepFrom } from "./app-swipe.js";
import { besideOf } from "./app-turn.js";
import { tabIds } from "./sections.js";

/** @typedef {Awaited<ReturnType<typeof openPage>>} Page */

/**
 * @param {Page} page
 * @param {any} from
 * @param {[number, number][]} path
 * @param {Record<string, unknown>} [more]
 */
async function drag(page, from, path, more = {}) {
  const say = (/** @type {string} */ type, /** @type {[number, number]} */ [clientX, clientY], /** @type {number} */ timeStamp) => from.dispatchEvent(pageEvent(type, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, buttons: 1, clientX, clientY, timeStamp, ...more }));
  say("pointerdown", path[0], 0);
  path.slice(1).forEach((at, i) => say("pointermove", at, 200 * (i + 1)));
  say("pointerup", /** @type {[number, number]} */ (path.at(-1)), 200 * path.length + 200);
  await page.pass(400);
}

const left = /** @type {[number, number][]} */ ([[300, 400], [280, 402], [120, 404], [60, 404]]);
const right = /** @type {[number, number][]} */ ([[60, 400], [80, 402], [240, 404], [300, 404]]);
const open = async (hash = "") => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash });
  page.byId("dashboard").box = { left: 0, top: 0, width: 360, height: 800 };
  return page;
};
const where = (/** @type {Page} */ page) => page.page.querySelectorAll("#dashboard > .tab").filter((one) => !one.hidden).map((one) => one.id.replace("page-", "")).join(" ");

test("a page turns past a third of the way or with a quick flick, and never the other way from the drag", () => {
  assert.deepEqual([stepFrom(0.31, 0), stepFrom(-0.31, 0), stepFrom(0.2, 0), stepFrom(0.1, -0.6), stepFrom(-0.1, 0.6), stepFrom(0.5, 0.6)], [1, -1, 0, 1, -1, 0]);
});

test("beside a place are the places next to it, and before a page inside one is where it was opened from", () => {
  const home = { page: "home", view: null };
  assert.equal(besideOf(home, home, -1), null);
  assert.deepEqual(besideOf(home, home, 1), { route: { page: tabIds[1], view: null }, up: false });
  assert.deepEqual(besideOf({ page: "bins", view: null }, home, -1), { route: home, up: true });
  assert.deepEqual(besideOf({ page: "bins", view: null }, home, 1), { route: { page: "travel", view: null }, up: false });
  assert.equal(besideOf({ page: "settings", view: null }, home, 1), null);
});

test("swiping goes along the places and back, stops at each end, and leaves nothing turned or doubled up", async () => {
  const page = await open();
  const dashboard = page.byId("dashboard");
  await drag(page, page.byId("page-home"), left);
  assert.deepEqual([where(page), page.view.location.hash], ["day", "#day"]);
  await drag(page, page.byId("page-day"), right);
  assert.equal(where(page), "home");
  await drag(page, page.byId("page-home"), right);
  assert.equal(where(page), "home", "there's nothing before Home");
  assert.equal(dashboard.classList.contains("is-turning"), false);
  assert.deepEqual(page.page.querySelectorAll(".is-beside").length, 0);
});

test("a swipe back from a page goes to where it was opened from, as Back does", async () => {
  const page = await open();
  await page.click(page.page.querySelector('#home-tiles [data-tile="bins"]'));
  assert.deepEqual([where(page), page.view.history.at], ["bins", 1]);
  await drag(page, page.byId("page-bins"), right);
  await page.pass(400);
  assert.deepEqual([where(page), page.view.history.at], ["home", 0]);
});

test("a short drag springs back, and scrolling down is never taken for a swipe", async () => {
  const page = await open();
  await drag(page, page.byId("page-home"), [[300, 400], [280, 401], [250, 402]]);
  assert.equal(where(page), "home");
  await drag(page, page.byId("page-home"), [[300, 400], [285, 440], [100, 700]]);
  assert.equal(where(page), "home");
});

test("a drag on something that's dragged itself never turns the page: a slider, the train, the bar and the row of places", async () => {
  const page = await open("#room");
  const [slider, train] = [page.page.querySelector(".rl-slider"), page.page.querySelector(".top-train")];
  assert.ok(slider !== null && train !== null);
  for (const from of [slider, train, page.byId("talk"), page.byId("tab-button-room")]) {
    await drag(page, from, left);
    assert.equal(where(page), "room", from.id || from.className);
  }
  const looks = page.byId("lights-card");
  page.view.getComputedStyle = () => ({ touchAction: "none" });
  await drag(page, looks, left);
  assert.equal(where(page), "room");
});

test("a device waiting to go on the house map is dragged by any part of its row, and the page stays", async () => {
  const page = await open("#house/map");
  await drag(page, page.byId("house-map-tray"), left);
  assert.equal(where(page), "house");
});

test("zoomed in, a finger moves round the page and never turns it", async () => {
  const page = await open();
  /** @type {any} */ (page.view).visualViewport = { scale: 2, addEventListener() {} };
  await drag(page, page.byId("page-home"), left);
  assert.equal(where(page), "home");
});

test("after a reload the page before is still the one it was opened from", async () => {
  const page = await open();
  await page.click(page.page.querySelector('#home-tiles [data-tile="bins"]'));
  assert.equal(page.view.history.state.below, "");
  const again = await openPage({ features: featuresOf("all"), replies: pageReplies(), history: page.view.history.entries });
  again.byId("dashboard").box = { left: 0, top: 0, width: 360, height: 800 };
  const from = again.byId("page-bins");
  for (const [type, clientX] of /** @type {[string, number][]} */ ([["pointerdown", 60], ["pointermove", 90], ["pointermove", 200]])) from.dispatchEvent(pageEvent(type, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, buttons: 1, clientX, clientY: 400, timeStamp: clientX }));
  assert.equal(where(again), "home bins", "Home is what comes in beside it, not Bins' own place");
});
