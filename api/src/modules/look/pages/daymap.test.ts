import assert from "node:assert/strict";
import { test } from "node:test";
import type { CommuteView } from "../../commute/log.js";
import { monthLines, monthStats } from "../../commute/month.js";
import type { CommuteJourney } from "../../commute/record.js";
import type { DayMapWhole } from "../../daymap/daymap.js";
import type { DrawnPoint, Leg } from "../../daymap/draw.js";
import { eventKinds, titleFor, type EventKind, type Facts, type HubEvent } from "../../events/feed.js";
import type { CalendarDay, CalendarEvent } from "../../google/calendar.js";
import type { GoodnightPage } from "../../goodnight/goodnight.js";
import type { LeaveView } from "../../trains/leave.js";
import type { LookAsk, LookPage } from "../types.js";
import { gapWords, spanWords } from "../day-bits.js";
import { minutesTill, sleepWords, wakesTomorrow } from "../day-night.js";
import { beadsOf, neededWords, thingsOf } from "../day-things.js";
import { daymapLook, startKey, type DaymapParts } from "./daymap.js";

const day = "2026-05-12";
const at = (clock: string, on = day) => new Date(`${on}T${clock}:00.000+01:00`);
const ask = (clock: string, on = day): LookAsk => ({ tab: null, guest: false, now: at(clock, on), picked: null });
const minute = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const leg = (kind: Leg["kind"], from: string, to: string, metres: number): Leg => ({ kind, from: minute(from), to: minute(to), metres });

type Stop = [id: string, name: string, from: string, to: string | null];
const officeDay: Stop[] = [["home", "Home", "00:00", "07:32"], ["work", "The office", "08:32", "12:52"], ["cafe", "Bakehouse", "12:58", "13:20"], ["work", "The office", "13:25", "17:32"], ["home", "Home", "18:28", "18:40"], ["pitch", "Millbank Pitches", "19:00", "19:58"], ["home", "Home", "20:24", null]];
const officeLegs = [leg("walk", "07:32", "07:43", 900), leg("ride", "07:46", "08:18", 21_000), leg("walk", "08:18", "08:32", 1_000), leg("walk", "12:52", "12:58", 550), leg("walk", "13:20", "13:25", 550), leg("walk", "18:40", "19:00", 1_600), leg("walk", "19:58", "20:24", 1_600)];

function wholeOf(stops: Stop[], now: string | null, legs: Leg[] = officeLegs): DayMapWhole {
  const until = now === null ? 1440 : minute(now);
  const seen = stops.filter((stop) => minute(stop[2]) <= until);
  const drawing: DrawnPoint[] = seen.flatMap((stop, index) => [{ m: minute(stop[2]), x: 100 + index * 90, y: 100 + (index % 3) * 90, k: "walk" as const }]);
  return {
    view: { kind: "daymap", guest: false, day, today: now !== null, length: 1440, now: now === null ? null : until, drawing, stops: seen.map(([id, name, from, to], index) => ({ name, home: id === "home", from: minute(from), to: to === null || minute(to) > until ? null : minute(to), x: 100 + index * 90, y: 100 + (index % 3) * 90 })), strip: [], hours: { jarvis: [], pages: [], songs: [], commits: [] }, modes: [], totals: { rideMinutes: 0, walkMetres: 0, away: null, points: seen.length }, sources: { music: "off", games: "off", commits: "off", modes: "off" } },
    legs: legs.filter((one) => one.to <= until),
    places: seen.map((stop) => stop[0]),
  };
}

const event = (title: string, from: string, to: string, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ account: "a", title, start: at(from).toISOString(), end: at(to).toISOString(), allDay: false, kind: "event", tentative: false, location: null, ...more });
const calendarOf = (...events: CalendarEvent[]): CalendarDay => ({ date: day, events, more: 0 });
const standUp = event("Stand-up", "09:30", "09:45");
const review = event("Sprint review", "14:00", "15:00");
const football = event("Five-a-side", "19:00", "20:00", { guests: { yes: 9, asked: 10 } });

const journey = (on: string, more: Partial<CommuteJourney> = {}): CommuteJourney => ({ day: on, way: "morning", planned: "07:44", taken: "07:44", by: "tap", late: 0, cancelled: false, change: null, lost: 0, platform: "1", ride: 32, tram: null, trains: [{ due: "07:44", late: 0, cancelled: false }, { due: "07:59", late: 9, cancelled: false }], ...more });
function commuteOf(journeys: CommuteJourney[], month = "2026-05"): CommuteView {
  return { at: at("21:40").toISOString(), month, lateFrom: 5, stats: monthStats(month, journeys), months: monthLines(month, journeys), journeys: journeys.filter((one) => one.day.startsWith(month)).reverse(), today: [], kept: { journeys: journeys.length, from: null }, trams: "not counted" };
}

