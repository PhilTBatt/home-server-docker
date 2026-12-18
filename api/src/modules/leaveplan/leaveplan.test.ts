import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createRttClient, type RttClient } from "../rtt/client.js";
import { londonLocalMs, londonClockOf } from "../rtt/clock.js";
import { createBudget } from "../rtt/limits.js";
import { createRttStandIn } from "../rtt/stand-in.js";
import { createJourneySearch, type JourneyAsk, type JourneySearch } from "../journeys/search.js";
import { clockMinutes, clockText } from "../trains/alerts.js";
import { createLeaveNudge, readChosen, type LeaveChosen } from "../trains/leave.js";
import type { Notification } from "../notify/notifier.js";
import type { Timetable } from "../trams/gtfs.js";
import type { Mode } from "../modes/modes.js";
import { bookedTrain, createLeavePlanner, findPlace, latestOption, readPlanAsk, standInWhy, tramBy, type LeavePlanFacts, type PlanAsk } from "./plan.js";
import { readLeavePlan, readPlaces, type LeavePlace } from "./settings.js";
import { leavePlanOff, leavePlanRoutes, readSetBody } from "./routes.js";

const day = "2026-03-10";
const tomorrow = "2026-03-11";
const at = (minutes: number, on = day) => londonLocalMs(on, minutes);
const places: LeavePlace[] = [
  { name: "Work", stop: "Example Quay", walk: 4 },
  { name: "Gym", stop: "Far End", walk: 0 },
];

function clock(start: number) {
  let time = start;
  return { now: () => time, set: (ms: number) => (time = ms), pass: (minutes: number) => (time += minutes * 60_000) };
}

function keyedClient(now: () => number, limits?: { minute: number; hour: number; day: number }, standIn = false): RttClient {
  return createRttClient(standIn ? { standIn: true, token: "", tokenKind: "access" } : { standIn: false, token: "made-up-rtt-token-0123456789", tokenKind: "access" }, { fetcher: createRttStandIn(now), now, budget: limits === undefined ? undefined : createBudget(now, limits) });
}

function tramTimetable(extra: Partial<Timetable> = {}): Timetable {
  const every = (from: number, to: number, ride: number, destination: string): [string, number, number, string][] => {
    const trams: [string, number, number, string][] = [];
    for (let minute = from; minute <= to; minute += 10) trams.push(["WK", minute, minute + ride, destination]);
    return trams;
  };
  return {
    version: 1,
    built: new Date(at(3 * 60)).toISOString(),
    services: { WK: { days: "1111100", start: "20260301", end: "20260331", plus: [], minus: [] } },
    out: { from: "Example Square", to: "Example Quay", found: { from: 1, to: 1 }, trams: [] },
    home: { from: "Example Quay", to: "Example Square", found: { from: 1, to: 1 }, trams: [] },
    stops: ["Example Quay", "Example Square", "Far End"],
    trips: 10,
    places: [
      { to: "Example Quay", found: 1, trams: every(360, 1380, 15, "Far End") },
      { to: "Far End", found: 1, trams: every(365, 1385, 25, "Far End") },
    ],
    ...extra,
  };
}

type Rig = { asked: JourneyAsk[]; time: ReturnType<typeof clock>; sent: Notification[]; saved: LeaveChosen[][]; facts: LeavePlanFacts[]; mode: { now: Mode | null }; office: { on: boolean }; search: JourneySearch; client: RttClient; nudge: ReturnType<typeof createLeaveNudge>; planner: ReturnType<typeof createLeavePlanner> };

