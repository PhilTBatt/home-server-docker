import assert from "node:assert/strict";
import { test } from "node:test";
import type { Notification } from "../notify/notifier.js";
import { ebayMessages } from "./ebay.js";
import { askedFor, askedName, fitScan, gathered, placed, scanCost, scanListingsEach, scanNotesRead, scanShown } from "./scan.js";
import { readSearches, type Search } from "./searches.js";
import { SourceError, type FullListing, type Listing, type Source } from "./source.js";
import { emptyMemory, readMemory, writeMemory, type Store } from "./store.js";
import { createDealWatcher } from "./watcher.js";

const start = Date.parse("2026-11-18T12:00:00.000Z");
const at = (minutes: number) => new Date(start + minutes * 60_000);

function item(n: number, title: string, extra: Partial<Listing> = {}): Listing {
  const id = String(110_000_000_000 + n);
  return { id, title, price: 1000, postage: 0, condition: "Used", conditionId: "3000", buying: ["FIXED_PRICE"], country: "GB", listedAt: at(-n).toISOString(), endsAt: null, bids: null, sellerPercent: 99, sellerFeedback: 50, url: `https://www.ebay.co.uk/itm/${id}`, ref: `v1|${id}|0`, sellerType: "private", topRated: null, postageType: null, city: null, postcode: null, summary: null, variations: false, detailsMatch: null, ...extra };
}

function fullOf(listing: Listing, extra: Partial<FullListing> = {}): FullListing {
  return { listing, subtitle: null, description: "Sold as seen.", conditionNote: `note ${listing.id}`, categoryPath: null, brand: null, model: null, specifics: [], returns: null, postageOptions: [], collection: "none", inStock: true, available: 1, sold: null, minimumBid: null, reserveMet: null, bidders: null, lotSize: null, ...extra };
}

const robots = { id: "robots", name: "Old Roombas", group: "electronics", kind: "robot parts", switch: "off", query: "roomba", guidePrice: 25 };
const servos = { id: "servos", name: "Servo lots", group: "electronics", kind: "robot parts", why: "move an arm", switch: "off", query: "servo lot", guidePrice: 10 };
const phones = { id: "phones", name: "Cracked phones", group: "electronics", kind: "phones", switch: "off", query: "android cracked" };
const pc = { id: "optiplex", name: "OptiPlex", group: "whole pc", switch: "on", query: "optiplex 7070", everyMinutes: 60 };

const listOf = (searches: Record<string, unknown>[], limits?: Record<string, number>) => readSearches(JSON.stringify({ searches, limits }), ["ebay", "free"]);
const read = (...searches: Record<string, unknown>[]): Search[] => listOf(searches).searches;

function setup(searches: Record<string, unknown>[], limits?: Record<string, number>) {
  const disk = { text: null as string | null };
  const store: Store = {
    load: async () => ({ memory: (disk.text === null ? null : readMemory(disk.text, true)) ?? emptyMemory(), note: null }),
    save: async (memory) => {
      disk.text = writeMemory(memory, true);
    },
  };
  const world = {
    disk,
    list: listOf(searches, limits),
    found: new Map<string, Listing[] | SourceError>(),
    fulls: new Map<string, FullListing | SourceError>(),
    asked: [] as { id: string; pages: number }[],
    read: [] as string[],
    sent: [] as Notification[],
    hold: null as Promise<void> | null,
    during: null as ((id: string) => void) | null,
    time: at(0),
  };
  const source: Source = {
    async search(search, pages) {
      world.asked.push({ id: search.id, pages });
      world.during?.(search.id);
      await world.hold;
      const reply = world.found.get(search.id) ?? [];
      if (reply instanceof Error) throw reply;
      return { listings: reply, total: reply.length, complete: true, calls: 1, skipped: 0 };
    },
    async options() {
      return { options: [], calls: 7 };
    },
    async full(ref) {
      world.read.push(ref);
      const id = ref.split("|")[1];
      const reply = world.fulls.get(id) ?? fullOf(item(Number(id) - 110_000_000_000, "x"));
      if (reply instanceof Error) throw reply;
      return { full: reply, calls: 1 };
    },
  };
  const build = () => createDealWatcher({ loadSearches: async () => world.list, sources: { ebay: source, free: { noCalls: true, search: source.search } }, store, notify: async (notification) => void world.sent.push(notification), timeNow: () => world.time });
  const watcher = build();
  const look = async (ask: Parameters<typeof watcher.scan>[0], now = at(1)) => {
    world.time = now;
    const started = await watcher.scan(ask, now);
    await watcher.scanDone();
    return { started, ...watcher.scanned(now) };
  };
  return { world, watcher, look, restart: build };
}