const hubEvent = (kind: EventKind, clock: string, facts: Facts = {}, on = day): HubEvent => ({ seq: 1, at: at(clock, on).toISOString(), kind, audience: eventKinds[kind], title: titleFor(kind, facts), facts });
const isFootball = (one: Pick<CalendarEvent, "title">) => /five-a-side/i.test(one.title ?? "");
const night = (more: Partial<GoodnightPage> = {}): GoodnightPage => ({ kind: "goodnight", at: at("21:40").toISOString(), guest: false, today: { date: day, weekday: "Tuesday", office: true, items: [{ time: "09:30", title: "Stand-up", note: null, kind: "event", done: true }, { time: "17:51", title: "17:51 train home", note: null, kind: "train", done: true }], more: 0 }, tomorrow: { date: "2026-05-13", weekday: "Wednesday", office: false, items: [{ time: "09:30", title: "Stand-up", note: null, kind: "event", done: false }], more: 0, afternoon: { items: [{ time: "12:30", title: "Dentist", note: null, kind: "event", done: false }], more: 0, freeFrom: null }, first: "09:30" }, wake: null, line: "", sources: { calendar: "ok", office: "ok", reminders: "ok", trains: "ok" }, ...more });

const full = (now: string | null, more: DaymapParts = {}): DaymapParts => ({
  map: async () => wholeOf(officeDay, now),
  work: "work",
  calendar: async () => calendarOf(standUp, review, football),
  commute: async (_now, month) => commuteOf([journey("2026-05-11"), journey("2026-05-08"), journey(day)], month),
  stations: async () => ({ from: "Elmfield", to: "City station" }),
  events: () => [],
  football: isFootball,
  goodnight: async () => night(),
  ...more,
});
const read = async (parts: DaymapParts, clock: string, on = day): Promise<LookPage> => (daymapLook(parts) as NonNullable<ReturnType<typeof daymapLook>>)(ask(clock, on));
const tabOf = (page: LookPage, name: string) => page.tabs.find((tab) => tab.name === name);
const said = (page: LookPage, name: string) => {
  const body = tabOf(page, name)?.body;
  return body === null || body === undefined ? null : [body.kick, body.big, body.sub, body.rows];
};
const plain = (value: unknown) => JSON.parse(JSON.stringify(value).replace(/\u00a0/g, " "));

test("an office day with football is four bits, then the commute, what happened and goodnight, each with its time", async () => {
  const page = await read(full("21:40", { score: async () => ({ us: 6, them: 4 }) }), "21:40");
  assert.deepEqual(page.tabs.map((tab) => [tab.id, tab.name, tab.chip]), [["stopa", "Train in", "07:44"], ["stopb", "The office", "08:32"], ["stopc", "Lunch", "12:52"], ["stopd", "Five-a-side", "19:00"], ["commute", "My commute", "May"], ["today", "What happened", "All day"], ["goodnight", "Goodnight", "Night"]]);
  assert.deepEqual([page.title, page.under, page.bar, page.opens], ["Your day", "Tuesday 12 May", "steps", "stopd"]);
  assert.deepEqual(plain(said(page, "Train in")), ["This morning", "32 min", "Elmfield to City station, on time.", [["Left home", "07:32"], ["Platform", "1"], ["Got in", "about 08:18"]]]);
  assert.deepEqual(plain(said(page, "The office")), ["The office", "9 hours", "Two things in your calendar. Longest gap was 4 h 15.", [["Got there", "08:32"], ["Left", "17:32"], ["In your calendar", "2"]]]);
  assert.deepEqual(plain(said(page, "Lunch")), ["Bakehouse", "33 min out", "The only time you left the office.", [["Walked", "1.1 km"], ["Back by", "13:25"]]]);
  assert.deepEqual(plain(said(page, "Five-a-side")), ["Five-a-side", "Won 6–4", "Home by 20:24.", [["At the pitch", "58 minutes"], ["Walked there", "1.6 km"]]]);
});

test("with guests here the page is only its name: nothing is read and nothing of his day is on it", async () => {
  const make = daymapLook(full("16:10")) as NonNullable<ReturnType<typeof daymapLook>>;
  const page = await make({ ...ask("16:10"), guest: true });
  assert.deepEqual([page.title, page.under, page.tabs], ["Your day", "Private while guests are here", []]);
});

test("the map is sent once, named only by his saved places, and nothing on the page is a coordinate, a street or a scale", async () => {
  const page = await read(full("21:40"), "21:40");
  const maps = page.tabs.filter((tab) => tab.body?.draw?.map !== undefined);
  assert.deepEqual(maps.map((tab) => tab.id), ["stopa"]);
  const map = maps[0].body?.draw?.map as { places: { name: string }[]; pieces: { p: number[][] }[] };
  assert.deepEqual(map.places.map((place) => place.name).sort(), ["Bakehouse", "Home", "Millbank Pitches", "The office"]);
  assert.ok(map.pieces.flatMap((piece) => piece.p).every(([x, y]) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x <= 1000 && y >= 0 && y <= 560));
  assert.doesNotMatch(JSON.stringify(page), /"(lat|lon|scale|north|location)"/);
  assert.equal(map.places[(page.tabs[1].body?.draw as { at: number }).at].name, "The office", "the office's tab lights the office");
});

