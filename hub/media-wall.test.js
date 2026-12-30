// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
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
    await page.open("wall");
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
  await page.open("wall");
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
  await page.open("wall");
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

test("reviewing the wall's pages is a row on the Wall page, only with its switch, and Touch the wall only with the wand and its own", async () => {
  const page = await openPage({ features: { pageReview: true, wand: true, wall: true, touch: true }, replies: pageReplies() });
  await page.open("wall");
  assert.deepEqual([page.shown("page-review-link"), page.shown("touch-wall")], [true, true]);
  const off = await openPage({ features: { wand: true, wall: true }, replies: { ...pageReplies(), "/api/wand/state": () => replied(404, {}) } });
  await off.open("wall");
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

test("a long speaker name keeps to one line, and the button under Listen says what it does", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const hint of [/id="lib-search-text"[^>]*placeholder="([^"]*)"/, /id="phrases-find"[^>]*placeholder="([^"]*)"/]) assert.ok((hint.exec(html)?.[1] ?? "x".repeat(99)).length <= 15, "a search box's hint fits a narrow phone");
  assert.match(css, /\.playing-device \{[^}]*-webkit-line-clamp: 1;/);
  assert.match(html, /<span id="playing-device" class="small playing-device">/);
  assert.match(html, /<button id="spotify-start" class="primary spotify-start" type="button" hidden>Sign in to Spotify<\/button>/);
});

const neverAnswers = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));
const pointed = { seq: 2, pointing: { kind: "card", key: "bins", title: "The bins card" }, open: null };

async function wandPage(/** @type {Record<string, unknown>} */ replies = {}) {
  const page = await openPage({ features: { wand: true, wall: true }, replies: { ...pageReplies(), "/api/wand/state": pointed, "/api/wall/pages": { pages: [{ id: "moon", title: "The moon", private: false }] }, "/api/wall/favourites": { starred: [], folders: [], read: true }, "POST /api/wand/move": { ok: true }, "POST /api/wand/gesture": { ok: true }, ...replies }, around: { DeviceOrientationEvent: class {}, performance: { now: () => Date.now(), getEntriesByType: () => [] } } });
  await page.open("wall");
  await page.pass(1_000, 500);
  return page;
}

test("with the signal gone the wand stops saying what it points at, and a hub that never answers can't leave it saying it's joined", async () => {
  const page = await wandPage();
  assert.deepEqual([page.text("wand-joined"), page.text("wand-pointing")], ["Wand · joined to the wall", "The bins card"]);
  for (const gone of [offline, neverAnswers]) {
    page.replies["/api/wand/state"] = gone;
    await page.pass(5_000, 500);
    assert.deepEqual([page.text("wand-joined"), page.text("wand-pointing"), page.byId("wand-dot").classList.contains("on")], ["Wand · can't reach the hub", "Not known yet", false]);
    page.replies["/api/wand/state"] = pointed;
    await page.pass(6_000, 500);
    assert.deepEqual([page.text("wand-joined"), page.text("wand-pointing")], ["Wand · joined to the wall", "The bins card"], "it finds its own way back");
  }
});

test("one move the hub never answers doesn't end the aiming: the next goes once it's given up on", async () => {
  const page = await wandPage({ "POST /api/wand/move": neverAnswers });
  const tilt = (/** @type {number} */ alpha) => page.view.dispatchEvent(pageEvent("deviceorientation", { alpha, beta: 10, gamma: 0 }));
  page.byId("wand-aim").dispatchEvent(pageEvent("pointerdown", { pointerId: 1 }));
  tilt(10);
  await page.pass(200, 50);
  assert.equal(page.asked("/api/wand/move", "POST"), 1);
  page.replies["POST /api/wand/move"] = { ok: true };
  for (let turn = 0; turn < 30; turn++) {
    tilt(12 + turn / 2);
    await page.pass(200, 50);
  }
  assert.ok(page.asked("/api/wand/move", "POST") > 5, `${page.asked("/api/wand/move", "POST")} moves`);
  page.byId("wand-aim").dispatchEvent(pageEvent("pointerup", { pointerId: 1 }));
  await page.settle();
  page.forget();
  tilt(60);
  await page.pass(1_000, 50);
  assert.equal(page.asked("/api/wand/move", "POST"), 0, "nothing goes on once the finger's up");
});

