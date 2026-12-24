import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ahead, AheadHour } from "../forecast/ahead.js";
import type { CalendarDay } from "../google/calendar.js";
import { answerRows, type UsingId } from "../wall/using.js";
import { answerReaders, type AnswerRowParts } from "./answer-rows.js";
import type { Apps } from "./apps.js";
import type { HomeTrain } from "./pages/home.js";

const now = new Date("2026-05-12T12:00:00Z");
const hour = (at: number, more: Partial<AheadHour> = {}): AheadHour => {
  const when = new Date(now.getTime() + at * 3_600_000);
  return { at: when.toISOString(), time: `${String((13 + at) % 24).padStart(2, "0")}:00`, temp: 9, sky: "clear", rainChance: 0, rainMm: 0, windMph: 8, day: true, ...more } as AheadHour;
};
const ahead = (more: Partial<Ahead> = {}): Ahead => ({ state: "ok", why: null, credit: "", from: "12:40", stale: false, now: hour(0), hours: Array.from({ length: 16 }, (_, at) => hour(at)), days: [], ...more });
const event = (title: string | null, start: string, end: string) => ({ id: title ?? "x", title, start, end, allDay: false }) as unknown as CalendarDay["events"][number];
const day = (events: CalendarDay["events"]): CalendarDay => ({ date: "2026-05-12", events, more: 0 });
const train = (more: object = {}, state = "ok") => ({ state, train: { leaves: "17:42", expected: null, late: null, delayed: false, cancelled: false, platform: "2", ...more } }) as unknown as HomeTrain;
const read = (id: UsingId, parts: AnswerRowParts) => answerRows([{ id, state: "done" }], answerReaders({ now: () => now, ...parts }));

test("the weather gives the wind and the rain from here on, and nothing from an old or missing forecast", async () => {
  assert.deepEqual(await read("weather", { ahead: () => ahead() }), [["Wind", "8 mph at most"], ["Rain", "none"]]);
  assert.deepEqual(await read("weather", { ahead: () => ahead({ stale: true }) }), []);
  assert.deepEqual(await read("weather", { ahead: () => ahead({ state: "failed" }) }), []);
  assert.deepEqual(await read("weather", { ahead: () => null }), []);
});

test("the calendar gives what's next today, never what's already on or over, and fits a long title", async () => {
  const events = [event("Standup", "2026-05-12T08:00:00Z", "2026-05-12T08:30:00Z"), event("Lunch", "2026-05-12T11:30:00Z", "2026-05-12T13:00:00Z"), event("A review of the whole quarter with everybody", "2026-05-12T14:00:00Z", "2026-05-12T15:00:00Z")];
  assert.deepEqual(await read("calendar", { today: async () => day(events) }), [["Next", "15:00 A review of the whole q…"]]);
  assert.deepEqual(await read("calendar", { today: async () => day(events.slice(0, 2)) }), []);
  assert.deepEqual(await read("calendar", { today: async () => null }), []);
});

test("the trains give his next one and what's wrong with it, and the server how many apps are running, only when it can see them", async () => {
  assert.deepEqual(await read("trains", { train: async () => train() }), [["Your train", "17:42, platform 2"]]);
  assert.deepEqual(await read("trains", { train: async () => train({ cancelled: true }) }), [["Your train", "17:42, cancelled"]]);
  assert.deepEqual(await read("trains", { train: async () => train({}, "failed") }), []);
  const apps = (sees: string) => ({ sees, running: 19, meant: 21 }) as Apps;
  assert.deepEqual(await read("server", { apps: async () => apps("ok") }), [["Running", "19 of 21"]]);
  assert.deepEqual(await read("server", { apps: async () => apps("failed") }), []);
  assert.deepEqual(await read("server", {}), []);
});
