// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bestDeals, checkedWords, listingAddress, listingView, longestSellerWords, partTypeName, partTypes, searchesTitle, sellerFacts, typesFound, unreadList, wholeAndNewestFirst } from "./deals-list.js";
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

test("why a search is worth it is on its listings' sheet, in Searches and on the prices card, as text", async () => {
  const why = "two wheels & a <b>laser</b>";
  assert.equal(listingView({ search: "RAM", source: "ebay", listing, why }).facts[0], `Worth it for: ${why}`);
  const replies = pageReplies();
  const [first] = /** @type {any} */ (replies["/api/deals/matches"]);
  const [search] = /** @type {any} */ (replies["/api/deals/searches"]);
  const page = await openPage({ features: { deals: true }, replies: { ...replies, "/api/deals/matches": [{ ...first, why }], "/api/deals/searches": [{ ...search, why }] } });
  await page.open("deals/type");
  await page.click(page.byId("deals-list").querySelector("button"));
  assert.match(page.text("deal-facts"), /^Worth it for: two wheels & a <b>laser<\/b>/);
  await page.open("deals/searches");
  assert.match(page.byId("deals-searches").textContent, /Worth it for: two wheels & a <b>laser<\/b>\./);
});

test("the best are those under their guide price, great ones first and then the furthest under, ten at most", () => {
  const groups = [group("a", "ram", [{ title: "x", underGuide: 10 }, { title: "over", underGuide: -3 }, { title: "none", underGuide: null }]), group("b", "cpu", [{ title: "great", underGuide: 5, great: true }, { title: "far", underGuide: 40 }])];
  assert.deepEqual(bestDeals(groups).map((one) => one.listing.title), ["great", "far", "x"]);
  assert.equal(bestDeals([group("a", "ram", Array(20).fill({ underGuide: 1 }))]).length, 10);
  assert.deepEqual(bestDeals([]), []);
});

test("a listing with no postage says it's probably collection only and where from, and one worked out at the checkout says that", () => {
  const view = (/** @type {Record<string, unknown>} */ more) => listingView({ search: "RAM", source: "ebay", listing: { ...listing, postage: null, cautions: ["postage isn't shown, which usually means collection only", "no returns"], ...more } });
  const collect = view({ postageMissing: "collection", city: "Sometown", postcode: "ZZ9" });
  assert.equal(collect.sub, "RAM · probably collection only · Used");
  assert.equal(collect.facts[0], "£38.00, with no postage shown, so probably collection only from Sometown, ZZ9");
  assert.deepEqual(collect.facts.filter((fact) => fact.startsWith("Check")), ["Check: no returns"], "said once, not twice");
  assert.equal(view({ postageMissing: "collection", city: null }).facts[0], "£38.00, with no postage shown, so probably collection only");
  assert.deepEqual([view({ postageMissing: "calculated" }).sub, view({ postageMissing: "calculated" }).facts[0]], ["RAM · postage at the checkout · Used", "£38.00, and postage depends on where you live, so eBay works it out at the checkout"]);
});

test("what looks like a spare part says so instead of how cheap it is, and eBay's own summary is shown", () => {
  const spare = listingView({ search: "Roombas", source: "ebay", listing: { ...listing, spare: true, great: true, summary: "Used, front is scratched" } });
  assert.deepEqual(spare.pill, { text: "Spare part?", great: false, quiet: true });
  assert.ok(spare.facts.includes("eBay's summary: Used, front is scratched"));
});

test("electronics under By type come whole and newest first across their searches, never a cheap spare part first", () => {
  const groups = [group("a", "electronics", [{ title: "brush", underGuide: 95, spare: true, listedAt: "2026-12-14T07:00:00.000Z" }, { title: "old robot", underGuide: 5, listedAt: "2026-12-10T07:00:00.000Z" }]), group("b", "electronics", [{ title: "dear robot", underGuide: -40, listedAt: "2026-12-14T07:30:00.000Z" }, { title: "new robot", underGuide: 0, listedAt: "2026-12-13T07:00:00.000Z" }])];
  assert.deepEqual(typesFound(groups)[0].read.map((one) => one.listing.title), ["new robot", "old robot", "dear robot", "brush"]);
  assert.ok(wholeAndNewestFirst({ search: "", source: "ebay", listing: { ...listing, listedAt: null } }, { search: "", source: "ebay", listing: { ...listing, listedAt: "2026-12-14T07:00:00.000Z" } }) > 0, "one with no date comes after one with");
});

