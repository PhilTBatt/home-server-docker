// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { pages } from "./sections.js";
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
  assert.equal(page.text("making-sheet-status"), "There's none of those yet.");
  assert.equal(document.scrolledInto?.id, "making-sheet-status");
  await pickRobot();
  page.byId("making-sheet").dispatchEvent(pageEvent("pointerdown"));
  await page.pass(1_000);
  assert.deepEqual([page.text("making-sheet-status"), document.scrolledInto], ["There's none of those yet.", null]);
});

test("what a film or YouTube search found stays up while you look at it, and the shelves are back when you next open Media", async () => {
  const good = pageReplies();
  const item = { ...good["/api/library"].shelves[0].items[0], title: "A found film" };
  const page = await openPage({ features: featuresOf("all"), replies: { ...good, "/api/library/search": { kind: "library", items: [item] }, "/api/library/youtube/search": { searchesLeft: 42, videos: [{ id: "abcdefghijk", title: "A found video", channel: "A channel" }] } } });
  await page.open("media");
  const shelves = page.text("lib-shelves");
  const videos = page.text("lib-youtube-list");
  const late = await held(page, "/api/library");
  const lateVideos = await held(page, "/api/library/youtube");
  for (const [box, form] of [["lib-search-text", "lib-search-form"], ["lib-youtube-text", "lib-youtube-form"]]) {
    page.byId(box).value = "found";
    page.byId(form).dispatchEvent(pageEvent("submit"));
    await page.settle();
  }
  await late(good["/api/library"]);
  await lateVideos(good["/api/library/youtube"]);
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

test("a next step half typed as the login ran out is there when that project's next opened", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("projects/list");
  await page.click(page.byId("projects-list").children[0]);
  page.byId("project-next-text").value = "half typed words";
  page.replies["/api/talk/status"] = () => replied(401, { error: "log in" });
  await page.pass(31_000, 10_000);
  Object.assign(page.replies, { "/api/talk/status": pageReplies()["/api/talk/status"], "/api/auth/login": { ok: true } });
  page.byId("token").value = "made-up";
  page.byId("login-form").requestSubmit();
  await page.settle();
  await page.open("projects/list");
  await page.click(page.byId("projects-list").children[0]);
  assert.equal(page.byId("project-next-text").value, "half typed words");
});

test("On my way from the notification says on Home when it didn't go, until a good one or the hub says he's on his way", async () => {
  for (const [answer, why] of /** @type {[unknown, string][]} */ ([[() => replied(500, { error: "no" }), "the API replied 500"], [offline, "couldn't reach the API"]])) {
    const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/trains/on-board": answer } });
    page.view.location.hash = "#on-my-way";
    await page.settle();
    const failed = `Couldn't say you're on your way: ${why}.`;
    assert.deepEqual([page.text("on-my-way-late"), page.shown("on-my-way-late")], [failed, true]);
    await page.pass(61_000, 10_000);
    assert.equal(page.text("on-my-way-late"), failed);
    await page.open("travel");
    page.replies["/api/trains/on-board"] = offline;
    await page.click("leave-go");
    assert.equal(page.text("leave-line"), "Couldn't say you're on your way: couldn't reach the API.");
    page.replies["/api/trains/on-board"] = { ok: true };
    await page.click("leave-go");
    assert.equal(page.text("on-my-way-late"), "", "said on Travel, so it isn't still undone on Home");
    page.replies["/api/trains/on-board"] = answer;
    page.view.location.hash = "#on-my-way";
    await page.settle();
    assert.equal(page.text("on-my-way-late"), failed);
    page.replies["/api/trains/leave"] = { ...pageReplies()["/api/trains/leave"], state: "stopped", stoppedBy: "home" };
    await page.pass(5 * 60_000, 30_000);
    assert.equal(page.text("on-my-way-late"), "", "the hub saw the phone leave the Wi-Fi");
    page.view.location.hash = "#on-my-way";
    await page.settle();
    assert.equal(page.text("on-my-way-late"), failed);
    page.replies["/api/office-days"] = { ...pageReplies()["/api/office-days"], today: { day: "2026-12-15", weekday: "tue", office: false, oneOff: false } };
    await page.pass(5 * 60_000, 30_000);
    assert.equal(page.text("on-my-way-late"), "", "there's no train on a day off");
  }
});

test("an app opened by the On my way notification says when it didn't go, and keeps saying it through a hub that can't say what's switched on", async () => {
  const down = () => replied(502, { error: "starting" });
  const page = await openPage({ replies: { ...pageReplies(), "/api/trains/on-board": down, "/api/system/features": down }, hash: "#on-my-way" });
  const failed = "Couldn't say you're on your way: the API replied 502.";
  assert.equal(page.asked("/api/trains/on-board", "POST"), 1);
  assert.deepEqual([page.text("on-my-way-late"), page.shown("on-my-way-late")], [failed, true]);
  await page.pass(20_000, 1_000);
  assert.deepEqual([page.text("on-my-way-late"), page.text("switches-late")], [failed, "Couldn't load the switches: the API replied 502. Trying again."]);
  page.replies["/api/system/features"] = featuresOf("all");
  await page.pass(40_000, 1_000);
  assert.deepEqual([page.text("on-my-way-late"), page.text("switches-late")], [failed, ""]);
});

test("tags are listened for from Home, as soon as the app knows they're on, when the phone has already said yes", async () => {
  const off = await openPage({ features: {}, replies: pageReplies() });
  assert.equal(off.asked("/api/nfc"), 0, "not with tags off");
  let scans = 0;
  /** @type {((reply: unknown) => void) | undefined} */
  let give;
  const page = await openPage({ replies: { ...pageReplies(), "/api/system/features": () => new Promise((done) => (give = done)) } });
  Object.assign(globalThis.navigator, { permissions: { query: async () => ({ state: "granted" }) } });
  Object.assign(page.view, { isSecureContext: true, NDEFReader: class extends EventTarget { scan = async () => void (scans += 1); } });
  give?.({ nfc: true });
  await page.settle();
  assert.deepEqual([page.asked("/api/nfc"), scans], [1, 1]);
  await page.pass(5 * 60_000, 30_000);
  assert.deepEqual([page.asked("/api/nfc"), scans], [1, 1], "once is enough");
  const linked = await openPage({ features: { nfc: true, trains: true }, replies: pageReplies(), hash: "#travel" });
  assert.equal(linked.asked("/api/nfc"), 1, "opened on another page by a notification");
  Reflect.deleteProperty(globalThis.navigator, "permissions");
});

test("what a tag did is said on Home too, and tags that couldn't be read at the start are asked for again", async () => {
  /** @type {((event: unknown) => void) | undefined} */
  let touch;
  /** @type {((reply: unknown) => void) | undefined} */
  let give;
  const page = await openPage({ replies: { ...pageReplies(), "/api/nfc": offline, "/api/system/features": () => new Promise((done) => (give = done)) } });
  Object.assign(globalThis.navigator, { permissions: { query: async () => ({ state: "granted" }) } });
  Object.assign(page.view, {
    isSecureContext: true,
    NDEFReader: class extends EventTarget {
      scan = async () => {
        touch = (record) => this.dispatchEvent(Object.assign(new Event("reading"), { message: { records: [record] } }));
      };
    },
  });
  give?.({ nfc: true, modes: true, trains: true });
  await page.settle();
  assert.equal(touch, undefined);
  page.replies["/api/nfc"] = pageReplies()["/api/nfc"];
  await page.pass(31_000, 10_000);
  assert.ok(touch !== undefined, "asked again from Home");
  page.forget();
  touch({ recordType: "text", data: new DataView(new TextEncoder().encode("nothing of the hub's").buffer) });
  await page.settle();
  assert.equal(page.text("home-status"), "That tag isn't one of the hub's.");
  await page.pass(90_000, 10_000);
  assert.equal(page.text("home-status"), "That tag isn't one of the hub's.");
  await page.pass(31_000, 10_000);
  assert.equal(page.text("home-status"), "", "an old train time there would be taken for a new one");
  assert.deepEqual(page.asks.filter((one) => one.method === "POST" && one.path !== "/api/opens"), []);
  Reflect.deleteProperty(globalThis.navigator, "permissions");
});

test("a tags card that couldn't be read at first says nothing about it once it has been", async () => {
  const page = await openPage({ features: { nfc: true }, replies: { ...pageReplies(), "/api/nfc": offline }, hash: "#jarvis" });
  const before = "Couldn't read the tags.";
  assert.deepEqual([page.text("nfc-line"), page.byId("nfc-card").querySelector(".try-again") !== null], [before, true]);
  page.replies["/api/nfc"] = pageReplies()["/api/nfc"];
  await page.pass(31_000, 10_000);
  assert.notEqual(page.text("nfc-line"), before);
  assert.equal(page.byId("nfc-card").querySelector(".try-again"), null);
});

test("a trial hub says it's one above every tab, and the real hub says nothing", async () => {
  const page = await openPage({ features: { trial: true }, replies: pageReplies() });
  for (const tab of ["more", "wall", "media", "home"]) {
    await page.click(`tab-button-${tab}`);
    assert.deepEqual([page.shown("trial-line"), /^This is the trial hub on the new server\. Everything that acts is off here: .*Anything you change here is thrown away when the last copy is made\.$/.test(page.text("trial-line"))], [true, true], tab);
  }
  const real = await openPage({ features: {}, replies: pageReplies() });
  assert.equal(real.text("trial-line"), "");
});

test("when the hub can't say what's switched on, every tab says so, and the line goes once it can", async () => {
  const page = await openPage({ replies: { ...pageReplies(), "/api/system/features": () => replied(500, { error: "starting" }) }, hash: "#health" });
  for (const tab of ["more", "wall", "media", "home"]) {
    await page.click(`tab-button-${tab}`);
    assert.deepEqual([page.text("switches-late"), page.shown("switches-late")], ["Couldn't load the switches: the API replied 500. Trying again.", true], tab);
  }
  page.replies["/api/system/features"] = featuresOf("few");
  await page.pass(30_000, 1_000);
  assert.equal(page.text("switches-late"), "");
  assert.equal(page.shown("home-tiles"), true);
});

test("logging in again after the login ran out on a device's page leaves no page of the old visit open", async () => {
  const page = await openPage({ features: { ...featuresOf("all") }, replies: pageReplies() });
  await page.open("projects/list");
  await page.click(page.byId("projects-list").children[0]);
  assert.equal(page.shown("project-page"), true);
  page.byId("project-next-text").value = "half typed words";
  page.replies["/api/talk/status"] = () => replied(401, { error: "log in" });
  await page.pass(31_000, 10_000);
  assert.equal(page.shown("dashboard"), false);
  Object.assign(page.replies, { "/api/talk/status": pageReplies()["/api/talk/status"], "/api/auth/login": { ok: true } });
  page.byId("token").value = "made-up";
  page.byId("login-form").requestSubmit();
  await page.settle();
  assert.equal(page.shown("dashboard"), true);
  assert.equal(page.byId("project-page").hidden, true);
  await page.open("projects/list");
  await page.click(page.byId("projects-list").children[1]);
  assert.notEqual(page.byId("project-next-text").value, "half typed words", "another project's next step is its own");
  await page.back();
  assert.deepEqual([page.shown("project-page"), page.shown("projects-list")], [false, true]);
});

test("every press of Back does something, even after a link arrives with a sheet open", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("travel");
  await page.open("travel/boards");
  await page.click("board-names");
  assert.equal(page.byId("pick-sheet").open, true);
  page.view.location.hash = "#deals";
  await page.settle();
  assert.deepEqual([page.shown("page-deals"), page.byId("pick-sheet").open], [true, false]);
  await page.back();
  await page.pass(50);
  assert.equal(page.shown("page-travel"), true);
  await page.back();
  assert.equal(page.shown("page-home"), true);
});

