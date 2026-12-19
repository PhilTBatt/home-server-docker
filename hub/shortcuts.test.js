// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { openPage, replied } from "./page-rig.js";
import { movedHashes, pageOf, pages, routeFrom } from "./sections.js";
import { shortcutIn, talkAsleep, talkReady } from "./shortcuts.js";

const manifest = JSON.parse(readFileSync(new URL("./manifest.webmanifest", import.meta.url), "utf8"));
const served = new URL("https://hub.home/manifest.webmanifest");
const asked = ["#talk", "#note", "#find"];

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string}
 */
function where(page) {
  return page.page.querySelectorAll("#dashboard > .tab").filter((/** @type {any} */ one) => !one.hidden).map((/** @type {any} */ one) => one.id.replace("page-", "")).join(" ");
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {Record<string, boolean>}
 */
function opened(page) {
  return { talk: page.shown("talk-sheet"), note: page.byId("note-dialog").open === true, find: page.byId("find-sheet").open === true, where: where(page) === "travel" };
}

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string[]}
 */
function addresses(page) {
  return page.view.history.entries.map((/** @type {{ hash: string }} */ one) => one.hash);
}

function microphone() {
  const mic = { asked: 0 };
  const navigator = { vibrate: () => true, mediaDevices: { getUserMedia: () => { mic.asked += 1; return new Promise(() => {}); } } };
  return { mic, around: { navigator } };
}

/**
 * @param {Record<string, unknown>} [more]
 */
function guests(more = {}) {
  const good = pageReplies();
  return { ...good, "/api/mode": { ...good["/api/mode"], mode: "guest" }, ...more };
}

