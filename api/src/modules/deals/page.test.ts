import assert from "node:assert/strict";
import { test } from "node:test";
import { aiDealPage, dealPage, dealWallPage, unreadList, wallRowsMost, wideSlot } from "./page.js";
import type { Listing } from "./source.js";
import type { DealWatcher, MatchGroup, MatchedListing, SearchStatus } from "./watcher.js";

const now = new Date("2026-11-30T12:00:00Z");

function status(id: string, name: string, extra: Partial<SearchStatus> = {}): SearchStatus {
  return { id, name, group: "ram", kind: null, why: null, on: true, source: "ebay", query: "example", everyMinutes: 30, lastChecked: "2026-11-30T11:55:00.000Z", watchingSince: "2026-11-20T09:00:00.000Z", matches: 2, total: 2, complete: true, problem: null, snoozed: false, snoozedUntil: null, alertsToday: 0, alertsPerDay: null, guidePrice: 10000, hidden: null, options: null, notes: [], callsToday: 0, health: [], ...extra };
}

function listing(id: string, total: number, extra: Partial<MatchedListing> = {}): MatchedListing {
  return { id, title: `Seller title ${id}`, price: total, postage: 0, postageMissing: null, spare: false, total, condition: "Used", buying: ["FIXED_PRICE"], url: `https://www.ebay.co.uk/itm/${id}`, listedAt: null, endsAt: null, firstSeen: null, bids: null, sellerType: "private", sellerPercent: 99, sellerFeedback: 10, topRated: null, country: "GB", city: "Sometown", postcode: "ZZ9***", summary: "summary words", variations: false, option: null, detailsMatch: null, place: 1, underGuide: Math.floor(((10000 - total) * 100) / 10000), great: total <= 8000, perUnit: null, cautions: [], ...extra };
}

function watcher(searches: SearchStatus[], listings: Record<string, MatchedListing[]>): DealWatcher & { kept: number } {
  const fake = {
    kept: 0,
    status: () => ({ lastRun: "2026-11-30T11:57:00.000Z", problems: [] }),
    searches: () => searches,
    matches: (_now: Date, _most?: number, keep?: (listing: Listing) => boolean): MatchGroup[] =>
      Object.entries(listings).map(([id, all]) => {
        const kept = keep === undefined ? all : all.filter((one) => keep(one as unknown as Listing));
        fake.kept += all.length - kept.length;
        return { id, name: id, group: null, kind: null, why: null, source: "ebay", checkedAt: "2026-11-30T11:55:00.000Z", count: kept.length, guidePrice: null, listings: kept };
      }),
  };
  return fake as unknown as DealWatcher & { kept: number };
}

const searches = [
  status("ram", "DDR4 RAM"),
  status("ssd", "NVMe SSD", { guidePrice: 5000 }),
  status("case", "Tower case", { guidePrice: null }),
  status("drive", "8TB drive"),
  status("gpu", "Graphics card", { matches: 0 }),
  status("cpu", "Ryzen CPU", { matches: 3 }),
  status("old", "Off search", { on: false }),
];
const listings = {
  ram: [listing("1", 7900), listing("2", 9000)],
  ssd: [listing("3", 6000, { underGuide: -20, great: false })],
  case: [listing("4", 3000, { underGuide: null, great: false })],
  drive: [listing("5", 9500)],
  gpu: [],
  cpu: [listing("6", 100, { buying: ["AUCTION"], underGuide: null }), listing("7", 2000, { variations: true, option: null })],
};

test("a row says why its search is worth it when I've said, and nothing about it when I haven't", () => {
  const page = dealPage(watcher([status("ram", "DDR4 RAM", { why: "two sticks for the server" }), status("ssd", "NVMe SSD")], {}), {}, now);
  assert.deepEqual(page.rows.map((row) => ["why" in row, row.why]), [[true, "two sticks for the server"], [false, undefined]]);
  assert.equal(aiDealPage(page, false).rows[0].why, "two sticks for the server", "it's my own words, so it's there with eBay's prices off");
});

