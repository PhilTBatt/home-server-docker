import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import type { JourneySearch, JourneysView } from "../journeys/search.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import type { Timetable } from "../trams/gtfs.js";
import { alertWay, checkKeptMs, createDisruptions, lowReadsText, wayKeptMs, createSentStore, defaultOffice, headsUpSentences, notificationOf, slotNow, type DisruptionDeps, type DisruptionView } from "./disruptions.js";
import { askFeed, createFeed, FeedError, readFeed } from "./feed.js";
import { boardItems, untrusted, type DisruptionItem } from "./items.js";
import { disruptionRoutes, saidByJarvis } from "./routes.js";
import { readDisruptions, type DisruptionSettings } from "./settings.js";
import { timetableReader, tramBoardItems, tramDay, tramDayItems } from "./trams.js";
import { withDisruptionCard, withDisruptionLine } from "./wire.js";

const feedUrl = "https://api1.raildata.org.uk/9999-made-up-disruptions/api/v2/stations/disruptions/incidents";
const settings: DisruptionSettings = { source: "both", url: feedUrl, key: "made-up-key-123456", evening: 19 * 60, morning: 6 * 60 + 30 };
const stations = { from: "TQA", to: "TQC", via: "TQB" };

function at(text: string): Date {
  return new Date(text);
}

function feedReply(disruptions: unknown[], code = "TQB"): unknown {
  return [{ crsCode: code, disruptions }];
}

function oneDisruption(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: "ABC123", summary: "Trains between Testford and Madeup Junction may be cancelled", description: "<p>Longer words</p>", isPlanned: false, isCleared: false, status: "Active", startDateTime: "2026-12-07T05:00:00Z", expiryDateTime: "2026-12-07T23:00:00Z", affectedStation: { crsCode: "TQB" }, ...extra };
}

function fetchWith(answer: (url: string, init: RequestInit) => Response): { fetcher: typeof fetch; calls: { url: string; init: RequestInit }[] } {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return answer(String(input), init ?? {});
  }) as typeof fetch;
  return { fetcher, calls };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function viewOf(options: { from?: string; to?: string; changeAt?: string | null; standIn?: boolean; day?: string } = {}): JourneysView {
  const changeAt = options.changeAt === undefined ? "TQE" : options.changeAt;
  return {
    at: "2026-12-07T06:00:00.000Z",
    day: options.day ?? "2026-12-07",
    mode: "after",
    time: "08:00",
    from: { code: options.from ?? "TQA", name: "Testford" },
    to: { code: options.to ?? "TQC", name: "Madeup Central" },
    via: null,
    changeMinutes: 5,
    options: [
      { departs: "08:04", arrives: "08:51", departsMs: 0, arrivesMs: 0, minutes: 47, changes: changeAt === null ? 0 : 1, legs: [], checks: changeAt === null ? [] : [{ at: { code: changeAt, name: "Pretend Bridge" }, arrives: "08:20", departs: "08:28", minutes: 8, need: 5, ok: true, spare: 3, tight: false, bookedMinutes: 8, bookedOk: true, platforms: { off: null, on: null } }], fastest: true, fewest: true, tight: false, gone: false },
    ],
    searched: { stations: [], reads: 2, most: 6, sampled: 0, stopped: null, note: "Searched" },
    misses: [],
    standIn: options.standIn ?? false,
    credit: "made up",
    left: { minute: 8, hour: 80, day: 800 },
  };
}

function fakeSearch(answer: JourneysView | Error = viewOf(), hourLeft = 80): { search: JourneySearch; asks: { ask: unknown; extra: unknown }[] } {
  const asks: { ask: unknown; extra: unknown }[] = [];
  const search = {
    client: { budget: () => ({ left: { minute: 8, hour: hourLeft, day: 800 }, told: { minute: null, hour: null, day: null, week: null }, holdUntil: null }), reserve: () => 20 },
    gatherer: {},
    changeMinutes: 5,
    async search(ask: unknown, extra: unknown) {
      asks.push({ ask, extra });
      if (answer instanceof Error) throw answer;
      return answer;
    },
    async soon() {
      throw new Error("not used");
    },
    show() {},
    shown: () => null,
    shownAt: () => null,
  } as unknown as JourneySearch;
  return { search, asks };
}

function memoryStore(start: { slots: string[]; said: string[] } | null = { slots: [], said: [] }) {
  const saved: { slots: string[]; said: string[] }[] = [];
  return { saved, store: { load: async () => start, save: async (file: { slots: string[]; said: string[] }) => void saved.push(structuredClone(file)) } };
}

function deps(extra: Partial<DisruptionDeps> = {}): DisruptionDeps & { sent: Notification[]; logs: Record<string, number | string>[] } {
  const sent: Notification[] = [];
  const logs: Record<string, number | string>[] = [];
  return {
    settings: { ...settings, source: "board" },
    stations,
    leaveMinutes: 8 * 60,
    office: () => ({ today: true, tomorrow: true }),
    send: async (notification) => void sent.push(notification),
    log: (facts) => void logs.push(facts),
    sent,
    logs,
    ...extra,
  };
}

const boardWithMessage = { from: "Testford", to: "Madeup Central", departures: [], buses: 0, messages: ["Engineering works are closing the line between Testford and Pretend Bridge\u200b, so trains may be cancelled."] };