test("football he hasn't told the score of asks how it went, with how long he was there; with no trail it's only over", async () => {
  assert.deepEqual(plain(said(await read(full("21:40"), "21:40"), "Five-a-side")).slice(1, 3), ["58 min", "How did you get on? Tell me the score. Home by 20:24."]);
  assert.deepEqual(plain(said(await read(full("21:40", { map: undefined }), "21:40"), "Five-a-side")), ["Five-a-side", "All done", "How did you get on? Tell me the score.", [["Ended", "20:00"]]]);
  for (const [us, them, big] of [[4, 6, "Lost 4–6"], [5, 5, "Drew 5–5"]] as const) assert.equal(said(await read(full("21:40", { score: async () => ({ us, them }) }), "21:40"), "Five-a-side")?.[1], big);
});

test("in the middle of the day it opens at the bit he's in, counts it so far, and what's coming says when to leave", async () => {
  const parts = full("14:10", { leaveBy: async () => new Map([[startKey(football), "18:40"]]) });
  const page = await read(parts, "14:10");
  assert.equal(page.opens, "stopc");
  assert.deepEqual(plain(said(page, "The office")), ["The office", "5 h 38 so far", "You’re still there. Two things in your calendar.", [["Got there", "08:32"], ["In your calendar", "2"]]]);
  assert.equal(plain(said(page, "Lunch"))[2], "The only time you’ve left the office.");
  assert.deepEqual(plain(said(page, "Five-a-side")), ["Today at 19:00", "Five-a-side", "Leave by 18:40.", [["Ends", "20:00"], ["Coming", "9 of 10"]]]);
  assert.equal(plain(said(await read(full("14:10"), "14:10"), "Five-a-side"))[2], "In about five hours.");
});

test("a train that was only his usual one is said to be, a late one says how late, and a cancelled one is named", async () => {
  const parts = full("21:40", { commute: async () => commuteOf([journey(day, { by: "usual", taken: "07:59", planned: "07:44", late: 26, cancelled: true, platform: null, ride: null })]) });
  const body = plain(said(await read({ ...parts, map: async () => wholeOf(officeDay, "21:40", []) }, "21:40"), "Train in"));
  assert.deepEqual(body, ["This morning", "07:59", "Elmfield to City station, 26 min late. The 07:44 was cancelled. Your usual train.", [["Left home", "07:32"]]]);
});

test("before he's left, the train in is what to leave for", async () => {
  const leave: LeaveView = { state: "waiting", day, usual: "07:44", train: "07:44", expected: "On time", platform: "1", usualCancelled: false, leaveAt: "07:32", lastCall: null, stoppedBy: null, board: "live" };
  const page = await read(full("07:10", { leave: () => leave, commute: async () => commuteOf([]) }), "07:10");
  assert.deepEqual(plain(said(page, "Train in")), ["Your train in", "07:44", "Elmfield to City station, on time.", [["Leave by", "07:32"], ["Platform", "1"]]]);
  assert.equal(page.opens, "stopa");
});

test("a train nobody saw him get isn't one he got: it's still only his train, and it goes once he's seen to have stayed in", async () => {
  const leave: LeaveView = { state: "waiting", day, usual: "07:44", train: "07:44", expected: "07:51", platform: "1", usualCancelled: false, leaveAt: "07:32", lastCall: null, stoppedBy: null, board: "live" };
  const home: Stop[] = [["home", "Home", "00:00", null]];
  const parts = (now: string, map: DaymapParts["map"] = async () => wholeOf(home, now, [])) => full(now, { map, leave: () => leave, commute: async () => commuteOf([]), calendar: async () => calendarOf() });
  assert.deepEqual(plain(said(await read(parts("07:48"), "07:48"), "Train in")), ["Your train in", "07:44", "Elmfield to City station, 7 min late.", [["Leave by", "07:32"], ["Platform", "1"]]], "a late one can still be caught");
  assert.deepEqual(plain(said(await read(parts("07:55"), "07:55"), "Train in")), ["Your train in", "07:44", "Elmfield to City station.", [["Platform", "1"]]]);
  assert.equal(tabOf(await read(parts("08:20"), "08:20"), "Train in"), undefined);
  assert.equal(said(await read(parts("11:00", undefined), "11:00"), "Train in")?.[0], undefined);
  assert.equal(said(await read({ ...parts("11:00"), map: undefined }, "11:00"), "Train in")?.[0], "Your train in", "with no trail there's no telling, so nothing's claimed");
});