test("a view that shares another's answer shows its loading bars and its Try again with it", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  /** @type {((reply: unknown) => void) | undefined} */
  let give;
  page.replies["/api/deals/status"] = () => new Promise((done) => (give = done));
  await page.open("deals");
  await page.click(page.byId("segments-deals").querySelector('[data-view="type"]'));
  assert.equal(page.byId("deals-types").classList.contains("waiting"), true);
  give?.(replied(500, { error: "no" }));
  await page.settle();
  assert.equal(page.byId("deals-types").classList.contains("waiting"), false);
  assert.ok(page.byId("deals-types").querySelector(".try-again") !== null);
});

test("a card that failed and then read again looks just as it would if it never had, on every page", async () => {
  const good = pageReplies();
  const words = (/** @type {import("./page-dom.js").PageElement} */ one) => {
    /** @type {string[]} */
    const said = [];
    const walk = (/** @type {import("./page-dom.js").PageElement} */ at) => {
      if (at.hidden) return;
      if (at.children.length === 0) said.push(at.textContent.trim().replace(/\s+/g, " "));
      for (const child of at.children) walk(child);
    };
    walk(one);
    return said.filter((text) => text !== "");
  };
  /** @type {Record<string, string[]> | undefined} */
  let never;
  for (const fail of [offline, () => replied(500, { error: "starting" })]) {
    const round = async (/** @type {boolean} */ fails) => {
      let failing = false;
      const answer = (/** @type {string} */ path) => (/** @type {import("./page-rig.js").Ask} */ one) => (failing ? (typeof fail === "function" ? fail() : fail) : typeof good[path] === "function" ? good[path](one) : good[path]);
      const page = await openPage({ features: featuresOf("all"), replies: Object.fromEntries(Object.keys(good).map((path) => [path, path === "/api/opens" ? good[path] : answer(path)])) });
      /** @type {Record<string, string[]>} */
      const seen = {};
      for (const one of pages) for (const view of one.views) {
        const where = one.views.length < 2 ? one.id : `${one.id}/${view.id}`;
        await page.open(where);
        failing = fails;
        await page.pass(6 * 60_000, 120_000);
        failing = false;
        await page.pass(6 * 60_000, 120_000);
        for (const card of view.cards) seen[`${where}: ${card}`] = words(page.byId(card));
      }
      return seen;
    };
    never ??= await round(false);
    const once = await round(true);
    for (const [where, said] of Object.entries(never)) assert.deepEqual(once[where].filter((text) => /couldn't|didn't answer|no answer/i.test(text)), said.filter((text) => /couldn't|didn't answer|no answer/i.test(text)), where);
  }
});

