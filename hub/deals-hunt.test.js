// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { huntChoices, huntEveryMs, huntFirst, huntKindName, huntKinds, huntLostWords, huntMostMisses, huntNoneWords, huntSearchWords, huntWords, isHuntReply } from "./deals-hunt.js";
import { cardWaitMs } from "./kept.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

/** @typedef {import("./deals-hunt.js").HuntReply} HuntReply */

const kept = /** @type {any} */ (pageReplies());
const last = kept["/api/deals/scan"];
const one = { ...last.scan.listings[0] };
const pcSearch = kept["/api/deals/searches"][0];
const off = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string | null} */ kind, more = {}) => ({ ...pcSearch, id, name, group: "electronics", kind, on: false, matches: null, lastChecked: null, hidden: null, why: null, ...more });
const listed = [...kept["/api/deals/searches"], off("servos", "Servo lots", "robot parts"), off("roombas", "Old Roombas", "robot parts", { why: "two <b>wheels</b>" }), off("phones", "Cracked phones", "phones"), off("odd", "Odd bits", null)];
const look = (/** @type {Record<string, unknown>} */ more, callsLeft = 700) => ({ callsLeft, scan: { ...last.scan, ...more } });

test("the page's kinds of electronics are the hub's own, in its order, robot parts first", () => {
  const kinds = /export const electronicsKinds = (\[.*?\]) as const;/.exec(readFileSync(new URL("../api/src/modules/deals/searches.ts", import.meta.url), "utf8"))?.[1] ?? "[]";
  assert.deepEqual(huntKinds.map(([kind]) => kind), JSON.parse(kinds));
  assert.deepEqual([huntKindName("electronics", "phones"), huntKindName("electronics", null), huntKindName("ram", null)], ["Old phones", "Other electronics", "RAM"]);
});

test("what can be looked for is only what his list has searches for, robot parts first and PC parts last", () => {
  assert.deepEqual(huntChoices(listed).map(({ name, count, ask }) => [name, count, ask]), [
    ["Robot parts", 2, { kind: "robot parts" }],
    ["Old phones", 1, { kind: "phones" }],
    ["All electronics", 4, { group: "electronics" }],
    ["Whole PCs", 1, { group: "whole pc" }],
    ["RAM", 1, { group: "ram" }],
    ["Storage", 1, { group: "storage" }],
  ]);
  assert.deepEqual(huntChoices([]), []);
});

