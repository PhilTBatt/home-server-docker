import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventSink } from "../events/feed.js";
import type { Notification } from "../notify/notifier.js";
import { ebayMessages } from "./ebay.js";
import { maxSearches, readSearches, type Search, type SearchList } from "./searches.js";
import { SourceError, type DetailNames, type FailReason, type FullListing, type ItemRead, type Listing, type ListingOption, type SearchResult, type Source } from "./source.js";
import { emptyMemory, readMemory, writeMemory, type Store } from "./store.js";
import { createDealWatcher, inQuiet, queryTerms } from "./watcher.js";

const start = Date.parse("2026-11-18T12:00:00.000Z");

function at(minutes: number): Date {
  return new Date(start + minutes * 60_000);
}

function listing(n: number, overrides: Partial<Listing> = {}): Listing {
  return {
    id: `v1|${110_000_000_000 + n}|0`,
    title: `Dell OptiPlex 7070 SFF number ${n}`,
    price: 9000 + n * 100,
    postage: 0,
    condition: "Used",
    conditionId: "3000",
    buying: ["FIXED_PRICE"],
    country: "GB",
    listedAt: new Date(start - 86_400_000).toISOString(),
    endsAt: null,
    bids: null,
    sellerPercent: 99.4,
    sellerFeedback: 1234,
    url: `https://www.ebay.co.uk/itm/${110_000_000_000 + n}`,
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

function listings(...numbers: number[]): Listing[] {
  return numbers.map((n) => listing(n));
}

const optiplex = { id: "optiplex", name: "OptiPlex", switch: "on", query: "optiplex 7070 sff" };
const ram = { id: "ram", name: "DDR4 RAM", switch: "on", query: "ddr4 2x16gb" };

function listOf(searches: Record<string, unknown>[], limits?: Record<string, number>): SearchList {
  return readSearches(JSON.stringify({ searches, limits }), ["ebay", "other"]);
}

function fakeStore(keepSeen: boolean) {
  const disk = { text: null as string | null, saves: 0, failSave: false, failLoad: false };
  const store: Store = {
    async load() {
      if (disk.failLoad) throw new Error("disk on fire");
      return { memory: (disk.text === null ? null : readMemory(disk.text, keepSeen)) ?? emptyMemory(), note: null };
    },
    async save(memory) {
      if (disk.failSave) throw new Error("Couldn't save the deal watcher's state");
      disk.saves += 1;
      disk.text = writeMemory(memory, keepSeen);
    },
  };
  return { store, disk };
}

type Reply = Listing[] | SourceError | Error | Partial<SearchResult>;

function setup(searches: Record<string, unknown>[] = [optiplex], options: { keepSeen?: boolean; limits?: Record<string, number>; sandbox?: boolean; events?: EventSink } = {}) {
  const world = {
    list: listOf(searches, options.limits) as SearchList | Error,
    found: new Map<string, Reply>(),
    calls: [] as { id: string; maxPages: number }[],
    sent: [] as Notification[],
    failNotify: 0,
    ...fakeStore(options.keepSeen ?? true),
  };
  const replyFor = async (search: Search, maxPages: number): Promise<SearchResult> => {
    world.calls.push({ id: search.id, maxPages });
    const reply = world.found.get(search.id) ?? [];
    if (reply instanceof Error) throw reply;
    if (Array.isArray(reply)) return { listings: reply, total: reply.length, complete: true, calls: 1, skipped: 0 };
    return { listings: [], total: 0, complete: true, calls: 1, skipped: 0, ...reply };
  };
  const sources: Record<string, Source> = { ebay: { search: replyFor }, other: { search: replyFor } };
  const build = () =>
    createDealWatcher({
      loadSearches: async () => {
        if (world.list instanceof Error) throw world.list;
        return world.list;
      },
      sources,
      store: world.store,
      notify: async (notification) => {
        if (world.failNotify > 0) {
          world.failNotify -= 1;
          throw new Error("ntfy replied 500");
        }
        world.sent.push(notification);
      },
      sandbox: options.sandbox,
      events: options.events,
    });
  return { world, watcher: build(), restart: build };
}

function failed(reason: FailReason, calls = 1): SourceError {
  const error = new SourceError(reason, ebayMessages[reason]);
  error.calls = calls;
  return error;
}

const oldKeys = ["title", "price", "postage", "total", "condition", "buying", "url", "listedAt", "endsAt", "firstSeen"];

function brief(groups: ReturnType<ReturnType<typeof createDealWatcher>["matches"]>) {
  return groups.map(({ guidePrice: _guidePrice, ...group }) => ({
    ...group,
    listings: group.listings.map((shown) => Object.fromEntries(Object.entries(shown).filter(([key]) => oldKeys.includes(key)))),
  }));
}

function titles(sent: Notification[]): string[] {
  return sent.map((notification) => notification.title);
}

test("a new search's first check alerts nothing and sends one now-watching message", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(3, 1, 2));
  const summary = await watcher.run(at(0));
  assert.deepEqual(summary, { ran: true, checked: 1, alerts: 0, failed: 0, unsent: false });
  assert.deepEqual(world.sent, [
    { title: "Deal watcher: now watching", message: "OptiPlex: 3 matches now, from £91.00.\nYou'll hear about new ones as they appear.", tags: "eyes", click: "https://hub.home/#deals/searches" },
  ]);
});

test("the same listings again send nothing", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1, 2, 3));
  await watcher.run(at(0));
  world.sent.length = 0;
  for (let tick = 1; tick <= 12; tick++) await watcher.run(at(tick * 30));
  assert.equal(world.sent.length, 0);
  assert.equal(world.calls.length, 13);
});

test("a listing that appears later alerts once, with its link, and never again", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1, 2, 7));
  const summary = await watcher.run(at(30));
  assert.equal(summary.alerts, 1);
  assert.equal(world.sent.length, 1);
  assert.equal(world.sent[0].title, "Deal: OptiPlex");
  assert.equal(world.sent[0].click, "https://www.ebay.co.uk/itm/110000000007");
  assert.ok(world.sent[0].message.startsWith("Dell OptiPlex 7070 SFF number 7\n£97.00 with free postage\n"));
  assert.ok(world.sent[0].message.includes("3rd cheapest of 3 matches right now; the cheapest is £91.00."));
  for (let tick = 2; tick <= 20; tick++) await watcher.run(at(tick * 30));
  assert.equal(world.sent.length, 1);
});

test("several searches starting together share one now-watching message", async () => {
  const { world, watcher } = setup([optiplex, ram]);
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(0));
  assert.equal(world.sent.length, 1);
  assert.equal(world.sent[0].message, "OptiPlex: 2 matches now, from £91.00.\nDDR4 RAM: nothing matches yet.\nYou'll hear about new ones as they appear.");
});

test("listings the search's own rules turn down are never alerted, counted or shown", async () => {
  const { world, watcher } = setup([{ ...optiplex, maxPrice: 95, exclude: ["faulty"] }]);
  world.found.set("optiplex", [listing(1)]);
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", [listing(1), listing(2, { title: "Dell OptiPlex 7070 SFF FAULTY" }), listing(9), listing(3, { country: "DE" }), listing(4)]);
  await watcher.run(at(30));
  assert.deepEqual(world.sent.map((notification) => notification.click), ["https://www.ebay.co.uk/itm/110000000004"]);
  assert.equal(watcher.searches()[0].matches, 2);
  assert.equal(watcher.searches()[0].total, 5);
});

test("new listings are alerted cheapest first, counting postage", async () => {
  const { world, watcher } = setup();
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", [listing(5), listing(1, { postage: 1000 }), listing(3)]);
  await watcher.run(at(30));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["3", "5", "1"]);
});

test("more new listings than the per-check limit get five alerts and one roll-up, and all count as seen", async () => {
  const { world, watcher } = setup();
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1, 2, 3, 4, 5, 6, 7, 8));
  const summary = await watcher.run(at(30));
  assert.equal(summary.alerts, 6);
  assert.deepEqual(titles(world.sent), ["Deal: OptiPlex", "Deal: OptiPlex", "Deal: OptiPlex", "Deal: OptiPlex", "Deal: OptiPlex", "Deals: 3 more for OptiPlex"]);
  assert.equal(world.sent[5].message, "£96.00: Dell OptiPlex 7070 SFF number 6\n£97.00: Dell OptiPlex 7070 SFF number 7\n£98.00: Dell OptiPlex 7070 SFF number 8");
  await watcher.run(at(60));
  assert.equal(world.sent.length, 6);
});

function sink() {
  const posts: { kind: string; facts: unknown; at: string | undefined }[] = [];
  const events: EventSink = {
    post(kind, facts, at) {
      posts.push({ kind, facts, at: at?.toISOString() });
      return null;
    },
  };
  return { posts, events };
}

test("new deals post deal.found to the events feed, one post per notification with the new deals it held", async () => {
  const { posts, events } = sink();
  const { world, watcher } = setup([optiplex], { events });
  await watcher.run(at(0));
  assert.deepEqual(posts, []);
  world.found.set("optiplex", listings(1, 2, 3, 4, 5, 6, 7, 8));
  await watcher.run(at(30));
  const when = at(30).toISOString();
  assert.deepEqual(posts, [
    ...Array.from({ length: 5 }, () => ({ kind: "deal.found", facts: { count: 1 }, at: when })),
    { kind: "deal.found", facts: { count: 3 }, at: when },
  ]);
  await watcher.run(at(60));
  assert.equal(posts.length, 6);
});

test("price drops, unsent alerts and the now-watching message post nothing to the events feed", async () => {
  const { posts, events } = sink();
  const { world, watcher } = setup([{ ...optiplex, dropPercent: 10 }], { events });
  world.found.set("optiplex", [listing(1, { price: 10000 })]);
  await watcher.run(at(0));
  world.found.set("optiplex", [listing(1, { price: 8000 })]);
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent), ["Deal watcher: now watching", "Price drop: OptiPlex"]);
  world.failNotify = 1;
  world.found.set("optiplex", [listing(1, { price: 8000 }), listing(2)]);
  await watcher.run(at(60));
  assert.deepEqual(posts, []);
  await watcher.run(at(90));
  assert.deepEqual(posts, [{ kind: "deal.found", facts: { count: 1 }, at: at(90).toISOString() }]);
});

test("sandbox deals post nothing to the events feed, since their listings are made up", async () => {
  const { posts, events } = sink();
  const { world, watcher } = setup([optiplex], { events, sandbox: true });
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2, 3, 4, 5, 6, 7, 8));
  await watcher.run(at(30));
  assert.ok(world.sent.some((notification) => /^Sandbox deal: /.test(notification.title)));
  assert.ok(world.sent.some((notification) => /^Sandbox deals: /.test(notification.title)));
  assert.deepEqual(posts, []);
});

test("without an events feed the deal watcher alerts just the same", async () => {
  const { world, watcher } = setup();
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1, 2));
  const summary = await watcher.run(at(30));
  assert.equal(summary.alerts, 2);
  assert.deepEqual(titles(world.sent), ["Deal: OptiPlex", "Deal: OptiPlex"]);
});

test("the per-check limit can be changed in the list", async () => {
  const { world, watcher } = setup([optiplex], { limits: { alertsPerCheck: 2 } });
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1, 2, 3, 4));
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent), ["Deal: OptiPlex", "Deal: OptiPlex", "Deals: 2 more for OptiPlex"]);
});

test("an alert that fails to send is tried again at the next check, and never sent twice", async () => {
  const { world, watcher } = setup();
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1, 2, 3));
  world.failNotify = 1;
  const summary = await watcher.run(at(30));
  assert.deepEqual(summary, { ran: true, checked: 1, alerts: 0, failed: 0, unsent: true });
  assert.equal(world.sent.length, 0);
  await watcher.run(at(60));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["1", "2", "3"]);
  await watcher.run(at(90));
  assert.equal(world.sent.length, 3);
});

test("after one send fails, the rest of that run sends nothing, so a broken ntfy isn't hammered", async () => {
  const { world, watcher } = setup([optiplex, ram]);
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1, 2, 3));
  world.found.set("ram", listings(11, 12));
  world.failNotify = 1;
  await watcher.run(at(30));
  assert.equal(world.sent.length, 0);
  assert.equal(world.failNotify, 0);
  await watcher.run(at(60));
  assert.equal(world.sent.length, 5);
});

test("a send failing part-way keeps what was sent as seen and retries only the rest", async () => {
  const { world, watcher } = setup();
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1, 2, 3, 4, 5, 6, 7));
  let sends = 0;
  const realPush = world.sent.push.bind(world.sent);
  world.sent.push = (...items: Notification[]) => {
    sends += 1;
    if (sends === 6) throw new Error("ntfy replied 500");
    return realPush(...items);
  };
  await watcher.run(at(30));
  assert.equal(world.sent.length, 5);
  world.sent.push = realPush;
  await watcher.run(at(60));
  assert.deepEqual(world.sent.slice(5).map((notification) => notification.click?.slice(-1)), ["6", "7"]);
});

test("the daily alert limit stops alerts with one paused notice, and what wasn't sent comes tomorrow", async () => {
  const { world, watcher } = setup([optiplex], { limits: { alertsPerDay: 3 } });
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1, 2, 3, 4, 5));
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent), ["Deal: OptiPlex", "Deal: OptiPlex", "Deal: OptiPlex", "Deal watcher: alerts paused"]);
  assert.equal(watcher.status().alertsToday, 3);
  await watcher.run(at(60));
  await watcher.run(at(90));
  assert.equal(world.sent.length, 4);
  await watcher.run(at(24 * 60));
  assert.deepEqual(titles(world.sent.slice(4)), ["Deal: OptiPlex", "Deal: OptiPlex"]);
  assert.equal(watcher.status().alertsToday, 2);
});

test("the paused notice isn't repeated after a restart on the same day", async () => {
  const { world, watcher, restart } = setup([optiplex], { limits: { alertsPerDay: 1 } });
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent), ["Deal watcher: now watching", "Deal: OptiPlex", "Deal watcher: alerts paused"]);
  const again = restart();
  await again.run(at(60));
  await again.run(at(90));
  assert.equal(world.sent.length, 3);
});

test("the now-watching message doesn't use up the day's alerts", async () => {
  const { world, watcher } = setup([optiplex], { limits: { alertsPerDay: 1 } });
  await watcher.run(at(0));
  assert.equal(watcher.status().alertsToday, 0);
  world.found.set("optiplex", listings(1));
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent), ["Deal watcher: now watching", "Deal: OptiPlex"]);
});

test("a now-watching message that fails to send doesn't turn the first listings into alerts", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1, 2));
  world.failNotify = 1;
  const summary = await watcher.run(at(0));
  assert.equal(summary.unsent, true);
  await watcher.run(at(30));
  assert.equal(world.sent.length, 0);
});

test("a price drop of the chosen size alerts once, measured from the last price alerted", async () => {
  const { world, watcher } = setup([{ ...optiplex, dropPercent: 10 }]);
  world.found.set("optiplex", [listing(1, { price: 10000 })]);
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", [listing(1, { price: 9001 })]);
  await watcher.run(at(30));
  assert.equal(world.sent.length, 0);
  world.found.set("optiplex", [listing(1, { price: 9000 })]);
  await watcher.run(at(60));
  assert.deepEqual(titles(world.sent), ["Price drop: OptiPlex"]);
  assert.equal(world.sent[0].message.split("\n")[1], "Was £100.00, now £90.00 with free postage");
  await watcher.run(at(90));
  world.found.set("optiplex", [listing(1, { price: 8500 })]);
  await watcher.run(at(120));
  assert.equal(world.sent.length, 1);
  world.found.set("optiplex", [listing(1, { price: 8100 })]);
  await watcher.run(at(150));
  assert.equal(world.sent.length, 2);
  assert.equal(world.sent[1].message.split("\n")[1], "Was £90.00, now £81.00 with free postage");
});

test("a price that goes up and comes back down to where it was doesn't alert again", async () => {
  const { world, watcher } = setup([{ ...optiplex, dropPercent: 10 }]);
  world.found.set("optiplex", [listing(1, { price: 10000 })]);
  await watcher.run(at(0));
  world.sent.length = 0;
  for (const [tick, price] of [[1, 15000], [2, 10000], [3, 20000], [4, 9500]] as const) {
    world.found.set("optiplex", [listing(1, { price })]);
    await watcher.run(at(tick * 30));
  }
  assert.equal(world.sent.length, 0);
});

test("without dropPercent a cheaper price never alerts and no price is remembered", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", [listing(1, { price: 10000 })]);
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", [listing(1, { price: 100 })]);
  await watcher.run(at(30));
  assert.equal(world.sent.length, 0);
  assert.ok(!(world.disk.text ?? "").includes("price"));
});

test("turning dropPercent on later starts from today's price without alerting, and turning it off forgets prices", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", [listing(1, { price: 10000 }), listing(2, { price: 20000 })]);
  await watcher.run(at(0));
  await watcher.run(at(30));
  world.sent.length = 0;
  world.list = listOf([{ ...optiplex, dropPercent: 10 }]);
  world.found.set("optiplex", [listing(1, { price: 5000 }), listing(2, { price: 20000 })]);
  await watcher.run(at(60));
  assert.equal(world.sent.length, 0);
  assert.ok((world.disk.text ?? "").includes('"price":5000'));
  world.found.set("optiplex", [listing(1, { price: 4000 }), listing(2, { price: 20000 })]);
  await watcher.run(at(90));
  assert.deepEqual(titles(world.sent), ["Price drop: OptiPlex"]);
  world.list = listOf([optiplex]);
  await watcher.run(at(120));
  assert.ok(!(world.disk.text ?? "").includes("price"));
});

test("a new listing and a price drop in the same check both alert", async () => {
  const { world, watcher } = setup([{ ...optiplex, dropPercent: 10 }]);
  world.found.set("optiplex", [listing(1, { price: 10000 })]);
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", [listing(1, { price: 8000 }), listing(2, { price: 9000 })]);
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent), ["Price drop: OptiPlex", "Deal: OptiPlex"]);
});

test("changing what a search matches starts it fresh, with a now-watching message instead of a flood", async () => {
  const { world, watcher } = setup([{ ...optiplex, maxPrice: 92 }]);
  world.found.set("optiplex", listings(1, 2, 3, 4, 5, 6, 7, 8));
  await watcher.run(at(0));
  world.sent.length = 0;
  world.list = listOf([{ ...optiplex, maxPrice: 150 }]);
  await watcher.run(at(30));
  assert.deepEqual(world.sent, [{ title: "Deal watcher: now watching", message: "OptiPlex: 8 matches now, from £91.00.\nYou'll hear about new ones as they appear.", tags: "eyes", click: "https://hub.home/#deals/searches" }]);
  world.found.set("optiplex", listings(1, 2, 3, 4, 5, 6, 7, 8, 9));
  await watcher.run(at(60));
  assert.deepEqual(world.sent.slice(1).map((notification) => notification.click?.slice(-1)), ["9"]);
});

test("renaming a search or changing how often it runs doesn't start it fresh", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  world.sent.length = 0;
  world.list = listOf([{ ...optiplex, name: "Dell SFF", everyMinutes: 5 }]);
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(5));
  assert.deepEqual(titles(world.sent), ["Deal: Dell SFF"]);
});

test("a search runs when its own interval has passed, not on every tick", async () => {
  const { world, watcher } = setup([optiplex, { ...ram, everyMinutes: 60 }]);
  for (let minutes = 0; minutes <= 120; minutes += 5) await watcher.run(at(minutes));
  assert.equal(world.calls.filter((call) => call.id === "optiplex").length, 5);
  assert.equal(world.calls.filter((call) => call.id === "ram").length, 3);
});

test("a tick that lands a few seconds early still counts as due", async () => {
  const { world, watcher } = setup();
  await watcher.run(at(0));
  await watcher.run(new Date(start + 30 * 60_000 - 20_000));
  assert.equal(world.calls.length, 2);
  await watcher.run(new Date(start + 59 * 60_000));
  assert.equal(world.calls.length, 2);
});

test("a switched-off search is never checked, even when forced", async () => {
  const { world, watcher } = setup([{ ...optiplex, switch: "off" }, ram]);
  await watcher.run(at(0));
  await watcher.run(at(30), true);
  assert.deepEqual([...new Set(world.calls.map((call) => call.id))], ["ram"]);
  assert.equal(watcher.searches()[0].on, false);
  assert.equal(watcher.searches()[0].lastChecked, null);
});

test("a forced run checks every switched-on search whatever the schedule says", async () => {
  const { world, watcher } = setup([optiplex, ram]);
  await watcher.run(at(0));
  await watcher.run(at(1));
  assert.equal(world.calls.length, 2);
  const summary = await watcher.run(at(2), true);
  assert.equal(summary.checked, 2);
  assert.equal(world.calls.length, 4);
});

test("a run that starts while another is going does nothing", async () => {
  const { world, watcher } = setup();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const slow: Source = {
    async search() {
      world.calls.push({ id: "slow", maxPages: 0 });
      await held;
      return { listings: [], total: 0, complete: true, calls: 1, skipped: 0 };
    },
  };
  const busy = createDealWatcher({ loadSearches: async () => listOf([optiplex]), sources: { ebay: slow }, store: world.store, notify: async () => undefined });
  const first = busy.run(at(0));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(await busy.run(at(0), true), { ran: false, checked: 0, alerts: 0, failed: 0, unsent: false });
  release();
  assert.equal((await first).checked, 1);
  assert.equal(world.calls.length, 1);
  assert.equal((await busy.run(at(1), true)).ran, true);
  assert.ok(watcher);
});

test("the list is read again before every run, so an edit needs no restart", async () => {
  const { world, watcher } = setup([optiplex]);
  await watcher.run(at(0));
  world.list = listOf([optiplex, ram]);
  await watcher.run(at(5));
  assert.deepEqual(world.calls.map((call) => call.id), ["optiplex", "ram"]);
  assert.deepEqual(watcher.searches().map((search) => search.id), ["optiplex", "ram"]);
});

test("a broken list stops every check and is reported, and fixing it clears the problem", async () => {
  const { world, watcher } = setup();
  await watcher.run(at(0));
  world.list = new Error("search 1 (optiplex): switch must be on or off");
  const summary = await watcher.run(at(30));
  assert.deepEqual(summary, { ran: true, checked: 0, alerts: 0, failed: 0, unsent: false });
  assert.equal(world.calls.length, 1);
  assert.deepEqual(watcher.problems(), [{ code: "deals-list", message: "The deal watcher's search list has a problem: search 1 (optiplex): switch must be on or off." }]);
  world.list = listOf([optiplex]);
  await watcher.run(at(35));
  assert.deepEqual(watcher.problems(), []);
  assert.equal(world.calls.length, 2);
});

test("searches over the most there can be are named, the rest are checked as usual, and taking some out clears it", async () => {
  const spare = Array.from({ length: maxSearches + 11 }, (_, i) => ({ id: `s${i}`, name: `Spare ${i}`, switch: "off", query: "spare thing" }));
  const { world, watcher } = setup([...spare, optiplex]);
  const summary = await watcher.run(at(0));
  assert.deepEqual([summary.checked, world.calls.map((call) => call.id)], [1, ["optiplex"]]);
  const names = Array.from({ length: 12 }, (_, i) => `Spare ${maxSearches - 1 + i}`);
  assert.deepEqual(watcher.status(at(0)).leftOut, names);
  assert.deepEqual(watcher.problems(), [{ code: "deals-left-out", message: `The deal watcher takes ${maxSearches} searches at most, so it left out ${names.slice(0, 10).join(", ")} and 2 more. The rest carry on.` }]);
  assert.equal(watcher.searches(at(0)).length, maxSearches);
  world.list = listOf([optiplex]);
  await watcher.run(at(35));
  assert.deepEqual([watcher.problems(), watcher.status(at(35)).leftOut], [[], []]);
});

test("a broken list on the very first run is reported and nothing is checked or saved", async () => {
  const { world, watcher } = setup();
  world.list = new Error("there's no searches.json in the deals folder");
  await watcher.run(at(0));
  assert.equal(watcher.problems()[0].message, "The deal watcher's search list has a problem: there's no searches.json in the deals folder.");
  assert.equal(world.calls.length, 0);
  assert.equal(world.disk.saves, 0);
  assert.deepEqual(watcher.searches(), []);
});

test("one search being refused doesn't stop the others", async () => {
  const { world, watcher } = setup([optiplex, ram]);
  world.found.set("optiplex", failed("request"));
  world.found.set("ram", listings(11));
  const summary = await watcher.run(at(0));
  assert.deepEqual(summary, { ran: true, checked: 1, alerts: 0, failed: 1, unsent: false });
  assert.equal(watcher.searches()[0].problem, "eBay refused the search");
  assert.equal(watcher.searches()[1].problem, null);
  assert.equal(watcher.searches()[1].matches, 1);
});

test("when a source can't be reached, its other searches wait ten minutes too instead of each trying in turn", async () => {
  const { world, watcher } = setup([optiplex, ram, { ...ram, id: "third", name: "Third" }]);
  world.found.set("optiplex", failed("down", 0));
  await watcher.run(at(0));
  await watcher.run(at(5));
  assert.deepEqual(world.calls.map((call) => call.id), ["optiplex"]);
  await watcher.run(at(10));
  assert.deepEqual(world.calls.map((call) => call.id), ["optiplex", "optiplex"]);
  world.found.set("optiplex", listings(1));
  await watcher.run(at(20));
  assert.deepEqual(world.calls.map((call) => call.id), ["optiplex", "optiplex", "optiplex", "ram", "third"]);
});

test("refused keys are a problem straight away, and that source is left alone for an hour", async () => {
  const { world, watcher } = setup([optiplex, ram]);
  world.found.set("optiplex", failed("keys", 2));
  await watcher.run(at(0));
  assert.deepEqual(watcher.problems(), [{ code: "deals-source", message: "The deal watcher can't check its searches: eBay refused the keys." }]);
  assert.deepEqual(world.calls.map((call) => call.id), ["optiplex"]);
  for (let minutes = 5; minutes < 60; minutes += 5) await watcher.run(at(minutes));
  assert.equal(world.calls.length, 1);
  world.found.set("optiplex", listings(1));
  await watcher.run(at(60));
  assert.deepEqual(world.calls.map((call) => call.id), ["optiplex", "optiplex", "ram"]);
  assert.deepEqual(watcher.problems(), []);
});

