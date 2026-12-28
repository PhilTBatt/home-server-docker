// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { offWords } from "./making-card.js";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { createSheets } from "./sheets.js";

/** @typedef {Awaited<ReturnType<typeof openPage>>} Page */

/**
 * @param {Page} page
 * @param {string} path
 * @returns {Promise<(reply: unknown) => Promise<void>>}
 */
async function held(page, path) {
  /** @type {((reply: unknown) => void) | undefined} */
  let give;
  page.replies[path] = () => new Promise((done) => (give = done));
  for (let waited = 0; give === undefined && waited < 10 * 60_000; waited += 1_000) await page.pass(1_000);
  assert.ok(give !== undefined, `${path} was asked`);
  const answer = give;
  return async (reply) => {
    page.replies[path] = reply;
    answer(reply);
    await page.settle();
  };
}

const locked = () => ({ ...pageReplies()["/api/lockdown"], locked: true, since: "2026-12-14T08:06:00.000Z", by: "phone" });

test("a refresh that was already on its way leaves a half-typed undo PIN and an open lockdown question alone", async () => {
  const open = { ...pageReplies()["/api/lockdown"], confirm: true };
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/lockdown": open } });
  await page.open("security");
  const typed = await held(page, "/api/lockdown");
  page.byId("lockdown-new-pin").value = "1234";
  await typed(open);
  assert.equal(page.byId("lockdown-new-pin").value, "1234");
  page.byId("lockdown-new-pin").value = "";
  const asking = await held(page, "/api/lockdown");
  await page.click("lockdown-lock");
  assert.equal(page.shown("lockdown-ask"), true);
  await asking(replied(404, { error: "off" }));
  assert.deepEqual([page.shown("lockdown-ask"), page.shown("lockdown-card")], [true, true]);
});

test("an answer from before a lockdown never says the hub is running normally after it", async () => {
  const open = { ...pageReplies()["/api/lockdown"], confirm: true };
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/lockdown": open, "POST /api/lockdown": locked() } });
  await page.open("security");
  const late = await held(page, "/api/lockdown");
  await page.click("lockdown-lock");
  await page.click("lockdown-lock-yes");
  assert.match(page.text("lockdown-text"), /^Locked down\./);
  await late(open);
  assert.match(page.text("lockdown-text"), /^Locked down\./);
  assert.deepEqual([page.shown("lockdown-lock"), page.shown("lockdown-undo")], [false, true]);
  page.replies["/api/lockdown"] = locked();
  await page.pass(31_000);
  assert.match(page.text("lockdown-text"), /^Locked down\./);
});

test("a refresh that fails late doesn't take away the lockdown question, or what Claude's being asked", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/lockdown": { ...pageReplies()["/api/lockdown"], confirm: true }, "POST /api/explain": () => replied(429, { error: "one a minute at most" }) } });
  await page.open("security");
  const line = page.text("lockdown-text");
  const late = await held(page, "/api/lockdown");
  await page.click("lockdown-lock");
  await late(Promise.reject(new TypeError("gone")));
  assert.deepEqual([page.shown("lockdown-ask"), page.text("lockdown-text")], [true, line]);
  await page.open("health");
  const latest = await held(page, "/api/explain/latest");
  await page.click("explain-ask");
  await latest(Promise.reject(new TypeError("gone")));
  assert.equal(page.text("explain-text"), "Couldn't ask: one a minute at most.");
});

test("More's row keeps up with the lockdown after you've left a PIN half typed or the question open, and neither is there when you come back", async () => {
  const open = { ...pageReplies()["/api/lockdown"], confirm: true };
  for (const leave of ["pin", "question"]) {
    const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/lockdown": open } });
    await page.open("security");
    if (leave === "pin") page.byId("lockdown-new-pin").value = "12";
    else await page.click("lockdown-lock");
    await page.click("tab-button-more");
    page.replies["/api/lockdown"] = locked();
    await page.pass(61_000, 10_000);
    assert.match(page.page.querySelector('#page-more [data-page="security"]').textContent, /Locked down/, leave);
    page.replies["/api/lockdown"] = open;
    await page.open("security");
    await page.pass(31_000, 10_000);
    assert.deepEqual([page.byId("lockdown-new-pin").value, page.shown("lockdown-ask")], ["", false]);
  }
});