/**
 * @param {string} id
 * @param {object} [more]
 */
function claudePage(id, more = {}) {
  return { state: "draft", from: "jarvis", id, title: `The page ${id}`, type: "explainer", summary: "A line about it.", sources: [], steps: null, messages: [], showOn: ["phone"], seconds: 600, private: true, made: "2026-12-14T07:00:00.000Z", keptAt: null, goesAt: "2026-12-21T07:00:00.000Z", src: `https://sandbox.home/p/${id.charCodeAt(0).toString(16).padStart(24, "0")}`, ...more };
}

const research = (/** @type {string} */ id) => claudePage(id, { type: "report", title: "Best lamp for the desk", report: { version: 1, title: "Best lamp for the desk", answer: `The answer in ${id}.`, sure: "medium", why: "Two pages agree.", assumed: [], points: [{ kind: "found", text: "It's bright." }], sources: [], finished: true } });

/**
 * @param {Page} page
 * @param {string} id
 */
async function openClaudePage(page, id) {
  const row = page.page.querySelector(`[data-page="draft.jarvis.${id}"]`) ?? page.page.querySelector(`[data-page="kept.jarvis.${id}"]`);
  await page.click(row.querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "Open"));
}

const claudePages = () => ({ ...pageReplies(), "/api/canvas/pages": { drafts: [claudePage("a"), claudePage("b"), research("c"), research("d")], kept: [] } });