test("keys that can't search are a problem straight away too", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", failed("access"));
  await watcher.run(at(0));
  assert.equal(watcher.problems()[0].message, "The deal watcher can't check its searches: eBay says these keys can't search listings.");
});

test("a forced run tries a paused source again at once, for after the keys are fixed", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", failed("keys"));
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1));
  await watcher.run(at(1), true);
  assert.equal(world.calls.length, 2);
  assert.deepEqual(watcher.problems(), []);
});

test("being told too many requests pauses the source for an hour and is a problem after three in a row", async () => {
  const { world, watcher } = setup([optiplex, ram]);
  world.found.set("optiplex", failed("busy"));
  await watcher.run(at(0));
  assert.deepEqual(watcher.problems(), []);
  await watcher.run(at(30));
  assert.equal(world.calls.length, 1);
  await watcher.run(at(60));
  await watcher.run(at(120));
  assert.equal(world.calls.length, 3);
  assert.equal(watcher.problems()[0].message, "The deal watcher can't check its searches: eBay says too many requests.");
});

test("an unreachable eBay is retried after ten minutes and only becomes a problem the third time running", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  world.found.set("optiplex", failed("down"));
  await watcher.run(at(30));
  await watcher.run(at(35));
  assert.equal(world.calls.length, 2);
  assert.deepEqual(watcher.problems(), []);
  await watcher.run(at(40));
  assert.equal(world.calls.length, 3);
  assert.deepEqual(watcher.problems(), []);
  await watcher.run(at(50));
  assert.deepEqual(watcher.problems(), [{ code: "deals-source", message: "The deal watcher can't check its searches: couldn't reach eBay." }]);
  world.found.set("optiplex", listings(1));
  await watcher.run(at(60));
  assert.deepEqual(watcher.problems(), []);
  assert.equal(watcher.searches()[0].problem, null);
});

test("a different failure starts the count again", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", failed("down"));
  await watcher.run(at(0));
  await watcher.run(at(10));
  world.found.set("optiplex", failed("reply"));
  await watcher.run(at(20));
  assert.deepEqual(watcher.problems(), []);
  await watcher.run(at(30));
  await watcher.run(at(40));
  assert.equal(watcher.problems()[0].message, "The deal watcher can't check a search (optiplex): eBay's reply didn't make sense.");
});

test("a search eBay refuses is retried hourly, not every tick", async () => {
  const { world, watcher } = setup([{ ...optiplex, everyMinutes: 5 }]);
  const refused = new SourceError("request", "eBay refused the search (eBay error 12023)");
  refused.calls = 1;
  world.found.set("optiplex", refused);
  for (let minutes = 0; minutes <= 125; minutes += 5) await watcher.run(at(minutes));
  assert.equal(world.calls.length, 3);
  assert.equal(watcher.problems()[0].message, "The deal watcher can't check a search (optiplex): eBay refused the search (eBay error 12023).");
});

test("a source that throws something unexpected is contained and reported without its words", async () => {
  const { world, watcher } = setup([optiplex, ram]);
  world.found.set("optiplex", new TypeError("Cannot read properties of undefined (reading 'secret-thing')"));
  world.found.set("ram", listings(11));
  const summary = await watcher.run(at(0));
  assert.equal(summary.failed, 1);
  assert.equal(summary.checked, 1);
  assert.equal(watcher.searches()[0].problem, "the check stopped unexpectedly");
  assert.ok(!JSON.stringify([watcher.status(), watcher.searches()]).includes("secret-thing"));
});

test("a reply where nothing could be read is a failure, not an empty result", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  world.found.set("optiplex", { listings: [], total: 40, skipped: 40 });
  const summary = await watcher.run(at(30));
  assert.equal(summary.failed, 1);
  assert.equal(watcher.searches()[0].problem, "none of the listings it sent could be read");
  assert.equal(watcher.searches()[0].matches, 1);
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(40));
  assert.deepEqual(titles(world.sent), ["Deal watcher: now watching", "Deal: OptiPlex"]);
});

test("a few unreadable listings among good ones aren't a failure", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", { listings: listings(1, 2), total: 5, skipped: 3 });
  const summary = await watcher.run(at(0));
  assert.equal(summary.failed, 0);
  assert.equal(watcher.searches()[0].matches, 2);
});

test("the problem names up to three failing searches and counts the rest", async () => {
  const many = ["a", "b", "c", "d", "e"].map((id) => ({ ...optiplex, id, name: id.toUpperCase() }));
  const { world, watcher } = setup(many);
  for (const id of ["a", "b", "c", "d"]) world.found.set(id, failed("reply"));
  for (const minutes of [0, 10]) await watcher.run(at(minutes));
  assert.deepEqual(watcher.problems(), []);
  await watcher.run(at(20));
  assert.deepEqual(watcher.problems(), [{ code: "deals-source", message: "The deal watcher can't check 4 searches (a, b, c and 1 more): eBay's reply didn't make sense." }]);
  assert.equal(watcher.searches()[4].problem, null);
});

test("when several things are wrong, the problem gives the most serious one", async () => {
  const { world, watcher } = setup([optiplex, { ...ram, source: "other" }]);
  world.found.set("optiplex", failed("reply"));
  for (const minutes of [0, 10, 20]) await watcher.run(at(minutes));
  world.found.set("ram", failed("access"));
  await watcher.run(at(30));
  assert.deepEqual(watcher.problems(), [{ code: "deals-source", message: "The deal watcher can't check its searches: eBay says these keys can't search listings." }]);
});

test("a source's pause doesn't hold back searches on another source", async () => {
  const { world, watcher } = setup([optiplex, { ...ram, source: "other" }]);
  world.found.set("optiplex", failed("keys"));
  await watcher.run(at(0));
  await watcher.run(at(30));
  assert.deepEqual(world.calls.map((call) => call.id), ["optiplex", "ram", "ram"]);
});

test("every call is counted, including the ones failures made, and the day's limit stops the checks", async () => {
  const { world, watcher } = setup([optiplex, ram, { ...ram, id: "third", name: "Third" }], { limits: { callsPerDay: 5 } });
  world.found.set("optiplex", { listings: [], total: 0, calls: 3 });
  world.found.set("ram", failed("down", 2));
  await watcher.run(at(0));
  assert.deepEqual(world.calls.map((call) => call.id), ["optiplex", "ram"]);
  assert.equal(watcher.status().callsToday, 5);
  assert.deepEqual(watcher.problems(), [{ code: "deals-limit", message: "The deal watcher has used today's 5 calls and carries on tomorrow." }]);
  await watcher.run(at(60), true);
  assert.equal(world.calls.length, 2);
});

test("the pages a search may fetch shrink to the calls left", async () => {
  const { world, watcher } = setup([optiplex, ram], { limits: { callsPerDay: 4 } });
  world.found.set("optiplex", { listings: [], total: 0, calls: 3 });
  await watcher.run(at(0));
  assert.deepEqual(world.calls, [{ id: "optiplex", maxPages: 3 }, { id: "ram", maxPages: 1 }]);
});

test("the counts start again at midnight in London, not UTC", async () => {
  const { world, watcher } = setup([{ ...optiplex, everyMinutes: 5 }], { limits: { callsPerDay: 2 } });
  await watcher.run(new Date("2026-07-01T22:00:00.000Z"));
  await watcher.run(new Date("2026-07-01T22:30:00.000Z"));
  await watcher.run(new Date("2026-07-01T22:55:00.000Z"));
  assert.equal(world.calls.length, 2);
  assert.equal(watcher.problems()[0]?.code, "deals-limit");
  await watcher.run(new Date("2026-07-01T23:05:00.000Z"));
  assert.equal(world.calls.length, 3);
  assert.equal(watcher.status().callsToday, 1);
  assert.deepEqual(watcher.problems(), []);
});

test("the state is saved after every run that got as far as checking", async () => {
  const { world, watcher } = setup();
  await watcher.run(at(0));
  await watcher.run(at(1));
  assert.equal(world.disk.saves, 2);
});

test("a state that won't save is a problem until it saves again, and the run still finishes", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1));
  world.disk.failSave = true;
  const summary = await watcher.run(at(0));
  assert.equal(summary.checked, 1);
  assert.deepEqual(watcher.problems(), [{ code: "deals-state", message: "The deal watcher couldn't save its state, so it may repeat or miss alerts after a restart." }]);
  world.disk.failSave = false;
  await watcher.run(at(30));
  assert.deepEqual(watcher.problems(), []);
});

test("a state that won't load starts fresh and says so in the status", async () => {
  const { world, watcher } = setup();
  world.disk.failLoad = true;
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  assert.equal(watcher.status().note, "The deal watcher's state couldn't be loaded, so every search started fresh.");
  assert.deepEqual(titles(world.sent), ["Deal watcher: now watching"]);
});

test("with seen listings on disk, a restart re-alerts nothing and still catches what's new", async () => {
  const { world, watcher, restart } = setup([optiplex], { keepSeen: true });
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2, 3));
  await watcher.run(at(30));
  world.sent.length = 0;
  const again = restart();
  world.found.set("optiplex", [...listings(1, 2, 3), listing(4, { listedAt: at(-600).toISOString() })]);
  await again.run(at(31));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["4"]);
});

test("with seen listings in memory only, a restart alerts just what was listed since the last check", async () => {
  const { world, watcher, restart } = setup([optiplex], { keepSeen: false });
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(0));
  world.found.set("optiplex", [...listings(1, 2), listing(3, { listedAt: at(20).toISOString() })]);
  await watcher.run(at(30));
  world.sent.length = 0;
  const again = restart();
  world.found.set("optiplex", [
    ...listings(1, 2),
    listing(3, { listedAt: at(20).toISOString() }),
    listing(4, { listedAt: at(35).toISOString() }),
    listing(5, { listedAt: at(-600).toISOString() }),
    listing(6, { listedAt: null }),
    listing(7, { listedAt: at(30).toISOString() }),
  ]);
  await again.run(at(40));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["4"]);
  await again.run(at(70));
  assert.equal(world.sent.length, 1);
  world.found.set("optiplex", [...listings(1, 2, 3, 4, 5, 6, 7), listing(8, { listedAt: at(-900).toISOString() })]);
  await again.run(at(100));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["4", "8"]);
});

test("in memory-only mode nothing from a listing is ever written to the state, whatever happens", async () => {
  const { world, watcher } = setup([{ ...optiplex, dropPercent: 10 }, ram], { keepSeen: false });
  world.found.set("optiplex", [listing(1, { price: 10000, title: "UNIQUE-TITLE-WORDS" })]);
  world.found.set("ram", listings(11, 12));
  await watcher.run(at(0));
  world.found.set("optiplex", [listing(1, { price: 8000, title: "UNIQUE-TITLE-WORDS" }), listing(2)]);
  world.found.set("ram", failed("down"));
  await watcher.run(at(30));
  await watcher.run(at(60));
  const text = world.disk.text ?? "";
  for (const fragment of ["1100000000", "v1|", "UNIQUE-TITLE-WORDS", "ebay.co.uk", "8000", "10000", "seen", "price", "Dell"]) {
    assert.ok(!text.includes(fragment), `${fragment} in ${text}`);
  }
  assert.deepEqual(Object.keys(JSON.parse(text).searches.optiplex).sort(), ["checked", "criteria", "matched", "since", "wide"]);
});

test("in disk mode the state holds listing ids, times and at most a price, never titles, links or seller numbers", async () => {
  const { world, watcher } = setup([{ ...optiplex, dropPercent: 10 }], { keepSeen: true });
  world.found.set("optiplex", [listing(1, { title: "UNIQUE-TITLE-WORDS", sellerPercent: 87.65, sellerFeedback: 424242 })]);
  await watcher.run(at(0));
  const text = world.disk.text ?? "";
  assert.ok(text.includes("v1|110000000001|0"));
  for (const fragment of ["UNIQUE-TITLE-WORDS", "ebay.co.uk", "87.65", "424242", "Used"]) assert.ok(!text.includes(fragment), fragment);
  assert.deepEqual(Object.keys(JSON.parse(text).searches.optiplex.seen["v1|110000000001|0"]).sort(), ["first", "last", "price"]);
});

test("a memory-only restart more than a day later starts fresh with a now-watching message", async () => {
  const { world, watcher, restart } = setup([optiplex], { keepSeen: false });
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  world.sent.length = 0;
  const again = restart();
  world.found.set("optiplex", [listing(1), listing(2, { listedAt: at(600).toISOString() })]);
  await again.run(at(24 * 60 + 1));
  assert.deepEqual(titles(world.sent), ["Deal watcher: now watching"]);
  await again.run(at(24 * 60 + 31));
  assert.equal(world.sent.length, 1);
});

test("a listing that's been gone two days is forgotten, and alerts again if it comes back", async () => {
  const { world, watcher } = setup([{ ...optiplex, everyMinutes: 1440 }]);
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1));
  await watcher.run(at(1440));
  await watcher.run(at(2880));
  assert.ok((world.disk.text ?? "").includes("110000000002"));
  await watcher.run(at(4320));
  assert.ok(!(world.disk.text ?? "").includes("110000000002"));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(5760));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["2"]);
});

test("a listing that drops out for a while and comes back within two days doesn't alert again", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1));
  for (let tick = 1; tick <= 40; tick++) await watcher.run(at(tick * 30));
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(41 * 30));
  assert.equal(world.sent.length, 0);
});

test("switching a search off forgets what it had seen, and it's dropped from the matches", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(0));
  assert.equal(watcher.matches(at(1)).length, 1);
  world.list = listOf([{ ...optiplex, switch: "off" }]);
  await watcher.run(at(5));
  assert.deepEqual(watcher.matches(at(6)), []);
  assert.ok(!(world.disk.text ?? "").includes("110000000001"));
  assert.equal(watcher.searches()[0].matches, null);
});

test("a search switched back on within a day alerts only what was listed since, and after a day starts fresh", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(0));
  world.list = listOf([{ ...optiplex, switch: "off" }]);
  await watcher.run(at(5));
  world.sent.length = 0;
  world.list = listOf([optiplex]);
  world.found.set("optiplex", [...listings(1, 2), listing(3, { listedAt: at(30).toISOString() })]);
  await watcher.run(at(60));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["3"]);
  world.list = listOf([{ ...optiplex, switch: "off" }]);
  await watcher.run(at(65));
  world.sent.length = 0;
  world.list = listOf([optiplex]);
  await watcher.run(at(65 + 24 * 60 + 60));
  assert.deepEqual(titles(world.sent), ["Deal watcher: now watching"]);
});

test("a search taken out of the list is forgotten entirely", async () => {
  const { world, watcher } = setup([optiplex, ram]);
  world.found.set("ram", listings(11));
  await watcher.run(at(0));
  assert.ok((world.disk.text ?? "").includes('"ram"'));
  world.list = listOf([optiplex]);
  await watcher.run(at(5));
  assert.ok(!(world.disk.text ?? "").includes('"ram"'));
  assert.ok(!(world.disk.text ?? "").includes("110000000011"));
  assert.deepEqual(watcher.searches().map((search) => search.id), ["optiplex"]);
  assert.deepEqual(watcher.matches(at(6)).map((group) => group.id), ["optiplex"]);
});

test("when a search is too wide to see every result, an old listing drifting into view doesn't alert but a newly listed one does", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", { listings: listings(1, 2), total: 5000, complete: false });
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", {
    listings: [...listings(1, 2), listing(3, { listedAt: at(-5000).toISOString() }), listing(4, { listedAt: at(10).toISOString() }), listing(5, { listedAt: null })],
    total: 5000,
    complete: false,
  });
  await watcher.run(at(30));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["4"]);
  await watcher.run(at(60));
  assert.equal(world.sent.length, 1);
  assert.equal(watcher.searches()[0].complete, false);
  assert.equal(watcher.searches()[0].total, 5000);
});

test("when every result is seen, an old listing that newly matches does alert, because its price or details changed", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", [...listings(1, 2), listing(3, { listedAt: at(-50000).toISOString() })]);
  await watcher.run(at(30));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["3"]);
});

test("an auction outside its ending window isn't counted as seen, so it alerts once when it comes inside", async () => {
  const { world, watcher } = setup([{ ...optiplex, buying: ["auction"], endingWithinHours: 2 }]);
  const auction = listing(1, { buying: ["AUCTION"], endsAt: at(300).toISOString(), bids: 0 });
  world.found.set("optiplex", [auction]);
  await watcher.run(at(0));
  await watcher.run(at(30));
  await watcher.run(at(150));
  assert.deepEqual(titles(world.sent), ["Deal watcher: now watching"]);
  await watcher.run(at(180));
  assert.deepEqual(titles(world.sent), ["Deal watcher: now watching", "Deal: OptiPlex"]);
  assert.ok(world.sent[1].message.includes("ends in 2h 0m"));
  await watcher.run(at(210));
  assert.equal(world.sent.length, 2);
});

test("sandbox mode marks every message as sandbox", async () => {
  const { world, watcher } = setup([optiplex], { sandbox: true });
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2, 3, 4, 5, 6, 7));
  await watcher.run(at(30));
  for (const notification of world.sent) assert.match(notification.title, /sandbox/i);
  assert.equal(world.sent.length, 7);
});

test("matches lists each search's current listings, cheapest first, with only what a page needs", async () => {
  const { world, watcher } = setup([optiplex, ram]);
  world.found.set("optiplex", [listing(2, { postage: 500 }), listing(1, { buying: ["FIXED_PRICE", "BEST_OFFER"], endsAt: at(900).toISOString() })]);
  await watcher.run(at(0));
  assert.deepEqual(brief(watcher.matches(at(1))), [
    {
      id: "optiplex",
      name: "OptiPlex",
      group: null,
      kind: null,
      why: null,
      source: "ebay",
      checkedAt: at(0).toISOString(),
      count: 2,
      listings: [
        {
          title: "Dell OptiPlex 7070 SFF number 1",
          price: 9100,
          postage: 0,
          total: 9100,
          condition: "Used",
          buying: ["FIXED_PRICE", "BEST_OFFER"],
          url: "https://www.ebay.co.uk/itm/110000000001",
          listedAt: listing(1).listedAt,
          endsAt: at(900).toISOString(),
          firstSeen: at(0).toISOString(),
        },
        {
          title: "Dell OptiPlex 7070 SFF number 2",
          price: 9200,
          postage: 500,
          total: 9700,
          condition: "Used",
          buying: ["FIXED_PRICE"],
          url: "https://www.ebay.co.uk/itm/110000000002",
          listedAt: listing(2).listedAt,
          endsAt: null,
          firstSeen: at(0).toISOString(),
        },
      ],
    },
    { id: "ram", name: "DDR4 RAM", group: null, kind: null, why: null, source: "ebay", checkedAt: at(0).toISOString(), count: 0, listings: [] },
  ]);
});

test("matches shows the seller's numbers and the item number, but never eBay's own reference", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", [listing(1, { id: "110000000001", ref: "v1|110000000001|0", sellerPercent: 87.65, sellerFeedback: 424242 })]);
  await watcher.run(at(0));
  const text = JSON.stringify(watcher.matches(at(1)));
  assert.ok(text.includes("87.65") && text.includes("424242") && text.includes('"id":"110000000001"'));
  assert.ok(!text.includes("v1|"));
});

test("matches shows the 50 cheapest and says how many there are", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", Array.from({ length: 80 }, (_, i) => listing(80 - i)));
  await watcher.run(at(0));
  const [group] = watcher.matches(at(1));
  assert.equal(group.count, 80);
  assert.equal(group.listings.length, 50);
  assert.equal(group.listings[0].total, 9100);
  assert.equal(group.listings[49].total, 14000);
});

test("matches drops anything checked more than six hours ago, so stale prices are never shown", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  assert.equal(watcher.matches(at(360)).length, 1);
  assert.equal(watcher.matches(at(361)).length, 0);
  world.found.set("optiplex", failed("down"));
  await watcher.run(at(400));
  assert.equal(watcher.matches(at(401)).length, 0);
});

test("handing out matches never lets a caller change what the watcher holds", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  const [group] = watcher.matches(at(1));
  group.listings[0].title = "changed";
  group.listings[0].buying.push("AUCTION");
  group.listings.length = 0;
  assert.equal(watcher.matches(at(1))[0].listings[0].title, "Dell OptiPlex 7070 SFF number 1");
  assert.deepEqual(watcher.matches(at(1))[0].listings[0].buying, ["FIXED_PRICE"]);
});

test("searches reports each search's settings and how its last check went", async () => {
  const { world, watcher } = setup([optiplex, { ...ram, switch: "off", everyMinutes: 60 }]);
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(0));
  assert.deepEqual(watcher.searches(at(1)), [
    { id: "optiplex", name: "OptiPlex", group: null, kind: null, why: null, on: true, source: "ebay", query: "optiplex 7070 sff", everyMinutes: 30, lastChecked: at(0).toISOString(), watchingSince: at(0).toISOString(), matches: 2, total: 2, complete: true, problem: null, snoozed: false, snoozedUntil: null, alertsToday: 0, alertsPerDay: null, guidePrice: null, hidden: {}, options: null, notes: [] , callsToday: 1, health: [] },
    { id: "ram", name: "DDR4 RAM", group: null, kind: null, why: null, on: false, source: "ebay", query: "ddr4 2x16gb", everyMinutes: 60, lastChecked: null, watchingSince: null, matches: null, total: null, complete: null, problem: null, snoozed: false, snoozedUntil: null, alertsToday: 0, alertsPerDay: null, guidePrice: null, hidden: null, options: null, notes: [] , callsToday: 0, health: [] },
  ]);
});

test("the status starts empty and then counts the day's calls and alerts", async () => {
  const { world, watcher } = setup([optiplex], { limits: { callsPerDay: 500, alertsPerDay: 20 } });
  assert.deepEqual(watcher.status(), { lastRun: null, callsToday: 0, callsPerDay: 3000, alertsToday: 0, alertsPerDay: 60, note: null, problems: [], quiet: null, digest: null, leftOut: [] });
  assert.deepEqual(watcher.problems(), []);
  assert.deepEqual(watcher.searches(), []);
  assert.deepEqual(watcher.matches(at(0)), []);
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(30));
  assert.deepEqual(watcher.status(), { lastRun: at(30).toISOString(), callsToday: 2, callsPerDay: 500, alertsToday: 2, alertsPerDay: 20, note: null, problems: [], quiet: null, digest: null, leftOut: [] });
});

test("a search that names a source the watcher doesn't have is reported, not run", async () => {
  const { world } = setup();
  const watcher = createDealWatcher({
    loadSearches: async () => listOf([{ ...optiplex, source: "other" }]),
    sources: {},
    store: world.store,
    notify: async () => undefined,
  });
  const summary = await watcher.run(at(0));
  assert.equal(summary.failed, 1);
  assert.equal(watcher.searches()[0].problem, "it names a source the watcher doesn't have");
});

test("no message the watcher sends carries a link but the listing's own, or the app's Deals page where it's about several", async () => {
  const { world, watcher } = setup([optiplex, ram], { limits: { alertsPerDay: 9 } });
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2, 3, 4, 5, 6, 7, 8));
  world.found.set("ram", listings(11, 12, 13, 14, 15, 16));
  await watcher.run(at(30));
  for (const notification of world.sent) {
    assert.match(notification.click ?? "", /^https:\/\/(www\.ebay\.co\.uk\/itm\/[0-9]+|hub\.home\/#deals\/(best|type|searches))$/);
    assert.equal(notification.title.startsWith("Deal: "), notification.click?.startsWith("https://www.ebay.co.uk/"));
  }
  assert.ok(world.sent.some((notification) => notification.click?.startsWith("https://www.ebay.co.uk/") === true));
});

test("a search whose first check couldn't see every result doesn't alert the old ones when a later check sees them all", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", { listings: listings(1, 2), total: 900, complete: false });
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", [...listings(1, 2, 3, 4, 5, 6, 7), listing(8, { listedAt: at(10).toISOString() })]);
  await watcher.run(at(30));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["8"]);
  world.found.set("optiplex", [...listings(1, 2, 3, 4, 5, 6, 7, 8), listing(9, { listedAt: at(-9000).toISOString() })]);
  await watcher.run(at(60));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["8", "9"]);
});

test("the same holds when the first check was cut short by the calls left", async () => {
  const { world, watcher } = setup([optiplex], { limits: { callsPerDay: 1 } });
  world.found.set("optiplex", { listings: listings(1), total: 300, complete: false });
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", listings(1, 2, 3, 4));
  await watcher.run(at(24 * 60));
  assert.equal(world.sent.length, 0);
});

test("a listing that only drifted out of view in a too-wide search doesn't alert again when it drifts back", async () => {
  const { world, watcher } = setup([{ ...optiplex, everyMinutes: 1440 }]);
  const wide = (found: Listing[]) => ({ listings: found, total: 5000, complete: false });
  world.found.set("optiplex", wide(listings(1)));
  await watcher.run(at(0));
  const late = listing(2, { listedAt: at(60).toISOString() });
  world.found.set("optiplex", wide([listing(1), late]));
  await watcher.run(at(1440));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["s", "2"]);
  world.found.set("optiplex", wide(listings(1)));
  for (const day of [2, 3, 4, 5]) await watcher.run(at(day * 1440));
  world.found.set("optiplex", wide([listing(1), late]));
  await watcher.run(at(6 * 1440));
  assert.equal(world.sent.length, 2);
});

test("in memory-only mode, an alert held back by a failed send still comes after a restart", async () => {
  const { world, watcher, restart } = setup([optiplex], { keepSeen: false });
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", [listing(1), listing(2, { listedAt: at(10).toISOString() })]);
  world.failNotify = 1;
  await watcher.run(at(30));
  assert.equal(world.sent.length, 0);
  const again = restart();
  await again.run(at(31));
  assert.deepEqual(world.sent.map((notification) => notification.click?.slice(-1)), ["2"]);
  await again.run(at(61));
  assert.equal(world.sent.length, 1);
});