test("what a lost signal left on the wand goes once the hub's back, and the wall's pages are asked for again", async () => {
  const page = await wandPage({ "/api/wall/pages": offline });
  const hint = "Flick up to send it, down to pull it here.";
  assert.match(page.text("wand-pages"), /Couldn't/);
  page.replies["/api/wall/pages"] = { pages: [{ id: "moon", title: "The moon", private: false }] };
  await page.pass(7_000, 500);
  assert.match(page.text("wand-pages"), /The moon/);
  page.replies["POST /api/wand/gesture"] = offline;
  page.replies["/api/wand/state"] = offline;
  await page.click("wand-open");
  await page.pass(20_000, 500);
  assert.equal(page.text("wand-status"), "Couldn't reach the hub.", "it stays while that's so");
  page.replies["/api/wand/state"] = pointed;
  await page.pass(2_000, 500);
  assert.equal(page.text("wand-status"), hint);
  page.replies["POST /api/wand/gesture"] = neverAnswers;
  page.byId("wand-open").click();
  await page.pass(4_500, 500);
  assert.equal(page.text("wand-status"), "The hub didn't answer in time. Look at the wall to see whether it moved.");
});

test("a TV or the projector that couldn't be told says why in plain words, never the browser's, and pairing a screen always comes to an end", async () => {
  const lost = () => Promise.reject(new TypeError("Failed to fetch"));
  const page = await openPage({ features: { projector: true, tvs: true, wall: true, pairWindow: true }, replies: { ...pageReplies(), "POST /api/projector/power": lost, "POST /api/projector/tvs/spare-room/power": lost, "POST /api/wall/pair/confirm": neverAnswers, "/api/wall/pair/open": { open: false, seconds: 0, refused: 0 } } });
  await page.open("wall/screens");
  await page.click("projector-on");
  assert.equal(page.text("projector-state"), "Couldn't switch it on: the hub couldn't be reached.");
  const tv = page.byId("tvs-list").children[0];
  await page.click(tv.querySelectorAll("button")[1]);
  assert.equal(tv.querySelector("p").textContent, "Couldn't switch it off: the hub couldn't be reached.");
  page.replies["POST /api/projector/power"] = neverAnswers;
  page.byId("projector-off").click();
  await page.pass(46_000, 1_000);
  assert.deepEqual([page.byId("projector-off").disabled, page.text("projector-state")], [false, "Couldn't switch it off: the hub took too long to answer."]);
  page.byId("pair-code").value = "123456";
  page.byId("pair-form").requestSubmit();
  await page.pass(16_000, 1_000);
  assert.deepEqual([page.text("pair-status"), page.byId("pair-button").disabled], ["Couldn't reach the API.", false]);
});

test("Back and Take it each end when the hub never answers or can't be reached, and what they said goes with the trouble, wherever it was said", async () => {
  const hint = "Flick up to send it, down to pull it here.";
  const slow = "The hub didn't answer in time. Look at the wall to see whether it moved.";
  const page = await wandPage({ "POST /api/wall/page/back": neverAnswers, "/api/wand/take": neverAnswers });
  for (const button of ["wand-back", "wand-take"]) {
    for (const [gone, says] of /** @type {[any, string][]} */ ([[neverAnswers, slow], [offline, "Couldn't reach the hub."]])) {
      page.replies["POST /api/wall/page/back"] = gone;
      page.replies["/api/wand/take"] = gone;
      await page.click(button);
      await page.pass(4_100, 100);
      assert.equal(page.text("wand-status"), says, button);
      await page.pass(3_000, 500);
      assert.equal(page.text("wand-status"), says, `${button}: long enough to read, though the hub's back`);
      await page.pass(8_000, 500);
      assert.equal(page.text("wand-status"), hint, `${button}: and then it goes`);
    }
  }
  await page.click(page.byId("wand-pages").querySelector("button"));
  page.replies["POST /api/wand/gesture"] = offline;
  await page.click("wand-send");
  assert.equal(page.text("wand-send-status"), "Couldn't reach the hub.");
  await page.pass(10_000, 500);
  assert.equal(page.text("wand-send-status"), "", "beside the list too");
  await page.click("wand-send");
  page.replies["POST /api/wand/gesture"] = { ok: true };
  await page.click("wand-send");
  assert.equal(page.text("wand-send-status"), "Sent The moon to the wall.");
  await page.pass(10_000, 500);
  assert.equal(page.text("wand-send-status"), "Sent The moon to the wall.", "what worked since isn't taken away as if it had been lost");
});

test("the wall's pages that couldn't be got are asked for every five seconds, not at every look, and not again once they're there", async () => {
  const page = await wandPage({ "/api/wall/pages": offline });
  const before = page.asked("/api/wall/pages");
  await page.pass(20_000, 500);
  const more = page.asked("/api/wall/pages") - before;
  assert.ok(more >= 2 && more <= 4, `${more} in 20 seconds`);
  page.replies["/api/wall/pages"] = { pages: [{ id: "moon", title: "The moon", private: false }] };
  await page.pass(7_000, 500);
  const got = page.asked("/api/wall/pages");
  await page.pass(20_000, 500);
  assert.equal(page.asked("/api/wall/pages"), got);
});

test("a TV's buttons, and opening the wall to a new screen, come back when the hub never answers", async () => {
  const page = await openPage({ features: { projector: true, tvs: true, wall: true, pairWindow: true }, replies: { ...pageReplies(), "POST /api/projector/tvs/spare-room/power": neverAnswers, "/api/wall/pair/open": { open: false, seconds: 0, refused: 0 }, "POST /api/wall/pair/open": neverAnswers } });
  await page.open("wall/screens");
  const tv = page.byId("tvs-list").children[0];
  await page.click(tv.querySelectorAll("button")[1]);
  await page.pass(46_000, 1_000);
  assert.deepEqual([tv.querySelectorAll("button")[1].disabled, tv.querySelector("p").textContent], [false, "Couldn't switch it off: the hub took too long to answer."]);
  const open = page.byId("pair-open-button");
  await page.click(open);
  const asking = page.text("pair-open-status");
  await page.pass(16_000, 1_000);
  assert.notEqual(page.text("pair-open-status"), asking);
  assert.match(page.text("pair-open-status"), /[Cc]ouldn't/);
});

test("a download says its speed and wait in words he can read, and the library's counts are films and shows like the card above", async () => {
  const one = (/** @type {Record<string, unknown>} */ more) => ({ name: "Quiz Night", percent: 50, speedKBps: 0, etaSeconds: null, state: "downloading", ...more });
  const downloads = [one({ speedKBps: 12000, etaSeconds: 259200 }), one({ speedKBps: 2440, etaSeconds: 3900 }), one({ speedKBps: 980, etaSeconds: 86400 }), one({ speedKBps: 5 }), one({ percent: 0, state: "stalledDL" }), one({ percent: 100, etaSeconds: 0, state: "stalledUP" })];
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "/api/media/downloads": downloads } });
  await page.open("media/downloads");
  assert.deepEqual(page.byId("downloads").children.map((/** @type {any} */ row) => row.textContent), ["Quiz Night 50% 12 MB/s, 3 days left", "Quiz Night 50% 2.4 MB/s, 1h 5m left", "Quiz Night 50% 980 KB/s, 1 day left", "Quiz Night 50% 5 KB/s", "Quiz Night 0% Not moving", "Quiz Night 100% Finished"]);
  assert.deepEqual([page.byId("downloads").querySelector(".downloads-bar").children[0].style.width, page.shown("downloads-all")], ["50%", false]);
  await page.open("media/watch");
  assert.equal(page.text("library"), "412 films · 63 shows · 2871 episodes", "said in full when no card above says the films and shows");
});