function failed(reason: "busy" | "request" | "gone" | "down", calls = 1): SourceError {
  const error = new SourceError(reason, ebayMessages[reason]);
  error.calls = calls;
  return error;
}

test("a look is for a kind, a group, named searches or a few plain words, and robot parts always come first", () => {
  const list = read(pc, phones, { ...phones, id: "odd", kind: undefined }, robots, servos);
  const ids = (ask: Parameters<typeof askedFor>[1]) => askedFor(list, ask).map((search) => search.id);
  assert.deepEqual(ids({ group: "electronics" }), ["robots", "servos", "phones", "odd"]);
  assert.deepEqual(ids({ kind: "robot parts" }), ["robots", "servos"]);
  assert.deepEqual(ids({ searches: ["optiplex", "servos", "nothing"] }), ["servos", "optiplex"]);
  for (const [words, found] of [["roombas", ["robots"]], ["some old Roombas", ["robots"]], ["robot parts", ["robots", "servos"]], ["arm", ["servos"]], ["optiplex", ["optiplex"]], ["cracked phone", ["phones", "odd"]], ["kettles", []], ["the", []]] as [string, string[]][]) assert.deepEqual(ids({ words }), found, words);
  assert.deepEqual([askedName({ kind: "phones" }, []), askedName({ words: " roombas " }, []), askedName({ searches: ["a"] }, list.slice(0, 1)), askedName({ searches: ["a", "b"] }, list.slice(0, 2))], ["phones", "roombas", "OptiPlex", "2 searches"]);
});

test("when the calls won't stretch, searches go in order until one doesn't fit, and nothing after it jumps in front", () => {
  const dear = { ...robots, categoryId: 1, hideDetails: { A: ["x"], B: ["y"] } };
  const [servo, robot, phone] = read(servos, dear, phones);
  assert.equal(scanCost(robot), 3);
  const ids = (room: number, free = () => false) => {
    const { going, leftOut } = fitScan([servo, robot, phone], room, free);
    return [going.map((search) => search.id), leftOut.map((search) => search.id)];
  };
  assert.deepEqual(ids(5), [["servos", "robots", "phones"], []]);
  assert.deepEqual(ids(3), [["servos"], ["robots", "phones"]]);
  assert.deepEqual(ids(0), [[], ["servos", "robots", "phones"]]);
  assert.deepEqual(ids(0, () => true), [["servos", "robots", "phones"], []]);
});

test("the same listing found twice is shown once, in its better place, and no one search fills the list", () => {
  const [robot, servo] = read(robots, servos);
  const both = item(1, "Roomba with servo lot", { price: 2000 });
  const found = gathered([placed(servo, both, []), placed(robot, both, []), placed(robot, item(2, "Roomba side brush"), [])]);
  assert.deepEqual(found.map((one) => [one.search.id, one.listing.title]), [["robots", "Roomba with servo lot"], ["robots", "Roomba side brush"]]);
  const many = gathered(Array.from({ length: 30 }, (_, i) => placed(servo, item(i, "servo lot"), [])).concat(placed(robot, item(90, "Roomba"), [])));
  assert.deepEqual([scanShown(many).length, scanShown(many).at(-1)?.search.id], [scanListingsEach + 1, "robots"]);
  assert.equal(scanShown(many, 30, 5).length, 5);
});