test("in memory-only mode, alerts held back by the daily limit still come after an overnight restart, even if that repeats some", async () => {
  const { world, watcher, restart } = setup([optiplex], { keepSeen: false, limits: { alertsPerDay: 2 } });
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  world.sent.length = 0;
  const fresh = [3, 4, 5, 6].map((n) => listing(n, { listedAt: at(10).toISOString() }));
  world.found.set("optiplex", [listing(1), ...fresh]);
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent), ["Deal: OptiPlex", "Deal: OptiPlex", "Deal watcher: alerts paused"]);
  world.sent.length = 0;
  const again = restart();
  await again.run(at(20 * 60));
  await again.run(at(44 * 60));
  const alerted = world.sent.map((notification) => notification.click?.slice(-1));
  assert.ok(alerted.includes("5") && alerted.includes("6"), alerted.join(","));
  assert.ok(!alerted.includes("1"));
  assert.equal(alerted.filter((digit) => digit === "5").length, 1);
  assert.equal(alerted.filter((digit) => digit === "6").length, 1);
});

test("when nothing was held back, a memory-only restart repeats nothing", async () => {
  const { world, watcher, restart } = setup([optiplex], { keepSeen: false });
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  world.found.set("optiplex", [listing(1), listing(2, { listedAt: at(10).toISOString() })]);
  await watcher.run(at(30));
  world.sent.length = 0;
  await restart().run(at(31));
  assert.equal(world.sent.length, 0);
});

test("a price of nothing never counts as a drop, however often it's seen", async () => {
  const { world, watcher } = setup([{ ...optiplex, dropPercent: 10 }]);
  world.found.set("optiplex", [listing(1, { price: 0 })]);
  await watcher.run(at(0));
  world.sent.length = 0;
  for (let tick = 1; tick <= 4; tick++) await watcher.run(at(tick * 30));
  assert.equal(world.sent.length, 0);
});

test("a price falling to nothing from something is still a drop, once", async () => {
  const { world, watcher } = setup([{ ...optiplex, dropPercent: 10 }]);
  world.found.set("optiplex", [listing(1, { price: 5000 })]);
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found.set("optiplex", [listing(1, { price: 0 })]);
  for (let tick = 1; tick <= 3; tick++) await watcher.run(at(tick * 30));
  assert.deepEqual(titles(world.sent), ["Price drop: OptiPlex"]);
});

test("the now-watching message still goes when an earlier search in the run hit the daily limit or a failed send", async () => {
  const { world, watcher } = setup([optiplex], { limits: { alertsPerDay: 1 } });
  await watcher.run(at(0));
  world.sent.length = 0;
  world.list = listOf([optiplex, ram], { alertsPerDay: 1 });
  world.found.set("optiplex", listings(1, 2));
  world.found.set("ram", listings(11));
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent), ["Deal: OptiPlex", "Deal watcher: alerts paused", "Deal watcher: now watching"]);
});

test("a search eBay refuses is a problem straight away, because only an edit fixes it", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", failed("request"));
  await watcher.run(at(0));
  assert.deepEqual(watcher.problems(), [{ code: "deals-source", message: "The deal watcher can't check a search (optiplex): eBay refused the search." }]);
});

test("editing a failing search in the list tries it again at the next run, without waiting out the hour", async () => {
  const { world, watcher } = setup([{ ...optiplex, categoryId: 1 }]);
  world.found.set("optiplex", failed("request"));
  await watcher.run(at(0));
  await watcher.run(at(5));
  assert.equal(world.calls.length, 1);
  world.list = listOf([{ ...optiplex, name: "Renamed only", categoryId: 1 }]);
  await watcher.run(at(10));
  assert.equal(world.calls.length, 1);
  world.list = listOf([{ ...optiplex, categoryId: 179 }]);
  world.found.set("optiplex", listings(1));
  await watcher.run(at(15));
  assert.equal(world.calls.length, 2);
  assert.deepEqual(watcher.problems(), []);
});

test("a list that's broken over midnight doesn't keep yesterday's used-up limit as a problem", async () => {
  const { world, watcher } = setup([{ ...optiplex, everyMinutes: 5 }], { limits: { callsPerDay: 1 } });
  await watcher.run(new Date("2026-11-18T22:00:00.000Z"));
  assert.equal(watcher.problems()[0]?.code, "deals-limit");
  world.list = new Error("it isn't valid JSON");
  await watcher.run(new Date("2026-11-19T00:05:00.000Z"));
  assert.deepEqual(watcher.problems().map((problem) => problem.code), ["deals-list"]);
  assert.equal(watcher.status().callsToday, 0);
});

function fullOf(shown: Listing): FullListing {
  return {
    listing: shown,
    subtitle: null,
    description: "Tested and working.",
    conditionNote: null,
    categoryPath: null,
    brand: "Dell",
    model: null,
    specifics: [{ name: "RAM Size", value: "16 GB" }],
    returns: { accepted: true, days: 30, paidBy: "buyer" },
    postageOptions: [],
    collection: "none",
    inStock: true,
    available: 1,
    sold: null,
    minimumBid: null,
    reserveMet: null,
    bidders: null,
    lotSize: null,
  };
}

function richSetup(searches: Record<string, unknown>[] = [optiplex], options: { quiet?: unknown; limits?: Record<string, number>; keepSeen?: boolean; digest?: string; digestHealth?: string } = {}) {
  const world = {
    list: readSearches(JSON.stringify({ searches, limits: options.limits, quiet: options.quiet, digest: options.digest, digestHealth: options.digestHealth }), ["ebay"]),
    failSend: false,
    found: new Map<string, Listing[] | SourceError>(),
    sent: [] as Notification[],
    searchCalls: [] as { id: string; maxPages: number }[],
    fullCalls: [] as string[],
    fullReply: null as FullListing | SourceError | Error | null,
    nameCalls: [] as [string, string | null][],
    namesReply: { categoryId: "179", categories: [], details: [{ name: "Form Factor", values: [{ value: "SFF", count: 9 }] }] } as DetailNames | SourceError | Error,
    lookupCalls: [] as string[],
    lookupReply: null as SourceError | null,
    groups: new Map<string, ListingOption[] | SourceError>(),
    groupCalls: [] as string[],
    itemReply: null as ItemRead | null,
    ...fakeStore(options.keepSeen ?? true),
  };
  const ebay: Source = {
    async search(search, maxPages) {
      world.searchCalls.push({ id: search.id, maxPages });
      const reply = world.found.get(search.id) ?? [];
      if (reply instanceof Error) throw reply;
      return { listings: reply, total: reply.length, complete: true, calls: 1, skipped: 0 };
    },
    async full(ref) {
      world.fullCalls.push(ref);
      if (world.fullReply instanceof Error) throw world.fullReply;
      const shown = [...world.found.values()].flatMap((reply) => (Array.isArray(reply) ? reply : [])).find((entry) => entry.ref === ref);
      return { full: world.fullReply ?? fullOf(shown ?? listing(999)), calls: 1 };
    },
    async item() {
      return { item: world.itemReply ?? { full: fullOf(listing(1)), categoryIds: [], options: null }, calls: 1 };
    },
    async options(groupId) {
      world.groupCalls.push(groupId);
      const reply = world.groups.get(groupId) ?? [];
      if (reply instanceof Error) throw reply;
      return { options: reply, calls: 1 };
    },
    async detailNames(query, categoryId) {
      world.nameCalls.push([query, categoryId]);
      if (world.namesReply instanceof Error) throw world.namesReply;
      return { names: world.namesReply, calls: 1 };
    },
    async categories(query) {
      world.lookupCalls.push(`categories ${query}`);
      if (world.lookupReply !== null) throw world.lookupReply;
      return { categories: { categories: [{ id: "170083", name: "Memory (RAM)", path: "Memory (RAM)" }] }, calls: 2 };
    },
    async categoryDetails(categoryId) {
      world.lookupCalls.push(`details ${categoryId}`);
      if (world.lookupReply !== null) throw world.lookupReply;
      return { details: { categoryId, details: [] }, calls: 1 };
    },
  };
  const build = (sources: Record<string, Source> = { ebay }) =>
    createDealWatcher({
      loadSearches: async () => world.list,
      sources,
      store: world.store,
      notify: async (notification) => {
        if (world.failSend) throw new Error("ntfy is down");
        world.sent.push(notification);
      },
    });
  return { world, watcher: build(), restart: build };
}

function auction(n: number, endsInMinutes: number, overrides: Partial<Listing> = {}): Listing {
  return listing(n, { buying: ["AUCTION"], bids: 2, endsAt: at(endsInMinutes).toISOString(), ...overrides });
}

test("a listing the title checks hide is counted under looks, never alerts and isn't a match, and a search with them off keeps it", async () => {
  const machine = { ...optiplex, group: "whole pc" };
  const part = { title: "Dell OptiPlex 7070 SFF 200W PSU power supply" };
  const { world, watcher } = richSetup([machine]);
  world.found.set("optiplex", [listing(1)]);
  await watcher.run(at(0));
  world.found.set("optiplex", [listing(1), listing(2, part)]);
  const before = world.sent.length;
  await watcher.run(at(30));
  assert.equal(world.sent.length, before, "the part sends nothing");
  assert.deepEqual(watcher.searches(at(30))[0].hidden, { looks: 1 });
  assert.deepEqual(watcher.matches(at(30))[0].listings.map((found) => found.id), [listing(1).id]);
  const off = richSetup([{ ...machine, titleChecks: false }]);
  off.world.found.set("optiplex", [listing(1), listing(2, part)]);
  await off.watcher.run(at(0));
  assert.deepEqual(off.watcher.searches(at(0))[0].hidden, {});
  assert.equal(off.watcher.matches(at(0))[0].listings.length, 2);
});

test("each search says how many listings each rule hid at its last check", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, maxPrice: 95, exclude: ["number 3"], avoid: ["faulty"], sellerMinPercent: 99 }]);
  world.found.set("optiplex", [listing(1), listing(2), listing(3), listing(4, { title: "OptiPlex 7070 faulty" }), listing(9), listing(5, { sellerPercent: 90 }), listing(10)]);
  await watcher.run(at(0));
  assert.deepEqual(watcher.searches()[0].hidden, { words: 1, avoid: 1, price: 2, seller: 1 });
  assert.equal(watcher.searches()[0].matches, 2);
  world.found.set("optiplex", [listing(1)]);
  await watcher.run(at(30));
  assert.deepEqual(watcher.searches()[0].hidden, {});
});

test("a search that prefers item details gets one more call than the others, within the calls left", async () => {
  const details = { categoryId: 179, details: { "Form Factor": ["SFF"] } };
  const { world, watcher } = richSetup([{ ...optiplex, ...details }, { ...ram, ...details, detailsMode: "only" }, { id: "plain", name: "Plain", switch: "on", query: "x" }]);
  await watcher.run(at(0));
  assert.deepEqual(world.searchCalls, [{ id: "optiplex", maxPages: 4 }, { id: "ram", maxPages: 3 }, { id: "plain", maxPages: 3 }]);
  const tight = richSetup([{ ...optiplex, ...details }], { limits: { callsPerDay: 2 } });
  await tight.watcher.run(at(0));
  assert.deepEqual(tight.world.searchCalls, [{ id: "optiplex", maxPages: 2 }]);
});

test("when eBay says how long to wait, the watcher waits that long, but never under ten minutes or over a day", async () => {
  const waits: [number | null, number, number][] = [
    [2 * 60 * 60_000, 119, 121],
    [60_000, 9, 11],
    [null, 59, 61],
    [7 * 24 * 60 * 60_000, 24 * 60 - 1, 24 * 60 + 1],
  ];
  for (const [retryAfterMs, stillWaiting, checkedAgain] of waits) {
    const { world, watcher } = richSetup();
    const busy = failed("busy");
    busy.retryAfterMs = retryAfterMs;
    world.found.set("optiplex", busy);
    await watcher.run(at(0));
    world.found.set("optiplex", []);
    await watcher.run(at(stillWaiting));
    assert.equal(world.searchCalls.length, 1, String(retryAfterMs));
    await watcher.run(at(checkedAgain));
    assert.equal(world.searchCalls.length, 2, String(retryAfterMs));
  }
});

test("a wait from eBay only changes the pause for too many requests", async () => {
  const { world, watcher } = richSetup();
  const down = failed("down");
  down.retryAfterMs = 5 * 60 * 60_000;
  world.found.set("optiplex", down);
  await watcher.run(at(0));
  world.found.set("optiplex", []);
  await watcher.run(at(11));
  assert.equal(world.searchCalls.length, 2);
});

test("with a guide price, a great deal goes out at high priority and one over the guide at low", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, guidePrice: 100 }]);
  await watcher.run(at(0));
  world.found.set("optiplex", [listing(1, { price: 7900 }), listing(2, { price: 9000 }), listing(3, { price: 10100 })]);
  await watcher.run(at(30));
  assert.deepEqual(world.sent.slice(1).map((sent) => sent.priority), [4, undefined, 2]);
  assert.ok(world.sent[1].message.includes("21% under your £100.00 guide price."));
});

test("quiet hours follow the clock in London, summer and winter, and may cross midnight", () => {
  const night = { from: 23 * 60, to: 7 * 60, allow: "none" as const };
  const cases: [string, boolean][] = [
    ["2026-11-18T22:59:00.000Z", false],
    ["2026-11-18T23:00:00.000Z", true],
    ["2026-11-19T03:30:00.000Z", true],
    ["2026-11-19T06:59:00.000Z", true],
    ["2026-11-19T07:00:00.000Z", false],
    ["2026-06-18T21:59:00.000Z", false],
    ["2026-06-18T22:00:00.000Z", true],
    ["2026-06-19T05:59:00.000Z", true],
    ["2026-06-19T06:00:00.000Z", false],
  ];
  for (const [time, quiet] of cases) assert.equal(inQuiet(night, new Date(time)), quiet, time);
  const lunch = { from: 12 * 60, to: 13 * 60, allow: "none" as const };
  assert.deepEqual(["2026-11-18T11:59:00.000Z", "2026-11-18T12:00:00.000Z", "2026-11-18T12:59:00.000Z", "2026-11-18T13:00:00.000Z"].map((time) => inQuiet(lunch, new Date(time))), [false, true, true, false]);
  assert.equal(inQuiet(null, new Date("2026-11-19T03:30:00.000Z")), false);
});

test("in quiet hours alerts are held, not lost, and arrive once at the first check after", async () => {
  const { world, watcher } = richSetup([optiplex], { quiet: { from: "12:10", to: "13:00" } });
  await watcher.run(at(0));
  assert.equal(world.sent.length, 1);
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(30));
  assert.equal(world.sent.length, 1);
  assert.deepEqual(watcher.status(at(30)).quiet, { from: "12:10", to: "13:00", allow: "none", now: true });
  await watcher.run(at(60));
  assert.deepEqual(titles(world.sent.slice(1)), ["Deal: OptiPlex", "Deal: OptiPlex"]);
  assert.equal(watcher.status(at(60)).quiet?.now, false);
  await watcher.run(at(90));
  assert.equal(world.sent.length, 3);
});

test("quiet hours that allow great deals let those through and hold the rest", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, guidePrice: 100 }], { quiet: { from: "12:10", to: "13:00", allow: "great" } });
  await watcher.run(at(0));
  world.found.set("optiplex", [listing(1, { price: 7000 }), listing(2, { price: 9500 })]);
  await watcher.run(at(30));
  assert.deepEqual(world.sent.slice(1).map((sent) => [sent.message.split("\n")[0], sent.priority]), [["Dell OptiPlex 7070 SFF number 1", 4]]);
  await watcher.run(at(60));
  assert.deepEqual(world.sent.slice(2).map((sent) => sent.message.split("\n")[0]), ["Dell OptiPlex 7070 SFF number 2"]);
  await watcher.run(at(90));
  assert.equal(world.sent.length, 3);
});

test("quiet hours that allow nothing hold even a great deal", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, guidePrice: 100 }], { quiet: { from: "12:10", to: "13:00" } });
  await watcher.run(at(0));
  world.found.set("optiplex", [listing(1, { price: 5000 })]);
  await watcher.run(at(30));
  assert.equal(world.sent.length, 1);
  await watcher.run(at(60));
  assert.equal(world.sent.length, 2);
});

test("in memory-only mode, alerts held by quiet hours still come after a restart", async () => {
  const { world, watcher, restart } = richSetup([optiplex], { quiet: { from: "12:10", to: "13:00" }, keepSeen: false });
  await watcher.run(at(0));
  world.found.set("optiplex", [listing(1, { listedAt: at(20).toISOString() })]);
  await watcher.run(at(30));
  assert.equal(world.sent.length, 1);
  await restart().run(at(60));
  assert.deepEqual(titles(world.sent.slice(1)), ["Deal: OptiPlex"]);
});

test("a search's own daily limit holds the rest until tomorrow, without a roll-up it has no room for", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, alertsPerDay: 2 }]);
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2, 3, 4, 5));
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent.slice(1)), ["Deal: OptiPlex", "Deal: OptiPlex"]);
  assert.deepEqual([watcher.searches()[0].alertsToday, watcher.searches()[0].alertsPerDay], [2, 2]);
  await watcher.run(at(60));
  assert.equal(world.sent.length, 3);
  await watcher.run(at(24 * 60));
  assert.deepEqual(world.sent.slice(3).map((sent) => sent.message.split("\n")[0]), ["Dell OptiPlex 7070 SFF number 3", "Dell OptiPlex 7070 SFF number 4"]);
  assert.equal(watcher.searches()[0].alertsToday, 2);
});

test("a roll-up counts as one of a search's alerts for the day", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, alertsPerDay: 3 }], { limits: { alertsPerCheck: 2 } });
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2, 3, 4, 5, 6));
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent.slice(1)), ["Deal: OptiPlex", "Deal: OptiPlex", "Deals: 4 more for OptiPlex"]);
  assert.equal(watcher.searches()[0].alertsToday, 3);
  world.found.set("optiplex", listings(1, 2, 3, 4, 5, 6, 7));
  await watcher.run(at(60));
  assert.equal(world.sent.length, 4);
});

test("one search's daily limit doesn't hold another search back", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, alertsPerDay: 1 }, ram]);
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2));
  world.found.set("ram", listings(11, 12));
  await watcher.run(at(60));
  assert.deepEqual(titles(world.sent.slice(1)), ["Deal: OptiPlex", "Deal: DDR4 RAM", "Deal: DDR4 RAM"]);
  assert.deepEqual(watcher.searches().map((search) => search.alertsToday), [1, 2]);
});

const bidding = { ...optiplex, buying: ["auction"], endingSoonMinutes: 30, everyMinutes: 5 };

test("an auction already seen gets one ending-soon alert when it's inside the window, and never a second", async () => {
  const { world, watcher } = richSetup([bidding]);
  world.found.set("optiplex", [auction(1, 180)]);
  await watcher.run(at(0));
  await watcher.run(at(120));
  assert.equal(world.sent.length, 1);
  await watcher.run(at(150));
  assert.deepEqual(world.sent.slice(1).map((sent) => [sent.title, sent.priority, sent.message.split("\n")[2]]), [["Ending soon: OptiPlex", 4, "Used. Auction, 2 bids so far, ends in 30m."]]);
  await watcher.run(at(175));
  assert.equal(world.sent.length, 2);
});

test("an auction that first appears inside the window gets its normal alert and no ending-soon one", async () => {
  const { world, watcher } = richSetup([bidding]);
  await watcher.run(at(0));
  world.found.set("optiplex", [auction(1, 50)]);
  await watcher.run(at(30));
  await watcher.run(at(40));
  assert.deepEqual(titles(world.sent.slice(1)), ["Deal: OptiPlex"]);
});

test("no ending-soon alert for an auction inside the window at the first check, one that has ended, or a buy-it-now listing", async () => {
  const { world, watcher } = richSetup([{ ...bidding, buying: ["auction", "buy it now"] }]);
  world.found.set("optiplex", [auction(1, 20), auction(2, 45), listing(3, { endsAt: at(45).toISOString() }), auction(4, 45, { buying: ["AUCTION", "FIXED_PRICE"] })]);
  await watcher.run(at(0));
  await watcher.run(at(30));
  assert.deepEqual(world.sent.slice(1).map((sent) => sent.message.split("\n")[0]), ["Dell OptiPlex 7070 SFF number 2"]);
  await watcher.run(at(50));
  assert.equal(world.sent.length, 2);
});

test("the ending-soon mark survives a restart when seen listings are kept on disk", async () => {
  const { world, watcher, restart } = richSetup([bidding]);
  world.found.set("optiplex", [auction(1, 180)]);
  await watcher.run(at(0));
  await watcher.run(at(155));
  assert.equal(world.sent.length, 2);
  await restart().run(at(170));
  assert.equal(world.sent.length, 2);
});

test("a search without endingSoonMinutes never sends an ending-soon alert", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, buying: ["auction"] }]);
  world.found.set("optiplex", [auction(1, 40)]);
  await watcher.run(at(0));
  await watcher.run(at(30));
  assert.equal(world.sent.length, 1);
});

test("a snoozed search isn't checked, even by Check now, until its time is up", async () => {
  const { world, watcher } = richSetup([optiplex, ram]);
  await watcher.run(at(0));
  assert.equal(await watcher.snooze("optiplex", at(120)), true);
  assert.deepEqual(watcher.searches().map((search) => [search.id, search.snoozed, search.snoozedUntil]), [["optiplex", true, at(120).toISOString()], ["ram", false, null]]);
  world.searchCalls.length = 0;
  await watcher.run(at(60));
  await watcher.run(at(90), true);
  assert.deepEqual(world.searchCalls.map((call) => call.id), ["ram", "ram"]);
  await watcher.run(at(120));
  assert.deepEqual(world.searchCalls.map((call) => call.id).filter((id) => id === "optiplex"), ["optiplex"]);
  assert.equal(watcher.searches()[0].snoozed, false);
});

test("a search snoozed until woken stays snoozed across a restart, and waking it brings it back", async () => {
  const { world, watcher, restart } = richSetup();
  await watcher.run(at(0));
  assert.equal(await watcher.snooze("optiplex", null), true);
  const again = restart();
  world.searchCalls.length = 0;
  await again.run(at(600));
  assert.equal(world.searchCalls.length, 0);
  assert.deepEqual([again.searches()[0].snoozed, again.searches()[0].snoozedUntil], [true, null]);
  assert.equal(await again.wake("optiplex"), true);
  await again.run(at(601));
  assert.equal(world.searchCalls.length, 1);
});

test("snoozing works before the first check, saves straight away, and refuses a search that isn't in the list", async () => {
  const { world, watcher } = richSetup();
  assert.equal(await watcher.snooze("nope", at(60)), false);
  assert.equal(await watcher.wake("nope"), false);
  assert.equal(world.disk.saves, 0);
  assert.equal(await watcher.snooze("optiplex", at(60)), true);
  assert.equal(world.disk.saves, 1);
  assert.ok(world.disk.text?.includes(at(60).toISOString()));
  await watcher.run(at(0));
  assert.equal(world.searchCalls.length, 0);
});

test("a snooze for a search that's been removed from the list is forgotten", async () => {
  const { world, watcher } = richSetup([optiplex, ram]);
  await watcher.snooze("ram", null);
  world.list = readSearches(JSON.stringify({ searches: [optiplex] }), ["ebay"]);
  await watcher.run(at(0));
  assert.ok(!world.disk.text?.includes("snoozed"));
});

test("a snooze that can't be saved shows as the state problem, and clears when a save works", async () => {
  const { world, watcher } = richSetup();
  world.disk.failSave = true;
  assert.equal(await watcher.snooze("optiplex", null), true);
  assert.deepEqual(watcher.problems().map((problem) => problem.code), ["deals-state"]);
  world.disk.failSave = false;
  await watcher.wake("optiplex");
  assert.deepEqual(watcher.problems(), []);
});

test("matches says where each listing stands, how it compares with the guide price unless its option's price isn't known, and what to check first", async () => {
  const { world, watcher } = richSetup([{ ...ram, guidePrice: 50, unit: "GB" }]);
  world.found.set("ram", [
    listing(1, { title: "Corsair 32GB (2x16GB) DDR4", price: 3500, postage: 500, sellerType: "private", city: "Sometown", postcode: "ZZ9***", summary: "Tested", topRated: true }),
    listing(2, { title: "Kingston 32GB DDR4", price: 5500, postage: null, sellerFeedback: 2, variations: true, detailsMatch: true }),
  ]);
  await watcher.run(at(0));
  const [group] = watcher.matches(at(1));
  assert.equal(group.guidePrice, 5000);
  const [first, second] = group.listings;
  assert.deepEqual(
    { place: first.place, underGuide: first.underGuide, great: first.great, perUnit: first.perUnit, cautions: first.cautions, sellerType: first.sellerType, city: first.city, postcode: first.postcode, summary: first.summary, topRated: first.topRated },
    { place: 1, underGuide: 20, great: true, perUnit: { unit: "GB", amount: 32, pence: 125 }, cautions: [], sellerType: "private", city: "Sometown", postcode: "ZZ9***", summary: "Tested", topRated: true },
  );
  assert.deepEqual(
    { place: second.place, underGuide: second.underGuide, perUnit: second.perUnit, great: second.great, cautions: second.cautions, variations: second.variations, detailsMatch: second.detailsMatch },
    { place: 2, underGuide: null, perUnit: null, great: false, cautions: ["the seller has under 10 ratings", "the listing has more than one option, so this may be its lowest price", "postage isn't shown, which usually means collection only"], variations: true, detailsMatch: true },
  );
});

