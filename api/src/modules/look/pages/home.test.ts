import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelRead } from "../../beszel/types.js";
import type { ForecastHour, ForecastRead } from "../../forecast/types.js";
import type { CalendarEvent, CalendarRead } from "../../google/calendar.js";
import { goodnightPage, type GoodnightPage } from "../../goodnight/goodnight.js";
import type { PrinterFacts } from "../../printer/look-facts.js";
import type { Reminder } from "../../reminders/reminders.js";
import type { Problem } from "../../system/alerts.js";
import type { MyTrain } from "../../trains/my-train.js";
import { serverNodes } from "../../wall/server-map.js";
import { appName } from "../apps.js";
import { wakesTomorrow } from "../day-night.js";
import type { LookAsk, LookBody, LookHome } from "../types.js";
import { homeNotes, listWords, serverSeen, sinceWhen, type HomeNotesRead } from "./home-notes.js";
import { homeLook as readerOf, lengthWords, moonWords, nightPage, opensAt, pickNext, printTab, scoreRow, serverTab, trainTab, underOf, whereLine, type HomeOuting, type HomeParts, type HomePrint, type HomeTrain } from "./home.js";

const now = new Date("2026-05-12T17:24:00Z");
const ask: LookAsk = { tab: null, guest: false, now, picked: null };
const going = (event: CalendarEvent, leaveAt: string, more: Partial<HomeOuting> = {}): HomeOuting => ({ title: event.title ?? "", startMs: Date.parse(event.start), leaveMs: Date.parse(leaveAt), football: false, walk: { minutes: 20, about: false }, ...more });
const homeLook = (parts: HomeParts) => readerOf(parts) as NonNullable<ReturnType<typeof readerOf>>;
const asPrint = (facts: PrinterFacts): HomePrint => facts;
const asTrain = (mine: MyTrain): HomeTrain => mine;

function event(title: string | null, start: string, end: string, more: Partial<CalendarEvent> = {}): CalendarEvent {
  return { account: "one", title, start: `2026-05-${start}:00Z`, end: `2026-05-${end}:00Z`, allDay: false, kind: "event", tentative: false, location: null, ...more } as CalendarEvent;
}

const five = event("Five-a-side", "12T18:00", "12T19:00", { guests: { yes: 9, asked: 10 } });

function calendar(today: CalendarEvent[], tomorrow: CalendarEvent[] = [], more: Partial<CalendarRead> = {}): CalendarRead {
  return { source: { state: "ok", why: null }, at: "2026-05-12T17:20:00Z", today: "2026-05-12", timeZone: "Europe/London", accounts: [], days: [{ date: "2026-05-12", events: today, more: 0 }, { date: "2026-05-13", events: tomorrow, more: 0 }], ...more };
}

function forecast(wet: (hour: number) => boolean = (hour) => hour === 3, more: Partial<ForecastHour> = {}): ForecastRead {
  const hours = Array.from({ length: 24 }, (_, i): ForecastHour => ({ at: new Date(Date.parse("2026-05-12T17:00:00Z") + i * 3_600_000).toISOString(), temp: i < 13 ? 4 - Math.min(5, Math.floor(i / 2)) : 5, feels: 1, rainChance: wet(i) ? 80 : 5, rainMm: wet(i) ? 1 : 0, sky: wet(i) ? "rain" : "cloudy", windMph: 6, gustMph: 14, day: false }));
  return { on: true, chosen: "openmeteo", credit: "Weather by a made-up source", summary: null, sources: [{ source: "openmeteo", state: "ok", why: null, fetchedAt: "2026-05-12T17:00:00Z", stale: false, now: { ...hours[0], ...more }, hours, days: [{ date: "2026-05-13", high: 5, low: -1, rainChance: 5, rainMm: 0, sky: "cloudy", sunrise: null, sunset: null }] }] };
}

function train(more: Partial<HomeTrain> = {}): HomeTrain {
  const row = (leaves: string, cancelled = false) => ({ leaves, expected: cancelled ? null : leaves, late: 0, delayed: false, cancelled, platform: "2" });
  return { state: "ok", way: "home", checked: "18:23", walk: 12, train: { ...row("18:51"), leaveBy: null, onIt: false }, legs: [{ where: { kind: "at", name: "Lakeside", nextName: "Millbank", reported: true } }], after: [row("19:06"), row("19:21", true)], last: null, ...more };
}

const always = serverNodes.filter((node) => node.container === "always").map((node) => node.id);

function containers(down: string[] = [], unwell: string[] = []): BeszelRead {
  return { source: { state: "ok", why: null }, host: { name: "x", status: "up", cpu: 10, memoryPct: 69, diskPct: 40, load: null, hottest: null, temperatures: [], uptimeSeconds: 1, updates: null, agent: null, seenAt: null }, containers: always.filter((id) => !down.includes(id)).map((name) => ({ name, health: unwell.includes(name) ? "unhealthy" : "healthy", status: "Up", cpu: 1, memoryMB: 100, image: "x", seenAt: "" })), dropped: 0, stale: 0 };
}

function printing(more: Partial<NonNullable<HomePrint["now"]>> = {}, rest: Partial<HomePrint> = {}): HomePrint {
  return { live: true, now: { state: "printing", stopped: false, tone: "ok", word: "Printing", name: "Twisted lampshade", percent: 64, layer: 142, layers: 220, minutesLeft: 106, doneClock: "20:10", errors: [], ...more }, ended: null, spool: { type: "PLA", left: 412 }, shape: { key: "abc", state: "ready" }, ...rest };
}

function reminder(text: string, at: string, more: Partial<Reminder> = {}): Reminder {
  return { id: text, text, kind: "reminder", mode: null, first: at, at, repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: now.toISOString(), ...more };
}

const all: HomeParts = {
  calendar: async () => calendar([five], [event("Dentist", "13T11:30", "13T12:00")]),
  outing: () => going(five, "2026-05-12T17:40:00Z"),
  score: () => ({ us: 7, them: 5, day: "2026-05-05" }),
  forecast: () => forecast(),
  moon: () => ({ lit: 0.95, phase: "waxing gibbous" }),
  train: async () => train(),
  officeDay: () => true,
  containers: async () => containers(["jellyfin", "qbittorrent"]),
  events: () => [{ at: "2026-05-12T16:52:00Z", kind: "container.stopped", facts: { name: "jellyfin" } }],
  memoryBytes: () => 8 * 1024 ** 3,
  canRestart: () => true,
  printer: async () => printing({}, { watch: { verdict: "fine", at: "2026-05-12T17:20:00Z", everyMinutes: 5 } }),
};

const bodies = (home: LookHome): Record<string, LookBody> => Object.fromEntries(home.home.tabs.map((tab) => [tab.id, tab.body as LookBody]));

test("home has five tabs in one order, each saying what's really known", async () => {
  const home = await homeLook(all)(ask);
  assert.deepEqual(home.home.tabs.map((tab) => [tab.id, tab.name]), [["next", "Five-a-side"], ["outside", "Outside"], ["train", "Train"], ["server", "Server"], ["print", "Print"]]);
  assert.equal(home.home.under, "Tuesday evening");
  const { next, outside, train: rail, server, print } = bodies(home);
  assert.deepEqual([next.kick, next.big, next.sub, next.rows], ["Next, 19:00", "Leave in 16\u00a0min", "It\u2019s dry till nine.", [["Coming", "9 of 10"], ["Ends", "20:00"], ["Last week", "won 7\u20135"]]]);
  assert.deepEqual([next.draw?.thing, next.draw?.label], ["football", "19:00"]);
  assert.equal(outside.big, "4\u00b0, dry");
  assert.match(outside.sub, /Rain likely at nine/);
  assert.equal(outside.credit, "Weather by a made-up source");
  assert.deepEqual([rail.kick, rail.big, rail.sub, rail.rows], ["Next train home", "18:51", "On time, platform 2. It\u2019s at Lakeside.", [["After that", "19:06"], ["Then", "19:21, cancelled"], ["Walk", "12 minutes"]]]);
  assert.deepEqual([server.big, server.sub, server.rows], ["2 down", "Jellyfin and qBittorrent. Say \u201crestart them\u201d.", [["Stopped", "17:52"], ["Running", `${always.length - 2} of ${always.length}`], ["Memory", "5.5 of 8\u00a0GB"]]]);
  assert.deepEqual([print.kick, print.big, print.sub, print.rows], ["Twisted lampshade", "64%", "Done at about 20:10. Going well.", [["Layer", "142 of 220"], ["Left", "1\u00a0h\u00a046"], ["Filament", "about 412\u00a0g"]]]);
  assert.equal(print.draw?.shape, "abc");
});

