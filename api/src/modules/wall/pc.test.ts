import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { DealWatcher, MatchedListing, MatchGroup, SearchStatus } from "../deals/watcher.js";
import type { Drawer } from "../parts/drawer.js";
import { readBuild, nullFacts, type Build } from "../pc/model.js";
import type { Saved } from "../pc/store.js";
import { missingOf, noPrices, pcPrices, pcWallPage, shapesOnly } from "./pc.js";

const now = new Date("2026-12-19T12:00:00Z");
const ebayPrice = 12345;

function example(): Build {
  return {
    v: 1,
    parts: [
      { id: "case1", kind: "case", name: "Example tower case", ref: null, guess: false, have: "owned", paid: 2500, at: null, facts: nullFacts("case") },
      { id: "board1", kind: "board", name: "Example B550 board", ref: null, guess: false, have: "bought", paid: 9000, at: "tray", facts: { ...nullFacts("board"), size: "ATX" } },
      { id: "cpu1", kind: "cpu", name: "Example Ryzen 5 5600G", ref: null, guess: false, have: "need", paid: null, at: "socket", facts: { ...nullFacts("cpu"), graphics: true } },
      { id: "mem1", kind: "memory", name: "Example 32GB kit", ref: null, guess: false, have: "owned", paid: null, at: null, facts: { ...nullFacts("memory"), sticks: 2 } },
      { id: "psu1", kind: "psu", name: "Example 550W supply", ref: null, guess: false, have: "need", paid: null, at: "psu-bay", facts: nullFacts("psu") },
    ],
    plugs: [{ id: "c1", kind: "atx24", from: "psu1", to: "board1.atx24" }],
    standoffs: true,
    budget: 50000,
  };
}

const open: Saved = { id: "0123abcd", name: "Example desk PC", rev: 3, changed: now.toISOString(), by: "phone", build: example() };

function status(id: string, group: string, query: string, extra: Partial<SearchStatus> = {}): SearchStatus {
  return { id, name: `Example ${id}`, group, kind: null, why: null, on: true, source: "ebay", query, everyMinutes: 30, lastChecked: now.toISOString(), watchingSince: now.toISOString(), matches: 1, total: 1, complete: true, problem: null, snoozed: false, snoozedUntil: null, alertsToday: 0, alertsPerDay: null, guidePrice: null, hidden: null, options: null, notes: [], callsToday: 0, health: [], ...extra };
}

function listing(id: string, total: number): MatchedListing {
  return { id, title: `Seller title ${id}`, price: total, postage: 0, postageMissing: null, spare: false, total, condition: "Used", buying: ["FIXED_PRICE"], url: `https://www.ebay.co.uk/itm/${id}`, listedAt: null, endsAt: null, firstSeen: null, bids: null, sellerType: "private", sellerPercent: 99, sellerFeedback: 10, topRated: null, country: "GB", city: "Sometown", postcode: "ZZ9***", summary: "summary words", variations: false, option: null, detailsMatch: null, place: 1, underGuide: null, great: false, perUnit: null, cautions: [] };
}

function watcher(asked: string[]): DealWatcher {
  const searches = [status("cpu", "cpu", "ryzen 5 5600g"), status("psu", "power supply", "550w")];
  const fake = {
    status: () => {
      asked.push("status");
      return { lastRun: now.toISOString(), problems: [] };
    },
    searches: () => {
      asked.push("searches");
      return searches;
    },
    matches: (): MatchGroup[] => {
      asked.push("matches");
      return [
        { id: "cpu", name: "cpu", group: "cpu", kind: null, why: null, source: "ebay", checkedAt: now.toISOString(), count: 1, guidePrice: null, listings: [listing("111", ebayPrice)] },
        { id: "psu", name: "psu", group: "power supply", kind: null, why: null, source: "ebay", checkedAt: now.toISOString(), count: 1, guidePrice: null, listings: [listing("222", 4321)] },
      ];
    },
  };
  return new Proxy(fake, { get: (target, key) => (key in target ? target[key as keyof typeof target] : () => assert.fail(`the wall's page asked the watcher for ${String(key)}`)) }) as unknown as DealWatcher;
}

function drawer(asked: string[], fails = false): Drawer {
  const fake = {
    view: async () => {
      asked.push("drawer");
      if (fails) throw new Error("Example failure");
      return { parts: [], kinds: 0, missing: 0, most: 500 };
    },
  };
  return new Proxy(fake, { get: (target, key) => (key in target ? target[key as keyof typeof target] : () => assert.fail(`the wall's page asked the drawer for ${String(key)}`)) }) as unknown as Drawer;
}