test("a phone that's gone quiet is said to have, and he's never said to be still somewhere on its old word", async () => {
  const quietSince = (stops: Stop[], now: string | null, last: string | null) => {
    const whole = wholeOf(stops, now, []);
    return { ...whole, view: { ...whole.view, drawing: last === null ? [] : [{ m: 0, x: 1, y: 1, k: "walk" as const }, { m: minute(last), x: 1, y: 1, k: "walk" as const }] } };
  };
  const sub = async (stops: Stop[], now: string, last: string | null, name: string) => plain(said(await read({ map: async () => quietSince(stops, now, last), work: "work" }, now), name))?.[2];
  const office: Stop[] = [["home", "Home", "00:00", "07:32"], ["work", "The office", "08:32", null]];
  assert.equal(await sub(office, "13:00", "11:00", "The office"), "You\u2019re still there.");
  assert.equal(await sub(office, "13:01", "11:00", "The office"), "Your phone last said so at 11:00.");
  const home: Stop[] = [["home", "Home", "00:00", null]];
  assert.equal(await sub(home, "16:00", "15:30", "Home"), "You haven\u2019t been anywhere yet.");
  assert.equal(await sub(home, "16:00", "10:05", "Home"), "Your phone last said so at 10:05.");
  assert.equal(await sub(home, "16:00", null, "Home"), "Your phone hasn\u2019t said where you are today.");
  const gone = await read({ map: async () => quietSince(home, null, "10:05") }, "00:40", "2026-05-13");
  assert.equal(said(gone, "Home")?.[2], "Your phone last said so at 10:05.", "nor did he stay in all day because it stopped");
  assert.equal(gone.tabs[0].chip, "All day");
});

test("how long till something is only near when it's near, and something that lasts days says the day it ends", async () => {
  const inWords = async (now: string, to: CalendarEvent) => plain(said(await read({ calendar: async () => calendarOf(to) }, now), to.title as string))?.[2];
  assert.deepEqual([await inWords("16:00", football), await inWords("16:20", football), await inWords("17:56", football), await inWords("18:30", football)], ["In three hours.", "In about two and a half hours.", "In an hour.", "In 30 minutes."]);
  const trip = event("Trip", "12:00", "12:00", { end: at("09:00", "2026-05-14").toISOString() });
  assert.equal(await inWords("13:00", trip), "Till Thursday.");
  assert.deepEqual(plain(said(await read({ calendar: async () => calendarOf(trip) }, "11:00"), "Trip"))?.[3], [["Ends", "Thursday"]]);
});

test("a day at home has no train, office or lunch, only what was on; nothing yet says the day's just starting", async () => {
  const home: Stop[] = [["home", "Home", "00:00", null]];
  const page = await read(full("16:00", { map: async () => wholeOf(home, "16:00", []), commute: async () => commuteOf([]), calendar: async () => calendarOf(event("Dentist", "12:30", "13:00")) }), "16:00");
  assert.deepEqual(page.tabs.slice(0, 2).map((tab) => tab.name), ["Home", "Dentist"]);
  assert.deepEqual(plain(said(page, "Dentist")).slice(0, 2), ["12:30 to 13:00", "Dentist"]);
  const early = await read(full("06:30", { map: async () => wholeOf(home, "06:30", []), commute: async () => commuteOf([]), calendar: async () => calendarOf() }), "06:30");
  assert.deepEqual([early.tabs[0].name, early.tabs[0].body?.state, early.tabs[0].body?.big], ["Today", "empty", "Just starting"]);
});

test("another place he went is a bit of its own, and only the four that matter most are kept, in the order they happened", async () => {
  const busy: Stop[] = [...officeDay.slice(0, 5), ["shop", "The Old Mill", "18:32", "18:50"], ["home", "Home", "19:10", null]];
  const page = await read(full("21:40", { map: async () => wholeOf(busy, "21:40", officeLegs.slice(0, 5)), calendar: async () => calendarOf(standUp) }), "21:40");
  assert.deepEqual(page.tabs.slice(0, 4).map((tab) => tab.name), ["Train in", "The office", "Lunch", "The Old Mill"]);
  const more = await read(full("21:40", { calendar: async () => calendarOf(event("Early call", "07:00", "07:15"), football, event("Film", "21:00", "23:00")) }), "21:40");
  assert.equal(more.tabs.findIndex((tab) => tab.id === "commute"), 4);
  assert.deepEqual(more.tabs.slice(0, 4).map((tab) => tab.id), ["stopa", "stopb", "stopc", "stopd"]);
});

test("hours away in the middle of an office day aren't counted as hours there, and a lunch is", async () => {
  const split: Stop[] = [["home", "Home", "00:00", "08:00"], ["work", "The office", "09:20", "10:00"], ["shop", "The Old Mill", "10:50", "15:30"], ["work", "The office", "16:10", "17:00"], ["home", "Home", "18:00", null]];
  assert.equal(plain(said(await read(full("21:40", { map: async () => wholeOf(split, "21:40", []) }), "21:40"), "The office"))?.[1], "1 h 30");
  assert.equal(plain(said(await read(full("16:20", { map: async () => wholeOf(split, "16:20", []) }), "16:20"), "The office"))?.[1], "50 min so far");
  assert.equal(plain(said(await read(full("21:40"), "21:40"), "The office"))?.[1], "9 hours");
});

test("the office is his longest weekday stay when no work place is set, and never at a weekend or for a short one", async () => {
  assert.equal((await read(full("21:40", { work: null }), "21:40")).tabs[1].name, "The office");
  const short: Stop[] = [["home", "Home", "00:00", "10:00"], ["shop", "The Old Mill", "10:20", "11:00"], ["home", "Home", "11:20", null]];
  const page = await read(full("21:40", { work: null, map: async () => wholeOf(short, "21:40", []), calendar: async () => calendarOf(), commute: async () => commuteOf([]) }), "21:40");
  assert.deepEqual(page.tabs[0].body?.rows.map((row) => row[0]), ["Got there", "Left"]);
});

