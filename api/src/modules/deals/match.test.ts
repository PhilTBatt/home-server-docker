import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { alwaysExcluded, avoidWord, cautions, chooseOption, guidePercent, hasPhrase, hiddenReasons, isAuctionOnly, isGreat, matches, mostWordsKept, offEbaySign, plainWords, postageMissing, priorityFor, ruleChecks, shortWords, sizeInTitle, standing, titleDoubt, totalPrice, underGuide, unitPrice, whyNot, withOption } from "./match.js";
import { plainText } from "./ebay.js";
import { avoidLists, checkedGroups, groups, readSearches, type Search } from "./searches.js";
import type { Listing, ListingOption } from "./source.js";

const now = new Date("2026-11-18T12:00:00.000Z");

function search(overrides: Record<string, unknown> = {}): Search {
  const text = JSON.stringify({ searches: [{ id: "optiplex", name: "OptiPlex", switch: "on", query: "optiplex 7070 sff", ...overrides }] });
  return readSearches(text, ["ebay"]).searches[0];
}

function listing(overrides: Partial<Listing> = {}): Listing {
  return {
    id: "v1|110000000001|0",
    title: "Dell OptiPlex 7070 SFF i5-9500 16GB RAM 256GB SSD Win 11",
    price: 9500,
    postage: 699,
    condition: "Used",
    conditionId: "3000",
    buying: ["FIXED_PRICE"],
    country: "GB",
    listedAt: "2026-11-18T11:00:00.000Z",
    endsAt: null,
    bids: null,
    sellerPercent: 99.4,
    sellerFeedback: 1234,
    url: "https://www.ebay.co.uk/itm/110000000001",
    ref: null,
    sellerType: null,
    topRated: null,
    postageType: null,
    city: null,
    postcode: null,
    summary: null,
    variations: false,
    detailsMatch: null,
    ...overrides,
  };
}

test("a plain search matches a plain listing", () => {
  assert.equal(matches(search(), listing(), now), true);
});

test("plainWords lowers the case, drops accents and turns everything else into single spaces", () => {
  assert.equal(plainWords("Dell OptiPlex-7070/SFF  (i5)"), " dell optiplex 7070 sff i5 ");
  assert.equal(plainWords("Café CRÈME"), " cafe creme ");
  assert.equal(plainWords("NO RAM/HDD!!"), " no ram hdd ");
  assert.equal(plainWords(""), "  ");
  assert.equal(plainWords("\u{1F525}\u{1F525}"), "  ");
});

test("a number and its unit match with or without a space between them", () => {
  assert.equal(plainWords("RTX3060 12GB, 2x8GB DDR4 3200MHz, RM550W PSU, 1.5TB, 1GbE, 16Gbps"), " rtx3060 12 gb 2x8 gb ddr4 3200 mhz rm550 w psu 1 5 tb 1gbe 16gbps ");
  assert.equal(plainWords("RTX 3060 12 GB, 2 x 8 GB DDR4 3200 MHz, 550 W PSU"), " rtx 3060 12 gb 2 x 8 gb ddr4 3200 mhz 550 w psu ");
  assert.ok(hasPhrase("Gigabyte RTX 3060 Gaming OC 12 GB", "12gb"));
  assert.ok(hasPhrase("Gigabyte RTX 3060 Gaming OC 12GB", "12 gb"));
  assert.ok(hasPhrase("Corsair RM550x 550 W Gold", "550w"));
  assert.ok(hasPhrase("Seagate 4 TB NAS", "4tb"));
  assert.ok(!hasPhrase("Seagate 14 TB NAS", "4tb"));
  assert.ok(!hasPhrase("Model 2012 GB", "12gb"));
  assert.ok(!hasPhrase("PC4 2400 Gbit", "2400gb"));
  assert.ok(hasPhrase("Kit 2 x 16 GB", "16gb"));
  assert.ok(!hasPhrase("16 GBP voucher", "16gb"));
  assert.ok(hasPhrase("Corsair 16GB (2x8 GB) DDR4", "2x8gb"));
  assert.ok(hasPhrase("Corsair 32GB (2x16GB) DDR4", "2x16 gb"));
  assert.ok(hasPhrase("Corsair 550 Watt Bronze", "550"));
  assert.ok(hasPhrase("Corsair 550W Bronze", "550"));
  assert.ok(hasPhrase("Corsair RM850W Gold", "rm850"));
  assert.ok(hasPhrase("Corsair RM850 W Gold", "rm850w"));
  assert.ok(hasPhrase("Crucial 16GB DDR4", "16"));
});

test("a unit word after a model number doesn't stop the number matching", () => {
  assert.ok(hasPhrase("Intel Core i7 8700 W/ Stock Cooler LGA1151", "8700"));
  assert.ok(hasPhrase("HP ProDesk 600 G4 W/ i5-8500 16GB 256GB SSD SFF", "g4"));
  assert.ok(hasPhrase("MSI GeForce RTX 3060 W/ Box Ventus 2X 12GB", "3060"));
  assert.ok(hasPhrase("Dell OptiPlex 7070 i5 W/ 16GB RAM", "i5"));
  assert.ok(hasPhrase("MSI B450 MB + Ryzen 5 3600 bundle", "b450"));
  assert.ok(hasPhrase("Dell Precision 3630 W/ Quadro", "3630"));
  assert.ok(hasPhrase("Corsair Vengeance LPX 16 GB DDR4 3200 MHz", "3200"));
});

test("a phrase matches whole words only, whatever the case or punctuation", () => {
  assert.equal(hasPhrase("Dell OptiPlex 7070 SFF NO RAM/HDD", "no ram"), true);
  assert.equal(hasPhrase("Dell OptiPlex 7070 SFF *FAULTY*", "faulty"), true);
  assert.equal(hasPhrase("Dell OptiPlex 7070 SFF", "SFF"), true);
  assert.equal(hasPhrase("Dell OptiPlex 7070 SFF", "optiplex 7070"), true);
  assert.equal(hasPhrase("Corsair SO-DIMM 2x16GB", "so dimm"), true);
  assert.equal(hasPhrase("Corsair SO-DIMM 2x16GB", "so-dimm"), true);
});

test("a phrase never matches inside a longer word", () => {
  assert.equal(hasPhrase("Aluminium frame for Dell", "ram"), false);
  assert.equal(hasPhrase("Dell OptiPlex 70700", "7070"), false);
  assert.equal(hasPhrase("Dell OptiPlex 17070", "7070"), false);
  assert.equal(hasPhrase("Spare keys", "spares"), false);
  assert.equal(hasPhrase("Programme", "ram"), false);
  assert.equal(hasPhrase("no rambling", "no ram"), false);
});

test("a phrase ending in * matches any word that starts that way", () => {
  assert.equal(hasPhrase("For spares or repairs", "repair*"), true);
  assert.equal(hasPhrase("Needs repairing", "repair*"), true);
  assert.equal(hasPhrase("Repair needed", "repair*"), true);
  assert.equal(hasPhrase("Unrepaired", "repair*"), false);
  assert.equal(hasPhrase("Dell barebones unit", "barebone*"), true);
  assert.equal(hasPhrase("no ramps", "no ram*"), true);
});

test("words must be in the phrase's order and next to each other", () => {
  assert.equal(hasPhrase("RAM not included, no HDD", "no ram"), false);
  assert.equal(hasPhrase("no hdd or ram", "no ram"), false);
});

test("an empty phrase matches nothing", () => {
  assert.equal(hasPhrase("anything at all", ""), false);
  assert.equal(hasPhrase("anything at all", "***"), false);
  assert.equal(hasPhrase("anything at all", " - "), false);
});

test("hidden characters in a title can't hide an excluded word", () => {
  assert.equal(hasPhrase("Dell OptiPlex FAULTY\u00A0unit", "faulty"), true);
  assert.equal(hasPhrase("Dell OptiPlex FÁULTY", "faulty"), true);
  assert.equal(hasPhrase("Dell OptiPlex ＦＡＵＬＴＹ", "faulty"), true);
});

test("any excluded word drops the listing", () => {
  const withExcludes = search({ exclude: ["faulty", "spares", "no ram"] });
  assert.equal(matches(withExcludes, listing(), now), true);
  assert.equal(matches(withExcludes, listing({ title: "Dell OptiPlex 7070 SFF Faulty" }), now), false);
  assert.equal(matches(withExcludes, listing({ title: "Dell OptiPlex 7070 SFF for SPARES" }), now), false);
  assert.equal(matches(withExcludes, listing({ title: "Dell OptiPlex 7070 SFF - No RAM, no SSD" }), now), false);
});

test("every must-include word has to be there", () => {
  const strict = search({ mustInclude: ["7070", "i5"] });
  assert.equal(matches(strict, listing(), now), true);
  assert.equal(matches(strict, listing({ title: "Dell OptiPlex 7060 SFF i5" }), now), false);
  assert.equal(matches(strict, listing({ title: "Dell OptiPlex 7070 SFF i7" }), now), false);
  assert.equal(matches(strict, listing({ title: "Dell OptiPlex 7070 SFF i5-9500" }), now), true);
});

test("the top price is the item's price, and exactly the limit still matches", () => {
  const capped = search({ maxPrice: 95 });
  assert.equal(matches(capped, listing({ price: 9500 }), now), true);
  assert.equal(matches(capped, listing({ price: 9501 }), now), false);
  assert.equal(matches(capped, listing({ price: 9500, postage: 5000 }), now), true);
});

test("the bottom price drops anything cheaper, which is usually parts or a scam", () => {
  const floored = search({ minPrice: 40 });
  assert.equal(matches(floored, listing({ price: 4000 }), now), true);
  assert.equal(matches(floored, listing({ price: 3999 }), now), false);
  assert.equal(matches(floored, listing({ price: 100, postage: 9000 }), now), false);
});

test("the with-postage limit counts the cheapest postage, and unknown postage counts as none", () => {
  const capped = search({ maxWithPostage: 100 });
  assert.equal(matches(capped, listing({ price: 9500, postage: 500 }), now), true);
  assert.equal(matches(capped, listing({ price: 9500, postage: 501 }), now), false);
  assert.equal(matches(capped, listing({ price: 9500, postage: 0 }), now), true);
  assert.equal(matches(capped, listing({ price: 10000, postage: null }), now), true);
  assert.equal(matches(capped, listing({ price: 10001, postage: null }), now), false);
});

test("both price limits apply together", () => {
  const both = search({ maxPrice: 95, maxWithPostage: 100 });
  assert.equal(matches(both, listing({ price: 9500, postage: 500 }), now), true);
  assert.equal(matches(both, listing({ price: 9600, postage: 0 }), now), false);
  assert.equal(matches(both, listing({ price: 9500, postage: 600 }), now), false);
});

test("totalPrice adds known postage only", () => {
  assert.equal(totalPrice(listing({ price: 9500, postage: 699 })), 10199);
  assert.equal(totalPrice(listing({ price: 9500, postage: null })), 9500);
  assert.equal(totalPrice(listing({ price: 9500, postage: 0 })), 9500);
});

test("a listing in the wrong condition is dropped, and one with no condition number is trusted to eBay's filter", () => {
  const usedOnly = search({ conditions: ["used", "seller refurbished"] });
  assert.equal(matches(usedOnly, listing({ conditionId: "3000" }), now), true);
  assert.equal(matches(usedOnly, listing({ conditionId: "2500" }), now), true);
  assert.equal(matches(usedOnly, listing({ conditionId: "7000" }), now), false);
  assert.equal(matches(usedOnly, listing({ conditionId: "1000" }), now), false);
  assert.equal(matches(usedOnly, listing({ conditionId: null }), now), true);
  assert.equal(matches(search(), listing({ conditionId: "7000" }), now), true);
});

test("UK only drops a listing eBay says is abroad", () => {
  assert.equal(matches(search(), listing({ country: "GB" }), now), true);
  assert.equal(matches(search(), listing({ country: "DE" }), now), false);
  assert.equal(matches(search(), listing({ country: "CN" }), now), false);
  assert.equal(matches(search(), listing({ country: null }), now), true);
  assert.equal(matches(search({ ukOnly: false }), listing({ country: "DE" }), now), true);
});

test("a buy-it-now search never matches an auction, and the other way round", () => {
  assert.equal(matches(search(), listing({ buying: ["AUCTION"] }), now), false);
  assert.equal(matches(search(), listing({ buying: ["FIXED_PRICE", "BEST_OFFER"] }), now), true);
  assert.equal(matches(search(), listing({ buying: ["BEST_OFFER"] }), now), false);
  assert.equal(matches(search(), listing({ buying: ["CLASSIFIED_AD"] }), now), false);
  assert.equal(matches(search({ buying: ["auction"] }), listing({ buying: ["FIXED_PRICE"] }), now), false);
  assert.equal(matches(search({ buying: ["auction"] }), listing({ buying: ["AUCTION"] }), now), true);
  assert.equal(matches(search({ buying: ["auction", "buy it now"] }), listing({ buying: ["FIXED_PRICE"] }), now), true);
  assert.equal(matches(search(), listing({ buying: [] }), now), true);
});

test("isAuctionOnly is true only when there's no buy-it-now price", () => {
  assert.equal(isAuctionOnly(listing({ buying: ["AUCTION"] })), true);
  assert.equal(isAuctionOnly(listing({ buying: ["AUCTION", "BEST_OFFER"] })), true);
  assert.equal(isAuctionOnly(listing({ buying: ["AUCTION", "FIXED_PRICE"] })), false);
  assert.equal(isAuctionOnly(listing({ buying: ["FIXED_PRICE"] })), false);
  assert.equal(isAuctionOnly(listing({ buying: [] })), false);
});

test("with endingWithinHours, an auction only matches once it's inside the window", () => {
  const ending = search({ buying: ["auction"], endingWithinHours: 6 });
  const auction = (endsAt: string | null) => listing({ buying: ["AUCTION"], endsAt });
  assert.equal(matches(ending, auction("2026-11-18T18:00:00.000Z"), now), true);
  assert.equal(matches(ending, auction("2026-11-18T12:00:01.000Z"), now), true);
  assert.equal(matches(ending, auction("2026-11-18T18:00:01.000Z"), now), false);
  assert.equal(matches(ending, auction("2026-11-25T12:00:00.000Z"), now), false);
  assert.equal(matches(ending, auction("2026-11-18T12:00:00.000Z"), now), false);
  assert.equal(matches(ending, auction("2026-11-18T11:00:00.000Z"), now), false);
  assert.equal(matches(ending, auction(null), now), false);
  assert.equal(matches(ending, auction("not a date"), now), false);
});

test("the ending window never applies to a buy-it-now listing", () => {
  const ending = search({ buying: ["auction", "buy it now"], endingWithinHours: 6 });
  assert.equal(matches(ending, listing({ buying: ["FIXED_PRICE"], endsAt: "2026-12-18T12:00:00.000Z" }), now), true);
  assert.equal(matches(ending, listing({ buying: ["AUCTION", "FIXED_PRICE"], endsAt: "2026-12-18T12:00:00.000Z" }), now), true);
  assert.equal(matches(ending, listing({ buying: ["AUCTION"], endsAt: "2026-12-18T12:00:00.000Z" }), now), false);
});

test("without endingWithinHours an auction matches whenever it ends", () => {
  assert.equal(matches(search({ buying: ["auction"] }), listing({ buying: ["AUCTION"], endsAt: "2026-12-18T12:00:00.000Z" }), now), true);
  assert.equal(matches(search({ buying: ["auction"] }), listing({ buying: ["AUCTION"], endsAt: null }), now), true);
});

test("a seller below the feedback bar is dropped, and so is one whose feedback is unknown", () => {
  const careful = search({ sellerMinPercent: 98, sellerMinFeedback: 50 });
  assert.equal(matches(careful, listing({ sellerPercent: 98, sellerFeedback: 50 }), now), true);
  assert.equal(matches(careful, listing({ sellerPercent: 97.9, sellerFeedback: 5000 }), now), false);
  assert.equal(matches(careful, listing({ sellerPercent: 100, sellerFeedback: 49 }), now), false);
  assert.equal(matches(careful, listing({ sellerPercent: null, sellerFeedback: 5000 }), now), false);
  assert.equal(matches(careful, listing({ sellerPercent: 100, sellerFeedback: null }), now), false);
  assert.equal(matches(careful, listing({ sellerPercent: 0, sellerFeedback: 0 }), now), false);
});

test("each seller check works on its own, and a 0 bar still needs the number to be known", () => {
  assert.equal(matches(search({ sellerMinPercent: 98 }), listing({ sellerPercent: 99, sellerFeedback: null }), now), true);
  assert.equal(matches(search({ sellerMinFeedback: 10 }), listing({ sellerPercent: null, sellerFeedback: 10 }), now), true);
  assert.equal(matches(search({ sellerMinFeedback: 0 }), listing({ sellerFeedback: 0 }), now), true);
  assert.equal(matches(search({ sellerMinFeedback: 0 }), listing({ sellerFeedback: null }), now), false);
  assert.equal(matches(search(), listing({ sellerPercent: null, sellerFeedback: null }), now), true);
});

test("matching never changes the search or the listing", () => {
  const strict = search({ exclude: ["faulty"], mustInclude: ["7070"], maxPrice: 150, conditions: ["used"] });
  const item = listing();
  const before = JSON.stringify([strict, item]);
  matches(strict, item, now);
  assert.equal(JSON.stringify([strict, item]), before);
});

test("standing says where a listing sits among the current matches by total price", () => {
  const a = listing({ id: "a", price: 9000, postage: 0 });
  const b = listing({ id: "b", price: 8000, postage: 2500 });
  const c = listing({ id: "c", price: 12000, postage: null });
  assert.deepEqual(standing([a, b, c], a), { place: 1, of: 3, other: 10500 });
  assert.deepEqual(standing([a, b, c], b), { place: 2, of: 3, other: 9000 });
  assert.deepEqual(standing([a, b, c], c), { place: 3, of: 3, other: 9000 });
});

test("listings at the same total share the better place", () => {
  const a = listing({ id: "a", price: 9000, postage: 0 });
  const b = listing({ id: "b", price: 8500, postage: 500 });
  assert.deepEqual(standing([a, b], a), { place: 1, of: 2, other: 9000 });
  assert.deepEqual(standing([a, b], b), { place: 1, of: 2, other: 9000 });
});

test("standing says nothing when there's nothing to compare with", () => {
  const a = listing({ id: "a" });
  assert.equal(standing([a], a), null);
  assert.equal(standing([], a), null);
  assert.equal(standing([listing({ id: "b" }), listing({ id: "c" })], a), null);
});

test("a trademark or other symbol stuck to a word can't hide it or glue letters onto it", () => {
  assert.equal(hasPhrase("Dell OptiPlex\u2122 7070 SFF", "optiplex"), true);
  assert.equal(hasPhrase("Dell OptiPlex\u00ae 7070", "optiplex 7070"), true);
  assert.equal(hasPhrase("Dell OptiPlex 7070 Faulty\u2122", "faulty"), true);
  assert.equal(hasPhrase("FAULTY\u00a9\u2120", "faulty"), true);
  assert.equal(plainWords("i5+16GB = \u00a395 \u2605\u2605"), " i5 16 gb 95 ");
  assert.equal(matches(search({ exclude: ["faulty"] }), listing({ title: "Dell OptiPlex 7070 Faulty\u2122" }), now), false);
  assert.equal(matches(search({ mustInclude: ["optiplex"] }), listing({ title: "Dell OptiPlex\u2122 7070" }), now), true);
});

test("a hidden listing says why, and the first rule it breaks is the one named", () => {
  const cases: [Record<string, unknown>, Partial<Listing>, string | null][] = [
    [{}, {}, null],
    [{ maxPrice: 90 }, {}, "price"],
    [{ minPrice: 100 }, {}, "price"],
    [{ maxWithPostage: 100 }, {}, "price"],
    [{ conditions: ["new"] }, {}, "condition"],
    [{}, { country: "DE" }, "place"],
    [{ buying: ["auction"] }, {}, "buying"],
    [{ buying: ["auction"], endingWithinHours: 2 }, { buying: ["AUCTION"], endsAt: "2026-11-19T12:00:00.000Z" }, "ending"],
    [{ sellerMinPercent: 99.5 }, {}, "seller"],
    [{ sellerMinFeedback: 5000 }, {}, "seller"],
    [{ sellerType: "business" }, { sellerType: "private" }, "seller"],
    [{ postageShown: true }, { postage: null }, "postage"],
    [{ mustInclude: ["i7"] }, {}, "words"],
    [{ exclude: ["win 11"] }, {}, "words"],
    [{ avoid: ["faulty"] }, { title: "Dell OptiPlex 7070 SFF spares or repair" }, "avoid"],
    [{ maxPrice: 90, exclude: ["win 11"], avoid: ["faulty"] }, { title: "Dell OptiPlex 7070 faulty Win 11" }, "price"],
    [{ exclude: ["faulty"], avoid: ["faulty"] }, { title: "Dell OptiPlex 7070 faulty" }, "words"],
  ];
  for (const [settings, changes, reason] of cases) {
    assert.equal(whyNot(search(settings), listing(changes), now), reason, JSON.stringify(settings));
    assert.equal(matches(search(settings), listing(changes), now), reason === null);
  }
  for (const [, , reason] of cases) assert.ok(reason === null || (hiddenReasons as readonly string[]).includes(reason));
});

