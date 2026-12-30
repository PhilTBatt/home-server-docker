// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { ideaFacts, ideaGroups, ideaPrice, ideasFirst, isIdeasReply, starsLostWords } from "./deals-ideas.js";
import { cardWaitMs } from "./kept.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const reply = /** @type {any} */ (pageReplies()["/api/deals/ideas"]);
const [first, saved] = reply.ideas;
const starAsks = (/** @type {any} */ page) => page.asks.filter((/** @type {any} */ ask) => ask.method === "POST").map((/** @type {any} */ ask) => [ask.path, ask.body]);

test("what an idea says: what's inside, what it's good for, that its price is a guess, and any price that was looked up and where", () => {
  assert.deepEqual(ideaFacts(first), [
    { words: "Inside: A small motor and plastic gears in a yellow case, with a wheel that pushes on.", link: null },
    { words: "Good for: The usual first robot: cheap, slow enough, and every guide uses them.", link: null },
    { words: "About £2 to £3 on eBay. That's a guess: nobody checked it.", link: null },
    { words: "£2.60 new at The Pi Hut on 28 December 2026", link: "https://thepihut.com/products/a-motor" },
    { words: "Mind: 3 to 6 V. Never wire one straight to a Pico: it needs a driver board between them.", link: null },
  ]);
  const free = ideaFacts({ ...first, mind: null, price: { low: 0, high: 5, seen: { pounds: 6, where: "used at CeX", url: "https://example.com/uk.webuy.com/", on: "2026-12-28" } } });
  assert.deepEqual(free.slice(2), [{ words: "Free to £5 on eBay. That's a guess: nobody checked it.", link: null }, { words: "£6 used at CeX on 28 December 2026", link: null }], "a link that isn't one of the two shops is only words");
  assert.deepEqual([ideaPrice({ low: 0, high: 5, seen: null }), ideaPrice({ low: 12, high: 25, seen: null })], ["£0-£5", "£12-£25"]);
});

test("saved ones are first, then robot parts, and a kind with none isn't offered", () => {
  assert.deepEqual(ideaGroups(reply.ideas).map((group) => [group.name, group.ideas.length]), [["Saved", 1], ["Robot parts", 10], ["Old phones", 1], ["Tools", 1]]);
  assert.deepEqual(ideaGroups([]), []);
  for (const bad of [null, {}, { ideas: [] }, { damaged: false, ideas: [{}] }, { damaged: false, ideas: [{ ...first, price: null }] }, { damaged: false, ideas: [{ ...first, starred: "yes" }] }]) assert.equal(isIdeasReply(bad), false);
});

test("the ideas are under the look in Hunt, robot parts showing, and one opens with its search on eBay", async () => {
  const page = await openPage({ features: { deals: true }, replies: pageReplies() });
  await page.open("deals");
  assert.equal(page.shown("deals-ideas"), true);
  assert.equal(page.byId("ideas-list").querySelector(".row-sub").classList.contains("two-lines"), true);
  assert.deepEqual([page.text("ideas-for"), page.byId("ideas-list").children.length, page.text("ideas-all")], ["Ideas: Robot parts", ideasFirst, "See all 10 ideas"]);
  await page.click(page.byId("ideas-list").querySelector(".door"));
  assert.deepEqual([page.byId("deal-sheet").open, page.text("deal-title"), page.text("deal-open"), page.byId("deal-open").href], [true, first.name, "Search eBay for it", first.link]);
  assert.equal(page.byId("deal-facts").querySelector("a").href, "https://thepihut.com/products/a-motor");
  assert.equal(page.asks.some((ask) => ask.path.startsWith("/api/deals/listing")), false);
  await page.click(page.byId("deal-sheet").querySelector(".sheet-close"));
  await page.click(page.byId("hunt-list").querySelector("button"));
  assert.equal(page.text("deal-open"), "Open the listing");
  await page.click(page.byId("deal-sheet").querySelector(".sheet-close"));
  await page.click("ideas-for");
  await page.click(page.byId("pick-options").children[0]);
  await page.pass(5);
  assert.deepEqual(page.byId("ideas-list").children.map((/** @type {any} */ row) => row.querySelector(".door-name").textContent), [saved.name]);
});