test("a tap on Try again always asks, whatever's open or was just said on that card", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/explain": offline } });
  await page.open("projects/list");
  page.replies["/api/projects"] = offline;
  await page.pass(6 * 60_000, 30_000);
  const again = () => page.byId("projects-card").querySelector(".try-again");
  assert.ok(again() !== null);
  await page.click(page.byId("projects-list").children[0]);
  page.replies["/api/projects"] = pageReplies()["/api/projects"];
  page.forget();
  await page.click(again());
  assert.equal(page.asked("/api/projects"), 1);
  assert.equal(again(), null);

  await page.open("health");
  const before = page.text("explain-text");
  page.replies["/api/explain/latest"] = offline;
  await page.pass(6 * 60_000, 30_000);
  await page.click("explain-ask");
  page.replies["/api/explain/latest"] = pageReplies()["/api/explain/latest"];
  await page.click(page.byId("explain-card").querySelector(".try-again"));
  assert.equal(page.text("explain-text"), before);
  assert.equal(page.byId("explain-card").querySelector(".try-again"), null);
});

test("an answer that's dropped because you're typing leaves the card's Try again where it was, and the card's asked again once you've done", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("security");
  page.replies["/api/lockdown"] = offline;
  await page.pass(31_000, 10_000);
  assert.equal(page.text("lockdown-text"), "Couldn't reach the API.");
  page.byId("lockdown-new-pin").value = "12";
  page.replies["/api/lockdown"] = pageReplies()["/api/lockdown"];
  const again = () => page.byId("lockdown-card").querySelector(".try-again");
  await page.click(again());
  assert.deepEqual([page.byId("lockdown-new-pin").value, again() !== null, again()?.disabled], ["12", true, false]);
  page.byId("lockdown-new-pin").value = "";
  await page.pass(31_000, 10_000);
  assert.deepEqual([again(), /running normally/.test(page.text("lockdown-text"))], [null, true]);
});

test("why a lockdown didn't work stays for a couple of minutes, through the refreshes, then goes", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/lockdown": offline } });
  await page.open("security");
  const before = page.text("lockdown-text");
  await page.click("lockdown-lock");
  const why = page.text("lockdown-text");
  assert.match(why, /Couldn't reach the API to lock it down/);
  await page.pass(90_000, 10_000);
  assert.equal(page.text("lockdown-text"), why);
  await page.pass(61_000, 10_000);
  assert.equal(page.text("lockdown-text"), before);
});

test("a refresh that was already on its way leaves a device's half-typed name alone, and Save and Cancel still redraw the list", async () => {
  const page = await openPage({ features: { devices: true, explorer: true }, replies: pageReplies() });
  for (const [path, view] of [["/api/devices", "house/devices"], ["/api/explorer", "house/explorer"]]) {
    await page.open(view);
    const late = await held(page, path);
    if (view !== "house/devices") await page.open("house/devices");
    await page.click(page.page.querySelector(".dva-row"));
    await page.click(page.page.querySelector(".dva-wide"));
    page.byId("dva-name").value = "Telly in the";
    await late(pageReplies()[path]);
    assert.equal(page.byId("dva-name").value, "Telly in the", path);
    await page.click([...page.byId("home-devices-app").querySelectorAll("button")].find((one) => one.textContent === "Cancel"));
    assert.equal(page.byId("home-devices-app").querySelector("input"), null);
    if (page.page.querySelector(".dva-row") === null) await page.click(page.byId("home-devices-app").querySelector(".dva-back"));
  }
});

test("a refresh that was already on its way leaves a device you've picked up on the house map in your hand", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("house/map");
  const late = await held(page, "/api/house-map");
  const waiting = () => page.byId("house-map").querySelector(".hc-wait");
  const item = waiting();
  assert.ok(item !== null, "a device is waiting to be placed");
  for (const kind of ["pointerdown", "pointerup"]) item.dispatchEvent(pageEvent(kind, { pointerId: 1, clientX: 4, clientY: 4 }));
  const picked = waiting();
  await late(pageReplies()["/api/house-map"]);
  assert.equal(waiting(), picked, "it wasn't drawn again under your finger");
});

