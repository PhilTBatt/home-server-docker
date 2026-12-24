import assert from "node:assert/strict";
import { test } from "node:test";
import type { PastWay } from "../daymap/way.js";
import type { CalendarEvent } from "../google/calendar.js";
import { byDay } from "../google/calendar.js";
import type { NamedVisit } from "../location/location.js";
import { readPlace, readPlaces, type Place } from "../location/places.js";
import { createOutings, isFootball, middle, placeOf, straightWalk, tripsTo, type Outing, type OutingsOptions } from "./outings.js";
import { distanceWords, howLongWords, lastWalkLine, readyLine, theWayWords } from "./words.js";

const home: Place = { id: "home", name: "Home", lat: 0, lon: 0, radius: 150 };
const pitch: Place = { id: "pitch", name: "Millbank Pitches", lat: 0.0111, lon: 0, radius: 150, words: ["five-a-side", "football"] };
const dentist: Place = { id: "dentist", name: "Lakeside Dental", lat: 0.004, lon: 0, radius: 100, words: ["dentist"] };
const day = "2026-12-22";
const at = (clock: string, on = day) => new Date(`${on}T${clock}:00.000Z`);
const event = (title: string | null, start: string, end: string, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ account: "a", title, start: at(start).toISOString(), end: at(end).toISOString(), allDay: false, kind: "event", tentative: false, location: null, ...more });
const football = event("Five-a-side", "19:00", "20:00", { guests: { yes: 9, asked: 10 } });

type Trip = { day: string; left: string; arrived: string };
const tuesdays: Trip[] = [["2026-12-15", "18:36"], ["2026-12-08", "18:42"], ["2026-12-01", "18:40"]].map(([on, left]) => ({ day: on, left, arrived: "19:00" }));

function visitsOf(trips: Trip[], on: string): NamedVisit[] {
  return trips.filter((trip) => trip.day === on).flatMap((trip) => [
    { id: "home", name: "Home", from: at("08:00", trip.day).toISOString(), to: at(trip.left, trip.day).toISOString() },
    { id: "pitch", name: "Millbank Pitches", from: at(trip.arrived, trip.day).toISOString(), to: at("20:05", trip.day).toISOString() },
  ]);
}

function set(more: { trips?: Trip[]; events?: CalendarEvent[]; place?: string | null; mode?: string; walked?: boolean; failed?: boolean; places?: Place[] } = {}) {
  const state = { place: more.place === undefined ? "home" : more.place, mode: more.mode ?? "normal", forgets: 0, ways: 0, now: at("18:24") };
  const trips = more.trips ?? tuesdays;
  const options: OutingsOptions = {
    calendar: { read: async () => ({ source: more.failed === true ? { state: "failed" as const, why: "no" } : { state: "ok" as const, why: null }, at: null, today: day, timeZone: "Europe/London", accounts: [], days: byDay(more.events ?? [football], day, 7) }) },
    location: { spots: async () => more.places ?? [home, pitch, dentist], visits: async (on) => visitsOf(trips, on), position: async () => ({ fix: null, place: state.place, home: null }), forgotten: () => state.forgets },
    way: async (_from, _to, left, arrived): Promise<PastWay> => (state.ways++, { walked: more.walked !== false, minutes: Math.round((arrived - left) / 60_000), metres: 1_600, shape: [[0, 0], [10, 20], [30, 40]] }),
    mode: () => state.mode,
    now: () => state.now,
  };
  return { outings: createOutings(options), state };
}

test("a saved place may carry words, read as strictly as the rest of it, and one without them is what it always was", () => {
  const plain = { id: "pitch", name: "Millbank Pitches", lat: 1, lon: 2 };
  assert.deepEqual(readPlace({ ...plain, words: ["five-a-side", "football"] }), { ...plain, radius: 150, words: ["five-a-side", "football"] });
  assert.deepEqual(readPlace(plain), { ...plain, radius: 150 });
  assert.deepEqual(readPlace({ ...plain, words: [] }), { ...plain, radius: 150 });
  for (const bad of ["football", [""], [" football"], ["a"], [7], ["--"], ["foot\u200bball"], Array(13).fill("word"), ["x".repeat(41)], null]) assert.equal(readPlace({ ...plain, words: bad }), null, JSON.stringify(bad));
  assert.equal(readPlace({ ...plain, notes: "x" }), null);
  assert.equal(readPlaces(JSON.stringify({ places: [plain, { ...plain, id: "b", words: "football" }] })).state, "bad");
});

