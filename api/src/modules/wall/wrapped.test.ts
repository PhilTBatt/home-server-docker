import assert from "node:assert/strict";
import { test } from "node:test";
import { createWrapped } from "../wrapped/wrapped.js";
import { placesYear, playYear } from "../wrapped/year.js";
import type { PlaySession } from "../playtime/log.js";
import type { DaySummary } from "../location/location.js";
import type { GithubRead } from "../github/types.js";
import { guestWrappedPage, wrappedPage } from "./wrapped.js";

const s = (platform: PlaySession["platform"], id: string, name: string, start: string, end: string): PlaySession => ({ platform, id, name, start, end });

test("the wrapped page is the API's year with kind wrapped, pinned here exactly as the wall's fixture has it", async () => {
  const sessions = [
    s("steam", "440", "Test Fortress", "2026-03-02T19:00:00.000Z", "2026-03-02T21:30:00.000Z"),
    s("xbox", "1111111111", "Test Racer", "2026-07-10T18:00:00.000Z", "2026-07-10T19:45:00.000Z"),
    s("steam", "620", "Puzzle Portals", "2026-11-03T21:00:00.000Z", "2026-11-03T23:25:00.000Z"),
  ];
  const days = new Map<string, DaySummary>([
    ["2026-01-05", { points: 120, metres: 30500, visits: [{ place: "office", from: Date.parse("2026-01-05T09:00:00.000Z"), to: Date.parse("2026-01-05T17:00:00.000Z") }] }],
    ["2026-05-02", { points: 30, metres: 4200, visits: [{ place: "pitch", from: Date.parse("2026-05-02T10:00:00.000Z"), to: Date.parse("2026-05-02T11:30:00.000Z") }] }],
  ]);
  const names: Record<string, string> = { office: "Example Office", pitch: "Example Pitch" };
  const now = Date.parse("2026-11-30T20:00:00.000Z");
  const github = { read: () => ({ year: { weeks: [{ start: "2026-11-22", total: 6, days: [0, 1, 2, 3, 0, 0, 0] }], total: 6, longestRunDays: 3, repos: 1, notReady: 0 } }) as GithubRead };
  const wrapped = createWrapped({ playTime: { load: async () => undefined, year: (year) => playYear(sessions, year) }, location: { year: async (year) => placesYear(days, (id) => names[id] ?? id, year, now, "home") }, github }, () => now);
  assert.equal(JSON.stringify(wrappedPage(await wrapped.view(2026, true))), '{"kind":"wrapped","guest":false,"at":"2026-11-30T20:00:00.000Z","year":2026,"over":false,"months":["2026-01","2026-02","2026-03","2026-04","2026-05","2026-06","2026-07","2026-08","2026-09","2026-10","2026-11","2026-12"],"play":{"state":"ok","minutes":400,"sessions":3,"days":3,"games":[{"platform":"steam","name":"Test Fortress","minutes":150},{"platform":"steam","name":"Puzzle Portals","minutes":145},{"platform":"xbox","name":"Test Racer","minutes":105}],"longest":{"platform":"steam","name":"Test Fortress","minutes":150,"day":"2026-03-02"},"bestWeek":{"start":"2026-03-02","minutes":150},"months":[0,0,150,0,0,0,105,0,0,0,145,0]},"places":{"state":"ok","days":2,"metres":34700,"distinct":2,"top":[{"name":"Example Office","visits":1,"minutes":480,"days":1},{"name":"Example Pitch","visits":1,"minutes":90,"days":1}],"months":[30500,0,0,0,4200,0,0,0,0,0,0,0]},"commits":{"state":"ok","total":6,"days":3,"longestRun":3,"bestDay":{"day":"2026-11-25","commits":3},"from":"2026-11-22","months":[0,0,0,0,0,0,0,0,0,0,6,0]},"waiting":["trains","songs","chats"]}');
});

test("in guest mode the page is only its kind and year", () => {
  assert.deepEqual(guestWrappedPage(2026), { kind: "wrapped", guest: true, year: 2026 });
});

test("a source that fails is failed, never the page; a GitHub read with no year yet is not ready", async () => {
  const wrapped = createWrapped({ playTime: { load: async () => { throw new Error("broken"); }, year: () => { throw new Error("never"); } }, location: { year: async () => { throw new Error("EACCES"); } }, github: { read: () => ({ year: null }) as unknown as GithubRead } }, () => Date.parse("2026-11-30T20:00:00.000Z"));
  const view = await wrapped.view(2026, true);
  assert.deepEqual([view.play, view.places, view.commits], [{ state: "failed" }, { state: "failed" }, { state: "not ready" }]);
  assert.deepEqual((await wrapped.view(2026, false)).places, { state: "not shared" });
});