test("past midnight it's still the day just gone, whole, and it opens at goodnight; from four it's today", async () => {
  const asked: string[] = [];
  const parts = full(null, { map: async (choice) => (asked.push(choice), wholeOf(officeDay, null)), calendar: async (on) => (asked.push(on), calendarOf(football)), events: (on) => (asked.push(on), []) });
  const page = await read(parts, "00:40", "2026-05-13");
  assert.deepEqual([asked, page.under, page.opens], [["yesterday", day, day], "Tuesday 12 May", "goodnight"]);
  asked.length = 0;
  const unseen = await read({ calendar: async () => null }, "00:40", "2026-05-13");
  assert.deepEqual([unseen.tabs[0].body?.big, unseen.tabs[0].body?.sub], ["A quiet one", "I didn’t see much of it."], "it never says he stayed in when it doesn't know");
  assert.deepEqual([unseen.tabs[0].name, unseen.tabs[0].chip, unseen.tabs[0].body?.kick], ["Tuesday", "All day", "All day"], "a day that's over isn't today so far");
  await read(parts, "04:00", "2026-05-13");
  assert.deepEqual(asked, ["today", "2026-05-13", "2026-05-13"]);
});

test("with no trail the day is beads on a line; a trail that can't be read says so and the rest still shows", async () => {
  const none = await read(full("21:40", { map: undefined }), "21:40");
  assert.match(tabOf(none, "What happened")?.body?.sub ?? "", /^Nothing to tell you yet\./);
  assert.equal(tabOf(await read(full(null, { map: undefined }), "00:40", "2026-05-13"), "What happened")?.body?.sub, "Nothing to tell you about that day.");
  assert.ok(none.tabs.slice(0, -3).every((tab) => tab.body?.draw?.kind === "line" && Array.isArray(tab.body.draw.beads)));
  const lost = await read(full("21:40", { map: async () => { throw new Error("no disk"); } }), "21:40");
  assert.match(lost.tabs[0].body?.sub ?? "", /I can’t see where you’ve been today\./);
  const bare = await read({ map: async () => { throw new Error("no disk"); } }, "21:40");
  assert.deepEqual([bare.tabs.length, bare.tabs[0].body?.state, bare.tabs[0].body?.draw], [1, "failed", null]);
});

test("each tab is there only with something behind it, and one failing source takes its own tab and no other", async () => {
  assert.equal(daymapLook({}), undefined);
  assert.equal(daymapLook({ work: "work", past: () => [] }), undefined);
  const only = await read({ goodnight: async () => night() }, "21:40");
  assert.deepEqual(only.tabs.map((tab) => tab.id), ["goodnight"]);
  const broken = await read(full("21:40", { commute: async () => { throw new Error("bad file"); }, events: () => { throw new Error("no"); }, goodnight: async () => { throw new Error("no"); } }), "21:40");
  assert.deepEqual(broken.tabs.slice(-3).map((tab) => tab.body?.state), ["failed", "failed", "failed"]);
  assert.equal(said(broken, "The office")?.[1], "9\u00a0hours");
});

test("my commute counts the month, says so when some weren't seen, and shows last month until this one has a journey", async () => {
  const kept = [journey("2026-05-07", { trains: [{ due: "07:44", late: 0, cancelled: false }, { due: "07:59", late: 9, cancelled: false }] }), journey("2026-05-08"), journey("2026-05-11", { late: 38, lost: 38 }), journey(day, { taken: null, by: null, late: null, lost: null, ride: null })];
  const page = await read(full("21:40", { commute: async (_now, month) => commuteOf(kept, month) }), "21:40");
  assert.deepEqual(plain(said(page, "My commute")), ["Your commute this month", "2 of 3", "On time, of the ones I saw.", [["Lost to delays", "38 min"], ["Best train", "the 07:44"], ["Worst", "the 07:59"]]]);
  assert.deepEqual((tabOf(page, "My commute")?.body?.draw?.marks as { state: string }[]).map((mark) => mark.state), ["ok", "ok", "late", "unknown"]);
  const first = await read(full("21:40", { commute: async (_now, month) => commuteOf([journey("2026-04-30")], month) }), "21:40");
  assert.deepEqual([tabOf(first, "My commute")?.chip, said(first, "My commute")?.[0]], ["Apr", "Your commute in April"]);
  const none = await read(full("21:40", { commute: async () => commuteOf([]) }), "21:40");
  assert.equal(tabOf(none, "My commute")?.body?.state, "empty");
});