test("DISRUPTIONS is off unless on, needs the rail key, and the feed needs its own address and key", () => {
  assert.equal(readDisruptions({}, { trains: true }).settings, null);
  assert.deepEqual(readDisruptions({ DISRUPTIONS: "off" }, { trains: true }), { settings: null, missing: [], notAllowed: [] });
  assert.match(readDisruptions({ DISRUPTIONS: "yes" }, { trains: true }).notAllowed.join(), /DISRUPTIONS \(off or on\)/);
  assert.match(readDisruptions({ DISRUPTIONS: "on" }, { trains: false }).notAllowed.join(), /needs RAIL_DATA_KEY set/);
  assert.deepEqual(readDisruptions({ DISRUPTIONS: "on" }, { trains: true }).settings, { source: "board", url: "", key: "", evening: 19 * 60, morning: 6 * 60 + 30 });
  assert.deepEqual(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_SOURCE: "feed" }, { trains: true }).missing, ["DISRUPTIONS_URL", "DISRUPTIONS_KEY"]);
  assert.match(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_SOURCE: "feed", DISRUPTIONS_URL: "https://example.com/incidents", DISRUPTIONS_KEY: "made-up-key-123456" }, { trains: true }).notAllowed.join(), /DISRUPTIONS_URL/);
  assert.match(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_SOURCE: "feed", DISRUPTIONS_URL: "https://api1.raildata.org.uk/x/stationMessages", DISRUPTIONS_KEY: "made-up-key-123456" }, { trains: true }).notAllowed.join(), /ending in \/incidents/);
  assert.match(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_SOURCE: "feed", DISRUPTIONS_URL: `${feedUrl}?crsCode=TQA`, DISRUPTIONS_KEY: "made-up-key-123456" }, { trains: true }).notAllowed.join(), /DISRUPTIONS_URL/);
  assert.match(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_SOURCE: "feed", DISRUPTIONS_URL: feedUrl, DISRUPTIONS_KEY: "short" }, { trains: true }).notAllowed.join(), /DISRUPTIONS_KEY/);
  assert.equal(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_SOURCE: "both", DISRUPTIONS_URL: feedUrl, DISRUPTIONS_KEY: "made-up-key-123456" }, { trains: true }).settings?.url, feedUrl);
  assert.match(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_KEY: "made-up-key-123456" }, { trains: true }).notAllowed.join(), /only with DISRUPTIONS_SOURCE/);
  assert.match(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_SOURCE: "maybe" }, { trains: true }).notAllowed.join(), /DISRUPTIONS_SOURCE/);
  assert.match(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_EVENING: "09:00" }, { trains: true }).notAllowed.join(), /DISRUPTIONS_EVENING/);
  assert.match(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_MORNING: "12:00" }, { trains: true }).notAllowed.join(), /DISRUPTIONS_MORNING/);
  assert.equal(readDisruptions({ DISRUPTIONS: "on", DISRUPTIONS_EVENING: "20:15", DISRUPTIONS_MORNING: "05:45" }, { trains: true }).settings?.evening, 20 * 60 + 15);
});

test("the source's words are treated as untrusted: tags, entities and hidden characters go, and they're capped", () => {
  assert.equal(untrusted("<b>Line\u202e closed</b>&amp;\u200b more\u0007"), "Line closed & more");
  assert.equal([...untrusted("x".repeat(500))].length, 160);
  assert.equal(untrusted(42), "");
});

test("the feed's reply is read strictly: a wrong type refuses it all, cleared ones are dropped and stations are merged", () => {
  const items = readFeed([...(feedReply([oneDisruption(), oneDisruption({ id: "GONE", isCleared: true }), oneDisruption({ id: "BUS1", isPlanned: true, summary: "Engineering works", transportModes: ["BUS"], affectedStation: [{ crsCode: "TQD" }] })]) as unknown[]), { crsCode: "TQA", disruptions: [oneDisruption()] }]);
  assert.equal(items.length, 2);
  const unplanned = items.find((one) => one.id === "fABC123");
  assert.deepEqual(unplanned?.stations, ["TQB", "TQA"]);
  assert.equal(unplanned?.kind, "unplanned");
  const planned = items.find((one) => one.id === "fBUS1");
  assert.equal(planned?.kind, "planned");
  assert.equal(planned?.bus, true);
  assert.deepEqual(planned?.stations, ["TQB", "TQD"]);
  assert.throws(() => readFeed(feedReply([oneDisruption({ isPlanned: "yes" })])), FeedError);
  assert.throws(() => readFeed(feedReply([oneDisruption({ summary: 7 })])), FeedError);
  assert.throws(() => readFeed({ crsCode: "TQA" }), FeedError);
  assert.throws(() => readFeed([{ crsCode: "toolong", disruptions: [] }]), FeedError);
  assert.equal(readFeed(feedReply([oneDisruption({ status: "Cleared" })])).length, 0);
  assert.equal(readFeed(feedReply([oneDisruption({ id: "has spaces" })]))[0].id.startsWith("f"), true);
});

test("the feed is asked with the key in x-apikey only, never following a redirect, and its errors never carry the key", async () => {
  const { fetcher, calls } = fetchWith(() => json(feedReply([oneDisruption()])));
  const items = await askFeed(settings, ["TQA", "TQB"], fetcher);
  assert.equal(items.length, 1);
  assert.equal(calls[0].url, `${feedUrl}?crsCode=TQA,TQB`);
  assert.equal(calls[0].url.includes(settings.key), false);
  assert.equal((calls[0].init.headers as Record<string, string>)["x-apikey"], settings.key);
  assert.equal(calls[0].init.redirect, "error");
  const refused = fetchWith(() => new Response("no", { status: 401 }));
  await assert.rejects(askFeed(settings, ["TQA"], refused.fetcher), (error: Error) => error instanceof FeedError && error.problem === "refused" && !error.message.includes(settings.key));
  const big = fetchWith(() => new Response("[]", { status: 200, headers: { "content-length": "2000000" } }));
  await assert.rejects(askFeed(settings, ["TQA"], big.fetcher), /over 1 MB/);
  const empty = fetchWith(() => new Response(null, { status: 204 }));
  assert.deepEqual(await askFeed(settings, ["TQA"], empty.fetcher), []);
  await assert.rejects(askFeed(settings, ["tqa"], empty.fetcher), /three-letter/);
  await assert.rejects(askFeed(settings, Array.from({ length: 11 }, () => "TQA"), empty.fetcher), /1 to 10/);
});

test("the feed is shared and kept five minutes, held after a 429 and stopped by the hub's own limit", async () => {
  let clock = 1_000_000;
  const { fetcher, calls } = fetchWith(() => json(feedReply([oneDisruption()])));
  const feed = createFeed(settings, { fetcher, now: () => clock });
  await Promise.all([feed.read(["TQB", "TQA"]), feed.read(["TQA", "TQB"])]);
  assert.equal(calls.length, 1);
  clock += 4 * 60_000;
  await feed.read(["TQA", "TQB"]);
  assert.equal(calls.length, 1);
  clock += 2 * 60_000;
  await feed.read(["TQA", "TQB"]);
  assert.equal(calls.length, 2);
  for (let i = 0; i < 40; i += 1) {
    clock += 6 * 60_000 / 4;
    await feed.read([["TQA", "TQB", "TQC", "TQD"][i % 4]]).catch(() => undefined);
  }
  const asked = feed.asked();
  assert.ok(asked.hour <= 30, `asked ${asked.hour} in an hour`);
  const limited = fetchWith(() => new Response("slow", { status: 429 }));
  let later = 5_000_000;
  const held = createFeed(settings, { fetcher: limited.fetcher, now: () => later });
  await assert.rejects(held.read(["TQA"]), /slow down/);
  later += 2 * 60_000;
  await assert.rejects(held.read(["TQB"]), /asked the hub to wait/);
  assert.equal(limited.calls.length, 1);
});

