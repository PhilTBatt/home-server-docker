import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createOnBoard } from "../trains/change-watch.js";
import { createCommute, keptDays, keptJourneys, readCommuteFile, readJourney, readMonth, teeCommute, withCommuteTap, withJourney } from "./log.js";
import type { CommuteJourney, Sighting, WaySettings } from "./record.js";
import { personalStores } from "../privacy/setup.js";

const morning: WaySettings = { way: "morning", start: 7 * 60, end: 8 * 60 + 30, from: 6 * 60 + 45, until: 9 * 60 + 30, walk: null, planned: "07:14", walkTo: 0 };
const evening: WaySettings = { way: "evening", start: 17 * 60, end: 18 * 60 + 30, from: 16 * 60 + 45, until: 19 * 60 + 30, walk: null, planned: null, walkTo: 0 };
const london = (clock: string, day = "2026-12-02") => new Date(`${day}T${clock}:00.000Z`);
const board = (...trains: [string, string][]): Sighting => ({ trains: trains.map(([leaves, expected]) => ({ leaves, expected, cancelled: false, arrives: null, arrivesExpected: null, platform: null })), connections: null });

async function folder(): Promise<string> {
  return mkdtemp(join(tmpdir(), "b137-commute-"));
}

function journey(day: string, more: Partial<CommuteJourney> = {}): CommuteJourney {
  return { day, way: "morning", planned: "07:14", taken: "07:14", by: "usual", late: 0, cancelled: false, change: null, lost: 0, platform: null, ride: null, tram: null, trains: [{ due: "07:14", late: 0, cancelled: false }], ...more };
}