test("what happened joins apps that stopped together, leaves out the hub's own noise, and keeps the worst six in order", async () => {
  const events = [hubEvent("hub.started", "01:00"), hubEvent("note.arrived", "02:00", { count: 1 }), hubEvent("backup.ran", "02:21", { ok: true }), hubEvent("deal.found", "14:05", { count: 1 }), hubEvent("container.stopped", "17:52", { name: "jellyfin" }), hubEvent("container.stopped", "17:58", { name: "qbittorrent" }), hubEvent("container.stopped", "19:30", { name: "jellyfin" }), hubEvent("lookup.finished", "18:10", { sites: 3 }), hubEvent("print.finished", "20:10", { minutes: 90 })];
  const page = await read(full("21:40", { events: () => events, changed: () => [at("16:00").toISOString()] }), "21:40");
  assert.deepEqual(plain(said(page, "What happened")), ["Around the hub", "9 things", "The server needed you twice.", [["From the server", "3"], ["From Jarvis", "2"], ["Deals", "1"]]]);
  const beads = tabOf(page, "What happened")?.body?.draw?.beads as { time: string; name: string; on: boolean }[];
  assert.deepEqual(beads.map((bead) => [bead.time, bead.name, bead.on]), [["17:52", "2 apps down", false], ["18:10", "Looked it up", false], ["18:28", "You got in", false], ["19:30", "Jellyfin down", true], ["20:10", "Print done", false], ["20:24", "You got in", false]]);
  assert.equal(beadsOf(thingsOf([hubEvent("deal.found", "14:05", { count: 1 }), hubEvent("deal.found", "14:09", { count: 1 })])).length, 1, "the same thing again within ten minutes is one");
  assert.equal(tabOf(await read(full("21:40", { map: undefined }), "21:40"), "What happened")?.body?.state, "empty");
});

test("an app with a long name still says what's wrong with it", () => {
  const names = beadsOf(thingsOf([hubEvent("container.unhealthy", "18:00", { name: "qbittorrent" }), hubEvent("container.unhealthy", "19:00", { name: "openwakeword" }), hubEvent("container.unhealthy", "20:00", { name: "api" }), hubEvent("container.stopped", "21:00", { name: "qbittorrent" })])).map((one) => one.name);
  assert.deepEqual(names, ["qBittorr\u2026 unwell", "The wake\u2026 unwell", "The hub unwell", "qBittorre\u2026 down"]);
  assert.ok(names.every((name) => name.length <= 16));
});

test("apps that only run while Jarvis does aren't down when he quits, and ones that should always be up still are", () => {
  const stopped = (names: string[]) => thingsOf(names.map((name) => hubEvent("container.stopped", "20:20", { name })));
  assert.deepEqual(stopped(["jarvis", "ears", "whisper", "kokoro", "openwakeword", "piper"]), []);
  assert.equal(neededWords(stopped(["ears", "whisper"])), "Nothing went wrong.");
  assert.deepEqual(stopped(["ears", "jellyfin", "whisper"]).map((one) => one.name), ["Jellyfin down"]);
  assert.equal(thingsOf([hubEvent("container.unhealthy", "20:20", { name: "api" })])[0].name, "The hub unwell", "by the server page's name for it");
  assert.equal(thingsOf([hubEvent("container.unhealthy", "20:20", { name: "openwakeword" })])[0].name, "The wake word unwell");
});

test("the sleep left is said right when it's short, and not at all in the daytime", () => {
  assert.deepEqual([sleepWords("07:45", 23 * 60), sleepWords("07:00", 6 * 60), sleepWords("07:00", 6 * 60 + 20), sleepWords("07:00", 22 * 60), sleepWords("07:00", 9 * 60)], ["8\u00a0h\u00a045 if you go now", "1\u00a0hour if you go now", "40\u00a0min if you go now", "9\u00a0hours if you go now", null]);
});

test("goodnight says tomorrow's kind of day and only wakes him when it will; sleep and held alerts only when true", async () => {
  const parts = full("21:40", { wakeAt: () => "07:45", mode: () => "bedtime", held: () => 3, bedtimeFrom: 23 * 60, lights: () => ({ fading: { kind: "wind", percent: 40 }, wake: null, wind: null, waits: [], paused: null }) });
  const page = await read(parts, "23:00");
  assert.equal(page.opens, "goodnight");
  assert.equal(tabOf(page, "Goodnight")?.chip, "23:00");
  assert.deepEqual(plain(said(page, "Goodnight")), ["Goodnight", "Sleep well", "Tomorrow’s a home day. I’ll wake you at 07:45.", [["Sleep", "8 h 45 if you go now"], ["Lights", "fading down"], ["Held back", "3 alerts"]]]);
  const draw = tabOf(page, "Goodnight")?.body?.draw as { out: { name: string }[]; in: { name: string }[] };
  assert.deepEqual([draw.out.map((one) => one.name), draw.in.map((one) => one.name)], [["Stand-up", "Train home"], ["Stand-up", "Dentist"]]);
  const quiet = plain(said(await read(full("14:10", { held: () => 3 }), "14:10"), "Goodnight"));
  assert.deepEqual(quiet, ["Tomorrow", "Home day", "The first thing’s at 09:30.", []], "in the afternoon it's about tomorrow, with no wake time, no sleep and nothing held");
});