test("board messages count only when they read like disruption, and buses on the board mean rail replacement", () => {
  const now = at("2026-12-07T06:30:00Z");
  const items = boardItems({ ...boardWithMessage, messages: [...boardWithMessage.messages, "Welcome to the station, the cafe is open"] }, ["TQA"], now);
  assert.equal(items.length, 1);
  assert.equal(items[0].summary.includes("\u200b"), false);
  assert.equal(items[0].bus, false);
  const buses = boardItems({ ...boardWithMessage, messages: [], buses: 2 }, ["TQA"], now);
  assert.equal(buses[0].bus, true);
  assert.equal(boardItems({ from: "x", via: "y", to: "z", walk: 5, journeys: [{ bus: true }], messages: [] }, ["TQA"], now)[0].bus, true);
  assert.deepEqual(boardItems("nonsense", ["TQA"], now), []);
});

function timetableWith(days: Record<string, number>): Timetable {
  const services: Timetable["services"] = {};
  const trams: [string, number, string][] = [];
  for (const [day, count] of Object.entries(days)) {
    const compact = day.replaceAll("-", "");
    services[`s${compact}`] = { days: "0000000", start: "20261101", end: "20261231", plus: [compact], minus: [] };
    for (let i = 0; i < count; i += 1) trams.push([`s${compact}`, 360 + i * 12, "Made Up Terminus"]);
  }
  services.last = { days: "1111111", start: "20261101", end: "20261231", plus: [], minus: ["20261101"] };
  return { version: 1, built: "2026-12-01T00:00:00.000Z", services, out: { from: "Pretend Stop", to: "Another Stop", found: { from: 3, to: 3 }, trams }, home: null, stops: [], trips: trams.length };
}

test("the tram timetable shows a planned closure or far fewer trams against the same weekday in other weeks", () => {
  const closed = timetableWith({ "2026-12-07": 0, "2026-12-14": 40, "2026-12-21": 40 });
  const day = tramDay(closed, closed.out as never, "2026-12-07");
  assert.deepEqual(day, { day: "2026-12-07", count: 0, usual: 40 });
  const items = tramDayItems(day, "Monday");
  assert.equal(items[0].kind, "closure");
  assert.equal(items[0].mode, "tram");
  const fewer = timetableWith({ "2026-12-07": 10, "2026-12-14": 40 });
  assert.equal(tramDayItems(tramDay(fewer, fewer.out as never, "2026-12-07"), "Monday")[0].kind, "fewer");
  const usual = timetableWith({ "2026-12-07": 38, "2026-12-14": 40 });
  assert.deepEqual(tramDayItems(tramDay(usual, usual.out as never, "2026-12-07"), "Monday"), []);
  assert.equal(tramDay(usual, usual.out as never, "2027-02-01"), null);
  assert.equal(tramDay(usual, usual.out as never, "2026-11-20"), null);
  const quiet = timetableWith({ "2026-12-07": 0, "2026-12-14": 2 });
  assert.deepEqual(tramDayItems(tramDay(quiet, quiet.out as never, "2026-12-07"), "Monday"), []);
});

test("the live tram message counts only from the live board and only when it reads like disruption", () => {
  const live = { at: "x", change: 8, out: { from: "a", to: "b", trams: [], message: "No trams between Pretend Stop and Another Stop due to improvement works", updated: null, stale: false }, home: { from: "b", to: "a", trams: [], message: null, updated: null, stale: false } };
  assert.equal(tramBoardItems(live, at("2026-12-07T06:30:00Z")).length, 1);
  assert.deepEqual(tramBoardItems({ ...live, scheduled: true }, at("2026-12-07T06:30:00Z")), []);
  assert.deepEqual(tramBoardItems({ ...live, out: { ...live.out, message: "Welcome to the tram network" } }, at("2026-12-07T06:30:00Z")), []);
});

test("the timetable is read from the tram module's own file, strictly", async () => {
  const dir = await mkdtemp(join(tmpdir(), "disruptions-"));
  assert.equal(await timetableReader(dir)(), null);
  await mkdir(join(dir, "tram-timetable"), { recursive: true });
  await writeFile(join(dir, "tram-timetable", "timetable.json"), JSON.stringify(timetableWith({ "2026-12-07": 3 })));
  assert.equal((await timetableReader(dir)())?.version, 1);
  await writeFile(join(dir, "tram-timetable", "timetable.json"), "{\"version\":2}");
  assert.equal(await timetableReader(dir)(), null);
});

test("the slot is the evening before an office day and the office morning, within two hours of its time", () => {
  const office = { today: true, tomorrow: true };
  assert.deepEqual(slotNow(at("2026-12-07T06:31:00Z"), settings, office), { slot: "morning", when: "today" });
  assert.equal(slotNow(at("2026-12-07T06:29:00Z"), settings, office), null);
  assert.equal(slotNow(at("2026-12-07T08:31:00Z"), settings, office), null);
  assert.deepEqual(slotNow(at("2026-12-07T19:00:00Z"), settings, office), { slot: "evening", when: "tomorrow" });
  assert.equal(slotNow(at("2026-12-07T19:00:00Z"), settings, { today: true, tomorrow: false }), null);
  assert.equal(slotNow(at("2026-12-07T06:40:00Z"), settings, { today: false, tomorrow: true }), null);
  assert.deepEqual(slotNow(at("2026-06-08T18:10:00Z"), settings, office), { slot: "evening", when: "tomorrow" });
  assert.deepEqual(defaultOffice(at("2026-12-06T12:00:00Z")), { today: false, tomorrow: true });
  assert.deepEqual(defaultOffice(at("2026-12-11T12:00:00Z")), { today: true, tomorrow: false });
  assert.deepEqual(defaultOffice(at("2026-12-12T12:00:00Z")), { today: false, tomorrow: false });
  assert.deepEqual([defaultOffice(at("2026-12-27T12:00:00Z")), defaultOffice(at("2026-12-28T12:00:00Z")), defaultOffice(at("2026-12-31T12:00:00Z"))], [{ today: false, tomorrow: false }, { today: false, tomorrow: true }, { today: true, tomorrow: false }], "bank holidays aren't working days");
});

