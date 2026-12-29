// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createOpens, mostEach, mostInBatch, sendEveryMs } from "./app-opens.js";
import { PageDocument } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { cardRules, openIds, pages, sheets, tiles } from "./sections.js";

const ids = await import(new URL("../api/src/modules/opens/ids.ts", import.meta.url).href);
const api = readFileSync(new URL("../api/src/modules/opens/opens.ts", import.meta.url), "utf8");

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {Record<string, number>}
 */
function sent(page) {
  /** @type {Record<string, number>} */
  const counts = {};
  for (const one of page.asks.filter((ask) => ask.path === "/api/opens" && ask.method === "POST")) {
    const body = /** @type {{ opens: Record<string, number> }} */ (one.body);
    assert.deepEqual([one.method, Object.keys(body)], ["POST", ["opens"]]);
    for (const [id, count] of Object.entries(body.opens)) counts[id] = (counts[id] ?? 0) + count;
  }
  return counts;
}

test("the hub takes exactly the ids the phone's map gives: every page, view, tile, sheet and card, and nothing else but the cards that are gone", () => {
  assert.deepEqual([...ids.openIds].sort(), [...openIds, ...ids.goneOpens].sort());
  assert.deepEqual(ids.goneOpens.filter((/** @type {string} */ id) => openIds.includes(id)), [], "only a card that's gone is kept for a page still open from before");
  assert.deepEqual(ids.openPageNames, Object.fromEntries(pages.map((page) => [page.id, page.name])), "the Sunday recap names a page as the app does");
  assert.equal(new Set(openIds).size, openIds.length);
  for (const page of pages) assert.ok(openIds.includes(page.id) && (page.views.length < 2 || page.views.every((view) => openIds.includes(`${page.id}/${view.id}`))), page.id);
  for (const tile of tiles) assert.ok(openIds.includes(`tile:${tile.id}`));
  for (const card of Object.keys(cardRules)) assert.ok(openIds.includes(`again:${card}`));
  const html = new PageDocument(readFileSync(new URL("./index.html", import.meta.url), "utf8"), {});
  assert.deepEqual(html.querySelectorAll("dialog.sheet").map((one) => one.id).sort(), [...sheets].sort());
  for (const [name, value] of Object.entries({ mostInBatch, mostEach })) assert.equal(Number(new RegExp(`export const ${name} = (\\d+);`).exec(api)?.[1]), value, name);
});

test("a walk round the app counts each tab, tile, page, view, sheet and Try again as it's opened, once, and going back counts nothing", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/bins": offline } });
  const tap = (/** @type {string} */ selector) => page.click(page.page.querySelector(selector));
  await tap('#home-tiles [data-tile="train"]');
  await tap('#segments-travel [data-view="boards"]');
  await page.click("board-names");
  await page.back();
  await page.back();
  await tap('[data-tile="bins"]');
  await tap("#bins-card .try-again");
  await page.back();
  await page.click("tab-button-more");
  await page.click("health-card");
  await page.back();
  await page.click("tab-button-room");
  await tap('#page-room [data-page="deals"]');
  await page.click("tab-button-home");
  await page.click("mode-pill");
  await page.back();
  assert.deepEqual(sent(page), {}, "nothing goes straight away");
  await page.pass(sendEveryMs + 1_000, 10_000);
  assert.deepEqual(sent(page), {
    "home": 2, "tile:train": 1, "travel": 1, "travel/now": 1, "travel/boards": 1, "sheet:pick-sheet": 1, "tile:bins": 1, "bins": 1, "again:bins-card": 1, "more": 1, "tile:health": 1, "health": 1, "room": 1, "room/lights": 1, "deals": 1, "deals/hunt": 1, "sheet:mode-sheet": 1,
  });
  page.forget();
  await page.pass(5 * sendEveryMs, 30_000);
  assert.deepEqual(page.asked("/api/opens", "POST"), 0, "with nothing opened, nothing's sent");
});