test("the last explanation answering late never takes away what Claude is being asked now", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/explain": () => replied(429, { error: "one a minute at most" }) } });
  await page.open("health");
  const late = await held(page, "/api/explain/latest");
  await page.click("explain-ask");
  await late(pageReplies()["/api/explain/latest"]);
  assert.equal(page.text("explain-text"), "Couldn't ask: one a minute at most.");
});

test("a sheet that belongs to a page you've left is never opened, since it would be there and not be seen", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  /** @type {string[]} */
  const opened = [];
  const sheets = createSheets({ over: () => () => {} }, (id) => opened.push(id));
  const sheet = page.byId("parts-sheet");
  sheets.open(sheet);
  assert.deepEqual([sheet.open, opened], [false, []]);
  await page.open("parts");
  sheets.open(sheet);
  assert.deepEqual([sheet.open, opened], [true, ["parts-sheet"]]);
});

test("a second tap on one spot presses nothing that's come under it since, and every other tap works as ever", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("lists/countdowns");
  const sheet = page.byId("countdowns-sheet");
  const under = page.byId("tab-button-media");
  /** @type {string[]} */
  const pressed = [];
  under.addEventListener("pointerdown", () => pressed.push("down"));
  under.addEventListener("click", () => pressed.push("click"));
  const tap = (/** @type {any} */ on, /** @type {number} */ at, x = 200) => {
    on.dispatchEvent(pageEvent("pointerdown", { clientX: x, clientY: 800, timeStamp: at }));
    on.dispatchEvent(pageEvent("click", { clientX: x, clientY: 800, timeStamp: at + 60 }));
  };
  for (const [at, second, x, hears] of /** @type {[number, number, number, string[]][]} */ ([[5_000, 180, 205, []], [15_000, 180, 320, ["down", "click"]], [25_000, 1200, 200, ["down", "click"]]])) {
    await page.click("countdowns-new");
    assert.equal(sheet.open, true);
    tap(sheet.querySelector(".sheet-close"), at);
    await page.settle();
    assert.equal(sheet.open, false);
    tap(under, at + second, x);
    assert.deepEqual(pressed.splice(0), hears, `${second} ms later, at ${x}`);
    await page.settle();
    await page.open("lists/countdowns");
  }
  tap(under, 35_000);
  tap(under, 35_150);
  assert.deepEqual(pressed, ["down", "click", "down", "click"], "the same button twice is two presses");
});

test("the answer to a tap in a sheet is brought into view, unless he's touched the sheet since", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/projects/making/things?kind=robot": { guest: false, kind: "robot", things: [], more: 0, off: true } } });
  await page.open("projects");
  page.byId("making-list").querySelector("button").click();
  await page.settle();
  const document = page.byId("making-sheet").ownerDocument;
  const pickRobot = async () => {
    await page.click("making-add");
    document.scrolledInto = null;
    const robot = page.byId("pick-options").querySelectorAll(".option").find((/** @type {any} */ one) => one.textContent === "Robot");
    robot.dispatchEvent(pageEvent("pointerdown"));
    robot.click();
  };
  await pickRobot();
  await page.pass(1_000);
  assert.equal(page.text("making-sheet-status"), offWords);
  assert.equal(document.scrolledInto?.id, "making-sheet-status");
  await pickRobot();
  page.byId("making-sheet").dispatchEvent(pageEvent("pointerdown"));
  await page.pass(1_000);
  assert.deepEqual([page.text("making-sheet-status"), document.scrolledInto], [offWords, null]);
});