test("the evening before an office day it warns once on the phone, with fixed words in the title and nothing on a home day", async () => {
  const { store, saved } = memoryStore();
  const made = deps({ board: async () => boardWithMessage, store });
  const watch = createDisruptions(made);
  assert.equal(await watch.tick(at("2026-12-07T19:05:00Z")), "evening");
  assert.equal(made.sent.length, 1);
  assert.equal(made.sent[0].title, "Train disruption now, check tomorrow");
  assert.equal(made.sent[0].urgent, undefined);
  assert.equal(made.sent[0].sequence, "disruption-20261208-evening");
  assert.match(made.sent[0].message, /Board message: Engineering works/);
  assert.equal(made.sent[0].message.includes("\u200b"), false);
  assert.deepEqual(saved.at(-1)?.slots, ["2026-12-08-evening"]);
  assert.equal(await watch.tick(at("2026-12-07T19:06:00Z")), null);
  assert.equal(made.sent.length, 1);
  const again = createDisruptions({ ...made, store: memoryStore({ slots: ["2026-12-08-evening"], said: [] }).store });
  assert.equal(await again.tick(at("2026-12-07T19:30:00Z")), null);
  const home = deps({ board: async () => boardWithMessage, office: () => ({ today: false, tomorrow: false }) });
  assert.equal(await createDisruptions(home).tick(at("2026-12-07T19:05:00Z")), null);
  assert.equal(home.sent.length, 0);
  const away = deps({ board: async () => boardWithMessage, mode: () => "away" });
  assert.equal(await createDisruptions(away).tick(at("2026-12-07T19:05:00Z")), null);
  for (const facts of made.logs) for (const value of Object.values(facts)) assert.equal(typeof value === "string" && /engineering|testford|pretend/i.test(value), false);
});

test("a clear evening sends nothing but is noted, a failed one tries again in ten minutes, and an unreadable file sends nothing", async () => {
  const clear = deps({ board: async () => ({ ...boardWithMessage, messages: [] }), store: memoryStore().store });
  const watch = createDisruptions(clear);
  assert.equal(await watch.tick(at("2026-12-07T19:05:00Z")), "evening");
  assert.equal(clear.sent.length, 0);
  let calls = 0;
  const failing = deps({ board: async () => {
    calls += 1;
    if (calls === 1) throw new Error("down");
    return boardWithMessage;
  } });
  const flaky = createDisruptions(failing);
  assert.equal(await flaky.tick(at("2026-12-07T19:05:00Z")), null);
  assert.equal(await flaky.tick(at("2026-12-07T19:10:00Z")), null);
  assert.equal(calls, 1);
  assert.equal(await flaky.tick(at("2026-12-07T19:16:00Z")), "evening");
  assert.equal(failing.sent.length, 1);
  const broken = deps({ board: async () => boardWithMessage, store: memoryStore(null).store });
  assert.equal(await createDisruptions(broken).tick(at("2026-12-07T19:05:00Z")), null);
  assert.equal(broken.sent.length, 0);
});

test("tram news goes out at once when the trains couldn't be read, and the trains are tried again without telling the trams twice", async () => {
  const closed = timetableWith({ "2026-12-08": 0, "2026-12-15": 40, "2026-12-22": 40 });
  let down = true;
  const made = deps({
    board: async () => {
      if (down) throw new Error("down");
      return boardWithMessage;
    },
    timetable: async () => closed,
    store: memoryStore().store,
  });
  const watch = createDisruptions(made);
  assert.equal(await watch.tick(at("2026-12-07T19:05:00Z")), null);
  assert.deepEqual([made.sent.length, /trams/i.test(made.sent[0].message)], [1, true]);
  assert.equal(await watch.tick(at("2026-12-07T19:16:00Z")), null);
  assert.equal(made.sent.length, 1, "the same trams aren't told again");
  assert.deepEqual((await watch.check("tomorrow", at("2026-12-07T19:17:00Z"))).warned, ["2026-12-08-evening"], "and it knows it has told him");
  assert.equal(watch.card(at("2026-12-08T07:00:00Z"), false)?.title, "Trams today");
  down = false;
  assert.equal(await watch.tick(at("2026-12-07T19:27:00Z")), "evening");
  assert.equal(made.sent.length, 2);
});

test("the sent file is kept with mode 600 in a 700 folder and read strictly", async () => {
  const dir = await mkdtemp(join(tmpdir(), "disruptions-"));
  const store = createSentStore(dir);
  assert.deepEqual(await store.load(), { slots: [], said: [] });
  await store.save({ slots: ["2026-12-08-evening"], said: [] });
  assert.equal((await stat(join(dir, "disruptions", "sent.json"))).mode & 0o777, 0o600);
  assert.equal((await stat(join(dir, "disruptions"))).mode & 0o777, 0o700);
  assert.deepEqual(await store.load(), { slots: ["2026-12-08-evening"], said: [] });
  await writeFile(join(dir, "disruptions", "sent.json"), JSON.stringify({ slots: ["words"], said: [] }));
  assert.equal(await store.load(), null);
  assert.match(await readFile(join(dir, "disruptions", "sent.json"), "utf8"), /words/);
});