test("a morning's sightings become one journey only once the morning's checks are over, saved to a file only the API can read", async () => {
  const file = join(await folder(), "commute.json");
  const notes: Record<string, unknown>[] = [];
  const commute = createCommute([morning, evening], { file, note: (facts) => notes.push(facts) });
  commute.see("morning", board(["07:14", "07:17"], ["07:44", "On time"]), london("07:00"));
  commute.see("morning", board(["07:14", "07:22"], ["07:44", "On time"]), london("07:12"));
  assert.equal(await commute.tick(london("09:30")), 0, "not before the checks' last minute");
  assert.deepEqual((await commute.view(london("09:30"))).today, [{ way: "morning", trains: 2, tapped: false }]);
  assert.equal(await commute.tick(london("09:31")), 1);
  assert.equal(await commute.tick(london("09:40")), 0, "once a day");
  const saved = readCommuteFile(await readFile(file, "utf8"));
  assert.deepEqual(saved?.map((one) => [one.day, one.way, one.taken, one.late, one.lost]), [["2026-12-02", "morning", "07:14", 8, 8]]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  commute.see("morning", board(["07:44", "07:59"]), london("09:35"));
  assert.equal(await commute.tick(london("09:50")), 0, "a sighting after the morning's done is left out");
  assert.deepEqual((await commute.view(london("09:50"))).today, [], "and nothing more is kept for the day");
  assert.deepEqual(notes, [{ event: "recorded", way: "morning", trains: 2, known: true, late: 8, lost: 8 }], "the log line is numbers and yes or no only");
  const view = await createCommute([morning], { file }).view(london("20:00"));
  assert.deepEqual([view.month, view.stats.late, view.stats.lost, view.journeys.length, view.kept, view.trams, view.lateFrom], ["2026-12", 1, 8, 1, { journeys: 1, from: "2026-12-02" }, "not counted", 5]);
});

test("a tap is kept for the way whose checks it falls in, and names the train taken", async () => {
  const file = join(await folder(), "commute.json");
  const commute = createCommute([morning, evening], { file });
  commute.see("evening", board(["17:20", "17:26"], ["17:50", "On time"]), london("17:00"));
  commute.tap(london("17:30"), null);
  commute.tap(london("12:00"), "17:20");
  assert.equal(await commute.tick(london("19:31")), 1);
  const [one] = (await commute.view(london("20:00"))).journeys;
  assert.deepEqual([one.way, one.taken, one.by, one.late], ["evening", "17:50", "tap", 0], "the 17:20 had gone by 17:30, and the midday tap counts for neither way");
});

test("the phone's on-board tap reaches the commute as well as the change watch, and the alerts' board reads are seen as they pass", async () => {
  const seen: string[] = [];
  const fake = { see: (way: string, sighting: Sighting) => seen.push(`${way} ${sighting.trains.length}`), tap: (_at: Date, leaves: string | null) => seen.push(`tap ${leaves}`), tick: async () => 0, view: async () => { throw new Error("unused"); }, load: async () => undefined, kept: async () => ({ journeys: 0, oldest: null }), forget: async () => undefined };
  const onBoard = createOnBoard();
  const tapped = withCommuteTap(onBoard, fake);
  tapped.tap(london("07:10"), "07:14");
  assert.equal(onBoard.peek(london("07:10"))?.leaves, "07:14");
  assert.equal(withCommuteTap(onBoard, undefined), onBoard);
  const read = teeCommute(async () => board(["07:14", "On time"]), fake, "morning", (one) => one);
  await read();
  assert.deepEqual(seen, ["tap 07:14", "morning 1"]);
  const plainRead = async () => board();
  assert.equal(teeCommute(plainRead, undefined, "morning", (one) => one), plainRead, "with it off the board read is untouched");
});

test("a day left unfinished is recorded when the next day's first sighting comes", async () => {
  const file = join(await folder(), "commute.json");
  const commute = createCommute([morning], { file });
  commute.see("morning", board(["07:14", "On time"]), london("07:00", "2026-12-01"));
  commute.see("morning", board(["07:14", "On time"]), london("07:00", "2026-12-02"));
  await commute.tick(london("09:31", "2026-12-02"));
  assert.deepEqual((await commute.view(london("10:00"))).journeys.map((one) => one.day), ["2026-12-02", "2026-12-01"]);
});

test("a damaged file shows nothing and is never written over, and a save that fails keeps nothing", async () => {
  const dir = await folder();
  const file = join(dir, "commute.json");
  await writeFile(file, "{ not json");
  const notes: string[] = [];
  const commute = createCommute([morning], { file, note: (facts) => notes.push(String(facts.event)) });
  commute.see("morning", board(["07:14", "On time"]), london("07:00"));
  assert.equal(await commute.tick(london("09:31")), 0);
  assert.equal(await readFile(file, "utf8"), "{ not json");
  assert.deepEqual(notes, ["bad file"]);
  assert.equal((await commute.view(london("09:32"))).damaged, true, "and the phone is told, never that there were no journeys");
  assert.equal("damaged" in (await createCommute([morning], { file: join(dir, "none.json") }).view(london("09:32"))), false);
  const failing = createCommute([morning], { file: join(dir, "other.json"), save: async () => { throw new Error("disk full"); }, note: (facts) => notes.push(String(facts.event)) });
  failing.see("morning", board(["07:14", "On time"]), london("07:00"));
  assert.equal(await failing.tick(london("09:31")), 0);
  assert.equal(notes.at(-1), "not saved");
  assert.equal((await failing.view(london("10:00"))).journeys.length, 0);
});

test("the file is read strictly: no unknown field, no words, a tram leg only as the empty slot, and times as 24-hour times", () => {
  assert.deepEqual(readJourney(journey("2026-12-02")), journey("2026-12-02"));
  const change = { planned: "07:46", caught: "07:58", made: false, late: 3 };
  assert.deepEqual(readJourney(journey("2026-12-02", { change })), journey("2026-12-02", { change }));
  for (const bad of [{ ...journey("2026-12-02"), station: "Example Town" }, { ...journey("2026-12-02"), tram: { leaves: "08:00" } }, { ...journey("2026-12-02"), taken: "7:14" }, { ...journey("2026-12-02"), late: -1 }, { ...journey("2026-12-02"), late: 2.5 }, { ...journey("2026-12-02"), by: null }, { ...journey("2026-12-02"), way: "noon" }, { ...journey("2026-12-02"), day: "2026-13-45" }, { ...journey("2026-12-02"), change: { ...change, reason: "signals" } }, { ...journey("2026-12-02"), trains: [{ due: "07:14", late: 0, cancelled: false, reason: "x" }] }]) assert.equal(readJourney(bad), null, JSON.stringify(bad));
  assert.equal(readCommuteFile(JSON.stringify({ journeys: [journey("2026-12-02")], extra: 1 })), null);
  assert.equal(readCommuteFile(JSON.stringify({ journeys: [journey("2026-12-02"), { day: "x" }] })), null, "one bad journey refuses the file");
});

test("journeys are kept 400 days, one per day and way, the newest replacing the same day's", () => {
  assert.equal(keptDays, 400);
  const at = london("10:00");
  assert.deepEqual(keptJourneys([journey("2025-10-27"), journey("2025-10-28")], at).map((one) => one.day), ["2025-10-28"]);
  assert.deepEqual(withJourney([journey("2026-12-02", { late: 1 })], journey("2026-12-02", { late: 9 }), at).map((one) => one.late), [9]);
  assert.deepEqual(withJourney([journey("2026-12-02", { way: "evening" })], journey("2026-12-02"), at).map((one) => one.way), ["morning", "evening"]);
});

test("a month asked for is a year and a month, or none for this one", () => {
  assert.deepEqual([readMonth(undefined), readMonth(""), readMonth("2026-12")], [null, null, "2026-12"]);
  for (const bad of ["2026-13", "2026-1", "december", ["2026-12"]]) assert.equal(readMonth(bad), undefined, String(bad));
});

test("the journeys are a personal store: counted with the oldest day, and forgetting them empties the log and today's sightings", async () => {
  const file = join(await folder(), "commute.json");
  await writeFile(file, JSON.stringify({ journeys: [journey("2026-11-30"), journey("2026-12-01")] }));
  const commute = createCommute([morning, evening], { file });
  commute.see("morning", board(["07:14", "On time"]), london("07:00"));
  const [row] = personalStores({ commute, files: { commute: file } });
  assert.deepEqual([row.id, row.place, row.kept], ["commute", "disk", `${keptDays} days, at most 1000 journeys`]);
  const counted = await row.count(london("08:00"));
  assert.deepEqual([counted.items, counted.unit, counted.oldest], [2, "journeys", "2026-11-30T00:00:00.000Z"]);
  assert.ok((counted.bytes ?? 0) > 0);
  assert.equal(await row.forget?.(london("08:00")), "forgot");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { journeys: [] });
  const view = await commute.view(london("08:00"));
  assert.deepEqual([view.kept, view.today], [{ journeys: 0, from: null }, []]);
  assert.equal(await commute.tick(london("09:31")), 0, "nothing seen before forgetting is recorded after it");
});