test("opening a page or a research report brings it into view, and Back or Close shuts it where you were in the list", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: claudePages() });
  await page.open("jarvis/claude");
  const box = page.byId("cpg-open");
  for (const [id, frame, report] of /** @type {const} */ ([["a", true, false], ["c", false, true]])) {
    for (const shut of ["back", "close"]) {
      page.view.scrollTo(0, 1500);
      page.page.scrolledInto = null;
      await openClaudePage(page, id);
      assert.equal(page.page.scrolledInto, box);
      assert.deepEqual([box.hidden, page.byId("cpg-frame").hidden, page.byId("cpg-report").hidden], [false, !frame, !report]);
      assert.equal(page.byId("cpg-frame").querySelectorAll("iframe").length, frame ? 1 : 0);
      page.view.scrollTo(0, 400);
      if (shut === "back") await page.back();
      else await page.click("cpg-close");
      await page.pass(50);
      assert.deepEqual([box.hidden, page.view.scrollY, page.shown("page-jarvis"), page.byId("cpg-report").children.length, page.byId("cpg-frame").querySelectorAll("iframe").length], [true, 1500, true, 0, 0], `${id} ${shut}`);
    }
  }
  await page.back();
  assert.equal(page.shown("page-home"), true, "no steps of Back are left over");
});