test("the way round avoids the stations the feed names, with 214's search, and says rail replacement bus when the source does", async () => {
  const feedItems: DisruptionItem[] = [{ id: "f1", mode: "train", source: "feed", kind: "planned", summary: "Engineering works at Pretend Bridge", stations: ["TQB", "TQA"], startsAt: "2026-12-08T00:00:00.000Z", endsAt: "2026-12-09T00:00:00.000Z", bus: false }];
  const feed = { read: async () => feedItems, asked: () => ({ hour: 0, day: 0 }) };
  const { search, asks } = fakeSearch();
  const made = deps({ settings, feed, search, store: memoryStore().store });
  const view = await createDisruptions(made).check("tomorrow", at("2026-12-07T19:05:00Z"));
  assert.equal(view.way?.state, "found");
  assert.equal(view.way?.text, "Way round: the 08:04, changing at Pretend Bridge, in at 08:51.");
  assert.deepEqual(asks[0].extra, { avoidStations: ["TQB"] });
  assert.deepEqual((asks[0].ask as Record<string, unknown>).after, "08:00");
  assert.equal((asks[0].ask as Record<string, unknown>).day, "2026-12-08");
  const bus = deps({ settings, feed: { read: async () => [{ ...feedItems[0], stations: ["TQA"], bus: true }], asked: () => ({ hour: 0, day: 0 }) }, search });
  const busView = await createDisruptions(bus).check("tomorrow", at("2026-12-07T19:05:00Z"));
  assert.equal(busView.way?.state, "bus");
  assert.match(busView.way?.text ?? "", /Rail replacement bus/);
  const none = deps({ settings, feed: { read: async () => [{ ...feedItems[0], stations: ["TQA", "TQC"] }], asked: () => ({ hour: 0, day: 0 }) }, search });
  const ends = (await createDisruptions(none).check("tomorrow", at("2026-12-07T19:05:00Z"))).way;
  assert.deepEqual([ends?.state, asks.length], ["unsearched", 1], "his own stations can't be avoided, and it says so rather than that there's no way round");
  const off = deps({ settings, feed, search: undefined });
  assert.equal((await createDisruptions(off).check("tomorrow", at("2026-12-07T19:05:00Z"))).way?.state, "off");
  const failing = deps({ settings, feed, search: fakeSearch(new Error("limit")).search });
  assert.equal((await createDisruptions(failing).check("tomorrow", at("2026-12-07T19:05:00Z"))).way?.state, "failed");
  const outside = deps({ settings, feed: { read: async () => [{ ...feedItems[0], startsAt: "2026-12-20T00:00:00.000Z", endsAt: null }], asked: () => ({ hour: 0, day: 0 }) }, search });
  assert.equal((await createDisruptions(outside).check("tomorrow", at("2026-12-07T19:05:00Z"))).items.length, 0);
});

test("Jarvis's heads-up waits for the warning, says only the hub's own words, is held in guest, bedtime and away, and is said once", async () => {
  let mode = "normal";
  const made = deps({ board: async () => boardWithMessage, mode: () => mode, store: memoryStore().store });
  const watch = createDisruptions(made);
  assert.equal(watch.headsUp(at("2026-12-07T19:00:00Z")), null);
  await watch.tick(at("2026-12-07T19:05:00Z"));
  const due = watch.headsUp(at("2026-12-07T19:06:00Z"));
  assert.equal(due?.key, "2026-12-08-evening");
  assert.equal(due?.sentences.join(" ").includes("Testford"), false);
  assert.match(due?.sentences[0] ?? "", /^Heads up: the departure board has train disruption now, so check again before you go tomorrow\.$/);
  for (const held of ["guest", "bedtime", "away"]) {
    mode = held;
    assert.equal(watch.headsUp(at("2026-12-07T19:06:00Z")), null);
  }
  mode = "normal";
  assert.equal(watch.headsUp(at("2026-12-07T23:06:00Z")), null);
  assert.equal(await watch.said("2026-12-09-evening"), false);
  assert.equal(await watch.said("2026-12-08-evening"), true);
  assert.equal(watch.headsUp(at("2026-12-07T19:07:00Z")), null);
});

test("an evening heads-up said after midnight says today, since the journey is that day by then", async () => {
  const late = { ...settings, evening: 23 * 60 };
  const feedItems: DisruptionItem[] = [{ id: "f1", mode: "train", source: "feed", kind: "planned", summary: "Engineering works", stations: [], startsAt: null, endsAt: null, bus: false }];
  const feed = createDisruptions(deps({ settings: late, feed: { read: async () => feedItems, asked: () => ({ hour: 0, day: 0 }) }, store: memoryStore().store }));
  await feed.tick(at("2026-12-07T23:05:00Z"));
  const first = (watch: typeof feed, time: string) => watch.headsUp(at(time))?.sentences[0];
  assert.equal(first(feed, "2026-12-07T23:59:59Z"), "Heads up: there's planned engineering work on your journey tomorrow.");
  assert.equal(first(feed, "2026-12-08T00:01:00Z"), "Heads up: there's planned engineering work on your journey today.");
  const board = createDisruptions(deps({ settings: { ...late, source: "board" }, board: async () => boardWithMessage, store: memoryStore().store }));
  await board.tick(at("2026-12-07T23:05:00Z"));
  assert.equal(first(board, "2026-12-08T00:01:00Z"), "Heads up: the departure board has train disruption now, so check again before you go today.");
});

test("the wall's card shows only on a day it warned, never in guest mode, and carries the hub's words and a capped summary", async () => {
  const made = deps({ board: async () => ({ ...boardWithMessage, messages: [`Engineering works ${"x".repeat(300)}`] }), store: memoryStore().store });
  const watch = createDisruptions(made);
  assert.equal(watch.card(at("2026-12-07T06:40:00Z"), false), null);
  await watch.tick(at("2026-12-07T06:35:00Z"));
  const card = watch.card(at("2026-12-07T06:40:00Z"), false);
  assert.equal(card?.title, "Disruption today");
  assert.equal(card?.kind, "Board message");
  assert.equal([...(card?.summary ?? "")].length, 120);
  assert.equal(watch.card(at("2026-12-07T06:40:00Z"), true), null);
  const picture = withDisruptionCard(async () => ({ mode: "normal", morning: { phase: "speaking" } }), () => watch, () => at("2026-12-07T06:40:00Z"));
  assert.equal((await picture()).disruption === undefined, false);
  const daytime = withDisruptionCard(async () => ({ mode: "normal", morning: null }), () => watch, () => at("2026-12-07T06:40:00Z"));
  assert.equal((await daytime()).disruption, undefined);
  const guest = withDisruptionCard(async () => ({ mode: "guest", morning: { phase: "speaking" } }), () => watch, () => at("2026-12-07T06:40:00Z"));
  assert.equal((await guest()).disruption, undefined);
});

