import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLoginSessions } from "../auth/sessions.js";
import { londonDay } from "../google/calendar.js";
import type { CalendarEvent, CalendarRead } from "../google/calendar.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import type { Reminder } from "../reminders/reminders.js";
import type { MyLeg, MyRow, MyTrain } from "../trains/my-train.js";
import { createWidget, itemsMost, readMs, rideAgain, rideOf, soonAgain, todayOf, trainOf, usualAgain, type WidgetParts } from "./widget.js";

const tuesday = new Date("2026-11-24T07:30:00Z");
const row = (leaves: string, more: Partial<MyRow> = {}): MyRow => ({ leaves, expected: leaves, late: 0, delayed: false, cancelled: false, bus: false, platform: null, platformWas: null, leaveBy: null, getsIn: null, minutes: null, ...more });
const picked = (one: MyRow, more: Partial<NonNullable<MyTrain["train"]>> = {}): MyTrain["train"] => ({ ...one, onIt: false, stops: null, coaches: null, change: null, ...more });
const his = (more: Partial<MyTrain> = {}): MyTrain => ({ state: "ok", way: "out", from: "Elmfield", via: null, to: "City", checked: "07:30", standIn: false, credit: null, walk: 12, train: picked(row("08:02", { platform: "3", leaveBy: "07:48" })), legs: [], cantSee: false, after: [row("08:17"), row("08:32"), row("08:47")], board: [row("08:02"), row("08:17")], last: null, ...more });
const event = (title: string | null, start: string, end: string, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ account: "personal", title, start, end, allDay: false, kind: "default", tentative: false, location: "a private place", ...more }) as CalendarEvent;
const calendar = (today: CalendarEvent[], tomorrow: CalendarEvent[] = [], more: Partial<CalendarRead> = {}): CalendarRead => ({ source: { state: "ok", why: null }, at: tuesday.toISOString(), today: "2026-11-24", timeZone: "Europe/London", accounts: [], days: [{ date: "2026-11-24", events: today, more: 0 }, { date: "2026-11-25", events: tomorrow, more: 0 }], ...more });
const reminder = (text: string, at: string, more: Partial<Reminder> = {}) => ({ id: text, text, kind: "reminder", mode: null, first: at, at, ...more }) as Reminder;
const parts = (more: Partial<WidgetParts> = {}): WidgetParts => ({ guest: () => false, locked: () => false, talk: true, office: () => true, train: async () => his(), calendar: async () => calendar([event("Stand-up", "2026-11-24T09:30:00Z", "2026-11-24T09:45:00Z")]), reminders: () => [], ...more });

test("a late train says its new time, how late, its platform, when to leave and when it really goes", () => {
  const train = trainOf(his({ train: picked(row("08:02", { expected: "08:09", late: 7, platform: "4", platformWas: "3", leaveBy: "07:55" })) }), tuesday);
  assert.deepEqual(train, { state: "ok", way: "out", checked: "07:30", goes: "2026-11-24T08:09:00.000Z", onIt: false, platformWas: "3", leaveBy: "07:55", before: [], after: [row("08:17"), row("08:32")].map(({ leaves, expected, late, delayed, cancelled, bus, platform }) => ({ leaves, expected, late, delayed, cancelled, bus, platform })), leaves: "08:02", expected: "08:09", late: 7, delayed: false, cancelled: false, bus: false, platform: "4" });
});

test("a cancelled train before his is named, and one after it isn't said to be before", () => {
  const off = (leaves: string) => row(leaves, { cancelled: true, expected: null, late: null });
  const train = trainOf(his({ train: picked(row("08:17")), board: [off("07:20"), off("08:02"), row("08:17"), off("08:32")] }), tuesday);
  assert.deepEqual(train.state === "ok" && train.before, ["08:02"]);
  const none = trainOf(his({ state: "empty", train: null, board: [off("08:02"), off("08:17")], last: "23:10" }), tuesday);
  assert.deepEqual(none, { state: "none", way: "out", cancelled: ["08:02", "08:17"], last: "23:10", gone: false });
});

test("a board that didn't answer is a failure with when it last did, never old times", () => {
  assert.deepEqual(trainOf(his({ state: "failed", checked: "07:12", train: picked(row("08:02")) }), tuesday), { state: "failed", checked: "07:12" });
  assert.deepEqual(trainOf(null, tuesday), { state: "failed", checked: null });
});

