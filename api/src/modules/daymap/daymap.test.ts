import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TrailPoint } from "../location/location.js";
import { projectsCaps } from "../projects/types.js";
import { createJarvisDesk } from "../wall/jarvis.js";
import { clock, createDayMap, longestAway, shortName } from "./daymap.js";
import { asked, talliedDesk } from "./desk.js";
import { drawHeight, drawTrail, drawWidth, kindOf, legsOf, mostDrawn, pointAt, rideAround, type Leg } from "./draw.js";
import { readDayMap } from "./settings.js";
import { personalStores } from "../privacy/setup.js";
import { createDayTally, hourOf, readTally, tallyDays, tallyFile } from "./tally.js";

const midnight = Date.parse("2026-11-30T00:00:00.000Z");
const at = (h: number, m = 0) => midnight + (h * 60 + m) * 60_000;
const point = (when: number, lat: number, lon: number, more: Partial<TrailPoint> = {}): TrailPoint => ({ at: when, lat, lon, acc: 10, vel: null, ...more });

function trailOfDay(): TrailPoint[] {
  const walk = Array.from({ length: 13 }, (_, i) => point(at(7, 2 + i), 0.001 + i * 0.0007, 0.001));
  const ride = Array.from({ length: 10 }, (_, i) => point(at(7, 15 + i * 2), 0.0094 + i * 0.012, 0.001 + i * 0.008));
  return [point(at(6, 30), 0.001, 0.001), ...walk, ...ride, point(at(9, 0), 0.1174, 0.073)];
}

const visits = (day: string) =>
  Promise.resolve(
    day === "2026-11-30"
      ? [
          { id: "home", name: "Example Home", from: "2026-11-29T22:00:00.000Z", to: "2026-11-30T07:01:00.000Z" },
          { id: "office", name: "Example Office", from: "2026-11-30T08:45:00.000Z", to: null },
        ]
      : [],
  );