test("a journey looked up while the departure board can't be read doesn't take the morning's card down", async () => {
  let down = false;
  const watch = createDisruptions(deps({ settings: { ...settings, source: "board" }, board: async () => (down ? Promise.reject(new Error("down")) : boardWithMessage), store: memoryStore().store }));
  assert.equal(await watch.tick(at("2026-12-08T06:35:00Z")), "morning");
  down = true;
  assert.equal((await watch.forJourney({ ...viewOf({ day: "2026-12-08", changeAt: null }), at: "2026-12-08T07:30:00.000Z" })).state, "failed");
  assert.equal(watch.card(at("2026-12-08T07:31:00Z"), false)?.kind, "Board message");
});

test("the morning's card never shows what the departure board said the evening before", async () => {
  const board = createDisruptions(deps({ settings: { ...settings, source: "board" }, board: async () => boardWithMessage, store: memoryStore().store }));
  assert.equal(await board.tick(at("2026-12-07T19:05:00Z")), "evening");
  assert.equal(board.card(at("2026-12-08T06:20:00Z"), false), null);
  assert.equal(await board.tick(at("2026-12-08T06:35:00Z")), "morning");
  assert.equal(board.card(at("2026-12-08T06:40:00Z"), false)?.kind, "Board message");
  const closed = timetableWith({ "2026-12-08": 0, "2026-12-15": 40, "2026-12-22": 40 });
  const trams = createDisruptions(deps({ settings: { ...settings, source: "board" }, board: async () => ({ ...boardWithMessage, buses: 1 }), timetable: async () => closed, store: memoryStore().store }));
  await trams.tick(at("2026-12-07T19:05:00Z"));
  const card = trams.card(at("2026-12-08T06:20:00Z"), false);
  assert.deepEqual([card?.title, card?.way, card?.more], ["Trams today", "", 0]);
});

test("with the board alone, a journey today is checked against the board as it is now, and one tomorrow is never called clear by tonight's", async () => {
  let messages: string[] = [];
  let reads = 0;
  const watch = createDisruptions(deps({ settings: { ...settings, source: "board" }, board: async () => {
    reads += 1;
    return { ...boardWithMessage, messages };
  }, store: memoryStore().store }));
  const asked = async (time: string) => (await watch.forJourney({ ...viewOf({ day: "2026-12-08", changeAt: null }), at: time })).state;
  await watch.tick(at("2026-12-07T19:05:00Z"));
  assert.equal(await asked("2026-12-07T19:06:00.000Z"), "unchecked");
  assert.equal(await asked("2026-12-08T06:00:00.000Z"), "clear");
  messages = boardWithMessage.messages;
  const before = reads;
  assert.equal(await asked("2026-12-08T06:04:00.000Z"), "clear");
  assert.equal(reads, before, "a check is kept five minutes");
  assert.equal(await asked("2026-12-08T17:30:00.000Z"), "warn");
});

test("a looked-up journey gets a disruption line for its own stations", async () => {
  const feedItems: DisruptionItem[] = [{ id: "f1", mode: "train", source: "feed", kind: "unplanned", summary: "Signal fault at Pretend Bridge", stations: ["TQE"], startsAt: null, endsAt: null, bus: true }];
  let asked: string[] = [];
  const feed = { read: async (codes: string[]) => {
    asked = codes;
    return feedItems;
  }, asked: () => ({ hour: 0, day: 0 }) };
  const watch = createDisruptions(deps({ settings, feed }));
  const line = await watch.forJourney(viewOf());
  assert.equal(line.state, "warn");
  assert.match(line.line, /^Disruption: Signal fault at Pretend Bridge Rail replacement buses are mentioned\.$/);
  assert.deepEqual(asked, ["TQA", "TQC", "TQE"]);
  assert.equal((await createDisruptions(deps({ settings, feed: { read: async () => [], asked: () => ({ hour: 0, day: 0 }) } })).forJourney(viewOf())).state, "clear");
  assert.equal((await createDisruptions(deps({ settings, feed: { read: async () => Promise.reject(new Error("x")), asked: () => ({ hour: 0, day: 0 }) } })).forJourney(viewOf())).state, "failed");
  assert.equal((await watch.forJourney(viewOf({ standIn: true }))).state, "unchecked");
  const boardOnly = createDisruptions(deps({ board: async () => boardWithMessage }));
  assert.equal((await boardOnly.forJourney(viewOf())).state, "unchecked");
  await boardOnly.check("today", at("2026-12-07T06:35:00Z"));
  assert.equal((await boardOnly.forJourney(viewOf())).state, "warn");
  assert.equal((await boardOnly.forJourney(viewOf({ from: "TQX", to: "TQY", changeAt: null }))).state, "unchecked", "only his own commute's stations were looked at");
  const { search } = fakeSearch();
  const wrapped = withDisruptionLine(search, () => watch);
  const shown = (await wrapped.search({ from: "TQA", to: "TQC", day: "2026-12-07", after: "08:00", by: null, change: null, via: null })) as JourneysView & { disruption?: { state: string } };
  assert.equal(shown.disruption?.state, "warn");
  const quiet = (await wrapped.search({ from: "TQA", to: "TQC", day: "2026-12-07", after: "08:00", by: null, change: null, via: null }, { avoidStations: ["TQB"] })) as JourneysView & { disruption?: unknown };
  assert.equal(quiet.disruption, undefined);
  const unwrapped = (await withDisruptionLine(search, () => undefined).search({ from: "TQA", to: "TQC", day: "2026-12-07", after: "08:00", by: null, change: null, via: null })) as JourneysView & { disruption?: unknown };
  assert.equal(unwrapped.disruption, undefined);
});

test("both sources can be compared: each item says where it came from", async () => {
  const feed = { read: async () => [{ id: "f1", mode: "train" as const, source: "feed" as const, kind: "planned" as const, summary: "Engineering works", stations: ["TQB"], startsAt: null, endsAt: null, bus: false }], asked: () => ({ hour: 0, day: 0 }) };
  const view = await createDisruptions(deps({ settings, feed, board: async () => boardWithMessage })).check("today", at("2026-12-07T06:35:00Z"));
  assert.deepEqual(view.items.map((item) => item.source).sort(), ["board", "feed"]);
  assert.equal(view.sources.board, "ok");
  assert.equal(view.sources.feed, "ok");
  const boardOnly = await createDisruptions(deps({ feed, board: async () => boardWithMessage })).check("today", at("2026-12-07T06:35:00Z"));
  assert.deepEqual(boardOnly.items.map((item) => item.source), ["board"]);
  assert.equal(boardOnly.sources.feed, "off");
});