test("a listing among the current matches can be read in full, once, and again only after half an hour", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, guidePrice: 120 }]);
  world.found.set("optiplex", [listing(1, { id: "110000000001", ref: "v1|110000000001|0" }), listing(2, { id: "110000000002", ref: "v1|110000000002|0" })]);
  await watcher.run(at(0));
  const before = watcher.status().callsToday;
  const reply = await watcher.full("110000000001", at(1));
  assert.equal(reply.status, "ok");
  if (reply.status !== "ok") return;
  assert.deepEqual([reply.searchId, reply.searchName, reply.fetchedAt, reply.listing.id, reply.listing.place, reply.listing.underGuide], ["optiplex", "OptiPlex", at(1).toISOString(), "110000000001", 1, 24]);
  assert.deepEqual([reply.full.description, reply.full.specifics, reply.full.returns], ["Tested and working.", [{ name: "RAM Size", value: "16 GB" }], { accepted: true, days: 30, paidBy: "buyer" }]);
  assert.ok(!Object.hasOwn(reply.full, "listing"));
  assert.ok(!JSON.stringify(reply).includes("v1|"));
  await watcher.full("110000000001", at(20));
  assert.deepEqual(world.fullCalls, ["v1|110000000001|0"]);
  assert.equal(watcher.status().callsToday, before + 1);
  const later = await watcher.full("110000000001", at(32));
  assert.equal(world.fullCalls.length, 2);
  assert.equal(later.status === "ok" && later.fetchedAt, at(32).toISOString());
  assert.equal(watcher.status().callsToday, before + 2);
});

test("the full listing shows eBay's latest price for it, measured against the other matches", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, guidePrice: 100 }]);
  world.found.set("optiplex", [listing(1, { id: "110000000001", ref: "v1|110000000001|0", price: 9000 }), listing(2, { id: "110000000002", price: 8000 })]);
  await watcher.run(at(0));
  world.fullReply = fullOf(listing(1, { id: "v1-odd-id", url: "https://evil.example/x", price: 7000 }));
  const reply = await watcher.full("110000000001", at(1));
  assert.equal(reply.status, "ok");
  if (reply.status !== "ok") return;
  assert.deepEqual([reply.listing.id, reply.listing.url, reply.listing.price, reply.listing.place, reply.listing.underGuide, reply.listing.great], ["110000000001", "https://www.ebay.co.uk/itm/110000000001", 7000, 1, 30, true]);
});

test("only a listing among the fresh matches of a switched-on search can be read in full", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, maxPrice: 100 }]);
  world.found.set("optiplex", [listing(1, { id: "110000000001", ref: "v1|110000000001|0" }), listing(20, { id: "110000000020", ref: "v1|110000000020|0" })]);
  assert.deepEqual(await watcher.full("110000000001", at(0)), { status: "unknown" });
  await watcher.run(at(0));
  for (const id of ["110000000020", "999", "v1|110000000001|0", "", "__proto__"]) assert.deepEqual(await watcher.full(id, at(1)), { status: "unknown" }, id);
  assert.deepEqual(await watcher.full("110000000001", at(6 * 60 + 1)), { status: "unknown" });
  assert.equal(world.fullCalls.length, 0);
});

test("a listing that has gone, or one eBay won't give, is reported and its call still counted", async () => {
  const { world, watcher } = richSetup();
  world.found.set("optiplex", [listing(1, { id: "110000000001", ref: "v1|110000000001|0" }), listing(2, { id: "110000000002" })]);
  await watcher.run(at(0));
  const before = watcher.status().callsToday;
  world.fullReply = new Error("boom");
  assert.deepEqual(await watcher.full("110000000001", at(1)), { status: "failed", message: "the check stopped unexpectedly", gone: false });
  world.fullReply = failed("request");
  assert.deepEqual(await watcher.full("110000000001", at(2)), { status: "failed", message: "eBay refused the search", gone: false });
  assert.deepEqual(watcher.matches(at(2))[0].listings.map((shown) => shown.id), ["110000000001", "110000000002"]);
  world.fullReply = failed("gone");
  assert.deepEqual(await watcher.full("110000000001", at(3)), { status: "failed", message: "eBay says that listing has gone", gone: true });
  assert.equal(watcher.status().callsToday, before + 3);
  assert.deepEqual(await watcher.full("110000000001", at(4)), { status: "unknown" });
  assert.deepEqual(await watcher.full("110000000002", at(4)), { status: "failed", message: "this listing can't be read in full", gone: false });
  assert.equal(world.fullCalls.length, 3);
});

test("a listing a full read finds gone or sold out leaves the matches at once and is hidden as ended for six hours", async () => {
  const { world, watcher } = richSetup();
  const shown = [listing(1, { id: "110000000001", ref: "v1|110000000001|0" }), listing(2, { id: "110000000002", ref: "v1|110000000002|0" }), listing(3, { id: "110000000003", ref: "v1|110000000003|0" })];
  world.found.set("optiplex", shown);
  await watcher.run(at(0));
  world.fullReply = failed("gone");
  await watcher.full("110000000001", at(1));
  world.fullReply = { ...fullOf(shown[1]), inStock: false };
  const sold = await watcher.full("110000000002", at(2));
  assert.equal(sold.status === "ok" ? sold.full.inStock : null, false);
  assert.deepEqual(watcher.matches(at(3))[0].listings.map((entry) => entry.id), ["110000000003"]);
  assert.deepEqual(watcher.matches(at(3))[0].count, 1);
  world.found.set("optiplex", [...shown, listing(4, { id: "110000000004" })]);
  world.sent.length = 0;
  await watcher.run(at(30));
  assert.deepEqual(watcher.matches(at(31))[0].listings.map((entry) => entry.id), ["110000000003", "110000000004"]);
  assert.deepEqual(watcher.searches(at(31))[0].hidden, { ended: 2 });
  assert.equal(world.sent.filter((notification) => notification.title.startsWith("Deal:")).length, 1);
  world.fullReply = { ...fullOf(shown[2]), inStock: true };
  await watcher.full("110000000003", at(32));
  await watcher.run(at(60));
  assert.deepEqual(watcher.searches(at(61))[0].hidden, { ended: 2 });
  await watcher.run(at(6 * 60 + 2));
  assert.deepEqual(watcher.searches(at(6 * 60 + 3))[0].hidden, {});
  assert.deepEqual(watcher.matches(at(6 * 60 + 3))[0].listings.map((entry) => entry.id), ["110000000001", "110000000002", "110000000003", "110000000004"]);
  assert.equal(world.sent.filter((notification) => notification.title.startsWith("Deal:")).length, 1);
});

test("explaining a listing eBay says is sold out, or gone, leaves it out of the matches too", async () => {
  const { world, watcher, items } = explainSetup([optiplex]);
  world.found.set("optiplex", [listing(1, { id: "110000000001" }), listing(2, { id: "110000000002" })]);
  await watcher.run(at(0));
  items.reply = { full: { ...fullOf(listing(1, { id: "110000000001" })), inStock: false }, categoryIds: [], options: null };
  const sold = await watcher.explain("110000000001", "optiplex", at(1));
  assert.deepEqual(sold.status === "ok" ? [sold.value.searches[0].verdict, sold.value.searches[0].says] : [], ["sold", "eBay says it's sold out, so the watcher leaves it out for six hours."]);
  items.reply = failed("gone");
  await watcher.explain("110000000002", "optiplex", at(2));
  assert.deepEqual(watcher.matches(at(3))[0].listings, []);
});

test("once the day's calls are used, nothing more is read in full or looked up", async () => {
  const { world, watcher } = richSetup([optiplex], { limits: { callsPerDay: 2 } });
  world.found.set("optiplex", [listing(1, { id: "110000000001", ref: "v1|110000000001|0" }), listing(2, { id: "110000000002", ref: "v1|110000000002|0" })]);
  await watcher.run(at(0));
  assert.equal((await watcher.full("110000000001", at(1))).status, "ok");
  assert.deepEqual(await watcher.full("110000000002", at(2)), { status: "limit" });
  assert.deepEqual(await watcher.detailNames("ebay", "optiplex", null), { status: "limit" });
  assert.equal((await watcher.full("110000000001", at(3))).status, "ok");
  assert.deepEqual([world.fullCalls.length, world.nameCalls.length], [1, 0]);
});

test("a query's item details can be looked up, and the call counts even before the first check", async () => {
  const { world, watcher } = richSetup();
  assert.deepEqual(await watcher.detailNames("ebay", "optiplex 7070", "179", at(0)), { status: "ok", names: { categoryId: "179", categories: [], details: [{ name: "Form Factor", values: [{ value: "SFF", count: 9 }] }] } });
  assert.deepEqual(world.nameCalls, [["optiplex 7070", "179"]]);
  world.namesReply = failed("request", 1);
  assert.deepEqual(await watcher.detailNames("ebay", "ddr4", null, at(0)), { status: "failed", message: "eBay refused the search" });
  world.namesReply = new Error("boom");
  assert.deepEqual(await watcher.detailNames("ebay", "ddr4", null, at(0)), { status: "failed", message: "the check stopped unexpectedly" });
  assert.deepEqual(await watcher.detailNames("other", "ddr4", null, at(0)), { status: "failed", message: "that source can't list item details" });
  await watcher.run(at(0));
  assert.equal(watcher.status().callsToday, 4);
});

test("a source that can only search still works, and says it can't do the rest", async () => {
  const { world, restart } = richSetup();
  const plain: Source = { search: async () => ({ listings: [listing(1, { id: "110000000001", ref: "v1|110000000001|0" })], total: 1, complete: true, calls: 1, skipped: 0 }) };
  const watcher = restart({ ebay: plain });
  await watcher.run(at(0));
  assert.deepEqual(await watcher.full("110000000001", at(1)), { status: "failed", message: "this listing can't be read in full", gone: false });
  assert.deepEqual(await watcher.detailNames("ebay", "x", null), { status: "failed", message: "that source can't list item details" });
  assert.equal(world.sent.length, 1);
});

test("a new day clears each search's count of alerts", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, alertsPerDay: 5 }]);
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(30));
  assert.equal(watcher.searches()[0].alertsToday, 2);
  await watcher.run(at(24 * 60));
  assert.equal(watcher.searches()[0].alertsToday, 0);
  assert.ok(!world.disk.text?.includes("alertsToday"));
});

test("an auction that eBay still lists after its end time gets no ending-soon alert", async () => {
  const { world, watcher } = richSetup([bidding]);
  world.found.set("optiplex", [auction(1, 100)]);
  await watcher.run(at(0));
  await watcher.run(at(240));
  assert.equal(world.sent.length, 1);
});

test("an auction's low opening bid isn't a great deal: it goes out at the default priority and waits for quiet hours to end", async () => {
  const both = { ...optiplex, buying: ["auction", "buy it now"], guidePrice: 120 };
  const { world, watcher } = richSetup([both], { quiet: { from: "12:10", to: "13:00", allow: "great" } });
  await watcher.run(at(0));
  world.found.set("optiplex", [auction(1, 6 * 24 * 60, { price: 99 }), listing(2, { price: 9000 })]);
  await watcher.run(at(30));
  assert.deepEqual(world.sent.slice(1).map((sent) => [sent.message.split("\n")[0], sent.priority]), [["Dell OptiPlex 7070 SFF number 2", 4]]);
  await watcher.run(at(60));
  assert.deepEqual(world.sent.slice(2).map((sent) => [sent.message.split("\n")[0], sent.priority]), [["Dell OptiPlex 7070 SFF number 1", undefined]]);
  const [group] = watcher.matches(at(61));
  assert.deepEqual(group.listings.map((shown) => [shown.price, shown.great, shown.underGuide]), [[99, false, null], [9000, true, 25]]);
});

test("a wait of more than an hour from eBay is reported straight away, and a shorter one only after three tries", async () => {
  const long = richSetup([optiplex, ram]);
  const busy = failed("busy");
  busy.retryAfterMs = 6 * 60 * 60_000;
  long.world.found.set("optiplex", busy);
  await long.watcher.run(at(0));
  assert.deepEqual(long.watcher.problems(), [{ code: "deals-source", message: "The deal watcher can't check its searches: eBay says too many requests." }]);
  long.world.found.set("optiplex", []);
  await long.watcher.run(at(6 * 60 + 1));
  assert.deepEqual(long.watcher.problems(), []);

  const short = richSetup();
  const brief = failed("busy");
  brief.retryAfterMs = 20 * 60_000;
  short.world.found.set("optiplex", brief);
  await short.watcher.run(at(0));
  assert.deepEqual(short.watcher.problems(), []);
});

test("while eBay has asked for a wait, nothing is read in full or looked up either", async () => {
  const { world, watcher } = richSetup([optiplex, ram]);
  world.found.set("optiplex", [listing(1, { id: "110000000001", ref: "v1|110000000001|0" })]);
  await watcher.run(at(0));
  const busy = failed("busy");
  busy.retryAfterMs = 3 * 60 * 60_000;
  world.found.set("ram", busy);
  await watcher.run(at(60));
  assert.deepEqual(await watcher.full("110000000001", at(61)), { status: "waiting" });
  assert.deepEqual(await watcher.detailNames("ebay", "ddr4", null, at(61)), { status: "waiting" });
  assert.deepEqual([world.fullCalls.length, world.nameCalls.length], [0, 0]);
  assert.equal((await watcher.full("110000000001", at(60 + 181))).status, "ok");
});

test("a read that eBay answers with too many requests makes the searches wait too", async () => {
  const { world, watcher } = richSetup();
  world.found.set("optiplex", [listing(1, { id: "110000000001", ref: "v1|110000000001|0" })]);
  await watcher.run(at(0));
  const busy = failed("busy");
  busy.retryAfterMs = 2 * 60 * 60_000;
  world.fullReply = busy;
  assert.deepEqual(await watcher.full("110000000001", at(1)), { status: "failed", message: "eBay says too many requests", gone: false });
  world.searchCalls.length = 0;
  await watcher.run(at(60));
  assert.equal(world.searchCalls.length, 0);
  await watcher.run(at(122));
  assert.equal(world.searchCalls.length, 1);
});

test("asking for the same listing several times at once makes one call, and the day's limit holds under a rush", async () => {
  const { world, watcher } = richSetup([optiplex], { limits: { callsPerDay: 3 } });
  world.found.set("optiplex", [1, 2, 3, 4, 5, 6].map((n) => listing(n, { id: String(110000000000 + n), ref: `v1|${110000000000 + n}|0` })));
  await watcher.run(at(0));
  const same = await Promise.all(Array.from({ length: 8 }, () => watcher.full("110000000001", at(1))));
  assert.deepEqual([...new Set(same.map((reply) => reply.status))], ["ok"]);
  assert.equal(world.fullCalls.length, 1);
  const rush = await Promise.all([2, 3, 4, 5, 6].map((n) => watcher.full(String(110000000000 + n), at(2))));
  assert.deepEqual(rush.map((reply) => reply.status), ["ok", "limit", "limit", "limit", "limit"]);
  assert.equal(world.fullCalls.length, 2);
  assert.equal(watcher.status().callsToday, 3);
});

test("at most 150 listings are read in full or looked up in a day, whatever the call limit", async () => {
  const { world, watcher } = richSetup();
  world.found.set("optiplex", Array.from({ length: 160 }, (_, i) => listing(i + 1, { id: String(110000000001 + i), ref: `v1|${110000000001 + i}|0` })));
  await watcher.run(at(0));
  const replies = [];
  for (let i = 0; i < 152; i++) replies.push((await watcher.full(String(110000000001 + i), at(1))).status);
  assert.deepEqual([replies.filter((status) => status === "ok").length, replies.slice(150)], [150, ["limit", "limit"]]);
  assert.deepEqual(await watcher.detailNames("ebay", "ddr4", null, at(2)), { status: "limit" });
  assert.equal((await watcher.full("110000000150", at(3))).status, "ok");
  assert.equal(world.fullCalls.length, 150);
  world.found.set("optiplex", Array.from({ length: 160 }, (_, i) => listing(i + 1, { id: String(110000000001 + i), ref: `v1|${110000000001 + i}|0` })));
  await watcher.run(at(24 * 60));
  assert.equal((await watcher.full("110000000155", at(24 * 60 + 1))).status, "ok");
});

test("ending-soon alerts go out soonest first, one each, never inside a roll-up, and the rest follow at the next check", async () => {
  const { world, watcher } = richSetup([bidding], { limits: { alertsPerCheck: 1 } });
  world.found.set("optiplex", [auction(1, 200), auction(2, 190), auction(3, 195)]);
  await watcher.run(at(0));
  const sentAt = async (minutes: number) => {
    const before = world.sent.length;
    await watcher.run(at(minutes));
    return world.sent.slice(before).map((sent) => `${sent.title} / ${sent.message.split("\n")[0].slice(-8)}`);
  };
  assert.deepEqual(await sentAt(175), ["Ending soon: OptiPlex / number 2"]);
  assert.deepEqual(await sentAt(180), ["Ending soon: OptiPlex / number 3"]);
  assert.deepEqual(await sentAt(185), ["Ending soon: OptiPlex / number 1"]);
  assert.deepEqual(await sentAt(189), []);
});

test("an ending-soon alert held by quiet hours or the search's daily limit is kept for the next check, not marked as sent", async () => {
  const quiet = richSetup([bidding], { quiet: { from: "12:10", to: "13:00" } });
  quiet.world.found.set("optiplex", [auction(1, 80)]);
  await quiet.watcher.run(at(0));
  await quiet.watcher.run(at(55));
  assert.equal(quiet.world.sent.length, 1);
  await quiet.watcher.run(at(60));
  assert.deepEqual(titles(quiet.world.sent.slice(1)), ["Ending soon: OptiPlex"]);

  const limited = richSetup([{ ...bidding, alertsPerDay: 1 }]);
  await limited.watcher.run(at(0));
  limited.world.found.set("optiplex", [auction(1, 200), auction(2, 11 * 60 + 45)]);
  await limited.watcher.run(at(5));
  assert.deepEqual(titles(limited.world.sent.slice(1)), ["Deal: OptiPlex"]);
  await limited.watcher.run(at(175));
  assert.equal(limited.world.sent.length, 2);
  limited.world.found.set("optiplex", [auction(2, 11 * 60 + 45)]);
  await limited.watcher.run(at(12 * 60 + 5));
  assert.deepEqual(titles(limited.world.sent.slice(2)), ["Deal: OptiPlex"]);
});

test("the now-watching message still comes in quiet hours, silently", async () => {
  const { world, watcher } = richSetup([optiplex], { quiet: { from: "11:00", to: "13:00" } });
  await watcher.run(at(0));
  assert.deepEqual(world.sent.map((sent) => [sent.title, sent.priority]), [["Deal watcher: now watching", 2]]);
  const loud = richSetup();
  await loud.watcher.run(at(0));
  assert.ok(!Object.hasOwn(loud.world.sent[0], "priority"));
});

test("snoozing a search clears its old failure, so it stops showing as a problem", async () => {
  const { world, watcher } = richSetup();
  world.found.set("optiplex", failed("request"));
  await watcher.run(at(0));
  assert.equal(watcher.problems().length, 1);
  await watcher.snooze("optiplex", null);
  assert.deepEqual(watcher.problems(), []);
  await watcher.run(at(600));
  assert.deepEqual([watcher.problems(), watcher.searches()[0].problem], [[], null]);
});

test("matches can be asked for fewer listings per search, never more than fifty", async () => {
  const { world, watcher } = richSetup();
  world.found.set("optiplex", Array.from({ length: 60 }, (_, i) => listing(i + 1)));
  await watcher.run(at(0));
  assert.deepEqual([15, undefined, 500].map((most) => [watcher.matches(at(1), most)[0].listings.length, watcher.matches(at(1), most)[0].count]), [[15, 60], [50, 60], [50, 60]]);
});

test("a damaged state file's note isn't lost when a snooze and the first check load it at the same moment", async () => {
  const { world, restart } = richSetup();
  let loads = 0;
  const slow = { ...world.store, load: async () => ({ memory: emptyMemory(), note: ++loads === 1 ? "The deal watcher's state file was damaged, so every search started fresh." : null }) };
  const watcher = createDealWatcher({ loadSearches: async () => world.list, sources: {}, store: slow, notify: async () => undefined });
  await Promise.all([watcher.snooze("optiplex", null), watcher.run(at(0))]);
  assert.deepEqual([loads, watcher.status().note], [1, "The deal watcher's state file was damaged, so every search started fresh."]);
  assert.equal(typeof restart, "function");
});

test("an ending-soon alert counts towards the search's daily limit, so a new listing in the same check waits", async () => {
  const { world, watcher } = richSetup([{ ...bidding, alertsPerDay: 1 }]);
  world.found.set("optiplex", [auction(1, 100)]);
  await watcher.run(at(0));
  world.found.set("optiplex", [auction(1, 100), auction(2, 600)]);
  await watcher.run(at(75));
  assert.deepEqual(titles(world.sent.slice(1)), ["Ending soon: OptiPlex"]);
  assert.equal(watcher.searches()[0].alertsToday, 1);
});
test("categories and a category's item details are looked up through the source, counting their calls against the day", async () => {
  const { world, watcher } = richSetup();
  assert.deepEqual(await watcher.categories("ebay", "ddr4", at(0)), { status: "ok", value: { categories: [{ id: "170083", name: "Memory (RAM)", path: "Memory (RAM)" }] } });
  assert.deepEqual(await watcher.categoryDetails("ebay", "170083", at(0)), { status: "ok", value: { categoryId: "170083", details: [] } });
  world.lookupReply = failed("request", 1);
  assert.deepEqual(await watcher.categories("ebay", "ddr4", at(0)), { status: "failed", message: "eBay refused the search" });
  assert.deepEqual(await watcher.categoryDetails("ebay", "1", at(0)), { status: "failed", message: "eBay refused the search" });
  assert.deepEqual(await watcher.categories("other", "ddr4", at(0)), { status: "failed", message: "that source can't suggest categories" });
  assert.deepEqual(await watcher.categoryDetails("other", "1", at(0)), { status: "failed", message: "that source can't list a category's item details" });
  assert.deepEqual(world.lookupCalls, ["categories ddr4", "details 170083", "categories ddr4", "details 1"]);
  await watcher.run(at(0));
  assert.equal(watcher.status().callsToday, 6);
});

test("category lookups stop when the day's calls are used or eBay asked to wait", async () => {
  const { world, watcher } = richSetup([optiplex], { limits: { callsPerDay: 1 } });
  await watcher.run(at(0));
  assert.deepEqual(await watcher.categories("ebay", "ddr4", at(1)), { status: "limit" });
  assert.deepEqual(await watcher.categoryDetails("ebay", "170083", at(1)), { status: "limit" });
  assert.deepEqual(world.lookupCalls, []);
  const { world: second, watcher: other } = richSetup();
  second.lookupReply = failed("busy", 1);
  assert.deepEqual(await other.categories("ebay", "ddr4", at(0)), { status: "failed", message: "eBay says too many requests" });
  assert.deepEqual(await other.categoryDetails("ebay", "170083", at(1)), { status: "waiting" });
});

test("once the day's eBay calls are used, a source that uses none is still checked", async () => {
  const checked: string[] = [];
  const spender: Source = {
    search: async (search) => {
      checked.push(search.id);
      return { listings: [], total: 0, complete: true, calls: 1, skipped: 0 };
    },
  };
  const free: Source = { ...spender, noCalls: true, search: async (search, pages) => ({ ...(await spender.search(search, pages)), calls: 0 }) };
  const list = readSearches(
    JSON.stringify({
      limits: { callsPerDay: 1 },
      searches: [
        { id: "first", name: "First", switch: "on", query: "a" },
        { id: "second", name: "Second", switch: "on", query: "b" },
        { id: "feed", name: "Feed", switch: "on", source: "free", query: "c" },
      ],
    }),
    ["ebay", "free"],
  );
  const watcher = createDealWatcher({
    loadSearches: async () => list,
    sources: { ebay: spender, free },
    store: { load: async () => ({ memory: emptyMemory(), note: null }), save: async () => undefined },
    notify: async () => undefined,
  });
  await watcher.run(at(0));
  assert.deepEqual(checked, ["first", "feed"]);
  assert.equal(watcher.status().callsToday, 1);
});

test("a search that hides item details gets one more page for each, and what they hide is counted under details", async () => {
  const ram = { id: "ram", name: "RAM", switch: "on", query: "ddr4", categoryId: 170083, hideDetails: { "Form Factor": ["SO-DIMM"], "Features": ["Registered"] } };
  const { world, watcher } = richSetup([ram]);
  world.found.set("ram", [listing(1, { id: "110000000001" }), listing(2, { id: "110000000002", hiddenDetail: "Form Factor" })]);
  await watcher.run(at(0));
  assert.deepEqual(world.searchCalls, [{ id: "ram", maxPages: 9 }]);
  const status = watcher.searches()[0];
  assert.equal(status.matches, 1);
  assert.equal(status.hidden?.details, 1);
});

test("matches can keep only some listings, counting what was kept and still placing each among all the matches", async () => {
  const { world, watcher } = richSetup();
  world.found.set("optiplex", [listing(1, { id: "110000000001", title: "OptiPlex 7070 i5", price: 9000 }), listing(2, { id: "110000000002", title: "OptiPlex 7070 i7", price: 12000 }), listing(3, { id: "110000000003", title: "OptiPlex 7070 i7 32GB", price: 15000 })]);
  await watcher.run(at(0));
  const [group] = watcher.matches(at(1), 1, (kept) => kept.title.includes("i7"));
  assert.deepEqual([group.count, group.listings.map((kept) => kept.id), group.listings[0].place], [2, ["110000000002"], 2]);
  assert.equal(watcher.matches(at(1))[0].count, 3);
});

const drive = { id: "drive", name: "4TB drive", switch: "on", query: "4tb nas hard drive", mustInclude: ["4tb"], maxWithPostage: 60, guidePrice: 70, unit: "TB", readOptions: true };

function sizes(group: string, ...priced: [string, number, boolean?][]): ListingOption[] {
  return priced.map(([size, price, inStock], n) => ({ ref: `v1|${group}|${n + 1}`, price, text: `Storage Capacity: ${size}`, inStock: inStock ?? true }));
}