test("a link that isn't eBay's own search never opens", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/ideas": { damaged: false, ideas: [{ ...first, link: "javascript:alert(1)" }] } } });
  await page.open("deals");
  await page.click(page.byId("ideas-list").querySelector(".door"));
  assert.deepEqual([page.shown("deal-open"), page.shown("deal-no-link")], [false, true]);
});

test("a star saves an idea and takes it off again, and one the hub couldn't keep says so and stays as it was", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "POST /api/deals/ideas/tt-motors/star": { id: "tt-motors", starred: true } } });
  await page.open("deals");
  const star = () => page.byId("ideas-list").querySelector('[data-star="tt-motors"]');
  assert.deepEqual([star().getAttribute("aria-pressed"), star().getAttribute("aria-label")], ["false", `Save ${first.name}`]);
  await page.click(star());
  assert.deepEqual(starAsks(page), [["/api/deals/ideas/tt-motors/star", { on: true }]]);
  assert.deepEqual([star().getAttribute("aria-pressed"), star().getAttribute("aria-label")], ["true", `Take ${first.name} off your saved ideas`]);
  page.replies["POST /api/deals/ideas/tt-motors/star"] = () => replied(500, { error: "The star couldn't be saved" });
  await page.click(star());
  assert.deepEqual([star().getAttribute("aria-pressed"), page.text("ideas-note")], ["true", "Couldn't take it off: The star couldn't be saved."]);
  page.replies["POST /api/deals/ideas/tt-motors/star"] = offline;
  await page.click(star());
  assert.equal(page.text("ideas-note"), "Couldn't reach the API.");
});

test("two stars tapped one after the other are both kept, one that never answers gives up, and a list read meanwhile doesn't undo one", async () => {
  /** @type {((value: unknown) => void)[]} */
  const waiting = [];
  const slow = (/** @type {any} */ ask) => (ask.path.includes("robot-bit-2") ? new Promise(() => {}) : new Promise((done) => waiting.push(() => done({ starred: true }))));
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "POST /api/deals/ideas/tt-motors/star": slow, "POST /api/deals/ideas/robot-bit-0/star": slow, "POST /api/deals/ideas/robot-bit-2/star": (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, no) => signal.addEventListener("abort", () => no(new TypeError("fetch failed")))) } });
  await page.open("deals");
  await page.click("ideas-all");
  const star = (/** @type {string} */ id) => page.byId("ideas-list").querySelector(`[data-star="${id}"]`);
  for (const id of ["tt-motors", "robot-bit-0", "tt-motors", "robot-bit-2"]) await page.click(star(id));
  assert.equal(starAsks(page).length, 3, "the same star isn't sent twice while it's on its way");
  for (const done of waiting) done(undefined);
  await page.settle();
  assert.deepEqual(["tt-motors", "robot-bit-0"].map((id) => star(id).getAttribute("aria-pressed")), ["true", "true"]);
  await page.pass(cardWaitMs + 100);
  assert.deepEqual([star("robot-bit-2").getAttribute("aria-pressed"), page.text("ideas-note")], ["false", "Couldn't reach the API."]);
});

test("with a damaged file of stars the ideas still show, with no stars to tap and why", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/ideas": { ...reply, damaged: true, ideas: reply.ideas.map((/** @type {any} */ idea) => ({ ...idea, starred: false })) } } });
  await page.open("deals");
  assert.deepEqual([page.byId("ideas-list").children.length, page.byId("ideas-list").querySelectorAll("[data-star]").length, page.text("ideas-note")], [ideasFirst, 0, starsLostWords]);
});