test("the heads-up sentences and phone message use fixed words and name the way round", () => {
  const view: DisruptionView = { at: "x", day: "2026-12-08", when: "tomorrow", office: true, items: [{ id: "f1", mode: "train", source: "feed", kind: "planned", summary: "Line closed", stations: [], startsAt: null, endsAt: null, bus: false }, { id: "t1", mode: "tram", source: "timetable", kind: "closure", summary: "No trams", stations: [], startsAt: null, endsAt: null, bus: false }, { id: "f2", mode: "train", source: "feed", kind: "unplanned", summary: "Third", stations: [], startsAt: null, endsAt: null, bus: false }], way: { state: "found", text: "Way round: the 08:04, direct, in at 08:51.", departs: "08:04", arrives: "08:51", via: null, avoided: [] }, sources: { board: "off", feed: "ok", timetable: "ok", trams: "off" }, warned: [], credit: [], unverified: [] };
  assert.deepEqual(headsUpSentences(view, "evening"), ["Heads up: there's planned engineering work and disruption and a change to your trams on your journey tomorrow.", "Way round: the 08:04, direct, in at 08:51.", "The details are on your phone."]);
  const note = notificationOf(view, "morning");
  assert.equal(note.click, appLinks.travel);
  assert.equal(note.title, "Disruption this morning");
  assert.equal(note.message, "Engineering works: Line closed\nNo trams timetabled: No trams\nAnd 1 more: ask the hub for the rest.\nWay round: the 08:04, direct, in at 08:51. Details on the hub.");
});

test("Jarvis asking for the heads-up every minute isn't logged, on or off", async () => {
  const logged: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logged.push(line) } } });
  app.register(disruptionRoutes, { prefix: "/disruptions" });
  assert.equal((await app.inject({ url: "/disruptions/heads-up" })).statusCode, 404);
  assert.deepEqual(logged, []);
  assert.equal((await app.inject({ url: "/disruptions" })).statusCode, 404);
  assert.ok(logged.length > 0, "another read of it still is");
  await app.close();
});