test("opening one page after another is one step of Back, and the last one's the one that shows", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: claudePages() });
  await page.open("jarvis/claude");
  page.view.scrollTo(0, 900);
  for (const id of ["a", "b", "c", "d", "a", "d"]) await openClaudePage(page, id);
  assert.match(page.text("cpg-report"), /The answer in d\./);
  assert.equal(page.byId("cpg-frame").querySelectorAll("iframe").length, 0);
  await page.back();
  assert.deepEqual([page.byId("cpg-open").hidden, page.shown("page-jarvis"), page.view.scrollY], [true, true, 900]);
  await openClaudePage(page, "c");
  const box = page.byId("cpg-open");
  box.box = { ...box.box, height: 600 };
  page.view.scrollTo(0, 1800);
  await openClaudePage(page, "d");
  await page.click("cpg-close");
  assert.equal(page.view.scrollY, 1200, "back to the row it was opened from, with the box above it gone");
  await page.back();
  assert.equal(page.shown("page-home"), true);
});

test("a page that closes by itself, at its own time, doesn't move you or leave a step of Back behind", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...claudePages(), "/api/canvas/pages": { drafts: [claudePage("a", { seconds: 60 })], kept: [] } } });
  await page.open("jarvis/claude");
  await openClaudePage(page, "a");
  page.view.scrollTo(0, 700);
  await page.pass(62_000, 1_000);
  assert.deepEqual([page.byId("cpg-open").hidden, page.view.scrollY], [true, 700]);
  await page.back();
  assert.equal(page.shown("page-home"), true);
});

test("an open page goes when it's forgotten or no longer in the list, as with guests here, and stays through a refresh or being kept", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...claudePages(), "/api/canvas/pages/forget": { done: true }, "/api/canvas/pages/keep": { done: true } } });
  await page.open("jarvis/claude");
  await openClaudePage(page, "c");
  const fold = page.byId("cpg-report").querySelector("details");
  await page.pass(65_000, 10_000);
  assert.equal(page.byId("cpg-report").querySelector("details"), fold, "a refresh leaves what you're reading alone");
  const button = (/** @type {string} */ id, /** @type {string} */ what) => page.page.querySelector(`[data-page="draft.jarvis.${id}"]`).querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === what);
  const { drafts } = /** @type {{ drafts: object[] }} */ (claudePages()["/api/canvas/pages"]);
  page.replies["/api/canvas/pages"] = { drafts: drafts.filter((_, at) => at !== 3), kept: [] };
  await page.click(button("d", "Forget"));
  assert.equal(page.byId("cpg-open").hidden, false, "the other report, with the same title, was the one forgotten");
  page.replies["/api/canvas/pages"] = { drafts: drafts.slice(0, 2), kept: [{ ...research("c"), state: "kept", keptAt: "2026-12-14T08:06:00.000Z", goesAt: null }] };
  await page.click(button("c", "Keep"));
  assert.equal(page.byId("cpg-open").hidden, false, "kept, it's the same page");
  page.replies["/api/canvas/pages"] = { drafts: [], kept: [] };
  await page.pass(31_000, 10_000);
  assert.deepEqual([page.byId("cpg-open").hidden, page.byId("cpg-report").children.length], [true, 0], "guests don't get to read it");
  await page.back();
  assert.equal(page.shown("page-home"), true);
});