test("home opens on what's soonest, then what's wrong, then what's next, and never on a part that failed", async () => {
  assert.equal((await homeLook(all)(ask)).home.opens, "next");
  assert.equal((await homeLook({ ...all, outing: () => null, calendar: async () => calendar([event("Film", "12T19:30", "12T21:00")]) })(ask)).home.opens, "train");
  const later = { ...all, outing: () => null, train: undefined, calendar: async () => calendar([event("Film", "12T19:30", "12T21:00")]) };
  assert.equal((await homeLook(later)(ask)).home.opens, "server");
  assert.equal((await homeLook({ ...later, containers: async () => containers() })(ask)).home.opens, "next");
  assert.equal((await homeLook({ ...later, containers: undefined, calendar: async () => calendar([]) })(ask)).home.opens, "outside");
  assert.equal((await homeLook({ calendar: async () => { throw new Error("no"); }, forecast: all.forecast })(ask)).home.opens, "outside");
  assert.equal(opensAt([]), null);
});

test("a part that isn't there has no tab, and one that fails says so and leaves the rest alone", async () => {
  const none = await homeLook({})(ask);
  assert.deepEqual(none.home.tabs.map((tab) => tab.body?.state), ["empty"]);
  const broken = async () => { throw new Error("a private thing"); };
  const home = await homeLook({ ...all, calendar: broken, forecast: () => { throw new Error("no"); }, train: broken, containers: broken, printer: broken })(ask);
  assert.deepEqual(home.home.tabs.map((tab) => [tab.id, tab.body?.state, tab.body?.big]), [["next", "failed", "From your calendar"], ["outside", "failed", "From the forecast"], ["train", "failed", "From the trains"], ["server", "failed", "From the server"]]);
  assert.equal(JSON.stringify(home).includes("private thing"), false);
  assert.match(bodies(await homeLook({ train: async () => train({ state: "failed", checked: "18:05", train: null }) })(ask)).train.sub, /^It last worked at 18:05\./);
});

test("nothing else today says so, with tomorrow's first thing", async () => {
  const quiet = bodies(await homeLook({ calendar: async () => calendar([event("Stand-up", "12T08:30", "12T09:00")], [event("Dentist", "13T11:30", "13T12:00")]) })(ask)).next;
  assert.deepEqual([quiet.state, quiet.big, quiet.sub], ["empty", "Nothing else today", "Tomorrow: Dentist at 12:30."]);
  assert.equal(quiet.draw?.clock, null);
});

test("a day with only an all-day thing in it isn't called empty, and something that runs past midnight says till when", async () => {
  const next = async (today: CalendarEvent[], tomorrow: CalendarEvent[] = [], at = ask) => bodies(await homeLook({ calendar: async () => calendar(today, tomorrow) })(at)).next;
  assert.equal((await next([], [event("Annual leave", "13T00:00", "14T00:00", { allDay: true, start: "2026-05-13", end: "2026-05-14" })])).sub, "Tomorrow: Annual leave, all day.");
  assert.equal((await next([], [])).sub, "Nothing in tomorrow\u2019s calendar yet.");
  const big = async (end: string, time = "2026-05-12T19:30:00Z") => (await next([event("Away", "12T17:00", end)], [], { ...ask, now: new Date(time) })).big;
  assert.deepEqual([await big("13T00:30"), await big("13T12:00"), await big("15T12:00")], ["Till 01:30", "Till tomorrow", "Till Friday"]);
});

test("while Google isn't answering, Next is what the calendar last said, with when that was, for a day at most, and the night page claims nothing from it", async () => {
  const failing = { ...calendar([]), source: { state: "failed" as const, why: "no" }, at: null };
  const last = { ...calendar([event("Call the bank", "12T18:00", "12T18:15")], [event("Dentist", "13T08:30", "13T09:00")]), at: "2026-05-12T08:55:00Z" };
  const home = await homeLook({ calendar: async () => failing, calendarLast: async () => last, goodnight: async () => goodnight })(ask);
  const { next } = bodies(home);
  assert.deepEqual([next.state, home.home.tabs[0].name, next.big, next.sub, home.home.opens], ["ok", "Call the bank", "In 36\u00a0min", "From 09:55, since Google isn\u2019t answering.", "next"]);
  assert.deepEqual(home.night?.tabs[0].body?.rows, []);
  const thrown = bodies(await homeLook({ calendar: async () => { throw new Error("no"); }, calendarLast: async () => ({ ...last, days: calendar([]).days }) })(ask)).next;
  assert.deepEqual([thrown.big, thrown.sub], ["Nothing else today", "Nothing in tomorrow\u2019s calendar yet. From 09:55, since Google isn\u2019t answering."]);
  const guest = await homeLook({ calendar: async () => failing, calendarLast: async () => last })({ ...ask, guest: true });
  assert.equal(bodies(guest).next.big, "In 36\u00a0min");
  assert.doesNotMatch(JSON.stringify(guest), /bank|Dentist/);
  const live = await homeLook({ calendar: async () => calendar([five]), calendarLast: async () => last })(ask);
  assert.deepEqual([live.home.tabs[0].name, bodies(live).next.sub.includes("Google")], ["Five-a-side", false], "what it says now always goes first");
});

test("a calendar or a forecast that fails says when it last worked, with the day when that wasn't today", async () => {
  const failing = { ...calendar([]), source: { state: "failed" as const, why: "no" }, at: null };
  const sub = async (worked: string | null) => bodies(await homeLook({ calendar: async () => failing, calendarLast: async () => (worked === null ? null : { ...calendar([]), at: worked }) })(ask)).next.sub;
  assert.deepEqual([await sub("2026-05-11T17:23:00Z"), await sub("2026-05-09T08:00:00Z"), await sub(null)], ["It last worked at 18:23 yesterday. I\u2019ll keep trying.", "It last worked at 09:00 on Saturday. I\u2019ll keep trying.", "I\u2019ll keep trying."]);
  const read = forecast();
  const old = (more: object): ForecastRead => ({ ...read, sources: [{ ...read.sources[0], state: "failed", now: null, hours: [], days: [], ...more }] });
  assert.equal(bodies(await homeLook({ forecast: () => old({ fetchedAt: "2026-05-10T09:00:00Z" }) })(ask)).outside.sub, "It last worked at 10:00 on Sunday. I\u2019ll keep trying.");
  assert.equal(bodies(await homeLook({ forecast: () => old({ state: "waiting", fetchedAt: null }) })(ask)).outside.state, "waiting");
});