test("the routes are 404s while off, check the day, and take only the waiting heads-up's key", async () => {
  const off = Fastify();
  off.decorateRequest("caller", "none");
  off.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  await off.register(disruptionRoutes, { prefix: "/disruptions" });
  assert.equal((await off.inject({ url: "/disruptions" })).statusCode, 404);
  assert.equal((await off.inject({ url: "/disruptions/heads-up" })).statusCode, 404);
  const made = deps({ board: async () => boardWithMessage, store: memoryStore().store });
  const watch = createDisruptions(made);
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  let clock = at("2026-12-07T19:05:00Z");
  await app.register(disruptionRoutes, { prefix: "/disruptions", disruptions: watch, now: () => clock });
  assert.equal((await app.inject({ url: "/disruptions?day=yesterday" })).statusCode, 400);
  const view = (await app.inject({ url: "/disruptions?day=tomorrow" })).json();
  assert.equal(view.day, "2026-12-08");
  assert.equal(view.items.length, 1);
  assert.equal((await app.inject({ url: "/disruptions/heads-up" })).json().due, null);
  await watch.tick(clock);
  clock = at("2026-12-07T19:06:00Z");
  const due = (await app.inject({ url: "/disruptions/heads-up" })).json().due;
  assert.equal(due.key, "2026-12-08-evening");
  assert.equal((await app.inject({ method: "POST", url: "/disruptions/heads-up/said", payload: { key: due.key, more: 1 } })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/disruptions/heads-up/said", payload: { key: "2026-12-01-evening" } })).statusCode, 409);
  assert.equal((await app.inject({ method: "POST", url: "/disruptions/heads-up/said", payload: { key: due.key } })).statusCode, 200);
  assert.equal((await app.inject({ url: "/disruptions/heads-up" })).json().due, null);
});

test("a check is kept five minutes and a way round thirty, so asking again soon costs no reads; at the shared reserve the way round isn't searched", async () => {
  assert.deepEqual([checkKeptMs, wayKeptMs], [300_000, 1_800_000]);
  const feedItems: DisruptionItem[] = [{ id: "f1", mode: "train", source: "feed", kind: "planned", summary: "Engineering works at Pretend Bridge", stations: ["TQB"], startsAt: "2026-12-08T00:00:00.000Z", endsAt: "2026-12-09T00:00:00.000Z", bus: false }];
  let feedReads = 0;
  const feed = { read: async () => (feedReads += 1, feedItems), asked: () => ({ hour: 0, day: 0 }) };
  const { search, asks } = fakeSearch();
  const disruptions = createDisruptions(deps({ settings, feed, search }));
  const first = await disruptions.check("tomorrow", at("2026-12-07T19:05:00Z"));
  assert.equal(first.way?.state, "found");
  const again = await disruptions.check("tomorrow", at("2026-12-07T19:09:59Z"));
  assert.deepEqual([feedReads, asks.length, again.way?.text], [1, 1, first.way?.text], "within five minutes nothing is asked again");
  await disruptions.check("tomorrow", at("2026-12-07T19:10:00Z"));
  assert.deepEqual([feedReads, asks.length], [2, 1], "after five minutes the sources are checked again, but the way round is kept");
  await disruptions.check("tomorrow", at("2026-12-07T19:35:00Z"));
  assert.deepEqual([feedReads, asks.length], [3, 2], "after thirty minutes the way round is searched again");
  const low = fakeSearch(viewOf(), 20);
  const held = await createDisruptions(deps({ settings, feed, search: low.search })).check("tomorrow", at("2026-12-07T19:05:00Z"));
  assert.deepEqual([held.way?.state, held.way?.text, low.asks.length], ["failed", lowReadsText, 0]);
});

test("a way round search that the minute's limit cut short says it couldn't search, not that there's no way, and is tried again", async () => {
  const feedItems: DisruptionItem[] = [{ id: "f1", mode: "train", source: "feed", kind: "unplanned", summary: "Signal fault at Pretend Bridge", stations: ["TQB"], startsAt: null, endsAt: null, bus: false }];
  const cut = viewOf();
  const whole = cut.options;
  cut.options = [];
  cut.searched = { ...cut.searched, stopped: "limit" };
  const { search, asks } = fakeSearch(cut);
  const watch = createDisruptions(deps({ settings, feed: { read: async () => feedItems, asked: () => ({ hour: 0, day: 0 }) }, search }));
  const first = await watch.check("tomorrow", at("2026-12-07T19:05:00Z"));
  assert.deepEqual([first.way?.state, first.way?.text], ["failed", "Couldn't search for a way round just now."]);
  cut.options = whole;
  cut.searched = { ...cut.searched, stopped: null };
  assert.equal((await watch.check("tomorrow", at("2026-12-07T19:11:00Z"))).way?.state, "found");
  assert.equal(asks.length, 2);
});

test("a way round that has left is never given again: today's is searched afresh, and the wall and Jarvis leave it out", async () => {
  const feedItems: DisruptionItem[] = [{ id: "f1", mode: "train", source: "feed", kind: "unplanned", summary: "Signal fault at Pretend Bridge", stations: ["TQB"], startsAt: null, endsAt: null, bus: false }];
  const answer = viewOf();
  const { search, asks } = fakeSearch(answer);
  const made = deps({ settings: { ...settings, morning: 7 * 60 + 55 }, feed: { read: async () => feedItems, asked: () => ({ hour: 0, day: 0 }) }, search, store: memoryStore().store });
  const watch = createDisruptions(made);
  assert.equal(await watch.tick(at("2026-12-07T07:55:00Z")), "morning");
  assert.match(watch.card(at("2026-12-07T08:04:30Z"), false)?.way ?? "", /the 08:04/);
  assert.match(watch.headsUp(at("2026-12-07T08:04:30Z"))?.sentences.join(" ") ?? "", /the 08:04/);
  assert.equal((await watch.check("today", at("2026-12-07T08:04:00Z"))).way?.departs, "08:04");
  assert.equal(asks.length, 1);
  assert.equal(watch.card(at("2026-12-07T08:05:00Z"), false)?.way, "");
  assert.deepEqual(watch.headsUp(at("2026-12-07T08:05:00Z"))?.sentences, ["Heads up: there's disruption on your journey this morning.", "The details are on your phone."]);
  answer.options[0] = { ...answer.options[0], departs: "08:34", arrives: "09:21" };
  assert.equal((await watch.check("today", at("2026-12-07T08:05:00Z"))).way?.departs, "08:34", "even inside the five minutes a check is kept");
  assert.equal(asks.length, 2);
  assert.equal((await watch.check("today", at("2026-12-07T08:20:00Z"))).way?.departs, "08:34");
  assert.equal(asks.length, 2, "one still to leave is kept");
  const buses = createDisruptions({ ...made, feed: { read: async () => [{ ...feedItems[0], bus: true }], asked: () => ({ hour: 0, day: 0 }) }, store: memoryStore().store });
  await buses.tick(at("2026-12-07T07:55:00Z"));
  assert.equal(buses.card(at("2026-12-07T08:40:00Z"), false)?.way, "Rail replacement bus: the railway says buses replace some trains.");
});

test("the phone alert through ntfy.sh names the way round's times only, never the change station; the phone, wall and Jarvis keep the name", async () => {
  const feedItems: DisruptionItem[] = [{ id: "f1", mode: "train", source: "feed", kind: "planned", summary: "Engineering works", stations: ["TQB"], startsAt: "2026-12-08T00:00:00.000Z", endsAt: "2026-12-09T00:00:00.000Z", bus: false }];
  const view = await createDisruptions(deps({ settings, feed: { read: async () => feedItems, asked: () => ({ hour: 0, day: 0 }) }, search: fakeSearch().search })).check("tomorrow", at("2026-12-07T19:05:00Z"));
  assert.match(view.way?.text ?? "", /Pretend Bridge/);
  const note = notificationOf(view, "evening");
  assert.ok(!note.message.includes("Pretend Bridge") && !note.title.includes("Pretend Bridge"), note.message);
  assert.match(note.message, /Way round: the 08:04, one change, in at 08:51\. Details on the hub\./);
  assert.equal(alertWay(null), null);
});

test("news that's only on tonight's board is said as now, to check again tomorrow; the feed's is tomorrow's", async () => {
  const made = deps({ board: async () => boardWithMessage });
  const view = await createDisruptions(made).check("tomorrow", at("2026-12-07T19:05:00Z"));
  assert.deepEqual([...new Set(view.items.map((item) => item.source))], ["board"]);
  assert.equal(notificationOf(view, "evening").title, "Train disruption now, check tomorrow");
  assert.equal(headsUpSentences(view, "evening")[0], "Heads up: the departure board has train disruption now, so check again before you go tomorrow.");
  const planned = { ...view, items: [...view.items, { ...view.items[0], id: "f1", source: "feed" as const, kind: "planned" as const }] };
  assert.equal(notificationOf(planned, "evening").title, "Disruption tomorrow");
  assert.equal(headsUpSentences(planned, "evening")[0], "Heads up: there's planned engineering work and disruption on your journey tomorrow.");
  assert.equal(notificationOf(view, "morning").title, "Disruption this morning");
});

test("only Jarvis, or the hub's token he uses without his own, says the heads-up was given: the phone's login and the wall's token are refused, and it stays waiting", async () => {
  const watch = createDisruptions(deps({ board: async () => boardWithMessage, store: memoryStore().store }));
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  let clock = at("2026-12-07T19:05:00Z");
  await app.register(disruptionRoutes, { prefix: "/disruptions", disruptions: watch, now: () => clock });
  await watch.tick(clock);
  clock = at("2026-12-07T19:06:00Z");
  const key = (await app.inject({ url: "/disruptions/heads-up", headers: { "x-test-caller": "login" } })).json().due.key;
  const say = (caller: Caller) => app.inject({ method: "POST", url: "/disruptions/heads-up/said", headers: { "x-test-caller": caller }, payload: { key } });
  for (const caller of ["login", "wall", "deckbuilder", "location", "none"] as Caller[]) {
    const refused = await say(caller);
    assert.deepEqual([refused.statusCode, refused.json()], [403, saidByJarvis], caller);
  }
  assert.equal((await app.inject({ url: "/disruptions/heads-up" })).json().due.key, key);
  for (const caller of ["jarvis", "hub"] as Caller[]) assert.deepEqual((await say(caller)).json(), { said: true }, caller);
  assert.equal((await app.inject({ url: "/disruptions/heads-up" })).json().due, null);
});