test("what's sent is only ids from the list and how many times, whatever was on the page or typed into it", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), benchCamera: true }, replies: pageReplies() });
  await page.tour(() => undefined);
  await page.open("jarvis/say");
  page.byId("phrases-find").value = "a private thing";
  await page.pass(3 * sendEveryMs, 30_000);
  const asks = page.asks.filter((one) => one.path === "/api/opens" && one.method === "POST");
  assert.ok(asks.length >= 2, "more than fits one batch goes in several");
  for (const one of asks) {
    const { opens } = /** @type {{ opens: Record<string, number> }} */ (one.body);
    assert.ok(Object.keys(opens).length <= mostInBatch);
    for (const [id, count] of Object.entries(opens)) assert.ok(openIds.includes(id) && Number.isInteger(count) && count >= 1 && count <= mostEach, id);
  }
  const counts = sent(page);
  for (const one of pages) assert.ok(counts[one.id] >= 1, one.id);
});

test("in guest mode nothing is counted or sent, nor what was tapped before the page knew the mode", async () => {
  const guest = { ...pageReplies()["/api/mode"], mode: "guest" };
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/mode": guest } });
  await page.tour(() => undefined);
  await page.pass(5 * sendEveryMs, 30_000);
  await page.hide(true);
  assert.equal(page.asked("/api/opens", "POST"), 0);
  const linked = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/mode": guest }, hash: "#travel" });
  await linked.hide(true);
  await linked.hide(false);
  await linked.pass(5 * sendEveryMs, 30_000);
  assert.equal(linked.asked("/api/opens", "POST"), 0);
  linked.replies["/api/mode"] = pageReplies()["/api/mode"];
  await linked.click("tab-button-home");
  await linked.pass(2 * sendEveryMs, 30_000);
  assert.equal(sent(linked).travel, undefined, "what was opened while guests were here stays uncounted");
});

test("the mode is asked again before anything goes, so guests arriving by voice stop it", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.click(page.page.querySelector('[data-tile="train"]'));
  page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode: "guest" };
  await page.pass(2 * sendEveryMs, 10_000);
  assert.equal(page.asked("/api/opens", "POST"), 0);
});

test("with no modes on it counts all the same, and what's waiting goes as the app is put away", async () => {
  const page = await openPage({ features: { trains: true }, replies: pageReplies() });
  await page.click(page.page.querySelector('[data-tile="train"]'));
  assert.equal(page.asked("/api/opens", "POST"), 0);
  await page.hide(true);
  assert.deepEqual(sent(page), { "home": 1, "tile:train": 1, "travel": 1, "travel/now": 1 });
  assert.ok(page.asks.every((ask) => ask.path !== "/api/opens" || ask.outlives), "it's still sent when the phone closes the app behind it");
  page.forget();
  await page.pass(5 * sendEveryMs, 30_000);
  assert.equal(page.asks.length, 0, "nothing while it's away");
});

test("the app opened on a page by a link counts that page and its view once", async () => {
  const page = await openPage({ features: { trains: true, stationBoards: true }, replies: pageReplies(), hash: "#travel" });
  await page.hide(true);
  assert.deepEqual(sent(page), { "travel": 1, "travel/now": 1 });
  const off = await openPage({ features: {}, replies: pageReplies(), hash: "#weather" });
  await off.hide(true);
  assert.deepEqual(sent(off), { day: 1 }, "a page that isn't on was never opened");
});

test("counts the hub couldn't take are kept for the next time, and ones it refused are dropped", async () => {
  for (const [answer, again] of /** @type {[unknown, boolean][]} */ ([[offline, true], [() => replied(500, { error: "no" }), true], [() => replied(400, { error: "no" }), false], [() => replied(409, { error: "guest" }), false], [() => replied(404, { error: "older hub" }), false]])) {
    const page = await openPage({ features: {}, replies: { ...pageReplies(), "/api/opens": answer } });
    await page.pass(sendEveryMs + 1_000, 10_000);
    assert.equal(page.asked("/api/opens", "POST"), 1);
    page.forget();
    page.replies["/api/opens"] = {};
    await page.click("tab-button-media");
    await page.pass(sendEveryMs + 1_000, 10_000);
    assert.equal(sent(page).home, again ? 1 : undefined);
    assert.equal(sent(page).media, 1);
  }
});