test("a switched-off search is looked at once, newest and best first, with the seller's notes and the calls it used, and nothing else changes", async () => {
  const { world, watcher, look } = setup([robots, servos, pc]);
  world.found.set("robots", [item(5, "Roomba 620 side brush", { price: 100 }), item(3, "Roomba 620", { price: 2000 }), item(1, "Roomba 650", { price: 6000 }), item(2, "Roomba 630", { price: 1500, country: "CN" })]);
  world.fulls.set(item(3, "").id, fullOf(item(3, "Roomba 620"), { conditionNote: "front is scratched", collection: "only" }));
  await watcher.run(at(0));
  const before = { matches: watcher.matches(at(1)), sent: world.sent.length, calls: watcher.status(at(1)).callsToday };
  world.asked.length = 0;
  const { started, scan, callsLeft } = await look({ kind: "robot parts" });
  assert.equal(started.status, "started");
  assert.deepEqual(world.asked, [{ id: "robots", pages: 1 }, { id: "servos", pages: 1 }]);
  assert.deepEqual(scan?.listings.map((one) => [one.title, one.searchName, one.spare, one.conditionNote, one.collection]), [
    ["Roomba 620", "Old Roombas", false, "front is scratched", "only"],
    ["Roomba 650", "Old Roombas", false, `note ${item(1, "").id}`, "none"],
    ["Roomba 620 side brush", "Old Roombas", true, `note ${item(5, "").id}`, "none"],
  ]);
  assert.deepEqual([scan?.asked, scan?.running, scan?.calls, scan?.count, scan?.leftOut, scan?.stopped, scan?.finishedAt], ["robot parts", false, 5, 3, [], null, at(1).toISOString()]);
  assert.deepEqual(scan?.searches.map((row) => [row.id, row.matches, row.total, row.problem]), [["robots", 3, 4, null], ["servos", 0, 0, null]]);
  assert.equal(watcher.status(at(1)).callsToday, before.calls + 5);
  assert.equal(callsLeft, Math.floor(3000 / 4) - 5);
  assert.deepEqual([watcher.matches(at(1)), world.sent.length], [before.matches, before.sent], "no alert, and the watcher's own matches are as they were");
  assert.equal(watcher.searches(at(1)).find((search) => search.id === "robots")?.on, false);
  assert.doesNotMatch(world.disk.text ?? "", /11000000000[1-5]|Roomba|scratched/, "nothing eBay sent is saved");
  assert.match(world.disk.text ?? "", /"calls":6/, "the count of calls is, so a restart can't spend them twice");
});

test("only the best few are read in full, one already read isn't read again, and one that's gone or sold is dropped", async () => {
  const { world, watcher, look } = setup([servos]);
  world.found.set("servos", Array.from({ length: 30 }, (_, i) => item(i, `servo lot ${i}`, { price: 500 })));
  await look({ searches: ["servos"] });
  assert.equal(world.read.length, scanNotesRead);
  world.found.set("servos", [item(0, "servo lot 0"), item(40, "servo lot 40"), item(41, "servo lot 41"), item(42, "servo lot 42")]);
  world.fulls.set(item(40, "").id, failed("gone"));
  world.fulls.set(item(41, "").id, fullOf(item(41, "servo lot 41"), { inStock: false }));
  world.read.length = 0;
  const { scan } = await look({ searches: ["servos"] }, at(5));
  assert.deepEqual(world.read.map((ref) => ref.split("|")[1]), [item(40, "").id, item(41, "").id, item(42, "").id]);
  assert.deepEqual([scan?.listings.map((one) => one.title), scan?.calls], [["servo lot 0", "servo lot 42"], 4]);
  const full = await watcher.full(item(42, "").id, at(6));
  assert.deepEqual([full.status, full.status === "ok" ? full.full.conditionNote : ""], ["ok", `note ${item(42, "").id}`], "a listing from a look opens in full like any other");
  assert.equal((await watcher.full(item(41, "").id, at(6))).status, "unknown");
});

test("looks have a quarter of the day's calls between them, and give back what doesn't fit by name, robot parts last to go", async () => {
  const { world, watcher, look } = setup([phones, robots, servos], { callsPerDay: 12 });
  const { scan, callsLeft } = await look({ group: "electronics" });
  assert.deepEqual([scan?.searches.map((row) => row.name), scan?.leftOut, callsLeft], [["Old Roombas", "Servo lots", "Cracked phones"], [], 0]);
  const again = await watcher.scan({ kind: "phones" }, at(5));
  assert.deepEqual(again, { status: "limit", leftOut: ["Cracked phones"] });
  assert.equal(world.asked.length, 3);
  const tomorrow = await look({ kind: "phones" }, at(24 * 60));
  assert.deepEqual([tomorrow.started.status, tomorrow.callsLeft], ["started", 2]);
  const tight = setup([phones, robots, servos], { callsPerDay: 8 });
  const two = await tight.look({ group: "electronics" });
  assert.deepEqual([two.scan?.searches.map((row) => row.name), two.scan?.leftOut], [["Old Roombas", "Servo lots"], ["Cracked phones"]]);
});