test("a long list of downloads shows its first six and the rest behind See all, which goes with a list that can't be read", async () => {
  const downloads = Array.from({ length: 9 }, (_, at) => ({ name: `Quiz Night ${at}`, percent: 50, speedKBps: 5, etaSeconds: null, state: "downloading" }));
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "/api/media/downloads": downloads } });
  await page.open("media/downloads");
  const many = () => page.byId("downloads").children.length;
  assert.deepEqual([many(), page.text("downloads-all")], [6, "See all 9"]);
  await page.click("downloads-all");
  assert.equal(many(), 9);
  page.replies["/api/media/downloads"] = [];
  await page.pass(16_000);
  assert.deepEqual([page.text("downloads"), page.shown("downloads-all")], ["Nothing downloading.", false]);
});

test("Watch says its films and shows once, on the title's line, with only the episodes beside Scan library", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("media/watch");
  const top = page.byId("lib-heading").parentElement;
  assert.deepEqual([top.className, top.children.map((/** @type {any} */ one) => one.id), page.text("lib-status"), page.text("library")], ["lib-top", ["lib-heading", "lib-status"], "412 films · 63 shows", "2871 episodes"]);
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\n\.lib-top \{[^}]*flex-wrap: wrap;[^}]*justify-content: space-between;/, "a longer line, a failed read's say, goes under the title");
  assert.match(css, /\n\.lib-search \{[^}]*align-items: center;/, "and the box and its button are as tall as each other");
  assert.match(css, /\n\.lib-row \{[^}]*scrollbar-width: none;/);
});

test("the one picture tile under Watch and play and Jarvis is a slim row, never a whole row of its own height", () => {
  const css = readFileSync(new URL("./app-look.css", import.meta.url), "utf8");
  for (const id of ["page-media", "page-jarvis", "page-travel"]) assert.match(css, new RegExp(`#${id} > \\.pic-tiles > \\.pic-tile:only-child[^{]*\\{[^}]*--pic: 44px;[^}]*flex-direction: row;`), id);
});
