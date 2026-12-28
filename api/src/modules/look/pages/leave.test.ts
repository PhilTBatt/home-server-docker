import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ahead, AheadHour } from "../../forecast/ahead.js";
import type { LeaveNow, Outing } from "../../outings/outings.js";
import type { WallLeave } from "../../trains/leave-page.js";
import type { LookAsk, LookPage } from "../types.js";
import { leaveLook, trainAlone, type LeaveParts } from "./leave.js";

const day = "2026-01-13";
const at = (clock: string) => new Date(`${day}T${clock}:00.000Z`);
const ask = (clock: string, guest = false): LookAsk => ({ tab: null, guest, now: at(clock), picked: null });
const train = (more: Partial<WallLeave> = {}): WallLeave => ({ kind: "leave", usual: "07:44", train: "07:44", expected: "On time", late: 0, platform: "1", leaveAt: "07:32", plannedLeaveAt: "07:32", lastCall: "07:34", due: at("07:32").toISOString(), walk: 10, spare: 2, usualCancelled: false, board: "live", ...more });
const outing = (more: Partial<Outing> = {}): Outing => ({ title: "Five-a-side", date: day, at: "19:00", startMs: at("19:00").getTime(), until: "20:00", leaveAt: "18:40", leaveMs: at("18:40").getTime(), walk: { minutes: 20, about: false, metres: 1_600, last: { day: "2026-01-06", shape: [[48, 48], [500, 200], [900, 500]] } }, backBy: "20:20", place: "Millbank Pitches", football: true, guests: { yes: 9, asked: 10 }, ...more });
const hour = (clock: string, more: Partial<AheadHour> = {}): AheadHour => ({ at: at(clock).toISOString(), date: day, time: clock, temp: 1, feels: 0, rainChance: 0, rainMm: 0, sky: "clear", windMph: 5, gustMph: 9, day: false, ...more });
const ahead = (more: Partial<Ahead> = {}): Ahead => ({ state: "ok", why: null, credit: "x", from: "18:00", stale: false, now: hour("18:00"), hours: ["18:00", "19:00", "20:00", "21:00"].map((one) => hour(one, one === "21:00" ? { rainChance: 80, sky: "rain" } : {})), days: [{ date: day, name: "today", high: 4, low: 0, sky: "clear", rainChance: 10, rainMm: 0, sunrise: "08:12", sunset: "16:20" }], ...more });
const leaving = (found: (at: Date, train: WallLeave | null) => LeaveNow<WallLeave> | null) => ({ leaveNow: (async (now: Date, one: WallLeave | null = null) => found(now, one)) as never });
const outingAt = (minutes: number, more: Partial<Outing> = {}): LeaveParts => ({ outings: leaving(() => ({ kind: "outing", outing: outing(more), minutes })), ahead: () => ahead(), past: () => [{ at: at("15:00").toISOString(), temp: 4, sky: "rain", rainMm: 1 }] });
const read = (parts: LeaveParts, clock: string, guest = false) => leaveLook(parts)(ask(clock, guest));
const said = (page: LookPage | null, id: string) => {
  const body = page?.tabs.find((tab) => tab.id === id)?.body;
  return JSON.parse(JSON.stringify([body?.kick, body?.big, body?.sub, body?.rows]).replace(/\u00a0/g, " "));
};
const drawn = (page: LookPage | null, id: string) => page?.tabs.find((tab) => tab.id === id)?.body?.draw as Record<string, unknown>;

test("leaving for something in the calendar says when, how far and the way he went last time", async () => {
  const page = await read(outingAt(16), "18:24");
  assert.deepEqual([page?.id, page?.title, page?.tabs.map((tab) => [tab.id, tab.name])], ["leave", "Leave now", [["howlong", "How long"], ["theway", "The way"]]]);
  assert.deepEqual(said(page, "howlong"), ["Five-a-side at 19:00", "Leave at 18:40", "It’s a 20 minute walk. You’ve got time for a drink.", [["Walk", "20 minutes"], ["Dry till", "21:00"], ["Coming", "9 of 10"]]]);
  assert.deepEqual(said(page, "theway"), ["1.6 km", "20 minutes", "The way you went last Tuesday.", [["Dark", "since 16:20"], ["Path", "might be icy"], ["Back by", "about 20:20"]]]);
  assert.deepEqual([drawn(page, "howlong").minutes, Math.round((drawn(page, "howlong").share as number) * 100)], [16, 53]);
  assert.deepEqual([drawn(page, "theway").end, drawn(page, "theway").name, drawn(page, "theway").time], ["football", "Pitch", "19:00"]);
  assert.deepEqual(drawn(page, "theway").shape, [[48, 48], [500, 200], [900, 500]]);
  assert.doesNotMatch(JSON.stringify(page), /Millbank|"(lat|lon|place|metres)"/, "never where it is, only what it's called");
});