test("today is what's left of it, in order, with reminders among the events and all day first", () => {
  const read = calendar([event("Over by now", "2026-11-24T06:00:00Z", "2026-11-24T07:00:00Z"), event("Planning", "2026-11-24T11:00:00Z", "2026-11-24T12:00:00Z"), event("Night shift", "2026-11-23T22:00:00Z", "2026-11-24T08:00:00Z"), event("Conference", "2026-11-24T00:00:00Z", "2026-11-25T00:00:00Z", { allDay: true }), event(null, "2026-11-24T07:00:00Z", "2026-11-24T07:45:00Z")], [event("Dentist", "2026-11-25T08:15:00Z", "2026-11-25T09:00:00Z")]);
  const today = todayOf(read, [reminder("Ring the bank", "2026-11-24T10:00:00Z"), reminder("Gone already", "2026-11-24T07:00:00Z"), reminder("Tomorrow's", "2026-11-25T10:00:00Z"), reminder("A change of mode", "2026-11-24T10:00:00Z", { kind: "mode" })], tuesday);
  assert.deepEqual(today?.items.map((item) => [item.when, item.title, item.on, item.kind]), [["All day", "Conference", false, "event"], ["Till 08:00", "Night shift", true, "event"], ["07:00", "Busy", true, "event"], ["10:00", "Ring the bank", false, "reminder"], ["11:00", "Planning", false, "event"]]);
  assert.equal(today?.tomorrow, "08:15 Dentist");
  assert.equal(JSON.stringify(today).includes("private place"), false, "where an event is never goes to the home screen");
});

test("something that runs over several days says till when, and doesn't stand in for tomorrow's first thing", () => {
  const trip = event("Trip", "2026-11-23T18:00:00Z", "2026-11-26T16:00:00Z");
  const today = todayOf(calendar([trip], [trip, event("Dentist", "2026-11-25T08:15:00Z", "2026-11-25T09:00:00Z")]), [], tuesday);
  assert.deepEqual([today?.items[0].when, today?.tomorrow], ["Till Thursday", "08:15 Dentist"]);
  assert.equal(todayOf(calendar([], [trip]), [], tuesday)?.tomorrow, null);
  assert.equal(todayOf(calendar([], [trip, event("Conference", "2026-11-25T00:00:00Z", "2026-11-26T00:00:00Z", { allDay: true })]), [], tuesday)?.tomorrow, "All day Conference");
});

test("a full day says how many more, and a long name is cut whole", () => {
  const many = Array.from({ length: itemsMost + 3 }, (_, at) => event(`Thing ${at}`, `2026-11-24T1${at % 10}:00:00Z`, `2026-11-24T23:00:00Z`));
  assert.equal(todayOf(calendar(many), [], tuesday)?.more, 3);
  const long = todayOf(calendar([event(`${"a".repeat(79)}\u{1f682}\u{1f682}`, "2026-11-24T10:00:00Z", "2026-11-24T11:00:00Z")]), [], tuesday)?.items[0].title ?? "";
  assert.equal(/[\ud800-\udbff]$/.test(long), false);
});

test("a calendar that didn't answer says so and keeps the reminders", () => {
  const asked = [reminder("Ring the bank", "2026-11-24T10:00:00Z")];
  assert.deepEqual([todayOf(null, asked, tuesday)?.state, todayOf(null, asked, tuesday)?.items.length], ["failed", 1]);
  assert.equal(todayOf(calendar([], [], { source: { state: "failed", why: "it broke" } } as Partial<CalendarRead>), [], tuesday)?.state, "failed");
  assert.equal(todayOf(undefined, asked, tuesday)?.state, "off");
  assert.equal(todayOf(undefined, undefined, tuesday), null);
});

test("guests and a lockdown get nothing private, and nothing is even read", async () => {
  let reads = 0;
  const counted = { train: async () => (reads++, his()), calendar: async () => (reads++, calendar([])) };
  for (const [hidden, more] of [["guest", { guest: () => true }], ["lockdown", { locked: () => true, guest: () => true }]] as const) {
    const answer = await createWidget(parts({ ...counted, ...more }))(tuesday);
    assert.deepEqual([answer.hidden, answer.train, answer.today, answer.off], [hidden, null, null, null]);
  }
  assert.equal(reads, 0);
});

test("guests who arrive while the trains are being read still get nothing", async () => {
  let guests = false;
  const answer = await createWidget(parts({ guest: () => guests, train: async () => ((guests = true), his()) }))(tuesday);
  assert.deepEqual([answer.hidden, answer.train, answer.today], ["guest", null, null]);
});

