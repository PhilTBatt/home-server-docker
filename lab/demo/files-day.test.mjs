import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { listingsFor } from "./files-day-deals.mjs";
import { dayFiles } from "./files-day.mjs";

const modules = join(dirname(fileURLToPath(import.meta.url)), "../../api/dist/modules");
const load = (name) => import(join(modules, name));
const times = { "just after midnight": "2027-03-10T00:10:00Z", "half past seven": "2027-03-11T07:30:00Z", "three in the afternoon": "2027-06-16T14:00:00Z", "nearly midnight": "2027-11-05T23:50:00Z", "a leap day": "2028-02-29T15:00:00Z", "years from now": "2029-08-19T10:20:00Z", "the clocks change": "2027-03-28T09:00:00Z", "New Year": "2027-01-01T00:02:00Z" };
const text = (value) => (typeof value === "string" ? value : `${JSON.stringify(value)}\n`);

async function madeAt(now) {
  const files = new Map();
  await dayFiles({ now, load, put: (path, value) => files.set(path, text(value)) });
  return files;
}

const readers = [
  ["/data/reminders.json", "reminders/reminders.js", "readKept"], ["/data/lists.json", "lists/lists.js", "readListsFile"], ["/data/countdowns.json", "countdowns/countdowns.js", "readCountdownFile"], ["/data/notebook/entries.json", "notebook/book.js", "readNotebookFile"], ["/data/dogs.json", "dogs/log.js", "readDogFile"], ["/data/five-a-side.json", "fiveaside/scores.js", "readScoresFile"], ["/data/phone-inbox.json", "inbox/inbox.js", "readInboxFile"], ["/data/shared.json", "shared/shared.js", "readSharedFile"], ["/data/cant-do.json", "cantdo/cantdo.js", "readCantDoFile"], ["/data/routines.json", "routines/routines.js", "readRoutineFile"], ["/data/scenes.json", "scenes/scenes.js", "readScenesFile"], ["/data/party.json", "party/party.js", "readPartyFile"], ["/data/deckbuilder/cards.json", "deckbuilder/cards.js", "readCardsFile"], ["/data/commute.json", "commute/log.js", "readCommuteFile"], ["/data/patterns.json", "patterns/patterns.js", "readKept"], ["/data/month-tally.json", "wall/month-tally.js", "readMonthTally"], ["/data/app-opens.json", "opens/opens.js", "readOpensFile"], ["/data/wall-favourites.json", "wall/favourites.js", "readPageFavouritesFile"], ["/data/station-favourites.json", "stations/favourites.js", "readFavouritesFile"], ["/data/page-review.json", "pagereview/review.js", "readReviewFile"], ["/data/train-explorer/platforms.json", "trainexplorer/platforms.js", "readPlatformsFile"], ["/data/sensor-boards.json", "sensors/boards.js", "readBoards"], ["/data/sensor-readings.json", "sensors/sensors.js", "readKept"], ["/data/image-updates.json", "imagewatch/watch.js", "readSaved"], ["/chores/results/image-digests.json", "imagewatch/digests.js", "readRunning"], ["/data/patches/counts.json", "wall/code-counts.js", "readCodeCounts"], ["/expiry/items.json", "expiry/list.js", "readList"], ["/deals/guides.json", "deals/guides.js", "readGuides"], ["/deals/starred-ideas.json", "deals/stars.js", "readStars"], ["/data/parts.json", "parts/drawer.js", "readPartsFile"], ["/data/devices/devices.json", "devices/track.js", "readState"], ["/data/house-map.json", "housemap/settings.js", "readHouseMapFile"], ["/data/room-twin.json", "roomtwin/settings.js", "readRoomTwinFile"],
];
const lines = (files, path) => files.get(path).split("\n").filter(Boolean);