test("a look never takes the calls the switched-on searches still need today", async () => {
  const { world, watcher, look } = setup([pc, robots, servos], { callsPerDay: 20 });
  await watcher.run(at(0));
  assert.equal(watcher.scanned(at(1)).callsLeft, 5, "a quarter, with twelve hours of hourly checks to go");
  const { watcher: busy, world: late } = setup([pc, { ...pc, id: "second" }, robots], { callsPerDay: 25 });
  await busy.run(at(0));
  assert.equal(busy.scanned(at(1)).callsLeft, 0, "2 used and 24 to come is over 25");
  assert.deepEqual(await busy.scan({ kind: "robot parts" }, at(1)), { status: "limit", leftOut: ["Old Roombas"] });
  assert.equal(late.asked.length, 2);
  await busy.snooze("second", null);
  assert.equal(busy.scanned(at(1)).callsLeft, 6, "a snoozed search needs none");
  assert.equal(busy.scanned(at(6 * 60)).callsLeft, 6, "and the day has less to go as it wears on");
  world.found.set("robots", Array.from({ length: 12 }, (_, i) => item(i, `Roomba ${i}`)));
  const { scan } = await look({ kind: "robot parts" });
  assert.deepEqual([scan?.calls, world.read.length], [5, 3], "the notes stop when the look's calls do");
});

test("a free source needs no calls, so a look at it goes ahead with none left", async () => {
  const { look } = setup([{ ...servos, source: "free" }, robots], { callsPerDay: 1 });
  const { scan } = await look({ kind: "robot parts" });
  assert.deepEqual([scan?.searches.map((row) => row.id), scan?.leftOut, scan?.calls], [["servos"], ["Old Roombas"], 0]);
});

test("one search eBay refuses is named and the rest carry on, but eBay asking for a wait stops the look and names what it missed", async () => {
  const { world, watcher, look } = setup([robots, servos, phones]);
  world.found.set("robots", failed("request"));
  const refused = await look({ group: "electronics" });
  assert.deepEqual(refused.scan?.searches.map((row) => row.problem), ["eBay refused the search", null, null]);
  assert.deepEqual(watcher.problems(), [], "a look that fails is said on the look, never sent as a server alert");
  world.found.set("servos", failed("busy"));
  const stopped = await look({ group: "electronics" }, at(5));
  assert.deepEqual([stopped.scan?.stopped, stopped.scan?.leftOut, stopped.scan?.searches.map((row) => row.id), stopped.scan?.calls], ["eBay says too many requests", ["Cracked phones"], ["robots", "servos"], 2]);
  assert.deepEqual(await watcher.scan({ kind: "phones" }, at(6)), { status: "waiting" });
});

test("only one look at a time, it can be watched as it goes, and what it found is gone after six hours", async () => {
  const { world, watcher } = setup([robots, servos]);
  let release = () => {};
  world.hold = new Promise((resolve) => {
    release = resolve;
  });
  world.found.set("robots", [item(1, "Roomba")]);
  const started = await watcher.scan({ kind: "robot parts" }, at(1));
  assert.ok(started.status === "started");
  assert.deepEqual([started.scanned.scan?.running, started.scanned.scan?.finishedAt, started.scanned.scan?.searches.map((row) => row.matches)], [true, null, [null, null]]);
  assert.deepEqual(await watcher.scan({ kind: "robot parts" }, at(1)), { status: "running" });
  release();
  await watcher.scanDone();
  assert.equal(watcher.scanned(at(1)).scan?.running, false);
  assert.equal(watcher.scanned(at(6 * 60 + 1)).scan?.listings.length, 1);
  assert.equal(watcher.scanned(at(6 * 60 + 2)).scan, null);
  assert.equal((await watcher.full(item(1, "").id, at(6 * 60 + 2))).status, "unknown");
});