test("no train on a day off or once he's home, and the phone asks more often only near a train", async () => {
  const near = await createWidget(parts())(tuesday);
  assert.deepEqual([near.train?.state, near.again], ["ok", soonAgain]);
  const early = await createWidget(parts())(new Date("2026-11-24T05:30:00Z"));
  assert.equal(early.again, usualAgain);
  const off = await createWidget(parts({ office: () => false }))(tuesday);
  assert.deepEqual([off.train, off.again, off.today?.items.length], [null, usualAgain, 1]);
  const home = his({ way: "home", train: picked(row("18:04")) });
  assert.equal((await createWidget(parts({ train: async () => home, isIn: () => true }))(tuesday)).train, null);
  assert.notEqual((await createWidget(parts({ train: async () => home, isIn: () => null }))(tuesday)).train, null);
  const holiday = await createWidget(parts({ office: () => false }))(new Date("2026-12-28T09:00:00Z"));
  assert.equal(holiday.off, "Boxing Day (bank holiday)");
});

test("the microphone is on the widget only while talking to Jarvis is switched on", async () => {
  assert.equal((await createWidget(parts())(tuesday)).talk, true);
  assert.equal((await createWidget(parts({ talk: false }))(tuesday)).talk, false);
});

test("the train's live place is never asked for, since that costs a paid read", async () => {
  const asks: unknown[] = [];
  await createWidget(parts({ train: async (_now, ask) => (asks.push(ask), his()) }))(tuesday);
  assert.deepEqual(asks, [{ live: false }]);
});

const offs = Object.fromEntries(["DAILY_SUMMARY", "DEALS", "TRAIN_ALERTS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "MORNING", "SWITCHES", "LOGIN_GUARD", "ALERTS", "HEARTBEAT", "MEMORY_UPLOAD", "FIND_PHONE", "TRAINS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "EVENTS", "MEMORY_INBOX", "REMINDERS", "WEEKLY_REVIEW"].map((name) => [name, "off"]));
test("when the trains or the calendar break, the other still answers", async () => {
  const broken = async () => { throw new Error("no answer"); };
  const noTrains = await createWidget(parts({ train: broken }))(tuesday);
  assert.deepEqual([noTrains.train, noTrains.today?.items.length], [{ state: "failed", checked: null }, 1]);
  const noCalendar = await createWidget(parts({ calendar: broken }))(tuesday);
  assert.deepEqual([noCalendar.train?.state, noCalendar.today?.state], ["ok", "failed"]);
});

const stop = (name: string, booked: string, more: Partial<MyLeg["stops"][number]> = {}): MyLeg["stops"][number] => ({ name, booked, expected: null, late: null, platform: null, cancelled: false, seen: false, me: null, ...more });
const legTo = (stops: MyLeg["stops"], where: Partial<NonNullable<MyLeg["where"]>> | null = null): MyLeg => ({ leaves: stops[0].booked as string, from: stops[0].name, to: stops[stops.length - 1].name, stops, before: 0, where: where === null ? null : { kind: "between", stop: 0, next: 1, fraction: 0.5, reported: true, name: null, nextName: null, ...where }, away: null, reported: null, coaches: null, source: "live" });
const first = [stop("Elmfield", "08:02", { me: "on" }), stop("Oakley", "08:11", { cancelled: true }), stop("Ashby", "08:15", { expected: "08:22" }), stop("Northgate", "08:20", { expected: "08:27", me: "off" })];
const second = [stop("Northgate", "08:35", { me: "on" }), stop("City", "08:50", { expected: "08:52", me: "off" })];
const change = { at: "Northgate", arrives: "08:27", leaves: "08:35", expected: null, platform: "2", platformWas: null, minutes: 8, bus: false, tight: false, fallback: null };

test("on the way it says the next stop, when he gets there and his change, only from what's been seen", () => {
  const on = his({ via: "Northgate", train: picked(row("08:02", { late: 7, expected: "08:09" }), { onIt: true, change }), legs: [legTo(first, { stop: 0, next: 1, fraction: 0.5 }), legTo(second)] });
  assert.deepEqual(rideOf(on, null), { next: { name: "Ashby", time: "08:22" }, arrives: "08:52", late: null, along: 0.5 / 3 / 2, change: { at: "Northgate", leaves: "08:35", platform: "2", tight: false, missed: false, bus: false } });
  const guessed = rideOf({ ...on, legs: [legTo(first, { reported: false }), legTo(second)] }, null);
  assert.deepEqual([guessed?.next, guessed?.along], [null, null], "where the timetable says it should be is never said to be where it is");
  const changed = rideOf({ ...on, legs: [legTo(first, { kind: "arrived", stop: 3, next: null }), legTo(second, { stop: 0, next: 1, fraction: 0.2 })] }, null);
  assert.deepEqual([changed?.next?.name, changed?.along, changed?.change], ["City", 0.6, null]);
});

