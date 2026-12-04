import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { sampleFeed, sampleStops, sampleZip } from "./fixtures.js";
import { buildTimetable, type Lines } from "./gtfs.js";
import { isPlaceWays, mostPlaces, samePlaces } from "./places.js";
import { createTramTimetable, isTimetable, matches, timetableFile, timetableFolder } from "./timetable.js";

const built = new Date("2026-11-30T03:00:00.000Z");

function linesFrom(files: Record<string, string>): Lines {
  return (name) => {
    const text = files[name];
    return text === undefined ? null : (async function* () {
      for (const line of text.split("\n")) yield line.replace(/\r$/, "");
    })();
  };
}

test("with places asked for, the timetable also keeps each place's trams from TRAMS_FROM: leaving, arriving (the arrival time where there is one) and where they're going; without, nothing changes", async () => {
  const plain = await buildTimetable(linesFrom(sampleFeed), sampleStops, built);
  assert.equal(plain.places, undefined);
  const feed = { ...sampleFeed, "stop_times.txt": sampleFeed["stop_times.txt"].replace("T1,08:20:00,08:20:00,F1,3", "T1,08:19:00,08:20:00,F1,3") };
  const withPlaces = await buildTimetable(linesFrom(feed), { ...sampleStops, places: ["Far End", "Top End", "Nowhere"] }, built);
  assert.deepEqual(withPlaces.places, [
    { to: "Far End", found: 1, trams: [["WK", 480, 499, "Far End"], ["LATE", 1450, 1470, "Far End, via Quay"]] },
    { to: "Top End", found: 1, trams: [["WK", 485, 505, "Top End"]] },
    { to: "Nowhere", found: 0, trams: [] },
  ]);
  assert.deepEqual(withPlaces.out, plain.out, "the journey's own trams are the same");
  assert.deepEqual(withPlaces.home, plain.home);
  assert.ok("LATE" in withPlaces.services && "WK" in withPlaces.services);
  assert.equal(isTimetable(withPlaces), true);
  const noStops = await buildTimetable(linesFrom(sampleFeed), { out: null, home: null, places: ["Far End"] }, built);
  assert.equal(noStops.places, undefined, "no TRAMS_FROM, no places");
});

test("a kept timetable matches only when its places are the ones asked for; with none asked for, any kept places are fine; places are read strictly", async () => {
  const kept = await buildTimetable(linesFrom(sampleFeed), { ...sampleStops, places: ["Far End"] }, built);
  const base = { url: "https://odata.tfgm.com/x.zip", change: 8, ...sampleStops };
  assert.equal(matches(kept, { ...base, places: ["far end"] }), true);
  assert.equal(matches(kept, { ...base, places: ["Far End", "Top End"] }), false);
  assert.equal(matches(kept, { ...base, places: ["Top End"] }), false);
  assert.equal(matches(kept, base), true);
  const plain = await buildTimetable(linesFrom(sampleFeed), sampleStops, built);
  assert.equal(matches(plain, { ...base, places: ["Far End"] }), false, "turning places on downloads again");
  assert.equal(samePlaces(undefined, []), true);
  for (const bad of [{}, [{ to: "A", found: 1, trams: [["WK", 10, 5, "A"]] }], [{ to: "A", found: 1, trams: [["WK", 10, 12]] }], [{ to: "A", found: "1", trams: [] }], Array.from({ length: mostPlaces + 1 }, () => ({ to: "A", found: 1, trams: [] }))]) assert.equal(isPlaceWays(bad), false, JSON.stringify(bad).slice(0, 80));
  assert.equal(isTimetable({ ...plain, places: [{ to: "A", found: 1, trams: [["WK", 10, 5, "A"]] }] }), false);
});

test("the downloaded timetable keeps the places, and timetable() hands back the whole kept file for the planner", async () => {
  const dir = await mkdtemp(join(tmpdir(), "tram-places-"));
  try {
    const zip = sampleZip();
    const facts: Record<string, number | string>[] = [];
    const timetable = createTramTimetable({ settings: { url: "https://odata.tfgm.com/x.zip", change: 8, ...sampleStops, places: ["Far End"] }, dir, fetcher: (async () => new Response(new Uint8Array(zip))) as typeof fetch, log: { info: (one) => facts.push(one) } });
    await assert.rejects(timetable.timetable?.() ?? Promise.reject(new Error("none")), /hasn't been downloaded yet/);
    assert.equal(await timetable.refresh(built), true);
    const whole = await timetable.timetable?.();
    assert.equal(whole?.places?.[0].trams.length, 2);
    assert.equal(facts[0].places, 1);
    const onDisk = JSON.parse(await readFile(join(dir, timetableFolder, timetableFile), "utf8"));
    assert.equal(onDisk.places.length, 1);
    await writeFile(join(dir, timetableFolder, timetableFile), JSON.stringify({ ...onDisk, places: undefined }));
    const asking = createTramTimetable({ settings: { url: "https://odata.tfgm.com/x.zip", change: 8, ...sampleStops, places: ["Far End"] }, dir, fetcher: (async () => new Response(new Uint8Array(zip))) as typeof fetch });
    await assert.rejects(asking.timetable?.() ?? Promise.reject(new Error("none")), /hasn't been downloaded yet/, "a file without the places isn't used, so the next hourly check downloads again");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