test("electronics come after everything else on the prices page, however far under they are", () => {
  const page = dealPage(watcher([status("servo", "Servo lots", { group: "electronics", kind: "robot parts" }), ...searches], { ...listings, servo: [listing("9", 1000)] }), {}, now);
  assert.deepEqual([page.rows[0].id, page.rows.at(-1)?.id, page.rows.at(-1)?.verdict], ["ram", "servo", "great"]);
});

test("each switched-on search gets one row: its cheapest known price now, my own normal price, and whether it's worth it", () => {
  const fake = watcher(searches, listings);
  const page = dealPage(fake, { ram: [{ pence: 12000, from: "2026-10-01" }, { pence: 10000, from: "2026-11-20" }] }, now);
  assert.deepEqual(
    page.rows.map((row) => [row.id, row.verdict, row.best, row.guide, row.under]),
    [
      ["ram", "great", 7900, 10000, 21],
      ["drive", "under", 9500, 10000, 5],
      ["ssd", "over", 6000, 5000, -20],
      ["cpu", "check", null, 10000, null],
      ["case", "none", 3000, null, null],
      ["gpu", "empty", null, 10000, null],
    ],
  );
  assert.deepEqual([page.kind, page.at, page.watching, page.worth, page.great, page.prices], ["dealwatch", "2026-11-30T11:57:00.000Z", 6, 2, 1, true]);
  assert.deepEqual(page.rows[0].history, [{ pence: 12000, from: "2026-10-01" }, { pence: 10000, from: "2026-11-20" }]);
  assert.equal(fake.kept, 2, "an auction's bid and a listing whose option isn't known are never the best price");
  assert.deepEqual(page.wide, wideSlot);
});

test("no title, link, seller, town or listing id reaches the page: only search names, prices and my own normal prices", () => {
  const text = JSON.stringify(dealPage(watcher(searches, listings), {}, now));
  for (const words of ["Seller title", "ebay.co.uk", "Sometown", "ZZ9", "summary words", "private", '"1"', "itm"]) assert.ok(!text.includes(words), words);
  for (const row of dealPage(watcher(searches, listings), {}, now).rows) assert.deepEqual(Object.keys(row), ["id", "name", "group", "source", "snoozed", "problem", "checked", "matches", "best", "under", "verdict", "guide", "history"]);
});

test("a search not checked in the last six hours shows nothing now, not an old count", () => {
  const page = dealPage(watcher([status("ram", "DDR4 RAM", { matches: 4 })], {}), {}, now);
  assert.deepEqual(page.rows.map((row) => [row.matches, row.best, row.verdict]), [[null, null, "empty"]]);
});

test("for Claude and Jarvis while DEALS_AI is off, the page keeps names, counts and my own normal prices, and drops every price from eBay", () => {
  const page = dealPage(watcher(searches, listings), {}, now);
  const off = aiDealPage(page, false);
  assert.equal(off.prices, false);
  assert.deepEqual([off.worth, off.great], [0, 0]);
  for (const row of off.rows) {
    assert.deepEqual([row.best, row.under], [null, null]);
    assert.ok(row.verdict === "hidden" || row.verdict === "empty");
  }
  assert.deepEqual(off.rows.map((row) => row.guide), page.rows.map((row) => row.guide));
  assert.equal(aiDealPage(page, true), page);
});

test("the wall's page has nothing at all in guest mode, and caps its rows and each search's history", () => {
  const page = dealPage(watcher(searches, listings), {}, now);
  assert.deepEqual(dealWallPage(page, true), { kind: "dealwatch", guest: true, at: null, watching: 0, worth: 0, great: 0, rows: [], more: 0, wide: wideSlot });
  const many = Array.from({ length: wallRowsMost + 4 }, (_, i) => status(`s${i}`, `Search ${i}`));
  const steps = Array.from({ length: 12 }, (_, i) => ({ pence: 1000 + i, from: `2026-10-${String(i + 1).padStart(2, "0")}` }));
  const wall = dealWallPage(dealPage(watcher(many, {}), { s0: steps }, now), false);
  assert.equal(wall.rows.length, wallRowsMost);
  assert.equal(wall.more, 4);
  assert.deepEqual(wall.rows.find((row) => row.id === "s0")?.history, steps.slice(-6));
});