test("once he's on it, how late it is and his change come from the train as it is now, not as it left", () => {
  const ride = (leg: Partial<MyLeg>, on: Partial<MyLeg["stops"][number]> = {}, off = "08:27") => rideOf(his({ via: "Northgate", train: picked(row("08:02"), { onIt: true, change }), legs: [{ ...legTo([first[0], { ...first[3], expected: off }], {}), ...leg }, legTo([{ ...second[0], ...on }, second[1]])] }), null, 5);
  assert.equal(ride({ reported: { at: "08:17", late: 15 } })?.late, 15);
  assert.equal(ride({ reported: { at: "08:17", late: 15 }, where: null })?.late, null);
  assert.deepEqual(ride({}, { expected: "08:40", platform: "6" })?.change, { at: "Northgate", leaves: "08:40", platform: "6", tight: false, missed: false, bus: false });
  assert.deepEqual([ride({}, {}, "08:30")?.change?.tight, ride({}, {}, "08:30")?.change?.missed], [true, false]);
  assert.equal(ride({}, {}, "08:36")?.change?.missed, true);
  assert.equal(ride({}, { cancelled: true })?.change?.missed, true);
});

test("at the change it still says what to get on until that train has left, and a missed one's times are never his", () => {
  const ride = (where: Parameters<typeof legTo>[1], off = "08:27", on: Partial<MyLeg["stops"][number]> = {}) => rideOf(his({ via: "Northgate", train: picked(row("08:02"), { onIt: true, change }), legs: [legTo([first[0], { ...first[3], expected: off }], { kind: "arrived", stop: 1, next: null }), legTo([{ ...second[0], ...on }, second[1]], where)] }), null, 5);
  const waiting = ride({ kind: "at", stop: 0, next: null, fraction: 0 });
  assert.deepEqual([waiting?.change?.leaves, waiting?.change?.platform, waiting?.next, waiting?.arrives, waiting?.along], ["08:35", "2", null, "08:52", 0.5]);
  assert.equal(ride({ kind: "waiting", stop: null, next: null, reported: false })?.change?.leaves, "08:35");
  const gone = ride({ stop: 0, next: 1, fraction: 0.5 }, "08:38");
  assert.deepEqual([gone?.change?.missed, gone?.next, gone?.arrives, gone?.late], [true, null, null, null]);
  const off = ride({ kind: "at", stop: 0, next: null }, "08:27", { cancelled: true });
  assert.deepEqual([off?.change?.missed, off?.arrives], [true, null]);
});

test("his train cancelled after he set off moves the ride to the next one, before the nudge has noticed", () => {
  const moved = his({ train: picked(row("08:17"), { insteadOf: "08:02" }), board: [row("08:17")], legs: [legTo(first)] });
  assert.notEqual(rideOf(moved, "08:02"), null);
  assert.equal(rideOf(moved, null), null);
});

test("the ride is his own train's, from when he sets off until he's off it", () => {
  const near = his({ legs: [legTo(first)] });
  assert.equal(rideOf(near, null), null);
  assert.deepEqual([rideOf(near, "08:02")?.next, rideOf(near, "08:02")?.arrives], [null, "08:27"]);
  assert.equal(rideOf(near, "07:32"), null, "once he's there the hub has moved on to the next train, which isn't his");
  assert.equal(rideOf(his({ state: "failed" }), "08:02"), null);
});

test("while he's travelling it's asked again every minute, with the train's live place", async () => {
  const asks: unknown[] = [];
  const answer = await createWidget(parts({ going: () => "08:02", train: async (_now, ask) => (asks.push(ask), his({ legs: [legTo(first)] })) }))(tuesday);
  assert.deepEqual([asks, answer.again, answer.ride?.arrives], [[{ live: false }, { live: true }], rideAgain, "08:27"]);
  const slow = await createWidget(parts({ going: () => "08:02", train: async (_now, ask) => { if (ask.live) throw new Error("no more reads today"); return his(); } }))(tuesday);
  assert.equal(slow.train?.state, "ok");
  const failed = await createWidget(parts({ going: () => "08:02", train: async () => his({ state: "failed", train: null }) }))(tuesday);
  assert.deepEqual([failed.train?.state, failed.again], ["failed", rideAgain]);
  assert.equal((await createWidget(parts({ going: () => "08:02", guest: () => true }))(tuesday)).ride, null);
});