test("a look is said in plain words: how far it's got, what it found, the calls it used and why it stopped", () => {
  assert.equal(huntWords({ callsLeft: 750, scan: null }), "Looks once through every search you pick, whether it's switched on or not. 750 eBay calls left for looks today.");
  assert.equal(huntWords(/** @type {HuntReply} */ (look({ running: true, finishedAt: null, calls: 1, searches: [{ id: "a", name: "A", matches: 2, total: 5, problem: null }, { id: "b", name: "B", matches: null, total: null, problem: null }] }))), "Looking for robot parts: 1 of 2 searches done. Used 1 eBay call so far.");
  assert.equal(huntWords(/** @type {HuntReply} */ (look({ finishedAt: "2026-07-14T08:05:00.000Z" }))), "Looked for robot parts at 09:05: 9 found. It used 7 eBay calls, with 700 left for looks today.");
  assert.match(huntWords(/** @type {HuntReply} */ (look({ count: 90 }))), /: 90 found, and the best 9 are here\./);
  assert.match(huntWords(/** @type {HuntReply} */ (look({ count: 0, listings: [], stopped: "eBay says too many requests", searches: [{ id: "a", name: "A", matches: null, total: null, problem: "eBay says too many requests" }] }))), /: nothing found\. .*1 search had a problem\. It didn't get to everything: eBay says too many requests\.$/);
  assert.deepEqual([huntSearchWords({ id: "a", name: "A", matches: 2, total: 31, problem: null }), huntSearchWords({ id: "a", name: "A", matches: 0, total: null, problem: null }), huntSearchWords({ id: "a", name: "A", matches: null, total: null, problem: "eBay refused the search" })], ["A: 2 worth a look out of 31 listed.", "A: 0 worth a look.", "A: eBay refused the search."]);
});

test("only a reply shaped like a look is one", () => {
  for (const good of [last, { callsLeft: 0, scan: null }]) assert.equal(isHuntReply(good), true);
  for (const bad of [null, [], {}, { callsLeft: 1 }, { scan: null }, { callsLeft: 1, scan: {} }, look({ listings: null }), look({ running: "yes" })]) assert.equal(isHuntReply(bad), false);
});

test("Hunt opens on robot parts with the last look, the seller's words in each row, and the rest behind See all", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": listed } });
  await page.open("deals");
  assert.equal(page.shown("deals-hunt"), true);
  assert.equal(page.byId("hunt-go").parentElement, page.byId("hunt-for").parentElement, "Have a look sits beside what to look for");
  assert.deepEqual([page.text("hunt-for"), page.text("hunt-go"), page.byId("hunt-go").disabled], ["Look for: Robot parts", "Have a look", false]);
  assert.match(page.text("hunt-status"), /^Looked for robot parts at 07:46: 9 found\. It used 7 eBay calls, with 743 left for looks today\.$/);
  const rows = () => page.byId("hunt-list").children;
  assert.deepEqual([rows().length, page.text("hunt-all")], [huntFirst, "See all 9 listings"]);
  assert.match(rows()[0].textContent, /Old Roombas · .*“front is scratched”/);
  await page.click("hunt-all");
  assert.equal(rows().length, 9);
  await page.click(rows()[0].querySelector("button"));
  assert.match(page.text("deal-facts"), /^Worth it for: two wheels with motors/);
  assert.match(page.text("hunt-more"), /What each search found.*Old Roombas: 9 worth a look out of 31 listed\./);
});

test("Have a look asks for what's chosen, follows it while it runs, and shows what it found and what there weren't calls for", async () => {
  const running = look({ running: true, finishedAt: null, listings: [], count: 0 });
  /** @type {unknown} */
  let now = { callsLeft: 750, scan: null };
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": listed, "GET /api/deals/scan": () => now, "POST /api/deals/scan": () => replied(202, (now = running)) } });
  await page.open("deals");
  await page.click("hunt-for");
  const options = page.byId("pick-options").children;
  assert.deepEqual(options.map((/** @type {any} */ option) => option.textContent), ["Robot parts2 searches", "Old phones1 search", "All electronics4 searches", "Whole PCs1 search", "RAM1 search", "Storage1 search"]);
  await page.click(options[2]);
  await page.pass(5);
  await page.click("hunt-go");
  assert.deepEqual(page.asks.filter((ask) => ask.method === "POST" && ask.path === "/api/deals/scan").map((ask) => ask.body), [{ group: "electronics" }]);
  assert.deepEqual([page.text("hunt-go"), page.byId("hunt-go").disabled, page.byId("hunt-list").children.length, page.shown("hunt-list")], ["Looking...", true, 0, false]);
  page.forget();
  await page.pass(3 * huntEveryMs);
  assert.equal(page.asked("/api/deals/scan"), 3);
  now = look({ asked: "electronics", listings: [one], count: 1, leftOut: ["Cracked phones", "Odd <i>bits</i>"] });
  await page.pass(huntEveryMs);
  assert.deepEqual([page.text("hunt-go"), page.byId("hunt-go").disabled, page.byId("hunt-list").children.length], ["Have a look", false, 1]);
  assert.match(page.text("hunt-more"), /Not looked at: 2 searches\s*Cracked phones\s*Odd <i>bits<\/i>/);
  page.forget();
  await page.pass(20 * huntEveryMs);
  assert.ok(page.asked("/api/deals/scan") <= 2, "a finished look is only read when the page itself is");
});