test("the app's icon offers Talk to Jarvis, Next train, Note and Find anything, each in the app's scope, with a 96 by 96 picture", () => {
  assert.deepEqual(manifest.shortcuts.map((/** @type {{ name: string }} */ one) => one.name), ["Talk to Jarvis", "Next train", "Note", "Find anything"]);
  const scope = new URL(manifest.scope, served).href;
  for (const shortcut of manifest.shortcuts) {
    assert.ok(typeof shortcut.short_name === "string" && shortcut.short_name.length <= 12, shortcut.name);
    const url = new URL(shortcut.url, served);
    assert.ok(url.href.startsWith(scope), `${shortcut.name} is outside the app's scope`);
    assert.equal(url.origin + url.pathname + url.search, new URL(manifest.start_url, served).href, `${shortcut.name} opens the phone page itself`);
    assert.equal(shortcut.icons.length, 1, shortcut.name);
    for (const icon of shortcut.icons) {
      assert.equal(icon.sizes, "96x96", shortcut.name);
      assert.equal(icon.type, "image/png", shortcut.name);
      assert.equal(icon.purpose, undefined, `${shortcut.name}: Chrome picks a shortcut's icon from the "any" ones`);
      const file = new URL(`./${icon.src}`, import.meta.url);
      assert.ok(existsSync(file), icon.src);
      const png = readFileSync(file);
      assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${icon.src} is a PNG`);
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [96, 96], icon.src);
    }
  }
});

test("every shortcut's address is one the page acts on: one of its own, or a page and view the router knows", () => {
  for (const shortcut of manifest.shortcuts) {
    const hash = new URL(shortcut.url, served).hash;
    if (shortcutIn(hash) !== null) continue;
    const [id, view] = hash.replace("#", "").split("/");
    assert.deepEqual(routeFrom(hash), { page: id, view: view ?? null }, shortcut.name);
    assert.ok(pageOf(id) !== null, shortcut.name);
  }
  assert.deepEqual(manifest.shortcuts.map((/** @type {{ url: string }} */ one) => new URL(one.url, served).hash).filter((/** @type {string} */ hash) => shortcutIn(hash) !== null), asked);
  for (const hash of asked) {
    const id = hash.replace("#", "");
    assert.equal(pages.some((page) => page.id === id) || id in movedHashes, false, `${hash} would also open a page`);
  }
  for (const hash of ["", "#", "#talk/now", "#TALK", "#notes", "#find?x", "#home", "#constructor", "#toString", "#__proto__"]) assert.equal(shortcutIn(hash), null, hash);
});

test("Talk to Jarvis opens the talk sheet ready, and never the microphone, however long it's left", async () => {
  const { mic, around } = microphone();
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#talk", around });
  assert.equal(page.shown("talk-sheet"), true);
  assert.equal(page.text("talk-status"), talkReady);
  assert.equal(where(page), "home");
  await page.pass(120_000);
  assert.equal(mic.asked, 0);
  assert.equal(page.byId("talk").classList.contains("recording"), false);
  assert.equal(page.shown("talk-sheet"), true);
  await page.click("talk-close");
  assert.equal(page.shown("talk-sheet"), false);
  assert.equal(mic.asked, 0);
});

test("Talk to Jarvis says so when he isn't running, and does nothing with talking switched off", async () => {
  const asleep = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/talk/status": { jarvis: false, taps: false, notMe: false } }, hash: "#talk" });
  await asleep.settle();
  assert.equal(asleep.shown("talk-sheet"), true);
  assert.equal(asleep.text("talk-status"), talkAsleep);
  const off = await openPage({ features: { ...featuresOf("all"), talk: false }, replies: pageReplies(), hash: "#talk" });
  assert.equal(off.shown("talk-sheet"), false);
  assert.equal(where(off), "home");
});

test("Next train, Note and Find anything each open their thing, on Home behind it, and the rest stay shut", async () => {
  const cases = /** @type {const} */ ([["#travel/now", "where"], ["#note", "note"], ["#find", "find"], ["#talk", "talk"]]);
  for (const [hash, thing] of cases) {
    const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash });
    const now = opened(page);
    assert.deepEqual(Object.keys(now).filter((key) => now[key]), [thing], hash);
    if (thing === "where") assert.equal(page.shown("view-travel-now"), true);
    if (thing === "note") assert.equal(page.shown("note-form"), true);
    if (thing === "find") assert.equal(page.byId("find-words").value, "");
  }
  const train = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#travel/now" });
  await train.back();
  assert.equal(where(train), "home");
  const noBrain = await openPage({ features: { ...featuresOf("all"), memoryInbox: false, memoryUpload: false }, replies: pageReplies(), hash: "#note" });
  assert.equal(noBrain.byId("note-dialog").open, false);
  assert.equal(where(noBrain), "home");
});

test("a shortcut's address is gone once it's done, so a reload, back or forward doesn't do it again; Next train leaves Travel's own", async () => {
  for (const hash of asked) {
    const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash });
    await page.settle();
    assert.ok(addresses(page).every((one) => one === ""), `${hash}: ${addresses(page).join(" ")}`);
    const again = await openPage({ features: featuresOf("all"), replies: pageReplies(), history: page.view.history.entries });
    const now = opened(again);
    assert.deepEqual(Object.keys(now).filter((key) => now[key]), [], `${hash} came back on a reload`);
  }
  const train = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#travel/now" });
  assert.equal(addresses(train).length, 2);
  const again = await openPage({ features: featuresOf("all"), replies: pageReplies(), history: train.view.history.entries });
  assert.equal(where(again), "travel");
  assert.equal(addresses(again).length, 2, "a reload stays on Travel without stacking it again");
  await again.back();
  assert.equal(where(again), "home");
});

test("with the app already open, a shortcut opens its thing over whatever was showing, and its address goes", async () => {
  const { mic, around } = microphone();
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), around });
  await page.open("lists");
  page.view.location.hash = "#note";
  await page.pass(5);
  assert.equal(page.byId("note-dialog").open, true);
  assert.equal(where(page), "home");
  assert.equal(addresses(page).includes("#note"), false);
  page.view.location.hash = "#find";
  await page.pass(5);
  assert.equal(page.byId("note-dialog").open, false);
  assert.equal(page.byId("find-sheet").open, true);
  page.view.location.hash = "#talk";
  await page.pass(5);
  assert.equal(page.shown("talk-sheet"), true);
  assert.equal(page.text("talk-status"), talkReady);
  assert.equal(mic.asked, 0);
  assert.equal(addresses(page).some((one) => asked.includes(one)), false);
});

test("a shortcut waits for the login, then opens its thing once", async () => {
  const replies = { ...pageReplies(), "/api/health": () => replied(401, {}), "/api/auth/login": { ok: true } };
  const page = await openPage({ features: featuresOf("all"), replies, hash: "#note" });
  assert.equal(page.byId("note-dialog").open, false);
  page.replies["/api/health"] = { ok: true };
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.equal(page.byId("note-dialog").open, true);
  assert.equal(page.view.location.hash, "");
  await page.click(page.page.querySelector("#note-dialog .sheet-close"));
  await page.pass(60_000);
  assert.equal(page.byId("note-dialog").open, false);
  page.replies["/api/mode"] = () => replied(401, {});
  await page.pass(10_000);
  assert.equal(page.shown("login-form"), true);
  page.replies["/api/mode"] = pageReplies()["/api/mode"];
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.equal(page.shown("dashboard"), true);
  assert.equal(page.byId("note-dialog").open, false, "logging in again doesn't open it again");
});

test("in guest mode each shortcut does just what tapping its own button does there", async () => {
  const buttons = /** @type {const} */ ([["#talk", null], ["#note", "open-note"], ["#find", "open-find"], ["#travel/now", null]]);
  /**
   * @param {Awaited<ReturnType<typeof openPage>>} page
   * @param {string} hash
   * @returns {Promise<Record<string, unknown>>}
   */
  const look = async (page, hash) => {
    const now = { ...opened(page), bar: page.shown("talk") };
    if (hash !== "#find") return now;
    page.replies["/api/search"] = () => replied(403, {});
    page.byId("find-words").value = "dentist";
    page.byId("find-words").dispatchEvent(pageEvent("input"));
    await page.pass(500);
    return { ...now, says: page.text("find-status") };
  };
  for (const [hash, button] of buttons) {
    const short = await openPage({ features: featuresOf("all"), replies: guests(), hash });
    await short.settle();
    const got = await look(short, hash);
    const tapped = await openPage({ features: featuresOf("all"), replies: guests() });
    if (button !== null) await tapped.click(button);
    if (hash === "#travel/now") await tapped.open("travel/now");
    const want = await look(tapped, hash);
    if (hash === "#talk") want.talk = true;
    assert.deepEqual(got, want, hash);
  }
});