test("an event is matched to a place by its name or words, whole, in the title or where it is, and never to home", () => {
  const places = [{ ...home, words: ["football"] }, pitch, dentist];
  const found = (title: string | null, location: string | null = null) => placeOf({ title, location }, places)?.id ?? null;
  assert.deepEqual([found("Five a side!"), found("FOOTBALL with work"), found("Footballer\u2019s book"), found("Meet up", "Millbank Pitches, Elmfield"), found("Football chat", "Lakeside Dental"), found("Home"), found(null)], ["pitch", "pitch", null, "pitch", "dentist", null, null]);
  assert.deepEqual([isFootball("Five-a-side"), isFootball("5 a side"), isFootball("Dentist"), isFootball(null)], [true, true, false, false]);
});

test("the walk is the middle of his own last five, and he's told when to leave, how far and when he'd be back", async () => {
  const { outings } = set();
  const outing = (await outings.next(at("18:24"))) as Outing;
  assert.deepEqual([outing.title, outing.at, outing.leaveAt, outing.walk.minutes, outing.walk.about, outing.walk.metres, outing.backBy, outing.until, outing.football], ["Five-a-side", "19:00", "18:40", 20, false, 1_600, "20:20", "20:00", true]);
  assert.equal(outing.walk.last?.day, "2026-12-15");
  assert.deepEqual([middle([30, 10, 20]), middle([10, 21])], [20, 16]);
});

test("with fewer than two walks it's the straight line and a third, and says about; a place he drives to gets no walk", async () => {
  const none = await set({ trips: [] }).outings.next(at("18:24"));
  assert.deepEqual([none?.walk, straightWalk(home, pitch).minutes], [{ minutes: 20, about: true, metres: 1_600, last: null }, 20]);
  const one = await set({ trips: tuesdays.slice(0, 1) }).outings.next(at("18:24"));
  assert.deepEqual([one?.walk.about, one?.walk.last?.day], [true, "2026-12-15"]);
  assert.equal(await set({ walked: false }).outings.next(at("18:24")), null);
  assert.equal(await set({ trips: [], places: [home, { ...pitch, lat: 0.2 }] }).outings.next(at("18:24")), null, "nobody walks 22 km");
});

test("only a trip straight from home in under ninety minutes counts", () => {
  const stay = (id: string, from: string, to: string | null) => ({ id, from: at(from).getTime(), to: to === null ? null : at(to).getTime() });
  assert.equal(tripsTo([stay("home", "08:00", "18:40"), stay("pitch", "19:00", null)], "pitch").length, 1);
  assert.equal(tripsTo([stay("home", "08:00", "12:00"), stay("dentist", "12:20", "13:00"), stay("pitch", "13:20", null)], "pitch").length, 0);
  assert.equal(tripsTo([stay("home", "08:00", "12:00"), stay("pitch", "13:30", null)], "pitch").length, 0);
});

test("nothing is said when he's already out, in guest mode or at bedtime, for a guessed event or an all-day one", async () => {
  assert.equal(await set({ place: null }).outings.next(at("18:24")), null);
  assert.equal(await set({ place: "pitch" }).outings.leaveNow(at("18:30")), null);
  assert.equal(await set({ mode: "bedtime" }).outings.leaveNow(at("18:30")), null);
  assert.equal(await set({ mode: "bedtime" }).outings.next(at("18:24")), null);
  const guest = set({ mode: "guest" }).outings;
  assert.deepEqual([await guest.next(at("18:24")), await guest.leaveNow(at("18:30")), await guest.forDay(day), await guest.forEvent(football)], [null, null, [], null]);
  assert.equal(await set({ failed: true }).outings.next(at("18:24")), null);
  assert.equal(await set({ events: [event("Football", "00:00", "00:00", { allDay: true, start: day, end: "2026-12-23" })] }).outings.next(at("18:24")), null);
  assert.equal(await set({ events: [event("Haircut", "19:00", "20:00")] }).outings.next(at("18:24")), null);
});

test("it comes up twenty minutes before he has to leave and goes when it starts", async () => {
  const { outings } = set();
  assert.equal(await outings.leaveNow(at("18:19")), null);
  const up = await outings.leaveNow(at("18:20"));
  assert.deepEqual([up?.kind, up?.minutes], ["outing", 20]);
  assert.equal((await outings.leaveNow(at("18:50")))?.minutes, -10);
  assert.equal(await outings.leaveNow(at("19:00")), null);
});