function rig(start = at(6 * 60), options: { timetable?: () => Promise<Timetable>; window?: { start: number; end: number }; limits?: { minute: number; hour: number; day: number }; standIn?: boolean } = {}): Rig {
  const time = clock(start);
  const sent: Notification[] = [];
  const saved: LeaveChosen[][] = [];
  const facts: LeavePlanFacts[] = [];
  const mode = { now: null as Mode | null };
  const office = { on: true };
  const client = keyedClient(time.now, options.limits, options.standIn);
  const asked: JourneyAsk[] = [];
  const real = createJourneySearch(client, { now: time.now, changeMinutes: 5 });
  const search: JourneySearch = { ...real, search: (ask, extra) => (asked.push(ask), real.search(ask, extra)) };
  const nudge = createLeaveNudge({ nudge: true, train: "06:33", walk: 12, spare: 5, link: null }, { days: ["tue", "wed"], officeDay: () => office.on, mode: () => mode.now, send: async (one) => void sent.push(one), chosenStore: { load: async () => saved.at(-1) ?? null, save: async (list) => void saved.push(list) } });
  const planner = createLeavePlanner({ settings: { places }, search, timetable: options.timetable ?? (async () => tramTimetable()), nudge, trains: { from: "XAC", to: "XGL", via: "XBJ" }, walk: 12, spare: 5, tramChange: 8, window: options.window ?? { start: 6 * 60, end: 9 * 60 }, now: time.now, log: (one) => facts.push(one) });
  return { asked, time, sent, saved, facts, mode, office, search, client, nudge, planner };
}

function askOf(planner: ReturnType<typeof createLeavePlanner>, fields: Record<string, unknown>): PlanAsk {
  const ask = planner.readAsk(fields);
  assert.ok(typeof ask !== "string", String(ask));
  return ask;
}

test("LEAVE_PLANNER is off unless on; on, it needs the nudge, the journey search and the tram timetable from TRAMS_FROM, and LEAVE_PLACES as name=stop with an optional walk", () => {
  const leave = { nudge: true, train: "07:30", walk: 12, spare: 5, link: null };
  const timetable = { url: "https://odata.tfgm.com/x.zip", change: 8, out: { from: "Example Square", to: "Example Quay" }, home: { from: "Example Quay", to: "Example Square" } };
  const base = { leave, journeys: true, timetable };
  assert.deepEqual(readLeavePlan({}, base), { settings: null, missing: [], notOnOrOff: [], notAllowed: [] });
  assert.deepEqual(readLeavePlan({ LEAVE_PLANNER: "off", LEAVE_PLACES: "Work=Example Quay" }, base).settings, null);
  assert.deepEqual(readLeavePlan({ LEAVE_PLANNER: "yes" }, base).notOnOrOff, ["LEAVE_PLANNER"]);
  assert.deepEqual(readLeavePlan({ LEAVE_PLANNER: "on" }, base).missing, ["LEAVE_PLACES"]);
  assert.deepEqual(readLeavePlan({ LEAVE_PLANNER: "on", LEAVE_PLACES: "Work=Example Quay+4, Gym = Far End,Example Quay Two" }, base).settings, { places: [{ name: "Work", stop: "Example Quay", walk: 4 }, { name: "Gym", stop: "Far End", walk: 0 }, { name: "Example Quay Two", stop: "Example Quay Two", walk: 0 }] });
  const on = { LEAVE_PLANNER: "on", LEAVE_PLACES: "Work=Example Quay" };
  assert.match(readLeavePlan(on, { ...base, leave: { ...leave, nudge: false } }).notAllowed.join(), /TRAIN_ALERTS=on, with LEAVE_TRAIN and LEAVE_WALK_MINUTES set/);
  assert.match(readLeavePlan(on, { ...base, leave: undefined }).notAllowed.join(), /TRAIN_ALERTS=on, with LEAVE_TRAIN and LEAVE_WALK_MINUTES set/);
  assert.match(readLeavePlan(on, { ...base, journeys: false }).notAllowed.join(), /TRAIN_JOURNEYS/);
  assert.match(readLeavePlan(on, { ...base, timetable: null }).notAllowed.join(), /TRAM_TIMETABLE/);
  assert.match(readLeavePlan(on, { ...base, timetable: { url: timetable.url, change: 8, out: null, home: null } }).notAllowed.join(), /TRAMS_FROM/);
  assert.match(readLeavePlan({ LEAVE_PLANNER: "on", LEAVE_PLACES: "Home=Example Square" }, base).notAllowed.join(), /different stop from TRAMS_FROM/);
  for (const bad of ["Work=Example Quay,work=Far End", "W=Example Quay", "Work=Example Quay+31", "Work=<b>", "Work=Example Quay=Far End", "Work=Example Quay+4+4", "A1=One,B1=Two,C1=Three,D1=Four,E1=Five,F1=Six,G1=Seven,H1=Eight,I1=Nine", "Work=", "Wörk=Example Quay"]) assert.equal(readPlaces(bad), null, bad);
  assert.equal(findPlace(places, "  work ")?.stop, "Example Quay");
  assert.equal(findPlace(places, "Wor"), null);
});

