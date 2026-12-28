// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bestDeals, listingAddress, listingView, partTypeName, searchesTitle, typesFound, unreadList } from "./deals-list.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const listing = { title: "2x16GB", price: 3800, postage: 320, total: 4120, condition: "Used", buying: ["FIXED_PRICE"], url: "https://www.ebay.co.uk/itm/1", endsAt: null, sellerType: /** @type {const} */ ("private"), underGuide: 24, perUnit: { unit: "GB", amount: 32, pence: 128 }, detailsMatch: true, great: false, cautions: ["no returns"] };
const group = (/** @type {string} */ id, /** @type {string | null} */ type, /** @type {Record<string, unknown>[]} */ listings, count = listings.length) => ({ id, name: `${id} search`, group: type, source: "ebay", checkedAt: "2026-12-14T08:00:00.000Z", count, listings: listings.map((more) => ({ ...listing, ...more })) });

test("a listing's row and its sheet say what the hub said about it, and only a link the hub knows is a link", () => {
  const view = listingView({ search: "RAM", source: "ebay", listing });
  assert.deepEqual([view.title, view.sub, view.price, view.pill], ["2x16GB", "RAM · + £3.20 postage · Used", "£38.00", { text: "24% under", great: false }]);
  assert.deepEqual(view.facts, ["£38.00 + £3.20 postage = £41.20", "Used", "Private seller", "24% under guide", "About £1.28 per GB", "The item details match", "Check: no returns", "Found by the RAM search on eBay"]);
  assert.equal(view.link, "https://www.ebay.co.uk/itm/1");
  const other = listingView({ search: "RAM", source: "hotukdeals", listing: { ...listing, postage: null, condition: null, buying: ["AUCTION"], sellerType: null, underGuide: -5, perUnit: null, detailsMatch: null, great: true, cautions: [], url: "javascript:alert(1)" } });
  assert.deepEqual([other.sub, other.pill, other.link], ["RAM · postage not shown · auction", { text: "Great deal", great: true }, null]);
  assert.deepEqual(other.facts, ["£38.00, postage not shown", "Auction", "5% over guide", "Found by the RAM search on hotukdeals"]);
  assert.equal(listingView({ search: "RAM", source: "ebay", listing: { ...listing, postage: 0, underGuide: null } }).facts[0], "£38.00, free postage");
  for (const bad of ["http://www.ebay.co.uk/itm/1", "https://www.ebay.co.uk.example.com/itm/1", "https://example.com/", ""]) assert.equal(listingAddress(bad), null, bad);
});

test("the best are those under their guide price, great ones first and then the furthest under, ten at most", () => {
  const groups = [group("a", "ram", [{ title: "x", underGuide: 10 }, { title: "over", underGuide: -3 }, { title: "none", underGuide: null }]), group("b", "cpu", [{ title: "great", underGuide: 5, great: true }, { title: "far", underGuide: 40 }])];
  assert.deepEqual(bestDeals(groups).map((one) => one.listing.title), ["great", "far", "x"]);
  assert.equal(bestDeals([group("a", "ram", Array(20).fill({ underGuide: 1 }))]).length, 10);
  assert.deepEqual(bestDeals([]), []);
});

test("the part types are only those with something found, in the page's own order, each with the hub's own count", () => {
  const groups = [group("odd", "gadget", [{}]), group("one", "ram", [{ title: "a", underGuide: 1 }], 23), group("two", "ram", [{ title: "b", underGuide: 9 }]), group("empty", "storage", []), group("bare", null, [{}]), group("pc", "whole pc", [{}])];
  assert.deepEqual(typesFound(groups).map((type) => [type.id, type.name, type.count, type.read.map((one) => one.listing.title)]), [["whole pc", "Whole PCs", 1, ["2x16GB"]], ["ram", "RAM", 24, ["b", "a"]], ["gadget", "gadget", 1, ["2x16GB"]], ["", "No part type", 1, ["2x16GB"]]]);
  assert.equal(partTypeName("ups"), "UPS");
});

test("Deals is four views, Worth it only while the watcher's page is on, and the two buttons at the top only while Deals is", async () => {
  const of = async (/** @type {Record<string, boolean>} */ features) => {
    const page = await openPage({ features, replies: pageReplies() });
    await page.open("deals");
    return { page, names: page.shown("segments-deals") ? page.byId("segments-deals").children.map((/** @type {any} */ one) => one.textContent) : [] };
  };
  assert.deepEqual((await of({ deals: true })).names, ["Best now", "By type", "Searches"]);
  assert.deepEqual((await of({ deals: true, dealsPage: true })).names, ["Best now", "By type", "Searches", "Worth it"]);
  const worth = await of({ dealsPage: true });
  assert.deepEqual([worth.names, worth.page.shown("deals-worth"), worth.page.shown("check-deals"), worth.page.shown("deals-why")], [[], true, false, false]);
  const { page } = await of({ deals: true });
  assert.deepEqual([page.shown("check-deals"), page.shown("deals-why")], [true, true]);
  page.forget();
  await page.open("deals/searches");
  await page.open("deals/type");
  assert.equal(page.asks.filter((one) => one.path.startsWith("/api/deals")).length, 0, "the three views share one read");
});