test("only football gets the pitch, whoever wrote it, and anything else is a clock in its own colour", async () => {
  const read = async (one: CalendarEvent) => (await homeLook({ calendar: async () => calendar([one]) })(ask)).home.tabs[0];
  const film = await read(event("A film about a very long railway", "12T19:00", "12T21:00", { colour: 11 }));
  assert.equal(film.name, "A film about\u2026");
  assert.deepEqual([film.body?.draw?.thing, film.body?.draw?.tone, film.body?.big, film.body?.sub], ["clock", "#d50000", "In 1\u00a0h\u00a036", "A film about a very long railway."]);
  assert.equal((await read(event("Dentist", "12T18:00", "12T18:30"))).body?.tone, "watch");
  for (const title of ["5 a side", "FOOTBALL"]) assert.equal((await read(event(title, "12T18:00", "12T18:30"))).body?.draw?.thing, "football", title);
  for (const title of ["Footpath walk", "Barefoot run"]) assert.equal((await read(event(title, "12T18:00", "12T18:30"))).body?.draw?.thing, "clock", title);
});

test("something on now says till when, unless the next thing is close", () => {
  const work = event("Work", "12T08:00", "12T18:30");
  assert.deepEqual(pickNext([work], now), { event: work, on: true });
  assert.deepEqual(pickNext([work, five], now), { event: five, on: false });
  const film = event("Film", "12T20:00", "12T22:00");
  assert.deepEqual(pickNext([work, film], now), { event: work, on: true });
  assert.deepEqual(pickNext([work, film], now, going(film, "2026-05-12T18:10:00Z")), { event: film, on: false });
  assert.equal(pickNext([event("Gone", "12T08:00", "12T09:00")], now), null);
});

test("a leave time that has passed says it's time to go, and one for another event is ignored", async () => {
  const next = async (leaveAt: string, more: Partial<HomeOuting> = {}) => bodies(await homeLook({ calendar: async () => calendar([five]), outing: () => going(five, leaveAt, more) })(ask)).next;
  const big = async (leaveAt: string, more: Partial<HomeOuting> = {}) => (await next(leaveAt, more)).big;
  assert.equal(await big("2026-05-12T17:20:00Z"), "Time to go");
  assert.equal(await big("2026-05-12T17:40:00Z", { startMs: 5 }), "In 36\u00a0min");
  assert.equal(await big("2026-05-12T17:40:00Z", { title: "Something else then" }), "In 36\u00a0min");
  assert.equal((await next("2026-05-12T17:40:00Z", { walk: { minutes: 20, about: true } })).sub, "It\u2019s about a 20\u00a0minute walk.");
});

test("a score is last week's only when it was, and is never guessed", () => {
  assert.deepEqual(scoreRow({ us: 5, them: 5, day: "2026-05-05" }, now), ["Last week", "drew 5\u20135"]);
  assert.deepEqual(scoreRow({ us: 4, them: 6, day: "2026-04-21" }, now), ["Last time", "lost 4\u20136"]);
  assert.equal(scoreRow(null, now), null);
  assert.equal(scoreRow({ us: 1, them: 0, day: "2026-06-21" }, now), null);
});

test("the train is there on office days and in the evening, and only sends him off early on an office day", async () => {
  const at = async (time: string, office: boolean) => (await homeLook({ train: async () => train(), officeDay: () => office, forecast: all.forecast })({ ...ask, now: new Date(time) })).home;
  assert.deepEqual((await at("2026-05-12T10:00:00Z", false)).tabs.map((tab) => tab.id), ["outside"]);
  assert.deepEqual((await at("2026-05-12T10:00:00Z", true)).tabs.map((tab) => tab.id), ["outside", "train"]);
  assert.equal((await at("2026-05-12T17:24:00Z", true)).opens, "train");
  const evening = await at("2026-05-12T17:24:00Z", false);
  assert.deepEqual([evening.tabs.length, evening.opens], [2, "outside"]);
});

test("on an office day the train home goes from the wall once he's in, and stays when the hub can't tell, he's on it or it isn't his way home", async () => {
  const evening = { ...ask, now: new Date("2026-05-12T17:24:00Z") };
  const at = async (more: HomeParts, office = true) => (await homeLook({ train: async () => train(), officeDay: () => office, forecast: all.forecast, ...more })(evening)).home;
  const home = await at({ isIn: () => true });
  assert.deepEqual([home.tabs.map((tab) => tab.id), home.opens], [["outside"], "outside"]);
  for (const isIn of [() => false, () => null, () => { throw new Error("no"); }, undefined]) assert.equal((await at({ isIn })).opens, "train");
  assert.equal((await at({ isIn: () => true, train: async () => train({ way: "out" }) })).tabs.some((tab) => tab.id === "train"), true);
  assert.equal((await at({ isIn: () => true, train: async () => ({ ...train(), train: { ...(train().train as NonNullable<HomeTrain["train"]>), onIt: true } }) })).opens, "train");
  assert.equal((await at({ isIn: () => true }, false)).tabs.some((tab) => tab.id === "train"), true, "a day off is as it was");
});

test("a late, delayed or cancelled train says so in words, and where it is only when it was seen", () => {
  const row = { leaves: "18:51", expected: "18:58", late: 7, delayed: false, cancelled: false, platform: null, leaveBy: null, onIt: false };
  const sub = (more: object) => trainTab(train({ train: { ...row, ...more }, legs: [] }), now, true).body;
  assert.equal(sub({}).sub, "Now 18:58, 7\u00a0min late.");
  assert.equal(sub({ delayed: true, expected: null, late: null }).sub, "Delayed, no new time yet.");
  assert.deepEqual([sub({ cancelled: true }).sub, sub({ cancelled: true }).tone], ["Cancelled.", "bad"]);
  assert.equal(whereLine({ kind: "between", name: "Lakeside", nextName: "Millbank", reported: true }), "It\u2019s between Lakeside and Millbank.");
  assert.equal(whereLine({ kind: "at", name: "Lakeside", nextName: null, reported: false }), null);
  assert.equal(whereLine({ kind: "unknown", name: "Lakeside", nextName: null, reported: false }), null);
  assert.equal(sub({ expected: null, late: null }).sub, "No live time yet.");
  const none = (more: Partial<HomeTrain>, at = now) => trainTab(train({ state: "empty", train: null, ...more }), at, true).body;
  assert.deepEqual([none({ last: "23:10" }).big, none({ last: "23:10" }).sub], ["None for now", "The last one\u2019s at 23:10."]);
  assert.deepEqual([none({ last: "23:10" }, new Date("2026-05-12T22:40:00Z")).big, none({ last: "23:10" }, new Date("2026-05-12T22:40:00Z")).sub], ["None left", "The last one went at 23:10."]);
  assert.equal(none({ last: "00:20" }, new Date("2026-05-12T22:40:00Z")).sub, "The last one\u2019s at 00:20.");
  const off = none({ board: [{ ...row, cancelled: true }, { ...row, leaves: "19:06", cancelled: true }] });
  assert.deepEqual([off.big, off.sub, off.tone], ["All cancelled", "The 18:51 and 19:06 are cancelled, with nothing after on the board yet.", "bad"]);
});

test("the server only offers a restart when the hub can really do it, and an app that's unwell isn't called stopped", async () => {
  const server = async (parts: HomeParts) => bodies(await homeLook(parts)(ask)).server;
  assert.equal((await server({ containers: async () => containers(["jellyfin"]), canRestart: () => false })).sub, "Jellyfin.");
  assert.equal((await server({ containers: async () => containers(["jellyfin"]) })).sub, "Jellyfin.");
  const asked: (readonly string[])[] = [];
  assert.equal((await server({ containers: async () => containers(["jellyfin"]), canRestart: (down) => { asked.push(down); return true; } })).sub, "Jellyfin. Say \u201crestart it\u201d.");
  assert.deepEqual(asked, [["jellyfin"]]);
  const unwell = await server({ containers: async () => containers([], ["sonarr"]), canRestart: () => true });
  assert.deepEqual([unwell.big, unwell.sub, unwell.rows[0]], ["1 not well", "Sonarr.", ["Running", `${always.length} of ${always.length}`]]);
  assert.equal((await server({ containers: async () => containers() })).big, "All good");
  const jarvisToo = { ...containers(["jellyfin"]), containers: [...containers(["jellyfin"]).containers, { ...containers().containers[0], name: "jarvis" }, { ...containers().containers[0], name: "whisper" }] };
  assert.deepEqual((await server({ containers: async () => jarvisToo })).rows[0], ["Running", `${always.length + 1} of ${always.length + 2}`], "the parts that only sometimes run count while they're up, as on The server");
  assert.equal((await server({ containers: async () => containers(), problems: async () => [{ code: "disk-low", message: "Disk is low: 9 of 100 GB free." }] })).big, "Disk\u2019s nearly full");
  assert.equal((await homeLook({ containers: async () => ({ ...containers(), source: { state: "off", why: null } }) })(ask)).home.tabs.some((tab) => tab.id === "server"), false);
});