function grouped(n: number, group: string, overrides: Partial<Listing> = {}): Listing {
  return listing(n, { id: `11000000000${n}`, title: `Seagate IronWolf NAS hard drive 1TB 2TB 4TB number ${n}`, price: 1500, postage: 0, variations: true, groupId: group, ref: `v1|${group}|0`, ...overrides });
}

test("with readOptions on, a listing with options is matched, alerted and shown at the price of the option that fits the search", async () => {
  const { world, watcher } = richSetup([drive]);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800], ["8 TB", 9900]));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(0));
  assert.deepEqual(world.groupCalls, ["201"]);
  assert.equal(watcher.status().callsToday, 2);
  const [shown] = watcher.matches(at(1))[0].listings;
  assert.deepEqual([shown.price, shown.total, shown.option, shown.variations, shown.great, shown.perUnit], [4800, 4800, "Storage Capacity: 4 TB", true, true, { unit: "TB", amount: 4, pence: 1200 }]);
  assert.deepEqual(shown.cautions, ["the listing has more than one option, and this is the price of Storage Capacity: 4 TB"]);
  world.groups.set("202", sizes("202", ["2 TB", 2000], ["4 TB", 4000]));
  world.found.set("drive", [grouped(1, "201"), grouped(2, "202")]);
  await watcher.run(at(31));
  assert.deepEqual(world.groupCalls, ["201", "202"]);
  const alert = world.sent.at(-1);
  assert.deepEqual([alert?.title, alert?.priority], ["Deal: 4TB drive", 4]);
  assert.match(alert?.message ?? "", /£40\.00/);
  assert.match(alert?.message ?? "", /About £10\.00 per TB \(4 TB, read from the option\)\./);
  assert.match(alert?.message ?? "", /this is the price of Storage Capacity: 4 TB/);
});

test("with readOptions off, no item group is read and the listing keeps eBay's cheapest price", async () => {
  const { world, watcher } = richSetup([{ ...drive, readOptions: false }]);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800]));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(0));
  assert.deepEqual(world.groupCalls, []);
  const [shown] = watcher.matches(at(1))[0].listings;
  assert.deepEqual([shown.price, shown.option, shown.perUnit], [1500, null, null]);
});

test("a listing whose options don't fit stays at eBay's price, and listings that fail other checks, or have no group number, aren't read", async () => {
  const { world, watcher } = richSetup([{ ...drive, exclude: ["sas"] }]);
  world.groups.set("201", sizes("201", ["1 TB", 1500, false], ["4 TB", 4800, false]));
  world.groups.set("202", sizes("202", ["4 TB", 9000]));
  world.found.set("drive", [grouped(1, "201"), grouped(2, "202"), grouped(3, "203", { title: "SAS drive 4TB 1TB" }), grouped(4, "204", { price: 7000 }), listing(5, { title: "4TB drive 1TB 2TB", price: 1500, variations: true })]);
  await watcher.run(at(0));
  assert.deepEqual(world.groupCalls, ["201", "202"]);
  assert.deepEqual(watcher.searches()[0].hidden, { price: 2, words: 1 });
  assert.deepEqual(watcher.matches(at(1))[0].listings.map((shown) => [shown.id, shown.price, shown.option]), [["110000000001", 1500, null], ["v1|110000000005|0", 1500, null]]);
});

test("each check reads at most 10 item groups, and the rest are read at the next check", async () => {
  const { world, watcher } = richSetup([drive]);
  const many = Array.from({ length: 12 }, (_, i) => grouped(i + 1, String(300 + i)));
  for (let i = 0; i < 12; i++) world.groups.set(String(300 + i), sizes(String(300 + i), ["4 TB", 4000 + i]));
  world.found.set("drive", many);
  await watcher.run(at(0));
  assert.equal(world.groupCalls.length, 10);
  assert.equal(watcher.status().callsToday, 11);
  assert.deepEqual(watcher.matches(at(1))[0].listings.filter((shown) => shown.option === null).map((shown) => shown.id), ["1100000000011", "1100000000012"]);
  await watcher.run(at(31));
  assert.deepEqual(world.groupCalls.slice(10), ["310", "311"]);
  assert.equal(watcher.matches(at(32))[0].listings.every((shown) => shown.option === "Storage Capacity: 4 TB"), true);
});

test("an item group is read again only after six hours or when the listing's price changes", async () => {
  const { world, watcher } = richSetup([drive]);
  world.groups.set("201", sizes("201", ["4 TB", 4800]));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(0));
  await watcher.run(at(31));
  await watcher.run(at(62));
  assert.equal(world.groupCalls.length, 1);
  world.found.set("drive", [grouped(1, "201", { price: 1400 })]);
  await watcher.run(at(93));
  assert.equal(world.groupCalls.length, 2);
  await watcher.run(at(93 + 5 * 60 + 30));
  assert.equal(world.groupCalls.length, 2);
  await watcher.run(at(93 + 6 * 60 + 1));
  assert.equal(world.groupCalls.length, 3);
});

test("up to 1,000 listings' options are kept, the oldest read going first", async () => {
  const other = { ...drive, id: "drive-2", name: "Another 4TB drive", everyMinutes: 5 };
  const { world, watcher } = richSetup([{ ...drive, everyMinutes: 5 }, other], { limits: { callsPerDay: 5000 } });
  world.found.set("drive", Array.from({ length: 505 }, (_, i) => grouped(i + 1, String(5000 + i))));
  world.found.set("drive-2", Array.from({ length: 505 }, (_, i) => grouped(i + 1001, String(7000 + i))));
  for (let check = 0; check < 51; check++) await watcher.run(at(check * 5));
  assert.equal(world.groupCalls.length, 1010);
  await watcher.run(at(51 * 5));
  assert.deepEqual(world.groupCalls.slice(1010, 1020), ["5000", "5001", "5002", "5003", "5004", "5005", "5006", "5007", "5008", "5009"]);
});

test("a group that has gone or can't be read isn't asked for again soon, and doesn't stop the others being read", async () => {
  const { world, watcher } = richSetup([drive]);
  world.groups.set("201", failed("gone"));
  world.groups.set("202", failed("reply"));
  world.groups.set("203", sizes("203", ["4 TB", 4800]));
  world.found.set("drive", [grouped(1, "201"), grouped(2, "202"), grouped(3, "203")]);
  await watcher.run(at(0));
  assert.deepEqual(world.groupCalls, ["201", "202", "203"]);
  assert.equal(watcher.status().callsToday, 4);
  assert.deepEqual(watcher.matches(at(1))[0].listings.map((shown) => [shown.id, shown.price, shown.option]), [["110000000001", 1500, null], ["110000000002", 1500, null], ["110000000003", 4800, "Storage Capacity: 4 TB"]]);
  assert.deepEqual(watcher.status().problems, []);
  await watcher.run(at(31));
  assert.deepEqual(world.groupCalls, ["201", "202", "203"]);
});

test("a busy or refusing eBay stops options being read for a while, but not the searches, and a refusal is shown as a problem", async () => {
  const { world, watcher } = richSetup([drive, { ...drive, id: "drive-2", name: "Second drive", readOptions: false }]);
  world.groups.set("201", failed("busy", 1));
  world.found.set("drive", [grouped(1, "201"), grouped(2, "202")]);
  world.found.set("drive-2", [grouped(3, "203")]);
  await watcher.run(at(0));
  assert.deepEqual(world.groupCalls, ["201"]);
  assert.deepEqual(watcher.status().problems, []);
  await watcher.run(at(31));
  assert.deepEqual([world.searchCalls.map((call) => call.id), world.groupCalls], [["drive", "drive-2", "drive", "drive-2"], ["201"]]);
  world.groups.set("201", failed("access", 1));
  await watcher.run(at(61));
  assert.deepEqual(world.groupCalls, ["201", "201"]);
  assert.deepEqual(watcher.status().problems.map((problem) => [problem.code, problem.message]), [["deals-source", "The deal watcher can't read listings' options: eBay says these keys can't read listings' options."]]);
  world.groups.set("201", sizes("201", ["4 TB", 4800]));
  await watcher.run(at(91));
  assert.deepEqual(world.groupCalls, ["201", "201"]);
  await watcher.run(at(122));
  assert.deepEqual(world.groupCalls, ["201", "201", "201", "202"]);
  assert.deepEqual(watcher.status().problems, []);
  assert.equal(world.searchCalls.length, 10);
});

test("no item group is read once half the day's calls are used, so the searches keep the rest", async () => {
  const { world, watcher } = richSetup([drive], { limits: { callsPerDay: 4 } });
  world.groups.set("201", sizes("201", ["4 TB", 4800]));
  world.groups.set("202", sizes("202", ["4 TB", 4900]));
  world.found.set("drive", [grouped(1, "201"), grouped(2, "202")]);
  await watcher.run(at(0));
  assert.deepEqual(world.groupCalls, ["201"]);
  assert.equal(watcher.status().callsToday, 2);
  world.found.set("drive", [grouped(1, "201"), grouped(2, "202"), grouped(3, "203")]);
  await watcher.run(at(31));
  assert.deepEqual(world.groupCalls, ["201"]);
  assert.equal(watcher.status().callsToday, 3);
  assert.equal(world.sent.filter((notification) => notification.title.startsWith("Deal:")).length, 1);
});

test("a listing read at its option's price is read in full at that option, and keeps it", async () => {
  const { world, watcher } = richSetup([drive]);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800]));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(0));
  world.fullReply = fullOf(listing(1, { price: 4700, variations: true }));
  const reply = await watcher.full("110000000001", at(1));
  assert.deepEqual(world.fullCalls, ["v1|201|2"]);
  assert.equal(reply.status, "ok");
  if (reply.status !== "ok") return;
  assert.deepEqual([reply.listing.price, reply.listing.option, reply.listing.perUnit?.pence], [4700, "Storage Capacity: 4 TB", 1175]);
});


test("with hideVariations too, a listing whose option was read is kept, and one that couldn't be read stays hidden", async () => {
  const { world, watcher } = richSetup([{ ...drive, hideVariations: true }]);
  world.groups.set("201", sizes("201", ["4 TB", 4800]));
  world.groups.set("202", [{ ref: "v1|202|1", price: 3000, text: "", inStock: true }]);
  world.found.set("drive", [grouped(1, "201"), grouped(2, "202"), listing(3, { title: "4TB drive 1TB 2TB", price: 1500, variations: true })]);
  await watcher.run(at(0));
  assert.deepEqual(world.groupCalls, ["201", "202"]);
  assert.deepEqual(watcher.searches()[0].hidden, { options: 2 });
  assert.deepEqual(watcher.matches(at(1))[0].listings.map((shown) => [shown.id, shown.price, shown.option]), [["110000000001", 4800, "Storage Capacity: 4 TB"]]);
});


test("with readOptions, a price drop is judged only between prices of the option that fits, never against eBay's cheapest", async () => {
  const { world, watcher } = richSetup([{ ...drive, dropPercent: 10 }]);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800]));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(0));
  world.groups.set("201", failed("down"));
  await watcher.run(at(24 * 60 + 1));
  assert.equal(watcher.matches(at(24 * 60 + 2))[0].listings[0].price, 1500);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800]));
  await watcher.run(at(25 * 60 + 2));
  assert.equal(watcher.matches(at(25 * 60 + 3))[0].listings[0].price, 4800);
  assert.deepEqual(world.sent.filter((sent) => sent.title.startsWith("Price drop")), []);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 3000]));
  world.found.set("drive", [grouped(1, "201", { price: 1400 })]);
  await watcher.run(at(25 * 60 + 33));
  const drops = world.sent.filter((sent) => sent.title.startsWith("Price drop"));
  assert.equal(drops.length, 1);
  assert.match(drops[0].message, /Was £48\.00, now £30\.00/);
});

test("a listing in two searches is read in full at the option each search chose", async () => {
  const two = { ...drive, id: "drive-2tb", name: "2TB drive", query: "2tb nas hard drive", mustInclude: ["2tb"] };
  const { world, watcher } = richSetup([two, drive]);
  world.groups.set("201", sizes("201", ["2 TB", 3000], ["4 TB", 4800]));
  world.found.set("drive-2tb", [grouped(1, "201", { title: "IronWolf NAS hard drive 2TB 4TB" })]);
  world.found.set("drive", [grouped(1, "201", { title: "IronWolf NAS hard drive 2TB 4TB" })]);
  await watcher.run(at(0));
  assert.deepEqual(watcher.matches(at(1)).map((group) => group.listings[0].price), [3000, 4800]);
  const first = await watcher.full("110000000001", at(1));
  assert.deepEqual([first.status === "ok" && first.searchId, world.fullCalls], ["drive-2tb", ["v1|201|1"]]);
  world.list = readSearches(JSON.stringify({ searches: [{ ...two, switch: "off" }, drive] }), ["ebay"]);
  await watcher.run(at(31));
  const second = await watcher.full("110000000001", at(32));
  assert.deepEqual([second.status === "ok" && second.searchId, second.status === "ok" && second.listing.option, world.fullCalls], ["drive", "Storage Capacity: 4 TB", ["v1|201|1", "v1|201|2"]]);
});

test("a listing whose cheapest option is under the search's lowest price is still read, since the option that fits may be in range", async () => {
  const { world, watcher } = richSetup([{ ...drive, minPrice: 25 }]);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800]));
  world.groups.set("202", sizes("202", ["1 TB", 1000], ["4 TB", 2000]));
  world.found.set("drive", [grouped(1, "201"), grouped(2, "202", { price: 1000 }), listing(3, { title: "4TB drive", price: 2000 })]);
  await watcher.run(at(0));
  assert.deepEqual(world.groupCalls, ["201", "202"]);
  assert.deepEqual(watcher.searches()[0].hidden, { price: 2 });
  assert.deepEqual(watcher.matches(at(1))[0].listings.map((shown) => [shown.id, shown.price]), [["110000000001", 4800]]);
});

test("with readOptions, a listing first seen before its options were read gets its price for drops from the first read", async () => {
  const { world, watcher } = richSetup([{ ...drive, dropPercent: 10 }]);
  world.groups.set("201", failed("down"));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(0));
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800]));
  await watcher.run(at(61));
  assert.equal(watcher.matches(at(62))[0].listings[0].price, 4800);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 3000]));
  world.found.set("drive", [grouped(1, "201", { price: 1400 })]);
  await watcher.run(at(92));
  assert.equal(world.sent.filter((sent) => sent.title.startsWith("Price drop")).length, 1);
});


test("with readOptions, a new listing with options waits for its options to be read, then is alerted at the price of the option that fits", async () => {
  const { world, watcher } = richSetup([drive]);
  world.found.set("drive", []);
  await watcher.run(at(0));
  const many = Array.from({ length: 11 }, (_, i) => grouped(i + 1, String(300 + i)));
  for (let i = 0; i < 11; i++) world.groups.set(String(300 + i), sizes(String(300 + i), ["1 TB", 1500], ["4 TB", 6000 - i * 100]));
  world.groups.set("310", sizes("310", ["1 TB", 1500], ["4 TB", 4000]));
  world.found.set("drive", many);
  await watcher.run(at(31));
  const first = world.sent.filter((sent) => sent.title.startsWith("Deal:") || sent.title.startsWith("More deals"));
  assert.ok(first.length > 0 && first.every((sent) => !sent.message.includes("number 11") && !/^[^\n]*\n£15\.00/.test(sent.message)), JSON.stringify(first));
  const before = world.sent.length;
  await watcher.run(at(62));
  const later = world.sent.slice(before).filter((sent) => sent.title.startsWith("Deal:"));
  assert.deepEqual(later.map((sent) => [sent.title, sent.priority]), [["Deal: 4TB drive", 4]]);
  assert.match(later[0].message, /£40\.00/);
});

test("with readOptions, a new listing is alerted at eBay's price when its options can't be read for now, and not again once they are", async () => {
  const { world, watcher } = richSetup([drive]);
  world.found.set("drive", []);
  await watcher.run(at(0));
  world.groups.set("201", failed("busy", 1));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(31));
  const deals = world.sent.filter((sent) => sent.title.startsWith("Deal:"));
  assert.deepEqual(deals.map((sent) => [sent.title, sent.priority]), [["Deal: 4TB drive", undefined]]);
  assert.match(deals[0].message, /£15\.00[\s\S]*so this may be its lowest price/);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4000]));
  await watcher.run(at(92));
  assert.equal(world.sent.filter((sent) => sent.title.startsWith("Deal:")).length, 1);
  assert.equal(watcher.matches(at(93))[0].listings[0].price, 4000);
});

test("after a restart that forgot what was seen, listings with options from before aren't alerted as new once read", async () => {
  const { world, watcher, restart } = richSetup([drive], { keepSeen: false });
  const old = Array.from({ length: 12 }, (_, i) => grouped(i + 1, String(400 + i)));
  for (let i = 0; i < 12; i++) world.groups.set(String(400 + i), sizes(String(400 + i), ["1 TB", 1500], ["4 TB", 4000]));
  world.found.set("drive", old);
  await watcher.run(at(0));
  const sent = world.sent.length;
  const again = restart();
  await again.run(at(31));
  await again.run(at(62));
  await again.run(at(93));
  assert.deepEqual(world.sent.slice(sent).filter((message) => message.title.startsWith("Deal:") || message.title.startsWith("More deals")), []);
  assert.equal(again.matches(at(94))[0].listings.every((shown) => shown.option === "Storage Capacity: 4 TB"), true);
});

test("in memory-only mode, a new listing still waiting for its options when the hub restarts is alerted once they're read", async () => {
  const { world, watcher, restart } = richSetup([drive], { keepSeen: false });
  world.found.set("drive", []);
  await watcher.run(at(0));
  const many = Array.from({ length: 11 }, (_, i) => grouped(i + 1, String(300 + i), { listedAt: at(20).toISOString() }));
  for (let i = 0; i < 11; i++) world.groups.set(String(300 + i), sizes(String(300 + i), ["1 TB", 1500], ["4 TB", 6000 - i * 100]));
  world.groups.set("310", sizes("310", ["1 TB", 1500], ["4 TB", 4000]));
  world.found.set("drive", many);
  await watcher.run(at(31));
  assert.ok(world.sent.every((sent) => !sent.message.includes("£40.00")), "the eleventh wasn't read yet");
  const again = restart();
  const before = world.sent.length;
  await again.run(at(62));
  await again.run(at(93));
  assert.equal(world.sent.slice(before).filter((sent) => sent.title.startsWith("Deal:") && sent.message.includes("£40.00")).length, 1);
  const settled = world.sent.length;
  await restart().run(at(124));
  assert.deepEqual(titles(world.sent.slice(settled)), [], "with nothing waiting, a restart repeats nothing");
});

test("in memory-only mode, a listing waiting for its options that a restart can't find again by its date is counted as held", async () => {
  const { world, watcher, restart } = richSetup([drive], { keepSeen: false });
  world.found.set("drive", []);
  await watcher.run(at(0));
  const many = Array.from({ length: 12 }, (_, i) => grouped(i + 1, String(300 + i), { listedAt: i < 10 ? at(20).toISOString() : i === 10 ? null : at(-60).toISOString() }));
  for (let i = 0; i < 12; i++) world.groups.set(String(300 + i), sizes(String(300 + i), ["1 TB", 1500], ["4 TB", 6000]));
  world.found.set("drive", many);
  await watcher.run(at(31));
  const before = world.sent.length;
  await restart().run(at(62));
  const held = world.sent.slice(before).filter((sent) => sent.title === "Deal watcher: alerts held");
  assert.deepEqual(held.map((sent) => sent.message), ["2 deal alerts were held, and the hub restarted before they could be sent. Anything still for sale is on the Deals page."]);
});

test("readOptions on a search that names no size reads nothing and holds nothing back", async () => {
  const { world, watcher } = richSetup([{ ...drive, query: "ironwolf nas hard drive", mustInclude: ["ironwolf"] }]);
  world.found.set("drive", []);
  await watcher.run(at(0));
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4000]));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(31));
  assert.deepEqual(world.groupCalls, []);
  assert.deepEqual(world.sent.filter((sent) => sent.title.startsWith("Deal:")).map((sent) => sent.title), ["Deal: 4TB drive"]);
});

test("a group that times out waits an hour and doesn't keep the groups after it from being read", async () => {
  const { world, watcher } = richSetup([drive]);
  world.groups.set("201", failed("down"));
  world.groups.set("202", sizes("202", ["4 TB", 4800]));
  world.found.set("drive", [grouped(1, "201"), grouped(2, "202")]);
  await watcher.run(at(0));
  assert.deepEqual(world.groupCalls, ["201"]);
  await watcher.run(at(31));
  assert.deepEqual(world.groupCalls, ["201", "202"]);
  await watcher.run(at(62));
  assert.deepEqual(world.groupCalls, ["201", "202", "201"]);
});

test("trouble reading options is forgotten on Check now, and once no search reads options", async () => {
  const { world, watcher } = richSetup([drive]);
  world.groups.set("201", failed("access", 1));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(0));
  assert.equal(watcher.status().problems.length, 1);
  await watcher.run(at(5), true);
  assert.deepEqual([watcher.status().problems.length, world.groupCalls.length], [1, 2]);
  world.list = readSearches(JSON.stringify({ searches: [{ ...drive, readOptions: false }] }), ["ebay"]);
  await watcher.run(at(40));
  assert.deepEqual(watcher.status().problems, []);
});

test("with readOptions, a new listing whose options can't be read is alerted at eBay's price, with the caution", async () => {
  const { world, watcher } = richSetup([drive]);
  world.found.set("drive", []);
  await watcher.run(at(0));
  world.groups.set("201", failed("reply"));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(31));
  const deals = world.sent.filter((sent) => sent.title.startsWith("Deal:"));
  assert.deepEqual(deals.map((sent) => [sent.title, sent.priority]), [["Deal: 4TB drive", undefined]]);
  assert.match(deals[0].message, /£15\.00[\s\S]*so this may be its lowest price/);
});

test("each search keeps up to three titles for each reason it hid listings, from its last check, for six hours", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, exclude: ["micro"], maxPrice: 100 }]);
  world.found.set("optiplex", [
    listing(1, { title: "OptiPlex 7070 Micro one" }),
    listing(2, { title: "OptiPlex 7070 Micro two" }),
    listing(3, { title: "OptiPlex 7070 Micro three" }),
    listing(4, { title: "OptiPlex 7070 Micro four" }),
    listing(5, { title: "OptiPlex 7070 SFF dear", price: 20000 }),
    listing(6, { title: "OptiPlex 7070 SFF fine" }),
  ]);
  await watcher.run(at(0));
  assert.deepEqual(watcher.hidden("optiplex", at(1)), {
    id: "optiplex",
    name: "OptiPlex",
    why: null,
    checkedAt: at(0).toISOString(),
    hidden: { words: 4, price: 1 },
    examples: { words: ["OptiPlex 7070 Micro one", "OptiPlex 7070 Micro two", "OptiPlex 7070 Micro three"], price: ["OptiPlex 7070 SFF dear"] },
  });
  assert.equal(watcher.hidden("optiplex", at(6 * 60 + 1)), null);
  assert.equal(watcher.hidden("nothing", at(1)), null);
  const reply = watcher.hidden("optiplex", at(1));
  reply?.examples.words.push("changed");
  assert.equal(watcher.hidden("optiplex", at(1))?.examples.words.length, 3);
  world.list = readSearches(JSON.stringify({ searches: [{ ...optiplex, switch: "off" }] }), ["ebay"]);
  await watcher.run(at(5));
  assert.equal(watcher.hidden("optiplex", at(6)), null);
});

test("a search reading options reports how many fitted, how many couldn't be told and how many wait to be read", async () => {
  const { world, watcher } = richSetup([drive]);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800]));
  world.groups.set("202", sizes("202", ["1 TB", 1500], ["2 TB", 2800]));
  const many = [grouped(1, "201"), grouped(2, "202"), ...Array.from({ length: 10 }, (_, i) => grouped(i + 3, String(300 + i)))];
  world.found.set("drive", many);
  await watcher.run(at(0));
  assert.deepEqual(watcher.searches(at(1))[0].options, { fitted: 1, unknown: 9, unread: 2 });
  assert.deepEqual(watcher.searches(at(1))[0].notes, []);
});

test("a search's notes say when readOptions can't do anything and when its guide price is over 30 days old", async () => {
  const { watcher } = richSetup([{ ...drive, query: "ironwolf nas", mustInclude: [], guideDate: "2026-10-01" }, { ...optiplex, guidePrice: 100, guideDate: "2026-11-01" }]);
  await watcher.run(at(0));
  assert.deepEqual(watcher.searches(at(1)).map((search) => search.notes), [["readOptions does nothing here: the search names no size in GB or TB", "its guide price was set on 2026-10-01, over 30 days ago"], []]);
  assert.deepEqual(watcher.searches(new Date("2026-12-05T00:00:00Z"))[1].notes, ["its guide price was set on 2026-11-01, over 30 days ago"]);
  const cancelled = richSetup([{ ...ram, mustInclude: ["ddr4 ecc", "2x16gb"], exclude: ["registered", "ECC"] }, { ...optiplex, mustInclude: ["7070*"], exclude: ["7070"] }]);
  await cancelled.watcher.run(at(0));
  assert.deepEqual(cancelled.watcher.searches(at(1)).map((search) => search.notes), [['nothing can match: exclude "ECC" hides every title with "ddr4 ecc", which mustInclude needs'], []]);
  const avoided = richSetup([{ ...ram, mustInclude: ["registered ecc"], avoid: ["server ram"] }]);
  await avoided.watcher.run(at(0));
  assert.deepEqual(avoided.watcher.searches(at(1))[0].notes, ['nothing can match: the server ram avoid list\'s "registered" hides every title with "registered ecc", which mustInclude needs']);
  assert.equal(watcher.searches(at(1))[0].options, null);
});

const digests = (sent: Notification[]) => sent.filter((notification) => notification.title.startsWith("Deal digest"));