test("the pasted fixture in hub/wall-dealwatch.test.js is this output", () => {
  const fixtureSearches = [status("ram", "DDR4 RAM"), status("ssd", "NVMe SSD", { group: "storage", guidePrice: 5000 }), status("case", "Tower case", { group: "case", guidePrice: null, source: "hotukdeals" }), status("drive", "8TB drive", { group: "storage", snoozed: true }), status("gpu", "Graphics card", { group: "graphics", matches: 0 })];
  const fixtureListings = { ram: [listing("1", 7900)], ssd: [listing("3", 6000, { underGuide: -20, great: false })], case: [listing("4", 3000, { underGuide: null, great: false })], drive: [listing("5", 9500)], gpu: [] };
  const page = dealWallPage(dealPage(watcher(fixtureSearches, fixtureListings), { ram: [{ pence: 12000, from: "2026-10-01" }, { pence: 10000, from: "2026-11-20" }] }, now), false);
  assert.equal(JSON.stringify(page), '{"kind":"dealwatch","guest":false,"at":"2026-11-30T11:55:00.000Z","watching":5,"worth":2,"great":1,"rows":[{"id":"ram","name":"DDR4 RAM","group":"ram","source":"ebay","snoozed":false,"problem":false,"matches":2,"best":7900,"under":21,"verdict":"great","guide":10000,"history":[{"pence":12000,"from":"2026-10-01"},{"pence":10000,"from":"2026-11-20"}]},{"id":"drive","name":"8TB drive","group":"storage","source":"ebay","snoozed":true,"problem":false,"matches":2,"best":9500,"under":5,"verdict":"under","guide":10000,"history":[]},{"id":"ssd","name":"NVMe SSD","group":"storage","source":"ebay","snoozed":false,"problem":false,"matches":2,"best":6000,"under":-20,"verdict":"over","guide":5000,"history":[]},{"id":"case","name":"Tower case","group":"case","source":"hotukdeals","snoozed":false,"problem":false,"matches":2,"best":3000,"under":null,"verdict":"none","guide":null,"history":[]},{"id":"gpu","name":"Graphics card","group":"graphics","source":"ebay","snoozed":false,"problem":false,"matches":0,"best":null,"under":null,"verdict":"empty","guide":10000,"history":[]}],"more":0,"wide":{"state":"none","why":"No UK deals feed has terms that clearly allow the hub to read it yet, so this part waits for one"}}');
});

test("it says when anything was really last checked, not when the watcher last tried, and whether the list could be read at all", () => {
  const tried = watcher([status("ram", "DDR4 RAM", { lastChecked: "2026-11-30T08:10:00.000Z" }), status("ssd", "NVMe SSD", { lastChecked: "2026-11-30T09:30:00.000Z" }), status("off", "Off", { on: false, lastChecked: "2026-11-30T11:00:00.000Z" })], {});
  const page = dealPage(tried, {}, now);
  assert.deepEqual([page.at, page.checked, page.unread, page.rows.map((row) => row.checked)], ["2026-11-30T11:57:00.000Z", "2026-11-30T09:30:00.000Z", false, ["2026-11-30T08:10:00.000Z", "2026-11-30T09:30:00.000Z"]]);
  const broken = { ...watcher([], {}), status: () => ({ lastRun: "2026-11-30T11:57:00.000Z", problems: [{ code: unreadList, message: "no" }] }) } as unknown as DealWatcher;
  const none = dealPage(broken, {}, now);
  assert.deepEqual([none.unread, none.watching, none.checked, dealWallPage(none, false).unread, dealWallPage(none, true).unread], [true, 0, null, true, undefined]);
});