test("when it stopped is only said while the last thing seen was a stop", () => {
  const stop = { at: "2026-05-12T16:52:00Z", kind: "container.stopped", facts: { name: "jellyfin" } };
  assert.equal(sinceWhen(["jellyfin"], [stop]), "17:52");
  assert.equal(sinceWhen(["jellyfin"], [stop, { ...stop, at: "2026-05-12T17:00:00Z", kind: "container.started" }]), null);
  assert.equal(sinceWhen(["sonarr"], [stop]), null);
  assert.equal(listWords(["A", "B", "C", "D"]), "A, B and 2 more");
});

test("a print stays twelve hours after it ends, says how it ended, and goes", () => {
  const ended = { result: "finished", name: "Bracket", at: "2026-05-12T08:00:00Z", clock: "09:00", minutes: 75, layer: 10, layers: 20 };
  const over = (more: object) => printTab({ live: false, now: null, ended: { ...ended, ...more }, spool: null, shape: null }, now)?.body;
  assert.deepEqual([over({})?.big, over({})?.sub, over({})?.rows], ["Done", "Finished at 09:00.", [["Took", "1\u00a0h\u00a015"]]]);
  assert.deepEqual([over({ result: "failed" })?.big, over({ result: "failed" })?.tone, over({ result: "failed" })?.draw?.share], ["Didn\u2019t finish", "bad", 0.5]);
  assert.equal(over({ result: "unknown" })?.sub, "I didn\u2019t see how it ended.");
  assert.equal(over({ at: "2026-05-12T05:23:00Z" }), undefined);
  assert.equal(printTab(null, now), null);
  assert.equal(printTab(printing({ percent: null, state: "preparing" }), now)?.body.big, "Getting ready");
  assert.equal(printTab(printing({ percent: null }), now)?.body.draw?.share, null);
  assert.equal(printTab(printing({ tone: "red", errors: ["The nozzle's blocked."] }), now)?.body.sub, "Done at about 20:10. The nozzle\u2019s blocked.");
  assert.equal(printTab(printing({ tone: "red" }, { live: false }), now), null);
  assert.deepEqual([typeof asPrint, typeof asTrain], ["function", "function"]);
});

test("guests get times and Busy, three cards, and nothing private at all", async () => {
  const home = await homeLook({ ...all, reminders: () => [reminder("a private thing", "2026-05-12T17:40:00Z"), reminder("a private timer", "2026-05-12T17:40:00Z", { timer: true })], sessions: () => [{ name: "private", state: "waiting", since: now.toISOString(), lastSeen: now.toISOString() }], morning: async () => (await homeLook({})(ask)).home, goodnight: async () => goodnight })({ ...ask, guest: true });
  assert.deepEqual(home.home.tabs.map((tab) => [tab.id, tab.name]), [["outside", "Outside"], ["next", "Busy"]]);
  const { outside, next } = bodies(home);
  assert.deepEqual([outside.kick, outside.big, home.home.opens], ["Guests are here", "Hello", "outside"]);
  assert.deepEqual((outside.draw?.cards as { name: string; words: string }[]).map((card) => [card.name, card.words]), [["Outside", "4\u00b0, dry"], ["The moon", "Nearly full"], ["Busy", "19:00"]]);
  assert.deepEqual([next.kick, next.big, next.rows, next.draw?.thing], ["Next, 19:00", "In 36\u00a0min", [["Ends", "20:00"]], "clock"]);
  assert.deepEqual(home.notes, [{ tone: "next", what: "Timer", since: "Goes off at 18:40", tab: "timer" }]);
  assert.deepEqual([home.morning, home.leave], [null, null]);
  for (const word of ["Five", "private", "won", "9 of 10", "Jellyfin", "lampshade", "Lakeside", "Dentist", "wake"]) assert.equal(JSON.stringify(home).includes(word), false, word);
});

test("a guest's sky without a temperature still reads as a sentence", async () => {
  const home = await homeLook({ forecast: () => forecast(() => true, { temp: null }) })({ ...ask, guest: true });
  assert.match(bodies(home).outside.sub, /^It\u2019s raining outside\./);
});

test("a guest's Home asks nothing private at all, and neither a second event, an all-day one nor tomorrow's says what it is", async () => {
  const asked: string[] = [];
  const nosy = Object.fromEntries((["outing", "score", "train", "containers", "problems", "backup", "printer", "bins", "countdowns", "goodnight", "morning", "leave", "sessions", "parcels", "disruption", "watched", "jarvis"] as const).map((name) => [name, () => { asked.push(name); throw new Error("not for guests"); }])) as unknown as HomeParts;
  const guest = async (today: CalendarEvent[], tomorrow: CalendarEvent[]) => homeLook({ ...nosy, calendar: async () => calendar(today, tomorrow) })({ ...ask, guest: true });
  const busy = await guest([event("Quokka lunch", "12T18:00", "12T19:00"), event("Quokka dinner", "12T20:00", "12T21:00")], []);
  const quiet = await guest([event("Quokka day", "12T00:00", "13T00:00", { allDay: true })], [event("Quokka breakfast", "13T08:00", "13T09:00")]);
  assert.deepEqual([bodies(busy).next.kick, bodies(quiet).next.big], ["Next, 19:00", "Nothing else today"]);
  for (const home of [busy, quiet]) assert.doesNotMatch(JSON.stringify(home), /Quokka/);
  assert.deepEqual(asked, []);
  const night = nightPage(goodnight, null, null, now, "", true).tabs[0].body;
  assert.deepEqual([night?.big, night?.sub, night?.rows], ["Sleep well", "", []]);
});

test("a guest's page with nothing to show still says hello", async () => {
  const home = await homeLook({})({ ...ask, guest: true });
  assert.deepEqual([home.home.tabs.length, home.home.tabs[0].body?.state, home.home.tabs[0].body?.big], [1, "empty", "Hello"]);
});

const goodnight: GoodnightPage = {
  kind: "goodnight",
  at: now.toISOString(),
  guest: false,
  today: { date: "2026-05-12", weekday: "Tuesday", office: true, items: [], more: 0 },
  tomorrow: { date: "2026-05-13", weekday: "Wednesday", office: false, items: [{ time: "09:30", title: "Dentist", note: null, kind: "event", done: false }], more: 0, afternoon: null, first: "09:30" },
  wake: "07:45",
  line: "",
  sources: { calendar: "ok", office: "ok", reminders: "ok", trains: "ok" },
};