test("a wanted seller type hides the other type but not a seller eBay didn't label", () => {
  assert.equal(matches(search({ sellerType: "business" }), listing({ sellerType: "business" }), now), true);
  assert.equal(matches(search({ sellerType: "business" }), listing({ sellerType: null }), now), true);
  assert.equal(matches(search({ sellerType: "private" }), listing({ sellerType: "business" }), now), false);
  assert.equal(matches(search(), listing({ sellerType: "private" }), now), true);
});

test("postageShown hides only listings with no postage price", () => {
  assert.equal(matches(search({ postageShown: true }), listing({ postage: 0 }), now), true);
  assert.equal(matches(search({ postageShown: true }), listing({ postage: 699 }), now), true);
  assert.equal(matches(search({ postageShown: true }), listing({ postage: null }), now), false);
  assert.equal(matches(search(), listing({ postage: null }), now), true);
});

test("each avoid list hides the listings it's named for and leaves a clean one alone", () => {
  const clean = "Dell OptiPlex 7070 SFF i5-9500 16GB RAM 256GB SSD Win 11";
  const caught: Record<string, string[]> = {
    "faulty": ["OptiPlex 7070 SFF FAULTY", "OptiPlex 7070 for parts", "OptiPlex 7070 not working", "OptiPlex 7070 SFF untested", "OptiPlex 7070 BIOS locked", "OptiPlex 7070 needs repairs", "OptiPlex 7070 spares or repair"],
    "incomplete": ["OptiPlex 7070 SFF no RAM", "OptiPlex 7070 SFF No HDD", "OptiPlex 7070 barebones", "OptiPlex 7070 SFF no hard drive", "OptiPlex 7070 no drives"],
    "parts only": ["OptiPlex 7070 SFF motherboard", "OptiPlex 7070 SFF HDD caddy", "OptiPlex 7070 SFF PSU only", "OptiPlex 7070 front panel", "OptiPlex 7070 SFF power supply only", "HP 800 G4 SFF Mother Board", "HP EliteDesk 800 G4 system board L22111-001", "OptiPlex 7070 mobo", "OptiPlex 7070 SFF board only"],
    "lots": ["Job lot 5x OptiPlex 7070 SFF", "Bulk buy 10 OptiPlex 7070 SFF", "Joblot OptiPlex 7070"],
    "laptop ram": ["Crucial 32GB (2x16GB) DDR4 SODIMM", "Kingston 2x16GB DDR4 laptop memory", "32GB DDR4 SO-DIMM kit", "16GB DDR4 RAM for laptops", "32GB 2x16GB DDR4 3200 260-pin", "Cardiff 16GB DDR4 260pin", "Kingston HyperX Impact 2x16GB DDR4", "Kingston FURY Impact 32GB", "Samsung M471A2K43DB1-CWE 16GB", "DDR5 32GB 262 pins"],
    "server ram": ["Samsung 32GB DDR4 ECC RDIMM", "2x16GB DDR4 registered server memory", "Hynix 32GB LRDIMM", "Samsung M393A2G40DB0-CPB 16GB", "HPE 752369-081 16GB", "16GB 2Rx4 PC4-2133P-R", "Micron 32GB PC4-2666V-R", "Hynix 16GB PC4-2400T-RA1", "Samsung 32GB PC4-2933Y-RB2", "SK hynix 32GB DDR4 3200AA-R", "16GB DDR4 ECC REG"],
  };
  for (const [name, titles] of Object.entries(caught)) {
    for (const title of titles) assert.equal(whyNot(search({ avoid: [name] }), listing({ title }), now), "avoid", `${name}: ${title}`);
    assert.equal(whyNot(search({ avoid: [name] }), listing({ title: clean }), now), null, name);
  }
  assert.equal(whyNot(search({ avoid: ["laptop ram", "server ram", "faulty"] }), listing({ title: "Corsair Vengeance LPX 32GB (2x16GB) DDR4 3200MHz desktop" }), now), null);
  const wanted: [string, string][] = [
    ["server ram", "Corsair Vengeance 32GB (2x16GB) DDR4 Non-ECC Unbuffered Desktop RAM"],
    ["laptop ram", "Corsair Vengeance 32GB DDR4 desktop memory (not laptop)"],
    ["laptop ram", "Kingston FURY Beast 32GB (2x16GB) DDR4 3200MHz 288-pin"],
    ["laptop ram", "Samsung M378A2K43DB1-CTD 16GB DDR4 desktop"],
    ["server ram", "Crucial 16GB DDR4 3200 1Rx8 CT16G4DFRA32A"],
    ["server ram", "Hynix 8GB PC4-2400T-UA1 desktop"],
    ["server ram", "Samsung 8GB DDR4 PC4-2400T RAM Desktop Memory"],
    ["server ram", "16GB DDR4 PC4-2133P Ram for desktop"],
    ["server ram", "Corsair 32GB 3200AA Retail box"],
    ["server ram", "Kingston 2933Y Rev 1.0 16GB"],
    ["server ram", "G.Skill 2666V RGB 2x8GB"],
    ["server ram", "Kingston FURY Beast 2x16GB 2Rx8 DDR4 3200"],
    ["server ram", "HP EliteDesk 800 G4 16GB DDR4 RAM upgrade"],
    ["parts only", "HP EliteDesk 800 G4 SFF i5 16GB, board and case clean"],
    ["incomplete", "Dell OptiPlex 7070 SFF i5 16GB 256GB SSD No OS"],
    ["parts only", "Dell OptiPlex 7070 SFF i5 16GB 512GB SSD Win 11 + Power Supply"],
    ["parts only", "Dell OptiPlex 7070 SFF i5 16GB with 250W PSU"],
    ["lots", "Dell OptiPlex 7070 SFF bundle with keyboard and mouse"],
    ["faulty", "Dell OptiPlex 7070 SFF, repaired & tested"],
    ["faulty", "Dell OptiPlex 7070 SFF, box damaged, PC perfect"],
  ];
  for (const [name, title] of wanted) assert.equal(whyNot(search({ avoid: [name] }), listing({ title }), now), null, `${name}: ${title}`);
  assert.equal(whyNot(search({ avoid: ["parts only"] }), listing({ title: "OptiPlex 7070 SFF psus" }), now), null);
});

test("the size is read from a title as gigabytes, taking a kit's total", () => {
  const cases: [string, number | null][] = [
    ["Corsair Vengeance 32GB (2x16GB) DDR4 3200MHz", 32],
    ["Corsair Vengeance 2x16GB DDR4", 32],
    ["Kingston Fury 2 x 16 GB DDR4", 32],
    ["Crucial 16GB DDR4 3200MHz", 16],
    ["G.Skill 4x8GB DDR4", 32],
    ["Crucial 16GB x2 DDR4", 32],
    ["Crucial 16GBx2 DDR4", 32],
    ["Crucial 16GB x 2 DDR4", 32],
    ["Samsung 870 EVO 1TB SSD", 1000],
    ["Seagate 2 x 4TB NAS drives", 8000],
    ["WD Blue 1.5TB", 1500],
    ["Dell OptiPlex i5-9500 3.0GHz 16GB RAM 256GB SSD", 256],
    ["8GB/16GB/32GB DDR4 options", 32],
    ["PC4-25600 DDR4-3200 16 GB", 16],
    ["RTX 3060 12GB", 12],
    ["DDR4 3200MHz CL16 desktop memory", null],
    ["16GBs of memory", null],
    ["0GB placeholder", null],
    ["Box of 99x9999TB", null],
    ["", null],
  ];
  for (const [title, size] of cases) assert.equal(sizeInTitle(title), size, title);
});

test("a price per unit uses the total with postage, in the unit the search asks for", () => {
  const kit = listing({ title: "Corsair 32GB (2x16GB) DDR4", price: 4500, postage: 499 });
  assert.deepEqual(unitPrice(search({ unit: "GB" }), kit), { unit: "GB", amount: 32, pence: 156 });
  assert.deepEqual(unitPrice(search({ unit: "TB" }), listing({ title: "Seagate 4TB", price: 6000, postage: 0 })), { unit: "TB", amount: 4, pence: 1500 });
  assert.deepEqual(unitPrice(search({ unit: "TB" }), listing({ title: "Crucial 500GB SSD", price: 3000, postage: 0 })), { unit: "TB", amount: 0.5, pence: 6000 });
  assert.equal(unitPrice(search(), kit), null);
  assert.equal(unitPrice(search({ unit: "GB" }), { ...kit, variations: true }), null);
  assert.equal(unitPrice(search({ unit: "GB" }), { ...kit, buying: ["AUCTION"] }), null);
  assert.equal(unitPrice(search({ unit: "GB" }), listing({ title: "DDR4 desktop memory" })), null);
});

test("a listing is measured against the guide price by its total, as a whole percentage", () => {
  const guide = search({ guidePrice: 110 });
  assert.equal(underGuide(guide, listing({ price: 8500, postage: 0 })), 22);
  assert.equal(underGuide(search({ guidePrice: 100 }), listing({ price: 8040, postage: 0 })), 19);
  assert.equal(underGuide(search({ guidePrice: 100 }), listing({ price: 10040, postage: 0 })), -1);
  assert.equal(underGuide(search({ guidePrice: 100 }), listing({ price: 9999, postage: 0 })), 0);
  assert.equal(underGuide(guide, listing({ price: 10000, postage: 1000 })), 0);
  assert.equal(underGuide(guide, listing({ price: 12000, postage: 100 })), -10);
  assert.equal(underGuide(guide, listing({ price: 8500, postage: null })), 22);
  assert.equal(underGuide(guide, listing({ price: 99, postage: 0, buying: ["AUCTION"] })), null);
  assert.equal(guidePercent(guide, listing({ price: 99, postage: 0, buying: ["AUCTION"] })), 99);
  assert.equal(underGuide(guide, listing({ price: 8500, postage: 0, buying: ["AUCTION", "FIXED_PRICE"] })), 22);
  assert.equal(underGuide(search(), listing()), null);
});

test("a great deal is at least the chosen percentage under the guide price, and sets the alert's priority", () => {
  const guide = search({ guidePrice: 100 });
  assert.equal(isGreat(guide, listing({ price: 8000, postage: 0 })), true);
  assert.equal(isGreat(guide, listing({ price: 8001, postage: 0 })), false);
  assert.equal(isGreat(guide, listing({ price: 7500, postage: 500 })), true);
  assert.equal(isGreat(search({ guidePrice: 100, greatPercent: 50 }), listing({ price: 5001, postage: 0 })), false);
  assert.equal(isGreat(search(), listing({ price: 1, postage: 0 })), false);
  assert.equal(priorityFor(guide, listing({ price: 8000, postage: 0 })), 4);
  assert.equal(priorityFor(guide, listing({ price: 9000, postage: 0 })), 3);
  assert.equal(priorityFor(guide, listing({ price: 10000, postage: 0 })), 3);
  assert.equal(priorityFor(guide, listing({ price: 10001, postage: 0 })), 2);
  assert.equal(priorityFor(search(), listing({ price: 1, postage: 0 })), 3);
  const bid = listing({ price: 99, postage: 0, buying: ["AUCTION"] });
  assert.deepEqual([isGreat(guide, bid), priorityFor(guide, bid), cautions(guide, bid)], [false, 3, []]);
  assert.equal(priorityFor(guide, listing({ price: 15000, postage: 0, buying: ["AUCTION"] })), 3);
  assert.equal(priorityFor(guide, listing({ price: 15000, postage: 0, buying: ["AUCTION", "FIXED_PRICE"] })), 2);
});

test("a listing with several options is never a great deal, and over the guide price it's low priority, since its cheapest option already is", () => {
  const guide = search({ guidePrice: 100 });
  const options = (price: number) => listing({ price, postage: 0, variations: true });
  assert.deepEqual([isGreat(guide, options(1000)), priorityFor(guide, options(1000))], [false, 3]);
  assert.deepEqual([isGreat(guide, options(10000)), priorityFor(guide, options(10000))], [false, 3]);
  assert.deepEqual([isGreat(guide, options(20000)), priorityFor(guide, options(20000))], [false, 2]);
  assert.equal(underGuide(guide, options(1000)), 90);
  assert.deepEqual([isGreat(guide, listing({ price: 1000, postage: 0 })), priorityFor(guide, listing({ price: 1000, postage: 0 }))], [true, 4]);
});

test("cautions name what's worth a second look, and an ordinary listing has none", () => {
  assert.deepEqual(cautions(search(), listing()), []);
  assert.deepEqual(cautions(search(), listing({ sellerFeedback: 9 })), ["the seller has under 10 ratings"]);
  assert.deepEqual(cautions(search(), listing({ sellerFeedback: 10 })), []);
  assert.deepEqual(cautions(search(), listing({ sellerFeedback: null })), []);
  assert.deepEqual(cautions(search({ guidePrice: 250 }), listing({ price: 9500, postage: 699 })), ["it's under half your guide price"]);
  assert.deepEqual(cautions(search({ guidePrice: 200 }), listing({ price: 9500, postage: 500 })), []);
  assert.deepEqual(cautions(search(), listing({ variations: true })), ["the listing has more than one option, so this may be its lowest price"]);
  assert.deepEqual(cautions(search(), listing({ postage: null })), ["postage isn't shown, which usually means collection only"]);
  assert.deepEqual(cautions(search(), listing({ postage: null, postageType: "calculated" })), ["postage isn't shown because it depends on where you live, so eBay works it out at the checkout"]);
  assert.deepEqual([postageMissing(listing({ postage: 0 })), postageMissing(listing({ postage: null })), postageMissing(listing({ postage: null, postageType: "calculated" }))], [null, "collection", "calculated"]);
  assert.equal(cautions(search({ guidePrice: 500 }), listing({ sellerFeedback: 0, variations: true, postage: null })).length, 4);
});
test("a listing that eBay says has a hidden item detail is hidden for its details, after every other rule", () => {
  assert.equal(whyNot(search(), listing({ hiddenDetail: "Form Factor" }), now), "details");
  assert.equal(whyNot(search({ maxPrice: 50 }), listing({ hiddenDetail: "Form Factor" }), now), "price");
  assert.equal(whyNot(search(), listing(), now), null);
});

test("a deal from a feed gets a check-at-the-shop caution instead of the collection one", () => {
  const feed = readSearches(JSON.stringify({ searches: [{ id: "nvme", name: "NVMe", switch: "on", source: "hotukdeals", query: "nvme" }] }), ["ebay", "hotukdeals"]).searches[0];
  assert.deepEqual(cautions(feed, listing({ postage: null })), ["it's a deal someone posted, so check the price, postage and stock at the shop"]);
});

test("a listing with several options is hidden for them only when its search says so, after every other rule", () => {
  assert.equal(whyNot(search({ hideVariations: true }), listing({ variations: true }), now), "options");
  assert.equal(whyNot(search({ hideVariations: true }), listing({ variations: false }), now), null);
  assert.equal(whyNot(search(), listing({ variations: true }), now), null);
  assert.equal(whyNot(search({ hideVariations: true, maxPrice: 50 }), listing({ variations: true }), now), "price");
  assert.ok(hiddenReasons.includes("options"));
});

test("the catalogue's USB Wi-Fi search keeps adapters by any of its model names and drops antennas and internal cards", async () => {
  const text = await readFile(new URL("../../../src/modules/deals/catalogue.example.json", import.meta.url), "utf8");
  const raw = (JSON.parse(text) as { searches: Record<string, unknown>[] }).searches.find((entry) => entry.id === "usb-wifi-linux");
  assert.ok(raw !== undefined);
  const wifi = search({ ...raw, switch: "on" });
  assert.deepEqual(wifi.mustInclude, []);
  const cheap = { price: 2500, postage: 399 };
  for (const title of ["ALFA AWUS036ACM Dual Band AC1200 USB WiFi Adapter", "Alfa Network AWUS036AXML WiFi 6E USB adapter Bluetooth", "Panda PAU0F AXE3000 USB Wi-Fi adapter", "USB WiFi 6 adapter MT7921AU Linux"]) {
    assert.equal(whyNot(wifi, listing({ title, ...cheap }), now), null, title);
  }
  for (const title of ["ALFA AWUS036ACM antenna only", "Antenna for ALFA AWUS036ACM", "MT7921K PCIe WiFi 6E card", "AWUS036AXML case only", "M.2 MT7921AU wifi card"]) {
    assert.equal(whyNot(wifi, listing({ title, ...cheap }), now), "words", title);
  }
  assert.equal(whyNot(wifi, listing({ title: "Alfa AWUS036AXML", price: 7500, postage: 0 }), now), null);
  assert.equal(whyNot(wifi, listing({ title: "Alfa AWUS036AXML", price: 7501, postage: 0 }), now), "price");
  assert.deepEqual([wifi.guidePrice, wifi.greatPercent], [3500, 50]);
});

test("the catalogue's powerline search keeps gigabit kits and drops the slower classes, kits named as having 100Mbps ports, single adapters and faulty ones", async () => {
  const text = await readFile(new URL("../../../src/modules/deals/catalogue.example.json", import.meta.url), "utf8");
  const raw = (JSON.parse(text) as { searches: Record<string, unknown>[] }).searches.find((entry) => entry.id === "powerline-gigabit-kit");
  assert.ok(raw !== undefined && raw.switch === "off" && raw.group === "network");
  const powerline = search({ ...raw, switch: "on" });
  assert.equal(powerline.query, "powerline (kit, pair, twin, starter, 2x, x2)");
  const cheap = { price: 2000, postage: 0 };
  for (const title of ["TP-Link TL-PA7017 KIT AV1000 Gigabit Powerline Starter Kit", "TP-Link TL-PA7017P KIT AV1000 Gigabit Passthrough Powerline Pair", "devolo Magic 2 LAN Powerline Starter Kit", "2x TP-Link AV2000 Powerline adapters TL-PA9020P"]) {
    assert.equal(whyNot(powerline, listing({ title, ...cheap }), now), null, title);
  }
  for (const title of ["TP-Link AV1200 Gigabit Powerline Kit 1200Mbps", "TP-Link AV1000 Gigabit Powerline Kit, Single Port"]) {
    assert.equal(whyNot(powerline, listing({ title, ...cheap }), now), null, title);
  }
  const slower = ["av200", "av 200", "av500", "av 500", "av600", "av 600", "200mbps", "200 mbps", "500mbps", "500 mbps", "600mbps", "600 mbps", "pa4010*", "dlan 550", "single adapter", "single unit"];
  assert.deepEqual(powerline.exclude, slower);
  for (const word of slower) {
    assert.equal(whyNot(powerline, listing({ title: `Powerline Starter Kit ${word.replace("*", "kit")}`, ...cheap }), now), "words", word);
  }
  for (const title of ["TP-Link TL-PA4010KIT AV600 Nano Powerline Starter Kit", "TP-Link TL-PA4010P KIT Powerline pair", "devolo dLAN 550 duo+ Powerline Starter Kit", "Powerline kit 600 Mbps homeplug", "Netgear AV500 Powerline pair", "TP-Link AV1000 Powerline kit, single adapter from a pair"]) {
    assert.equal(whyNot(powerline, listing({ title, ...cheap }), now), "words", title);
  }
  assert.equal(whyNot(powerline, listing({ title: "TP-Link AV1000 Powerline Kit faulty", ...cheap }), now), "avoid");
  assert.equal(whyNot(powerline, listing({ title: "TP-Link TL-PA7017 KIT", price: 4000, postage: 0 }), now), null);
  assert.equal(whyNot(powerline, listing({ title: "TP-Link TL-PA7017 KIT", price: 3600, postage: 401 }), now), "price");
  assert.deepEqual([powerline.guidePrice, powerline.guideDate, powerline.everyMinutes], [1800, "2026-11-25", 240]);
});

