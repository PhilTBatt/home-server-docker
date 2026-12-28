import assert from "node:assert/strict";
import { test } from "node:test";
import { lookingOrder, spareIn } from "./looking.js";
import { readSearches, type Search } from "./searches.js";
import type { Listing } from "./source.js";

function search(extra: Record<string, unknown> = {}): Search {
  return readSearches(JSON.stringify({ searches: [{ id: "roomba", name: "Roombas", group: "electronics", switch: "off", query: "roomba (620, 630, 650)", guidePrice: 25, ...extra }] }), ["ebay"]).searches[0];
}

function listing(id: string, title: string, price: number, listedAt: string | null, extra: Partial<Listing> = {}): Listing {
  return { id, title, price, postage: 0, condition: "Used", conditionId: "3000", buying: ["FIXED_PRICE"], country: "GB", listedAt, endsAt: null, bids: null, sellerPercent: 99, sellerFeedback: 50, url: `https://www.ebay.co.uk/itm/${id}`, ref: null, sellerType: "private", topRated: null, postageType: null, city: null, postcode: null, summary: null, variations: false, detailsMatch: null, ...extra };
}

test("a title for a spare part or an accessory is told from the whole thing", () => {
  const whole = [
    "iRobot Roomba 620 robot vacuum cleaner spares or repair",
    "Roomba 650 with charger and dock, working",
    "Roomba 630 + docking station + spare brushes",
    "iRobot Roomba 620 no battery untested",
    "Roomba 650 needs new battery otherwise great",
    "Roomba 630 battery dead, no charger",
    "Roomba 650 w/ charging dock & remote",
    "Roomba 620 faulty for spares or repairs",
    "Roomba 650 case cracked but works",
    "Joblot 2 x Roomba 620 and 650 for parts",
    "Roomba 630 robot hoover for pet hair",
    "Roomba 650 white, dock, charger and remote",
    "Roomba 620 side brush motor not working",
    "Roomba 630 broken brush deck, rest works",
    "Roomba 650 battery cover missing",
  ];
  for (const title of whole) assert.equal(spareIn(search(), title), null, title);
  const spare: [string, string][] = [
    ["Battery for iRobot Roomba 620 630 650", "for irobot roomba"],
    ["Brush kit fits Roomba 620 650", "fits roomba"],
    ["Replacement filters compatible with Roomba 650", "compatible with roomba"],
    ["iRobot Roomba 620 filters x6", "filters"],
    ["Genuine Roomba 650 charging dock", "charging dock"],
    ["Roomba 630 side brush", "brush"],
    ["Roomba 620 owners manual", "manual"],
  ];
  for (const [title, word] of spare) assert.equal(spareIn(search(), title), word, title);
});

test("a part sold for a kind of board or a robot is the part itself, not a spare for one", () => {
  const screens = search({ query: "(oled, tft) arduino" });
  assert.equal(spareIn(screens, "0.96 OLED display module for Arduino and Raspberry Pi"), null);
  assert.equal(spareIn(screens, "OLED case for Arduino"), "case");
});

test("a part the search is for isn't called a spare part, and nor is one its own words name", () => {
  const nunchuk = search({ query: "wii nunchuk cable" });
  assert.equal(spareIn(nunchuk, "Nintendo Wii nunchuk cable white"), null);
  assert.equal(spareIn(nunchuk, "Nintendo Wii nunchuk cable strap"), "strap");
  assert.equal(spareIn(search({ query: "till (keyboard, printer)", mustInclude: ["stand"] }), "Till printer stand"), null);
});

test("whole things at or under my price come first, newest first, then dearer ones, then what looks like a spare part, however cheap", () => {
  const found = [
    listing("1", "Roomba 620 side brush", 100, "2026-12-28T10:00:00.000Z"),
    listing("2", "Roomba 650", 2000, "2026-12-20T10:00:00.000Z"),
    listing("3", "Roomba 650 boxed", 4000, "2026-12-28T11:00:00.000Z"),
    listing("4", "Roomba 630", 2500, "2026-12-27T10:00:00.000Z"),
    listing("5", "Roomba 630 auction", 99, "2026-12-28T11:30:00.000Z", { buying: ["AUCTION"] }),
    listing("6", "Roomba 620 with options", 500, "2026-12-28T09:00:00.000Z", { variations: true }),
    listing("7", "Roomba 620 no date", 1000, null),
  ];
  assert.deepEqual(lookingOrder(search(), found).map((one) => one.id), ["4", "2", "7", "5", "3", "6", "1"]);
  assert.deepEqual(lookingOrder(search({ guidePrice: undefined }), found).map((one) => one.id), ["5", "3", "6", "4", "2", "7", "1"], "with no price of mine, newest first");
  assert.deepEqual(found.map((one) => one.id), ["1", "2", "3", "4", "5", "6", "7"], "what it's given isn't moved about");
});