test("a look before the first check reads the list itself, and says so when the list is broken or has nothing for it", async () => {
  const { watcher } = setup([robots]);
  assert.deepEqual(await watcher.scan({ kind: "tools" }, at(0)), { status: "unknown" });
  const broken = createDealWatcher({ loadSearches: async () => Promise.reject(new Error("search 1: switch must be on or off")), sources: {}, store: { load: async () => ({ memory: emptyMemory(), note: null }), save: async () => undefined }, notify: async () => undefined });
  assert.deepEqual(await broken.scan({ kind: "tools" }, at(0)), { status: "list", message: "search 1: switch must be on or off" });
  assert.deepEqual(broken.scanned(at(0)), { callsLeft: 750, scan: null });
});

test("the looks' share of the day is remembered through a restart, and starts again the next day", async () => {
  const { world, look, restart } = setup([robots, servos, phones], { callsPerDay: 12 });
  assert.equal((await look({ group: "electronics" })).callsLeft, 0);
  assert.match(world.disk.text ?? "", /"looks":3/);
  const after = restart();
  assert.deepEqual(await after.scan({ kind: "phones" }, at(5)), { status: "limit", leftOut: ["Cracked phones"] });
  world.time = at(24 * 60);
  assert.equal((await after.scan({ kind: "phones" }, at(24 * 60))).status, "started");
  await after.scanDone();
  assert.deepEqual([after.scanned(at(24 * 60)).callsLeft, after.status(at(24 * 60)).callsToday], [2, 1], "the old day's count is gone");
});

test("a look that runs past midnight has each day's calls counted to that day", async () => {
  const { world, watcher, look } = setup([robots, servos, phones], { callsPerDay: 12 });
  world.during = (id) => {
    if (id === "servos") world.time = at(12 * 60 + 5);
  };
  const { scan } = await look({ group: "electronics" }, at(12 * 60 - 1));
  assert.deepEqual([scan?.calls, scan?.leftOut], [3, []]);
  assert.equal(watcher.status(at(12 * 60 + 5)).callsToday, 1);
  assert.equal(watcher.scanned(at(12 * 60 + 5)).callsLeft, 2);
});

test("what the switched-on searches still need counts every call a check makes, its option reads too, and a look never uses up their option reads", async () => {
  const wide = { id: "optiplex", name: "4TB drive", switch: "on", query: "4tb nas hard drive", mustInclude: ["4tb"], unit: "TB", readOptions: true, everyMinutes: 60 };
  const { world, watcher, look } = setup([wide, robots], { callsPerDay: 200 });
  const many = (from: number) => [item(from, "NAS hard drive 1TB 2TB 4TB", { variations: true, groupId: `g${from}` })];
  world.found.set("optiplex", many(1));
  await watcher.run(at(0));
  assert.equal(watcher.status(at(1)).callsToday, 8, "one search and seven for its options");
  assert.equal(watcher.scanned(at(1)).callsLeft, 50, "a quarter still fits beside 12 checks of 8");
  const tight = setup([wide, robots], { callsPerDay: 110 });
  tight.world.found.set("optiplex", many(1));
  await tight.watcher.run(at(0));
  assert.equal(tight.watcher.scanned(at(1)).callsLeft, 110 - 1 - 8 - 12 * 8, "with one to spare");
  world.found.set("robots", Array.from({ length: 10 }, (_, i) => item(50 + i, `Roomba ${i}`)));
  await look({ kind: "robot parts" });
  const others = Array.from({ length: 5 }, (_, i) => ({ ...pc, id: `pc-${i}`, everyMinutes: 1440 }));
  const close = setup([...others, { ...wide, everyMinutes: 1440 }, robots], { callsPerDay: 20 });
  close.world.found.set("robots", Array.from({ length: 10 }, (_, i) => item(50 + i, `Roomba ${i}`)));
  assert.equal((await close.look({ kind: "robot parts" }, at(0))).scan?.calls, 5);
  close.world.found.set("optiplex", many(2));
  await close.watcher.run(at(1));
  assert.equal(close.watcher.status(at(1)).callsToday, 5 + 6 + 7, "its options are read as if there'd been no look");
});

test("a source that's down only stops its own searches", async () => {
  const { world, look } = setup([{ ...robots, id: "posts", name: "Posts", source: "free", conditions: undefined }, robots, { ...servos, source: "free", name: "Servo posts" }]);
  world.found.set("posts", failed("down", 0));
  world.found.set("robots", [item(1, "Roomba")]);
  const { scan } = await look({ kind: "robot parts" });
  assert.deepEqual(scan?.searches.map((row) => [row.id, row.matches]), [["posts", null], ["robots", 1]]);
  assert.deepEqual([scan?.leftOut, scan?.stopped, scan?.listings.length], [["Servo posts"], ebayMessages.down, 1]);
});