test("between a train and an event the one to leave for sooner wins, and the train keeps its own rule", async () => {
  const { outings } = set();
  const train = (due: string) => ({ due: at(due).toISOString(), leaveAt: due });
  assert.equal((await outings.leaveNow(at("18:30"), train("18:35")))?.kind, "train");
  assert.equal((await outings.leaveNow(at("18:30"), train("18:45")))?.kind, "outing");
  assert.equal((await outings.leaveNow(at("18:00"), train("18:15")))?.kind, "train");
  assert.equal(await outings.leaveNow(at("18:00"), train("18:25")), null);
  assert.equal((await outings.leaveNow(at("18:36"), train("18:35")))?.kind, "outing");
});

test("any calendar day gives its leave times, wherever he is, and what he walked is worked out once a day until he forgets it", async () => {
  const { outings, state } = set({ place: null, events: [football, event("Dentist", "12:30", "13:00", { start: "2026-12-23T12:30:00.000Z", end: "2026-12-23T13:00:00.000Z" })] });
  assert.deepEqual((await outings.forDay("2026-12-23")).map((one) => [one.title, one.leaveAt, one.walk.about]), [["Dentist", "12:23", true]]);
  assert.equal((await outings.forDay(day))[0].leaveAt, "18:40");
  await outings.forEvent(football);
  assert.equal(state.ways, 3);
  state.forgets = 1;
  await outings.forEvent(football);
  assert.equal(state.ways, 6);
});

const outing = async (more: Parameters<typeof set>[0] = {}) => (await set(more).outings.forDay(day))[0];

test("How long says when to leave, the walk, and what there's time for", async () => {
  const mine = await outing();
  assert.deepEqual(howLongWords(mine, 16, at("18:24"), { ahead: null, past: [] }), { kick: "Five-a-side at 19:00", big: "Leave at 18:40", sub: "It\u2019s a 20 minute walk. You\u2019ve got time for a drink.", rows: [["Walk", "20 minutes"], ["Coming", "9 of 10"], ["Back by", "about 20:20"]] });
  assert.deepEqual([11, 10, 5, 4, 0, -3].map(readyLine), ["You\u2019ve got time for a drink.", "Nearly time.", "Nearly time.", "Shoes on.", "Time to go.", "You\u2019ll be 3 min late."]);
  assert.equal(howLongWords(mine, 0, at("18:40"), { ahead: null, past: [] }).big, "Leave now");
  const guess = howLongWords(await outing({ trips: [], events: [{ ...football, title: "Five-a-side with everybody from the old team", guests: undefined }] }), 16, at("18:24"), { ahead: null, past: [] });
  assert.match(guess.sub, /^It\u2019s about a 20 minute walk\./);
  assert.ok([...guess.kick].length <= 34);
});

test("The way says the distance, the time and which day he last walked it, and icy only when it could be", async () => {
  const mine = await outing();
  assert.deepEqual(theWayWords(mine, at("18:24"), { ahead: null, past: [] }), { kick: "1.6 km", big: "20 minutes", sub: "The way you went last Tuesday.", rows: [["Back by", "about 20:20"]] });
  assert.deepEqual(theWayWords(mine, at("18:24"), { ahead: null, past: [{ at: "2026-12-22T12:00:00.000Z", temp: 3, sky: "rain", rainMm: 1 }, { at: "2026-12-22T18:00:00.000Z", temp: 1, sky: "clear", rainMm: 0 }] }).rows[0], ["Path", "might be icy"]);
  const guess = theWayWords(await outing({ trips: [] }), at("18:24"), { ahead: null, past: [] });
  assert.deepEqual([guess.kick, guess.big, guess.sub], ["About 1.6 km", "About 20 minutes", "I haven\u2019t seen you walk it yet."]);
  const on = (last: string) => lastWalkLine({ minutes: 1, about: false, metres: 1, last: { day: last, shape: [] } }, at("18:24"));
  assert.deepEqual([on(day), on("2026-12-21"), on("2026-12-18"), on("2026-11-03")], ["The way you went earlier.", "The way you went yesterday.", "The way you went on Friday.", "The way you went on 3 November."]);
  assert.deepEqual([distanceWords(820, false), distanceWords(1_600, true)], ["800 m", "About 1.6 km"]);
});