test("a log from before platforms and rides reads as not known, and a wrong one is refused", () => {
  const { platform: _platform, ride: _ride, ...old } = journey("2026-12-02");
  assert.deepEqual(readJourney(old), journey("2026-12-02"));
  assert.deepEqual(readJourney(journey("2026-12-02", { platform: "2", ride: 32 })), journey("2026-12-02", { platform: "2", ride: 32 }));
  for (const bad of [{ ride: -1 }, { ride: 1.5 }, { ride: 601 }, { platform: "two much" }, { platform: 2 }]) assert.equal(readJourney({ ...journey("2026-12-02"), ...bad }), null, JSON.stringify(bad));
  const { ride: _only, ...half } = journey("2026-12-02");
  assert.equal(readJourney(half), null);
});

test("the ride is asked for once the journey is over, and one that can't be told is kept as not known", async () => {
  const asked: string[] = [];
  const file = join(await folder(), "commute.json");
  const commute = createCommute([morning], { file, ride: async (day, way, leaves) => { asked.push(`${day} ${way} ${leaves}`); return 32; } });
  commute.see("morning", board(["07:14", "On time"]), london("07:00"));
  await commute.tick(london("09:31"));
  assert.deepEqual([asked, (await commute.view(london("09:40"))).journeys[0].ride], [["2026-12-02 morning 07:14"], 32]);
  const failing = createCommute([morning], { file: join(await folder(), "commute.json"), ride: async () => { throw new Error("no trail"); } });
  failing.see("morning", board(["07:14", "On time"]), london("07:00"));
  await failing.tick(london("09:31"));
  assert.equal((await failing.view(london("09:40"))).journeys[0].ride, null);
});

test("a journey that couldn't be saved is tried again each minute, noted once, and its ride is asked for once", async () => {
  const file = join(await folder(), "commute.json");
  let full = true;
  let asked = 0;
  const notes: string[] = [];
  const commute = createCommute([morning], {
    file,
    note: (facts) => notes.push(String(facts.event)),
    ride: async () => ((asked += 1), 33),
    save: async (path, text) => {
      if (full) throw new Error("disk full");
      await writeFile(path, text);
    },
  });
  commute.see("morning", board(["07:14", "On time"]), london("07:00"));
  commute.tap(london("07:10"), "07:14");
  for (const clock of ["09:31", "09:32"]) assert.equal(await commute.tick(london(clock)), 0);
  full = false;
  assert.equal(await commute.tick(london("09:33")), 1);
  assert.equal(await commute.tick(london("09:34")), 0);
  assert.deepEqual([notes, asked], [["not saved", "recorded"], 1]);
  assert.equal(readCommuteFile(await readFile(file, "utf8"))?.length, 1);
});

test("a tap taken back is taken out of the day's count, and everything already kept stays", async () => {
  const taken: string[] = [];
  const onBoard = { tap: () => {}, peek: () => null, clear: () => {}, untap: () => void taken.push("watch") };
  const commute = createCommute([morning], { file: join(await folder(), "commute.json") });
  commute.see("morning", board(["07:14", "On time"]), london("07:00"));
  const tapped = withCommuteTap(onBoard, commute);
  tapped.tap(london("07:10"), "07:14");
  assert.equal((await commute.view(london("07:11"))).today[0].tapped, true);
  tapped.untap?.(london("07:12"));
  assert.deepEqual([(await commute.view(london("07:13"))).today[0].tapped, taken], [false, ["watch"]]);
  await commute.tick(london("09:31"));
  tapped.untap?.(london("09:35"));
  assert.equal((await commute.view(london("09:40"))).kept.journeys, 1);
});

test("the last journey he tapped for is the newest one with a tap that ran, never the usual train the log supposed", async () => {
  const file = join(await folder(), "commute.json");
  const kept = [journey("2026-12-01", { by: "tap" }), journey("2026-12-02", { by: "tap", trains: [{ due: "07:14", late: null, cancelled: true }] }), journey("2026-12-03")];
  await writeFile(file, JSON.stringify({ journeys: kept }));
  assert.equal((await createCommute([morning], { file }).lastTapped?.())?.day, "2026-12-01");
  assert.equal(await createCommute([morning], { file: join(await folder(), "none.json") }).lastTapped?.(), null);
});