test("the night page is one line about tomorrow, and says only sleep well when it can't know", async () => {
  const week = async () => calendar([five], [event("Dentist", "13T08:30", "13T09:00")]);
  const night = (await homeLook({ calendar: week, goodnight: async () => goodnight, wakeAt: () => "06:50", moon: all.moon })(ask)).night;
  const body = night?.tabs[0].body;
  assert.deepEqual([night?.id, body?.kick, body?.big, body?.sub, body?.rows], ["night", "Tomorrow", "Home day", "I\u2019ll wake you at 06:50.", [["First thing", "09:30"]]]);
  assert.deepEqual([body?.draw?.lit, body?.draw?.growing], [0.95, true]);
  assert.equal((await homeLook({ calendar: week, goodnight: async () => goodnight, wakeAt: () => null })(ask)).night?.tabs[0].body?.sub, "First thing: Dentist at 09:30.");
  assert.equal((await homeLook({})(ask)).night?.tabs[0].body?.big, "Sleep well");
  assert.equal((await homeLook({ goodnight: async () => goodnight })({ ...ask, guest: true })).night?.tabs[0].body?.big, "Sleep well");
});

test("from four until he's up the night page is still about the day he's waking to: today, with today's wake time and only what's still to come", async () => {
  const week = calendar([event("Stand-up", "12T08:30", "12T09:00")], [event("Quiz", "13T18:00", "13T20:00")]);
  const night = async (at: string) => {
    const from = new Date(`2026-05-12T${at}:00Z`);
    const morning = { phase: "before" as const, day: "2026-05-12", at: "06:45", speakSlot: null, upAt: null, by: null, snoozedUntil: null };
    const office = { days: ["tue"], today: { day: "2026-05-12", weekday: "tue", office: true, oneOff: false }, tomorrow: { day: "2026-05-13", weekday: "wed", office: false, oneOff: false }, oneOffs: [] };
    const read = (then: Date) => goodnightPage({ calendar: async () => week, office: () => office, leave: { nudge: true, train: "07:44", walk: 12, spare: 3, link: null } }, false, then);
    const body = (await homeLook({ calendar: async () => week, goodnight: read, wakeAt: (then) => wakesTomorrow(morning, ["tue"], then) })({ ...ask, now: from })).night?.tabs[0].body;
    return [body?.kick, body?.big, body?.sub, body?.rows];
  };
  const rows = [["First thing", "09:30"], ["Leave by", "07:29"]];
  assert.deepEqual(await night("02:59"), ["Tomorrow", "Office day", "I\u2019ll wake you at 06:45.", rows]);
  assert.deepEqual(await night("03:01"), ["Today", "Office day", "I\u2019ll wake you at 06:45.", rows]);
  assert.deepEqual(await night("05:46"), ["Today", "Office day", "First thing: Stand-up at 09:30.", rows], "a wake time that's gone isn't promised");
  assert.deepEqual(await night("06:31"), ["Today", "Office day", "First thing: Stand-up at 09:30.", [["First thing", "09:30"]]]);
  assert.deepEqual(await night("08:45"), ["Today", "Office day", "", []], "nor a first thing that's already begun");
  assert.deepEqual(await night("21:00"), ["Tomorrow", "Home day", "First thing: Quiz at 19:00.", [["First thing", "19:00"]]]);
});

test("the night page's first thing is the day's first timed event, however many all-day or carried-over things come before it", async () => {
  const allDay = ["Holiday", "Bank holiday", "A birthday"].map((title) => event(title, "13T00:00", "14T00:00", { allDay: true, start: "2026-05-13", end: "2026-05-14" }));
  const film = event("Late film", "12T21:00", "13T00:30");
  const week = calendar([film], [...allDay, film, event("Dentist\u202e  check", "13T10:00", "13T10:30")]);
  const read = (then: Date) => goodnightPage({ calendar: async () => week }, false, then);
  const play = calendar([event("Radio play", "11T23:45", "12T02:15"), event("Dentist", "12T08:30", "12T09:00")]);
  const small = await homeLook({ calendar: async () => play, goodnight: (then) => goodnightPage({ calendar: async () => play }, false, then) })({ ...ask, now: new Date("2026-05-12T02:30:00Z") });
  assert.equal(small.night?.tabs[0].body?.rows[0]?.[1], "09:30", "one from the small hours that's over isn't first thing");
  for (const at of ["2026-05-12T20:00:00Z", "2026-05-12T22:58:00Z", "2026-05-12T23:01:00Z"]) assert.equal((await homeLook({ calendar: async () => week, goodnight: read })({ ...ask, now: new Date(at) })).night?.tabs[0].body?.rows[0]?.[1], "11:00", at);
});

const quietRead: HomeNotesRead = { server: null, problems: null, backup: null, print: null, sessions: [], reminders: [], bins: null, parcels: null, countdowns: [], disruption: null, watched: [], jarvis: null };

test("every kind of thing that needs him is a note, worst first, with what, since when and its kind", () => {
  const notes = homeNotes({
    server: serverSeen(containers(["jellyfin"]), [{ at: "2026-05-12T16:52:00Z", kind: "container.stopped", facts: { name: "jellyfin" } }]),
    problems: [{ code: "wifi-reconnects", message: "Wi-Fi reconnected 3 times in the last 24 hours." }, { code: "backup-failed", message: "The last backup failed: x." }],
    backup: { lastRun: { time: "2026-05-12T03:00:00Z", problem: "x" }, lastSuccess: null },
    print: { word: "needs a look", name: "Bracket", error: null },
    sessions: [{ name: "lab", state: "waiting", since: "2026-05-12T16:40:00Z", lastSeen: "" }, { name: "other", state: "working", since: "2026-05-12T16:40:00Z", lastSeen: "" }],
    reminders: [reminder("Ring the bank", "2026-05-12T17:50:00Z"), reminder("Tomorrow's thing", "2026-05-13T17:50:00Z"), reminder("pasta", "2026-05-12T17:40:00Z", { timer: true })],
    bins: { key: "2026-05-12", title: "Bins out tonight", bins: ["Green bin"], line: "", note: null },
    parcels: { count: 2, shops: ["A shop"], more: 1 },
    countdowns: [{ name: "Holiday", days: 3 }, { name: "Far off", days: 90 }],
    disruption: { title: "Disruption today", kind: "strike", summary: "Fewer trains all day", way: "", more: 0 },
    watched: [{ from: "Elmfield", at: "18:51", to: null, stop: "Elmfield", side: "leave", minutes: 5, expected: null, left: null, late: null, platform: null, state: "cancelled", standIn: false } as never],
    jarvis: { running: false },
  }, now, false);
  assert.deepEqual(notes.map((note) => [note.tab, note.tone, note.what, note.since]), [
    ["server", "bad", "Jellyfin\u2019s stopped", "Since 17:52"],
    ["alerts", "bad", "Wi\u2011Fi reconnected 3 times in the last 24 hours", "Now"],
    ["backup", "bad", "The backup failed", "At 04:00"],
    ["print", "bad", "The print needs a look", "Bracket"],
    ["train", "bad", "The 18:51 is cancelled", "From Elmfield"],
    ["timer", "next", "Timer: pasta", "Goes off at 18:40"],
    ["claude", "next", "Claude\u2019s waiting for you", "lab, since 17:40"],
    ["train", "next", "Disruption today", "Fewer trains all day"],
    ["reminder", "next", "Ring the bank", "At 18:50"],
    ["bins", "next", "Bins go out tonight", "Green bin"],
    ["parcels", "next", "2 parcels due today", "From A shop and 1 more"],
    ["jarvis", "next", "Jarvis isn\u2019t running", "Start him on the server"],
  ]);
  assert.deepEqual(homeNotes({ ...quietRead, countdowns: [{ name: "Holiday", days: 3 }, { name: "Far off", days: 90 }] }, now, false).map((note) => [note.what, note.since]), [["Holiday", "In 3 days"]]);
  assert.deepEqual(homeNotes(quietRead, now, false), []);
});