test("what a film or YouTube search found stays up while you look at it, and the shelves are back when you next open Media", async () => {
  const good = pageReplies();
  const item = { ...good["/api/library"].shelves[0].items[0], title: "A found film" };
  const page = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/library/search": { kind: "library", items: [item] }, "/api/library/youtube/search": { searchesLeft: 42, videos: [{ id: "abcdefghijk", title: "A found video", channel: "A channel" }] } } });
  await page.open("media");
  const shelves = page.text("lib-shelves");
  const videos = page.text("lib-youtube-list");
  /** @type {(reply: unknown) => void} */
  let lateVideos = () => {};
  page.replies["/api/library/youtube"] = () => new Promise((done) => (lateVideos = done));
  const late = await held(page, "/api/library");
  for (const [box, form] of [["lib-search-text", "lib-search-form"], ["lib-youtube-text", "lib-youtube-form"]]) {
    page.byId(box).value = "found";
    page.byId(form).dispatchEvent(pageEvent("submit"));
    await page.settle();
  }
  await late(good["/api/library"]);
  page.replies["/api/library/youtube"] = good["/api/library/youtube"];
  lateVideos(good["/api/library/youtube"]);
  await page.settle();
  page.forget();
  for (let minute = 0; minute < 5; minute++) {
    assert.match(page.text("lib-shelves"), /A found film/);
    assert.match(page.text("lib-youtube-list"), /A found video/);
    assert.match(page.text("lib-youtube-status"), /42 searches left today/);
    await page.pass(60_000, 10_000);
  }
  assert.deepEqual([page.asked("/api/library"), page.asked("/api/library/youtube")], [0, 0], "nothing's read that wouldn't be shown");
  await page.click("tab-button-more");
  await page.click("tab-button-media");
  assert.deepEqual([page.text("lib-shelves"), page.text("lib-youtube-list")], [shelves, videos]);
});

test("the shelves are only drawn again when something on them has changed, and stay where you'd swiped them to", async () => {
  const good = pageReplies();
  const page = await openPage({ features: featuresOf("all"), replies: good });
  await page.open("media");
  const row = page.byId("lib-shelves").querySelector(".lib-row");
  row.scrollLeft = 636;
  const asked = page.asked("/api/library");
  await page.pass(3 * 60_000, 10_000);
  assert.ok(page.asked("/api/library") > asked, "it was read again");
  assert.equal(page.byId("lib-shelves").querySelector(".lib-row"), row);
  const [shelf, ...rest] = good["/api/library"].shelves;
  page.replies["/api/library"] = { ...good["/api/library"], shelves: [{ ...shelf, items: shelf.items.map((/** @type {object} */ one, /** @type {number} */ index) => (index === 0 ? { ...one, title: "Another film" } : one)) }, ...rest] };
  await page.pass(2 * 60_000, 10_000);
  assert.match(page.text("lib-shelves"), /Another film/);
  assert.equal(page.byId("lib-shelves").querySelector(".lib-row").scrollLeft, 636);
});

test("YouTube's list is only drawn again when it's changed, and a picture that failed is asked for again at the next refresh", async () => {
  const good = pageReplies();
  const video = { id: "abcdefghijk", title: "A video", channel: "A channel", publishedAt: "2026-12-13T10:00:00.000Z", url: "https://www.youtube.com/watch?v=abcdefghijk" };
  const shelf = good["/api/library"].shelves[0];
  const shelves = [{ ...shelf, items: shelf.items.map((/** @type {object} */ one, /** @type {number} */ at) => ({ ...one, poster: `jellyfin-item-${`${at}`.repeat(32)}` })) }];
  const page = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/library": { ...good["/api/library"], shelves }, "/api/library/youtube": { ...good["/api/library/youtube"], channels: [{ id: "c", name: "A channel", from: "chosen", videos: [video] }] } } });
  await page.open("media");
  const first = () => page.byId("lib-youtube-list").children[0];
  const tile = () => page.byId("lib-shelves").querySelector(".lib-tile");
  const [was, wasTile] = [first(), tile()];
  assert.match(was.textContent, /A video/);
  await page.pass(3 * 60_000, 10_000);
  assert.deepEqual([first() === was, tile() === wasTile], [true, true]);
  for (const box of [was, wasTile]) {
    box.querySelector("img").dispatchEvent(pageEvent("error", { bubbles: false }));
    assert.equal(box.querySelector("img"), null);
  }
  await page.pass(2 * 60_000, 10_000);
  for (const box of [first(), tile()]) assert.ok(box.querySelector("img") !== null, "it's asked for again");
});