test("By type shows one type's first four and See all with how many there are, and the dropdown offers only the types the reply has", async () => {
  const page = await openPage({ features: { deals: true }, replies: pageReplies() });
  await page.open("deals/type");
  assert.equal(page.text("deals-type"), "Part type: Whole PCs");
  assert.equal(page.shown("deals-all"), false, "four are all there are");
  await page.click("deals-type");
  const options = page.byId("pick-options").children;
  assert.deepEqual(options.map((/** @type {any} */ one) => one.textContent), ["Whole PCs4", "RAM23"]);
  await page.click(options[1]);
  const rows = () => page.byId("deals-list").children.length;
  const read = /** @type {any} */ (pageReplies()["/api/deals/matches"])[0].listings.length;
  assert.deepEqual([page.text("deals-type"), rows(), page.text("deals-all")], ["Part type: RAM", 4, `See all ${read} listings`]);
  assert.match(page.text("deals-type-note"), /^23 listings/);
  assert.match(page.text("deals-type-note"), /No matches: NVMe SSD\.$/);
  await page.click("deals-all");
  assert.equal(rows(), read);
  await page.pass(301_000);
  assert.deepEqual([page.text("deals-type"), rows()], ["Part type: RAM", read], "a refresh keeps the type and the whole list");
  await page.click("deals-type");
  await page.click(page.byId("pick-options").children[1]);
  await page.pass(5);
  assert.equal(rows(), 4, "choosing a type starts it short again");
  await page.click(page.byId("deals-list").querySelector("button"));
  assert.equal(page.byId("deal-sheet").open, true);
  assert.match(page.byId("deal-open").getAttribute("href"), /^https:\/\/www\.ebay\.co\.uk\/itm\//);
});

test("Why didn't this alert? is a sheet behind the dots, and asks what it asked before", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "/api/deals/explain": () => replied(400, { error: "that isn't an item" }) } });
  await page.open("deals");
  await page.click("deals-why");
  assert.equal(page.byId("explain-sheet").open, true);
  page.byId("explain-item").value = "https://www.ebay.co.uk/itm/1?x=2&y=3";
  page.byId("explain-form").requestSubmit();
  await page.settle();
  assert.deepEqual(page.asks.filter((one) => one.path.includes("explain")).map((one) => [one.method, one.path]), [["GET", "/api/deals/explain?item=https%3A%2F%2Fwww.ebay.co.uk%2Fitm%2F1%3Fx%3D2%26y%3D3"]]);
  assert.equal(page.text("explain-result"), "Couldn't explain it: that isn't an item.");
});

test("Check now checks and says how it went from any view, and a hub it can't read leaves nothing old on the page", async () => {
  const page = await openPage({ features: { deals: true }, replies: { ...pageReplies(), "POST /api/deals/check": { checked: 3, alerts: 1, failed: 1, unsent: false } } });
  await page.open("deals/type");
  await page.click("check-deals");
  assert.equal(page.text("deals-status"), "Checked 3 searches, 1 failed, 1 alert sent.");
  assert.equal(page.byId("check-deals").disabled, false);
  page.replies["/api/deals/matches"] = offline;
  await page.pass(301_000);
  assert.equal(page.text("deals-status"), "Couldn't reach the API.");
  assert.deepEqual([page.byId("deals-list").children.length, page.byId("deals-best").children.length, page.shown("deals-type"), page.text("deals-type-note")], [0, 0, false, ""]);
});

test("Searches names every search the hub left out for being over the most there can be, and says nothing when there's none", async () => {
  const replies = pageReplies();
  const status = /** @type {any} */ (replies["/api/deals/status"]);
  const page = await openPage({ features: { deals: true }, replies: { ...replies, "/api/deals/status": { ...status, leftOut: ["Odd motor", "Spare wheel"] } } });
  await page.open("deals/searches");
  const said = () => page.byId("deals-searches").textContent;
  assert.match(said(), /Left out: 2 searches over the most there can be/);
  assert.match(said(), /Odd motor/);
  assert.match(said(), /Spare wheel/);
  page.replies["/api/deals/status"] = { ...status, leftOut: [] };
  await page.pass(301_000);
  assert.doesNotMatch(said(), /Left out/);
});

test("a search's hidden examples, once looked at, last through a refresh until that search is checked again", async () => {
  const replies = pageReplies();
  const searches = /** @type {any} */ (replies["/api/deals/searches"]);
  const hiding = (/** @type {string} */ lastChecked) => [{ ...searches[0], hidden: { words: 2 }, lastChecked }, ...searches.slice(1)];
  const page = await openPage({ features: { deals: true }, replies: { ...replies, "/api/deals/searches": hiding("2026-12-14T08:01:00.000Z"), [`/api/deals/searches/${searches[0].id}/hidden`]: { hidden: { words: 2 }, examples: { words: ["a broken one", "a lot of 10"] } } } });
  await page.open("deals/searches");
  const row = () => page.byId("deals-searches").querySelectorAll("li").find((/** @type {any} */ one) => one.textContent.startsWith("DDR4 RAM"));
  const button = () => row().querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "What was hidden");
  await page.click(button());
  const said = () => /By words \(2\): a broken one \| a lot of 10/.test(page.byId("deals-searches").textContent);
  assert.equal(said(), true);
  await page.pass(301_000);
  assert.equal(said(), true);
  page.replies["/api/deals/searches"] = hiding("2026-12-14T08:09:00.000Z");
  await page.pass(301_000);
  assert.equal(said(), false);
  assert.equal(button().hasAttribute("hidden"), false);
});

test("searches that couldn't be read are never none switched on", () => {
  assert.equal(searchesTitle(0, false), "Searches: 0 switched on");
  assert.equal(searchesTitle(0, true), "Searches: can't be read just now");
  assert.equal(searchesTitle(4, true), "Searches: 4 switched on", "the ones read before a list broke are still known");
  assert.deepEqual([unreadList([{ code: "deals-source" }]), unreadList([{ code: "deals-list" }]), unreadList([])], [false, true, false]);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /searchSections\(searches \?\? \[\], searches === null \|\| unreadList\(status\.problems\)\)/);
  assert.match(app, /searchesTitle\(on\.length, unread\)/);
});