test("a timer leaves the notes for its last minute, and a yesterday's failed backup says the day", () => {
  const at = (ms: number) => homeNotes({ ...quietRead, reminders: [reminder("pasta", new Date(now.getTime() + ms).toISOString(), { timer: true })] }, now, false).length;
  assert.deepEqual([at(61_000), at(60_000), at(-1)], [1, 0, 0]);
  assert.equal(homeNotes({ ...quietRead, backup: { lastRun: { time: "2026-05-11T03:00:00Z", problem: "x" }, lastSuccess: null } }, now, false)[0].since, "Monday, 04:00");
});

test("something still going from an earlier day says which day it began", async () => {
  const next = async (start: string) => bodies(await homeLook({ calendar: async () => calendar([event("Weekend away", start, "13T16:00")]) })(ask)).next.rows[0];
  assert.deepEqual([await next("12T17:00"), await next("11T17:00"), await next("10T17:00")], [["Started", "18:00"], ["Started", "yesterday at 18:00"], ["Started", "on Sunday at 18:00"]]);
});

test("an app has one name on Home, in its notes and on the server's page", () => {
  const down = serverNodes.filter((node) => node.container !== undefined).map((node) => node.id);
  for (const id of down) {
    const server = { state: "ok" as const, down: [id], unwell: [], running: 1, all: 2, since: null, memoryPct: null };
    assert.equal(homeNotes({ ...quietRead, server }, now, false)[0].what, `${appName(id)}\u2019s stopped`);
    assert.equal(homeNotes({ ...quietRead, server: { ...server, down: [], unwell: [id] } }, now, false)[0].what, `${appName(id)} isn\u2019t well`);
    assert.equal(serverTab(server, null, () => false, null).body.sub, `${appName(id)}.`);
  }
  assert.equal(homeNotes({ ...quietRead, server: { state: "ok", down: [], unwell: ["mcp", "ears"], running: 1, all: 2, since: null, memoryPct: null } }, now, false)[0].since, "The tools and the ears");
});

test("small words", () => {
  assert.deepEqual([lengthWords(5), lengthWords(60), lengthWords(106)], ["5\u00a0min", "1\u00a0h", "1\u00a0h\u00a046"]);
  assert.equal(moonWords({ lit: 0.95, phase: "waning gibbous" }), "Nearly full");
  assert.equal(moonWords({ lit: 0.6, phase: "waxing gibbous" }), "Waxing gibbous");
  assert.equal(underOf(new Date("2026-05-12T23:30:00Z")), "Tuesday night");
});

test("Beszel gone quiet is no answer from the server on Home, with nothing called down and no note", async () => {
  const quiet: BeszelRead = { ...containers(), containers: [], stale: always.length };
  assert.deepEqual(serverSeen(quiet), { state: "failed" });
  const home = await homeLook({ containers: async () => quiet, canRestart: () => true })(ask);
  assert.deepEqual([bodies(home).server.state, bodies(home).server.kick, bodies(home).server.big], ["failed", "No answer", "From the server"]);
  assert.doesNotMatch(JSON.stringify(home), /\bdown\b|stopped|restart/);
  assert.deepEqual(home.notes, []);
  const missing = serverSeen({ ...containers(["caddy", "api", "jellyfin"]), stale: 3 });
  assert.deepEqual(missing?.state === "ok" && missing.down, ["jellyfin"], "the two that are plainly answering are never called down, as on The server");
});

test("alerts or a backup that didn't answer are never All good: the tab and a note say which didn't", async () => {
  const lost = async () => { throw new Error("no"); };
  const both = await homeLook({ containers: async () => containers(), problems: lost, backup: lost })(ask);
  assert.doesNotMatch(JSON.stringify(both), /All good|Everything/);
  assert.deepEqual([bodies(both).server.big, bodies(both).server.sub, bodies(both).server.draw?.label], ["Apps are running", "No answer from the alerts and backup.", "Running"]);
  assert.deepEqual(both.notes.map((note) => [note.tone, note.what, note.since, note.tab]), [["next", "No answer from the alerts", "I\u2019ll keep trying", "alerts"], ["next", "No answer from the backup", "I\u2019ll keep trying", "backup"]]);
  const one = await homeLook({ containers: async () => containers(["jellyfin"]), problems: async () => [], backup: lost })(ask);
  assert.equal(bodies(one).server.sub, "Jellyfin. No answer from the backup.");
  assert.deepEqual(one.notes.map((note) => note.what), ["Jellyfin\u2019s stopped", "No answer from the backup"]);
  const full = await homeLook({ containers: async () => containers(), problems: async () => [{ code: "disk-low", message: "Disk is low: 9 of 100 GB free." }], backup: lost })(ask);
  assert.deepEqual([bodies(full).server.big, bodies(full).server.sub], ["Disk\u2019s nearly full", "Disk is low: 9 of 100 GB free. No answer from the backup."]);
  const fine = await homeLook({ containers: async () => containers(), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) })(ask);
  assert.deepEqual([bodies(fine).server.big, fine.notes], ["All good", []]);
  assert.deepEqual((await homeLook({ containers: async () => containers(), problems: lost, backup: lost })({ ...ask, guest: true })).notes, []);
});

test("Home's print says Going well only after a look of Jarvis's that's recent and fine, as the printer's page does, and its finish time is always about", () => {
  const look = (more: object) => ({ watch: { verdict: "fine", at: "2026-05-12T17:20:00Z", everyMinutes: 5, ...more } });
  const sub = (rest: Partial<HomePrint>, more: Partial<NonNullable<HomePrint["now"]>> = {}) => printTab(printing(more, rest), now)?.body.sub;
  assert.equal(sub({}), "Done at about 20:10.");
  assert.equal(sub({ watch: null }), "Done at about 20:10.");
  assert.equal(sub(look({})), "Done at about 20:10. Going well.");
  assert.equal(sub(look({ at: "2026-05-12T17:13:00Z" })), "Done at about 20:10.", "a look more than two intervals old is no opinion");
  assert.equal(sub(look({ at: null })), "Done at about 20:10.");
  assert.equal(sub(look({ verdict: "worried" })), "Done at about 20:10.");
  assert.equal(sub(look({}), { errors: ["Something odd."] }), "Done at about 20:10.", "a fault is never going well");
  assert.equal(sub(look({}), { doneClock: null }), "Going well.");
});

test("one part's words going wrong blanks that tab alone: the rest of Home, its notes and the night page still come", async () => {
  const odd = <T>(value: unknown) => value as T;
  const whole = { ...all, problems: async () => [], goodnight: undefined };
  const usual = await homeLook(whole)(ask);
  const broken: [string, HomeParts, string][] = [
    ["next", { calendar: async () => odd({ source: { state: "ok" }, accounts: [], days: null }) }, "your calendar"],
    ["train", { train: async () => odd({ ...train(), legs: null }) }, "the trains"],
    ["server", { problems: async () => odd({ not: "a list" }) }, "the server"],
    ["print", { printer: async () => odd({ ...printing(), now: { ...printing().now, errors: null } }) }, "the printer"],
  ];
  for (const [id, part, from] of broken) {
    const home = await homeLook({ ...whole, ...part })(ask);
    assert.deepEqual(home.home.tabs.map((tab) => tab.id), usual.home.tabs.map((tab) => tab.id), id);
    assert.deepEqual([bodies(home)[id].state, bodies(home)[id].kick, bodies(home)[id].big], ["failed", "No answer", `From ${from}`], id);
    for (const tab of usual.home.tabs.filter((one) => one.id !== id)) assert.deepEqual(bodies(home)[tab.id], tab.body, `${id} left ${tab.id} alone`);
    assert.equal(home.night?.tabs[0].name, "Goodnight");
  }
  const night = await homeLook({ ...whole, goodnight: async () => odd({ guest: false, tomorrow: { items: null } }) })(ask);
  assert.deepEqual([night.home.tabs.length, (night.night?.tabs[0].body as LookBody).big], [5, "Sleep well"]);
  const notes = homeNotes({ ...quietRead, bins: odd({ title: "Bins", bins: null }), countdowns: [{ name: "Holiday", days: 3 }] }, now, false);
  assert.deepEqual(notes.map((note) => note.what), ["Holiday"], "a note that can't be made leaves the others");
});