function choice(text: string, price: number, inStock: boolean | null = true, ref: string | null = `v1|226543210987|${price}`): ListingOption {
  return { ref, price, text, inStock };
}

const driveOptions = [choice("Storage Capacity: 1 TB", 1500), choice("Storage Capacity: 2 TB", 2800), choice("Storage Capacity: 4 TB", 5200), choice("Storage Capacity: 4 TB, Interface: SAS", 3000), choice("Storage Capacity: 8 TB", 9900)];

test("the option chosen is the cheapest in stock with the size the search names, in its words or else its query", () => {
  assert.equal(chooseOption(search({ query: "4tb nas hard drive", mustInclude: ["4tb"], exclude: ["sas"] }), driveOptions), driveOptions[2]);
  assert.equal(chooseOption(search({ query: "4tb nas hard drive" }), driveOptions), driveOptions[3]);
  assert.equal(chooseOption(search({ query: "nas hard drive", mustInclude: ["8tb"] }), driveOptions), driveOptions[4]);
  assert.equal(chooseOption(search({ query: "16tb hard drive" }), driveOptions), null);
  const fourOut = [choice("Storage Capacity: 4 TB", 5200, false), driveOptions[0]];
  assert.equal(chooseOption(search({ query: "4tb nas hard drive" }), fourOut), null);
  const unsure = choice("Storage Capacity: 4 TB", 5200, null);
  assert.equal(chooseOption(search({ query: "4tb nas hard drive" }), [unsure, driveOptions[0]]), unsure);
  assert.equal(chooseOption(search({ query: "4tb nas hard drive" }), [choice("Storage Capacity: 4 TB", 1000, true, null), driveOptions[2]]), driveOptions[2]);
});

test("an option fits only when its largest size is the search's and it has every size the search names", () => {
  const kits = [choice("Capacity: 8GB (2x4GB)", 900), choice("Capacity: 16GB (2x8GB)", 2400), choice("Capacity: 32GB (2x16GB)", 2000)];
  assert.equal(chooseOption(search({ query: "ddr4 16gb 2x8gb" }), kits), kits[1]);
  const sticks = [choice("Total Capacity: 32GB, Capacity per Module: 16GB", 4500), choice("Total Capacity: 16GB, Capacity per Module: 16GB", 3000)];
  assert.equal(chooseOption(search({ query: "16gb ddr4 3200" }), sticks), sticks[1]);
  assert.equal(chooseOption(search({ query: "16gb ddr4 3200" }), [sticks[0]]), null);
  const pcs = [choice("RAM Size: 8GB, SSD Capacity: 512GB", 9000), choice("RAM Size: 16GB, SSD Capacity: 512GB", 12500)];
  assert.equal(chooseOption(search({ query: "mini pc 16gb 512gb" }), pcs), pcs[1]);
  assert.equal(chooseOption(search({ query: "optiplex 7070 16gb" }), pcs), null);
  assert.equal(chooseOption(search({ query: "4tb nas hard drive" }), [choice("Model: WD10EFRX", 1500), choice("Model: WD40EFRX", 4800)]), null);
});

test("a search that names no size in GB or TB never takes an option's price, since it can't tell which one it wants", () => {
  const wattages = [choice("Wattage: 450W", 2000), choice("Wattage: 750W", 7500)];
  assert.equal(chooseOption(search({ query: "750w gold" }), wattages), null);
  assert.equal(chooseOption(search({ query: "1.92tb sata ssd" }), [choice("Capacity: 480GB", 3000), choice("Capacity: 1.92TB", 9000)]), null);
  assert.equal(chooseOption(search({ query: "corsair 4000d" }), [choice("Colour: Black", 3000), choice("Colour: White", 2500)]), null);
});

test("the option chosen is at or over the search's lowest price when one that fits is, and without the search's excluded words", () => {
  const health = [choice("Storage Capacity: 4 TB, Health: Fair", 2000), choice("Storage Capacity: 4 TB, Health: Good", 4500), choice("Storage Capacity: 4 TB, Health: Very good", 5000)];
  assert.equal(chooseOption(search({ query: "4tb nas hard drive", minPrice: 25 }), health), health[1]);
  assert.equal(chooseOption(search({ query: "4tb nas hard drive", minPrice: 20 }), health), health[0]);
  assert.equal(chooseOption(search({ query: "4tb nas hard drive", minPrice: 60 }), health), health[0]);
  assert.equal(chooseOption(search({ query: "4tb nas hard drive" }), health), health[0]);
  assert.equal(chooseOption(search({ query: "4tb nas hard drive", exclude: ["fair"] }), health), health[1]);
  assert.equal(chooseOption(search({ query: "4tb nas hard drive", exclude: ["health"] }), health), null);
  assert.equal(chooseOption(search({ query: "4tb nas hard drive" }), []), null);
});

test("an option read sets the listing's price, reference and option, and no fitting option leaves its price as eBay's", () => {
  const base = listing({ title: "Seagate IronWolf 1TB 2TB 4TB 8TB NAS", price: 1500, postage: 399, variations: true, ref: "v1|226543210987|0", groupId: "226543210987" });
  const chosen = withOption(base, driveOptions[2]);
  assert.deepEqual([chosen.price, chosen.ref, chosen.option, chosen.postage, chosen.id, chosen.optionsRead], [5200, "v1|226543210987|5200", "Storage Capacity: 4 TB", 399, base.id, true]);
  const none = withOption(base, null);
  assert.deepEqual([none.price, none.ref, none.option, none.optionsRead], [1500, "v1|226543210987|0", undefined, true]);
  assert.deepEqual(withOption(base, { ...driveOptions[2], ref: null }), none);
  assert.equal(base.optionsRead, undefined);
  const drive = search({ query: "4tb nas hard drive", hideVariations: true, maxWithPostage: 60 });
  assert.equal(whyNot(drive, base, now), "options");
  assert.equal(whyNot(drive, none, now), "options");
  assert.equal(whyNot(drive, chosen, now), null);
  assert.equal(whyNot(search(), none, now), null);
  assert.equal(whyNot(drive, withOption(base, driveOptions[4]), now), "price");
});

test("with its option known, a listing's price per unit comes from the option, and it can be a great deal", () => {
  const base = listing({ title: "Seagate IronWolf 1TB 2TB 4TB 8TB NAS", price: 1500, postage: 0, variations: true });
  const chosen = withOption(base, driveOptions[2]);
  const drive = search({ unit: "TB", guidePrice: 70 });
  assert.equal(unitPrice(drive, base), null);
  assert.deepEqual(unitPrice(drive, chosen), { unit: "TB", amount: 4, pence: 1300 });
  assert.equal(unitPrice(drive, withOption(base, null)), null);
  assert.deepEqual([isGreat(drive, base), priorityFor(drive, base)], [false, 3]);
  assert.deepEqual([isGreat(drive, withOption(base, null)), priorityFor(drive, withOption(base, null))], [false, 3]);
  assert.deepEqual([isGreat(drive, chosen), priorityFor(drive, chosen)], [true, 4]);
  assert.deepEqual(cautions(search(), chosen), ["the listing has more than one option, and this is the price of Storage Capacity: 4 TB"]);
  assert.deepEqual(cautions(search(), base), ["the listing has more than one option, so this may be its lowest price"]);
});

test("an exclude word always hides a mustInclude word when every title with the one has the other", () => {
  assert.ok(alwaysExcluded("ddr4", "ddr4"));
  assert.ok(alwaysExcluded("ddr4 ecc", "ECC"));
  assert.ok(alwaysExcluded("16GB", "16 gb"));
  assert.ok(alwaysExcluded("ddr4", "ddr*"));
  assert.ok(alwaysExcluded("512*", "51*"));
  assert.ok(!alwaysExcluded("512*", "512"));
  assert.ok(!alwaysExcluded("512*", "512gb"));
  assert.ok(!alwaysExcluded("16gb", "16gb x 2"));
  assert.ok(!alwaysExcluded("ecc", "non ecc"));
  assert.ok(!alwaysExcluded("ddr4", "ddr"));
  assert.ok(!alwaysExcluded("ddr4", "!!"));
  assert.ok(!alwaysExcluded("!!", "ddr4"));
  assert.ok(!alwaysExcluded("!!", "??"));
});

test("the catalogue's B660 bundle, Quadro P620 and M.2 adapter searches keep out look-alikes and keep the real thing", async () => {
  const folder = new URL("../../../src/modules/deals/", import.meta.url);
  const catalogue = await readFile(new URL("catalogue.example.json", folder), "utf8");
  const list = readSearches(JSON.stringify({ searches: [], more: ["catalogue.json"] }), ["ebay", "hotukdeals"], { "catalogue.json": catalogue });
  const named = (id: string) => {
    const found = list.searches.find((one) => one.id === id);
    assert.ok(found !== undefined, id);
    return found;
  };
  const reason = (id: string, title: string, price: number) => whyNot(named(id), listing({ title, price, postage: 0 }), now);
  const added: [string, string, number, string[]][] = [
    ["b660-bundle", "Intel i5 12400F B660 Motherboard Bundle Kit", 15000, ["timing belt", "cambelt", "water pump", "mazda", "cam belt", "timing kit"]],
    ["quadro-p620", "NVIDIA Quadro P620 2GB", 3000, ["tab", "tablet", "galaxy", "keyboard", "stylus", "screen protector", "cover for", "case for", "sm-p620", "s6 lite"]],
  ];
  const adapterWords = ["enclosure", "usb", "type c", "external", "macbook", "notebook", "interposer", "wifi", "wi-fi", "a+e key", "key e", "key a", "quad", "4 x m.2", "4 port", "5 port", "6 port", "hyper m.2", "requires bifurcation", "dual nvme", "riser cable", "extension cable", "extender", "oculink", "egpu", "sff-8643", "sff-8612", "u.2", "2230 to 2280", "2242 to 2280", "not for nvme", "not nvme", "non nvme", "no nvme", "optane", "ps5", "mac", "apple", "ahci"];
  assert.deepEqual(named("m2-nvme-pcie-adapter").exclude, adapterWords);
  added.push(["m2-nvme-pcie-adapter", "M.2 NVMe to PCIe x4 Adapter Card", 900, adapterWords]);
  for (const [id, base, price, words] of added) {
    for (const word of words) {
      assert.ok(named(id).exclude.includes(word), `${id} excludes ${word}`);
      assert.equal(reason(id, `${base} ${word}`, price), "words", `${id}: ${word}`);
    }
  }
  const hidden: [string, string, number][] = [
    ["b660-bundle", "Mazda 2 Timing Belt Kit B660-12-205 with Water Pump", 9000],
    ["quadro-p620", "Keyboard Case for Samsung Galaxy Tab S6 Lite 2024 SM-P620", 2500],
    ["m2-nvme-pcie-adapter", "M.2 SATA SSD to 2.5 inch SATA III Adapter Card (Not for NVMe / PCIe)", 500],
    ["m2-nvme-pcie-adapter", "M.2 NVMe M-Key to OCuLink SFF-8612 PCIe 4.0 x4 Adapter Card for eGPU", 1200],
    ["m2-nvme-pcie-adapter", "M.2 NVMe SSD to Type-C Adapter Card 10Gbps PCIe Aluminium Case", 900],
    ["m2-nvme-pcie-adapter", "M.2 Key A+E to M.2 Key M NVMe SSD Adapter Card PCIe", 600],
    ["m2-nvme-pcie-adapter", "M.2 NVMe PCIe 2230 to 2280 Extension Adapter Bracket", 400],
    ["m2-nvme-pcie-adapter", "M Key M.2 NVMe to 12+16 pin AHCI adapter card for Mac Air 2013-2017", 350],
    ["m2-nvme-pcie-adapter", "NVMe M.2 SSD adapter card for Apple Mac Pro 2013", 400],
  ];
  for (const [id, title, price] of hidden) assert.equal(reason(id, title, price), "words", `${id}: ${title}`);
  const kept: [string, string, number][] = [
    ["b660-bundle", "Intel Core i5 12400F + MSI PRO B660M-A DDR4 Motherboard Bundle Kit", 15000],
    ["quadro-p620", "NVIDIA Quadro P620 2GB GDDR5 Low Profile Graphics Card", 4000],
    ["quadro-p620", "PNY Quadro P620 V2 2GB 4x mDP Low Profile with Slot Cover, fits SFF case", 4500],
    ["m2-nvme-pcie-adapter", "M.2 NVMe SSD to PCIe 3.0 x4 Adapter Card Low Profile", 900],
    ["m2-nvme-pcie-adapter", "StarTech PEX4M2E1 M.2 NVMe PCI-E x4 Adapter Card", 1500],
    ["m2-nvme-pcie-adapter", "M.2 NVME to PCIe 3.0 X4 Adapter Card with Heatsink Riser Card for Computer PC", 800],
    ["m2-nvme-pcie-adapter", "M.2 NVME SSD NGFF to PCIE 3.0 X4 Adapter PCIE M2 Riser Card Adapter", 700],
    ["m2-nvme-pcie-adapter", "Dual M.2 Adapter NVMe PCIe x4 plus SATA M.2 Slot, No Bifurcation Required, Not for Laptop", 1400],
  ];
  for (const [id, title, price] of kept) assert.equal(reason(id, title, price), null, `${id}: ${title}`);
});

test("ruleChecks names every rule a listing fails, in the watcher's order, with the setting and plain words", () => {
  const strict = search({
    minPrice: 100,
    conditions: ["new"],
    buying: ["auction"],
    endingWithinHours: 4,
    sellerMinPercent: 99.5,
    sellerMinFeedback: 5000,
    sellerType: "business",
    postageShown: true,
    mustInclude: ["7080", "micro"],
    exclude: ["sff", "win 11"],
    avoid: ["faulty"],
    hideVariations: true,
  });
  const bad = listing({ price: 9500, postage: null, country: "DE", sellerType: "private", title: "Dell OptiPlex 7070 SFF i5 Win 11 spares or repair", variations: true, hiddenDetail: "Form Factor" });
  assert.deepEqual(ruleChecks(strict, bad, now), [
    { rule: "price", setting: "minPrice", text: "its price, £95.00, is under the search's £100.00 minimum" },
    { rule: "condition", setting: "conditions", text: "its condition, Used, isn't one the search takes (new)" },
    { rule: "place", setting: "ukOnly", text: "it's in DE, and the search only takes items in the UK" },
    { rule: "buying", setting: "buying", text: "it's buy it now, and the search takes auction" },
    { rule: "seller", setting: "sellerMinPercent", text: "its seller is 99.4% positive, under the search's 99.5%" },
    { rule: "seller", setting: "sellerMinFeedback", text: "its seller's feedback score is 1234, under the search's 5000" },
    { rule: "seller", setting: "sellerType", text: "its seller is private, and the search takes business sellers only" },
    { rule: "postage", setting: "postageShown", text: "it shows no postage price, and the search needs one" },
    { rule: "words", setting: "mustInclude", text: 'its title doesn\'t have "7080", which the search needs' },
    { rule: "words", setting: "mustInclude", text: 'its title doesn\'t have "micro", which the search needs' },
    { rule: "words", setting: "exclude", text: 'its title has "sff", which the search leaves out' },
    { rule: "words", setting: "exclude", text: 'its title has "win 11", which the search leaves out' },
    { rule: "avoid", setting: "avoid", text: 'its title has "spares", from the faulty avoid list' },
    { rule: "details", setting: "hideDetails", text: "eBay says its Form Factor is one the search hides" },
    { rule: "options", setting: "hideVariations", text: "it has several options, and the search hides those" },
  ]);
  assert.deepEqual(ruleChecks(search({ maxWithPostage: 100 }), listing({ price: 9500, postage: 699 }), now), [{ rule: "price", setting: "maxWithPostage", text: "with postage it's £101.99, over the search's £100.00 top with postage" }]);
  assert.deepEqual(ruleChecks(search({ maxPrice: 90, maxWithPostage: 90 }), listing({ price: 9500, postage: 699 }), now), [
    { rule: "price", setting: "maxPrice", text: "its price, £95.00, is over the search's £90.00 top price" },
    { rule: "price", setting: "maxWithPostage", text: "with postage it's £101.99, over the search's £90.00 top with postage" },
  ]);
  const auction = listing({ buying: ["AUCTION"], endsAt: "2026-11-19T12:00:00.000Z", sellerPercent: null, sellerFeedback: null });
  assert.deepEqual(ruleChecks(search({ buying: ["auction"], endingWithinHours: 4, sellerMinPercent: 98, sellerMinFeedback: 10 }), auction, now).map((check) => check.text), [
    "the auction doesn't end within the search's 4 hours",
    "its seller's feedback isn't shown, and the search needs 98% positive",
    "its seller's feedback score isn't shown, and the search needs 10",
  ]);
  assert.deepEqual(ruleChecks(search({ sellerMinPercent: 99.5 }), listing(), now).map((check) => check.text), ["its seller is 99.4% positive, under the search's 99.5%"]);
  assert.deepEqual(ruleChecks(search(), listing(), now), []);
});

test("whyNot is always the first rule ruleChecks names, or nothing when it names none", () => {
  const searches = [
    search(),
    search({ minPrice: 9600 }),
    search({ maxPrice: 9000, conditions: ["new"] }),
    search({ maxWithPostage: 10000, mustInclude: ["7070"], exclude: ["win 11"] }),
    search({ buying: ["auction"], sellerMinPercent: 99.9 }),
    search({ avoid: ["faulty", "parts only"], hideVariations: true }),
    search({ sellerType: "business", postageShown: true, ukOnly: false }),
  ];
  const listings = [
    listing(),
    listing({ price: 9700, postage: null }),
    listing({ conditionId: null, country: null, buying: [] }),
    listing({ title: "OptiPlex 7070 faulty for parts", sellerType: "business" }),
    listing({ variations: true, option: "Size: 16GB", country: "IE" }),
    listing({ variations: true, buying: ["AUCTION"], endsAt: "2026-11-18T13:00:00.000Z", sellerPercent: null }),
    listing({ hiddenDetail: "Features", sellerType: "private", conditionId: "1000" }),
  ];
  for (const wanted of searches) {
    for (const found of listings) {
      assert.equal(whyNot(wanted, found, now), ruleChecks(wanted, found, now)[0]?.rule ?? null);
    }
  }
});

test("a title, summary or description that mentions paying or talking outside eBay gets a caution naming the words, not the seller's text", () => {
  const caution = (sign: string) => `it mentions ${sign}, a sign of paying or talking outside eBay, which loses eBay's Money Back Guarantee`;
  assert.deepEqual(cautions(search(), listing({ title: "Fractal Meshify C case, CASH ON COLLECTION only" })), [caution('"cash on collection"')]);
  assert.deepEqual(cautions(search(), listing({ summary: "Pay by bank transfer for a discount" })), [caution('"bank transfer"')]);
  assert.deepEqual(cautions(search(), listing(), "Message me on WhatsApp before buying"), [caution('"whatsapp"')]);
  assert.deepEqual(cautions(search(), listing(), "Ring 07700 900 123 for a better price"), [caution("a phone number")]);
  assert.deepEqual(cautions(search(), listing(), "Ring +44 7700900123"), [caution("a phone number")]);
  assert.deepEqual(cautions(search(), listing({ title: "Cash only", summary: "bank transfer" }), "whatsapp"), [caution('"cash only"')]);
  assert.deepEqual(cautions(search(), listing(), "PayPal F&F saves the fees"), [caution('"paypal f f"')]);
  const fine = [
    "Dell OptiPlex 7070 SFF, collection or posted",
    "Paid through eBay only",
    "Model 07700 9001 23x",
    "Cashmere jumper",
    "Callme-branded case",
    "16GB DDR4 3200 1.35V 288-pin",
    "Serial 0770090012345",
    "Message me on eBay with any questions",
    "Contact me on eBay messages",
    "Email me via eBay",
    "Call me if the courier can't find you",
    "Bought off eBay last year",
    "Built for friends and family, barely used",
    "Text me through eBay for a combined postage price",
  ];
  for (const text of fine) assert.equal(offEbaySign(text), null, text);
  assert.deepEqual(cautions(search(), listing(), null), []);
});