test("goodnight calls a weekend or a holiday by its name, not a home day, unless he's in the office", async () => {
  const tomorrow = async (date: string, weekday: string, office: boolean | null) => {
    const page = night();
    const parts = { goodnight: async () => ({ ...page, tomorrow: { ...page.tomorrow, date, weekday, office } }) };
    return [said(await read(parts, "14:00"), "Goodnight")?.[1], String(said(await read(parts, "22:00"), "Goodnight")?.[2]).split(". ")[0]];
  };
  assert.deepEqual(await tomorrow("2026-05-16", "Saturday", false), ["Saturday", "Tomorrow\u2019s Saturday"]);
  assert.deepEqual(await tomorrow("2027-01-01", "Friday", false), ["New Year\u2019s Day", "Tomorrow\u2019s New Year\u2019s Day"]);
  assert.deepEqual(await tomorrow("2026-05-25", "Monday", false), ["Spring bank holiday", "Tomorrow\u2019s Spring bank holiday"]);
  assert.deepEqual(await tomorrow("2026-05-16", "Saturday", true), ["Office day", "Tomorrow\u2019s an office day"]);
  assert.deepEqual(await tomorrow("2026-05-14", "Thursday", false), ["Home day", "Tomorrow\u2019s a home day"]);
  assert.deepEqual((await tomorrow("2026-05-14", "Thursday", null))[0], "Thursday");
});

test("tomorrow with only an all-day thing isn't empty, and past midnight what's gone or left over from last night isn't coming", async () => {
  const page = night();
  const item = (time: string | null, title: string, note: string | null = null) => ({ time, title, note, kind: "event" as const, done: false });
  const read1 = async (items: ReturnType<typeof item>[], first: string | null, clock: string, on = day) => {
    const body = tabOf(await read({ goodnight: async () => ({ ...page, tomorrow: { ...page.tomorrow, office: null, items, afternoon: null, first } }) }, clock, on), "Goodnight")?.body;
    return [body?.sub, (body?.draw?.in as { time: string; name: string }[]).map((one) => `${one.time} ${one.name}`)];
  };
  assert.deepEqual(await read1([item(null, "Camping", "All day")], null, "21:40"), ["Camping, all day.", ["All day Camping"]]);
  assert.deepEqual(await read1([], null, "21:40"), ["Nothing in the calendar.", []]);
  const next = "2026-05-13";
  assert.deepEqual(await read1([item(null, "Late film", "3 hours"), item("00:15", "Call home", "15 min"), item("09:30", "Dentist", "30 min")], "00:15", "00:40", next), ["The first thing\u2019s at 09:30.", ["09:30 Dentist"]]);
  assert.deepEqual(await read1([item(null, "Late film", "3 hours")], null, "00:40", next), ["Nothing in the calendar.", []]);
});

test("the sleep left on the nights the clocks change is what he'll really get", () => {
  const from = (iso: string) => minutesTill("06:30", new Date(iso));
  assert.deepEqual([from("2027-03-27T23:00:00Z"), from("2026-10-24T22:00:00Z"), from("2026-05-12T22:00:00Z"), from("2026-05-13T00:30:00Z")], [390, 510, 450, 300]);
});

test("he's woken tomorrow only on a morning day that isn't a day off; past midnight that's this morning", () => {
  const view = { phase: "over" as const, day, at: "07:45", speakSlot: null, upAt: null, by: null, snoozedUntil: null };
  const days = ["mon", "tue", "wed", "thu", "fri"];
  assert.equal(wakesTomorrow(view, days, at("22:00")), "07:45");
  assert.equal(wakesTomorrow({ ...view, offTomorrow: true }, days, at("22:00")), null);
  assert.equal(wakesTomorrow(view, days, at("22:00", "2026-05-15")), null, "Friday night");
  assert.equal(wakesTomorrow(view, days, at("01:00", "2026-05-16")), null, "the small hours of Saturday");
  assert.equal(wakesTomorrow({ ...view, dayOff: true }, days, at("01:00")), null);
});

test("lengths are said the way he'd say them", () => {
  assert.deepEqual([spanWords(32), spanWords(60), spanWords(106), spanWords(540)].map((one) => one.replace(/\u00a0/g, " ")), ["32 min", "1 hour", "1 h 46", "9 hours"]);
  assert.deepEqual([gapWords(45), gapWords(60), gapWords(90), gapWords(120), gapWords(150), gapWords(255)].map((one) => one.replace(/\u00a0/g, " ")), ["45 minutes", "an hour", "an hour and a half", "two hours", "two and a half hours", "4 h 15"]);
});

test("a day with nothing seen by the afternoon says what isn't known, and a calendar that can't be read is never called empty", async () => {
  const none = { map: async () => wholeOf([], "14:00"), calendar: async () => calendarOf() };
  assert.deepEqual(plain(said(await read(none, "14:00"), "Today"))?.slice(1, 3), ["Quiet so far", "I haven\u2019t seen you go anywhere yet. Nothing\u2019s booked today."]);
  assert.equal(plain(said(await read(none, "08:00"), "Today"))?.[1], "Just starting");
  assert.equal(plain(said(await read({ ...none, calendar: async () => null }, "14:00"), "Today"))?.[2], "I haven\u2019t seen you go anywhere yet. I couldn\u2019t read your calendar.");
  assert.match(plain(said(await read(full("14:00", { calendar: async () => null }), "14:00"), "Train in"))?.[2], /I couldn\u2019t read your calendar\.$/);
});