test("an ask names one of the places and a time; with no day it's today unless that time has gone, then tomorrow", () => {
  const now = at(6 * 60);
  assert.deepEqual(readPlanAsk({ place: "work", arrive: "09:00" }, places, now), { place: places[0], arrive: "09:00", day, dayWord: "today" });
  assert.deepEqual(readPlanAsk({ place: "Gym", arrive: "05:30" }, places, now), { place: places[1], arrive: "05:30", day: tomorrow, dayWord: "tomorrow" });
  assert.deepEqual(readPlanAsk({ place: "Gym", arrive: "09:30", day: "tomorrow" }, places, now), { place: places[1], arrive: "09:30", day: tomorrow, dayWord: "tomorrow" });
  assert.equal(readPlanAsk({ place: "Pub", arrive: "09:00" }, places, now), "unknown place");
  for (const bad of [{ arrive: "09:00" }, { place: "Work", arrive: "9:00" }, { place: "Work", arrive: "09:00", day: "friday" }, { place: "x".repeat(61), arrive: "09:00" }]) assert.equal(typeof readPlanAsk(bad, places, now), "string", JSON.stringify(bad));
});

test("the tram leg is the latest scheduled tram that gets there in time, on a day its service runs, from the timetable alone", () => {
  const timetable = tramTimetable();
  const way = timetable.places?.[0];
  assert.ok(way !== undefined);
  const tram = tramBy(timetable, way, day, at(8 * 60 + 56));
  assert.deepEqual(tram === null ? null : [londonClockOf(tram.departsMs), londonClockOf(tram.arrivesMs)], ["08:40", "08:55"]);
  const exact = tramBy(timetable, way, day, at(8 * 60 + 55));
  assert.equal(exact === null ? null : londonClockOf(exact.arrivesMs), "08:55", "arriving exactly on time counts");
  const short = tramBy(timetable, way, day, at(8 * 60 + 54));
  assert.equal(short === null ? null : londonClockOf(short.departsMs), "08:30", "a minute short is too late");
  assert.equal(tramBy(timetable, way, "2026-03-14", at(8 * 60 + 56, "2026-03-14")), null, "no weekday service on a Saturday");
  assert.equal(tramBy(timetable, way, day, at(6 * 60 + 10)), null, "nothing gets there before the first tram");
  const late = tramTimetable({ places: [{ to: "Example Quay", found: 1, trams: [["WK", 1450, 1465, "Far End"]] }] });
  const afterMidnight = tramBy(late, late.places?.[0] ?? way, "2026-03-11", at(30, "2026-03-11"));
  assert.equal(afterMidnight === null ? null : londonClockOf(afterMidnight.departsMs), "00:10", "a tram after midnight belongs to the day before's service");
});