test("following a look stops while the page isn't up, and for good once the hub can't be reached", async () => {
  const running = look({ running: true, finishedAt: null, listings: [], count: 0 });
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": listed, "/api/deals/scan": running } });
  await page.open("deals");
  assert.equal(page.text("hunt-go"), "Looking...", "a look someone else asked for is followed too");
  await page.open("deals/type");
  page.forget();
  await page.pass(3 * huntEveryMs);
  assert.equal(page.asked("/api/deals/scan"), 0);
  await page.open("deals/hunt");
  page.forget();
  await page.pass(huntEveryMs);
  assert.equal(page.asked("/api/deals/scan"), 1, "it carries on when the page is back");
  page.replies["/api/deals/scan"] = offline;
  await page.pass(huntMostMisses * huntEveryMs);
  assert.deepEqual([page.text("hunt-status"), page.text("hunt-go"), page.byId("hunt-go").disabled], [huntLostWords, "Have a look", false]);
  page.forget();
  await page.pass(5 * huntEveryMs);
  assert.equal(page.asked("/api/deals/scan"), 0);
});

test("a look the hub won't start says why in its words, and the button comes back", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": listed, "POST /api/deals/scan": () => replied(429, { error: "There are no eBay calls to spare for a look today" }) } });
  await page.open("deals");
  await page.click("hunt-go");
  assert.deepEqual([page.text("hunt-status"), page.byId("hunt-go").disabled], [`Couldn't look: There are no eBay calls to spare for a look today. ${huntWords(last)}`, false]);
});

test("why a look was refused stays up through the page's own refreshes until the next tap", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": listed, "GET /api/deals/scan": last, "POST /api/deals/scan": () => replied(429, { error: "no eBay calls to spare" }) } });
  await page.open("deals");
  await page.click("hunt-go");
  await page.pass(95_000);
  assert.equal(page.text("hunt-status"), `Couldn't look: no eBay calls to spare. ${huntWords(last)}`, "and what's listed is said to be from the last look");
  page.replies["POST /api/deals/scan"] = () => replied(202, look({ asked: "phones" }));
  await page.click("hunt-go");
  assert.match(page.text("hunt-status"), /^Looked for phones/);
});

test("a look he can't have is said even where the last look was never read, and goes when there are calls again or the look that was in the way ends", async () => {
  /** @type {unknown} */
  let now = last;
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": listed, "GET /api/deals/scan": () => now, "POST /api/deals/scan": () => replied(409, { error: "The search list has a problem: search 3: switch must be on or off" }) } });
  await page.open("deals/searches");
  const button = page.byId("deals-searches").querySelectorAll("button").find((/** @type {any} */ found) => found.getAttribute("aria-label") === "Have a look for Old Roombas");
  await page.click(button);
  await page.pass(35_000);
  assert.match(page.text("hunt-status"), /switch must be on or off/);
  now = { ...last, callsLeft: 750 };
  await page.pass(35_000);
  assert.match(page.text("hunt-status"), /^Looked for robot parts/);
  page.replies["POST /api/deals/scan"] = () => ((now = look({ startedAt: "2026-12-14T08:04:59.000Z", running: true, finishedAt: null, listings: [], count: 0 })), replied(409, { error: "The last look is still going" }));
  await page.click("hunt-go");
  assert.equal(page.text("hunt-go"), "Looking...");
  now = look({ startedAt: "2026-12-14T08:04:59.000Z" });
  await page.pass(huntEveryMs);
  assert.match(page.text("hunt-status"), /^Looked for robot parts/);
});

test("a slow start can't be sent twice, and one that never answers gives the button back", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": listed, "GET /api/deals/scan": last, "POST /api/deals/scan": (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, no) => signal.addEventListener("abort", () => no(new TypeError("fetch failed")))) } });
  await page.open("deals");
  await page.click("hunt-go");
  await page.pass(cardWaitMs - 1_000);
  assert.deepEqual([page.text("hunt-status"), page.byId("hunt-go").disabled], ["Starting...", true]);
  await page.click("hunt-go");
  await page.open("deals/searches");
  await page.click(page.byId("deals-searches").querySelectorAll("button").find((/** @type {any} */ found) => found.getAttribute("aria-label") === "Have a look for Old Roombas"));
  assert.equal(page.asked("/api/deals/scan", "POST"), 1);
  await page.pass(2_000);
  assert.deepEqual([page.text("hunt-status"), page.byId("hunt-go").disabled], [`Couldn't reach the API. ${huntWords(last)}`, false]);
});