test("with no work place set, an evening out isn't taken for the office", async () => {
  const out: Stop[] = [["home", "Home", "00:00", "19:30"], ["arms", "Lakeside Arms", "19:45", null]];
  const page = await read({ map: async () => wholeOf(out, null, []), calendar: async () => calendarOf(event("Party", "20:00", "23:30")) }, "01:30", "2026-05-13");
  assert.deepEqual(page.tabs.map((tab) => tab.name), ["Party"]);
});

test("on the days the clocks change the times are still London's", async () => {
  const stops: Stop[] = [["home", "Home", "00:00", "08:00"], ["gym", "The gym", "08:20", "09:20"], ["home", "Home", "09:40", null]];
  const gym = async (now: string) => said(await (daymapLook({ map: async () => wholeOf(stops, null, []) }) as NonNullable<ReturnType<typeof daymapLook>>)({ tab: null, guest: false, now: new Date(now), picked: null }), "The gym")?.[3];
  assert.deepEqual(await gym("2026-03-29T12:00:00Z"), [["Got there", "09:20"], ["Left", "10:20"]]);
  assert.deepEqual(await gym("2026-10-25T12:00:00Z"), [["Got there", "07:20"], ["Left", "08:20"]]);
});

test("before he's left, a bus is a bus, and a delay, a board that can't be read and a train that isn't on it are never on time", async () => {
  const leave: LeaveView = { state: "waiting", day, usual: "07:44", train: "07:44", expected: "07:44", platform: null, usualCancelled: false, leaveAt: "07:32", lastCall: null, stoppedBy: null, board: "live" };
  const words = async (more: Partial<LeaveView>) => {
    const page = await read(full("07:10", { leave: () => ({ ...leave, ...more }), commute: async () => commuteOf([]) }), "07:10");
    return [page.tabs[0].name, ...(plain(said(page, page.tabs[0].name)) as string[]).slice(0, 3)];
  };
  assert.deepEqual(await words({}), ["Train in", "Your train in", "07:44", "Elmfield to City station, on time."]);
  assert.deepEqual(await words({ bus: true }), ["Bus in", "Your bus in", "07:44", "It’s a replacement bus. Elmfield to City station, on time."]);
  assert.equal((await words({ delayed: true }))[3], "Elmfield to City station, delayed.");
  for (const more of [{ board: "timetable" as const }, { notListed: true as const }]) assert.equal((await words(more))[3], "Elmfield to City station.");
});

test("my commute counts only trains whose lateness is known, a late train after the change is a late day, and the dots agree with the count", async () => {
  const change = (late: number | null) => ({ planned: "07:55", caught: "07:55", made: true, late });
  const kept = [journey("2026-05-07", { change: change(0) }), journey("2026-05-08", { change: change(12) }), journey("2026-05-11", { late: null, lost: null }), journey(day, { late: 0 })];
  const page = await read(full("21:40", { commute: async (_now, month) => commuteOf(kept, month) }), "21:40");
  assert.deepEqual(plain(said(page, "My commute")).slice(0, 3), ["Your commute this month", "4 of 5", "On time, counting the train after each change, of the ones I saw."]);
  assert.deepEqual((tabOf(page, "My commute")?.body?.draw?.marks as { state: string; late: number | null }[]).map((mark) => [mark.state, mark.late]), [["ok", 0], ["late", 12], ["unknown", null], ["ok", 0]]);
});

test("my commute with nothing it can count says why, for the month it's showing, and never that nothing was lost", async () => {
  const words = async (journeys: CommuteJourney[]) => plain(said(await read(full("21:40", { commute: async (_now, month) => commuteOf(journeys, month) }), "21:40"), "My commute")) as string[];
  assert.deepEqual((await words([])).slice(0, 3), ["Your commute this month", "No trains yet", "Your next office day starts the count."]);
  assert.deepEqual((await words([journey("2026-04-30", { taken: null, by: null, late: null })])).slice(0, 2), ["Your commute in April", "No trains yet"]);
  assert.equal((await words([journey(day, { late: null, lost: null })]))[2], "I saw your trains, but not how late they ran.");
  const unknown = await words([journey(day, { lost: null })]);
  assert.ok(!JSON.stringify(unknown[3]).includes("Lost to delays"));
  const busy = await read(full("21:40", { map: undefined, commute: async (_now, month) => commuteOf(Array.from({ length: 30 }, (_, i) => journey(`2026-05-${String((i >> 1) + 1).padStart(2, "0")}`, { way: i % 2 ? "evening" : "morning" })), month) }), "21:40");
  assert.equal((tabOf(busy, "My commute")?.body?.draw?.marks as unknown[]).length, 30, "every journey counted is drawn");
});