test("the seller's own words about a listing are read when it's opened: its condition, whether it's collection only, and what they wrote", async () => {
  assert.deepEqual(sellerFacts({ full: { conditionNote: " front is scratched ", collection: "only", inStock: false, description: "No keyboard." } }), ["The seller on its condition: front is scratched", "Collection only", "Sold out", "The seller wrote: No keyboard."]);
  assert.deepEqual([sellerFacts({ full: { conditionNote: null, collection: null, inStock: null, description: null } }), sellerFacts({}), sellerFacts(null), sellerFacts({ full: null })], [[], null, null, null]);
  assert.equal(sellerFacts({ full: { description: "a".repeat(longestSellerWords + 50) } })?.[0].length, "The seller wrote: ".length + longestSellerWords + 1);
  const replies = pageReplies();
  const [first] = /** @type {any} */ (replies["/api/deals/matches"]);
  const two = first.listings.slice(0, 2).map((/** @type {any} */ one, /** @type {number} */ at) => ({ ...one, id: `10000000000${at}` }));
  const page = await openPage({ features: { deals: true }, replies: { ...replies, "/api/deals/matches": [{ ...first, listings: two }], "/api/deals/listing/100000000000": { full: { conditionNote: "<i>front</i> is scratched", collection: "offered", description: "Bring a van." } }, "/api/deals/listing/100000000001": () => replied(410, { error: "Couldn't read the listing: eBay says that listing has gone" }) } });
  await page.open("deals/type");
  assert.equal(page.asks.filter((one) => one.path.startsWith("/api/deals/listing")).length, 0, "nothing is read until one's opened, since each costs an eBay call");
  const rows = () => page.byId("deals-list").querySelectorAll("button");
  await page.click(rows()[0]);
  await page.settle();
  assert.match(page.text("deal-facts"), /The seller on its condition: <i>front<\/i> is scratched.*Can be collected or posted.*The seller wrote: Bring a van\./);
  assert.equal(page.shown("deal-more"), false);
  await page.click(page.byId("deal-sheet").querySelector(".sheet-close"));
  await page.click(rows()[1]);
  await page.settle();
  assert.equal(page.text("deal-more"), "Couldn't read what the seller wrote: Couldn't read the listing: eBay says that listing has gone.");
  assert.doesNotMatch(page.text("deal-facts"), /scratched/);
});

test("electronics never take a place in Best now, and have a type of their own at the top of By type", () => {
  const groups = [group("servos", "electronics", [{ title: "servo", underGuide: 90, great: true }]), group("a", "ram", [{ title: "x", underGuide: 10 }])];
  assert.deepEqual(bestDeals(groups).map((one) => one.listing.title), ["x"]);
  assert.deepEqual(typesFound(groups).map((type) => type.name), ["Electronics", "RAM"]);
});

test("every group a search can be in has a name on the page", () => {
  const listed = /export const groups = (\[.*?\]) as const;/.exec(readFileSync(new URL("../api/src/modules/deals/searches.ts", import.meta.url), "utf8"))?.[1] ?? "[]";
  const named = partTypes.map(([id]) => id).sort();
  assert.ok(named.includes("electronics"));
  assert.deepEqual(named, JSON.parse(listed).sort());
});

test("the part types are only those with something found, in the page's own order, each with the hub's own count", () => {
  const groups = [group("odd", "gadget", [{}]), group("one", "ram", [{ title: "a", underGuide: 1 }], 23), group("two", "ram", [{ title: "b", underGuide: 9 }]), group("empty", "storage", []), group("bare", null, [{}]), group("pc", "whole pc", [{}])];
  assert.deepEqual(typesFound(groups).map((type) => [type.id, type.name, type.count, type.read.map((one) => one.listing.title)]), [["whole pc", "Whole PCs", 1, ["2x16GB"]], ["ram", "RAM", 24, ["b", "a"]], ["gadget", "gadget", 1, ["2x16GB"]], ["", "No part type", 1, ["2x16GB"]]]);
  assert.equal(partTypeName("ups"), "UPS");
});

test("Deals is five views with Hunt first, Worth it only while the watcher's page is on, and the two buttons at the top only while Deals is", async () => {
  const of = async (/** @type {Record<string, boolean>} */ features) => {
    const page = await openPage({ features, replies: pageReplies() });
    await page.open("deals");
    return { page, names: page.shown("segments-deals") ? page.byId("segments-deals").children.map((/** @type {any} */ one) => one.textContent) : [] };
  };
  assert.deepEqual((await of({ deals: true })).names, ["Hunt", "Best", "Types", "Searches"]);
  assert.deepEqual((await of({ deals: true, dealsPage: true })).names, ["Hunt", "Best", "Types", "Searches", "Worth"]);
  const worth = await of({ dealsPage: true });
  assert.deepEqual([worth.names, worth.page.shown("deals-worth"), worth.page.shown("check-deals"), worth.page.shown("deals-why")], [[], true, false, false]);
  const { page } = await of({ deals: true });
  assert.deepEqual([page.shown("check-deals"), page.shown("deals-why")], [true, true]);
  page.forget();
  await page.open("deals/searches");
  await page.open("deals/type");
  await page.open("deals/best");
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

test("when the searches were last checked is hours and minutes, with the day only when it isn't today", async () => {
  const now = Date.parse("2026-12-14T09:00:00.000Z");
  assert.equal(checkedWords("2026-12-14T08:01:00.000Z", now), "at 08:01");
  assert.equal(checkedWords("2026-12-13T23:59:30.000Z", now), "on Sun 13 Dec at 23:59");
  assert.equal(checkedWords("2026-07-13T23:30:00.000Z", Date.parse("2026-07-14T09:00:00.000Z")), "at 00:30", "today is London's");
  const page = await openPage({ features: { deals: true }, replies: pageReplies() });
  await page.open("deals/searches");
  assert.match(page.text("deals-summary"), /^Last checked (on \w{3} \d+ \w+ )?at \d\d:\d\d\. Today:/);
});

test("a great deal is in the same green as any other good one, never the warning colour", async () => {
  const replies = pageReplies();
  const [first] = /** @type {any} */ (replies["/api/deals/matches"]);
  const page = await openPage({ features: { deals: true }, replies: { ...replies, "/api/deals/matches": [{ ...first, listings: [{ ...first.listings[0], underGuide: 30, great: true, spare: false }] }] } });
  await page.open("deals/type");
  const pill = page.byId("deals-list").querySelector(".pill");
  assert.deepEqual([pill.textContent, pill.className], ["Great deal", "pill"]);
});