test("an open page is told apart from one with the same name by who sent it, and from its own kept copy when one's forgotten", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...claudePages(), "/api/canvas/pages/forget": { done: true } } });
  const kept = { ...research("c"), title: "Last week's", state: "kept", keptAt: "2026-12-14T08:00:00.000Z", goesAt: null };
  page.replies["/api/canvas/pages"] = { drafts: [research("c")], kept: [kept] };
  await page.open("jarvis/claude");
  await openClaudePage(page, "c");
  const forget = (/** @type {string} */ state) => page.page.querySelector(`[data-page="${state}.jarvis.c"]`).querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "Forget");
  page.replies["/api/canvas/pages"] = { drafts: [research("c")], kept: [] };
  await page.click(forget("kept"));
  assert.equal(page.byId("cpg-open").hidden, false, "the kept one was forgotten, not the draft you're reading");
  page.replies["/api/canvas/pages"] = offline;
  await page.click(forget("draft"));
  assert.equal(page.byId("cpg-open").hidden, true, "forgotten, even when the list can't be read again");
  page.replies["/api/canvas/pages"] = { drafts: [research("c")], kept: [] };
  await page.pass(31_000, 10_000);
  await openClaudePage(page, "c");
  page.replies["/api/canvas/pages"] = { drafts: [{ ...research("c"), from: "claude-code" }], kept: [] };
  await page.pass(31_000, 10_000);
  assert.equal(page.byId("cpg-open").hidden, true, "the same name from someone else is another page");
});

test("a page kept while it's open and then forgotten closes", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...claudePages(), "/api/canvas/pages/forget": { done: true }, "/api/canvas/pages/keep": { done: true } } });
  await page.open("jarvis/claude");
  await openClaudePage(page, "c");
  const button = (/** @type {string} */ state, /** @type {string} */ what) => page.page.querySelector(`[data-page="${state}.jarvis.c"]`).querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === what);
  page.replies["/api/canvas/pages"] = { drafts: [], kept: [{ ...research("c"), state: "kept", keptAt: "2026-12-14T08:06:00.000Z", goesAt: null }] };
  await page.click(button("draft", "Keep"));
  assert.equal(page.byId("cpg-open").hidden, false);
  page.replies["/api/canvas/pages"] = offline;
  await page.click(button("kept", "Forget"));
  assert.equal(page.byId("cpg-open").hidden, true);
});

test("turning guest mode on takes the private pages off the list at once, and shuts one that's open", async () => {
  const replies = { ...claudePages(), "/api/canvas/pages": { drafts: [claudePage("a", { private: false }), research("c")], kept: [{ ...research("d"), state: "kept", keptAt: "2026-12-14T08:00:00.000Z", goesAt: null }] } };
  const page = await openPage({ features: featuresOf("all"), replies });
  await page.open("jarvis/claude");
  const listed = () => page.page.querySelectorAll("#cpg-list [data-page]").map((/** @type {any} */ one) => one.dataset.page);
  assert.equal(listed().length, 3);
  await openClaudePage(page, "c");
  page.replies["/api/canvas/pages"] = offline;
  const switchTo = async (/** @type {string} */ mode, /** @type {RegExp} */ words) => {
    page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode };
    await page.click(page.byId("mode-buttons").querySelectorAll("button").find((/** @type {any} */ one) => words.test(one.textContent)));
  };
  await switchTo("coding", /Coding/);
  assert.deepEqual([listed().length, page.byId("cpg-open").hidden], [3, false], "only guests lose them");
  await switchTo("guest", /Guest/);
  await page.pass(50);
  assert.deepEqual([listed(), page.byId("cpg-open").hidden, page.byId("cpg-report").children.length], [["draft.jarvis.a"], true, 0]);
});

test("leaving for another view or tab shuts an open page", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: claudePages() });
  await page.open("jarvis/claude");
  await openClaudePage(page, "c");
  await page.click(page.byId("segments-jarvis").querySelector('[data-view="say"]'));
  assert.equal(page.byId("cpg-open").hidden, true);
  await page.click(page.byId("segments-jarvis").querySelector('[data-view="claude"]'));
  await openClaudePage(page, "a");
  await page.click("tab-button-more");
  assert.deepEqual([page.byId("cpg-open").hidden, page.byId("cpg-frame").querySelectorAll("iframe").length], [true, 0]);
});
