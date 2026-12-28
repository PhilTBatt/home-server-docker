import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { lookingPlace } from "./looking.js";
import { alwaysExcluded, hasPhrase, ruleChecks, whyNot } from "./match.js";
import { avoidLists, conditionIds, electronicsKinds, maxSearches, readSearches, type Search } from "./searches.js";
import type { Listing } from "./source.js";
import { queryTerms } from "./watcher.js";

type More = { price?: number; postage?: number | null; condition?: string; auction?: boolean; country?: string };
type Entry = string | [string, More];
type Titles = Record<string, { good: Entry[]; bad: Entry[] }>;

const folder = new URL("../../../src/modules/deals/", import.meta.url);
const now = new Date("2026-12-28T12:00:00Z");
const text = await readFile(new URL("scrap.example.json", folder), "utf8");
const titles = JSON.parse(await readFile(new URL("scrap.titles.json", folder), "utf8")) as Titles;
const searches = readSearches(text, ["ebay"]).searches;
const byId = new Map(searches.map((search) => [search.id, search]));

function made(search: Search, entry: Entry): Listing {
  const [title, more] = typeof entry === "string" ? [entry, {} as More] : entry;
  const top = Math.min(search.maxWithPostage ?? Infinity, search.maxPrice ?? Infinity);
  const usual = Math.max(search.minPrice ?? 0, Math.min(search.guidePrice ?? 1000, top - 400));
  const condition = more.condition ?? (search.conditions.length === 0 || search.conditions.includes("used") ? "used" : search.conditions[0]);
  return { id: "1", title, price: more.price === undefined ? usual : Math.round(more.price * 100), postage: more.postage === undefined ? 399 : more.postage === null ? null : Math.round(more.postage * 100), condition, conditionId: conditionIds[condition as keyof typeof conditionIds], buying: more.auction === true ? ["AUCTION"] : ["FIXED_PRICE"], country: more.country ?? "GB", listedAt: null, endsAt: null, bids: null, sellerPercent: 99, sellerFeedback: 50, url: "", ref: null, sellerType: "private", topRated: null, postageType: null, city: null, postcode: null, summary: null, variations: false, detailsMatch: null };
}

const shows = (id: string, title: string): boolean => {
  const search = byId.get(id);
  assert.ok(search !== undefined, id);
  return whyNot(search, made(search, title), now) === null;
};

const comesBack = (id: string, title: string): boolean => queryTerms(byId.get(id)?.query ?? "").every((choices) => choices.some((word) => hasPhrase(title, word))) && shows(id, title);

test("every ready-made electronics search is off, says what kind it is, why it's worth it and what's a fair price, and most are robot parts, which come first", () => {
  for (const search of searches) {
    assert.deepEqual([search.on, search.group, search.kind !== null, search.why !== null, search.guidePrice !== null, search.maxWithPostage !== null || search.maxPrice !== null], [false, "electronics", true, true, true, true], search.id);
    const top = search.maxWithPostage ?? search.maxPrice ?? 0;
    assert.ok((search.guidePrice ?? 0) <= top && (search.minPrice ?? 0) < (search.guidePrice ?? 0), `${search.id}'s prices are in order`);
  }
  assert.ok(searches.filter((search) => search.kind === "robot parts").length > searches.length / 2);
  const places = searches.map((search) => electronicsKinds.indexOf(search.kind ?? "tools"));
  assert.deepEqual(places, [...places].sort((a, b) => a - b));
});