test("a live read that never comes back leaves the times the board gave", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const asked = createWidget(parts({ going: () => "08:02", train: (_now, ask) => (ask.live ? new Promise<MyTrain>(() => {}) : Promise.resolve(his())) }))(tuesday);
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
  t.mock.timers.tick(readMs);
  const answer = await asked;
  assert.deepEqual([answer.train?.state, answer.ride !== null, answer.again], ["ok", true, rideAgain]);
});

const env = { ...offs, API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", LOGIN_SESSIONS: "on", LOCKDOWN: "on", MODES: "on" };

test("the app's own login reads it, the hub's token doesn't, and guests and a lockdown reach it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "widget-"));
  const config = readConfig(env);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  const app = await buildApp({ logger: false, config, modes, lockdown, loginSessions: createLoginSessions({ file: join(dir, "sessions.json") }) });
  const login = await app.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "https", "user-agent": "Mozilla/5.0 (Linux; Android 16; Pixel 7; wv) Chrome/140 Mobile HomeHubApp/1" }, payload: { token: env.API_TOKEN } });
  const cookies = Object.fromEntries(login.cookies.filter((one) => one.value !== "").map((one) => [one.name, one.value]));
  const read = () => app.inject({ method: "GET", url: "/widget", cookies });
  const open = await read();
  assert.deepEqual([open.statusCode, open.headers["cache-control"], open.json().hidden], [200, "no-store", null]);
  assert.equal((await app.inject({ method: "GET", url: "/widget", headers: { authorization: `Bearer ${env.API_TOKEN}` } })).statusCode, 403);
  assert.equal((await app.inject({ method: "GET", url: "/widget" })).statusCode, 401);
  const listed = (await app.inject({ method: "GET", url: "/auth/sessions", cookies })).json().sessions as { label: string }[];
  assert.deepEqual(listed.map((one) => one.label), ["Android phone \u00b7 Home Hub app"]);
  assert.equal((await app.inject({ method: "POST", url: "/mode", cookies, payload: { mode: "guest", by: "phone" } })).statusCode, 200);
  assert.equal((await read()).json().hidden, "guest");
  assert.equal((await app.inject({ method: "POST", url: "/lockdown", cookies, payload: { by: "phone" } })).statusCode, 200);
  assert.equal((await read()).json().hidden, "lockdown");
  await app.close();
});

test("a train home he picked is his ride, past midnight on a day he isn't in too, and a lockdown takes no pick", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-27T23:45:00Z") });
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ generatedAt: "now", crs: "BBB", locationName: "City", filterLocationName: "Elmfield", trainServices: [{ std: "23:50", etd: "On time", platform: "3", isCancelled: false, destination: [{ locationName: "Elmfield", crs: "AAA" }] }] }), { headers: { "content-type": "application/json" } }));
  const dir = mkdtempSync(join(tmpdir(), "widget-"));
  const config = readConfig({ ...env, TRAINS: "on", RAIL_DATA_KEY: "k", NTFY_TOPIC: "test-topic", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/test-board", TRAIN_ALERTS: "on", TRAIN_ALERT_DAYS: "fri", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45", TRAINS_HOME: "on", TRAINS_HOME_WINDOW: "17:00-18:30", TRAINS_HOME_REMINDER: "16:45", OFFICE_DAYS: "fri" });
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  const office = { officeToday: (now: Date) => londonDay(now) === "2026-11-27" } as unknown as Parameters<typeof buildApp>[0]["office"];
  const app = await buildApp({ logger: false, config, lockdown, office, loginSessions: createLoginSessions({ file: join(dir, "sessions.json") }) });
  const login = await app.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "https" }, payload: { token: env.API_TOKEN } });
  const cookies = Object.fromEntries(login.cookies.filter((one) => one.value !== "").map((one) => [one.name, one.value]));
  const pick = (leaves: string | null) => app.inject({ method: "POST", url: "/trains/home", cookies, payload: { leaves } });
  const read = async () => (await app.inject({ url: "/widget", cookies })).json();
  assert.equal((await read()).ride, null);
  assert.deepEqual([(await pick("23:50")).json().on, (await read()).ride !== null], ["23:50", true]);
  t.mock.timers.setTime(Date.parse("2026-11-28T00:05:00Z"));
  const past = await read();
  assert.deepEqual([past.train?.leaves, past.train?.onIt, past.ride !== null], ["23:50", true, true]);
  assert.equal((await pick(null)).statusCode, 200);
  assert.deepEqual([(await read()).train, (await read()).ride], [null, null]);
  await app.inject({ method: "POST", url: "/lockdown", cookies, payload: { by: "phone" } });
  assert.equal((await pick("23:50")).statusCode, 423);
  await app.close();
});
