// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const names = (/** @type {Awaited<ReturnType<typeof openPage>>} */ page, /** @type {string} */ id) => (page.shown(`segments-${id}`) ? page.byId(`segments-${id}`).children.map((/** @type {any} */ one) => one.textContent) : []);

test("Media is Watch, Listen and Downloads, Listen only with Spotify on, and Downloads says how many are running", async () => {
  const none = await openPage({ features: featuresOf("none"), replies: pageReplies() });
  await none.click("tab-button-media");
  assert.deepEqual(names(none, "media"), ["Watch", "Downloads 2"]);
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.click("tab-button-media");
  assert.deepEqual(names(page, "media"), ["Watch", "Listen", "Downloads 2"]);
  assert.deepEqual([page.shown("lib-card"), page.shown("library-card"), page.shown("spotify-card"), page.shown("downloads-card")], [true, true, false, false]);
  page.replies["/api/media/downloads"] = [];
  await page.pass(31_000);
  assert.deepEqual(names(page, "media"), ["Watch", "Listen", "Downloads"]);
  page.replies["/api/media/downloads"] = offline;
  await page.open("media/downloads");
  await page.pass(31_000);
  assert.equal(page.text("downloads"), "Couldn't reach the API.");
});

test("the downloads are asked for every ten seconds only while they're showing", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.click("tab-button-media");
  page.forget();
  await page.pass(60_000, 1_000);
  assert.ok(page.asked("/api/media/downloads") <= 2, "the count on its button is enough from the other views");
  await page.open("media/downloads");
  page.forget();
  await page.pass(60_000, 1_000);
  assert.ok(page.asked("/api/media/downloads") >= 5);
});

test("a title's page in the library is a level of its own: back goes to the shelves, and so does leaving for another view", async () => {
  const page = await openPage({ features: { library: true, spotify: true }, replies: pageReplies() });
  await page.click("tab-button-media");
  const title = () => page.byId("lib-shelves").querySelector("button");
  assert.ok(title());
  for (const way of ["back", "button", "view"]) {
    const at = page.view.history.at;
    await page.click(title());
    assert.deepEqual([page.shown("lib-sheet"), page.shown("lib-shelves"), page.view.history.at], [true, false, at + 1], way);
    if (way === "back") await page.back();
    if (way === "button") await page.click("lib-back");
    if (way === "view") await page.click(page.page.querySelector('#segments-media [data-view="listen"]'));
    await page.pass(5);
    assert.equal(page.view.history.at, at, way);
    await page.open("media/watch");
    assert.deepEqual([page.shown("lib-sheet"), page.shown("lib-shelves")], [false, true], way);
  }
});

test("Wall has a view for what's on: the wand only with its switch, the trackpad, and the screens; with nothing on it's the switched-off card alone", async () => {
  const of = async (/** @type {Record<string, boolean>} */ features) => {
    const page = await openPage({ features, replies: pageReplies() });
    await page.click("tab-button-wall");
    return page;
  };
  const none = await of({});
  assert.deepEqual([names(none, "wall"), none.shown("wand-off"), none.shown("wand-on")], [[], true, false]);
  assert.deepEqual(names(await of({ wall: true }), "wall"), []);
  assert.equal((await of({ wall: true })).shown("pair-screen"), true);
  assert.equal((await of({ trackpad: true })).shown("trackpad-card"), true);
  assert.deepEqual(names(await of({ wand: true, wall: true }), "wall"), ["Wand", "Screens"]);
  const all = await of(featuresOf("all"));
  assert.deepEqual(names(all, "wall"), ["Wand", "Trackpad", "Screens"]);
  await all.open("wall/screens");
  assert.deepEqual(["tvs-card", "projector-card", "cast-card", "pair-screen"].map(all.shown), [true, true, true, true]);
});

test("the wand reads the tilt and asks about the wall only while its own view is open", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.click("tab-button-wall");
  await page.pass(5_000, 500);
  assert.ok(page.asked("/api/wand/state") > 0);
  await page.open("wall/trackpad");
  page.forget();
  await page.pass(60_000, 1_000);
  assert.equal(page.asked("/api/wand/state"), 0);
  await page.open("wall/wand");
  await page.pass(5_000, 500);
  assert.ok(page.asked("/api/wand/state") > 0);
});