test("the digest goes once a day, at the first check from its time, and doesn't count as an alert", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, group: "whole pc", guidePrice: 100 }, { ...ram, group: "ram" }], { digest: "12:30" });
  world.found.set("optiplex", [listing(1, { price: 8000, postage: 0 })]);
  world.found.set("ram", [listing(2, { price: 4000, postage: 0 })]);
  await watcher.run(at(0));
  assert.deepEqual(digests(world.sent), []);
  await watcher.run(at(30));
  assert.equal(digests(world.sent).length, 1);
  assert.equal(digests(world.sent)[0].unbatched, true, "already a batch, so NOTIFY_BATCH never holds it again");
  assert.match(digests(world.sent)[0].message, /^2 matches across 2 part types\. The best of each:\nWhole PCs: .*, £80\.00, 20% under guide \(OptiPlex\)\.\nRAM: 1 match, none under guide\. Cheapest: .*, £40\.00 \(DDR4 RAM\)\.$/);
  assert.equal(watcher.status(at(30)).alertsToday, 0);
  await watcher.run(at(60));
  await watcher.run(at(200));
  assert.equal(digests(world.sent).length, 1);
  await watcher.run(at(24 * 60));
  assert.equal(digests(world.sent).length, 1);
  await watcher.run(at(24 * 60 + 30));
  assert.equal(digests(world.sent).length, 2);
});

const servos = { id: "servos", name: "Servo lots", group: "electronics", kind: "robot parts", switch: "on", query: "servo job lot", guidePrice: 100, dropPercent: 10, buying: ["buy it now", "auction"], endingSoonMinutes: 60 };

test("electronics searches never send a thing to the phone: not when they start, nor for a new one, a price drop, an auction ending or the digest", async () => {
  const { world, watcher } = richSetup([servos, { ...optiplex, group: "whole pc", guidePrice: 100 }], { digest: "12:30", digestHealth: "on" });
  world.found.set("servos", [listing(1, { price: 5000, postage: 0 }), listing(5, { price: 100, postage: 0, buying: ["AUCTION"], endsAt: at(100).toISOString() })]);
  await watcher.run(at(0));
  assert.deepEqual(world.sent.map((sent) => sent.message.split("\n")[0]), ["OptiPlex: nothing matches yet."]);
  world.sent.length = 0;
  world.found.set("servos", [listing(1, { price: 2000, postage: 0 }), listing(2, { price: 1000, postage: 0 }), listing(5, { price: 100, postage: 0, buying: ["AUCTION"], endsAt: at(100).toISOString() })]);
  const summary = await watcher.run(at(60));
  assert.equal(summary.alerts, 0);
  assert.deepEqual(world.sent.map((sent) => [sent.title, sent.message]), [["Deal digest", "Nothing matches right now."]]);
  const group = watcher.matches(at(60)).find((one) => one.id === "servos");
  assert.deepEqual([group?.group, group?.kind, group?.count], ["electronics", "robot parts", 3]);
  assert.deepEqual(group?.listings.map((one) => [one.id, one.firstSeen]).sort(), [[listing(1).id, at(0).toISOString()], [listing(2).id, at(60).toISOString()], [listing(5).id, at(0).toISOString()]]);
  const only = richSetup([servos]);
  await only.watcher.run(at(0));
  assert.deepEqual(only.world.sent, [], "with nothing but electronics started there's no now watching message at all");
});

test("a digest with nothing but electronics on has nothing to report, and never names one that needs a look", async () => {
  const { world, watcher } = richSetup([servos, { ...optiplex, group: "whole pc" }], { digest: "12:30", digestHealth: "on" });
  for (const id of ["servos", "optiplex"]) world.found.set(id, Array.from({ length: 200 }, (_, i) => listing(i + 1, { country: "CN" })));
  await watcher.run(at(0));
  world.sent.length = 0;
  world.list = readSearches(JSON.stringify({ searches: [servos], digest: "12:30", digestHealth: "on" }), ["ebay"]);
  for (let minutes = 60; minutes < 9 * 24 * 60; minutes += 24 * 60) await watcher.run(at(minutes));
  assert.ok(world.sent.length > 7);
  for (const sent of world.sent) assert.equal(sent.message, "Nothing to report: every search is snoozed, switched off or not checked in the last six hours.");
});

test("a search moved out of electronics alerts from then on, not for everything it found while it was quiet", async () => {
  const { world, watcher } = richSetup([servos]);
  world.found.set("servos", [listing(1, { price: 9000 })]);
  await watcher.run(at(0));
  world.found.set("servos", [listing(1, { price: 9000 }), listing(2, { price: 9000 })]);
  await watcher.run(at(30));
  world.list = readSearches(JSON.stringify({ searches: [{ ...servos, group: "other", kind: undefined }] }), ["ebay"]);
  world.found.set("servos", [listing(1, { price: 9000 }), listing(2, { price: 9000 }), listing(3, { price: 9000 })]);
  await watcher.run(at(60));
  assert.deepEqual(world.sent.map((sent) => sent.click), [listing(3).url]);
});

test("alerts held for a search before it became electronics are dropped, not owed to the phone after a restart", async () => {
  const { world, watcher, restart } = richSetup([{ ...servos, group: "other", kind: undefined }], { quiet: { from: "12:20", to: "12:50" }, keepSeen: false });
  world.found.set("servos", [listing(1, { price: 9000 })]);
  await watcher.run(at(0));
  world.found.set("servos", [listing(1, { price: 2000 })]);
  await watcher.run(at(30));
  world.list = readSearches(JSON.stringify({ searches: [servos] }), ["ebay"]);
  world.sent.length = 0;
  await restart().run(at(65));
  assert.deepEqual(world.sent, []);
});

test("an electronics search says which of its alert settings do nothing, and why it never alerted for a listing", async () => {
  const { world, watcher } = richSetup([servos, { ...optiplex, alertsPerDay: 2 }]);
  world.itemReply = { full: fullOf(listing(1, { title: "servo job lot" })), categoryIds: [], options: null };
  await watcher.run(at(0));
  assert.deepEqual(watcher.searches(at(1)).map((search) => search.notes), [["dropPercent, endingSoonMinutes do nothing here: electronics searches never send an alert"], []]);
  const explained = await watcher.explain("110000000001", "servos", at(1));
  assert.ok(explained.status === "ok");
  assert.equal(explained.value.searches[0].alert, "Electronics searches never send an alert: what they find waits on the Deals page.");
});

test("electronics matches come whole and newest first, a cheap spare part last with a warning, while PC parts stay cheapest first", async () => {
  const robots = { ...servos, id: "robots", query: "roomba", guidePrice: 25 };
  const { world, watcher } = richSetup([robots, optiplex]);
  const found = [listing(1, { title: "Roomba side brush", price: 200, postage: 0, listedAt: at(0).toISOString() }), listing(2, { title: "Roomba 620", price: 2000, postage: 0, listedAt: at(-500).toISOString() }), listing(3, { title: "Roomba 650 with dock", price: 2400, postage: null, listedAt: at(-60).toISOString() })];
  world.found.set("robots", found);
  world.found.set("optiplex", found);
  await watcher.run(at(0));
  const [electronics, pcs] = watcher.matches(at(1));
  assert.deepEqual(electronics.listings.map((one) => [one.title, one.spare, one.place]), [["Roomba 650 with dock", false, 3], ["Roomba 620", false, 2], ["Roomba side brush", true, 1]]);
  assert.deepEqual(watcher.matches(at(1), 1)[0].listings.map((one) => one.title), ["Roomba 650 with dock"], "a short list keeps the whole ones, not the cheapest");
  assert.deepEqual(electronics.listings.map((one) => [one.postageMissing, one.cautions.filter((text) => /postage|spare part/.test(text))]), [["collection", ["postage isn't shown, which usually means collection only"]], [null, []], [null, ["it looks like a spare part or an accessory, going by \"brush\" in its title"]]]);
  assert.deepEqual(pcs.listings.map((one) => [one.title, one.spare]), [["Roomba side brush", false], ["Roomba 620", false], ["Roomba 650 with dock", false]]);
});

test("why a search is worth it goes with everything it's shown in", async () => {
  const why = "servos to move an arm";
  const { world, watcher } = richSetup([{ ...servos, why, exclude: ["horn"] }]);
  world.found.set("servos", [listing(1, { id: "110000000001", ref: "v1|110000000001|0", title: "servo job lot" }), listing(2, { title: "servo job lot horn" })]);
  world.fullReply = fullOf(listing(1, { title: "servo job lot" }));
  world.itemReply = { full: fullOf(listing(1, { title: "servo job lot" })), categoryIds: [], options: null };
  await watcher.run(at(0));
  assert.equal(watcher.searches(at(1))[0].why, why);
  assert.equal(watcher.matches(at(1))[0].why, why);
  assert.equal(watcher.hidden("servos", at(1))?.why, why);
  const full = await watcher.full("110000000001", at(1));
  assert.equal(full.status === "ok" ? full.searchWhy : full.status, why);
  const explained = await watcher.explain("110000000001", "servos", at(1));
  assert.equal(explained.status === "ok" ? explained.value.searches[0].why : explained.status, why);
});

test("no digest is sent unless one is set", async () => {
  const { world, watcher } = richSetup([optiplex]);
  world.found.set("optiplex", listings(1));
  for (const minutes of [0, 30, 60, 600, 1440]) await watcher.run(at(minutes));
  assert.deepEqual(digests(world.sent), []);
});

test("the digest waits for quiet hours to end, and is skipped that day if they end three hours or more after its time", async () => {
  const short = richSetup([optiplex], { digest: "12:30", quiet: { from: "12:00", to: "13:00" } });
  short.world.found.set("optiplex", listings(1));
  await short.watcher.run(at(0));
  await short.watcher.run(at(30));
  assert.deepEqual(digests(short.world.sent), []);
  await short.watcher.run(at(60));
  assert.equal(digests(short.world.sent).length, 1);
  assert.equal(digests(short.world.sent)[0].priority, undefined);

  const long = richSetup([optiplex], { digest: "12:30", quiet: { from: "12:00", to: "15:30" } });
  long.world.found.set("optiplex", listings(1));
  for (const minutes of [0, 30, 60, 120, 180, 210, 240, 300]) await long.watcher.run(at(minutes));
  assert.deepEqual(digests(long.world.sent), []);
});

test("a digest that couldn't be sent is tried again at the next check, and one that was sent isn't sent again after a restart", async () => {
  const { world, watcher, restart } = richSetup([optiplex], { digest: "12:30" });
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  world.failSend = true;
  assert.equal((await watcher.run(at(30))).unsent, true);
  world.failSend = false;
  await watcher.run(at(60));
  assert.equal(digests(world.sent).length, 1);
  assert.equal(JSON.parse(world.disk.text ?? "{}").digested, "2026-11-18");
  const again = restart();
  await again.run(at(90));
  assert.equal(digests(world.sent).length, 1);
});

test("the digest leaves out snoozed searches and says so when nothing is left", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, group: "whole pc" }, { ...ram, group: "ram" }], { digest: "12:30" });
  world.found.set("optiplex", listings(1));
  world.found.set("ram", listings(2));
  await watcher.run(at(0));
  await watcher.snooze("ram", null);
  await watcher.run(at(30));
  assert.match(digests(world.sent)[0].message, /^1 match across 1 part type\. The best of each:\nWhole PCs: /);

  const quiet = richSetup([optiplex], { digest: "12:30" });
  quiet.world.found.set("optiplex", listings(1));
  await quiet.watcher.run(at(0));
  await quiet.watcher.snooze("optiplex", null);
  await quiet.watcher.run(at(30));
  assert.equal(digests(quiet.world.sent)[0].message, "Nothing to report: every search is snoozed, switched off or not checked in the last six hours.");
});

test("the digest leaves out a search whose last check was more than six hours ago", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, everyMinutes: 1440 }], { digest: "19:00" });
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  await watcher.run(at(7 * 60));
  assert.equal(digests(world.sent)[0].message, "Nothing to report: every search is snoozed, switched off or not checked in the last six hours.");
});

test("a digest at 20:59 can still go at a check just before midnight, but never after it", async () => {
  const late = richSetup([optiplex], { digest: "20:59" });
  late.world.found.set("optiplex", listings(1));
  await late.watcher.run(at(0));
  await late.watcher.run(at(11 * 60 + 55));
  assert.equal(digests(late.world.sent).length, 1);

  const night = richSetup([optiplex], { digest: "20:59", quiet: { from: "20:00", to: "00:30" } });
  night.world.found.set("optiplex", listings(1));
  for (const minutes of [0, 9 * 60, 11 * 60 + 55, 12 * 60 + 30, 12 * 60 + 35]) await night.watcher.run(at(minutes));
  assert.deepEqual(digests(night.world.sent), []);
});

test("in summer the digest follows the clock in London, an hour ahead of UTC", async () => {
  const { world, watcher } = richSetup([optiplex], { digest: "08:00" });
  world.found.set("optiplex", listings(1));
  await watcher.run(new Date("2026-07-15T06:58:00.000Z"));
  assert.deepEqual(digests(world.sent), []);
  await watcher.run(new Date("2026-07-15T07:00:00.000Z"));
  assert.equal(digests(world.sent).length, 1);
});

test("status gives the digest's time, whether today's has gone, and whether its three hours passed without it", async () => {
  const { world, watcher } = richSetup([optiplex], { digest: "12:30" });
  world.found.set("optiplex", listings(1));
  assert.equal(watcher.status(at(0)).digest, null);
  await watcher.run(at(0));
  assert.deepEqual(watcher.status(at(0)).digest, { at: "12:30", sentToday: false, skippedToday: false });
  await watcher.run(at(30));
  assert.deepEqual(watcher.status(at(30)).digest, { at: "12:30", sentToday: true, skippedToday: false });
  assert.deepEqual(watcher.status(at(5 * 60)).digest, { at: "12:30", sentToday: true, skippedToday: false });
  assert.deepEqual(watcher.status(at(24 * 60)).digest, { at: "12:30", sentToday: false, skippedToday: false });
  assert.deepEqual(watcher.status(at(24 * 60 + 3 * 60 + 29)).digest, { at: "12:30", sentToday: false, skippedToday: false });
  assert.deepEqual(watcher.status(at(24 * 60 + 3 * 60 + 30)).digest, { at: "12:30", sentToday: false, skippedToday: true });
});

test("a search eBay has more listings for than it reads gets a health note saying so", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", { listings: listings(1, 2, 3), total: 1110, complete: false, calls: 3 });
  await watcher.run(at(0));
  const [search] = watcher.searches(at(1));
  assert.deepEqual(search.health, [{ kind: "incomplete", text: "eBay has 1,110 listings for it with its filters, but only the newest 3 are read, so older ones can be missed. A category or narrower words would bring eBay's count down." }]);
  assert.equal(search.callsToday, 3);
  world.found.set("optiplex", { listings: listings(1, 2, 3), total: 3, complete: true });
  await watcher.run(at(31));
  assert.deepEqual(watcher.searches(at(32))[0].health, []);
});

function junkAndReal(junk: number, real: number, priced = 0): Listing[] {
  return [
    ...Array.from({ length: junk }, (_, n) => listing(1000 + n, { title: `Galaxy Tab S6 Lite keyboard case number ${n}` })),
    ...Array.from({ length: real }, (_, n) => listing(2000 + n)),
    ...Array.from({ length: priced }, (_, n) => listing(3000 + n, { price: 999_999 })),
  ];
}

test("a search whose titles or item details hide at least half of 200 or more listings read gets a health note", async () => {
  const search = { ...optiplex, mustInclude: ["optiplex"], maxPrice: 5000 };
  const cases: [Listing[], string | null][] = [
    [junkAndReal(552, 48), "552 of the 600 listings eBay sent were hidden by their titles or item details, and every 200 read costs a call. A category or narrower words would keep them out before eBay counts."],
    [junkAndReal(100, 100), "100 of the 200 listings eBay sent were hidden by their titles or item details, and every 200 read costs a call. A category or narrower words would keep them out before eBay counts."],
    [junkAndReal(99, 101), null],
    [junkAndReal(199, 0), null],
    [junkAndReal(99, 1, 100), null],
  ];
  for (const [found, text] of cases) {
    const { world, watcher } = setup([search]);
    world.found.set("optiplex", found);
    await watcher.run(at(0));
    const health = watcher.searches(at(1))[0].health.filter((note) => note.kind === "mostlyHidden");
    assert.deepEqual(health, text === null ? [] : [{ kind: "mostlyHidden", text }], String(found.length));
  }
});

test("listings the title checks hide count towards the mostly-hidden health note", async () => {
  const search = { ...optiplex, group: "whole pc" };
  const { world, watcher } = setup([search]);
  world.found.set("optiplex", [
    ...Array.from({ length: 100 }, (_, n) => listing(1000 + n, { title: `Dell OptiPlex 7070 SFF 200W PSU power supply number ${n}` })),
    ...Array.from({ length: 100 }, (_, n) => listing(2000 + n)),
  ]);
  await watcher.run(at(0));
  assert.deepEqual(watcher.searches(at(1))[0].hidden, { looks: 100 });
  assert.deepEqual(watcher.searches(at(1))[0].health.map((note) => note.kind), ["mostlyHidden"]);
});

test("an eBay search that found nothing gets a health note, and a feed that found nothing doesn't", async () => {
  const { world, watcher } = setup();
  await watcher.run(at(0));
  assert.deepEqual(watcher.searches(at(1))[0].health, [{ kind: "nothingFound", text: "eBay sent no listings for its filters at the last check. Its cuts show which filter cuts most." }]);
  world.found.set("optiplex", listings(1));
  await watcher.run(at(31));
  assert.deepEqual(watcher.searches(at(32))[0].health, []);
  world.found.set("optiplex", { listings: listings(2), total: 0 });
  await watcher.run(at(61));
  assert.deepEqual(watcher.searches(at(62))[0].health, [], "eBay sent listings though its total said 0");
  world.found.set("optiplex", { listings: [], total: 12 });
  await watcher.run(at(91));
  assert.deepEqual(watcher.searches(at(92))[0].health.map((note) => note.kind), ["nothingFound"], "eBay sent none though its total said 12");

  const feed = createDealWatcher({
    loadSearches: async () => listOf([{ ...optiplex, source: "other" }]),
    sources: { other: { noCalls: true, search: async () => ({ listings: [], total: 0, complete: true, calls: 0, skipped: 0 }) } },
    store: fakeStore(true).store,
    notify: async () => undefined,
  });
  await feed.run(at(0));
  assert.deepEqual(feed.searches(at(1))[0].health, []);
  assert.equal(feed.searches(at(1))[0].callsToday, 0);
});

test("a search with no match for seven days gets a health note naming the day it last matched", async () => {
  const { world, watcher } = setup();
  await watcher.run(at(0));
  const kinds = (minutes: number) => watcher.searches(at(minutes))[0].health.map((note) => note.kind);
  assert.deepEqual(kinds(7 * 1440 - 1), ["nothingFound"]);
  assert.deepEqual(watcher.searches(at(7 * 1440))[0].health.at(-1), { kind: "noMatch", text: "No match since it started watching on 2026-11-18, over 7 days ago." });
  world.found.set("optiplex", listings(1));
  await watcher.run(at(8 * 1440));
  assert.deepEqual(kinds(8 * 1440 + 1), []);
  world.found.set("optiplex", []);
  await watcher.run(at(8 * 1440 + 30));
  assert.deepEqual(kinds(15 * 1440 - 1), ["nothingFound"]);
  assert.deepEqual(watcher.searches(at(15 * 1440))[0].health.at(-1), { kind: "noMatch", text: "No match since 2026-11-26, over 7 days ago." });
});

test("the last match is remembered across a restart, in memory-only mode too, and kept when the same search starts again after a long gap", async () => {
  for (const gap of [60, 3 * 1440]) {
    const { world, watcher, restart } = setup([optiplex], { keepSeen: false });
    world.found.set("optiplex", listings(1));
    await watcher.run(at(0));
    assert.ok((world.disk.text ?? "").includes(`"matched":"${at(0).toISOString()}"`));
    const again = restart();
    world.found.set("optiplex", []);
    await again.run(at(gap));
    assert.deepEqual(again.searches(at(7 * 1440)).flatMap((search) => search.health).at(-1), { kind: "noMatch", text: "No match since 2026-11-18, over 7 days ago." }, String(gap));
  }
});

test("a search whose words change starts its last match afresh", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  world.list = listOf([{ ...optiplex, query: "optiplex 7080 sff" }]);
  world.found.set("optiplex", []);
  await watcher.run(at(60));
  assert.deepEqual(watcher.searches(at(7 * 1440 - 1)).flatMap((search) => search.health).map((note) => note.kind), ["nothingFound"]);
  assert.deepEqual(watcher.searches(at(7 * 1440 + 60)).flatMap((search) => search.health).at(-1), { kind: "noMatch", text: "No match since it started watching on 2026-11-18, over 7 days ago." });
});

test("each search's calls today count its searches, option reads and failed calls, start again each day and go with the search", async () => {
  const { world, watcher } = richSetup([drive, { ...optiplex, everyMinutes: 30 }]);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800]));
  world.found.set("drive", [grouped(1, "201")]);
  const broken = new SourceError("down", ebayMessages.down);
  broken.calls = 2;
  world.found.set("optiplex", broken);
  await watcher.run(at(0));
  const calls = (minutes: number) => Object.fromEntries(watcher.searches(at(minutes)).map((search) => [search.id, search.callsToday]));
  assert.deepEqual(calls(1), { drive: 2, optiplex: 2 });
  assert.equal(watcher.status().callsToday, 4);
  world.found.set("optiplex", [listing(1)]);
  await watcher.run(at(31));
  assert.deepEqual(calls(32), { drive: 3, optiplex: 3 });
  await watcher.run(at(1440));
  assert.deepEqual(calls(1441), { drive: 2, optiplex: 1 });
  world.list = readSearches(JSON.stringify({ searches: [drive] }), ["ebay"]);
  await watcher.run(at(1500));
  assert.deepEqual(calls(1501), { drive: 3 });
  assert.ok(!(world.disk.text ?? "").includes('"optiplex"'));
});

test("a snoozed search has no health notes, so a snooze doesn't build up a week of no match", async () => {
  const { world, watcher } = setup();
  world.found.set("optiplex", { listings: listings(1), total: 900, complete: false });
  await watcher.run(at(0));
  assert.deepEqual(watcher.searches(at(1))[0].health.map((note) => note.kind), ["incomplete"]);
  await watcher.snooze("optiplex", null);
  assert.deepEqual(watcher.searches(at(8 * 1440))[0].health, []);
  await watcher.wake("optiplex");
  assert.deepEqual(watcher.searches(at(8 * 1440 + 1))[0].health.map((note) => note.kind), ["incomplete", "noMatch"]);
});

test("with digestHealth on, the digest names the switched-on searches that need a look, leaving out snoozed ones and finding nothing", async () => {
  for (const digestHealth of ["on", "off", undefined]) {
    const searches = [
      { ...optiplex, group: "whole pc", guidePrice: 100, mustInclude: ["optiplex"] },
      { ...ram, group: "ram" },
      { ...optiplex, id: "dozy", name: "Dozy search" },
      { ...optiplex, id: "empty", name: "Empty search" },
    ];
    const { world, watcher } = richSetup(searches, { digest: "12:30", digestHealth });
    world.found.set("optiplex", [listing(1, { price: 8000, postage: 0 })]);
    world.found.set("ram", [listing(2, { price: 4000, postage: 0 })]);
    world.found.set("dozy", [listing(3)]);
    await watcher.run(at(0));
    await watcher.snooze("dozy", null);
    world.list = readSearches(JSON.stringify({ searches: searches.map((search) => (search.id === "ram" ? { ...search, query: "ddr4 2x16gb kit" } : search)), digest: "12:30", digestHealth }), ["ebay"]);
    world.found.set("optiplex", [listing(1, { price: 8000, postage: 0 }), ...Array.from({ length: 300 }, (_, n) => listing(500 + n, { title: `Galaxy Tab keyboard case ${n}` }))]);
    await watcher.run(at(7 * 1440 + 30));
    const [digest] = digests(world.sent);
    const look = digest.message.split("\n").filter((line) => line.startsWith("Needs a look"));
    assert.deepEqual(look, digestHealth === "on" ? ["Needs a look: OptiPlex (mostly hides junk); Empty search (no match for a week)."] : [], String(digestHealth));
  }
});

test("a search's cuts are read from its source as one lookup, for switched-off searches too, and an unknown search is said so", async () => {
  const asked: string[] = [];
  const cuts = { asWatched: 5, without: [{ filter: "buy it now only", total: 52, by: [] }], wordsAlone: { total: 4409, categoryId: "27386", categories: [] } };
  const { world } = setup();
  const watcher = createDealWatcher({
    loadSearches: async () => listOf([optiplex, { ...ram, switch: "off" }]),
    sources: {
      ebay: {
        search: async () => ({ listings: [], total: 0, complete: true, calls: 1, skipped: 0 }),
        cuts: async (search) => {
          asked.push(search.id);
          return { cuts, calls: 7 };
        },
      },
    },
    store: world.store,
    notify: async () => undefined,
  });
  assert.deepEqual(await watcher.cuts("optiplex", at(0)), { status: "unknown" });
  await watcher.run(at(0));
  assert.deepEqual(await watcher.cuts("optiplex", at(1)), { status: "ok", value: { id: "optiplex", name: "OptiPlex", why: null, query: "optiplex 7070 sff", ...cuts, lastCheck: { at: at(0).toISOString(), total: 0, read: 0, complete: true } } });
  assert.deepEqual(await watcher.cuts("ram", at(2)), { status: "ok", value: { id: "ram", name: "DDR4 RAM", why: null, query: "ddr4 2x16gb", ...cuts, lastCheck: null } });
  assert.deepEqual(await watcher.cuts("nope", at(3)), { status: "unknown" });
  assert.deepEqual(asked, ["optiplex", "ram"]);
  assert.equal(watcher.status().callsToday, 15);
  assert.equal(watcher.searches(at(4)).find((search) => search.id === "optiplex")?.callsToday, 1);
});