test("the pitch is only for football: anything else ends at a plain marker with its own title, and no past walk is a plain line", async () => {
  const page = await read(outingAt(4, { title: "Dentist", football: false, walk: { minutes: 11, about: true, metres: 880, last: null }, guests: null }), "18:36");
  assert.deepEqual([drawn(page, "theway").end, drawn(page, "theway").name, drawn(page, "theway").shape], ["marker", "Dentist", null]);
  assert.equal(said(page, "theway")[2], "I haven’t seen you walk it yet.");
  assert.match(said(page, "howlong")[2], /^It’s about an 11 minute walk\. Shoes on\.$/);
});

test("a train says exactly what the nudge says: the time to go, the walk, a cancelled usual and a board it can't see", async () => {
  const parts: LeaveParts = { train: () => train(), station: async () => "Elmfield" };
  const page = await read(parts, "07:16");
  assert.deepEqual(said(page, "howlong"), ["The 07:44", "Leave at 07:32", "It’s a 10 minute walk. You’ve got time for a drink.", [["Walk", "10 minutes"], ["Platform", "1"]]]);
  assert.deepEqual(said(page, "theway"), ["To Elmfield", "10 minutes", "For the 07:44, platform 1.", [["Last call", "07:34"]]]);
  assert.deepEqual([drawn(page, "theway").end, drawn(page, "theway").shape], ["train", null]);
  const late = await read({ train: () => train({ late: 9, expected: "07:53", usual: "07:14", usualCancelled: true, board: "timetable", platform: null }) }, "07:20");
  assert.equal(said(late, "howlong")[0], "The 07:44, expected 07:53");
  assert.match(said(late, "howlong")[2], /The 07:14’s cancelled\. That’s by the timetable: I can’t see the board\.$/);
  const last = await read({ train: () => train({ kind: "last", due: at("07:34").toISOString() }) }, "07:33");
  assert.deepEqual(said(last, "howlong").slice(1, 3), ["Last call", "Out by 07:34 or you’ll miss it."]);
});

test("the train comes up for its last twenty minutes and goes when the nudge does, with or without a calendar", async () => {
  assert.equal(await read({ train: () => train() }, "07:11"), null);
  assert.notEqual(await read({ train: () => train() }, "07:12"), null);
  assert.equal(await read({ train: () => null }, "07:16"), null);
  assert.equal(trainAlone(train(), at("07:32")), null);
  assert.equal(await read({}, "07:16"), null);
});

test("the hub's own choice between a train and an outing is kept, and an outing that can't be worked out never hides the train", async () => {
  const seen: unknown[] = [];
  const both = await read({ train: () => train(), outings: leaving((_now, one) => (seen.push(one?.train), { kind: "outing", outing: outing(), minutes: 3 })) }, "07:16");
  assert.deepEqual([seen, said(both, "howlong")[0]], [["07:44"], "Five-a-side at 19:00"]);
  const broken = await read({ train: () => train(), outings: { leaveNow: async () => { throw new Error("no calendar"); } } }, "07:16");
  assert.equal(said(broken, "howlong")[0], "The 07:44");
});

test("never for a guest, at bedtime or in guest mode", async () => {
  assert.equal(await read(outingAt(16), "18:24", true), null);
  for (const mode of ["guest", "bedtime"]) assert.equal(await read({ ...outingAt(16), mode: () => mode }, "18:24"), null, mode);
  assert.notEqual(await read({ ...outingAt(16), mode: () => "gaming" }, "18:24"), null);
});

test("past time to go it says so, the ring empties, and old weather says nothing about the path", async () => {
  const page = await read({ ...outingAt(-3), ahead: () => ahead({ stale: true }), past: () => [] }, "18:43");
  assert.deepEqual(said(page, "howlong").slice(1, 3), ["Leave now", "It’s a 20 minute walk. You’ll be 3 min late."]);
  assert.deepEqual([drawn(page, "howlong").minutes, drawn(page, "howlong").share], [0, 0]);
  assert.deepEqual(said(page, "theway")[3], [["Back by", "about 20:20"]]);
});

test("what he's leaving for is there whole when its name is too long for the top line", async () => {
  const title = "Quiz with the whole five-a-side team and their partners";
  assert.deepEqual(said(await read(outingAt(4, { title }), "18:36"), "howlong").slice(0, 3), ["Quiz with the whole five\u2026 at 19:00", "Leave at 18:40", `${title}. It\u2019s a 20 minute walk. Shoes on.`]);
});

test("a replacement bus, a delay with no time and a train that isn't on the board are each said", async () => {
  const bus = await read({ train: () => train({ bus: true, platform: null }) }, "07:16");
  assert.deepEqual(said(bus, "howlong").slice(0, 3), ["The 07:44 bus", "Leave at 07:32", "It’s a 10 minute walk. You’ve got time for a drink. It’s a replacement bus."]);
  assert.equal(said(bus, "theway")[2], "For the 07:44, a replacement bus.");
  assert.equal(said(await read({ train: () => train({ expected: "07:44", delayed: true }) }, "07:16"), "howlong")[0], "The 07:44, delayed");
  assert.match(said(await read({ train: () => train({ platform: null, notListed: true }) }, "07:16"), "howlong")[2], /It isn’t on the board just now\.$/);
});