test("a code the hub doesn't know has the phone ask again whether pairing's open, so it never says open once the hub has closed it", async () => {
  const page = await openPage({ features: { wall: true, pairWindow: true }, replies: { ...pageReplies(), "POST /api/wall/pair/open": { open: true, seconds: 300, refused: 0 }, "POST /api/wall/pair/confirm": () => replied(404, { error: "No screen is showing that code" }), "/api/wall/pair/open": { open: false, seconds: 0, refused: 0 } } });
  await page.open("wall/screens");
  await page.click("pair-open-button");
  assert.match(page.text("pair-open-status"), /^Pairing is open for 5 more minutes/);
  page.byId("pair-code").value = "123456";
  page.byId("pair-form").requestSubmit();
  await page.settle();
  assert.equal(page.text("pair-status"), "No screen is showing that code");
  assert.match(page.text("pair-open-status"), /^Pairing is closed/);
});

test("pairing a screen sends what it sent, and each way to cast folds away with only this phone's opening the wall", async () => {
  const page = await openPage({ features: { wall: true, pairWindow: true, cast: true }, replies: { ...pageReplies(), "POST /api/wall/pair/confirm": { ok: true }, "/api/wall/pair/open": { open: false, seconds: 0, refused: 0 } } });
  await page.click("tab-button-wall");
  assert.equal(page.shown("pair-open"), true);
  await page.click("pair-open-button");
  assert.equal(page.asked("/api/wall/pair/open", "POST"), 1);
  page.byId("pair-code").value = "123 456";
  page.byId("pair-form").requestSubmit();
  await page.settle();
  const sent = page.asks.filter((one) => one.method === "POST" && one.path !== "/api/wall/pair/open");
  assert.deepEqual(sent.map((one) => one.body), [{ code: "123456" }]);
  const ways = page.byId("cast-ways").children;
  assert.deepEqual(ways.map((/** @type {any} */ one) => [one.tagName, one.open, one.querySelector(".fold-name").textContent]), [["DETAILS", false, "From this phone"], ["DETAILS", false, "From the Xbox"], ["DETAILS", false, "From a laptop"]]);
  assert.deepEqual(ways.map((/** @type {any} */ one) => one.querySelector("a")?.getAttribute("href") ?? null), ["/wall.html?cast=1", null, null]);
});

test("reviewing the wall's pages is a row on the Wall tab, only with its switch, and Touch the wall only with the wand and its own", async () => {
  const page = await openPage({ features: { pageReview: true, wand: true, wall: true, touch: true }, replies: pageReplies() });
  await page.click("tab-button-wall");
  assert.deepEqual([page.shown("page-review-link"), page.shown("touch-wall")], [true, true]);
  const off = await openPage({ features: { wand: true, wall: true }, replies: { ...pageReplies(), "/api/wand/state": () => replied(404, {}) } });
  await off.click("tab-button-wall");
  assert.deepEqual([off.shown("page-review-link"), off.shown("touch-wall")], [false, false]);
});

test("a Pause or Next that didn't go through is said over the bottom bar on whichever page you're on, and the button works again", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/spotify/pause": () => replied(502, { error: "Spotify didn't answer" }), "POST /api/spotify/next": offline } });
  await page.open("media/downloads");
  await page.click("playing-pause");
  assert.deepEqual([page.shown("undo-line"), page.page.querySelector(".undo-words")?.textContent, page.byId("playing-pause").disabled], [true, "Couldn't pause: Spotify didn't answer.", false]);
  await page.click("playing-next");
  assert.equal(page.page.querySelector(".undo-words")?.textContent, "Couldn't skip: the hub couldn't be reached.");
  page.replies["POST /api/spotify/next"] = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));
  await page.click("playing-next");
  assert.equal(page.byId("playing-next").disabled, true);
  await page.pass(15_000);
  assert.equal(page.byId("playing-next").disabled, false, "one that's never answered gives the button back");
  await page.pass(9_000);
  await page.click("playing-pause");
  await page.pass(5_000);
  page.replies["POST /api/spotify/next"] = offline;
  await page.click("playing-next");
  await page.pass(5_000);
  assert.deepEqual([page.shown("undo-line"), page.page.querySelector(".undo-words")?.textContent], [true, "Couldn't skip: the hub couldn't be reached."], "the last one's time being up doesn't take this one away");
  await page.pass(9_000);
  assert.equal(page.shown("undo-line"), false);
  const paused = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/spotify/playing": { ...pageReplies()["/api/spotify/playing"], playing: false }, "POST /api/spotify/play": () => replied(502, { error: "Spotify didn't answer" }) } });
  await paused.open("media/downloads");
  await paused.click("playing-pause");
  assert.equal(paused.page.querySelector(".undo-words")?.textContent, "Couldn't play: Spotify didn't answer.");
});

test("a long speaker name keeps to one line, and the link under Listen says where it goes", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(css, /\.playing-device \{[^}]*-webkit-line-clamp: 1;/);
  assert.match(html, /<span id="playing-device" class="small playing-device">/);
  assert.match(html, /<a class="button-link" href="spotify\.html">Spotify sign-in<\/a>/);
});