test("asking while a look is already going follows that one", async () => {
  /** @type {unknown} */
  let now = last;
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": listed, "GET /api/deals/scan": () => now, "POST /api/deals/scan": () => ((now = look({ asked: "phones", startedAt: "2026-12-14T08:04:59.000Z", running: true, finishedAt: null, listings: [], count: 0 })), replied(409, { error: "The last look is still going" })) } });
  await page.open("deals");
  await page.click("hunt-go");
  assert.deepEqual([page.text("hunt-go"), page.byId("hunt-go").disabled], ["Looking...", true]);
  assert.match(page.text("hunt-status"), /^Looking for phones/);
});

test("a list of searches that couldn't be read is never taken for an empty one, and it's read again soon", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": () => replied(500, { error: "busy" }), "/api/deals/scan": { callsLeft: 750, scan: null } } });
  await page.open("deals");
  assert.doesNotMatch(page.text("hunt-status"), /no searches for electronics/);
  page.replies["/api/deals/searches"] = listed;
  await page.pass(35_000);
  assert.deepEqual([page.text("hunt-for"), page.byId("hunt-go").disabled], ["Look for: Robot parts", false]);
});

test("logging out while a look is starting leaves nothing running", async () => {
  let answer = (/** @type {unknown} */ _reply) => {};
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": listed, "GET /api/deals/scan": last, "POST /api/deals/scan": () => new Promise((done) => (answer = done)), "/api/auth/logout": { ok: true } } });
  await page.open("deals");
  await page.click("hunt-go");
  await page.click("logout");
  answer(replied(202, look({ running: true, finishedAt: null, listings: [] })));
  await page.settle();
  assert.equal(page.text("hunt-go"), "Have a look");
  page.forget();
  await page.pass(10 * huntEveryMs);
  assert.equal(page.asked("/api/deals/scan"), 0);
});

test("with no electronics in his list it says how to add them, and still looks for PC parts", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/scan": { callsLeft: 750, scan: null } } });
  await page.open("deals");
  assert.ok(page.text("hunt-status").startsWith(huntNoneWords));
  assert.equal(page.text("hunt-for"), "Look for: Whole PCs");
  const none = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": [], "/api/deals/scan": { callsLeft: 750, scan: null } } });
  await none.open("deals");
  assert.deepEqual([none.shown("hunt-for"), none.byId("hunt-go").disabled], [false, true]);
});

test("one search can be looked at from Searches, switched on or off, and what it finds is under Hunt", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/searches": listed, "POST /api/deals/scan": () => replied(202, look({ asked: "Old Roombas" })) } });
  await page.open("deals/searches");
  assert.match(page.text("deals-searches"), /Switched off: 4 searches, looked at when you ask\s*Robot parts: 2 searches.*Old phones: 1 searchCracked.*Other electronics: 1 searchOdd/);
  assert.match(page.text("deals-searches"), /Old Roombas\. Worth it for: two <b>wheels<\/b>\./);
  const button = (/** @type {string} */ name) => page.byId("deals-searches").querySelectorAll("button").find((/** @type {any} */ found) => found.getAttribute("aria-label") === `Have a look for ${name}`);
  assert.ok(button("DDR4 RAM"));
  await page.click(button("Old Roombas"));
  assert.deepEqual(page.asks.filter((ask) => ask.method === "POST").map((ask) => [ask.path, ask.body]), [["/api/deals/scan", { searches: ["roombas"] }]]);
  assert.equal(page.shown("deals-hunt"), true);
  assert.match(page.text("hunt-status"), /^Looked for Old Roombas/);
});