test("they fit beside the example and the whole catalogue, with no id twice", async () => {
  const ids = [...searches.map((search) => search.id)];
  for (const file of ["searches.example.json", "catalogue.example.json"]) ids.push(...readSearches(await readFile(new URL(file, folder), "utf8"), ["ebay", "hotukdeals"]).searches.map((search) => search.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length < maxSearches - 50, `${ids.length}, with room for his own`);
});

for (const search of searches) {
  test(`${search.id} shows at least 40 made-up listings he'd want and hides at least 40 he wouldn't, most by their title`, () => {
    const { good, bad } = titles[search.id] ?? { good: [], bad: [] };
    assert.ok(good.length >= 40 && bad.length >= 40, `${good.length} good and ${bad.length} bad`);
    const terms = queryTerms(search.query);
    const all = [...good, ...bad].map((entry) => (typeof entry === "string" ? entry : entry[0]));
    assert.equal(new Set(all.map((title) => title.toLowerCase())).size, all.length, "no title twice");
    for (const title of all) {
      assert.ok(title.length <= 80, `eBay's titles are 80 characters at most: ${title}`);
      assert.ok(terms.every((choices) => choices.some((word) => hasPhrase(title, word))), `eBay wouldn't send this one for the query: ${title}`);
    }
    for (const entry of good) {
      const listing = made(search, entry);
      assert.deepEqual(ruleChecks(search, listing, now).map((check) => check.text), [], `hides a good one: ${listing.title}`);
    }
    const hidden = bad.map((entry) => whyNot(search, made(search, entry), now));
    assert.deepEqual(bad.filter((_, at) => hidden[at] === null), [], "junk that gets through");
    assert.ok(hidden.filter((why) => why === "words" || why === "avoid").length >= 36);
    for (const word of search.exclude) assert.ok(bad.some((entry) => hasPhrase(typeof entry === "string" ? entry : entry[0], word)), `nothing shows what "${word}" is for`);
    for (const must of search.mustInclude) for (const word of [...search.exclude, ...search.avoid.flatMap((name) => avoidLists[name])]) assert.equal(alwaysExcluded(must, word), false, `"${word}" hides everything with "${must}"`);
  });
}

test("what looking by hand taught stays true: whole robots with their dock or charger show, and their loose parts don't", () => {
  for (const title of ["iRobot Roomba 620 with dock and charger", "Roomba 650 robot vacuum, charger included, spares or repair", "iRobot Roomba 630 and docking station, needs battery"]) assert.ok(shows("roomba-500-600", title), title);
  for (const title of ["iRobot Roomba 620 virtual wall", "Roomba 620 dock only", "Roomba 650 charger only", "Roomba 650 wheel module", "iRobot Roomba 630 speaker", "Roomba 620 bumper", "Virtual wall lighthouse for Roomba 650"]) assert.equal(shows("roomba-500-600", title), false, title);
  for (const id of ["roomba-500-600", "roomba-700-800", "roomba-faulty-any", "neato-botvac", "neato-xv", "robot-vacuum-faulty", "eufy-ilife-robots", "roborock-xiaomi-robots"]) {
    const search = byId.get(id);
    assert.ok((search?.minPrice ?? 0) >= 1000 && search?.conditions.join() === "used,for parts", id);
    for (const word of ["dock", "charger"]) assert.equal(search?.exclude.includes(word), false, `${id} never leaves out ${word}`);
  }
});

test("the words that found the wrong thing never stand alone, and there isn't a Kindle in it", () => {
  const queries = searches.map((search) => search.query.toLowerCase());
  for (const alone of ["fs90r", "omni wheel", "wii motion plus", "sphero", "rovio", "anki cozmo", "soldering"]) assert.equal(queries.includes(alone), false, alone);
  for (const [id, junk] of [["continuous-servos", "Stihl FS90R strimmer head and spool"], ["omni-wheels", "Kids toy car with omni wheels robot"], ["wii-motion-plus", "Red Steel 2 game for Wii, needs Motion Plus"], ["sphero-robots", "Sphero ball padlock"], ["wowwee-rovio", "Angry Birds Rovio plush robot"], ["usb-soldering-irons", "Weller 50V soldering iron, needs its own power station"]] as const) assert.equal(comesBack(id, junk), false, junk);
  assert.ok(comesBack("continuous-servos", "FS90R continuous rotation servo for robot") && comesBack("omni-wheels", "Omni wheel 58mm robot VEX x4"));
  const wanted = searches.flatMap((search) => [search.name, search.query, search.why ?? "", ...search.mustInclude]).join(" ");
  assert.doesNotMatch(wanted, /kindle/i);
  for (const search of searches.filter((one) => one.kind === "phones")) assert.equal(shows(search.id, "Job lot 2 Kindles, a Samsung phone and a tablet, cracked but working"), false, search.id);
});

test("whole things aren't taken for spare parts: under one in twenty of the good ones would be put last for it", () => {
  const wrong = searches.flatMap((search) => titles[search.id].good.filter((entry) => lookingPlace(search, made(search, entry)) === 2));
  const all = searches.reduce((sum, search) => sum + titles[search.id].good.length, 0);
  assert.ok(wrong.length < all / 20, `${wrong.length} of ${all}`);
});