test("a count stops at the most the hub takes, an id that isn't on the list is never kept, and two sends never overlap", async () => {
  /** @type {Record<string, number>[]} */
  const batches = [];
  /** @type {((status: number) => void)[]} */
  const answer = [];
  const opens = createOpens({ guest: () => false, send: (batch) => new Promise((done) => (batches.push(batch), answer.push(done))) });
  for (let time = 0; time < mostEach + 50; time++) opens.count("home");
  opens.count("something else");
  const first = opens.flush();
  opens.count("wall");
  await opens.flush();
  assert.deepEqual(batches, [{ home: mostEach }]);
  answer[0](204);
  await first;
  const second = opens.flush();
  assert.deepEqual(batches[1], { wall: 1 });
  answer[1](401);
  await second;
  void opens.flush();
  assert.deepEqual(batches[2], { wall: 1 }, "signed out for now, so they wait for the next sign-in");
});

test("forgetting drops what's waiting and a batch that failed on its way, and counting starts again with the next thing opened", async () => {
  /** @type {Record<string, number>[]} */
  const batches = [];
  /** @type {((status: number) => void)[]} */
  const answer = [];
  const opens = createOpens({ guest: () => false, send: (batch) => new Promise((done) => (batches.push(batch), answer.push(done))) });
  opens.count("home");
  const first = opens.flush();
  opens.count("travel");
  opens.forget();
  assert.equal(opens.waiting(), false);
  answer[0](500);
  await first;
  assert.equal(opens.waiting(), false);
  opens.count("wall");
  void opens.flush();
  assert.deepEqual(batches[1], { wall: 1 });
});

test("pressing Forget on What the hub knows about me drops what was opened before it; a refused one, or another store's, drops nothing", async () => {
  const good = pageReplies()["/api/privacy"];
  const stores = typeof good === "function" ? good().stores : good.stores;
  const mine = { ...stores[0], id: "app-opens", title: "What you open in the app" };
  for (const [which, answer, kept] of /** @type {[number, unknown, boolean][]} */ ([[0, { done: "forgot" }, false], [0, () => replied(500, { error: "no" }), true], [1, { done: "forgot" }, true]])) {
    const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...pageReplies(), "/api/privacy": { forget: true, stores: [mine, stores[0]] }, "/api/privacy/app-opens/forget": answer, "/api/privacy/dogs/forget": answer } });
    await page.open("travel");
    await page.open("privacy");
    page.forget();
    await page.click(page.byId("privacy").querySelectorAll(".privacy-forget")[which]);
    assert.equal(page.asks.filter((one) => one.method === "POST" && one.path.endsWith("/forget")).length, 1);
    await page.click("tab-button-media");
    await page.hide(true);
    const counts = sent(page);
    assert.equal(counts.media, 1);
    assert.equal(counts.travel, kept ? 1 : undefined);
  }
});

test("what's opened with guests here is never sent once they've gone", async () => {
  /** @type {Record<string, number>[]} */
  const batches = [];
  let guest = true;
  const opens = createOpens({ guest: () => guest, send: async (batch) => (batches.push(batch), 204) });
  opens.count("travel");
  guest = false;
  opens.count("home");
  await opens.flush();
  assert.deepEqual(batches, [{ home: 1 }]);
});

test("nothing's sent while the app's put away, even what the hub couldn't take as it was", async () => {
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "/api/opens": offline } });
  await page.hide(true);
  assert.equal(page.asked("/api/opens", "POST"), 1);
  page.forget();
  await page.pass(5 * sendEveryMs, 30_000);
  assert.equal(page.asks.length, 0);
});

test("a view that goes while you're on it shows the next one, which isn't counted: you didn't open it", async () => {
  const page = await openPage({ features: { ...featuresOf("all"), modes: false }, replies: { ...pageReplies(), "/api/calendar": () => replied(404, { error: "switched off" }) }, hash: "#calendar" });
  assert.deepEqual([page.byId("calendar-card").hidden, page.byId("mail-card").hidden], [true, false]);
  await page.hide(true);
  assert.deepEqual(sent(page), { "calendar": 1, "calendar/calendar": 1 });
});