test("working backwards: the tram, then the latest train that makes it with the change minutes, then the walk and spare minutes, all for Work by 09:00", async () => {
  const { planner, facts, client, asked } = rig();
  const plan = await planner.plan(askOf(planner, { place: "Work", arrive: "09:00" }));
  assert.equal(plan.found, true, plan.why ?? "");
  assert.ok(plan.tram !== null && plan.train !== null && plan.leaveHomeMs !== null);
  assert.deepEqual([plan.tram.departs, plan.tram.arrives, plan.tram.from, plan.tram.to, plan.tram.scheduled, plan.tram.need], ["08:40", "08:55", "Example Square", "Example Quay", true, 8]);
  assert.equal(plan.arrivesAt, "08:59");
  assert.equal(plan.early, 1);
  assert.ok(plan.train.arrivesMs <= plan.tram.departsMs - 8 * 60_000, "the train gets in with the tram change minutes to spare");
  assert.deepEqual(asked, [{ from: "XAC", to: "XGL", day, after: null, by: "08:32", change: null, via: "XBJ" }], "one arrive-by search, by the tram less the tram change minutes, from TRAINS_FROM to TRAINS_TO via TRAINS_CHANGE_AT");
  assert.equal(plan.tram.change, Math.floor((plan.tram.departsMs - plan.train.arrivesMs) / 60_000));
  assert.equal(plan.leaveHomeMs, plan.train.departsMs - 17 * 60_000, "leave home = the train's expected time less the walk and the spare minutes, as the nudge works it out");
  assert.equal(plan.train.legs[0].from.code, "XAC");
  assert.equal(plan.train.legs.at(-1)?.to.code, "XGL");
  assert.deepEqual(plan.steps.map((step) => step.kind), ["leave", "station", "train", "change", "train", "off", "tram", "stop", "arrive"]);
  assert.deepEqual(plan.steps.map((step) => step.at), [...plan.steps.map((step) => step.at)].sort(), "the steps are in time order, by expected times");
  assert.match(plan.steps[0].text, /12 minutes to walk, then 5 minutes to spare/);
  assert.match(plan.steps.at(-1)?.text ?? "", /^At Work after a 4-minute walk, 1 minute early$/);
  assert.deepEqual([plan.nudge.settable, plan.nudge.why, plan.nudge.train, plan.nudge.set], [true, null, bookedTrain(plan.train), false]);
  assert.ok(!plan.standIn && plan.credit !== null && plan.searched !== null);
  const tight = await planner.plan(askOf(planner, { place: "Work", arrive: "08:58" }));
  assert.deepEqual([tight.tram?.departs, tight.arrivesAt, tight.early], ["08:30", "08:49", 9], "the walk from the stop counts: the 08:40 would get there at 08:59");
  const reads = 800 - client.budget().left.day;
  assert.ok(reads >= 1 && reads <= 6, `one search, at most six reads (${reads})`);
  await planner.plan(askOf(planner, { place: "Work", arrive: "09:00" }));
  assert.equal(800 - client.budget().left.day, reads, "the same ask again reads nothing: 214's search keeps it");
  assert.ok(facts.every((one) => Object.values(one).every((value) => typeof value !== "string" || /^[a-z]+$/.test(value))), "the log holds counts and fixed words, never a place, a stop or a time");
  assert.ok(!JSON.stringify(facts).includes("Work") && !JSON.stringify(facts).includes("Example"));
});