test("the off-eBay caution never drops a phrase the seller seems to refuse, it only says so, and it catches plurals", () => {
  const refused: [string, string][] = [
    ["No bank transfers", "bank transfer"],
    ["No bank transfer, sorry", "bank transfer"],
    ["no paypal friends and family please", "paypal friends"],
    ["I don't accept bank transfer", "bank transfer"],
    ["We do not accept cash only buyers", "cash only"],
    ["Won't take payment outside eBay", "payment outside"],
    ["Bank transfer not accepted", "bank transfer"],
    ["Bank transfers aren't accepted, PayPal only", "bank transfer"],
    ["Bank transfers are not accepted", "bank transfer"],
    ["Cash on collection isn't possible, posted only", "cash on collection"],
    ["Cash on collection is not possible", "cash on collection"],
    ["No WhatsApp messages, use eBay", "whatsapp"],
    ["Never been used. No bank transfers", "bank transfer"],
    ["Bank transfer not accepted, PayPal only", "bank transfer"],
    ["Bank transfer not accepted at all", "bank transfer"],
    ["Bank transfer: not accepted", "bank transfer"],
  ];
  for (const [text, sign] of refused) assert.deepEqual(offEbaySign(text), { sign: `"${sign}"`, refused: true }, text);
  const meant: [string, string][] = [
    ["Never been used, no offers, no bank transfers", '"bank transfer"'],
    ["Price is firm no offer cash on collection only", '"cash on collection"'],
    ["Firm price, no offer bank transfer only", '"bank transfer"'],
    ["WhatsApp not available after 6pm", '"whatsapp"'],
    ["Cash on collection not available until Saturday", '"cash on collection"'],
    ["Bank transfer not accepted from new buyers", '"bank transfer"'],
    ["Won't take bank transfer unless you collect", '"bank transfer"'],
    ["I don't accept bank transfer for orders under £50", '"bank transfer"'],
    ["Won't take bank transfer payments unless you collect", '"bank transfer"'],
    ["Bank transfer not accepted, unless agreed beforehand", '"bank transfer"'],
    ["Bank transfer not accepted at checkout, message me", '"bank transfer"'],
    ["Cash on collection not possible, except at weekends", '"cash on collection"'],
    ["No bank transfer, unless agreed beforehand", '"bank transfer"'],
    ["No cash on collection (unless local)", '"cash on collection"'],
    ["No PayPal friends and family, unless you're a regular buyer", '"paypal friends"'],
    ["If you can't do bank transfer, PayPal is fine", '"bank transfer"'],
    ["Unless agreed, we do not accept bank transfer", '"bank transfer"'],
    ["Why not do bank transfer and save the fees", '"bank transfer"'],
    ["Cash on collection not possible at weekends", '"cash on collection"'],
    ["Cash on collection not available to buyers outside the town", '"cash on collection"'],
    ["WhatsApp not available to new buyers", '"whatsapp"'],
    ["Cash on collection is not possible while I'm at work", '"cash on collection"'],
    ["Not cash only, PayPal also accepted", '"cash only"'],
    ["Bank transfers accepted", '"bank transfer"'],
    ["Happy to take bank transfers", '"bank transfer"'],
    ["No returns. Bank transfer accepted.", '"bank transfer"'],
    ["No returns, bank transfer accepted", '"bank transfer"'],
    ["No returns; cash on collection", '"cash on collection"'],
    ["Never used cash on collection", '"cash on collection"'],
    ["Not bothered about cash on collection or posting", '"cash on collection"'],
    ["No bank transfer, but cash on collection is fine", '"cash on collection"'],
    ["No bank transfers. Bank transfer for collection only", '"bank transfer"'],
    ["Cash on collection only not posted", '"cash on collection"'],
    ["Cash on collection only, not posted", '"cash on collection"'],
    ["Payments outside eBay get a discount", '"payments outside"'],
    ["PayPal F.F. saves the fees", '"paypal f f"'],
    ["Pay by bank transfer (no PayPal)", '"bank transfer"'],
    ["No paypal friends - bank transfer instead", '"bank transfer"'],
    ["Ring 07700 900 123. No bank transfers", "a phone number"],
    ["No, bank transfer is fine", '"bank transfer"'],
    ["Bank transfer. Not accepted: cheques or cash", '"bank transfer"'],
    ["I don't accept bank transfer but bank transfer for collection is ok", '"bank transfer"'],
    ["Payment via PayPal (friends and family)", '"paypal friends"'],
    ["PayPal (F&F) only", '"paypal f f"'],
    ["PayPal: friends and family only", '"paypal friends"'],
    ["Payment: PayPal, friends & family", '"paypal friends"'],
    ["PayPal F. F. only", '"paypal f f"'],
    ["Postage: No Cash on collection only", '"cash on collection"'],
    ["Returns: No Bank transfer accepted", '"bank transfer"'],
    ["Offers? No WhatsApp me for details", '"whatsapp"'],
    ["Postage? No - cash on collection only", '"cash on collection"'],
    ["Returns: No Bank transfer", '"bank transfer"'],
    ["Offers? No WhatsApp", '"whatsapp"'],
    ["Strictly no bank transfers", '"bank transfer"'],
    ["No bank transfer accepted", '"bank transfer"'],
    ["No bank transfers, cash on collection only", '"cash on collection"'],
    ["eBay doesn't allow bank transfer so message me", '"bank transfer"'],
    ["Bank transfer isn't accepted by eBay, so message me", '"bank transfer"'],
    ["Bank transfer not allowed by eBay so drop me a message", '"bank transfer"'],
    ["WhatsApp not allowed by eBay so send me a message", '"whatsapp"'],
    ["We don't do bank transfer through eBay, message me", '"bank transfer"'],
    ["I can't take bank transfer via eBay, so message me", '"bank transfer"'],
    ["Cash on collection is not possible through eBay so message me", '"cash on collection"'],
    ["Money bank transferred same day", '"bank transfer"'],
  ];
  for (const [text, sign] of meant) assert.deepEqual(offEbaySign(text), { sign, refused: false }, text);
  const caution = (sign: string) => [`it mentions ${sign}, a sign of paying or talking outside eBay, which loses eBay's Money Back Guarantee`];
  const maybe = (sign: string) => [`it mentions ${sign}, maybe only to say no to it, but paying or talking outside eBay loses eBay's Money Back Guarantee`];
  const described: [string, string][] = [
    ["<ul><li>Postage: No</li><li>Cash on collection only</li></ul>", '"cash on collection"'],
    ["<p>Returns: No</p><p>Bank transfer accepted</p>", '"bank transfer"'],
    ["<p>Offers? No</p><p>WhatsApp me for details</p>", '"whatsapp"'],
    ["<p>Returns: No</p><p>Bank transfer</p>", '"bank transfer"'],
    ["<ul><li>Swaps - sorry, no</li><li>Bank transfer please</li></ul>", '"bank transfer"'],
    ["<ul><li>Offers, no</li><li>PayPal friends and family please</li></ul>", '"paypal friends"'],
    ["<p>Can you post it? Sorry, no</p><p>Cash on collection please</p>", '"cash on collection"'],
    ["<p>Collection in person.<br>No bank transfers.</p><p>Bank transfer for postage is fine</p>", '"bank transfer"'],
    ["<p>Payment through eBay checkout please.</p><p>Bank transfer not accepted (unless agreed in advance).</p>", '"bank transfer"'],
  ];
  const cleaned = (html: string) => plainText(html, 4000);
  for (const [html, sign] of described) assert.deepEqual(cautions(search(), listing(), cleaned(html)), caution(sign), html);
  assert.deepEqual(cautions(search(), listing(), cleaned("<p>Collected or posted.</p><p>No bank transfers, sorry.</p>")), maybe('"bank transfer"'));
  assert.deepEqual(cautions(search(), listing({ summary: "Postage: No Cash on collection only" })), caution('"cash on collection"'));
  assert.deepEqual(cautions(search(), listing({ title: "Dell OptiPlex 7070 SFF", summary: "No bank transfers" }), "Message me on WhatsApp"), caution('"whatsapp"'));
  assert.deepEqual(cautions(search(), listing({ summary: "No bank transfers" }), "Cash on collection is not possible"), maybe('"bank transfer"'));
});

const looks = (settings: Record<string, unknown>, title: string, extra: Partial<Listing> = {}) => titleDoubt(search(settings), listing({ title, ...extra }));
const sff = { id: "optiplex-7080-sff", name: "OptiPlex 7080 SFF", group: "whole pc", query: "optiplex 7080 sff", mustInclude: ["7080"] };
const workstation = { id: "precision-5820", name: "Dell Precision 5820 workstation", group: "whole pc", query: "dell precision 5820", mustInclude: ["precision"] };
const rdimm = { id: "ddr4-rdimm-32gb", name: "DDR4 server RDIMM 32GB stick", group: "ram", query: "32gb", mustInclude: ["32gb"] };
const desktopKit = { id: "ddr4-2x16gb", name: "DDR4 desktop RAM 2x16GB", group: "ram", query: "ddr4 32gb 2x16gb", mustInclude: ["ddr4"] };
const laptopKit = { id: "ddr4-sodimm-2x16gb", name: "DDR4 laptop RAM 2x16GB", group: "ram", query: "ddr4 sodimm 32gb", mustInclude: ["ddr4"] };
const oneStick = { id: "ddr4-32gb-stick", name: "DDR4 desktop RAM 32GB stick", group: "ram", query: "32gb ddr4 3200", mustInclude: ["32gb", "ddr4"] };
const eccUdimm = { id: "ddr4-ecc-udimm", name: "DDR4 ECC unbuffered RAM", group: "ram", query: "ddr4 ecc unbuffered", mustInclude: ["ecc", "ddr4"] };

test("a title ending in reg, or saying ECC/Reg, is server RAM in a desktop search, but reg post isn't", () => {
  for (const title of ["Samsung 32GB 2Rx4 DDR4 2666 Reg", "Samsung 32GB DDR4 2666 ECC/Reg, used", "Hynix 32GB DDR4 2933 reg | tested"]) {
    assert.match(looks(oneStick, title) ?? "", /registered/, title);
  }
  for (const title of ["Corsair 32GB DDR4 3200 desktop, signed for (reg post)", "Crucial 32GB DDR4 3200, regular profile", "Crucial 32GB DDR4 3200 desktop, not reg", "Crucial 32GB DDR4 3200, not registered, no ECC", "Crucial 32GB DDR4 3200 non-RDIMM"]) {
    assert.equal(looks(oneStick, title), null, title);
  }
});

test("a spare part in a whole PC search looks wrong, a whole machine that names its parts doesn't", () => {
  for (const title of ["OptiPlex 7080 SFF 200W PSU power supply", "Precision 5820 CPU heatsink and fan", "Precision T5820 air baffle", "Precision 5820 Quadro P1000 graphics card", "Precision 5820 flex bay adapter kit", "Precision 5820 barebones chassis, heatsink only", "Precision 5820 tower barebone no CPU no RAM 1TB HDD"]) {
    assert.match(looks(workstation, title) ?? "", /spare part/, title);
  }
  for (const title of ["Precision 5820 Xeon W-2135 32GB RAM 512GB SSD Quadro P2000", "OptiPlex 7080 SFF i5-10500 16GB RAM 256GB NVMe", "OptiPlex 7080 SFF Core i5 10th Gen 8GB 256GB SSD with power supply", "Precision 5820 tower", "Mini PC Core i3 8th gen with PSU", "Mini PC i5 8GB + PSU", "Small server G1610T 6GB ECC RAM + TPM module"]) {
    assert.equal(looks(workstation, title), null, title);
  }
  assert.match(looks(sff, "OptiPlex 7080 SFF Core i5 with fan only") ?? "", /spare part/);
  assert.match(looks(workstation, "Precision 5820 barebone with Xeon heatsink and 950W PSU, no CPU, 1TB HDD") ?? "", /spare part/);
  assert.match(looks(workstation, "Precision T5820 CPU heatsink for Xeon W") ?? "", /spare part/);
  const p520 = { id: "thinkstation-p520", name: "ThinkStation P520 workstation", group: "whole pc", query: "thinkstation p520", mustInclude: ["p520"] };
  const z440 = { id: "hp-z440", name: "HP Z440 workstation", group: "whole pc", query: "hp z440", mustInclude: ["z440"] };
  const t140 = { id: "poweredge-t140", name: "Dell PowerEdge T140", group: "server", query: "poweredge t140", mustInclude: ["t140"] };
  const mini = { id: "n100-mini-pc", name: "N100 mini PC", group: "whole pc", query: "n100 mini pc", mustInclude: ["n100"] };
  const tiny = { id: "thinkcentre-m720q", name: "ThinkCentre M720q Tiny", group: "whole pc", query: "m720q", mustInclude: ["m720q"] };
  const kept: [Record<string, unknown>, string][] = [
    [workstation, "Precision 5820 tower W-2133 32GB RAM 512GB NVMe Quadro P4000, 950W PSU"],
    [p520, "ThinkStation P520 W-2135 64GB 1TB NVMe P2000 900W PSU"],
    [z440, "HP Z440 E5-1650v3 32GB 256GB SSD K2200 700W power supply"],
    [t140, "PowerEdge T140 E-2134 32GB ECC 4x 3.5in caddies"],
    [{ ...t140, id: "microserver-gen10-plus", name: "HP MicroServer Gen10 Plus" }, "MicroServer Gen10 Plus Xeon E-2224 16GB ECC 4x drive caddies iLO"],
    [{ ...workstation, id: "hp-z2-g4", name: "HP Z2 G4 workstation", group: "server" }, "Z2 G4 SFF Xeon E-2124G 16GB 256GB with front fan"],
    [mini, "Mini PC Intel N100 8GB 256GB dual HDMI with VESA bracket"],
    [tiny, "ThinkCentre M720q Tiny i3-8100T 8GB 256GB power adapter included"],
    [tiny, "ThinkCentre M720q Tiny Pentium G5400T 4GB 128GB with 65W power adapter"],
    [z440, "HP Z440 Xeon E5-1620 v4 16GB 256GB SSD with 700W PSU"],
    [mini, "Mini PC Core Ultra 5 16GB 512GB"],
    [workstation, "Precision 5820 Quadro P2000, 32GB / 512GB, 950W PSU"],
  ];
  kept.push(
    [mini, "Mini PC Intel N100 with 36W power supply"],
    [mini, "Mini PC Core Ultra 7 32GB RAM 1TB SSD, quiet cooler"],
    [tiny, "ThinkCentre M720q Tiny G5400T 8GB 256GB, new cooler"],
    [sff, "OptiPlex 7080 SFF i5-10500 8GB 256GB with new cooler"],
    [t140, "PowerEdge T140 E-2134 32GB ECC, 365W power supply unit"],
    [{ ...workstation, id: "hp-z2-g4", name: "HP Z2 G4 workstation", group: "server" }, "Z2 G4 Xeon E-2124G NVS 510 graphics card"],
  );
  for (const [settings, title] of kept) assert.equal(looks(settings, title), null, title);
  const gaming = { id: "pc-rtx-3060-12gb", name: "Gaming PC with RTX 3060 12GB", group: "whole pc", query: "rtx 3060 pc", mustInclude: ["3060"] };
  for (const title of ["Gaming PC Intel i5 RTX 3060 650W PSU", "Gaming PC Ryzen 5 5600 RTX 3060 12GB graphics card 650W PSU", "Gaming PC i5-12400F RTX 3060 RGB fans AIO cooler", "Gaming PC Ryzen 7 16GB RAM 1TB NVMe RTX 3060 B550 motherboard", "Gaming PC RTX 3060 12GB Intel i5 Windows 11 RGB fans WiFi", "Gaming PC R5 5600 RTX 3060 650W PSU"]) assert.equal(looks(gaming, title), null, title);
  for (const title of ["Xeon E5 CPU heatsink for HP Z440", "RTX 3060 12GB graphics card from a gaming PC", "Gaming PC case only, RGB fans"]) assert.match(looks(gaming, title) ?? "", /spare part/, title);
});

test("RAM of the wrong generation looks wrong, however the title writes it", () => {
  for (const title of ["32GB 4Rx4 PC3L-10600R server memory", "32GB DDR3L 1333 RDIMM", "32GB (8x4GB) PC2-5300F fully buffered", "32 GB 4Rx4 DDR 3 server module"]) assert.match(looks(rdimm, title) ?? "", /says DDR[23]/, title);
  assert.equal(looks(rdimm, "32GB 2Rx4 PC4-2666V-R DDR4 RDIMM server memory"), null);
  assert.equal(looks(rdimm, "32GB DDR4 2933 ECC REG server RAM"), null);
});

test("registered RAM looks wrong in a desktop search, however it's written", () => {
  for (const title of [
    "32GB (2x16GB) DDR4 2400 ECC kit MTA18ASF2G72PDZ",
    "2x16GB DDR4 PC4-2400T-R server RAM",
    "2x16GB DDR4 2400 PC4 2400T RE1 HMA82GR7AFR8N",
    "2x16GB DDR4 3200 PC4-25600R RegisteredServerMemory",
    "2x16GB DDR4 2666 M393A2K40CB2",
    "Kingston 2x16GB DDR4 2666 KTH-PL426/16G",
    "2x16GB DDR4 KSM26RD8/16HDI",
    "2x16GB DDR4 3200 RDIMM",
    "2x16GB DDR4 2933 HMA82GR7DJR8N-WM",
    "2x16GB DDR4 3200 RegisteredServerRAM kit",
  ]) assert.match(looks(desktopKit, title) ?? "", /registered server RAM/, title);
  for (const title of ["Kingston 32GB (2x16GB) DDR4 PC4-2400T 288-pin non-ECC", "Crucial 2x16GB DDR4 3200 UDIMM CT16G4DFRA32A", "2x16GB DDR4 3200 PC4-25600U desktop", "2x16GB DDR4 3200 HMA82GU6CJR8N desktop", "2x16GB DDR4 3200 Non ECC desktop"]) {
    assert.equal(looks(desktopKit, title), null, title);
  }
});

test("ECC RAM looks wrong in a plain desktop search, but not in an ECC one, and non-ECC never does", () => {
  assert.match(looks(desktopKit, "Kingston 2x16GB DDR4 2666 ECC 288-pin") ?? "", /ECC RAM/);
  assert.equal(looks(desktopKit, "2x16GB DDR4 2666 NON-ECC 288-pin"), null);
  assert.equal(looks(desktopKit, "2x16GB DDR4 2666 nonecc desktop"), null);
  assert.equal(looks(eccUdimm, "16GB DDR4 2666 ECC unbuffered UDIMM"), null);
  for (const title of ["2x16GB DDR4 3200 desktop, no ECC", "2x16GB DDR4 3200 desktop, not ECC", "2x16GB DDR4 3200 non-reg desktop RAM"]) assert.equal(looks(desktopKit, title), null, title);
  const ddr5 = { id: "ddr5-2x16gb", name: "DDR5 desktop RAM 2x16GB", group: "ram", query: "ddr5 32gb 2x16gb", mustInclude: ["ddr5"] };
  assert.equal(looks(ddr5, "32GB DDR5 2x16GB 6000MHz on-die ECC desktop RAM"), null);
  assert.equal(looks(oneStick, "32GB desktop RAM, not DDR3"), null);
  assert.equal(looks(oneStick, "Micron 32GB DDR4-3200 ECC RAM MTA16ATF4G64AZ"), null);
  assert.equal(looks(oneStick, "SK hynix 32GB DDR4 3200 ECC HMAA4GU6AJR8N"), null);
  assert.match(looks(oneStick, "SK hynix 32GB DDR4 3200 ECC HMAA4GU7AJR8N") ?? "", /ECC RAM/);
  assert.match(looks(eccUdimm, "16GB DDR4 2666 ECC registered RDIMM") ?? "", /registered/);
  assert.match(looks(rdimm, "32GB DDR4 2666 ECC unbuffered UDIMM") ?? "", /unbuffered/);
  assert.match(looks(rdimm, "32GB DDR4 3200 desktop RAM") ?? "", /unbuffered desktop/);
  assert.match(looks(desktopKit, "2x16GB DDR4 PC4-3200AA-RC2 server memory") ?? "", /registered/);
  const homeServer = { ...desktopKit, name: "DDR4 RAM 2x16GB for the home server" };
  assert.equal(looks(homeServer, "Corsair 32GB (2x16GB) DDR4 3200 non-ECC unbuffered desktop"), null);
});

test("laptop RAM in a desktop search looks wrong, and desktop RAM in a laptop search", () => {
  assert.match(looks(desktopKit, "2x16GB DDR4 3200 SODIMM laptop RAM") ?? "", /laptop RAM/);
  assert.match(looks(desktopKit, "2x16GB DDR4 3200 SO DIMM") ?? "", /laptop RAM/);
  assert.match(looks(desktopKit, "RAM 2x16GB DDR4 2133 value - Laptop") ?? "", /laptop RAM/);
  assert.match(looks(laptopKit, "2x16GB DDR4 3200 288-pin desktop RAM") ?? "", /desktop RAM/);
  assert.equal(looks(laptopKit, "2x16GB DDR4 3200 SO-DIMM 260-pin"), null);
  assert.equal(looks(desktopKit, "2x16GB DDR4 3200 fits desktop and laptop"), null);
});