test("the day map's switches are off unless set; DAY_MAP needs LOCATION, the wall's page needs DAY_MAP and the wall, and the songs need DAY_MAP and SPOTIFY", () => {
  assert.deepEqual(readDayMap({}, { location: false, wall: false, spotify: false }), { settings: null, notAllowed: [] });
  assert.deepEqual(readDayMap({ DAY_MAP: "on", WALL_DAY_MAP: "on", DAY_MAP_MUSIC: "on" }, { location: true, wall: true, spotify: true }).settings, { on: true, wall: true, music: true });
  assert.match(readDayMap({ DAY_MAP: "on" }, { location: false, wall: true, spotify: true }).notAllowed.join(), /DAY_MAP \(on needs LOCATION=on/);
  assert.match(readDayMap({ WALL_DAY_MAP: "on" }, { location: true, wall: true, spotify: true }).notAllowed.join(), /WALL_DAY_MAP \(on needs DAY_MAP=on/);
  assert.match(readDayMap({ DAY_MAP: "on", WALL_DAY_MAP: "on" }, { location: true, wall: false, spotify: true }).notAllowed.join(), /WALL_DAY_MAP \(on needs WALL_TOKEN set/);
  assert.match(readDayMap({ DAY_MAP: "on", DAY_MAP_MUSIC: "on" }, { location: true, wall: true, spotify: false }).notAllowed.join(), /DAY_MAP_MUSIC \(on needs SPOTIFY_CLIENT_ID and SPOTIFY_REDIRECT_URI set/);
  assert.match(readDayMap({ DAY_MAP_MUSIC: "on" }, { location: true, wall: true, spotify: true }).notAllowed.join(), /DAY_MAP_MUSIC \(on needs DAY_MAP=on/);
  assert.match(readDayMap({ DAY_MAP: "yes" }, { location: true, wall: true, spotify: true }).notAllowed.join(), /DAY_MAP \(off or on\)/);
});

test("the drawing is the trail fitted into a 1000 by 560 box with no origin or scale: whole numbers, minutes of the day and a kind, never a coordinate", () => {
  const drawn = drawTrail([...trailOfDay(), point(at(9, 5), 5, 5, { acc: 500 })], midnight);
  assert.ok(drawn.length > 5);
  for (const one of drawn) {
    assert.deepEqual(Object.keys(one).sort(), ["k", "m", "x", "y"]);
    assert.ok(Number.isInteger(one.x) && Number.isInteger(one.y) && one.x >= 0 && one.x <= drawWidth && one.y >= 0 && one.y <= drawHeight, JSON.stringify(one));
  }
  assert.equal(drawn[0].m, 390);
  assert.equal(drawn.at(-1)?.m, 540, "a fix worse than 100 m is left out");
  assert.ok(drawn.some((one) => one.k === "ride") && drawn.some((one) => one.k === "walk"));
  assert.equal(drawn.find((one) => one.m === 422)?.k, "gap", "over 20 minutes without a fix is a gap, not a line");
  assert.ok(drawn[0].y > drawn.at(-1)!.y, "north is up");
  const one = drawTrail([point(at(1), 0.5, 0.5)], midnight);
  assert.deepEqual(one, [{ m: 60, x: 500, y: 280, k: "walk" }]);
  assert.deepEqual(drawTrail([], midnight), []);
  const many = drawTrail(Array.from({ length: 3000 }, (_, i) => point(midnight + i * 20_000, (i % 2) * 0.05, (i % 3) * 0.05)), midnight);
  assert.equal(many.length, mostDrawn);
  assert.equal(many.at(-1)?.m, Math.round((2999 * 20_000) / 6000) / 10, "the last fix is always kept");
});

test("a leg is a ride at 7 m/s or more (the phone's own speed first), a walk below; standing still and time inside a place aren't legs", () => {
  assert.equal(kindOf(point(at(8), 0, 0), point(at(8, 1), 0.01, 0)), "ride");
  assert.equal(kindOf(point(at(8), 0, 0), point(at(8, 1), 0.001, 0)), "walk");
  assert.equal(kindOf(point(at(8), 0, 0), point(at(8, 1), 0.001, 0, { vel: 9 })), "ride");
  assert.equal(kindOf(point(at(8), 0, 0), point(at(8, 30), 0.001, 0)), "gap");
  const legs = legsOf(trailOfDay(), midnight);
  assert.deepEqual(legs.map((leg) => [leg.kind, leg.from, leg.to]), [["walk", 422, 434], ["ride", 435, 453]]);
  assert.ok(legs[0].metres > 800 && legs[0].metres < 1000, String(legs[0].metres));
  const still = Array.from({ length: 10 }, (_, i) => point(at(10, i), 0.001 + (i % 2) * 0.00001, 0.001));
  assert.deepEqual(legsOf(still, midnight), []);
  assert.deepEqual(legsOf(trailOfDay(), midnight, (minute) => minute < 440).map((leg) => [leg.kind, leg.from, leg.to]), [["ride", 439, 453]]);
  assert.deepEqual(pointAt([{ m: 1, x: 1, y: 2, k: "walk" }, { m: 5, x: 3, y: 4, k: "walk" }], 3), { x: 1, y: 2 });
  assert.equal(pointAt([], 3), null);
});

test("the counts are numbers per London hour, kept in tally.json (mode 600) for 31 days; songs are counted once each, by when they were played", async () => {
  const folder = await mkdtemp(join(tmpdir(), "daymap-"));
  let clockNow = at(10);
  const tally = createDayTally({ folder, now: () => clockNow });
  await tally.add("jarvis", at(9, 5));
  await tally.add("jarvis", at(9, 59));
  await tally.add("pages", at(9, 30));
  await tally.add("jarvis", at(12), );
  assert.equal(await tally.songs([at(8), at(8, 3), at(8)]), 2);
  assert.equal(await tally.songs([at(8, 3), at(9)]), 1, "a song already counted isn't counted again");
  const day = tally.day("2026-11-30");
  assert.equal(day.jarvis[9], 2);
  assert.equal(day.jarvis[12], 0, "a time ahead of now isn't counted");
  assert.equal(day.pages[9], 1);
  assert.deepEqual([day.songs[8], day.songs[9]], [2, 1]);
  assert.equal((await stat(join(folder, tallyFile))).mode & 0o777, 0o600);
  const text = await readFile(join(folder, tallyFile), "utf8");
  assert.ok(!/[a-z]{12,}/i.test(text.replace(/jarvis|pages|songs|lastSong/g, "")), "numbers only");
  const again = createDayTally({ folder, now: () => clockNow });
  await again.load();
  assert.equal(again.day("2026-11-30").jarvis[9], 2);
  assert.equal(again.lastSong(), at(9));
  clockNow = at(10) + 40 * 86_400_000;
  for (let i = 0; i < 35; i++) await again.add("pages", at(10) + i * 86_400_000);
  assert.equal(Object.keys(JSON.parse(await readFile(join(folder, tallyFile), "utf8"))).length, 31);
  await writeFile(join(folder, tallyFile), "not json");
  const broken = createDayTally({ folder });
  await broken.load();
  assert.equal(broken.day("2026-11-30").jarvis[9], 0);
  assert.equal(readTally(JSON.stringify({ "2026-11-30": { jarvis: [1], pages: [], songs: [] } })).size, 0, "a day with the wrong shape is left out");
  assert.deepEqual(hourOf(Date.parse("2026-07-01T00:30:00.000Z")), { day: "2026-07-01", hour: 1 }, "hours are London's");
});

test("Jarvis's chats are counted as he starts thinking from rest, once per question, and pages as they open; the desk works as before", async () => {
  assert.equal(asked(null, "thinking"), true);
  assert.equal(asked("heard", "thinking"), true);
  assert.equal(asked("speaking", "thinking"), false);
  assert.equal(asked("waiting", "speaking"), false);
  const tally = createDayTally({ folder: null, now: () => at(11) });
  const desk = talliedDesk(createJarvisDesk(), tally);
  const report = (activity: "waiting" | "thinking" | "speaking") => desk.report({ activity, muted: false, heard: null, said: null, lookUp: null }, at(10));
  for (const one of ["waiting", "thinking", "thinking", "speaking", "thinking", "waiting", "thinking"] as const) report(one);
  desk.openPage("daymap", "words", at(10, 1));
  await tally.songs([]);
  assert.equal(tally.day("2026-11-30").jarvis[10], 2);
  assert.equal(tally.day("2026-11-30").pages[10], 1);
  assert.equal(desk.view(at(10, 1)).page?.id, "daymap");
  desk.openPage("canvas", "jarvis", at(10, 2), 30_000);
  assert.equal(desk.view(at(10, 2)).page?.shownMs, 30_000, "a page opened for a time keeps its time through the tally");
});

test("the day map joins the trail, places, legs, games, commits, modes and counts for today; the summary has names, times and counts only", async () => {
  const tally = createDayTally({ folder: null, now: () => at(19, 20) });
  await tally.add("jarvis", at(8, 10));
  await tally.songs([at(7, 20)]);
  const map = createDayMap(
    {
      location: { trail: async (day) => (day === "2026-11-30" ? trailOfDay() : []), visits },
      tally,
      games: () => [{ platform: "steam", id: "1", name: "Test\u200bFortress", start: new Date(at(18)).toISOString(), end: new Date(at(19)).toISOString() }],
      commits: () => ({ source: { state: "ok", why: null }, at: null, projects: [{ owner: "example", name: "one", commits: [{ sha: "a", at: new Date(at(12, 5)).toISOString(), message: "x" }, { sha: "b", at: new Date(at(-2)).toISOString(), message: "y" }] }] }) as never,
      events: () => ({ day: "2026-11-30", seq: 1, all: true, more: 0, events: [{ seq: 1, at: new Date(at(18, 30)).toISOString(), kind: "mode.switched", audience: "room", title: "", facts: { to: "gaming", from: "normal", by: "voice" } }] }),
    },
    { now: () => at(19, 20), music: true },
  );
  const view = await map.read("today");
  assert.equal(view.now, 1160);
  assert.equal(view.length, 1440);
  assert.deepEqual(view.stops.map((stop) => [stop.name, stop.home, stop.from, stop.to]), [["Example Home", true, 0, 421], ["Example Office", false, 525, null]]);
  assert.deepEqual(view.strip.map((band) => [band.row, band.kind, band.from, band.to, band.label]), [["where", "home", 0, 421, "Example Home"], ["where", "walk", 422, 434, null], ["where", "ride", 435, 453, null], ["where", "place", 525, 1160, "Example Office"], ["doing", "gaming", 1080, 1140, "Test Fortress"]]);
  assert.deepEqual([view.hours.jarvis[8], view.hours.songs[7], view.hours.commits[12], view.hours.commits.reduce((a, b) => a + b)], [1, 1, 1, 1]);
  assert.deepEqual(view.modes, [{ m: 1110, to: "gaming" }]);
  assert.deepEqual(view.totals.away, { name: "Example Office", minutes: 635 });
  assert.equal(view.totals.rideMinutes, 18);
  assert.ok(!/"lat"|"lon"|0\.00/.test(JSON.stringify(view)), "no coordinate in the view");
  const summary = await map.summary("today");
  assert.deepEqual(summary.visits, [{ name: "Example Home", from: "22:00", to: "07:01" }, { name: "Example Office", from: "08:45", to: null }]);
  assert.deepEqual(summary.gaming, [{ game: "Test Fortress", from: "18:00", to: "19:00" }]);
  assert.deepEqual(summary.counts, { jarvis: 1, pages: 0, songs: 1, commits: 1 });
  assert.deepEqual(summary.modes, [{ at: "18:30", to: "gaming" }]);
  assert.ok(!/"x"|"y"|"lat"|"lon"|drawing/.test(JSON.stringify(summary)), "the summary has no drawing and no coordinates");
  const yesterday = await map.read("yesterday");
  assert.deepEqual([yesterday.day, yesterday.today, yesterday.now, yesterday.drawing.length, yesterday.sources.modes], ["2026-11-29", false, null, 0, "not kept"]);
  const quiet = createDayMap({ location: { trail: async () => [], visits: async () => [] }, tally }, { now: () => at(19, 20) });
  const off = await quiet.read("today");
  assert.deepEqual(off.sources, { music: "off", games: "off", commits: "off", modes: "off" });
  assert.equal(off.hours.songs.reduce((a, b) => a + b), 0, "songs aren't shown while DAY_MAP_MUSIC is off");
  assert.equal((await quiet.summary("today")).counts.songs, null);
});

test("the ride a train belongs to starts about when it left, joins a change of trains, and stops at the first long gap", () => {
  const ride = (from: number, to: number): Leg => ({ kind: "ride", from, to, metres: 100 });
  const walk: Leg = { kind: "walk", from: 452, to: 463, metres: 900 };
  assert.deepEqual(rideAround([walk, ride(466, 480), ride(492, 498), ride(1070, 1100)], 464), { kind: "ride", from: 466, to: 498, metres: 200 });
  assert.equal(rideAround([ride(400, 420)], 464), null, "one long before isn't it");
  assert.equal(rideAround([walk], 464), null);
});

test("the whole day gives the wall's Your day the same map, with each stop's place id and each leg's metres kept inside the hub", async () => {
  const day = createDayMap({ location: { trail: async (one) => (one === "2026-11-30" ? trailOfDay() : []), visits }, tally: createDayTally({ folder: null, now: () => at(19, 20) }) }, { now: () => at(19, 20) });
  const whole = await day.whole?.("today");
  assert.deepEqual(whole?.view, await day.read("today"), "the page the old look draws hasn't changed");
  assert.equal(whole?.places.length, whole?.view.stops.length);
  assert.equal(whole?.legs.filter((leg) => leg.kind === "walk").reduce((sum, leg) => sum + leg.metres, 0), whole?.view.totals.walkMetres);
  assert.doesNotMatch(JSON.stringify(whole), /"(lat|lon)"/);
});

test("names are tidied and cut at 40 characters; times are London's; the longest stay away from home adds up a place's visits", () => {
  assert.equal(shortName("A\u202eB\n  C"), "A B C");
  assert.equal([...shortName("x".repeat(60))].length, 40);
  assert.equal(clock(Date.parse("2026-07-01T07:30:00.000Z")), "08:30");
  assert.deepEqual(longestAway([{ id: "a", name: "A", from: 0, to: 60_000 * 30 }, { id: "b", name: "B", from: 0, to: 60_000 * 40 }, { id: "a", name: "A", from: 0, to: 60_000 * 20 }, { id: "home", name: "H", from: 0, to: 60_000 * 600 }]), { name: "A", minutes: 50 });
  assert.equal(longestAway([]), null);
});

test("the songs are asked of Spotify after the last one counted, at most a day back, and a failure counts nothing", async () => {
  const asks: number[] = [];
  const tally = createDayTally({ folder: null, now: () => at(12) });
  const map = createDayMap({ location: { trail: async () => [], visits: async () => [] }, tally, recent: async (after) => (asks.push(after), [at(11), at(11, 4)]) }, { now: () => at(12), music: true });
  assert.equal(await map.pollMusic(), 2);
  assert.equal(await map.pollMusic(), 0);
  assert.deepEqual(asks, [at(12) - 86_400_000, at(11, 4)]);
  const failing = createDayMap({ location: { trail: async () => [], visits: async () => [] }, tally, recent: async () => Promise.reject(new Error("no")) }, { now: () => at(12), music: true });
  assert.equal(await failing.pollMusic(), -1);
  const off = createDayMap({ location: { trail: async () => [], visits: async () => [] }, tally, recent: async () => [at(11, 30)] }, { now: () => at(12) });
  assert.equal(await off.pollMusic(), 0);
});

test("commits and songs that couldn't all be read are null in the summary, never none or too few", async () => {
  const commit = (when: number) => ({ sha: String(when), at: new Date(when).toISOString(), message: "x" });
  const month = { month: "2026-11", days: 1, commits: 1, more: false };
  const project = (more: object) => ({ owner: "example", name: "one", source: { state: "ok", why: null }, at: new Date(at(19)).toISOString(), month, commits: [commit(at(12)), commit(at(-2))], ...more });
  const nowhere = { trail: async () => [], visits: async () => [] };
  const counted = async (projects: object[], choice: "today" | "yesterday" = "today") => {
    const map = createDayMap({ location: nowhere, tally: createDayTally({ folder: null }), commits: () => ({ source: { state: "ok", why: null }, at: null, projects }) as never }, { now: () => at(19, 20) });
    return (await map.summary(choice)).counts.commits;
  };
  const failed = { state: "failed", why: "GitHub didn't answer" };
  const many = Array.from({ length: projectsCaps.commits }, (_, i) => commit(at(18) - i * 60_000));
  assert.deepEqual([await counted([project({})]), await counted([project({})], "yesterday"), await counted([project({ commits: [] })])], [1, 1, 0]);
  assert.equal(await counted([]), null, "nothing read yet");
  assert.equal(await counted([project({}), project({ source: failed, at: null, month: null, commits: [] })]), null, "one never read");
  assert.deepEqual([await counted([project({ source: failed })]), await counted([project({ source: failed })], "yesterday")], [null, 1], "not read since, but yesterday was over by then");
  assert.deepEqual([await counted([project({ commits: many })]), await counted([project({ commits: many })], "yesterday")], [null, null], "the newest are kept, and there may be more behind them");
  assert.equal(await counted([project({ commits: [...many.slice(1), commit(at(-2))] })]), projectsCaps.commits - 1);
  let signedIn = false;
  let clockNow = at(19);
  const music = createDayMap({ location: nowhere, tally: createDayTally({ folder: null, now: () => clockNow }), recent: async () => (signedIn ? [at(11)] : Promise.reject(new Error("no"))) }, { now: () => clockNow, music: true });
  const songs = async (choice: "today" | "yesterday" = "today") => (await music.summary(choice)).counts.songs;
  await music.pollMusic();
  assert.equal(await songs(), null);
  signedIn = true;
  await music.pollMusic();
  assert.equal(await songs(), 1);
  signedIn = false;
  clockNow = at(20);
  await music.pollMusic();
  assert.deepEqual([await songs(), await songs("yesterday")], [null, 0]);
});

test("a place you walked to is put where you stopped, not part-way along where you went next, on a day that covers a lot of ground", async () => {
  const walk = Array.from({ length: 6 }, (_, i) => point(at(9, i), 0.45 + i * 0.0002, 0.001));
  const still = Array.from({ length: 5 }, (_, i) => point(at(9, 6 + i * 10), 0.451, 0.001));
  const ride = Array.from({ length: 10 }, (_, i) => point(at(9, 50 + i), 0.43 - i * 0.04, 0.001));
  const stay = [{ id: "library", name: "Example Library", from: new Date(at(9, 4)).toISOString(), to: new Date(at(9, 48)).toISOString() }];
  const map = createDayMap({ location: { trail: async (day) => (day === "2026-11-30" ? [...walk, ...still, ...ride] : []), visits: async (day) => (day === "2026-11-30" ? stay : []) }, tally: createDayTally({ folder: null, now: () => at(19) }) }, { now: () => at(19) });
  const { stops, drawing } = await map.read("today");
  assert.deepEqual(drawing.filter((one) => one.m < 590).length, 1, "every step near the place is too small to draw");
  assert.deepEqual([stops[0].x, stops[0].y], [drawing[0].x, drawing[0].y]);
});

test("today's map stops at now: a fix the phone dated later isn't drawn or counted", async () => {
  const tally = createDayTally({ folder: null, now: () => at(7, 20) });
  const map = createDayMap({ location: { trail: async () => trailOfDay(), visits: async () => [] }, tally }, { now: () => at(7, 20) });
  const view = await map.read("today");
  assert.ok(view.drawing.length > 0);
  assert.ok(view.drawing.every((one) => one.m <= 440), JSON.stringify(view.drawing.at(-1)));
  assert.equal(view.totals.points, trailOfDay().filter((one) => one.at <= at(7, 20)).length);
});

test("the counts are a personal store: counted by day with the oldest, and forgetting them empties the file and starts again", async () => {
  const folder = await mkdtemp(join(tmpdir(), "daymap-privacy-"));
  const at = Date.parse("2026-11-30T10:15:00.000Z");
  const tally = createDayTally({ folder, now: () => at });
  await tally.add("jarvis", at);
  await tally.add("pages", at - 86_400_000);
  const [row] = personalStores({ dayTally: tally, files: { dayTally: folder } });
  assert.deepEqual([row.id, row.place, row.kept], ["daymap", "disk", `${tallyDays} days`]);
  const counted = await row.count(new Date(at));
  assert.deepEqual([counted.items, counted.unit, counted.oldest], [2, "days", "2026-11-29T00:00:00.000Z"]);
  assert.ok((counted.bytes ?? 0) > 0);
  assert.equal(await row.forget?.(new Date(at)), "forgot");
  assert.equal(await readFile(join(folder, tallyFile), "utf8"), "{}");
  assert.deepEqual(await tally.kept(), { days: 0, oldest: null });
  assert.deepEqual(tally.day("2026-11-30").jarvis.reduce((a, b) => a + b, 0), 0);
});

test("forgetting the counts says so when the file can't be written, and keeps them until it can", async () => {
  const folder = await mkdtemp(join(tmpdir(), "daymap-forget-"));
  const file = join(folder, tallyFile);
  const when = Date.parse("2026-11-30T10:15:00.000Z");
  const logs: string[] = [];
  const tally = createDayTally({ folder, now: () => when, log: (facts) => logs.push(String(facts.event)) });
  await tally.add("jarvis", when);
  await rm(file);
  await mkdir(file);
  const [row] = personalStores({ dayTally: tally, files: { dayTally: folder } });
  await assert.rejects(Promise.resolve(row.forget?.(new Date(when))));
  assert.deepEqual(logs, ["not saved"]);
  assert.deepEqual([(await tally.kept()).days, tally.day("2026-11-30").jarvis[10]], [1, 1]);
  await tally.add("jarvis", when);
  assert.deepEqual(logs, ["not saved", "not saved"], "a count that can't be saved is still only logged");
  await rm(file, { recursive: true });
  assert.equal(await row.forget?.(new Date(when)), "forgot");
  assert.equal(await readFile(file, "utf8"), "{}");
});

test("shortName takes out hidden tag letters and the other invisible characters", () => {
  assert.equal(shortName(`Gym${String.fromCodePoint(0xe0041)}\u2066\u3164`), "Gym");
});

test("a tally file that can't be read is never written over, is tried again, and a damaged one is kept as .bad", async () => {
  const folder = await mkdtemp(join(tmpdir(), "daymap-bad-"));
  const day = Date.parse("2026-12-02T09:00:00Z");
  const file = join(folder, tallyFile);
  await mkdir(file);
  const logs: string[] = [];
  const tally = createDayTally({ folder, now: () => day, log: (facts) => logs.push(String(facts.event)) });
  await tally.load();
  await tally.add("jarvis", day);
  assert.equal((await stat(file)).isDirectory(), true);
  assert.deepEqual(logs, ["unreadable", "not saved"]);
  await rm(file, { recursive: true });
  const old = createDayTally({ folder, now: () => day });
  await old.add("pages", day);
  await tally.add("jarvis", day);
  const both = JSON.parse(await readFile(file, "utf8"))["2026-12-02"];
  assert.deepEqual([both.jarvis[9], both.pages[9]], [1, 1]);
  await writeFile(file, "{ half");
  const damaged = createDayTally({ folder, now: () => day });
  await damaged.add("jarvis", day);
  assert.equal(await readFile(`${file}.bad`, "utf8"), "{ half");
  await damaged.forget();
  await assert.rejects(stat(`${file}.bad`));
});