test("no tram in time, or no train in time, is a plan with nothing found and why, never a guess; an unknown place lists the names; a missing stop asks for the redownload", async () => {
  const early = rig();
  const none = await early.planner.plan(askOf(early.planner, { place: "Work", arrive: "06:10" }));
  assert.deepEqual([none.found, none.leaveHome, none.nudge.settable], [false, null, false]);
  assert.match(none.why ?? "", /No scheduled tram/);
  const noTrain = rig(at(6 * 60), { timetable: async () => tramTimetable({ places: [{ to: "Example Quay", found: 1, trams: [["WK", 370, 385, "Far End"]] }, { to: "Far End", found: 1, trams: [] }] }) });
  const lost = await noTrain.planner.plan(askOf(noTrain.planner, { place: "Work", arrive: "06:30" }));
  assert.equal(lost.found, false);
  assert.match(lost.why ?? "", /No train found/);
  assert.throws(() => early.planner.readAsk({ place: "Pub", arrive: "09:00" }), (error: Error & { code?: number; places?: string[] }) => error.code === 404 && error.places?.join() === "Work,Gym");
  const old = rig(at(6 * 60), { timetable: async () => tramTimetable({ places: undefined }) });
  await assert.rejects(old.planner.plan(askOf(old.planner, { place: "Work", arrive: "09:00" })), (error: Error & { code?: number }) => error.code === 503);
  const notStop = rig(at(6 * 60), { timetable: async () => tramTimetable({ places: [{ to: "Example Quay", found: 0, trams: [] }] }) });
  await assert.rejects(notStop.planner.plan(askOf(notStop.planner, { place: "Work", arrive: "09:00" })), (error: Error & { code?: number }) => error.code === 409 && /isn't a tram stop/.test(error.message));
  const notYet = rig(at(6 * 60), { timetable: async () => Promise.reject(new Error("nope")) });
  await assert.rejects(notYet.planner.plan(askOf(notYet.planner, { place: "Work", arrive: "09:00" })), (error: Error & { code?: number }) => error.code === 503 && /hasn't been downloaded/.test(error.message));
});

test("the latest option wins: the latest leaving that gets in by then and hasn't gone, then fewer changes, then the earlier arrival", () => {
  const option = (departs: number, arrives: number, changes: number, gone = false) => ({ departs: "", arrives: "", departsMs: departs, arrivesMs: arrives, minutes: 0, changes, legs: [{} as never], checks: [], fastest: false, fewest: false, tight: false, gone });
  assert.equal(latestOption([option(1, 5, 0), option(2, 9, 1), option(3, 11, 0)], 10)?.departsMs, 2);
  assert.equal(latestOption([option(2, 9, 1), option(2, 8, 0)], 10)?.changes, 0);
  assert.equal(latestOption([option(2, 9, 0), option(2, 8, 0)], 10)?.arrivesMs, 8);
  assert.equal(latestOption([option(2, 9, 0, true)], 10), null);
  assert.equal(latestOption([], 10), null);
});

test("setting it gives the nudge that day's train by its booked time, the way LEAVE_TRAIN does: the nudge then buzzes for that train at its time less the walk and spare, and clearing puts LEAVE_TRAIN back", async () => {
  const { planner, nudge, time, sent, saved } = rig();
  const ask = askOf(planner, { place: "Work", arrive: "09:00" });
  const set = await planner.set(ask);
  assert.ok(set.ok);
  const train = set.plan.nudge.train ?? "";
  assert.deepEqual(set.chosen, [{ day, train }]);
  assert.deepEqual(saved.at(-1), [{ day, train }], "kept on disk for a restart");
  assert.equal(set.plan.nudge.set, true);
  const view = nudge.view(new Date(time.now()));
  assert.deepEqual([view.usual, view.train, view.chosen, view.state], [train, train, true, "waiting"]);
  assert.equal(view.leaveAt, clockText((clockMinutes(train) ?? 0) - 17), "until the board is read, the booked time less the walk and spare");
  const leaveAt = (await planner.plan(ask)).leaveHomeMs ?? 0;
  time.set(leaveAt - 60_000);
  await nudge.tick(new Date(time.now()));
  assert.equal(sent.length, 0, "nothing before the plan's leave time");
  time.set(leaveAt + 60_000);
  nudge.see([{ due: train, expected: "On time", platform: "1", cancelled: false }], new Date(time.now()));
  await nudge.tick(new Date(time.now()));
  assert.equal(sent.length, 1);
  assert.match(sent[0].message, new RegExp(`Leave now for the ${train}`));
  assert.deepEqual(await planner.clear("today"), { ok: false, why: "The nudge has already buzzed for today's train, so it can't be changed now", chosen: [{ day, train }] });
  const fresh = rig();
  await fresh.planner.set(askOf(fresh.planner, { place: "Work", arrive: "09:00" }));
  assert.deepEqual(await fresh.planner.clear("today"), { ok: true, why: null, chosen: [] });
  assert.equal(fresh.nudge.view(new Date(fresh.time.now())).usual, "06:33");
  assert.equal(fresh.nudge.view(new Date(fresh.time.now())).chosen, undefined);
});

test("tomorrow's choice waits for tomorrow, survives a restart, and becomes that day's train; it's dropped once the day has gone", async () => {
  const { planner, nudge, time, saved } = rig(at(20 * 60));
  const set = await planner.set(askOf(planner, { place: "Gym", arrive: "08:30" }));
  assert.ok(set.ok, set.ok ? "" : String(set.plan.nudge.why));
  const train = set.plan.nudge.train ?? "";
  assert.deepEqual(set.chosen, [{ day: tomorrow, train }]);
  assert.equal(nudge.view(new Date(time.now())).usual, "06:33", "today's stays LEAVE_TRAIN");
  const restarted = createLeaveNudge({ nudge: true, train: "06:33", walk: 12, spare: 5, link: null }, { days: ["tue", "wed"], send: async () => undefined, chosenStore: { load: async () => saved.at(-1) ?? null, save: async () => undefined } });
  await restarted.load(new Date(at(5 * 60, tomorrow)));
  assert.deepEqual([restarted.view(new Date(at(5 * 60, tomorrow))).usual, restarted.view(new Date(at(5 * 60, tomorrow))).chosen], [train, true]);
  assert.deepEqual(restarted.chosen(new Date(at(5 * 60, "2026-03-12"))), [], "gone once its day has passed");
  const later = createLeaveNudge({ nudge: true, train: "06:33", walk: 12, spare: 5, link: null }, { days: ["tue", "wed"], send: async () => undefined, chosenStore: { load: async () => saved.at(-1) ?? null, save: async () => undefined } });
  await later.load(new Date(at(5 * 60, "2026-03-13")));
  assert.deepEqual(later.chosen(new Date(at(5 * 60, "2026-03-13"))), [], "a stale file is ignored");
});

test("the nudge's own rules still hold: only office days in TRAIN_ALERT_DAYS, not in away or guest mode, not once it has buzzed, inside TRAIN_ALERT_WINDOW, and not once the leave time has gone", async () => {
  const notOffice = rig();
  notOffice.office.on = false;
  const plan = await notOffice.planner.plan(askOf(notOffice.planner, { place: "Work", arrive: "09:00" }));
  assert.equal(plan.found, true);
  assert.deepEqual([plan.nudge.settable, plan.nudge.why], [false, "The leave-now nudge only runs on office days in TRAIN_ALERT_DAYS, and that day isn't one"]);
  const refused = await notOffice.planner.set(askOf(notOffice.planner, { place: "Work", arrive: "09:00" }));
  assert.equal(refused.ok, false);
  assert.deepEqual(notOffice.saved, [], "nothing kept when refused");
  const thursday = rig(at(6 * 60, "2026-03-12"));
  assert.match((await thursday.planner.plan(askOf(thursday.planner, { place: "Work", arrive: "09:00" }))).nudge.why ?? "", /office days/);
  const away = rig();
  away.mode.now = "away";
  assert.match((await away.planner.plan(askOf(away.planner, { place: "Work", arrive: "09:00" }))).nudge.why ?? "", /away or guest/);
  away.mode.now = "guest";
  assert.equal((await away.planner.set(askOf(away.planner, { place: "Work", arrive: "09:00" }))).ok, false);
  const narrow = rig(at(6 * 60), { window: { start: 6 * 60, end: 6 * 60 + 30 } });
  assert.match((await narrow.planner.plan(askOf(narrow.planner, { place: "Work", arrive: "09:00" }))).nudge.why ?? "", /outside TRAIN_ALERT_WINDOW/);
  const late = rig(at(7 * 60 + 45));
  const latePlan = await late.planner.plan(askOf(late.planner, { place: "Work", arrive: "09:00" }));
  assert.ok(latePlan.found && latePlan.leaveHomeMs !== null && latePlan.leaveHomeMs <= late.time.now(), "the stand-in's train still runs, but the leave time has gone");
  assert.equal(latePlan.nudge.why, `You'd have needed to leave at ${latePlan.leaveHome ?? ""}`);
  assert.equal((await late.planner.set(askOf(late.planner, { place: "Work", arrive: "09:00" }))).ok, false);
  const sentAlready = rig();
  sentAlready.time.set(at(6 * 60 + 20));
  await sentAlready.nudge.tick(new Date(sentAlready.time.now()));
  assert.equal(sentAlready.sent.length, 1, "LEAVE_TRAIN's buzz went");
  assert.match((await sentAlready.planner.plan(askOf(sentAlready.planner, { place: "Work", arrive: "09:00" }))).nudge.why ?? "", /already buzzed/);
  const past = await sentAlready.nudge.choose("2026-03-09", "07:00", new Date(sentAlready.time.now()));
  assert.deepEqual(past, { ok: false, why: "day" });
});

test("on the stand-in the plan uses its made-up stations and can never set the nudge", async () => {
  const { planner, saved } = rig(at(6 * 60), { standIn: true });
  const plan = await planner.plan(askOf(planner, { place: "Work", arrive: "09:00" }));
  assert.deepEqual([plan.found, plan.standIn, plan.nudge.settable, plan.nudge.why], [true, true, false, standInWhy]);
  assert.equal((await planner.set(askOf(planner, { place: "Work", arrive: "09:00" }))).ok, false);
  assert.deepEqual(saved, []);
});

test("a kept choice for any day but today or tomorrow is ignored on loading", async () => {
  const nudge = createLeaveNudge({ nudge: true, train: "06:33", walk: 12, spare: 5, link: null }, { days: ["tue", "wed", "thu"], send: async () => undefined, chosenStore: { load: async () => [{ day: "2026-03-12", train: "07:48" }], save: async () => undefined } });
  await nudge.load(new Date(at(5 * 60)));
  assert.deepEqual(nudge.chosen(new Date(at(5 * 60))), []);
  await nudge.load(new Date(at(5 * 60, tomorrow)));
  assert.deepEqual(nudge.chosen(new Date(at(5 * 60, tomorrow))), [{ day: "2026-03-12", train: "07:48" }]);
});

test("the kept choices are read strictly: at most two, each a day and a 24-hour time, nothing else", () => {
  assert.deepEqual(readChosen([{ day, train: "07:18" }]), [{ day, train: "07:18" }]);
  for (const bad of [null, {}, [{ day, train: "7:18" }], [{ day: "10-03-2026", train: "07:18" }], [{ day, train: "07:18", place: "Work" }], [{ day, train: "07:18" }, { day, train: "07:18" }, { day, train: "07:18" }], ["07:18"]]) assert.equal(readChosen(bad), null, JSON.stringify(bad));
});

test("the routes: 404 while off; the plan by query; setting and clearing take a strict body and say why when refused", async () => {
  const off = Fastify();
  await off.register(leavePlanRoutes, { prefix: "/leave-plan" });
  for (const [method, url] of [["GET", "/leave-plan"], ["GET", "/leave-plan/when?place=Work&arrive=09:00"], ["POST", "/leave-plan/set"], ["POST", "/leave-plan/clear"]] as const) {
    const reply = await off.inject({ method, url, ...(method === "POST" ? { payload: {} } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, leavePlanOff]);
  }
  const { planner } = rig();
  const app = Fastify();
  await app.register(leavePlanRoutes, { prefix: "/leave-plan", planner });
  assert.deepEqual((await app.inject({ method: "GET", url: "/leave-plan" })).json(), { places: [{ name: "Work", stop: "Example Quay", walk: 4 }, { name: "Gym", stop: "Far End", walk: 0 }], chosen: [] });
  const when = await app.inject({ method: "GET", url: "/leave-plan/when?place=work&arrive=09:00" });
  assert.equal(when.statusCode, 200);
  assert.equal(when.json().found, true);
  assert.equal((await app.inject({ method: "GET", url: "/leave-plan/when?place=Work&arrive=9" })).statusCode, 400);
  const unknown = await app.inject({ method: "GET", url: "/leave-plan/when?place=Pub&arrive=09:00" });
  assert.deepEqual([unknown.statusCode, unknown.json().places], [404, ["Work", "Gym"]]);
  for (const payload of [{ place: "Work", arrive: "09:00", extra: 1 }, { place: "Work", arrive: "09:00", by: "claude" }, { place: 1, arrive: "09:00" }, []]) assert.equal((await app.inject({ method: "POST", url: "/leave-plan/set", payload })).statusCode, 400, JSON.stringify(payload));
  const set = await app.inject({ method: "POST", url: "/leave-plan/set", payload: { place: "Work", arrive: "09:00", by: "jarvis" } });
  assert.equal(set.statusCode, 200);
  assert.equal(set.json().set, true);
  assert.equal((await app.inject({ method: "GET", url: "/leave-plan" })).json().chosen.length, 1);
  assert.equal((await app.inject({ method: "POST", url: "/leave-plan/clear", payload: { day: "monday" } })).statusCode, 400);
  const cleared = await app.inject({ method: "POST", url: "/leave-plan/clear", payload: { day: "today", by: "phone" } });
  assert.deepEqual([cleared.statusCode, cleared.json()], [200, { cleared: true, chosen: [] }]);
  const refusing = rig();
  refusing.office.on = false;
  const no = Fastify();
  await no.register(leavePlanRoutes, { prefix: "/leave-plan", planner: refusing.planner });
  const refused = await no.inject({ method: "POST", url: "/leave-plan/set", payload: { place: "Work", arrive: "09:00" } });
  assert.deepEqual([refused.statusCode, refused.json().set, refused.json().error], [409, false, "The leave-now nudge only runs on office days in TRAIN_ALERT_DAYS, and that day isn't one"]);
  assert.deepEqual(readSetBody({ place: "Work", arrive: "09:00" }, ["place", "arrive", "day", "by"]), { fields: { place: "Work", arrive: "09:00" }, by: "phone" });
});

test("the hub's limit stops a plan with a 429 rather than a wrong answer", async () => {
  const { planner } = rig(at(6 * 60), { limits: { minute: 1, hour: 1, day: 1 } });
  const app = Fastify();
  await app.register(leavePlanRoutes, { prefix: "/leave-plan", planner });
  const reply = await app.inject({ method: "GET", url: "/leave-plan/when?place=Work&arrive=09:00" });
  assert.ok(reply.statusCode === 429 || (reply.statusCode === 200 && reply.json().found === false), `${reply.statusCode}`);
});

test("the routes' own log lines never hold a place or a time: the plan's address is logged only at warn, and setting logs the outcome and who", async () => {
  const lines: string[] = [];
  const { planner } = rig();
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  await app.register(leavePlanRoutes, { prefix: "/leave-plan", planner });
  assert.equal((await app.inject({ method: "GET", url: "/leave-plan/when?place=Work&arrive=09:00" })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/leave-plan/set", payload: { place: "Work", arrive: "09:00", by: "phone" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/leave-plan/clear", payload: { day: "today" } })).statusCode, 200);
  const all = lines.join("\n");
  assert.ok(lines.length > 0);
  assert.ok(!/Work|09:00|place=/.test(all), all);
  assert.match(all, /"leavePlan":\{"set":true,"by":"phone"\}/);
});