test("a search's cuts carry its last check's count from eBay only while the search's settings are the ones that check used", async () => {
  let searches: Record<string, unknown>[] = [{ ...optiplex, maxPrice: 150 }];
  const { world } = setup();
  const watcher = createDealWatcher({
    loadSearches: async () => listOf(searches),
    sources: {
      ebay: {
        search: async () => ({ listings: [listing(1), listing(2)], total: 877, complete: false, calls: 3, skipped: 0 }),
        cuts: async () => ({ cuts: { asWatched: 27, without: [], wordsAlone: { total: 0, categoryId: null, categories: [] } }, calls: 2 }),
      },
    },
    store: world.store,
    notify: async () => undefined,
  });
  await watcher.run(at(0));
  const first = await watcher.cuts("optiplex", at(1));
  assert.equal(first.status, "ok");
  if (first.status === "ok") {
    assert.equal(first.value.asWatched, 27);
    assert.deepEqual(first.value.lastCheck, { at: at(0).toISOString(), total: 877, read: 2, complete: false });
  }
  searches = [{ ...optiplex, maxPrice: 200 }];
  await watcher.run(at(5));
  const changed = await watcher.cuts("optiplex", at(6));
  assert.equal(changed.status === "ok" ? changed.value.lastCheck : "not ok", null);
  await watcher.run(at(31));
  const again = await watcher.cuts("optiplex", at(32));
  assert.equal(again.status === "ok" ? again.value.lastCheck?.at : "not ok", at(31).toISOString());
  searches = [{ ...optiplex, maxPrice: 200, switch: "off" }];
  await watcher.run(at(40));
  const off = await watcher.cuts("optiplex", at(41));
  assert.equal(off.status === "ok" ? off.value.lastCheck : "not ok", null);
});

test("a search's cuts are refused when its source can't count them, when today's reads are used up, or while eBay asks for a wait", async () => {
  const { world, watcher } = setup([optiplex, { ...optiplex, id: "other-one", source: "other" }]);
  await watcher.run(at(0));
  assert.deepEqual(await watcher.cuts("other-one", at(1)), { status: "unsupported" });
  assert.deepEqual([watcher.cutsRefusal("other-one", at(1)), watcher.cutsRefusal("nope", at(1))], ["unsupported", "unknown"]);

  let reply: Error | null = failed("busy", 3);
  const counting = createDealWatcher({
    loadSearches: async () => listOf([optiplex], { callsPerDay: 5000 }),
    sources: {
      ebay: {
        search: async () => ({ listings: [], total: 0, complete: true, calls: 1, skipped: 0 }),
        cuts: async () => {
          if (reply !== null) throw reply;
          return { cuts: { asWatched: 0, without: [], wordsAlone: { total: 0, categoryId: null, categories: [] } }, calls: 2 };
        },
      },
    },
    store: world.store,
    notify: async () => undefined,
  });
  await counting.run(at(0));
  assert.deepEqual(await counting.cuts("optiplex", at(1)), { status: "failed", message: ebayMessages.busy });
  assert.equal(counting.cutsRefusal("optiplex", at(2)), "waiting");
  assert.deepEqual(await counting.cuts("optiplex", at(2)), { status: "waiting" });
  reply = null;
  let ok = 0;
  for (let n = 0; n < 200; n++) {
    const refusal = counting.cutsRefusal("optiplex", at(120 + n));
    const result = await counting.cuts("optiplex", at(120 + n));
    assert.equal(refusal ?? "ok", result.status);
    if (result.status === "ok") ok += 1;
    else {
      assert.deepEqual(result, { status: "limit" });
      break;
    }
  }
  assert.equal(ok, 149);
});

test("cuts use at most a quarter of the day's eBay calls, and only start with enough calls left for the most a cuts lookup can take", async () => {
  const { world } = setup();
  let calls = 9;
  let searchCalls = 1;
  const build = (callsPerDay: number) =>
    createDealWatcher({
      loadSearches: async () => listOf([optiplex], { callsPerDay }),
      sources: {
        ebay: {
          search: async () => ({ listings: [], total: 0, complete: true, calls: searchCalls, skipped: 0 }),
          cuts: async () => ({ cuts: { asWatched: 0, without: [], wordsAlone: { total: 0, categoryId: null, categories: [] } }, calls }),
        },
      },
      store: world.store,
      notify: async () => undefined,
    });
  const shared = build(100);
  await shared.run(at(0));
  const statuses: string[] = [];
  for (let n = 0; n < 4; n++) {
    const refusal = shared.cutsRefusal("optiplex", at(1 + n));
    const status = (await shared.cuts("optiplex", at(1 + n))).status;
    assert.equal(refusal ?? "ok", status);
    statuses.push(status);
  }
  assert.deepEqual(statuses, ["ok", "ok", "limit", "limit"]);
  calls = 3;
  const next = await shared.cuts("optiplex", at(24 * 60 + 1));
  assert.equal(next.status, "ok");

  const tight = build(30);
  await tight.run(at(0));
  calls = 9;
  assert.equal(tight.cutsRefusal("optiplex", at(1)), "limit");
  assert.equal((await tight.cuts("optiplex", at(1))).status, "limit");

  searchCalls = 92;
  const busy = build(100);
  await busy.run(at(2 * 24 * 60));
  assert.equal(busy.cutsRefusal("optiplex", at(2 * 24 * 60 + 1)), "limit");
  assert.equal((await busy.cuts("optiplex", at(2 * 24 * 60 + 1))).status, "limit");
  searchCalls = 91;
  const roomy = build(100);
  await roomy.run(at(3 * 24 * 60));
  assert.equal(roomy.cutsRefusal("optiplex", at(3 * 24 * 60 + 1)), null);
  assert.equal((await roomy.cuts("optiplex", at(3 * 24 * 60 + 1))).status, "ok");
});

test("cuts count only their own calls towards their share, not a check that runs while they wait", async () => {
  const { world } = setup();
  let checkDuring = true;
  let built: ReturnType<typeof createDealWatcher> | null = null;
  const watcher = createDealWatcher({
    loadSearches: async () => listOf([optiplex], { callsPerDay: 100 }),
    sources: {
      ebay: {
        search: async () => ({ listings: [], total: 0, complete: true, calls: 10, skipped: 0 }),
        cuts: async () => {
          if (checkDuring && built !== null) {
            checkDuring = false;
            await built.run(at(60), true);
          }
          return { cuts: { asWatched: 0, without: [], wordsAlone: { total: 0, categoryId: null, categories: [] } }, calls: 9 };
        },
      },
    },
    store: world.store,
    notify: async () => undefined,
  });
  built = watcher;
  await watcher.run(at(0));
  assert.equal((await watcher.cuts("optiplex", at(1))).status, "ok");
  assert.equal(watcher.status().callsToday, 29);
  assert.equal((await watcher.cuts("optiplex", at(2))).status, "ok");
  assert.equal((await watcher.cuts("optiplex", at(3))).status, "limit");
});

function explainSetup(searches: Record<string, unknown>[]) {
  const { world } = setup(searches);
  const items = { reply: null as ItemRead | Error | null, asked: [] as string[] };
  const searchReply = async (search: Search): Promise<SearchResult> => {
    const reply = world.found.get(search.id) ?? [];
    if (reply instanceof Error) throw reply;
    if (Array.isArray(reply)) return { listings: reply, total: reply.length, complete: true, calls: 1, skipped: 0 };
    return { listings: [], total: 0, complete: true, calls: 1, skipped: 0, ...reply };
  };
  const watcher = createDealWatcher({
    loadSearches: async () => {
      if (world.list instanceof Error) throw world.list;
      return world.list;
    },
    sources: {
      ebay: {
        search: searchReply,
        item: async (itemNumber) => {
          items.asked.push(itemNumber);
          if (items.reply instanceof Error) throw items.reply;
          return { item: items.reply ?? { full: fullOf(listing(1)), categoryIds: [], options: null }, calls: 1 };
        },
      },
      other: { search: searchReply },
    },
    store: world.store,
    notify: async () => undefined,
  });
  return { world, watcher, items };
}

function itemOf(shown: Listing, categoryIds: string[] = [], categoryPath: string | null = null): ItemRead {
  return { full: { ...fullOf(shown), categoryPath }, categoryIds, options: null };
}

test("a search's words split into terms, with eBay's (a, b) groups as one term of choices", () => {
  assert.deepEqual(queryTerms("rtx 3060 12gb"), [["rtx"], ["3060"], ["12gb"]]);
  assert.deepEqual(queryTerms("m.2 nvme (pcie, pci-e) adapter"), [["m.2"], ["nvme"], ["pcie", "pci-e"], ["adapter"]]);
  assert.deepEqual(queryTerms("rtx 3060 12gb (pc, computer, desktop, tower, rig)"), [["rtx"], ["3060"], ["12gb"], ["pc", "computer", "desktop", "tower", "rig"]]);
  assert.deepEqual(queryTerms("  a   ( , ) - b "), [["a"], ["b"]]);
});

test("explaining a listing that fits a checked search says whether it's a match, first seen at the start or later", async () => {
  const { world, watcher, items } = explainSetup([optiplex]);
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  items.reply = itemOf(listing(1));
  const first = await watcher.explain("110000000001", "optiplex", at(5));
  assert.equal(first.status, "ok");
  if (first.status !== "ok") return;
  const sinceStart = "No alert for it since the API started at 2026-11-18 12:00: alerts are kept in memory only, so any from before a restart aren't known.";
  assert.deepEqual(first.value.searches, [{ id: "optiplex", name: "OptiPlex", why: null, on: true, snoozed: false, option: null, verdict: "match", says: "It's a current match, first seen at 2026-11-18 12:00.", alert: `It was already listed when the search started watching at 2026-11-18 12:00, so it was counted as seen, not alerted. ${sinceStart}`, reasons: [] }]);
  assert.deepEqual(items.asked, ["110000000001"]);
  assert.equal(first.value.item.total, 9100);
  assert.match(first.value.about, /eBay's own word matching can't be checked here/);
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(30));
  items.reply = itemOf(listing(2));
  const later = await watcher.explain("110000000002", "optiplex", at(35));
  assert.equal(later.status === "ok" ? later.value.searches[0].says : "", "It's a current match, first seen at 2026-11-18 12:30.");
  assert.equal(later.status === "ok" ? later.value.searches[0].alert : "", "It alerted at 2026-11-18 12:30.");
});

test("explaining a listing that fits but isn't a match says whether it's newer than the last check, or eBay didn't send it", async () => {
  const { world, watcher, items } = explainSetup([optiplex]);
  items.reply = itemOf(listing(7, { listedAt: at(10).toISOString() }));
  const unchecked = await watcher.explain("110000000007", "optiplex", at(0));
  assert.equal(unchecked.status, "unknown");
  await watcher.run(at(0));
  const says = async (minutes: number) => {
    const reply = await watcher.explain("110000000007", "optiplex", at(minutes));
    return reply.status === "ok" ? [reply.value.searches[0].verdict, reply.value.searches[0].says] : [reply.status];
  };
  assert.deepEqual(await says(15), ["due", "It fits, and it was listed after the search's last check at 2026-11-18 12:00. The next check is due by 2026-11-18 12:30."]);
  items.reply = itemOf(listing(7, { listedAt: at(-60).toISOString() }));
  assert.deepEqual(await says(16), ["missed", "It passes every filter and rule that can be checked here, but eBay didn't send it at the last check: most likely eBay's own word matching. The search's cuts can show more."]);
  world.found.set("optiplex", { listings: listings(1), total: 900, complete: false });
  await watcher.run(at(30));
  assert.deepEqual(await says(31), ["missed", "It fits, but eBay has more listings for this search than the watcher reads, so it may be past the newest the watcher sees."]);
  assert.deepEqual(await says(30 + 7 * 60), ["due", "It fits, and the search's last check was at 2026-11-18 12:30, over six hours ago."]);
});

test("explaining a listing names each filter eBay would drop it by, before the watcher's own rules", async () => {
  const strict = { ...optiplex, minPrice: 50, maxWithPostage: 80, conditions: ["new", "opened", "used"], categoryId: 27386, returnsOnly: true, freePostage: true, mustInclude: ["sff"], exclude: ["spares"] };
  const { watcher, items } = explainSetup([strict]);
  await watcher.run(at(0));
  const shown = listing(3, { price: 9000, postage: 500, conditionId: "2500", condition: "Seller refurbished", buying: ["AUCTION"], country: "DE", title: "Dell OptiPlex 7070 Micro spares" });
  items.reply = { full: { ...fullOf(shown), categoryPath: "Computers/Tablets & Networking|Desktops & All-In-Ones", returns: { accepted: false, days: null, paidBy: null } }, categoryIds: ["58058", "171957"], options: null };
  const reply = await watcher.explain("110000000003", "optiplex", at(1));
  assert.equal(reply.status, "ok");
  if (reply.status !== "ok") return;
  const [explained] = reply.value.searches;
  assert.equal(explained.verdict, "filtered");
  assert.equal(explained.says, "eBay wouldn't send it to this search: with postage it's £95.00, over the search's £80.00 top with postage.");
  assert.deepEqual(explained.reasons.map((reason) => [reason.by, reason.setting]), [
    ["eBay", "maxWithPostage"],
    ["eBay", "conditions"],
    ["eBay", "ukOnly"],
    ["eBay", "buying"],
    ["eBay", "categoryId"],
    ["eBay", "returnsOnly"],
    ["eBay", "freePostage"],
    ["eBay", "query"],
    ["watcher", "mustInclude"],
    ["watcher", "exclude"],
  ]);
  assert.equal(explained.reasons.find((reason) => reason.setting === "categoryId")?.text, "it's in eBay's Computers/Tablets & Networking > Desktops & All-In-Ones, outside the search's category 27386");
  assert.equal(explained.reasons.find((reason) => reason.setting === "query")?.text, 'its title doesn\'t have "sff" from the search\'s words, so eBay may not send it');
  assert.equal(explained.reasons.find((reason) => reason.setting === "freePostage")?.text, "its postage costs £5.00, and the search asks for free postage");
  items.reply = itemOf(listing(4, { price: 7000, postage: 500 }));
  const postage = await watcher.explain("110000000004", "optiplex", at(2));
  assert.deepEqual(postage.status === "ok" ? postage.value.searches[0].reasons.map((reason) => [reason.by, reason.setting]) : [], [["eBay", "freePostage"]]);

  const relaxed = explainSetup([{ ...optiplex, maxWithPostage: 80 }]);
  await relaxed.watcher.run(at(0));
  relaxed.items.reply = itemOf(listing(4, { price: 7600, postage: 500 }));
  const total = await relaxed.watcher.explain("110000000004", "optiplex", at(1));
  assert.deepEqual(total.status === "ok" ? [total.value.searches[0].verdict, total.value.searches[0].reasons.map((reason) => [reason.by, reason.setting])] : [], ["hidden", [["watcher", "maxWithPostage"]]]);
});

test("explaining a listing that only lacks the search's words, or that only the watcher hides, says so", async () => {
  const { watcher, items } = explainSetup([{ ...optiplex, exclude: ["micro"], sellerMinPercent: 99.5 }]);
  await watcher.run(at(0));
  items.reply = itemOf(listing(5, { title: "Dell OptiPlex 7070 small form factor" }));
  const words = await watcher.explain("110000000005", "optiplex", at(1));
  assert.deepEqual(words.status === "ok" ? [words.value.searches[0].verdict, words.value.searches[0].says] : [], ["words", "eBay may not send it: its title lacks some of the search's words, though eBay also matches words in a listing's item details."]);
  items.reply = itemOf(listing(6, { title: "Dell OptiPlex 7070 SFF micro" }));
  const hidden = await watcher.explain("110000000006", "optiplex", at(2));
  assert.deepEqual(hidden.status === "ok" ? [hidden.value.searches[0].verdict, hidden.value.searches[0].says] : [], ["hidden", "eBay would send it, but the watcher hides it: its seller is 99.4% positive, under the search's 99.5%."]);
  assert.deepEqual(hidden.status === "ok" ? hidden.value.searches[0].reasons.map((reason) => reason.setting) : [], ["sellerMinPercent", "exclude"]);
});

test("explaining a listing for a switched-off or snoozed search says it would fit", async () => {
  const { watcher, items } = explainSetup([optiplex, { ...optiplex, id: "off-one", name: "Off one", switch: "off" }]);
  await watcher.run(at(0));
  items.reply = itemOf(listing(1));
  const off = await watcher.explain("110000000001", "off-one", at(1));
  assert.deepEqual(off.status === "ok" ? [off.value.searches[0].on, off.value.searches[0].verdict, off.value.searches[0].says] : [], [false, "off", "It fits, but the search is switched off."]);
  await watcher.snooze("optiplex", null);
  const dozing = await watcher.explain("110000000001", "optiplex", at(2));
  assert.deepEqual(dozing.status === "ok" ? [dozing.value.searches[0].snoozed, dozing.value.searches[0].says] : [], [true, "It fits, but the search is snoozed."]);
});

test("explaining a listing without naming a search picks up to five eBay searches whose words its title has most of, best first", async () => {
  const named = (id: string, query: string, extra: Record<string, unknown> = {}) => ({ id, name: id, switch: "on", query, ...extra });
  const { watcher, items } = explainSetup([
    named("ram", "ddr4 2x16gb"),
    named("half", "optiplex 9020 sff"),
    named("all", "optiplex 7070 sff"),
    named("off-all", "dell optiplex 7070", { switch: "off" }),
    named("on-all", "dell optiplex 7070"),
    named("third", "optiplex hp z440"),
    named("fourth", "optiplex hp z440 xeon"),
    named("fifth", "optiplex a b c d e"),
    named("feed", "optiplex 7070 sff", { source: "other" }),
  ]);
  await watcher.run(at(0));
  items.reply = itemOf(listing(1));
  const reply = await watcher.explain("110000000001", null, at(1));
  assert.deepEqual(reply.status === "ok" ? reply.value.searches.map((search) => search.id) : [], ["all", "on-all", "off-all", "half", "third"]);
  items.reply = itemOf(listing(1, { title: "Nothing in common here" }));
  const none = await watcher.explain("110000000001", null, at(2));
  assert.deepEqual(none.status === "ok" ? none.value.searches : null, []);
});

test("explaining a listing reads it once from eBay as one of the day's reads, and an unknown search, a gone listing or a used-up day say so", async () => {
  const { watcher, items } = explainSetup([optiplex, { ...optiplex, id: "feed-one", source: "other" }]);
  await watcher.run(at(0));
  assert.deepEqual(await watcher.explain("110000000001", "nope", at(1)), { status: "unknown" });
  assert.deepEqual(items.asked, []);
  assert.deepEqual(await watcher.explain("110000000001", "feed-one", at(1)), { status: "unsupported" });
  items.reply = failed("gone");
  assert.deepEqual(await watcher.explain("110000000001", "optiplex", at(2)), { status: "failed", message: ebayMessages.gone, gone: true });
  items.reply = itemOf(listing(1));
  const before = watcher.status().callsToday;
  await watcher.explain("110000000001", "optiplex", at(3));
  assert.equal(watcher.status().callsToday, before + 1);
  let reads = 2;
  for (; reads < 200; reads++) {
    const reply = await watcher.explain("110000000001", "optiplex", at(4));
    if (reply.status !== "ok") {
      assert.deepEqual(reply, { status: "limit" });
      break;
    }
  }
  assert.equal(reads, 150);
});

test("explaining a listing with options judges it at the option the search would pick, as a check would", async () => {
  const fourTb = { ...drive, maxWithPostage: 60 };
  const { watcher, items } = explainSetup([fourTb, { ...drive, id: "hiding", name: "Hiding drive", hideVariations: true, maxWithPostage: 100 }, { ...drive, id: "plain", name: "Plain drive", readOptions: false, maxWithPostage: 100 }]);
  await watcher.run(at(0));
  const group = { ...fullOf(grouped(1, "201", { id: "226543210987", price: 1500 })), inStock: true };
  items.reply = { full: group, categoryIds: [], options: sizes("201", ["1 TB", 1500], ["4 TB", 8000], ["8 TB", 9900]) };
  const reply = await watcher.explain("226543210987", "drive", at(1));
  assert.deepEqual(reply.status === "ok" ? [reply.value.searches[0].verdict, reply.value.searches[0].reasons.map((reason) => reason.text)] : [], ["filtered", ["with postage it's £80.00, over the search's £60.00 top with postage"]]);
  const hiding = await watcher.explain("226543210987", "hiding", at(2));
  assert.deepEqual(hiding.status === "ok" ? [hiding.value.searches[0].verdict, hiding.value.searches[0].reasons, hiding.value.searches[0].option] : [], ["missed", [], "Storage Capacity: 4 TB"]);
  const plain = await watcher.explain("226543210987", "plain", at(3));
  assert.deepEqual(plain.status === "ok" ? [plain.value.searches[0].verdict, plain.value.searches[0].reasons, plain.value.searches[0].option] : [], ["missed", [], null]);
  items.reply = { full: group, categoryIds: [], options: sizes("201", ["1 TB", 1500], ["2 TB", 2500]) };
  const none = await watcher.explain("226543210987", "hiding", at(4));
  assert.deepEqual(none.status === "ok" ? none.value.searches[0].reasons.map((reason) => reason.setting) : [], ["hideVariations"]);
});

test("explaining a listing with more options than a check reads judges it at its cheapest option in stock, and says so", async () => {
  const { watcher, items } = explainSetup([{ ...drive, maxWithPostage: 60 }]);
  await watcher.run(at(0));
  const group = { ...fullOf(grouped(1, "201", { id: "226543210987", price: 1500 })), inStock: true };
  items.reply = { full: group, categoryIds: [], options: null, tooManyOptions: 1400 };
  const many = await watcher.explain("226543210987", "drive", at(1));
  assert.deepEqual(many.status === "ok" ? [many.value.item.options, many.value.item.note, many.value.item.price, many.value.searches[0].option] : [], [
    1400,
    "It has 1,400 options, more than a check reads, so it's judged at its cheapest option not marked out of stock; a check keeps eBay's own price for it.",
    1500,
    null,
  ]);
  items.reply = { full: group, categoryIds: [], options: sizes("201", ["1 TB", 1500], ["4 TB", 8000]) };
  const fewer = await watcher.explain("226543210987", "drive", at(2));
  assert.deepEqual(fewer.status === "ok" ? [fewer.value.item.options, fewer.value.item.note, fewer.value.searches[0].option] : [], [2, null, "Storage Capacity: 4 TB"]);
  items.reply = itemOf(listing(1));
  const single = await watcher.explain("110000000001", "drive", at(3));
  assert.deepEqual(single.status === "ok" ? [single.value.item.options, single.value.item.note] : [], [null, null]);
});

test("explaining gives times in UK time, which is an hour ahead of UTC in summer", async () => {
  const summer = Date.parse("2026-07-01T12:00:00.000Z");
  const { world, watcher, items } = explainSetup([optiplex]);
  world.found.set("optiplex", listings(1));
  await watcher.run(new Date(summer));
  items.reply = itemOf(listing(7, { listedAt: new Date(summer + 60_000).toISOString() }));
  const reply = await watcher.explain("110000000007", "optiplex", new Date(summer + 5 * 60_000));
  assert.equal(reply.status === "ok" ? reply.value.searches[0].says : "", "It fits, and it was listed after the search's last check at 2026-07-01 13:00. The next check is due by 2026-07-01 13:30.");
  items.reply = itemOf(listing(1));
  const baseline = await watcher.explain("110000000001", "optiplex", new Date(summer + 6 * 60_000));
  assert.match(baseline.status === "ok" ? baseline.value.searches[0].alert : "", /started watching at 2026-07-01 13:00,/);
});

test("explaining a current match from a check over six hours old says the check is old, not that it's a match", async () => {
  const { world, watcher, items } = explainSetup([{ ...optiplex, everyMinutes: 1440 }]);
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  items.reply = itemOf(listing(1));
  const reply = await watcher.explain("110000000001", "optiplex", at(7 * 60));
  assert.deepEqual(reply.status === "ok" ? reply.value.searches[0].verdict : null, "due");
});

test("explaining a listing that eBay didn't send names the settings that can't be checked from outside eBay", async () => {
  const { watcher, items } = explainSetup([{ ...optiplex, ukOnly: false, hideDetails: { "Form Factor": ["Micro"] }, categoryId: 179 }]);
  await watcher.run(at(0));
  items.reply = itemOf(listing(7, { listedAt: at(-60).toISOString() }), ["179"]);
  const reply = await watcher.explain("110000000007", "optiplex", at(1));
  assert.equal(
    reply.status === "ok" ? reply.value.searches[0].says : "",
    "It passes every filter and rule that can be checked here, but eBay didn't send it at the last check. Its item details can't be checked here, so that may be why; otherwise it's eBay's own word matching. The search's cuts can show more.",
  );
  items.reply = itemOf(listing(8, { listedAt: at(-60).toISOString(), country: "DE" }), ["179"]);
  const abroad = await watcher.explain("110000000008", "optiplex", at(2));
  assert.match(abroad.status === "ok" ? abroad.value.searches[0].says : "", /Its item details and whether it posts to the UK can't be checked here/);
});

test("explaining a listing for a search whose last check failed says so, with the failure", async () => {
  const { world, watcher, items } = explainSetup([optiplex]);
  await watcher.run(at(0));
  world.found.set("optiplex", failed("request"));
  await watcher.run(at(30));
  items.reply = itemOf(listing(1));
  const reply = await watcher.explain("110000000001", "optiplex", at(31));
  assert.deepEqual(reply.status === "ok" ? [reply.value.searches[0].verdict, reply.value.searches[0].says] : [], ["due", `It fits, but the search's last check failed: ${ebayMessages.request}.`]);
});

test("a full read that finds the fitting option sold out leaves the listing in, and reads its options again at the next check", async () => {
  const { world, watcher } = richSetup([drive]);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800], ["4 TB", 5200]));
  world.found.set("drive", [grouped(1, "201")]);
  await watcher.run(at(0));
  assert.deepEqual(world.groupCalls, ["201"]);
  const [shown] = watcher.matches(at(1))[0].listings;
  assert.equal(shown.option, "Storage Capacity: 4 TB");
  world.fullReply = { ...fullOf(grouped(1, "201", { ref: "v1|201|2", price: 4800 })), inStock: false };
  await watcher.full(shown.id, at(2));
  assert.equal(watcher.matches(at(3))[0].count, 1);
  world.groups.set("201", sizes("201", ["1 TB", 1500], ["4 TB", 4800, false], ["4 TB", 5200]));
  await watcher.run(at(60));
  assert.deepEqual(world.groupCalls, ["201", "201"]);
  assert.equal(watcher.matches(at(61))[0].listings[0].price, 5200);
});