test("the page is the open build with its name, what's missing, its counts and the total, in exactly these keys", () => {
  const page = pcWallPage(open, false, noPrices);
  assert.deepEqual(Object.keys(page).sort(), ["build", "guest", "kind", "missing", "name", "parts", "total"]);
  assert.deepEqual([page.kind, page.guest, page.name], ["pc", false, "Example desk PC"]);
  assert.deepEqual(page.missing, ["CPU cooler", "drive"]);
  assert.deepEqual(page.parts, { all: 5, fitted: 4, toBuy: 2 });
  assert.equal(page.build, open.build);
  assert.ok("build" in readBuild(page.build), "what the wall is sent still passes the model");
});

test("what's missing: a boxed cooler counts, a graphics card is missing only when the CPU has none", () => {
  const build = example();
  assert.deepEqual(missingOf({ ...build, parts: [] }), ["case", "motherboard", "CPU", "CPU cooler", "memory", "drive", "power supply"]);
  const cpu = build.parts.find((part) => part.kind === "cpu");
  assert.ok(cpu !== undefined && cpu.kind === "cpu");
  cpu.facts = { ...cpu.facts, cooler: true, graphics: false };
  assert.deepEqual(missingOf(build), ["drive", "graphics card"]);
  cpu.facts = { ...cpu.facts, cooler: null, graphics: null };
  assert.deepEqual(missingOf(build), ["CPU cooler", "drive"], "can't tell isn't missing");
});

test("with prices off the total is only what's been paid, and says so", () => {
  const total = pcWallPage(open, false, noPrices).total;
  assert.deepEqual(total, { spent: 11500, paidParts: 2, unpaidParts: 1, toBuy: null, priced: 0, unpriced: 2, guessed: 0, budget: 50000, left: 38500, prices: "off" });
});

test("with the deal watcher's page on, today's best prices are read from its memory and added for the parts still needed", async () => {
  const asked: string[] = [];
  const prices = await pcPrices({ watcher: watcher(asked), drawer: drawer(asked), now });
  assert.deepEqual([...new Set(asked)].sort(), ["drawer", "matches", "searches", "status"]);
  const total = pcWallPage(open, false, prices).total;
  assert.deepEqual(total, { spent: 11500, paidParts: 2, unpaidParts: 1, toBuy: ebayPrice + 4321, priced: 2, unpriced: 0, guessed: 0, budget: 50000, left: 50000 - 11500 - ebayPrice - 4321, prices: "live" });
  assert.deepEqual(await pcPrices({ now }), noPrices, "no watcher, no prices");
  const broken = await pcPrices({ watcher: watcher([]), drawer: drawer([], true), now });
  assert.ok("live" in broken && broken.live.drawer.length === 0, "an unreadable drawer still leaves the watcher's prices");
});

test("guest mode: no build name, no part names, no money and never an eBay price, but the shape and what's missing stay", async () => {
  const prices = await pcPrices({ watcher: watcher([]), drawer: drawer([]), now });
  const page = pcWallPage(open, true, prices);
  assert.deepEqual([page.guest, page.name, page.total], [true, null, null]);
  assert.deepEqual(page.missing, ["CPU cooler", "drive"]);
  assert.deepEqual(page.parts, { all: 5, fitted: 4, toBuy: 2 });
  assert.ok(page.build !== null && "build" in readBuild(page.build));
  assert.deepEqual(page.build?.parts.map((part) => part.name), ["Case", "Motherboard", "CPU", "Memory", "Power supply"]);
  assert.ok(page.build?.parts.every((part) => part.paid === null && part.have === "need" && part.ref === null));
  assert.equal(page.build?.budget, null);
  const text = JSON.stringify(page);
  for (const hidden of [String(ebayPrice), "4321", "Example", "11500", "50000", "2500", "9000"]) assert.ok(!text.includes(hidden), `${hidden} isn't on the guest page`);
  assert.deepEqual(shapesOnly(open.build).plugs, open.build.plugs);
  assert.equal(open.build.parts[0]?.name, "Example tower case", "the saved build is left as it was");
});

test("with nothing open the page says so with nulls", () => {
  assert.deepEqual(pcWallPage(null, false, noPrices), { kind: "pc", guest: false, name: null, build: null, missing: [], parts: null, total: null });
  assert.deepEqual(pcWallPage(null, true, noPrices), { kind: "pc", guest: true, name: null, build: null, missing: [], parts: null, total: null });
});

test("the page's file only reads: nothing written, saved or logged", () => {
  const source = readFileSync(new URL("../../../src/modules/wall/pc.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /node:fs|writeFile|appendFile|localStorage|\.log\(|\bnote\(|console\./);
  assert.doesNotMatch(source, /(^|[^:])\/\/|\/\*/m, "no comments");
});