test("a RAM kit that isn't the size the search names looks wrong", () => {
  for (const [title, says] of [["16GB DDR4 3200 2x8GB SODIMM", /2x8GB/], ["8GB DDR4-3200 SO-DIMM 260-pin", /it's 8GB/], ["Bundle of 8x 4GB 32GB total DDR4 SODIMM", /8x4GB/], ["16GB DDR4 SODIMM laptop", /it's 16GB/], ["8GB pair DDR4 SODIMM total 16GB", /it's 16GB/]] as const) {
    assert.match(looks(laptopKit, title) ?? "", says, title);
  }
  const twoByEight = { id: "ddr4-2x8gb", name: "DDR4 desktop RAM 2x8GB", group: "ram", query: "ddr4 16gb 2x8gb", mustInclude: ["ddr4"] };
  assert.match(looks(twoByEight, "16GB DDR4 3200 single stick desktop") ?? "", /one 16GB stick/);
  assert.equal(looks(twoByEight, "Kingston 16GB (2x8GB) DDR4 3200 PC4-25600 25.6GB/s desktop"), null);
  assert.match(looks(desktopKit, "Vengeance 2x16GB (2x8GB) DDR4 2133") ?? "", /two different sizes/);
  assert.match(looks(oneStick, "32GB (4x8GB) DDR4 3200 desktop kit") ?? "", /4x8GB/);
  assert.equal(looks(oneStick, "Crucial 32GB DDR4-3200 UDIMM"), null);
  assert.equal(looks(laptopKit, "Crucial 32GB (2x16GB) DDR4 3200 SODIMM"), null);
  assert.equal(looks(laptopKit, "32GB DDR4 3200 SODIMM 16GB x2"), null);
  assert.equal(looks(laptopKit, "32GB DDR4 3200 SODIMM kit"), null);
  assert.equal(looks(eccUdimm, "8GB DDR4 2400 ECC unbuffered"), null);
});

test("a listing whose title lists several sizes looks wrong unless one option was picked", () => {
  const nvme = { id: "nvme-2tb", name: "NVMe SSD 2TB", group: "storage", query: "nvme 2tb", mustInclude: ["2tb"] };
  assert.match(looks(nvme, "NVMe M.2 SSD PCIe Gen 4 1TB 2TB 4TB with heatsink") ?? "", /several sizes/);
  assert.equal(looks(nvme, "NVMe M.2 SSD PCIe Gen 4 1TB 2TB 4TB with heatsink", { variations: true, option: "2TB" }), null);
  assert.equal(looks(nvme, "WD SN770 2TB NVMe M.2"), null);
  assert.equal(looks(sff, "OptiPlex 7080 i5 8GB RAM 256GB SSD 1TB HDD"), null);
  const sata = { id: "sata-ssd-1tb", name: "SATA SSD 1TB 2.5 inch", group: "storage", query: "ssd 1tb sata 2.5", mustInclude: ["1tb"] };
  assert.equal(looks(sata, "Samsung 870 EVO 1TB SATA 2.5 SSD 6Gb/s 1GB LPDDR4 cache"), null);
  const hdd8 = { id: "hdd-8tb", name: "Hard drive 8TB NAS", group: "storage", query: "8tb nas hard drive", mustInclude: ["8tb"] };
  assert.equal(looks(hdd8, "Seagate IronWolf 8TB NAS HDD SATA 6Gb/s 256MB, 1TB per platter"), null);
  assert.equal(looks(hdd8, "Seagate IronWolf 8TB NAS HDD 6Gb/s 12Gb/s SAS"), null);
  const hdd16 = { id: "hdd-16tb", name: "Hard drive 16TB", group: "storage", query: "16tb hard drive", mustInclude: ["16tb"] };
  assert.equal(looks(hdd16, "Seagate Exos 16TB HDD, 2TB per platter, 1GB cache"), null);
  const sixtyFour = { id: "ddr4-64gb", name: "DDR4 desktop RAM 64GB", group: "ram", query: "ddr4 64gb", mustInclude: ["64gb"] };
  assert.equal(looks(sixtyFour, "Corsair 64GB (4x16GB) DDR4 3200 kit, 32GB per pair"), null);
  const hukd = { id: "hukd-nvme", name: "NVMe deals", group: "storage", source: "hotukdeals", query: "nvme" };
  assert.equal(titleDoubt(readSearches(JSON.stringify({ searches: [{ ...hukd, switch: "on" }] }), ["ebay", "hotukdeals"]).searches[0], listing({ title: "WD SN850X 1TB £59 / 2TB £99 / 4TB £219" })), null);
});

test("a hard disk, a SATA drive or a Mac part looks wrong in an SSD search", () => {
  const sata = { id: "sata-ssd-1tb", name: "SATA SSD 1TB 2.5 inch", group: "storage", query: "ssd 1tb sata 2.5", mustInclude: ["1tb"] };
  const nvme = { id: "nvme-512gb", name: "NVMe SSD 512GB", group: "storage", query: "nvme 512gb", mustInclude: ["512*"] };
  assert.match(looks(sata, "1TB 2.5 inch internal hard drive 5400RPM") ?? "", /hard disk/);
  assert.equal(looks(sata, "Crucial MX500 1TB 2.5 SSD"), null);
  assert.match(looks(nvme, "512GB M.2 SATA SSD") ?? "", /SATA/);
  assert.match(looks(nvme, "512GB M.2 SATA SSD (B+M key, not NVMe)") ?? "", /SATA/);
  assert.equal(looks(nvme, "512GB M.2 NVMe SSD, works in SATA laptops too"), null);
  assert.equal(looks(nvme, "512GB M.2 2280 PCIe NVMe (not SATA)"), null);
  assert.equal(looks(nvme, "512GB M.2 2280 PCIe Gen3 x4 SSD (not SATA)"), null);
  assert.equal(looks(nvme, "512GB NVMe M.2, works in PS5, PC and Mac Pro"), null);
  assert.equal(looks(sata, "Crucial 1TB solid state hard drive 2.5 SATA"), null);
  assert.match(looks(nvme, "512GB SSD blade for MacBook Air 2015") ?? "", /Apple/);
  const hdd = { id: "hdd-4tb", name: "Hard drive 4TB NAS", group: "storage", query: "4tb nas hard drive", mustInclude: ["4tb"] };
  assert.equal(looks(hdd, "WD Red 4TB NAS hard drive 5400rpm"), null);
});

test("a CPU of another model, a laptop chip, a sample or a chip locked to one maker looks wrong", () => {
  const i5 = { id: "i5-9500", name: "Intel i5-9500 CPU", group: "cpu", query: "i5-9500", mustInclude: ["9500"] };
  const r5 = { id: "ryzen-5-5600", name: "AMD Ryzen 5 5600 or 5600X CPU", group: "cpu", query: "ryzen 5 5600", mustInclude: ["5600"] };
  const r9 = { id: "ryzen-9-5900x", name: "AMD Ryzen 9 5900X CPU", group: "cpu", query: "ryzen 9 5900x", mustInclude: ["5900x"] };
  const i7 = { id: "i7-12700", name: "Intel i7-12700 or 12700K CPU", group: "cpu", query: "i7-12700", mustInclude: ["12700"] };
  assert.equal(looks(i5, "Intel Core i5-9500 3.0GHz LGA1151 SRF4B"), null);
  assert.match(looks(i5, "Intel Core i5-9400 LGA1151") ?? "", /names 9400, and the search is for 9500$/);
  assert.match(looks(i5, "Intel Core i5-9500T LGA1151") ?? "", /names 9500T/);
  assert.equal(looks(r5, "AMD Ryzen 5 5600X 6-core AM4"), null);
  assert.equal(looks(r5, "AMD Ryzen 5 5600XT AM4"), null);
  assert.match(looks(r5, "AMD Ryzen 5 5600G AM4") ?? "", /names 5600G/);
  assert.equal(looks(i7, "Intel Core i7-12700K 12 core LGA1700"), null);
  assert.match(looks(i7, "Intel Core i7-12700T 35W LGA1700") ?? "", /names 12700T/);
  assert.match(looks(r9, "AMD Ryzen 9 5900X AM4 [for Dell Alienware Aurora R10 ONLY!]") ?? "", /only for one maker/);
  assert.equal(looks(r9, "AMD Ryzen 9 5900X from a Dell PC only used for office work"), null);
  assert.equal(looks(i5, "Intel Core i5-9500 for HP ProDesk only, tested"), null);
  assert.equal(looks(i5, "Intel Core i5-9500 ES tested working"), null);
  assert.match(looks(i5, "Intel Core i5-9500 ES CPU") ?? "", /sample/);
  assert.equal(looks(r9, "AMD Ryzen 9 5900X AM4 CPU only, no cooler"), null);
  assert.match(looks(i5, "Intel i5-9500 QS sample") ?? "", /sample/);
  assert.equal(looks(i5, "LGA1151 socket processor tested"), null);
});

test("RAM, an aerial or the wrong socket looks wrong in a motherboard search", () => {
  const b550m = { id: "b550m", name: "B550M motherboard", group: "motherboard", query: "b550m motherboard", mustInclude: ["b550m"] };
  const b760m = { id: "b760m-ddr4", name: "B760M DDR4 motherboard", group: "motherboard", query: "b760m ddr4", mustInclude: ["b760m"] };
  assert.match(looks(b550m, "8GB RAM memory for Asus B550M-A (PC4-2666) non-ECC") ?? "", /RAM made for that board/);
  assert.match(looks(b550m, "WiFi antenna for Gigabyte B550M boards") ?? "", /aerial/);
  assert.equal(looks(b550m, "MSI MAG B550M Mortar WiFi AM4 mATX motherboard with WiFi antenna"), null);
  assert.equal(looks(b550m, "WiFi antenna kit included with this B550M motherboard"), null);
  assert.match(looks(b550m, "Gintai magnetic base dual band WiFi 6E antenna for B550M") ?? "", /aerial/);
  assert.equal(looks(b550m, "B550M board, not DDR3, AM4"), null);
  const bundle = { id: "am4-b550-bundle", name: "Ryzen and B550 bundle", group: "motherboard", query: "ryzen b550 bundle", mustInclude: ["b550"] };
  assert.equal(looks(bundle, "16GB RAM + Ryzen 5 5600 + MSI B550M Pro bundle"), null);
  assert.match(looks(b550m, "LGA1150 DDR3 motherboard for Lenovo B550 AIO") ?? "", /DDR3|Intel socket/);
  assert.equal(looks(b550m, "MSI B550M PRO-VDH AM4 micro ATX"), null);
  assert.match(looks(b550m, "Intel LGA1700 micro ATX board, fits B550M cases") ?? "", /Intel socket/);
  assert.match(looks(b760m, "B760M board AM4 Ryzen ready") ?? "", /AMD socket/);
  assert.equal(looks(b760m, "ASRock B760M-HDV/M.2 D4 LGA1700"), null);
  assert.equal(looks(b760m, "B760M DDR4 board, fits AM4 coolers too"), null);
  const c246 = { id: "c246-motherboard", name: "C246 motherboard for ECC", group: "motherboard", query: "c246 motherboard", mustInclude: ["c246"] };
  assert.match(looks(c246, "Board with AM4 socket, C246-style layout") ?? "", /AMD socket/);
  const x570 = { id: "x570-motherboard", name: "X570 motherboard", group: "motherboard", query: "x570 motherboard", mustInclude: ["x570"] };
  assert.match(looks(x570, "Z390 LGA1151 board, X570-sized") ?? "", /Intel socket/);
  assert.equal(looks(x570, "ASUS TUF X570-PLUS AM4"), null);
});

test("a server power supply looks wrong in an ATX power supply search", () => {
  const atx = { id: "atx-psu-750w-gold", name: "ATX power supply 750W Gold", group: "power supply", query: "750w gold", mustInclude: ["750w", "gold"] };
  assert.match(looks(atx, "750W 80+ Gold hot-swap server power supply") ?? "", /server power supply/);
  assert.equal(looks(atx, "Corsair RM750 750W 80 Plus Gold fully modular"), null);
  assert.equal(looks(atx, "Corsair RM750 750W Gold, ran my home server for a year"), null);
  assert.match(looks(atx, "HP ProLiant 750W Gold PSU") ?? "", /server power supply/);
});

test("not, no and the like before a word stop a title check counting it", () => {
  assert.equal(looks(desktopKit, "Corsair 32GB (2x16GB) DDR4 3200 desktop, not SODIMM"), null);
  assert.equal(looks(desktopKit, "Corsair 32GB (2x16GB) DDR4 3200, not a SODIMM, not laptop"), null);
  assert.match(looks(desktopKit, "Corsair 32GB (2x16GB) DDR4 3200 SODIMM") ?? "", /laptop RAM/);
  assert.equal(looks(laptopKit, "Crucial 32GB (2x16GB) DDR4 3200 SODIMM, not desktop"), null);
  assert.equal(looks(laptopKit, "Crucial 32GB (2x16GB) DDR4 3200 CL22, not UDIMM"), null);
  assert.match(looks(laptopKit, "Crucial 32GB (2x16GB) DDR4 3200 desktop") ?? "", /desktop RAM/);
  const b760m = { id: "b760m-ddr4", name: "B760M DDR4 motherboard", group: "motherboard", query: "b760m ddr4", mustInclude: ["b760m"] };
  assert.equal(looks(b760m, "ASUS PRIME B760M-A D4 LGA1700, not AM4"), null);
  const b550m = { id: "b550m", name: "B550M motherboard", group: "motherboard", query: "b550m motherboard", mustInclude: ["b550m"] };
  assert.equal(looks(b550m, "MSI B550M PRO-VDH AM4, not LGA1200"), null);
  const r5 = { id: "ryzen-5-5600", name: "AMD Ryzen 5 5600 or 5600X CPU", group: "cpu", query: "ryzen 5 5600", mustInclude: ["5600"] };
  assert.equal(looks(r5, "AMD Ryzen 5 5600 retail, not an ES or QS chip"), null);
  assert.match(looks(r5, "AMD Ryzen 5 5600 QS chip") ?? "", /sample/);
  assert.equal(looks(r5, "AMD Ryzen 5 5600, desktop, not a mobile chip"), null);
  const atx = { id: "atx-psu-750w-gold", name: "ATX power supply 750W Gold", group: "power supply", query: "750w gold", mustInclude: ["750w", "gold"] };
  assert.equal(looks(atx, "Corsair RM750x 750W Gold, not hot-swap"), null);
});

test("a bundle keeps its other-socket words, and a board part sold on its own looks wrong", () => {
  const bundle = { id: "am4-b550-bundle", name: "Ryzen and B550 bundle", group: "motherboard", query: "ryzen b550 bundle", mustInclude: ["b550"] };
  assert.equal(looks(bundle, "Ryzen 5 5600 + B550M + 16GB, moved to an Intel LGA1700 build so selling"), null);
  const b550m = { id: "b550m", name: "B550M motherboard", group: "motherboard", query: "b550m motherboard", mustInclude: ["b550m"] };
  assert.equal(looks(b550m, "B550M + Ryzen 5 5600 combo, swapped to LGA1700"), null);
  assert.equal(looks(b550m, "B550M + Ryzen 5 5600 + 16GB, LGA1700 kit also listed"), null);
  assert.equal(looks(b550m, "B550M board, swapped to LGA1700"), null);
  assert.match(looks(b550m, "LGA1700 board, B550M size") ?? "", /Intel socket/);
  assert.match(looks(b550m, "Chipset fan replacement for B550M") ?? "", /part for a board/);
  assert.equal(looks(b550m, "MSI B550M Mortar AM4, I/O shield, box"), null);
  assert.match(looks(sff, "OptiPlex 7080 SFF I/O shield") ?? "", /spare part/);
  assert.match(looks(sff, "OptiPlex 7080 SFF 65W charger") ?? "", /spare part/);
  assert.match(looks(sff, "OptiPlex 7080 SFF drive caddy") ?? "", /spare part/);
});

test("Flex Slot, CRPS and PWS- power supplies are server ones, and 1U or 2U alone isn't", () => {
  const atx = { id: "atx-psu-750w-gold", name: "ATX power supply 750W Gold", group: "power supply", query: "750w gold", mustInclude: ["750w", "gold"] };
  for (const title of ["HPE 750W Gold Flex Slot Platinum power supply", "750W Gold CRPS power supply module", "Supermicro PWS-751P-1R 750W Gold"]) {
    assert.match(looks(atx, title) ?? "", /server power supply/, title);
  }
  const sfx = { id: "sfx-psu", name: "SFX power supply", group: "power supply", query: "sfx power supply", mustInclude: ["sfx"] };
  assert.equal(looks(sfx, "Corsair SF750 SFX Platinum 750W, perfect for 2U and ITX builds"), null);
});

test("on HotUKDeals the registered and ECC checks are left to the search's avoid words", () => {
  const deals = { id: "hukd-ddr4", name: "DDR4 desktop RAM deals", group: "ram", source: "hotukdeals", query: "ddr4" };
  const fromDeals = (title: string) => titleDoubt(readSearches(JSON.stringify({ searches: [{ ...deals, switch: "on" }] }), ["ebay", "hotukdeals"]).searches[0], listing({ title }));
  assert.equal(fromDeals("Kingston 64GB DDR4 3200 Registered RDIMM £89 @ Bargain Hardware"), null);
  assert.equal(fromDeals("Kingston 32GB DDR4 3200 ECC £60 @ Scan"), null);
  const desktop = { id: "ddr4-ram", name: "DDR4 desktop RAM", group: "ram", query: "ddr4" };
  assert.match(looks(desktop, "Kingston 64GB DDR4 3200 Registered RDIMM") ?? "", /registered/);
  assert.match(looks(desktop, "Kingston 32GB DDR4 3200 ECC") ?? "", /ECC/);
});

test("a whole machine with two signs, Windows, a tower server or a gaming PC's card keeps its part words", () => {
  const p330 = { id: "thinkstation-p330", name: "ThinkStation P330 workstation", group: "whole pc", query: "thinkstation p330", mustInclude: ["p330"] };
  const t140 = { id: "poweredge-t140", name: "Dell PowerEdge T140", group: "server", query: "poweredge t140", mustInclude: ["t140"] };
  const z440 = { id: "hp-z440", name: "HP Z440 workstation", group: "whole pc", query: "hp z440", mustInclude: ["z440"] };
  const gaming = { id: "pc-rtx-3060-12gb", name: "Gaming PC with RTX 3060 12GB", group: "whole pc", query: "gaming pc rtx 3060", mustInclude: ["3060"] };
  const kept: [Record<string, unknown>, string][] = [
    [p330, "ThinkStation P330 Tower i7-8700 with Nvidia P620 graphics card"],
    [p330, "ThinkStation P330 Core i7, Nvidia P620 graphics card"],
    [sff, "OptiPlex 7080 SFF Core i5 with Noctua cooler"],
    [sff, "OptiPlex 7080 SFF, Windows 11 Pro with licence key"],
    [sff, "OptiPlex 7080 SFF Windows 11 Pro 16GB DDR4 RAM"],
    [t140, "PowerEdge T140 E2124 16GB, 365W PSU"],
    [sff, "OptiPlex 7080 SFF i5 16GB, 200W PSU"],
    [{ id: "thinkcentre-m720q", name: "ThinkCentre M720q Tiny", group: "whole pc", query: "m720q", mustInclude: ["m720q"] }, "ThinkCentre M720q Tiny G5400T, 8GB RAM stick"],
    [{ id: "n100-mini-pc", name: "N100 mini PC", group: "whole pc", query: "n100 mini pc", mustInclude: ["n100"] }, "Mini PC R7 5800U, 32GB RAM kit"],
    [z440, "HP Z440 32GB RAM, NVS 510 graphics card"],
    [z440, "HP Z440 32GB RAM, GeForce graphics card"],
    [t140, "PowerEdge T140 Xeon E-2124 Tower Server, iDRAC9, Front Bezel"],
    [sff, "OptiPlex 7080 SFF i7-10700 Windows 11 Pro 260W PSU"],
    [sff, "OptiPlex 7080 SFF Core i5 16GB, 200W PSU"],
    [z440, "HP Z440 Workstation, 700W PSU, Windows 10 Pro"],
    [gaming, "Custom Gaming PC RTX 3060 12GB, Corsair 650W PSU, NZXT H510"],
    [workstation, "Precision 5820 Tower W-2135 32GB 512GB, new CPU cooler fitted"],
    [sff, "OptiPlex 7080 SFF Core i5 w/ Power Adapter"],
    [sff, "OptiPlex 7080 SFF Core i5 inc. 65W PSU"],
    [sff, "OptiPlex 7080 SFF Core i5 incl. 65W PSU"],
    [sff, "OptiPlex 7080 SFF Core i5 c/w power supply"],
    [sff, "OptiPlex 7080 SFF Core i5 +65W Charger"],
    [sff, "OptiPlex 7080 SFF Core i5 with Dell 65W charger"],
    [sff, "OptiPlex 7080 SFF Core i5, PSU included"],
    [sff, "OptiPlex 7080 SFF Core i5, riser fitted"],
    [sff, "OptiPlex 7080 SFF i5-10500 16GB 256GB Win 11 Pro with licence"],
  ];
  for (const [settings, title] of kept) assert.equal(looks(settings, title), null, title);
  const hidden: [Record<string, unknown>, string][] = [
    [sff, "OptiPlex 7080 SFF 200W PSU"],
    [p330, "ThinkStation P330 P620 graphics card"],
    [gaming, "RTX 3060 12GB graphics card from my gaming PC"],
    [workstation, "Precision 5820 950W PSU for W-2135 systems"],
    [workstation, "Precision 5820 W-2135 CPU heatsink"],
    [workstation, "Precision 5820 Xeon W-2135 CPU heatsink and fan"],
    [workstation, "Precision 5820 replacement front fan W-2135"],
    [workstation, "Precision 5820 heatsink compatible with W-2135"],
    [sff, "OptiPlex 7080 SFF i5-10500, CPU not included"],
    [sff, "OptiPlex 7080 SFF 8GB RAM stick"],
    [sff, "OptiPlex 7080 SFF 16GB DDR4 RAM"],
    [z440, "HP Z440 32GB (4x8GB) DDR4 ECC RDIMM"],
    [sff, "OptiPlex 7080 SFF Windows 11 Pro licence key COA sticker"],
    [t140, "PowerEdge T140 iDRAC9 Enterprise licence"],
    [{ id: "thinkstation-p520", name: "ThinkStation P520 workstation", group: "whole pc", query: "thinkstation p520", mustInclude: ["p520"] }, "ThinkStation P520 Xeon W-2135 CPU"],
    [z440, "HP Z440 Xeon E5-1650 v3 CPU processor 3.5GHz"],
    [t140, "PowerEdge T140 Xeon E-2124 processor upgrade"],
    [sff, "OptiPlex 7080 SFF dust cover"],
    [sff, "OptiPlex 7080 SFF i5 vertical stand"],
    [sff, "OptiPlex 7080 SFF WiFi card"],
  ];
  for (const [settings, title] of hidden) assert.match(looks(settings, title) ?? "", /spare part/, title);
});

test("RAM sold as two sticks of the kit's size, or with sizes that aren't the stick's, keeps its kit", () => {
  const twoByEight = { id: "ddr4-2x8gb", name: "DDR4 desktop RAM 2x8GB", group: "ram", query: "ddr4 16gb 2x8gb", mustInclude: ["ddr4"] };
  for (const title of ["2x Kingston HyperX Fury 8GB DDR4 2666 desktop", "Corsair Vengeance LPX 8GB DDR4 3200 x2 desktop", "Matched pair Crucial Ballistix 8GB DDR4 3200 desktop", "Corsair 8GB DDR4 3200 desktop, 2 sticks", "Kingston Fury 8GB DDR4 3200 desktop x 2"]) {
    assert.equal(looks(twoByEight, title), null, title);
  }
  for (const title of ["Corsair 8GB DDR4 3200 desktop single stick", "Kingston Fury 8GB DDR4 3200 desktop, x3", "Kingston Fury 8GB DDR4 3200 desktop"]) {
    assert.match(looks(twoByEight, title) ?? "", /8GB/, title);
  }
  assert.equal(looks(laptopKit, "Samsung 16GB DDR4 3200 SODIMM laptop RAM x 2"), null);
  assert.equal(looks(rdimm, "Samsung 32GB DDR4 2933 RDIMM M393A4K40DB2 (have 8, 256GB total)"), null);
});

test("ECC and registered RAM checks read the ways sellers say it isn't", () => {
  const twoByEight = { id: "ddr4-2x8gb", name: "DDR4 desktop RAM 2x8GB", group: "ram", query: "ddr4 16gb 2x8gb", mustInclude: ["ddr4"] };
  for (const title of ["Corsair 16GB (2x8GB) DDR4 3200, isn't ECC", "Corsair 16GB (2x8GB) DDR4 3200 desktop, not an ECC kit", "Corsair 16GB (2x8GB) DDR4 3200 - ECC: No", "Crucial 16GB (2x8GB) DDR4 2666 desktop, works in ECC and non-ECC boards", "Corsair 16GB (2x8GB) DDR4 3200 desktop, without ECC", "Corsair 16GB (2x8GB) DDR4 3200, isn't registered", "Corsair 16GB (2x8GB) DDR4 3200 DIMM - won't fit laptop"]) {
    assert.equal(looks(twoByEight, title), null, title);
  }
  assert.match(looks(twoByEight, "Corsair 16GB (2x8GB) DDR4 2666 ECC unbuffered") ?? "", /ECC/);
  const ddr5 = { id: "ddr5-2x16gb", name: "DDR5 desktop RAM 2x16GB", group: "ram", query: "ddr5 32gb 2x16gb", mustInclude: ["ddr5"] };
  for (const title of ["Kingston Fury Beast 32GB (2x16GB) DDR5 6000 desktop, built-in ECC", "Corsair Vengeance 32GB (2x16GB) DDR5 6000 desktop, on-chip ECC", "Corsair Vengeance 32GB (2x16GB) DDR5 6000, ECC on-die"]) {
    assert.equal(looks(ddr5, title), null, title);
  }
  assert.equal(looks(eccUdimm, "Kingston 16GB DDR4 2666 ECC Unbuffered KTH-PL426E/16G"), null);
  assert.match(looks(oneStick, "Kingston 32GB DDR4 2666 KTH-PL426/32G") ?? "", /registered/);
  assert.match(looks(oneStick, "Samsung 32GB DDR4 2666 Reg.") ?? "", /registered/);
  assert.match(looks(twoByEight, "16GB (2x8GB) DDR4 3200 S0DIMM") ?? "", /laptop RAM/);
  assert.match(looks(twoByEight, "16GB (2x8GB) DDR4 2666 for MacBook Pro") ?? "", /laptop RAM/);
  assert.match(looks(twoByEight, "16GB (2x8GB) DDR4 2666 for iMac 2019") ?? "", /laptop RAM/);
});

test("storage checks leave out endurance, cache and drives sold with a caddy, and read hybrids and SATA M.2", () => {
  const nvme1 = { id: "nvme-1tb", name: "NVMe SSD 1TB", group: "storage", query: "nvme 1tb", mustInclude: ["1tb"] };
  const nvme500 = { id: "nvme-500gb", name: "NVMe SSD 500GB", group: "storage", query: "nvme 500gb", mustInclude: ["500gb"] };
  const sata = { id: "sata-ssd-1tb", name: "SATA SSD 1TB 2.5 inch", group: "storage", query: "ssd 1tb sata 2.5", mustInclude: ["1tb"] };
  const hdd8 = { id: "hdd-8tb", name: "Hard drive 8TB NAS", group: "storage", query: "8tb nas hard drive", mustInclude: ["8tb"] };
  const kept: [Record<string, unknown>, string][] = [
    [nvme1, "Samsung 990 EVO 1TB NVMe, 600 TB TBW, 5000 MB/s, 2 GB HMB"],
    [nvme1, "Crucial T500 1TB NVMe M.2, 600TB endurance, 7400MB/s, 2GB DDR4"],
    [nvme1, "WD SN770 1TB NVMe, 600 TB TBW, 1200TB endurance"],
    [nvme1, "Kingston NV2 1TB NVMe, uses 2GB HMB or 4GB HMB"],
    [nvme1, "Samsung 1TB NVMe SSD, 1GB DDR4, 2GB DDR4"],
    [nvme1, "WD SN770 1TB M.2 PCIe Gen4 SSD (5x faster than SATA)"],
    [nvme1, "Crucial P3 Plus 1TB M.2 PCIe Gen4 SSD, upgrade from SATA"],
    [nvme500, "WD Blue SN570 500GB NVMe M.2 2280 (not for MacBook)"],
    [nvme500, "Crucial P3 500GB NVMe, fits a Mac Pro"],
    [sata, "Crucial MX500 1TB 2.5in Solid-State Hard Drive SATA III"],
    [sata, "Crucial MX500 1TB 2.5 inch SATA internal drive, replaces your old HDD"],
    [hdd8, "WD Red Plus 8TB NAS HDD with drive tray for Synology"],
    [hdd8, "Seagate IronWolf 8TB NAS hard drive + caddy for HP MicroServer"],
    [{ ...hdd8, id: "hdd-4tb", name: "Hard drive 4TB NAS", mustInclude: ["4tb"] }, "HP 4TB 7.2K SATA 3.5 LFF HDD w/ caddy tray for ProLiant Gen8"],
  ];
  for (const [settings, title] of kept) assert.equal(looks(settings, title), null, title);
  assert.equal(looks(sata, "Samsung 870 EVO 1TB 2.5 SATA, 1GB LPDDR4, 2GB LPDDR4"), null);
  assert.match(looks(sata, "Samsung 870 EVO 1TB 2.5 SATA, 1GB, 2GB") ?? "", /several sizes/);
  assert.match(looks(nvme1, "1TB M.2 NGFF SSD B+M key") ?? "", /SATA/);
  assert.match(looks(nvme1, "Kingston 1TB M.2 SSD, B&M key") ?? "", /SATA/);
  assert.match(looks(sata, "Seagate FireCuda 1TB SSHD") ?? "", /hybrid/);
  assert.match(looks(sata, "1TB hybrid drive 2.5 SATA, SSD cache") ?? "", /hybrid/);
  assert.match(looks(sata, "Seagate 1TB 2.5 laptop drive 5400rpm") ?? "", /hard disk/);
  assert.match(looks(hdd8, "Drive tray caddy for 8TB HDD Synology") ?? "", /caddy/);
  assert.match(looks(nvme500, "Apple 512GB SSD for MacBook Pro 2015") ?? "", /Apple/);
});

test("CPU checks read unlocked and not-a-laptop wording, and catch maker locks written other ways", () => {
  const r7 = { id: "ryzen-7-5800x", name: "AMD Ryzen 7 5800X CPU", group: "cpu", query: "ryzen 7 5800x", mustInclude: ["5800x"] };
  for (const title of ["AMD Ryzen 7 5800X, not vendor locked", "AMD Ryzen 7 5800X NOT PSB locked", "AMD Ryzen 7 5800X, not locked to HP", "AMD Ryzen 7 5800X PSB: No", "AMD Ryzen 7 5800X (not vendor-locked)", "AMD Ryzen 7 5800X PSB free", "AMD Ryzen 7 5800X, not Dell locked"]) {
    assert.equal(looks(r7, title), null, title);
  }
  for (const title of ["AMD Ryzen 7 5800X - Dell OEM - Locked", "AMD Ryzen 7 5800X Lenovo-locked", "AMD Ryzen 7 5800X only for Dell", "AMD Ryzen 7 5800X PSB locked"]) {
    assert.match(looks(r7, title) ?? "", /one maker's PCs/, title);
  }
  const i5 = { id: "i5-9500", name: "Intel i5-9500 CPU", group: "cpu", query: "i5-9500", mustInclude: ["9500"] };
  assert.equal(looks(i5, "Intel Core i5-9500 SRF4B 6-core, posted from my mobile"), null);
  assert.match(looks(i5, "Intel Core i5-9500 mobile CPU") ?? "", /laptop chip/);
  assert.match(looks(i5, "Intel Core i5-9500, pulled from a laptop") ?? "", /laptop chip/);
  assert.match(looks(i5, "Intel Core i5-9500 ES QS0X engineering") ?? "", /sample/);
});

test("board checks read where another socket or DDR3 was, and RAM support lines", () => {
  const b450 = { id: "b450-motherboard", name: "B450 motherboard", group: "motherboard", query: "b450 motherboard", mustInclude: ["b450"] };
  const b550 = { id: "b550-atx", name: "B550 ATX motherboard", group: "motherboard", query: "b550 atx", mustInclude: ["b550"] };
  const b660 = { id: "b660-motherboard", name: "B660 DDR4 motherboard", group: "motherboard", query: "b660 ddr4", mustInclude: ["b660"] };
  const b550m = { id: "b550m", name: "B550M motherboard", group: "motherboard", query: "b550m motherboard", mustInclude: ["b550m"] };
  const kept: [Record<string, unknown>, string][] = [
    [b450, "ASUS PRIME B450M-A AM4 mATX DDR4, doesn't support DDR3"],
    [b450, "MSI B450 Tomahawk Max AM4, upgraded from my old DDR3 system"],
    [b550, "MSI B550-A PRO AM4 ATX, moved to an LGA1700 build"],
    [b550, "MSI B550-A PRO ATX, moved to an LGA1700 build"],
    [b660, "MSI PRO B660M-A DDR4 LGA1700, came out of an AM4 swap"],
    [b660, "MSI PRO B660M-A DDR4, came out of an AM4 swap"],
    [b660, "MSI PRO B660M-A DDR4 LGA1700, AM4 swap"],
    [{ id: "x570-motherboard", name: "X570 motherboard", group: "motherboard", query: "x570 motherboard", mustInclude: ["x570"] }, "Gigabyte X570 AM4 board, Intel LGA1200 swap"],
    [b550m, "32GB DDR4 support - MSI B550M PRO-VDH WiFi AM4"],
    [b550m, "64GB DDR4 max - MSI B550M PRO-VDH AM4"],
    [b550m, "MSI B550M Mortar WiFi AM4 + antennas for WiFi"],
    [b550m, "MSI B550M Mortar WiFi motherboard with antennas for WiFi 6"],
  ];
  for (const [settings, title] of kept) assert.equal(looks(settings, title), null, title);
  assert.match(looks(b450, "Gigabyte B450 DDR3 board") ?? "", /DDR3/);
  assert.match(looks(b550m, "Intel LGA1200 B550M-sized board") ?? "", /Intel socket/);
  assert.match(looks(b550m, "16GB DDR4 3200 for MSI B550M") ?? "", /RAM made for that board/);
  assert.match(looks(b550m, "MSI B550M WiFi antennas for MSI boards") ?? "", /aerial/);
});

test("server power supply words need a power word beside them, and home servers and not-for lines don't count", () => {
  const atx = { id: "atx-psu-750w-gold", name: "ATX power supply 750W Gold", group: "power supply", query: "750w gold", mustInclude: ["750w", "gold"] };
  for (const title of ["Corsair RM750x 750W 80+ Gold, redundant after upgrade", "Corsair RM750 750W Gold, used in my home server PSU swap", "EVGA SuperNOVA 750 G5 750W Gold, not for HP ProLiant", "Corsair RM750 750W Gold, ran in my Supermicro build"]) {
    assert.equal(looks(atx, title), null, title);
  }
  for (const title of ["HP 750W Gold redundant power supply module", "750W Gold 1U PSU module for Supermicro", "Supermicro 750W Gold 1U PSU", "750W Gold PSU module, 80+", "Delta DPS-750AB-1 750W Gold", "750W Gold 1+1 redundant", "Dell 750W Gold server PSU"]) {
    assert.match(looks(atx, title) ?? "", /server power supply/, title);
  }
});

test("only the groups the fingerprint counts as checked have title checks", () => {
  const junk = "Spare part heatsink only, DDR3, 1TB 2TB 4TB 8TB, laptop, LGA1151, AM4, hot-swap server PSU, engineering sample, Dell OEM locked, 2x8GB 4x16GB";
  for (const group of groups) {
    const doubt = looks({ id: "x", name: "Ryzen 5600 DDR4 2x16GB NVMe B550", group, query: "x" }, junk);
    assert.equal(doubt !== null, checkedGroups.includes(group), group);
  }
});

test("a CPU model alone doesn't make a part listing a machine, and part numbers, pulled-from and stickers say spare part", () => {
  const z440 = { id: "hp-z440", name: "HP Z440 workstation", group: "whole pc", query: "hp z440", mustInclude: ["z440"] };
  const t140 = { id: "poweredge-t140", name: "Dell PowerEdge T140", group: "server", query: "poweredge t140", mustInclude: ["t140"] };
  const mini = { id: "n100-mini-pc", name: "N100 mini PC", group: "whole pc", query: "n100 mini pc", mustInclude: ["n100"] };
  const gaming = { id: "pc-rtx-3060-12gb", name: "Gaming PC with RTX 3060 12GB", group: "whole pc", query: "gaming pc rtx 3060", mustInclude: ["3060"] };
  const gen10 = { id: "microserver-gen10-plus", name: "HP MicroServer Gen10 Plus", group: "server", query: "microserver gen10 plus", mustInclude: ["gen10"] };
  const tiny = { id: "thinkcentre-m720q", name: "ThinkCentre M720q Tiny", group: "whole pc", query: "m720q", mustInclude: ["m720q"] };
  const hidden: [Record<string, unknown>, string][] = [
    [workstation, "Dell Precision 5820 W-2135 950W PSU"],
    [workstation, "Dell Precision 5820 Tower 950W Power Supply 0DPC2W - Xeon W-2135 Tested"],
    [z440, "Z440 heatsink E5-1650 v3"],
    [z440, "HP Z440 700W Power Supply 719795-005 Xeon E5-2680 v4 Workstation"],
    [sff, "Dell OptiPlex 7080 SFF 200W PSU Power Supply Windows 11 Ready"],
    [sff, "Dell OptiPlex 7080 SFF 65W Charger Adapter i5-9500T"],
    [t140, "Dell PowerEdge T140 Xeon E-2224 365W PSU 0X4MHP"],
    [t140, "Dell PowerEdge T140 Xeon E-2224 PSU 01MN634"],
    [t140, "Dell PowerEdge T140 365W PSU 54Y8980"],
    [gen10, "HPE MicroServer Gen10 Plus Xeon E-2224 Drive Tray Caddy"],
    [gen10, "HPE MicroServer Gen10 Plus 180W Power Adapter"],
    [gen10, "HPE MicroServer Gen10 Plus PSU"],
    [{ id: "thinkstation-p520", name: "ThinkStation P520 workstation", group: "whole pc", query: "thinkstation p520", mustInclude: ["p520"] }, "Lenovo ThinkStation P520 690W 80 Plus Gold Power Supply"],
    [workstation, "Dell Precision 5820 950W 80+ Gold PSU"],
    [gaming, "RTX 3060 12GB Graphics Card - Pulled from Ryzen 5 5600X Gaming PC"],
    [gaming, "ASUS Dual RTX 3060 12GB GDDR6 GPU from my gaming rig"],
    [mini, "N100 Mini PC 12V 3A Power Adapter Charger"],
    [sff, "Dell OptiPlex 7080 SFF i5-10500 Windows 10 Pro COA Sticker"],
    [tiny, "Lenovo ThinkCentre M720q Tiny Bottom Cover Case i5-8400T"],
    [{ id: "microserver-gen8", name: "HP MicroServer Gen8", group: "server", query: "microserver gen8", mustInclude: ["gen8"] }, "HP MicroServer Gen8 Celeron G1610T 4x LFF Caddy Set"],
    [{ id: "thinkstation-p520", name: "ThinkStation P520 workstation", group: "whole pc", query: "thinkstation p520", mustInclude: ["p520"] }, "Lenovo ThinkStation P520 Xeon W-2135 Processor 3.7GHz 6 Core SR3LN"],
    [z440, "HP Z440 Xeon E5-1620 v3 CPU 3.5GHz"],
    [z440, "HP Z440 heatsink assembly"],
    [z440, "HP Z440 front fan upgrade kit"],
    [z440, "HP Z440 caddies"],
    [sff, "Dell OptiPlex 7080 SFF power supply without PSU cable"],
    [gaming, "RTX 3060 12GB graphics card, ideal gaming PC upgrade"],
    [gaming, "RTX 3060 12GB GPU, Ryzen 5 5600 tested, from my gaming PC"],
    [gaming, "ASUS Dual RTX 3060 12GB GDDR6 GPU"],
    [t140, "Dell PowerEdge T140 Xeon E-2224 Tower Server 365W PSU 0X4MHP"],
    [t140, "Dell PowerEdge T140 Xeon E-2124 Tower Server CPU heatsink"],
    [z440, "HP Z440 Xeon E5-1650 v3 Quadro 700W PSU 719795-005"],
    [{ id: "thinkstation-p520", name: "ThinkStation P520 workstation", group: "whole pc", query: "thinkstation p520", mustInclude: ["p520"] }, "ThinkStation P520 Xeon W-2135 Quadro heatsink 01MN634"],
    [{ id: "thinkstation-p520", name: "ThinkStation P520 workstation", group: "whole pc", query: "thinkstation p520", mustInclude: ["p520"] }, "ThinkStation P520 W-2135 Quadro P2000 690W PSU 54Y8980"],
    [workstation, "Precision 5820 Xeon W-2135 Quadro P2000 5GB, spare heatsink"],
  ];
  for (const [settings, title] of hidden) assert.match(looks(settings, title) ?? "", /spare part/, title);
  const kept: [Record<string, unknown>, string][] = [
    [z440, "HP Z440 Workstation Xeon E5-1650 v4 32GB 512GB SSD Quadro K2200 Win 11 Compatible"],
    [sff, "Dell OptiPlex 7080 SFF i5-10500 16GB 256GB NVMe Win 11 Pro, TPM 2.0 compatible"],
    [tiny, "Lenovo M720q Tiny i5-8500T 16GB 256GB NVMe Win 11 - spare PSU"],
    [tiny, "Lenovo M720q Tiny i5-8500T 16GB 256GB, new replacement fan fitted"],
    [{ id: "precision-3630", name: "Dell Precision 3630 workstation", group: "whole pc", query: "precision 3630", mustInclude: ["3630"] }, "Dell Precision 3630 Workstation i7-8700K, Noctua cooler upgrade"],
    [{ id: "esprimo-d958", name: "Fujitsu Esprimo D958", group: "whole pc", query: "esprimo d958", mustInclude: ["d958"] }, "Fujitsu Esprimo D958 i5-8500 Win 11 Pro, PSU fan replaced"],
    [gaming, "Gaming PC RTX 3060 12GB, Ryzen 5 5600, 650W PSU"],
    [gaming, "Budget gaming rig RTX 3060 12GB, 650W PSU"],
    [mini, "GMKtec N100 Mini PC Fanless Win 11 w/ 12V Charger"],
    [mini, "Mini PC N100 16GB 512GB fanless, heatsink cooled"],
    [sff, "Dell OptiPlex 7080 SFF i5-10500 Win 7 Pro, 200W PSU"],
    [sff, "Dell OptiPlex 7080 SFF i5-10500 Win 8 Pro, 200W PSU"],
    [t140, "Dell PowerEdge T140 Xeon E-2124, 4 bay, 365W PSU"],
    [tiny, "Lenovo M720q Tiny i5-8400T 8GB & 65W charger"],
    [tiny, "Lenovo M720q Tiny Core i5 with 2x 8GB RAM and a 65W PSU"],
    [sff, "OptiPlex 7080 SFF Core i5 & 65W charger"],
    [sff, "OptiPlex 7080 SFF i5-10500, Windows 11 Pro licence"],
    [z440, "HP Z440 Quadro K2200 32GB RAM, Win 11 compatible, 700W PSU"],
  ];
  for (const [settings, title] of kept) assert.equal(looks(settings, title), null, title);
});

test("negations read curly and missing apostrophes and a word between, and context words cover new builds", () => {
  const b450 = { id: "b450-motherboard", name: "B450 motherboard", group: "motherboard", query: "b450 motherboard", mustInclude: ["b450"] };
  const atx = { id: "atx-psu-750w-gold", name: "ATX power supply 750W Gold", group: "power supply", query: "750w gold", mustInclude: ["750w", "gold"] };
  assert.equal(looks(b450, "ASUS B450M-A AM4, won’t take DDR3"), null);
  assert.equal(looks(b450, "ASUS B450M-A AM4, wont take DDR3"), null);
  assert.equal(looks(b450, "ASUS B450M-A, doesn’t support LGA1200"), null);
  assert.equal(looks(atx, "Corsair RM750 750W Gold, isn’t hot-swap"), null);
  assert.match(looks(laptopKit, "Desktop RAM 32GB 2x16GB DDR4 3200 (won't fit laptop SODIMM)") ?? "", /desktop RAM/);
  assert.match(looks(laptopKit, "32GB (2x16GB) DDR4 3200 Desktop Memory - not compatible with laptop") ?? "", /desktop RAM/);
  const b550m = { id: "b550m", name: "B550M motherboard", group: "motherboard", query: "b550m motherboard", mustInclude: ["b550m"] };
  assert.equal(looks(b550m, "MSI MAG B550M Mortar WiFi, moved to a new LGA1700 build"), null);
  const nvme1 = { id: "nvme-1tb", name: "NVMe SSD 1TB", group: "storage", query: "nvme 1tb", mustInclude: ["1tb"] };
  for (const title of ["Kingston A400 1TB M.2 2280 SATA SSD, not PCIe NVMe", "Kingston A400 1TB M.2 SATA SSD (No NVMe)"]) assert.match(looks(nvme1, title) ?? "", /SATA/, title);
});

test("comes-with needs a gap after the word, and numbers before plus or + aren't it", () => {
  const sata = { id: "sata-ssd-1tb", name: "SATA SSD 1TB 2.5 inch", group: "storage", query: "ssd 1tb sata 2.5", mustInclude: ["1tb"] };
  assert.match(looks(sata, "1TB 2.5 Inch Drive Caddy for HP ProLiant") ?? "", /caddy/);
  assert.match(looks(sata, "Drive Caddy & Tray for Dell R640, fits 1TB SSD") ?? "", /caddy/);
  assert.equal(looks(sata, "Crucial MX500 1TB 2.5\" SATA SSD with 2.5 to 3.5 caddy for desktop"), null);
  const b550m = { id: "b550m", name: "B550M motherboard", group: "motherboard", query: "b550m motherboard", mustInclude: ["b550m"] };
  assert.match(looks(b550m, "2x 6 Inch WiFi Antenna for ASUS B550M boards") ?? "", /aerial/);
  const hdd4 = { id: "hdd-4tb", name: "Hard drive 4TB NAS", group: "storage", query: "4tb nas hard drive", mustInclude: ["4tb"] };
  assert.match(looks(hdd4, "HP 3.5 LFF Caddy with 4TB Label for Gen8") ?? "", /caddy/);
  assert.equal(looks(hdd4, "WD Red 4TB NAS HDD & caddy"), null);
  assert.equal(looks(hdd4, "WD Red 4TB NAS HDD x4 in caddies"), null);
});

test("RAM checks read single sticks from a kit, non-registered and ECC said after, and laptop part numbers", () => {
  const twoByEight = { id: "ddr4-2x8gb", name: "DDR4 desktop RAM 2x8GB", group: "ram", query: "ddr4 16gb 2x8gb", mustInclude: ["ddr4"] };
  for (const title of ["Corsair Vengeance LPX 8GB DDR4 3200 (one stick from a 2x8GB kit)", "Kingston 8GB DDR4 3200 Single Stick (pair also listed)"]) assert.match(looks(twoByEight, title) ?? "", /one 8GB stick/, title);
  assert.equal(looks(twoByEight, "Corsair 16GB (2x8GB) DDR4 3200 desktop, single rank"), null);
  assert.equal(looks(twoByEight, "Corsair 8GB DDR4 3200 desktop, 2 pcs"), null);
  for (const title of ["Samsung 32GB 2Rx8 DDR4 2666 Non-Registered ECC M391A4G43MB1", "Micron 32GB DDR4 2666 Not Registered ECC"]) assert.match(looks(rdimm, title) ?? "", /unbuffered/, title);
  const ddr5 = { id: "ddr5-2x16gb", name: "DDR5 desktop RAM 2x16GB", group: "ram", query: "ddr5 32gb 2x16gb", mustInclude: ["ddr5"] };
  for (const title of ["Kingston Fury 32GB (2x16GB) DDR5 6000 ECC built-in", "Kingston Fury 32GB (2x16GB) DDR5 6000 ECC integrated", "Kingston Fury 32GB (2x16GB) DDR5 6000, ECC: N/A"]) assert.equal(looks(ddr5, title), null, title);
  assert.match(looks(twoByEight, "SK Hynix 16GB (2x8GB) DDR4 2666 HMA81GS6 not for desktop") ?? "", /laptop RAM/);
  assert.match(looks(twoByEight, "Samsung 16GB (2x8GB) DDR4 M471A1K43 kit") ?? "", /laptop RAM/);
});

test("CPU checks: the first model named decides, locks said other ways, and negations stay with their word", () => {
  const r7 = { id: "ryzen-7-5800x", name: "AMD Ryzen 7 5800X CPU", group: "cpu", query: "ryzen 7 5800x", mustInclude: ["5800x"] };
  for (const title of ["AMD Ryzen 7 5800X CPU, Dell vendor locked - no returns", "AMD Ryzen 7 5800X, for Dell Alienware only - PSB: No", "AMD Ryzen 7 5800X Lenovo PSB locked, PSB-free version also listed", "AMD Ryzen 7 5800X OEM tray, HP only"]) {
    assert.match(looks(r7, title) ?? "", /one maker's PCs/, title);
  }
  assert.equal(looks(r7, "AMD Ryzen 7 5800X, Lenovo locked? No - PSB free"), null);
  const i7 = { id: "i7-12700", name: "Intel i7-12700 or 12700K CPU", group: "cpu", query: "i7-12700", mustInclude: ["12700"] };
  assert.match(looks(i7, "Intel Core i7-12700 ES CPU (not QS) LGA1700") ?? "", /sample/);
  assert.match(looks(i7, "Intel Core i7-12700 QS LGA1700 12 Core") ?? "", /sample/);
  assert.equal(looks(i7, "Intel i7-12700K boxed, genuine retail, NOT ES/QS"), null);
  assert.equal(looks(i7, "Intel i7-12700K, never ES"), null);
  const i5 = { id: "i5-12400", name: "Intel i5-12400 CPU", group: "cpu", query: "i5-12400", mustInclude: ["12400"] };
  assert.match(looks(i5, "Intel Core i5-12400 F Alder Lake 6 Core") ?? "", /12400F/);
  assert.equal(looks(i5, "Intel Core i5-12400 to suit B660 boards"), null);
  const xeon = { id: "xeon-e-2236", name: "Intel Xeon E-2236 CPU", group: "cpu", query: "xeon e-2236", mustInclude: ["2236"] };
  assert.match(looks(xeon, "Intel Xeon E-2246G 6 Core (E-2236 alternative)") ?? "", /2246G/);
  assert.match(looks(xeon, "Intel Xeon E-2224 4 core, cheaper than E-2236") ?? "", /2224/);
  assert.equal(looks(r7, "AMD Ryzen 7 5800X (or 5800X3D if you prefer)"), null);
});

test("board, storage and power supply checks after the fourth review", () => {
  const b550m = { id: "b550m", name: "B550M motherboard", group: "motherboard", query: "b550m motherboard", mustInclude: ["b550m"] };
  const x570 = { id: "x570-motherboard", name: "X570 motherboard", group: "motherboard", query: "x570 motherboard", mustInclude: ["x570"] };
  assert.match(looks(b550m, "32GB DDR4 3200 RAM Kit for B550M + Thermal Paste") ?? "", /RAM made for that board/);
  assert.match(looks(b550m, "Corsair 32GB DDR4 RAM for MSI B550M boards") ?? "", /RAM made for that board/);
  assert.match(looks(b550m, "ASUS B550M Chipset Fan Replacement + Screws") ?? "", /part for a board/);
  assert.match(looks(x570, "X570 Motherboard Chipset Fan for ASUS ROG Strix") ?? "", /part for a board/);
  assert.match(looks(x570, "ASUS TUF X570-PLUS I/O Shield Backplate for X570") ?? "", /part for a board/);
  assert.match(looks(x570, "X570 Gaming Motherboard WiFi Antenna 2T2R") ?? "", /aerial/);
  assert.equal(looks(b550m, "B550M + Ryzen 5 5600 bundle, AM4"), null);
  const nvme1 = { id: "nvme-1tb", name: "NVMe SSD 1TB", group: "storage", query: "nvme 1tb", mustInclude: ["1tb"] };
  const sata = { id: "sata-ssd-1tb", name: "SATA SSD 1TB 2.5 inch", group: "storage", query: "ssd 1tb sata 2.5", mustInclude: ["1tb"] };
  assert.match(looks(nvme1, "Apple 1TB SSD 655-1993 Original Blade") ?? "", /Apple/);
  assert.match(looks(nvme1, "Genuine Apple 1TB SSD") ?? "", /Apple/);
  assert.match(looks(nvme1, "1TB M.2 NGFF SSD") ?? "", /SATA/);
  assert.match(looks(sata, "WD Blue 1TB 2.5\" SATA Hard Drive HDD 5400rpm - cheaper than SSD!") ?? "", /hard disk/);
  assert.match(looks(sata, "Seagate 1TB 2.5 HDD 7200rpm (not SSD)") ?? "", /hard disk/);
  assert.match(looks(sata, "1TB hybrid 2.5 SATA") ?? "", /hybrid/);
  const atx = { id: "atx-psu-750w-gold", name: "ATX power supply 750W Gold", group: "power supply", query: "750w gold", mustInclude: ["750w", "gold"] };
  assert.equal(looks(atx, "EVGA 750W Gold PSU - redundant power supply from upgrade"), null);
  for (const title of ["Dell 750W 80+ Gold PSU 0Y26KX for R640 R740", "HP 750W Gold Common Slot PSU 1U", "HP 750W Gold Common Slot power supply", "HP 750W Gold PSU 1U", "750W Gold redundant pair", "750W Gold CRPS module"]) {
    assert.match(looks(atx, title) ?? "", /server power supply/, title);
  }
});

test("a CPU named as the old chip, a series, an owner or a cooler part number isn't the chip for sale, and K, X and G need their own search", () => {
  const cpu = (name: string, model: string) => ({ id: `cpu-${model}`, name, group: "cpu", query: model, mustInclude: [model] });
  const kept: [Record<string, unknown>, string][] = [
    [cpu("Intel i7-8700 CPU", "8700"), "Upgrade from i5-8400! Intel Core i7-8700 6 Core"],
    [cpu("Intel i7-8700 CPU", "8700"), "Was in my i3-8100 build - Intel Core i7-8700"],
    [cpu("Intel i7-9700 CPU", "9700"), "Intel i5-9400F to i7-9700 upgrade - Core i7-9700 8 Core LGA1151 CPU"],
    [cpu("AMD Ryzen 5 5600 CPU", "5600"), "Ryzen 5 3600 owners: AMD Ryzen 5 5600 6 core"],
    [cpu("AMD Ryzen 9 5900X CPU", "5900x"), "Replaces Ryzen 7 3700X - AMD Ryzen 9 5900X"],
    [cpu("Intel Xeon E-2236 CPU", "2236"), "Upgrade from E-2124: Intel Xeon E-2236"],
    [cpu("Intel Xeon E-2236 CPU", "2236"), "Intel Xeon E-2200 Series E-2236"],
    [cpu("Intel Xeon E-2236 CPU", "2236"), "Intel Xeon E-2236, faster than E-2224"],
    [cpu("Intel i5-9500 CPU", "9500"), "Intel Stock Cooler E97379 + Core i5-9500"],
    [cpu("Intel i7-12700 CPU", "12700"), "Laminar RM1 cooler (E41997-002) + Core i7-12700"],
  ];
  for (const [settings, title] of kept) assert.equal(looks(settings, title), null, title);
  const hidden: [Record<string, unknown>, string, RegExp][] = [
    [cpu("Intel i5-12600K CPU", "12600k"), "Intel Core i5-12600 (non-K) 6 core", /12600,/],
    [cpu("AMD Ryzen 7 5700X CPU", "5700x"), "AMD Ryzen 7 5700 (not 5700X)", /5700,/],
    [cpu("AMD Ryzen 5 5600G CPU", "5600g"), "AMD Ryzen 5 5600 (5600G without graphics)", /5600,/],
    [cpu("AMD Ryzen 7 5700G CPU", "5700g"), "AMD Ryzen 7 PRO 5750G (5700G equivalent) AM4", /5750G/],
  ];
  for (const [settings, title, says] of hidden) assert.match(looks(settings, title) ?? "", says, title);
});

test("whole machines with storage or Windows keep a part number, and what's said about a part's age or a missing fan isn't a part", () => {
  const t140 = { id: "poweredge-t140", name: "Dell PowerEdge T140", group: "server", query: "poweredge t140", mustInclude: ["t140"] };
  const z440 = { id: "hp-z440", name: "HP Z440 workstation", group: "whole pc", query: "hp z440", mustInclude: ["z440"] };
  const gen8 = { id: "microserver-gen8", name: "HP MicroServer Gen8", group: "server", query: "microserver gen8", mustInclude: ["gen8"] };
  const tiny = { id: "thinkcentre-m720q", name: "ThinkCentre M720q Tiny", group: "whole pc", query: "m720q", mustInclude: ["m720q"] };
  const mini = { id: "n100-mini-pc", name: "N100 mini PC", group: "whole pc", query: "n100 mini pc", mustInclude: ["n100"] };
  const gaming = { id: "pc-rtx-3060-12gb", name: "Gaming PC with RTX 3060 12GB", group: "whole pc", query: "gaming pc rtx 3060", mustInclude: ["3060"] };
  const kept: [Record<string, unknown>, string][] = [
    [t140, "Dell PowerEdge T140 Xeon E-2224 16GB 2x 1TB HDD PERC H330 0R1XFC 365W PSU"],
    [z440, "HP Z440 E5-1650 v4 16GB 256GB SSD Win 10 Pro, 700W PSU 719795-005"],
    [gen8, "HP ProLiant MicroServer Gen8 712317-421 Celeron G1610T 4GB 4-Bay, 4x Caddies"],
    [tiny, "Lenovo M720q Tiny i5-8500T 8GB 256GB - taken out of service 2025"],
    [gaming, "Gaming PC - upgraded from my old build - RTX 3060 12GB, 16GB RAM, 650W PSU"],
    [tiny, "Lenovo M720q Tiny i5-8500T 8GB 256GB SSD, data removed from drive, 65W PSU"],
    [gaming, "Gaming PC RTX 3060 12GB Ryzen 5 5600 - PSU only 6 months old"],
    [mini, "N100 Mini PC 8GB 256GB, no CPU fan, totally silent"],
    [mini, "N100 Mini PC 16GB 512GB, no CPU bottleneck"],
    [tiny, "Lenovo M720q Tiny i5-8400T W10 Pro Activated | 65W PSU"],
    [tiny, "Lenovo M720q Tiny i5-8400T W11P, 65W PSU"],
    [tiny, "Lenovo M720q Tiny i5-8400T Win-11, 65W PSU"],
    [tiny, "Lenovo M720q Tiny i5-8400T Windows® 11, 65W PSU"],
    [tiny, "Lenovo M720q Tiny Core i5 with original Lenovo 90W slim tip charger"],
    [t140, "Dell PowerEdge T140 Xeon E-2124, front bezel included"],
    [gen8, "HP MicroServer Gen8 Celeron G1610T, bezel & key included"],
    [{ id: "precision-3630", name: "Dell Precision 3630 workstation", group: "whole pc", query: "precision 3630", mustInclude: ["3630"] }, "Dell Precision 3630 i7-8700, graphics card included"],
    [gen8, "HP MicroServer Gen8 Xeon+PSU"],
    [gen8, "HP ProLiant MicroServer Gen8 Tower Server 712317-421 Celeron G1610T, 4x caddies"],
    [gaming, "Gaming PC RTX 3060 12GB, 16GB RAM - upgraded from my old PC"],
    [mini, "N100 Mini PC fanless, no CPU fan, totally silent"],
    [t140, "Dell PowerEdge T140 tower server E-2124 16GB, no drives, used in my homelab"],
    [gaming, "Custom built PC, RTX 3060 12GB GPU, Ryzen 7 5700X, 32GB RAM, 1TB SSD"],
  ];
  for (const [settings, title] of kept) assert.equal(looks(settings, title), null, title);
  const hidden: [Record<string, unknown>, string][] = [
    [{ id: "hp-z4-g4", name: "HP Z4 G4 workstation", group: "whole pc", query: "hp z4 g4", mustInclude: ["z4"] }, "HP Z4 G4 Xeon W-2125 Quadro 1000W PSU L07304-001"],
    [gaming, "Gigabyte RTX 3060 12GB Gaming OC GPU - used in my Ryzen 5 5600 PC"],
    [gaming, "RTX 3060 12GB Graphics Card - came out of my i7 gaming PC"],
    [gaming, "MSI RTX 3060 Ventus 12GB GPU"],
    [gaming, "Corsair RM650 650W PSU, used in my i5-12400 RTX 3060 build"],
    [gaming, "Corsair RM650 650W PSU, ideal for an RTX 3060 gaming PC"],
    [sff, "OptiPlex 7080 SFF GPU, GTX 1650 4GB low profile"],
    [sff, "OptiPlex 7080 SFF Low Profile GTX 1650 4GB GPU for i5/i7 PCs"],
    [workstation, "Precision 5820 Tower 950W PSU, Xeon W-2135 + Quadro P4000 supported"],
    [{ id: "thinkcentre-m920s", name: "ThinkCentre M920s SFF", group: "whole pc", query: "m920s", mustInclude: ["m920s"] }, "Lenovo M920s SFF 180W PSU for i5-9500 i7-9700 16GB models"],
    [sff, "512GB M.2 NVMe SSD for Dell OptiPlex 7080 SFF"],
    [sff, "16GB (2x8GB) DDR4 RAM for Dell OptiPlex 7080"],
    [t140, "16GB DDR4 2666 ECC Unbuffered Memory for Dell PowerEdge T140"],
    [{ id: "elitedesk-800-g4-mini", name: "HP EliteDesk 800 G4 Mini", group: "whole pc", query: "elitedesk 800 g4 mini", mustInclude: ["800"] }, "HP EliteDesk 800 G4 Mini 65W Power Adapter, works with Windows 11 PCs"],
    [{ id: "hp-z2-g4", name: "HP Z2 G4 workstation", group: "whole pc", query: "hp z2 g4", mustInclude: ["z2"] }, "HP Z2 G4 Tower Case with 500W PSU and Fans"],
    [{ id: "microserver-gen10-plus", name: "HP MicroServer Gen10 Plus", group: "server", query: "microserver gen10 plus", mustInclude: ["gen10"] }, "HPE MicroServer Gen10 Plus 4x 3.5in Drive Trays"],
  ];
  for (const [settings, title] of hidden) assert.match(looks(settings, title) ?? "", /spare part/, title);
});

test("single-rank kits, a kit named after 1x, and drive trays that come with a drive keep their listings", () => {
  const twoByEight = { id: "ddr4-2x8gb", name: "DDR4 desktop RAM 2x8GB", group: "ram", query: "ddr4 16gb 2x8gb", mustInclude: ["ddr4"] };
  for (const title of ["Corsair 16GB (2x8GB) DDR4 3200 desktop, Single-Rank", "Corsair 16GB (2x8GB) DDR4 3200 desktop, Single-Sided", "1x Corsair Vengeance 16GB Kit (2x8GB) DDR4 3200"]) assert.equal(looks(twoByEight, title), null, title);
  const hdd8 = { id: "hdd-8tb", name: "Hard drive 8TB NAS", group: "storage", query: "8tb nas hard drive", mustInclude: ["8tb"] };
  assert.equal(looks(hdd8, "WD Red Plus 8TB NAS HDD - 2x drive trays for Synology included"), null);
});

test("a search with titleChecks off, or with no group, never hides by its title", () => {
  assert.equal(looks({ ...desktopKit, titleChecks: false }, "2x16GB DDR4 3200 SODIMM laptop RAM"), "its title says laptop RAM, and the search is for desktop RAM");
  assert.equal(matches(search({ ...desktopKit, titleChecks: false }), listing({ title: "2x16GB DDR4 3200 SODIMM laptop RAM" }), now), true);
  assert.equal(whyNot(search(desktopKit), listing({ title: "2x16GB DDR4 3200 SODIMM laptop RAM" }), now), "looks");
  assert.equal(looks({ id: "x", name: "Anything", query: "anything" }, "Precision 5820 heatsink"), null);
});

test("a title check comes after the words and avoid rules, and is named looks", () => {
  const checks = ruleChecks(search({ ...desktopKit, exclude: ["sodimm"] }), listing({ title: "2x16GB DDR4 3200 SODIMM laptop RAM" }), now);
  assert.deepEqual(checks.map((check) => [check.rule, check.setting]), [["words", "exclude"], ["looks", "titleChecks"]]);
  assert.ok(hiddenReasons.includes("looks"));
});

test("a title listing several sizes gets no price per unit unless an option was picked", () => {
  const nvme = search({ id: "nvme-2tb", name: "NVMe SSD 2TB", group: "storage", query: "nvme 2tb", mustInclude: ["2tb"], unit: "TB" });
  assert.equal(unitPrice(nvme, listing({ title: "NVMe SSD 256GB 512GB 1TB 2TB", price: 5000, postage: 0 })), null);
  assert.deepEqual(unitPrice(nvme, listing({ title: "NVMe SSD 256GB 512GB 1TB 2TB", price: 10000, postage: 0, variations: true, option: "2TB" })), { unit: "TB", amount: 2, pence: 5000 });
  assert.deepEqual(unitPrice(nvme, listing({ title: "WD SN770 2TB NVMe", price: 10000, postage: 0 })), { unit: "TB", amount: 2, pence: 5000 });
  const ram = search({ ...desktopKit, unit: "GB" });
  assert.deepEqual(unitPrice(ram, listing({ title: "Kingston 32GB (2x16GB) DDR4 desktop", price: 9600, postage: 0 })), { unit: "GB", amount: 32, pence: 300 });
});

test("the catalogue's new words keep out look-alikes in the RAM, SSD, hard drive, power supply, UPS, cooler, case and card searches, and keep the real thing", async () => {
  const folder = new URL("../../../src/modules/deals/", import.meta.url);
  const catalogue = await readFile(new URL("catalogue.example.json", folder), "utf8");
  const list = readSearches(JSON.stringify({ searches: [], more: ["catalogue.json"] }), ["ebay", "hotukdeals"], { "catalogue.json": catalogue });
  const named = (id: string) => {
    const found = list.searches.find((one) => one.id === id);
    assert.ok(found !== undefined, id);
    return found;
  };
  const reason = (id: string, title: string, price: number) => whyNot(named(id), listing({ title, price, postage: 0 }), now);
  const hidden: [string, string, number, "words" | "looks"][] = [
    ["ddr4-rdimm-32gb", "32GB 4Rx4 PC3L-12800R server memory", 6000, "words"],
    ["ddr4-rdimm-32gb", "32GB DDR3L 1600 server RAM module", 6000, "words"],
    ["ddr4-rdimm-32gb", "32 GB DDR 3 server module 4Rx4", 6000, "words"],
    ["ddr4-rdimm-32gb", "32GB (8x4GB) PC2-6400 fully buffered", 6000, "words"],
    ["ddr4-rdimm-32gb", "H410 motherboard with 32GB DDR4 un-buffered", 7000, "words"],
    ["nvme-2tb", "990 PRO NVMe SSD 1TB 2TB 4TB PCIe 4.0", 11000, "words"],
    ["nvme-2tb", "1080 PRO M.2 NVMe 2TB", 11000, "words"],
    ["nvme-2tb", "980 EVO 2TB M.2 internal SSD", 11000, "words"],
    ["nvme-1tb", "NVMe SSD 512GB 1TB M.2 2280", 5000, "words"],
    ["sata-ssd-1tb", "8x 2.5 inch 1TB SSD in SATA caddy for servers", 7000, "looks"],
    ["hdd-4tb", "WD Red 4TB NAS hard drive job lot", 4000, "words"],
    ["hdd-4tb", "Lot of 3 WD Red 4TB NAS hard drives", 4000, "words"],
    ["intel-i350-t4", "Low profile bracket for Intel I350-T4", 1000, "words"],
    ["lsi-9207-8i", "Full height bracket for LSI 9207-8i", 3000, "words"],
    ["hdd-12tb", "12TB SATA hard drive, SMART caution, 3 reallocated sectors", 15000, "words"],
    ["hdd-8tb", "8TB NAS hard drive, SMART failed, spares", 12000, "words"],
    ["hdd-8tb", "8TB NAS hard drive caddy for Synology", 12000, "looks"],
    ["atx-psu-650w-gold", "Delta 650W 80 Plus Gold hot swap server power supply", 3000, "looks"],
    ["atx-psu-750w-gold", "750W 80 Plus Gold redundant server power supply", 4000, "looks"],
    ["atx-psu-550w-gold", "550W 80+ Gold power supply for Dell Precision 3650", 3500, "words"],
    ["apc-back-ups", "APC Back-UPS 700VA, no batteries", 3500, "words"],
    ["apc-back-ups", "APC SmartSlot interface card", 3000, "words"],
    ["noctua-nh-l9i", "Noctua NA-FD1 fan duct for NH-L9i", 1700, "words"],
    ["fractal-define-7", "Fractal Define 7 accessories kit: ventilated lid and HDD tray kit", 5000, "words"],
    ["fractal-meshify", "Front dust filter for Fractal Meshify C", 3000, "words"],
    ["corsair-4000d", "Corsair 4000D airflow 120mm case fan 1200RPM", 3000, "words"],
    ["lsi-9207-8i", "Fan mount bracket clip for LSI 9207-8i", 1500, "words"],
    ["intel-i350-t4", "2pcs full height bracket compatible with Intel I350-T4", 1000, "words"],
    ["intel-i350-t4", "Intel I350-T4 ML2 mezzanine card", 1500, "words"],
    ["arctic-freezer-36", "2x Arctic 120mm fans from a Freezer 36", 1500, "words"],
    ["b660-motherboard", "ASUS B660M-A D4 LGA1700, PCIe issues", 4000, "words"],
    ["apc-back-ups", "APC AP9607 UPS interface expander", 3200, "words"],
    ["precision-5820", "Dell Precision T5820 CPU0 air baffle", 13000, "looks"],
    ["hp-z440", "HP Z440 700W PSU", 7000, "looks"],
    ["ddr4-sodimm-2x16gb", "16GB DDR4 3200 SODIMM 2x8GB kit", 4500, "looks"],
    ["ryzen-7-5800x", "AMD Ryzen 7 5800X PSB vendor locked to Dell", 13000, "looks"],
    ["b550m", "32GB DDR4 3200 for ASUS B550M-A motherboard", 6000, "looks"],
    ["b760m-ddr4", "WiFi antenna for MSI B760M DDR4 motherboard", 6000, "looks"],
    ["atx-psu-750w-gold", "HPE 750W Gold Flex Slot hot plug power supply", 4000, "looks"],
    ["atx-psu-650w-gold", "Supermicro PWS-651-1R 650W Gold", 4000, "looks"],
    ["elitedesk-800-g4-mini", "HP EliteDesk 800 G4 Mini 65W charger power adapter", 9000, "looks"],
    ["hp-z440", "HP Z440 workstation memory cooling fan kit", 9000, "looks"],
    ["c246-motherboard", "I/O shield for Supermicro X11SCH-F C246", 9000, "looks"],
    ["x570-motherboard", "X570 chipset fan replacement for ASUS X570", 9000, "looks"],
    ["poweredge-t140", "Dell PowerEdge T140 3.5in drive caddy tray x4", 20000, "looks"],
  ];
  for (const [id, title, price, rule] of hidden) assert.equal(reason(id, title, price), rule, `${id}: ${title}`);
  const kept: [string, string, number][] = [
    ["ddr4-rdimm-32gb", "Samsung 32GB 2Rx4 PC4-2666V-R DDR4 RDIMM ECC", 6000],
    ["nvme-2tb", "Samsung 990 PRO 2TB NVMe M.2", 13000],
    ["nvme-1tb", "WD Black SN770 1TB NVMe M.2", 6000],
    ["sata-ssd-1tb", "Crucial MX500 1TB 2.5 SATA SSD", 6000],
    ["hdd-4tb", "WD Red Plus 4TB NAS hard drive 5400rpm", 4000],
    ["atx-psu-650w-gold", "Corsair RM650 650W 80 Plus Gold fully modular ATX", 4500],
    ["apc-back-ups", "APC Back-UPS BX700U 700VA with new battery", 6000],
    ["noctua-nh-l9i", "Noctua NH-L9i low profile CPU cooler", 2500],
    ["fractal-meshify", "Fractal Design Meshify C ATX mid tower case", 5000],
    ["corsair-4000d", "Corsair 4000D Airflow mid tower case with 2 fans", 5000],
    ["lsi-9207-8i", "LSI 9207-8i HBA IT mode with SAS cables", 3000],
    ["intel-i350-t4", "Intel I350-T4 quad port gigabit PCIe network card", 2500],
    ["arctic-freezer-36", "ARCTIC Freezer 36 CPU cooler AM4 AM5 LGA1700", 2000],
    ["precision-5820", "Dell Precision 5820 Xeon W-2135 32GB RAM 512GB SSD", 30000],
    ["hp-z440", "HP Z440 Xeon E5-1650 v3 32GB RAM 512GB SSD with 700W PSU", 15000],
    ["b660-motherboard", "MSI PRO B660M-A DDR4, fully working, no issues", 7000],
    ["hdd-4tb", "WD Red 4TB NAS drive, 0 reallocated sectors, no bad sectors", 4000],
    ["fractal-define-7", "Fractal Define 7 case, boxed with all accessories", 9000],
    ["fractal-meshify", "Fractal Meshify C with magnetic dust filters on the front", 5000],
    ["corsair-4000d", "Corsair 4000D Airflow with 3 extra case fans", 6000],
    ["intel-i350-t4", "Intel I350-T4 quad port with low profile bracket", 2500],
    ["lsi-9207-8i", "LSI 9207-8i IT mode, full height bracket", 3000],
    ["intel-i350-t4", "Intel I350-T4 4-port NIC, full height bracket for standard PCs", 2500],
    ["intel-i350-t4", "Intel I350-T4 quad port NIC with low profile PCI bracket", 2500],
    ["hdd-4tb", "WD Red 4TB NAS hard drive, lot number on label", 4000],
    ["sata-ssd-1tb", "Samsung 870 EVO 1TB SATA 2.5 SSD + 2.5 to 3.5 SATA caddy", 7000],
    ["apc-back-ups", "APC Back-UPS 700VA with USB interface", 6000],
    ["sata-ssd-1tb", "Samsung 870 EVO 1TB SATA SSD with 3.5in caddy", 6500],
    ["atx-psu-650w-gold", "Corsair RM650 650W Gold, used in my home server", 4500],
    ["nvme-2tb", "WD Black SN850X 2TB NVMe with heatsink for PS5", 13000],
    ["nvme-1tb", "Samsung 990 PRO 1TB NVMe with heatsink for PS5 and PC", 8000],
    ["hdd-4tb", "WD Red Plus 4TB NAS hard drive, no SMART warnings", 4000],
    ["ddr4-rdimm-32gb", "Samsung 32GB DDR4 PC25600 3200MHz ECC REG RDIMM", 8000],
    ["ddr4-rdimm-32gb", "Samsung 32GB DDR4 2666 RDIMM, tested in a Supermicro X11 motherboard", 8000],
    ["ddr4-rdimm-32gb", "Hynix 32GB PC4-2400T-R RDIMM server memory, not compatible with desktop PCs", 8000],
    ["sata-ssd-1tb", "Samsung 870 EVO 1TB SATA 2.5 SSD, upgrade for MacBook Pro 2012 / iMac", 7000],
    ["atx-psu-750w-gold", "Corsair RM750x 750W Gold, not hot-swap, 10 years warranty", 6000],
    ["sfx-psu", "Corsair SF750 SFX Platinum 750W, perfect for 2U and ITX builds", 7000],
    ["b550-atx", "MSI B550-A PRO AM4 ATX motherboard (not LGA1200)", 8000],
    ["b550m", "ASUS TUF Gaming B550M-PLUS WiFi antenna, IO shield, box", 7000],
    ["i5-9500", "Intel Core i5-9500 6 core, not a mobile chip", 3500],
    ["precision-5820", "Dell Precision 5820 Tower W-2135 32GB, no drives, 950W power supply", 25000],
    ["poweredge-t140", "Dell PowerEdge T140 Xeon E-2224 32GB UDIMM, PERC H330, 365W PSU, no disks", 20000],
    ["pc-rtx-3060-12gb", "RTX 3060 12GB gaming PC 16GB RAM 1TB NVMe 600W PSU", 40000],
    ["optiplex-7080-sff", "Dell OptiPlex 7080 SFF 10th Gen Intel 16GB 256GB SSD, 200W PSU", 15000],
    ["hp-z4-g4", "HP Z4 G4 Xeon W-2125 32GB 512GB, NVIDIA T1000 4GB graphics card", 30000],
    ["ddr4-2x8gb", "16GB (2x8GB) DDR4 3200 desktop, signed for (reg post)", 3500],
    ["b760m-ddr4", "Gigabyte B760M DS3H DDR4 LGA1700, I/O shield, box", 9000],
    ["b450-motherboard", "ASUS PRIME B450M-A II AM4 DDR4 mATX, won't take DDR3", 5000],
  ];
  for (const [id, title, price] of kept) assert.equal(reason(id, title, price), null, `${id}: ${title}`);
});

test("a size counts in a one-stick title, 1x16GB, and other kits are still only themselves", () => {
  assert.ok(hasPhrase("Corsair 16GB (1x16GB) DDR4", "1x16gb"));
  assert.ok(hasPhrase("Corsair Vengeance 1x16GB DDR4", "16gb"));
  assert.ok(hasPhrase("Corsair Vengeance 1x 16 GB DDR4", "1x16gb"));
  assert.ok(!hasPhrase("Corsair Vengeance 2x16GB DDR4", "16gb"), "two of them is a 32GB kit");
  assert.ok(!hasPhrase("Corsair Vengeance 11x16GB DDR4", "16gb"));
  assert.ok(hasPhrase("Samsung 1Rx8 PC4", "1rx8"));
});

test("no power is faulty, but no power cable only means the cable isn't in the box", () => {
  const avoided = (title: string, name = "faulty") => avoidWord(title, avoidLists[name]);
  for (const faulty of ["Dell OptiPlex 7070 no power", "Dell OptiPlex, NO POWER, as seen", "HP Z2 no power when plugged in", "Dell no power cable, no power either", "Dell OptiPlex 7070 NO POWER, charger included", "ThinkPad No Power / Charger included", "HP Mini NO POWER - charger included", "NUC (no power) adapter with it"]) assert.equal(avoided(faulty), "no power", faulty);
  for (const fine of ["Dell OptiPlex 7070 (no power cable)", "Dell OptiPlex no power lead", "ThinkCentre Tiny, no power adapter", "HP Mini no power adaptors", "NUC no power brick", "Dell no power cord", "Dell NO-POWER-CABLE", "Dell no  power  lead"]) assert.equal(avoided(fine), undefined, fine);
  assert.equal(avoided("Dell OptiPlex no power supply"), undefined);
  assert.equal(avoided("Dell OptiPlex no power supply", "incomplete"), "no power supply");
});

test("a title's words are worked out once, however many phrases it's held against, and only so many are kept", () => {
  const real = String.prototype.normalize;
  let worked = 0;
  String.prototype.normalize = function counted(this: string, ...given: []) {
    worked += 1;
    return real.apply(this, given);
  };
  const taken = () => {
    const now = worked;
    worked = 0;
    return now;
  };
  try {
    const phrases = Array.from({ length: 40 }, (_, index) => `made up fault ${index}`);
    assert.equal(avoidWord("Counted title one, 32GB", phrases), undefined);
    assert.equal(taken(), 41, "the title and each phrase once");
    assert.equal(avoidWord("Counted title two, 32GB", phrases), undefined);
    assert.equal(taken(), 1, "the phrases are known by now");
    assert.equal(avoidWord("Counted title two, made up fault 39", phrases), "made up fault 39");
    assert.equal(taken(), 1);
    offEbaySign("A first look, so every phrase is known");
    taken();
    assert.equal(offEbaySign("Counted title three"), null);
    assert.equal(taken(), 1);
    const long = "Works well and is sold as seen. ".repeat(40);
    assert.ok(long.length > shortWords);
    assert.equal(offEbaySign(long), null);
    assert.equal(taken(), 1, "a long description too");
    assert.equal(plainWords(`${long}Cash only`).endsWith(" cash only "), true);
    assert.equal(plainWords(long).endsWith(" as seen "), true, "the last long one is never given for another");
    taken();
    for (let index = 0; index < mostWordsKept * 2 + 2; index += 1) plainWords(`Other title ${index}`);
    taken();
    assert.equal(plainWords("Counted title two, 32GB"), " counted title two 32 gb ");
    assert.equal(taken(), 1, "the ones not asked for lately were let go");
  } finally {
    String.prototype.normalize = real;
  }
});