test("a listing read in full gets the off-eBay caution from its description too", async () => {
  const { world, watcher } = richSetup();
  const shown = listing(1, { id: "110000000001", ref: "v1|110000000001|0" });
  world.found.set("optiplex", [shown]);
  await watcher.run(at(0));
  assert.deepEqual(watcher.matches(at(1))[0].listings[0].cautions, []);
  world.fullReply = { ...fullOf(shown), description: "Cash on collection, no time wasters." };
  const read = await watcher.full("110000000001", at(2));
  assert.deepEqual(read.status === "ok" ? read.listing.cautions : null, ["it mentions \"cash on collection\", a sign of paying or talking outside eBay, which loses eBay's Money Back Guarantee"]);
});

const sinceStart = (time: string) => `No alert for it since the API started at ${time}: alerts are kept in memory only, so any from before a restart aren't known.`;

async function alertSaid(watcher: ReturnType<typeof createDealWatcher>, world: { itemReply: ItemRead | null }, shown: Listing, minutes: number, searchId = "optiplex") {
  world.itemReply = itemOf(shown);
  const reply = await watcher.explain(shown.id.split("|")[1], searchId, at(minutes));
  return reply.status === "ok" ? reply.value.searches[0].alert : reply.status;
}

test("explaining says when a listing alerted: on its own, in one message with other new matches, on a price drop or as ending soon", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, dropPercent: 10 }], { limits: { alertsPerCheck: 1 } });
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent.slice(1)), ["Deal: OptiPlex", "Deals: 1 more for OptiPlex"]);
  assert.equal(await alertSaid(watcher, world, listing(1), 31), "It alerted at 2026-11-18 12:30.");
  assert.equal(await alertSaid(watcher, world, listing(2), 31), "It alerted at 2026-11-18 12:30, in one message with others from the same check.");
  world.found.set("optiplex", [listing(1), listing(2, { price: 7000 })]);
  await watcher.run(at(60));
  assert.equal(world.sent.at(-1)?.title, "Price drop: OptiPlex");
  assert.equal(await alertSaid(watcher, world, listing(2, { price: 7000 }), 61), "It alerted at 2026-11-18 13:00 when its price dropped.");

  const ending = richSetup([bidding]);
  ending.world.found.set("optiplex", [auction(1, 180)]);
  await ending.watcher.run(at(0));
  await ending.watcher.run(at(150));
  assert.equal(await alertSaid(ending.watcher, ending.world, auction(1, 180), 151), "It was already listed when the search started watching at 2026-11-18 12:00, so it was counted as seen, not alerted. It alerted at 2026-11-18 14:30 as ending soon.");
});

test("explaining says why a listing's alert was held: quiet hours, the search's own limit, the day's limit, ntfy, or options not read yet", async () => {
  const quiet = richSetup([optiplex], { quiet: { from: "12:10", to: "13:00" } });
  await quiet.watcher.run(at(0));
  quiet.world.found.set("optiplex", listings(1));
  await quiet.watcher.run(at(30));
  assert.equal(await alertSaid(quiet.watcher, quiet.world, listing(1), 31), `Its alert was held at 2026-11-18 12:30: it was quiet hours. It's tried again at each check while it still fits. ${sinceStart("2026-11-18 12:00")}`);
  await quiet.watcher.run(at(60));
  assert.equal(await alertSaid(quiet.watcher, quiet.world, listing(1), 61), "It alerted at 2026-11-18 13:00.");

  const own = richSetup([{ ...optiplex, alertsPerDay: 1 }]);
  await own.watcher.run(at(0));
  own.world.found.set("optiplex", listings(1, 2));
  await own.watcher.run(at(30));
  assert.equal(await alertSaid(own.watcher, own.world, listing(1), 31), "It alerted at 2026-11-18 12:30.");
  assert.equal(await alertSaid(own.watcher, own.world, listing(2), 31), `Its alert was held at 2026-11-18 12:30: the search had used its own alerts for the day (its alertsPerDay). It's tried again at each check while it still fits. ${sinceStart("2026-11-18 12:00")}`);

  const day = richSetup([optiplex], { limits: { alertsPerDay: 1 } });
  await day.watcher.run(at(0));
  day.world.found.set("optiplex", listings(1, 2));
  await day.watcher.run(at(30));
  assert.match(await alertSaid(day.watcher, day.world, listing(2), 31), /^Its alert was held at 2026-11-18 12:30: the day's alerts for all the searches were used up \(alertsPerDay in limits\)\./);

  const down = richSetup([optiplex]);
  await down.watcher.run(at(0));
  down.world.found.set("optiplex", listings(1));
  down.world.failSend = true;
  await down.watcher.run(at(30));
  assert.match(await alertSaid(down.watcher, down.world, listing(1), 31), /^Its alert was held at 2026-11-18 12:30: an alert couldn't be sent through ntfy, so sending stopped for that check\./);
  down.world.failSend = false;
  await down.watcher.run(at(60));
  assert.equal(await alertSaid(down.watcher, down.world, listing(1), 61), "It alerted at 2026-11-18 13:00.");

  const options = richSetup([drive]);
  options.world.found.set("drive", []);
  await options.watcher.run(at(0));
  const many = Array.from({ length: 11 }, (_, i) => grouped(i + 1, String(300 + i)));
  for (let i = 0; i < 11; i++) options.world.groups.set(String(300 + i), sizes(String(300 + i), ["1 TB", 1500], ["4 TB", 6000 - i * 100]));
  options.world.found.set("drive", many);
  await options.watcher.run(at(31));
  assert.match(await alertSaid(options.watcher, options.world, many[10], 32, "drive"), /^Its alert was held at 2026-11-18 12:31: its options hadn't been read yet\./);
});

test("explaining says when a listing was counted as seen without an alert, and that a restart forgets earlier alerts", async () => {
  const { world, watcher, restart } = richSetup([optiplex], { keepSeen: false });
  world.found.set("optiplex", listings(1));
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(30));
  assert.equal(await alertSaid(watcher, world, listing(2), 31), "It alerted at 2026-11-18 12:30.");
  const after = restart();
  await after.run(at(60));
  assert.equal(
    await alertSaid(after, world, listing(2), 61),
    `It was counted as seen at 2026-11-18 13:00, not alerted: the search had paused (the API restarted or the search was switched off), and it was listed before the last check that sent all its new-listing and price-drop alerts, at 2026-11-18 12:30. ${sinceStart("2026-11-18 13:00")}`,
  );
  const late = restart();
  await late.run(at(26 * 60));
  assert.equal(await alertSaid(late, world, listing(1), 26 * 60 + 1), `It was already listed when the search started watching again at 2026-11-19 14:00, after a restart or being switched off, so it was counted as seen, not alerted. ${sinceStart("2026-11-19 14:00")}`);
  world.list = readSearches(JSON.stringify({ searches: [{ ...optiplex, maxPrice: 200 }] }), ["ebay"]);
  await late.run(at(27 * 60));
  assert.match(await alertSaid(late, world, listing(1), 27 * 60 + 1), /^It was already listed when the search started again with changed settings at 2026-11-19 15:00, so it was counted as seen, not alerted\. /);
});

test("explaining a listing counted as seen because eBay had more listings than a check reads says so", async () => {
  const { world, watcher, items } = explainSetup([optiplex]);
  world.found.set("optiplex", { listings: listings(1), total: 900, complete: false });
  await watcher.run(at(0));
  world.found.set("optiplex", { listings: listings(1, 2), total: 900, complete: false });
  await watcher.run(at(30));
  items.reply = itemOf(listing(2));
  const reply = await watcher.explain("110000000002", "optiplex", at(31));
  assert.equal(
    reply.status === "ok" ? reply.value.searches[0].alert : "",
    `It was counted as seen at 2026-11-18 12:30, not alerted: eBay had more listings for this search than a check reads, and it was listed before the search started watching at 2026-11-18 12:00. ${sinceStart("2026-11-18 12:00")}`,
  );
});

test("a search's alerts are kept while it's switched off, but not once it's taken out of the list", async () => {
  const { world, watcher } = richSetup([optiplex]);
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1));
  await watcher.run(at(30));
  world.list = readSearches(JSON.stringify({ searches: [{ ...optiplex, switch: "off" }] }), ["ebay"]);
  await watcher.run(at(60));
  world.list = readSearches(JSON.stringify({ searches: [optiplex] }), ["ebay"]);
  await watcher.run(at(90));
  assert.equal(
    await alertSaid(watcher, world, listing(1), 91),
    "It alerted at 2026-11-18 12:30. It was counted as seen at 2026-11-18 13:30, not alerted: the search had paused (the API restarted or the search was switched off), and it was listed before the last check that sent all its new-listing and price-drop alerts, at 2026-11-18 12:30.",
  );
  world.list = readSearches(JSON.stringify({ searches: [ram] }), ["ebay"]);
  await watcher.run(at(120));
  world.list = readSearches(JSON.stringify({ searches: [optiplex] }), ["ebay"]);
  await watcher.run(at(150));
  assert.equal(await alertSaid(watcher, world, listing(1), 151), "It was already listed when the search started watching at 2026-11-18 14:30, so it was counted as seen, not alerted. No alert for it since 2026-11-18 14:00, as far back as the watcher keeps them for this search.");
});

test("a search keeps what happened to its newest 2,000 listings, and says how far back it knows for the rest", async () => {
  const { world, watcher, items } = explainSetup([optiplex]);
  world.found.set("optiplex", { listings: listings(1), total: 5000, complete: false });
  await watcher.run(at(0));
  world.found.set("optiplex", { listings: Array.from({ length: 2002 }, (_, i) => listing(i + 1)), total: 5000, complete: false });
  await watcher.run(at(30));
  items.reply = itemOf(listing(2002));
  const dropped = await watcher.explain("110000002002", "optiplex", at(31));
  assert.equal(dropped.status === "ok" ? dropped.value.searches[0].alert : "", "No alert for it since 2026-11-18 12:30, as far back as the watcher keeps them for this search.");
  items.reply = itemOf(listing(2));
  const kept = await watcher.explain("110000000002", "optiplex", at(31));
  assert.match(kept.status === "ok" ? kept.value.searches[0].alert : "", /^It was counted as seen at 2026-11-18 12:30, not alerted/);
});

test("explaining an auction whose ending-soon alert waited says why: one check's alerts, or quiet hours", async () => {
  const { world, watcher } = richSetup([bidding], { limits: { alertsPerCheck: 1 } });
  world.found.set("optiplex", [auction(1, 180), auction(2, 185)]);
  await watcher.run(at(0));
  await watcher.run(at(160));
  assert.equal(await alertSaid(watcher, world, auction(1, 180), 161), "It was already listed when the search started watching at 2026-11-18 12:00, so it was counted as seen, not alerted. It alerted at 2026-11-18 14:40 as ending soon.");
  assert.match(await alertSaid(watcher, world, auction(2, 185), 161), /^It was already listed when the search started watching at 2026-11-18 12:00, so it was counted as seen, not alerted\. Its alert was held at 2026-11-18 14:40: more of the search's auctions were ending soon than one check alerts for\. It's tried again at each check while it still fits\. No alert/);
  const quiet = richSetup([bidding], { quiet: { from: "14:00", to: "15:00" } });
  quiet.world.found.set("optiplex", [auction(1, 180)]);
  await quiet.watcher.run(at(0));
  await quiet.watcher.run(at(160));
  assert.match(await alertSaid(quiet.watcher, quiet.world, auction(1, 180), 161), /Its alert was held at 2026-11-18 14:40: it was quiet hours\./);
});

test("explaining says why a roll-up's listings or an ending-soon alert over the search's limit were held, and a later alert held after one went", async () => {
  const failed = richSetup([optiplex], { limits: { alertsPerCheck: 1 } });
  await failed.watcher.run(at(0));
  failed.world.found.set("optiplex", listings(1, 2));
  failed.world.failSend = true;
  await failed.watcher.run(at(30));
  assert.match(await alertSaid(failed.watcher, failed.world, listing(2), 31), /^Its alert was held at 2026-11-18 12:30: an alert couldn't be sent through ntfy, so sending stopped for that check\./);

  const capped = richSetup([optiplex], { limits: { alertsPerCheck: 1, alertsPerDay: 1 } });
  await capped.watcher.run(at(0));
  capped.world.found.set("optiplex", listings(1, 2, 3));
  await capped.watcher.run(at(30));
  assert.equal(await alertSaid(capped.watcher, capped.world, listing(1), 31), "It alerted at 2026-11-18 12:30.");
  assert.match(await alertSaid(capped.watcher, capped.world, listing(3), 31), /^Its alert was held at 2026-11-18 12:30: the day's alerts for all the searches were used up/);

  const ending = richSetup([{ ...bidding, alertsPerDay: 1 }]);
  ending.world.found.set("optiplex", [auction(1, 180), auction(2, 185)]);
  await ending.watcher.run(at(0));
  await ending.watcher.run(at(160));
  assert.match(await alertSaid(ending.watcher, ending.world, auction(1, 180), 161), /It alerted at 2026-11-18 14:40 as ending soon\.$/);
  assert.match(await alertSaid(ending.watcher, ending.world, auction(2, 185), 161), /Its alert was held at 2026-11-18 14:40: the search had used its own alerts for the day \(its alertsPerDay\)\./);

  const later = richSetup([{ ...optiplex, dropPercent: 10 }], { quiet: { from: "12:50", to: "13:30" } });
  await later.watcher.run(at(0));
  later.world.found.set("optiplex", listings(1));
  await later.watcher.run(at(30));
  later.world.found.set("optiplex", [listing(1, { price: 7000 })]);
  await later.watcher.run(at(60));
  assert.equal(await alertSaid(later.watcher, later.world, listing(1, { price: 7000 }), 61), "It alerted at 2026-11-18 12:30. A later alert for it was held at 2026-11-18 13:00: it was quiet hours. It's tried again at each check while it still fits.");
  await later.watcher.run(at(90));
  assert.equal(await alertSaid(later.watcher, later.world, listing(1, { price: 7000 }), 91), "It alerted at 2026-11-18 13:30 when its price dropped.");
});

test("a held alert isn't said to be tried again once the listing was counted as seen, and one with no listing time says eBay didn't give one", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, alertsPerDay: 1 }]);
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(30));
  assert.match(await alertSaid(watcher, world, listing(2), 31), /^Its alert was held at 2026-11-18 12:30: the search had used its own alerts/);
  world.list = readSearches(JSON.stringify({ searches: [{ ...optiplex, alertsPerDay: 1, maxPrice: 200 }] }), ["ebay"]);
  await watcher.run(at(60));
  assert.equal(await alertSaid(watcher, world, listing(2), 61), `It was already listed when the search started again with changed settings at 2026-11-18 13:00, so it was counted as seen, not alerted. ${sinceStart("2026-11-18 12:00")}`);

  const wide = explainSetup([optiplex]);
  wide.world.found.set("optiplex", { listings: listings(1), total: 900, complete: false });
  await wide.watcher.run(at(0));
  wide.world.found.set("optiplex", { listings: [listing(1), listing(2, { listedAt: null })], total: 900, complete: false });
  await wide.watcher.run(at(30));
  wide.items.reply = itemOf(listing(2, { listedAt: null }));
  const reply = await wide.watcher.explain("110000000002", "optiplex", at(31));
  assert.match(reply.status === "ok" ? reply.value.searches[0].alert : "", /^It was counted as seen at 2026-11-18 12:30, not alerted: eBay had more listings for this search than a check reads, and eBay didn't say when it was listed\. /);
});

test("what happened to a listing's alert is forgotten two days after it was held or counted, but an alert is kept", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, alertsPerDay: 1 }]);
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(30));
  world.found.set("optiplex", []);
  await watcher.run(at(60));
  assert.match(await alertSaid(watcher, world, listing(2), 61), /^Its alert was held at 2026-11-18 12:30/);
  await watcher.run(at(49 * 60 + 31));
  assert.equal(await alertSaid(watcher, world, listing(2), 49 * 60 + 32), sinceStart("2026-11-18 12:00"));
  assert.equal(await alertSaid(watcher, world, listing(1), 49 * 60 + 32), "It alerted at 2026-11-18 12:30.");
});

test("a held alert isn't said to be tried again once the listing was counted as seen after the search was switched off and on", async () => {
  const { world, watcher } = richSetup([{ ...optiplex, alertsPerDay: 1 }]);
  await watcher.run(at(0));
  world.found.set("optiplex", listings(1, 2));
  await watcher.run(at(30));
  world.list = readSearches(JSON.stringify({ searches: [{ ...optiplex, alertsPerDay: 1, switch: "off" }] }), ["ebay"]);
  await watcher.run(at(60));
  world.list = readSearches(JSON.stringify({ searches: [{ ...optiplex, alertsPerDay: 1 }] }), ["ebay"]);
  await watcher.run(at(90));
  assert.equal(
    await alertSaid(watcher, world, listing(2), 91),
    `It was counted as seen at 2026-11-18 13:30, not alerted: the search had paused (the API restarted or the search was switched off), and it was listed before the last check that sent all its new-listing and price-drop alerts, at 2026-11-18 12:00. ${sinceStart("2026-11-18 12:00")}`,
  );
});

test("in memory-only mode, alerts a restart would lose are counted in the file, and one message says so once quiet hours end", async () => {
  const { world, watcher, restart } = richSetup([{ ...optiplex, dropPercent: 10 }, ram], { quiet: { from: "12:10", to: "13:30" }, keepSeen: false });
  world.found.set("optiplex", [listing(1)]);
  await watcher.run(at(0));
  world.found.set("optiplex", [listing(1, { price: 5000 }), listing(2), listing(3, { listedAt: null }), listing(4, { listedAt: at(20).toISOString() })]);
  world.found.set("ram", [listing(9)]);
  await watcher.run(at(30));
  assert.equal(world.sent.length, 1);
  const saved = JSON.parse(world.disk.text ?? "") as { searches: Record<string, Record<string, unknown>> };
  assert.deepEqual([saved.searches.optiplex.held, saved.searches.ram.held], [3, 1], "the one listed since the last check comes back by itself, so it isn't counted");
  assert.deepEqual(Object.keys(saved.searches.optiplex).sort(), ["checked", "criteria", "held", "matched", "since", "wide"], "only a number, nothing from eBay");
  await restart().run(at(45));
  assert.equal(world.sent.length, 1, "still quiet");
  const last = restart();
  await last.run(at(90));
  assert.deepEqual(world.sent.slice(1).map((sent) => [sent.title, sent.message.split("\n")[0]]), [
    ["Deal: OptiPlex", "Dell OptiPlex 7070 SFF number 4"],
    ["Deal watcher: alerts held", "4 deal alerts were held, and the hub restarted before they could be sent. Anything still for sale is on the Deals page."],
  ]);
  assert.doesNotMatch(world.disk.text ?? "", /"held"/);
  await last.run(at(120));
  assert.equal(world.sent.length, 3, "once");
});

test("the message about held alerts is kept until it goes, in its own words for one, and an ending-soon alert that was held counts too", async () => {
  const { world, watcher, restart } = richSetup([{ ...optiplex, buying: ["auction"], endingSoonMinutes: 60 }], { quiet: { from: "12:10", to: "13:00" }, keepSeen: false });
  const auction = (endsIn: number) => [listing(1, { buying: ["AUCTION"], bids: 1, endsAt: at(endsIn).toISOString() })];
  world.found.set("optiplex", auction(85));
  await watcher.run(at(0));
  await watcher.run(at(30));
  assert.equal((JSON.parse(world.disk.text ?? "") as { searches: { optiplex: { held?: number } } }).searches.optiplex.held, 1);
  world.failSend = true;
  const again = restart();
  await again.run(at(60));
  assert.equal(world.sent.length, 1);
  world.failSend = false;
  await again.run(at(65));
  assert.deepEqual(world.sent.slice(1).map((sent) => sent.message), ["1 deal alert was held, and the hub restarted before it could be sent. Anything still for sale is on the Deals page."]);
});

test("nothing is said about held alerts when they went after all, when the search is switched off, or when seen listings are kept on disk", async () => {
  const went = richSetup([optiplex], { quiet: { from: "12:10", to: "13:00" }, keepSeen: false });
  await went.watcher.run(at(0));
  went.world.found.set("optiplex", [listing(2)]);
  await went.watcher.run(at(30));
  await went.watcher.run(at(60));
  await went.restart().run(at(90));
  assert.deepEqual(titles(went.world.sent.slice(1)), ["Deal: OptiPlex"]);
  const off = richSetup([optiplex], { quiet: { from: "12:10", to: "13:00" }, keepSeen: false });
  await off.watcher.run(at(0));
  off.world.found.set("optiplex", [listing(2)]);
  await off.watcher.run(at(30));
  off.world.list = readSearches(JSON.stringify({ searches: [{ ...optiplex, switch: "off" }] }), ["ebay"]);
  await off.restart().run(at(60));
  assert.equal(off.world.sent.length, 1);
  const disk = richSetup([optiplex], { quiet: { from: "12:10", to: "13:00" } });
  await disk.watcher.run(at(0));
  disk.world.found.set("optiplex", [listing(2)]);
  await disk.watcher.run(at(30));
  assert.doesNotMatch(disk.world.disk.text ?? "", /"held"/);
  await disk.restart().run(at(60));
  assert.deepEqual(titles(disk.world.sent.slice(1)), ["Deal: OptiPlex"]);
});

test("a held count in the file that isn't a whole number of alerts is read as none", () => {
  const memory = (held: unknown) => readMemory(JSON.stringify({ counters: {}, searches: { optiplex: { criteria: "0123456789abcdef", since: at(0).toISOString(), checked: at(0).toISOString(), wide: false, held } } }), false)?.searches.get("optiplex");
  assert.equal(memory(3)?.owed, 3);
  for (const held of [-1, 1.5, "3", null, 2_000_000, undefined]) assert.equal(memory(held)?.owed, undefined);
});

test("a HotUKDeals post that fits several searches buzzes once, from the first that fits", async () => {
  const shared = { ...ram, id: "ram-any", name: "Any RAM" };
  const world = { sent: [] as Notification[], found: [] as Listing[], feed: true };
  const source: Source = { noCalls: true, oneFeed: true, search: async () => ({ listings: world.found, total: world.found.length, complete: true, calls: 0, skipped: 0 }) };
  const { store } = fakeStore(false);
  const watcher = createDealWatcher({ loadSearches: async () => listOf([ram, shared]), sources: { ebay: source }, store, notify: async (one) => void world.sent.push(one) });
  await watcher.run(at(0));
  world.sent.length = 0;
  world.found = [listing(1, { listedAt: at(5).toISOString() })];
  await watcher.run(at(30));
  assert.deepEqual(titles(world.sent), ["Deal: DDR4 RAM"]);
  await watcher.run(at(60));
  world.found = [listing(1, { listedAt: at(5).toISOString() }), listing(2, { listedAt: at(70).toISOString() })];
  await watcher.run(at(90));
  assert.deepEqual(titles(world.sent), ["Deal: DDR4 RAM", "Deal: DDR4 RAM"], "a new post still buzzes, once");
});

test("a post one search had no alerts left for still buzzes from another, and eBay's searches are as they were", async () => {
  const limited = { ...ram, alertsPerDay: 1 };
  const shared = { ...ram, id: "ram-any", name: "Any RAM" };
  for (const oneFeed of [true, false]) {
    const sent: Notification[] = [];
    let found: Listing[] = [];
    const { store } = fakeStore(false);
    const watcher = createDealWatcher({ loadSearches: async () => listOf([limited, shared]), sources: { ebay: { oneFeed, search: async () => ({ listings: found, total: found.length, complete: true, calls: 0, skipped: 0 }) } }, store, notify: async (one) => void sent.push(one) });
    await watcher.run(at(0));
    sent.length = 0;
    found = [listing(1, { listedAt: at(5).toISOString() }), listing(2, { listedAt: at(6).toISOString() })];
    await watcher.run(at(30));
    assert.deepEqual(titles(sent), oneFeed ? ["Deal: DDR4 RAM", "Deal: Any RAM"] : ["Deal: DDR4 RAM", "Deal: Any RAM", "Deal: Any RAM"], String(oneFeed));
  }
});

test("a HotUKDeals post that buzzed isn't buzzed again by another search after a restart, until it's two days old", async () => {
  const often = { ...ram, everyMinutes: 10 };
  const seldom = { ...ram, id: "ram-any", name: "Any RAM", everyMinutes: 120 };
  const sent: Notification[] = [];
  let found: Listing[] = [];
  const { store, disk } = fakeStore(false);
  const start = () => createDealWatcher({ loadSearches: async () => listOf([often, seldom]), sources: { ebay: { noCalls: true, oneFeed: true, search: async () => ({ listings: found, total: found.length, complete: true, calls: 0, skipped: 0 }) } }, store, notify: async (one) => void sent.push(one) });
  const first = start();
  await first.run(at(0));
  sent.length = 0;
  found = [listing(1, { id: "hukd-4000001", listedAt: at(5).toISOString() })];
  await first.run(at(15));
  assert.deepEqual(titles(sent), ["Deal: DDR4 RAM"]);
  assert.match(disk.text ?? "", /"posts":\{"hukd-4000001":/);
  await start().run(at(125));
  assert.deepEqual(titles(sent), ["Deal: DDR4 RAM"]);
  await start().run(at(3 * 24 * 60));
  assert.doesNotMatch(disk.text ?? "", /"posts"/);
});