test("while a film search is up YouTube is read once a minute, as it is without one", async () => {
  const good = pageReplies();
  const page = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/library/search": { kind: "library", items: [good["/api/library"].shelves[0].items[0]] } } });
  await page.open("media");
  page.byId("lib-search-text").value = "found";
  page.byId("lib-search-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  page.forget();
  await page.pass(10 * 60_000, 10_000);
  const asked = page.asked("/api/library/youtube");
  assert.ok(asked >= 5 && asked <= 10, String(asked));
});

test("an open project keeps the next step you're typing, and the list's own header stays away", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("projects/list");
  const late = await held(page, "/api/projects");
  await page.click(page.byId("projects-list").children[0]);
  page.byId("project-next-text").value = "half typed words";
  await late(pageReplies()["/api/projects"]);
  const asked = page.asked("/api/projects");
  await page.pass(20 * 60_000, 30_000);
  assert.equal(page.byId("project-next-text").value, "half typed words");
  assert.deepEqual([page.shown("projects-r9-head"), page.shown("project-page")], [false, true]);
  assert.equal(page.asked("/api/projects"), asked);
  await page.back();
  assert.equal(page.shown("projects-r9-head"), true);
});

test("why Claude couldn't be asked stays up for a minute", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/explain": () => replied(429, { error: "one a minute at most" }) } });
  await page.open("health");
  const before = page.text("explain-text");
  await page.pass(50_000, 10_000);
  await page.click("explain-ask");
  assert.equal(page.text("explain-text"), "Couldn't ask: one a minute at most.");
  await page.pass(50_000, 10_000);
  assert.equal(page.text("explain-text"), "Couldn't ask: one a minute at most.");
  await page.pass(2 * 60_000, 10_000);
  assert.equal(page.text("explain-text"), before);
});

test("a part looked up as you leave never opens its form over another page, and the app still takes taps", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("parts");
  /** @type {((reply: unknown) => void) | undefined} */
  let give;
  page.replies["/api/parts/lookup"] = () => new Promise((done) => (give = done));
  page.byId("parts-code").value = "1234567890";
  page.byId("parts-find").dispatchEvent(pageEvent("submit"));
  await page.settle();
  await page.click("tab-button-home");
  give?.({ part: null });
  await page.settle();
  assert.equal(page.byId("parts-sheet").open, false);
  await page.open("parts");
  assert.equal(page.text("parts-status"), "Not in the drawer yet. Look it up again to add it.");
  page.replies["/api/parts/lookup"] = { part: null };
  page.byId("parts-find").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.equal(page.byId("parts-sheet").open, true);
});

test("the barcode camera stops as you leave the Parts drawer, even one still starting", async () => {
  let stopped = 0;
  /** @type {((stream: unknown) => void) | undefined} */
  let start;
  const stream = { getTracks: () => [{ stop: () => (stopped += 1) }] };
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  Object.assign(page.view, { BarcodeDetector: class { static getSupportedFormats = async () => ["ean_13", "qr_code", "code_128"]; detect = async () => []; } });
  Object.assign(globalThis.navigator, { mediaDevices: { getUserMedia: () => new Promise((done) => (start = done)) } });
  page.byId("parts-camera").play = async () => {};
  await page.open("parts");
  page.byId("parts-scan").hidden = false;
  await page.click("parts-scan");
  start?.(stream);
  await page.settle();
  assert.equal(page.shown("parts-camera"), true);
  await page.click("tab-button-home");
  assert.equal(stopped, 1);
  await page.open("parts");
  await page.click("parts-scan");
  await page.click("tab-button-home");
  start?.(stream);
  await page.settle();
  assert.equal(stopped, 2);
  await page.open("parts");
  await page.click("parts-scan");
  start?.(stream);
  await page.settle();
  assert.equal(page.text("parts-status"), "Point the camera at the barcode.");
  page.replies["/api/talk/status"] = () => replied(401, { error: "log in" });
  await page.pass(31_000, 10_000);
  assert.equal(page.shown("dashboard"), false);
  assert.deepEqual([stopped, page.text("parts-status")], [3, ""]);
});