test("a day with all-day things in it says what they are and is never called clear, and one of two calendars missing isn't clear either", async () => {
  const today = (title: string) => event(title, "12T00:00", "13T00:00", { allDay: true, start: "2026-05-12", end: "2026-05-13" });
  const next = async (read: CalendarRead, guest = false) => bodies(await homeLook({ calendar: async () => read })({ ...ask, guest })).next;
  const day = await next(calendar([today("Mum's birthday"), today("Rent day")]));
  assert.deepEqual([day.big, day.sub, day.draw?.label], ["Nothing else today", "Mum\u2019s birthday and Rent day, all day. Nothing in tomorrow\u2019s calendar yet.", "All day"]);
  assert.equal((await next(calendar([]))).draw?.label, "Clear");
  const half = await next(calendar([], [], { accounts: [{ id: "a", label: null, state: "ok", why: null, more: false }, { id: "b", label: null, state: "failed", why: "no", more: false }] }));
  assert.deepEqual([half.sub, half.draw?.label], ["Nothing in tomorrow\u2019s calendar yet. One of your calendars didn\u2019t answer.", "Not sure"]);
  assert.doesNotMatch(JSON.stringify(await next(calendar([today("Mum's birthday")]), true)), /birthday/);
  assert.equal((await next(calendar([event("Is it on? A very long question?", "12T18:00", "12T19:00")]))).sub, "Is it on? A very long question?", "no second full stop");
});

test("something in the next hour is next even when midnight's in between, and nothing further into tomorrow is", async () => {
  const flight = event("Flight call", "12T23:30", "13T00:00");
  const home = async (at: string) => homeLook({ forecast: all.forecast, calendar: async () => calendar([], [event("All day thing", "13T00:00", "14T00:00", { allDay: true, start: "2026-05-13", end: "2026-05-14" }), flight, event("Dentist", "13T08:30", "13T09:00")]) })({ ...ask, now: new Date(at) });
  const late = await home("2026-05-12T22:58:00Z");
  assert.deepEqual([bodies(late).next.kick, bodies(late).next.big, late.home.opens], ["Next, 00:30", "In 32\u00a0min", "next"]);
  assert.equal(bodies(await home("2026-05-12T22:29:00Z")).next.sub, "Tomorrow: Flight call at 00:30.");
});

test("Home never says all good over an alert, a failed backup or one that's late, and the notes say which", async () => {
  const over = async (more: HomeParts) => {
    const home = await homeLook({ containers: async () => containers(), problems: async () => [], backup: async () => ({ lastRun: { time: "2026-05-12T03:00:00Z", problem: null }, lastSuccess: null }), backupDays: 2, ...more })(ask);
    const { server } = bodies(home);
    return [server.big, server.sub, server.draw?.label, server.tone, ...home.notes.map((note) => `${note.what} / ${note.since}`)];
  };
  assert.deepEqual(await over({}), ["All good", "Everything\u2019s running.", "Fine", "watch"]);
  assert.deepEqual(await over({ problems: async () => [{ code: "deals-limit", message: "The deal watcher has used today's 5000 calls and carries on tomorrow." }] }), ["Apps are running", "The deal watcher has used today\u2019s 5000 calls and carries on tomorrow.", "Running", "next", "The deal watcher has used today\u2019s 5000 calls and carries on tomorrow / Now"]);
  const failed = async () => ({ lastRun: { time: "2026-05-12T03:00:00Z", problem: "x" }, lastSuccess: null });
  assert.deepEqual(await over({ backup: failed, problems: async () => [{ code: "backup-failed", message: "The last backup failed: x." }] }), ["Apps are running", "The backup failed.", "Running", "next", "The backup failed / At 04:00"]);
  const late = async () => ({ lastRun: { time: "2026-05-08T03:00:00Z", problem: null }, lastSuccess: "2026-05-08T03:00:00Z" });
  assert.deepEqual(await over({ backup: late }), ["Apps are running", "The backup\u2019s late.", "Running", "next", "The backup\u2019s late / Last one: Friday, 04:00"]);
  assert.deepEqual((await over({ backup: async () => ({ lastRun: null, lastSuccess: null }) })).slice(4), ["There\u2019s no backup yet / It hasn\u2019t run once"]);
  assert.deepEqual((await over({ backup: async () => ({ lastRun: { time: "2026-04-01T03:00:00Z", problem: null }, lastSuccess: null }) })).slice(4), ["The backup\u2019s late / Last one: 1 April"]);
  assert.equal((await over({ backup: late, backupDays: undefined }))[0], "All good", "with nothing watching for a late one");
});

test("a note is there whole however long it is, cut only for a screen from before that", () => {
  const notes = (problems: Problem[], reminders: Reminder[] = []) => homeNotes({ ...quietRead, problems, reminders }, now, false);
  assert.deepEqual(notes([{ code: "deals-list", message: "The deal watcher's search list has a problem: there's no searches.json in the deals folder." }]), [{ tone: "bad", what: "The deal watcher\u2019s search list has a problem", since: "There\u2019s no searches.json in the deals folder", tab: "alerts" }]);
  assert.deepEqual(notes([{ code: "deals-state", message: "The deal watcher couldn't save its state, so it may repeat or miss alerts after a restart." }]).map((note) => [note.what, note.since]), [["The deal watcher couldn\u2019t save its state", "So it may repeat or miss alerts after a restart"]]);
  const [expiry] = notes([{ code: "expiry-list", message: "The expiry list has a problem: there's no items.json yet: copy api/src/modules/expiry/items.example.json there to start." }]);
  assert.ok(expiry.what.length <= 80 && expiry.since.length <= 80, "an open screen from before takes 80 of each");
  assert.equal(expiry.whole?.since, "There\u2019s no items.json yet: copy api/src/modules/expiry/items.example.json there to start");
  const long = "Ring the dentist about moving Thursday's appointment, ask whether the hygienist can see you the same day, and find out what the new prices are before you say yes to anything";
  const [ring] = notes([], [reminder(long, "2026-05-12T17:40:00Z")]);
  assert.deepEqual(ring.whole, { what: long.replace("'", "\u2019"), since: "At 18:40" });
  assert.ok(ring.what.endsWith("\u2026") && ring.what.length <= 80);
});

test("a time that isn't today's says so: a timer, a session that's waited all night, a stop, and a print", () => {
  const at = (time: string) => new Date(time);
  assert.equal(homeNotes({ ...quietRead, reminders: [reminder("slow cooker", "2026-05-13T14:00:00Z", { timer: true })] }, now, false)[0].since, "Goes off at 15:00 tomorrow");
  assert.equal(homeNotes({ ...quietRead, sessions: [{ name: "lab", state: "waiting", since: "2026-05-11T20:00:00Z", lastSeen: "" }] }, now, false)[0].since, "lab, since 21:00 yesterday");
  assert.equal(sinceWhen(["jellyfin"], [{ at: "2026-05-11T22:50:00Z", kind: "container.stopped", facts: { name: "jellyfin" } }], now), "23:50 yesterday");
  const over = printTab({ live: false, now: null, ended: { result: "finished", name: "Bracket", at: "2026-05-12T20:45:00Z", clock: "21:45", minutes: 75, layer: null, layers: null }, spool: null, shape: null }, at("2026-05-13T07:00:00Z"))?.body;
  assert.equal(over?.sub, "Finished at 21:45 yesterday.");
  const sub = (minutesLeft: number, doneClock: string) => printTab(printing({ minutesLeft, doneClock }), now)?.body.sub;
  assert.deepEqual([sub(106, "20:10"), sub(20 * 60, "14:24"), sub(48 * 60, "18:24")], ["Done at about 20:10.", "Done at about 14:24 tomorrow.", "Done at about 18:24 on Thursday."]);
});

