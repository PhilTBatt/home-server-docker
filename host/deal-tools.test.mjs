import { test } from "node:test";
import assert from "node:assert/strict";
import { farUnder, idsToRead, pounds, report } from "./deal-audit.mjs";
import { render } from "./deal-report.mjs";

const search = (id, extra = {}) => ({ id, name: `Name of ${id}`, group: "ram", on: true, everyMinutes: 60, lastChecked: "2026-12-03T01:14:00.000Z", matches: 2, total: 9, complete: true, guidePrice: 10000, hidden: {}, callsToday: 1, health: [], snoozed: false, problem: null, ...extra });
const listing = (id, extra = {}) => ({ id, title: `Made-up title ${id}`, price: 5000, postage: 0, total: 5000, condition: "Used", buying: ["FIXED_PRICE"], sellerType: "business", sellerPercent: 99.5, sellerFeedback: 500, topRated: false, variations: false, option: null, detailsMatch: null, underGuide: 10, great: false, perUnit: null, cautions: [], listedAt: "2026-12-01T10:00:00.000Z", country: "GB", ...extra });

test("prices are pence, shown as pounds", () => {
  assert.equal(pounds(13800), "£138.00");
  assert.equal(pounds(5), "£0.05");
  assert.equal(pounds(null), "£?");
});

test("the audit reads hidden examples only for switched-on searches the title checks hid something in, with safe ids", () => {
  const searches = [
    search("a", { hidden: { looks: 3 } }),
    search("b", { hidden: { words: 2 } }),
    search("c", { on: false, hidden: { looks: 1 } }),
    search("d; rm -rf ~", { hidden: { looks: 1 } }),
    search("e", { hidden: { looks: 0 } }),
    search("f-2", { hidden: { looks: 1 } }),
  ];
  assert.deepEqual(idsToRead(searches), ["a", "f-2"]);
  assert.deepEqual(idsToRead({ error: "The deal watcher is switched off" }), []);
});

test("the audit lists what the title checks hid, most first, with examples only when titles are shown", () => {
  const data = {
    searches: [search("a", { hidden: { looks: 1, words: 2 } }), search("b", { hidden: { looks: 4 }, matches: 1 }), search("c")],
    matches: [],
    hidden: [{ id: "b", examples: { looks: ["Made-up PSU title", "Made-up\u001b[31m baffle"] } }, { error: "That isn't one of the searches" }],
  };
  const shown = report(data, true);
  assert.match(shown[0], /3 searches on, the title checks hid 5 listings in 2 of them/);
  const b = shown.findIndex((line) => line.startsWith("  b (Name of b): 4 hidden of 5 read"));
  const a = shown.findIndex((line) => line.startsWith("  a (Name of a): 1 hidden of 5 read"));
  assert.ok(b > 0 && a > b, shown.join("\n"));
  assert.equal(shown[b + 1], "      Made-up PSU title");
  assert.equal(shown[b + 2], "      Made-up [31m baffle", "control characters never reach the terminal");
  const bare = report(data, false);
  assert.ok(!bare.some((line) => line.includes("Made-up")));
});

test("the audit lists matches half or more under their guide price, furthest under first, and says none when there are none", () => {
  const groups = [
    { id: "a", listings: [listing("1", { underGuide: 49 }), listing("2", { underGuide: 63, total: 12865 }), listing("3", { underGuide: null })] },
    { id: "b", listings: [listing("4", { underGuide: 50 })] },
  ];
  assert.deepEqual(farUnder(groups).map((found) => found.listing.id), ["2", "4"]);
  const lines = report({ searches: [search("a")], matches: groups, hidden: [] }, true);
  assert.ok(lines.includes("    £128.65  63% under  a  2"), lines.join("\n"));
  assert.ok(report({ searches: [search("a")], matches: [], hidden: [] }, true).filter((line) => line === "  none").length === 2);
});

test("the audit says what the API said when the watcher is off", () => {
  assert.deepEqual(report({ searches: { error: "The deal watcher is switched off" } }, true), ["The API said: The deal watcher is switched off"]);
  assert.ok(report({ searches: [search("a")], matches: { error: "nope" }, hidden: [] }, true).includes("  The API said: nope"));
});

test("the report shows status, every switched-on search on one line and each search's matches with pounds, cautions and auction details", () => {
  const lines = render({
    status: { lastRun: "2026-12-03T01:54:00.000Z", callsToday: 211, callsPerDay: 3000, alertsToday: 60, alertsPerDay: 60, problems: [], note: null, seen: "memory", ai: true },
    searches: [search("ddr4-2x16gb", { hidden: { looks: 2, words: 0, avoid: 7 }, health: [{ kind: "mostlyHidden", text: "x" }] }), search("off-one", { on: false })],
    matches: [
      { id: "ddr4-2x16gb", name: "DDR4 desktop RAM 2x16GB", group: "ram", checkedAt: "2026-12-03T01:14:00.000Z", count: 2, guidePrice: 10000, listings: [
        listing("111", { total: 8999, postage: 0, perUnit: { unit: "GB", amount: 32, pence: 281 }, underGuide: 10 }),
        listing("222", { total: 4000, postage: null, buying: ["AUCTION"], bids: 3, endsAt: "2026-12-04T20:00:00.000Z", variations: true, cautions: ["postage isn't shown, so it may be collection only"], country: "DE", title: "Made-up\u0007 title" }),
      ] },
      { id: "empty", name: "Empty", listings: [] },
    ],
  });
  assert.match(lines[2], /eBay calls 211\/3000, alerts 60\/60, seen memory, ai true/);
  assert.ok(lines.some((line) => line === "  1 on, 1 off (off ones not listed)"));
  assert.ok(lines.some((line) => line.startsWith("  ddr4-2x16gb | 2/9 | ok | 60m | £100.00 | 12-03 01:14 | 1 | looks 2, avoid 7 | mostlyHidden")), lines.join("\n"));
  assert.ok(!lines.some((line) => line.includes("off-one")));
  const text = lines.join("\n");
  assert.match(text, /£89\.99 \| free post \| 10% under \| £2\.81\/GB \| Used \| business 99\.5%\/500/);
  assert.match(text, /£40\.00 \| post \? \| 10% under .*AUCTION 3 bids, ends 12-04 20:00 \| options, lowest shown \| from DE \| cautions: postage isn't shown/);
  assert.match(text, /222 Made-up title/);
  assert.ok(!text.includes("\u0007"));
  assert.ok(!text.includes("Empty"));
});

test("the report says why a search is worth it, beside the search and its matches", () => {
  const lines = render({ status: {}, searches: [search("servos", { why: "servos to\u0007 move an arm" }), search("plain")], matches: [{ id: "servos", name: "Servos", group: "electronics", checkedAt: null, count: 1, guidePrice: null, why: "servos to move an arm", listings: [listing("1")] }] });
  assert.equal(lines.filter((line) => line.endsWith("worth it for: servos to move an arm")).length, 2, lines.join("\n"));
  assert.equal(lines.filter((line) => line.includes("worth it for")).length, 2);
});

test("the report says what the API said for each part when the watcher is off", () => {
  const off = { error: "The deal watcher is switched off" };
  const lines = render({ status: off, searches: off, matches: off });
  assert.equal(lines.filter((line) => line === "  The deal watcher is switched off").length, 3);
});