test("a look stops asking as soon as a check that's running alongside is told to wait", async () => {
  const { world, watcher, look } = setup([pc, robots, servos, phones]);
  world.found.set("optiplex", failed("busy"));
  world.during = (id) => {
    if (id === "robots") void watcher.run(at(1));
  };
  let release = () => {};
  world.hold = new Promise((resolve) => {
    release = resolve;
  });
  setImmediate(() => release());
  const { scan } = await look({ group: "electronics" });
  assert.deepEqual(world.asked.map((ask) => ask.id), ["robots", "optiplex"]);
  assert.deepEqual([scan?.searches.map((row) => row.id), scan?.leftOut, scan?.stopped], [["robots"], ["Servo lots", "Cracked phones"], "eBay asked for a wait"]);
});

test("a look and a check going at once stay inside the day's calls between them", async () => {
  const { world, watcher, look } = setup([{ ...pc, everyMinutes: 1440, categoryId: 1, hideDetails: { A: ["x"] } }, robots], { callsPerDay: 4 });
  world.during = (id) => {
    if (id === "robots") void watcher.run(at(1));
  };
  await look({ kind: "robot parts" });
  assert.deepEqual(world.asked, [{ id: "robots", pages: 1 }, { id: "optiplex", pages: 3 }]);
  const other = setup([{ ...pc, everyMinutes: 1440 }, robots], { callsPerDay: 4 });
  let asked: unknown = null;
  other.world.during = (id) => {
    if (id === "optiplex") asked = other.watcher.scanned(at(0)).callsLeft;
  };
  await other.watcher.run(at(0));
  assert.equal(asked, 0, "what a check may be about to use isn't there for a look");
});

test("looks read at most fifty listings in full a day, so opening one by hand still works", async () => {
  const { world, watcher, look } = setup([robots]);
  let next = 0;
  for (let time = 0; time < 7; time++) {
    world.found.set("robots", Array.from({ length: 10 }, () => item(++next, `Roomba ${next}`)));
    await look({ kind: "robot parts" }, at(time * 2));
  }
  assert.equal(world.read.length, 50);
  assert.equal((await watcher.full(item(next, "").id, at(13))).status, "ok");
});

test("a look reads the list as it is now, so searches just added are there straight away", async () => {
  const { world, watcher, look } = setup([pc]);
  await watcher.run(at(0));
  world.list = listOf([pc, robots]);
  const { started, scan } = await look({ kind: "robot parts" });
  assert.deepEqual([started.status, scan?.searches.map((row) => row.id)], ["started", ["robots"]]);
});

test("each call is counted to its search, one that's sold isn't found again, and an old look is let go of", async () => {
  const { world, watcher, look } = setup([{ ...pc, everyMinutes: 1440 }, servos]);
  world.found.set("optiplex", [item(1, "OptiPlex 7070 servo lot")]);
  world.found.set("servos", [item(1, "OptiPlex 7070 servo lot"), item(2, "servo lot")]);
  world.fulls.set(item(1, "").id, fullOf(item(1, "OptiPlex 7070 servo lot"), { inStock: false }));
  await watcher.run(at(0));
  await watcher.full(item(1, "").id, at(1));
  const { scan } = await look({ kind: "robot parts" }, at(40));
  assert.deepEqual([scan?.listings.map((one) => one.title), scan?.calls], [["servo lot"], 2], "nor read again to find that out");
  assert.match(world.disk.text ?? "", /"servos":1/);
  await watcher.run(at(7 * 60));
  assert.equal(watcher.scanned(at(41)).scan, null, "not kept in memory past six hours, whatever the time it's asked for");
});