test("a print with a very long name has it whole under a short one", () => {
  const name = "Replacement drawer runner clip for the left-hand kitchen cupboard, version seven.3mf";
  const live = printTab(printing({ name }), now)?.body;
  assert.deepEqual([live?.kick, live?.sub], ["Printing", `${name}. Done at about 20:10.`]);
  const over = printTab({ live: false, now: null, ended: { result: "failed", name, at: "2026-05-12T16:00:00Z", clock: "17:00", minutes: 75, layer: null, layers: null }, spool: null, shape: null }, now)?.body;
  assert.deepEqual([over?.kick, over?.sub], ["Your print", `${name}. It gave up at 17:00.`]);
});

test("a replacement bus is called one, not a train, and a watched train with no live time isn't called on time", () => {
  const row = { leaves: "18:51", expected: "18:51", late: 0, delayed: false, cancelled: false, platform: null, leaveBy: null, onIt: false };
  const bus = trainTab(train({ train: { ...row, bus: true }, legs: [], after: [{ ...row, leaves: "19:51", expected: "19:51", bus: true }, { ...row, leaves: "20:06", expected: "20:06" }] }), now, true).body;
  assert.deepEqual([bus.sub, bus.rows.slice(0, 2)], ["It\u2019s a replacement bus. On time.", [["After that", "19:51, a bus"], ["Then", "20:06"]]]);
  assert.deepEqual([bus.kick, bus.draw?.label], ["Next one home", "18:51 bus"]);
  assert.equal(trainTab(train({ way: "out", train: { ...row, bus: true }, legs: [] }), now, true).body.kick, "Next one in");
  assert.equal(trainTab(train({ train: { ...row, bus: true, onIt: true }, legs: [] }), now, true).body.kick, "Your bus");
  assert.equal(trainTab(train({ train: { ...row, bus: true, platform: "2" }, legs: [] }), now, true).body.sub.split("replacement bus").length, 2, "said once, with no platform");
  const rail = trainTab(train({ train: { ...row, bus: false }, legs: [] }), now, true).body;
  assert.deepEqual([rail.kick, rail.draw?.label, rail.sub], ["Next train home", "18:51", "On time."]);
  const watched = { from: "Elmfield", at: "18:51", to: null, stop: "Elmfield", side: "leave" as const, minutes: 5, expected: "18:51", left: 20, late: null, platform: null, state: "watching" as const, standIn: false };
  const since = (more: object) => homeNotes({ ...quietRead, watched: [{ ...watched, ...more }] }, now, false)[0].since;
  assert.deepEqual([since({}), since({ late: 0 }), since({ late: 4, expected: "18:55", platform: "2" })], ["No live time yet", "On time", "Expected 18:55, platform 2"]);
});

test("Home doesn't say all good when Health would name something, and an alert that says it already isn't said twice", async () => {
  const fine: HomeParts = { containers: async () => containers(), problems: async () => [], memoryBytes: () => 7.6 * 1024 ** 3 };
  const server = async (more: HomeParts) => bodies(await homeLook({ ...fine, ...more })(ask)).server;
  const said = async (more: HomeParts) => { const body = await server(more); return [body.big, body.sub, body.draw?.label, body.tone]; };
  assert.deepEqual(await said({ looks: async () => [] }), ["All good", "Everything\u2019s running.", "Fine", "watch"]);
  assert.deepEqual(await said({ looks: async () => ["The heat"] }), ["Apps are running", "The heat needs a look.", "Running", "next"]);
  assert.deepEqual(await said({ looks: async () => ["The internet", "the heat"] }), ["Apps are running", "The internet and the heat need a look.", "Running", "next"]);
  assert.deepEqual(await said({ looks: async () => ["The heat"], problems: async () => [{ code: "deals-limit", message: "The deal watcher has used today's calls." }] }), ["Apps are running", "The deal watcher has used today\u2019s calls.", "Running", "next"]);
  assert.deepEqual(await said({ looks: async () => null }), ["Apps are running", "I couldn\u2019t run the server check just now.", "Running", "next"], "a check that didn't answer isn't a good one");
  assert.deepEqual(await said({}), ["All good", "Everything\u2019s running.", "Fine", "watch"], "with no server check set up");
  assert.deepEqual((await server({})).rows.at(-1), ["Memory", "5.2 of 7.6\u00a0GB"], "the same size as The server page gives");
});

test("a Saturday or a bank holiday tomorrow is called what it is on the night page, not a home day", async () => {
  const big = async (date: string, weekday: string, office: boolean | null) => (await homeLook({ calendar: async () => calendar([five]), goodnight: async () => ({ ...goodnight, tomorrow: { ...goodnight.tomorrow, date, weekday, office } }), wakeAt: () => null })(ask)).night?.tabs[0].body?.big;
  assert.deepEqual([await big("2026-05-16", "Saturday", false), await big("2026-05-25", "Monday", false), await big("2026-05-13", "Wednesday", false), await big("2026-05-16", "Saturday", true)], ["Saturday", "Spring bank holiday", "Home day", "Office day"]);
});

test("a print's day and time to go come from when it finishes, not from a count that was right a few minutes ago", () => {
  const late = printing({ minutesLeft: 60, doneClock: "23:58", doneAt: "2026-05-12T22:58:00Z" });
  const body = printTab(late, new Date("2026-05-12T22:03:00Z"))?.body;
  assert.deepEqual([body?.sub, body?.rows.find(([name]) => name === "Left")], ["Done at about 23:58.", ["Left", "55\u00a0min"]]);
  assert.equal(printTab(late, new Date("2026-05-12T10:00:00Z"))?.body.sub, "Done at about 23:58.");
  assert.equal(printTab(printing({ minutesLeft: 60, doneClock: "00:20", doneAt: "2026-05-12T23:20:00Z" }), new Date("2026-05-12T22:20:00Z"))?.body.sub, "Done at about 00:20 tomorrow.");
});

test("eBay keeps its own small letter at the start of a note's second line", () => {
  assert.equal(homeNotes({ ...quietRead, problems: [{ code: "deals-source", message: "The deal watcher can't check its searches: eBay refused the key." }] }, now, false)[0].since, "eBay refused the key");
});

test("zips that can go in are one note on Home, those that need a chat aren't, and a guest is never told", async () => {
  const waiting = [{ name: "see-zips", why: "ready" }, { name: "heating", why: "clashes" }, { name: "late-trains", why: "builds on" }];
  const said = (patches: typeof waiting, guest = false) => homeNotes({ ...quietRead, patches }, now, guest).map((note) => [note.what, note.since, note.tab, note.tone]);
  assert.deepEqual(said(waiting), [["2 zips are ready to go in", "See zips and Late trains", "patches", "next"]]);
  assert.deepEqual(said(waiting.slice(0, 2)), [["A zip’s ready to go in", "See zips", "patches", "next"]]);
  assert.deepEqual(said(waiting.slice(1, 2)), []);
  let reads = 0;
  const home = homeLook({ ...all, patches: async () => (reads++, waiting) });
  assert.ok(JSON.stringify(await home(ask)).includes("2 zips are ready to go in"));
  assert.ok(!JSON.stringify(await home({ ...ask, guest: true })).includes("zips are ready"));
  assert.equal(reads, 1);
  assert.ok(!JSON.stringify(await homeLook({ ...all, patches: async () => Promise.reject(new Error("disk")) })(ask)).includes("ready to go in"));
});