for (const [called, when] of Object.entries(times)) {
  const now = Date.parse(when);
  const files = await madeAt(now);
  const { londonNow } = await load("trains/alerts.js");
  const today = londonNow(new Date(now)).day;

  test(`${called}: every file is as its own module reads it`, async () => {
    for (const [path, module, reader] of readers) {
      const kit = await load(module);
      assert.equal(typeof kit[reader], "function", `${module} has no ${reader}`);
      const read = kit[reader](files.get(path));
      assert.ok(read !== null && read !== undefined, `${path} isn't what ${module} reads`);
    }
    const { readStored } = await load("deliveries/deliveries.js");
    assert.deepEqual([readStored(files.get("/data/deliveries.json")).dropped, readStored(files.get("/data/deliveries.json")).stored.deliveries.length], [0, 3]);
    const { keptSteps } = await load("projects/next.js");
    assert.notEqual(keptSteps(JSON.parse(files.get("/data/projects/next.json"))), null);
  });

  test(`${called}: nothing that has happened is in the future`, () => {
    const aheadIsFine = /^\/(data\/(reminders|countdowns|deliveries)|expiry)/;
    for (const [path, body] of files) {
      if (aheadIsFine.test(path)) continue;
      for (const [stamp] of body.matchAll(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g)) assert.ok(Date.parse(stamp) <= now, `${path} has ${stamp}`);
      for (const [day] of body.matchAll(/\b\d{4}-\d\d-\d\d\b/g)) assert.ok(day <= today, `${path} has ${day}`);
    }
  });

  test(`${called}: what's to come is to come`, async () => {
    const { readKept } = await load("reminders/reminders.js");
    const { reminders } = readKept(files.get("/data/reminders.json"));
    assert.ok(reminders.length >= 6);
    for (const one of reminders) if (one.at !== null) assert.ok(Date.parse(one.at) > now, one.text);
    for (const one of reminders) assert.ok(Date.parse(one.createdAt) < now, one.text);
    assert.equal(new Set(reminders.map((one) => one.id)).size, reminders.length);
    for (const one of JSON.parse(files.get("/data/countdowns.json")).countdowns) assert.ok(one.date > today);
  });

  test(`${called}: events, trails, runs, forecasts and plays keep every line`, async () => {
    const { readEvent } = await load("events/feed.js");
    const { readTrail, readDays, readKept } = await load("location/location.js");
    const { readPlaces } = await load("location/places.js");
    const forecast = await load("forecast/forecast.js");
    const { readStoredRun } = await load("deckbuilder/run.js");
    for (const path of files.keys()) {
      const day = /(\d{4}-\d\d-\d\d)\.jsonl$/.exec(path)?.[1];
      if (path.startsWith("/data/events/")) for (const line of lines(files, path)) assert.notEqual(readEvent(line, day), null, line);
      if (path.startsWith("/data/location/trail/")) assert.equal(readTrail(files.get(path), day).length, lines(files, path).length, path);
      if (path.startsWith("/data/forecast/")) for (const line of lines(files, path)) assert.notEqual(forecast.readLine(line), null, line);
    }
    for (const line of lines(files, "/data/deckbuilder/runs.jsonl")) assert.notEqual(readStoredRun(JSON.parse(line)), null, line);
    assert.equal(readPlaces(files.get("/data/location/places.json")).state, "ok");
    assert.equal(readKept(files.get("/data/location/state.json")).place.at, "home");
    const days = readDays(files.get("/data/location/days.json"));
    assert.equal(days.size, 200);
    for (const { visits } of days.values()) for (const visit of visits) assert.ok(visit.to === null || visit.to > visit.from);
    const plays = JSON.parse(files.get("/data/playtime/sessions.json"));
    assert.equal((await load("playtime/log.js")).readSessions(plays).length, plays.sessions.length);
    assert.equal((await load("daymap/tally.js")).readTally(files.get("/data/daymap/tally.json")).size, 31);
  });

  test(`${called}: the server looks well`, async () => {
    const { parseLastRun, backupMissing } = await load("system/backup.js");
    const lastRun = parseLastRun(files.get("/var/lib/home-hub/backup-last-run"));
    assert.equal(lastRun.problem, null);
    assert.equal(backupMissing({ lastRun, lastSuccess: null }, 2, new Date(now)), null);
    const drill = (await load("drill/read.js")).readResult(files.get("/var/lib/home-hub/backup-drill.json"), now);
    assert.deepEqual([drill.source.state, drill.result, drill.stale], ["ok", "pass", false]);
    const updates = (await load("updates/read.js")).readCount(files.get("/var/lib/home-hub/updates.json"), now);
    assert.deepEqual([updates.source.state, updates.security, updates.stale], ["ok", 0, false]);
    assert.equal((await load("devices/scout.js")).readScoutText(files.get("/var/lib/home-hub/scout/scout.json"), now).state, "ok");
    const { findPatterns, readKept } = await load("patterns/patterns.js");
    assert.deepEqual(findPatterns(readKept(files.get("/data/patterns.json")), new Date(now), { reminders: [], bedtimeFrom: 30, trainDays: ["tue", "wed", "thu"], trainReminder: 405 }), []);
  });

  test(`${called}: everything in the room twin is inside the room`, async () => {
    const { isOutside } = await load("roomtwin/settings.js");
    const { room, layouts } = JSON.parse(files.get("/data/room-twin.json"));
    for (const { items } of layouts) for (const item of items) assert.ok(!isOutside(item, room), item.name);
  });

  test(`${called}: the lab's reports, the records, the build list and the chores are read`, async () => {
    const mission = await load("mission/read.js");
    const { readRecord } = await load("wall/timeline.js");
    const patches = await load("roadmap/patches.js");
    const roadmap = await load("roadmap/roadmap.js");
    const chores = await load("chores/chores.js");
    let records = 0;
    for (const [path, body] of files) {
      const name = path.split("/").pop();
      if (path.includes("/lab-try/")) assert.notEqual(mission.parseLabTry(body, name.slice(0, -5), now), null, path);
      if (path.includes("/overnight/")) assert.notEqual(mission.parseNight(body, name.slice(0, -5), now), null, path);
      if (name === "pulled.json") assert.notEqual(mission.parsePulled(body, now), null);
      if (path.startsWith("/decisions/")) records += readRecord(name, body)?.date == null ? 0 : 1;
      if (/^\/chores\/results\/[0-9a-f]{16}\.json$/.test(path)) assert.notEqual(chores.readResult(name.slice(0, -5), body)?.job ?? null, null, path);
    }
    assert.equal(records, 11);
    assert.equal(patches.readWaiting(files.get("/data/patches/waiting.json")).waiting.length, 1);
    const went = patches.readRuns(files.get("/data/patches/log.jsonl"), files.get("/data/patches/numbers.tsv"));
    assert.deepEqual([went.went.length, went.went.every((one) => one.name !== null), went.trouble], [5, true, null]);
    const read = roadmap.readRoadmapText(files.get("/brain/roadmap.md"));
    assert.ok(read.sections.length > 0 && read.next !== null);
    assert.ok(!read.skipped, String(read.skipped));
  });

  test(`${called}: the deal watcher knows its listings already, and they match its searches`, async () => {
    const { readSearches } = await load("deals/searches.js");
    const { readMemory } = await load("deals/store.js");
    const { toListing } = await load("deals/ebay.js");
    const { matches } = await load("deals/match.js");
    const { searches } = readSearches(files.get("/deals/searches.json"), ["ebay"]);
    const memory = readMemory(files.get("/deals/state.json"), true);
    assert.equal(memory.searches.size, searches.length);
    for (const search of searches) {
      const found = listingsFor(search.query, now).map((one) => toListing(one, "www.ebay.co.uk"));
      assert.ok(found.length >= 2 && found.every((one) => one !== null), search.id);
      for (const one of found) assert.ok(memory.searches.get(search.id).seen.has(one.id));
      assert.ok(found.some((one) => matches(search, one, new Date(now))), `nothing matches ${search.id}`);
    }
  });
}

test("the same moment makes the same life, in well under half a second", async () => {
  const now = Date.parse(times["three in the afternoon"]);
  const began = performance.now();
  const one = await madeAt(now);
  assert.ok(performance.now() - began < 400);
  assert.deepEqual([...one], [...(await madeAt(now))]);
});

test("no real place, name or brand is in it", async () => {
  const all = [...(await madeAt(Date.parse(times["years from now"])))].map(([path, body]) => `${path} ${body}`).join("\n");
  for (const word of ["Leeds", "Manchester", "Phil", "Lego", "Ryzen", "OptiPlex"]) assert.ok(!all.includes(word), word);
  assert.ok(!all.includes("\u2014"));
});