test("once a search doesn't fit, nothing cheaper after it goes instead, even when the room shrinks as it looks", async () => {
  const dear = { ...robots, id: "dear", name: "Dear robots", categoryId: 1, hideDetails: { A: ["x"], B: ["y"] } };
  const { world, watcher, look } = setup([{ ...pc, everyMinutes: 1440 }, robots, dear, phones], { callsPerDay: 20 });
  world.during = (id) => {
    if (id === "robots") world.list.limits.callsPerDay = 12;
  };
  await watcher.run(at(0));
  const { scan } = await look({ group: "electronics" });
  assert.deepEqual([scan?.searches.map((row) => row.id), scan?.leftOut], [["robots"], ["Dear robots", "Cracked phones"]]);
});

test("a restart in the middle of a look can't hand its calls back", async () => {
  const many = Array.from({ length: 25 }, (_, i) => ({ ...robots, id: `r${i}` }));
  const { world, look } = setup(many, { callsPerDay: 120 });
  let half: string | null = null;
  world.during = (id) => {
    if (id === "r24") half = world.disk.text;
  };
  await look({ kind: "robot parts" });
  assert.match(half ?? "", /"looks":20/);
});

test("a search that hasn't been checked yet is counted at what a check of it takes, and a snoozed one from when it wakes", async () => {
  const wide = { ...pc, categoryId: 1, hideDetails: { A: ["x"] }, everyMinutes: 120 };
  const { watcher } = setup([wide, robots], { callsPerDay: 16 });
  const start = await watcher.scan({ kind: "robot parts" }, at(0));
  await watcher.scanDone();
  assert.equal(start.status, "started");
  assert.equal(start.status === "started" ? start.scanned.callsLeft : 0, 16 - 1 - 6 * 2, "six checks of two calls each still to come");
  const { watcher: later } = setup([pc, robots], { callsPerDay: 14 });
  await later.run(at(0));
  assert.equal(later.scanned(at(0)).callsLeft, 0);
  await later.snooze("optiplex", at(9 * 60));
  assert.equal(later.scanned(at(0)).callsLeft, 3, "three hours left once it wakes, so there's room for a quarter");
  const { watcher: tight } = setup([pc, robots], { callsPerDay: 8 });
  await tight.run(at(0));
  await tight.snooze("optiplex", at(6 * 60));
  assert.equal(tight.scanned(at(0)).callsLeft, 0, "but not when the six checks after it wakes need the rest");
});

test("a look never takes the last call, so it can't be what makes the day run out", async () => {
  const { watcher, look } = setup([{ ...pc, everyMinutes: 1440 }, ...Array.from({ length: 6 }, (_, i) => ({ ...robots, id: `r${i}` }))], { callsPerDay: 5 });
  await look({ kind: "robot parts" });
  await watcher.run(at(2));
  assert.deepEqual(watcher.problems(), []);
});

test("a look that breaks off gives back the calls it was holding, so the next check has them all", async () => {
  const pages: number[] = [];
  const list = listOf([{ ...pc, categoryId: 1, hideDetails: { A: ["x"] }, everyMinutes: 1440 }, robots], { callsPerDay: 8 });
  const watcher = createDealWatcher({
    loadSearches: async () => list,
    sources: { ebay: { search: async (search, most) => {
      if (search.id === "robots") throw new Error("broken");
      pages.push(most);
      return { listings: [], total: 0, complete: true, calls: 1, skipped: 0 };
    } } },
    store: { load: async () => ({ memory: emptyMemory(), note: null }), save: async () => undefined }, notify: async () => undefined, timeNow: () => at(1),
  });
  assert.equal((await watcher.scan({ kind: "robot parts" }, at(1))).status, "started");
  await watcher.scanDone();
  list.limits.callsPerDay = 5;
  await watcher.run(at(2));
  assert.deepEqual(pages, [5]);
});

test("a source that throws before it's even asked doesn't hold its calls for ever", async () => {
  const { watcher } = setup([pc, robots]);
  const thrown = createDealWatcher({ loadSearches: async () => listOf([pc, robots]), sources: { ebay: { search: () => { throw new Error("broken"); } } }, store: { load: async () => ({ memory: emptyMemory(), note: null }), save: async () => undefined }, notify: async () => undefined, timeNow: () => at(1) });
  await thrown.run(at(0));
  await thrown.scan({ kind: "robot parts" }, at(1));
  await thrown.scanDone();
  assert.deepEqual([thrown.scanned(at(1)).callsLeft, thrown.scanned(at(1)).scan?.searches[0].problem], [watcher.scanned(at(1)).callsLeft, "the look stopped unexpectedly"]);
});
