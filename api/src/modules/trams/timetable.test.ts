import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TramsView } from "./board.js";
import { sampleFeed, sampleStops, sampleZip, zipOf } from "./fixtures.js";
import { buildTimetable, type Lines, type Timetable, type TimetableWay } from "./gtfs.js";
import { tramAfter } from "./legs.js";
import type { TimetableSettings } from "./settings.js";
import { createTramTimetable, download, everyMs, isTimetable, nextTrams, noStops, notYet, retryMs, runs, timetableFile, timetableFolder, tramsFrom, viewOfTimetable } from "./timetable.js";

const settings: TimetableSettings = { url: "https://odata.tfgm.com/opendata/downloads/TfGMgtfsnew.zip", ...sampleStops, change: 8 };
const built = new Date("2026-11-30T03:00:00.000Z");

function linesFrom(files: Record<string, string>): Lines {
  return (name) => {
    const text = files[name];
    return text === undefined ? null : (async function* () {
      for (const line of text.split("\n")) yield line.replace(/\r$/, "");
    })();
  };
}

async function sample(): Promise<Timetable> {
  return buildTimetable(linesFrom(sampleFeed), sampleStops, built);
}

function outOf(timetable: Timetable): TimetableWay {
  assert.ok(timetable.out !== null);
  return timetable.out;
}

async function inFolder(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "tram-timetable-"));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function fakeFetch(answer: () => Response) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return answer();
  }) as typeof fetch;
  return { fetcher, calls };
}

test("a service runs on its weekdays between its dates, on its added dates and never on its removed ones", async () => {
  const { services } = await sample();
  assert.deepEqual(["2026-12-01", "2026-12-05", "2026-12-25", "2027-01-04", "2026-10-30"].map((day) => runs(services.WK, day)), [true, false, false, false, false]);
  assert.deepEqual(["2026-12-05", "2026-12-25", "2026-12-26", "2026-12-01"].map((day) => runs(services.SAT, day)), [true, true, true, false]);
  assert.equal(runs(undefined, "2026-12-01"), false);
});

test("the next trams come from today's services in London time, a tram after midnight from yesterday's, only those within 3 hours, soonest first, each marked with no platform, status or carriages", async () => {
  const timetable = await sample();
  assert.deepEqual(nextTrams(timetable, outOf(timetable), new Date("2026-12-01T07:50:00.000Z")), [{ leaves: "08:00", inMinutes: 10, destination: "Far End", platform: null, status: null, carriages: null }]);
  assert.deepEqual(nextTrams(timetable, outOf(timetable), new Date("2026-12-02T00:05:00.000Z")).map((tram) => [tram.leaves, tram.inMinutes]), [["00:10", 5]]);
  assert.deepEqual(nextTrams(timetable, outOf(timetable), new Date("2026-12-01T23:30:00.000Z")).map((tram) => [tram.leaves, tram.inMinutes]), [["00:10", 40]]);
  assert.deepEqual(nextTrams(timetable, outOf(timetable), new Date("2026-12-25T07:50:00.000Z")).map((tram) => [tram.leaves, tram.inMinutes]), [["09:00", 70]]);
  assert.deepEqual(nextTrams(timetable, outOf(timetable), new Date("2026-12-01T04:59:00.000Z")), []);
  assert.deepEqual(nextTrams(timetable, outOf(timetable), new Date("2026-06-02T06:50:00.000Z")), []);
  assert.deepEqual(nextTrams(timetable, outOf(timetable), new Date("2026-12-01T08:01:00.000Z")), []);
  assert.deepEqual(nextTrams(timetable, outOf(timetable), new Date("2026-12-01T05:00:00.000Z")).map((tram) => tram.leaves), ["08:00"]);
});

function everyDay(trams: [number, string][]): Timetable {
  const way: TimetableWay = { from: "Example Square", to: "Example Quay", found: { from: 1, to: 1 }, trams: trams.map(([at, destination]) => ["ALL", at, destination]) };
  return { version: 1, built: built.toISOString(), services: { ALL: { days: "1111111", start: "20260101", end: "20271231", plus: [], minus: [] } }, out: way, home: way, stops: [], trips: trams.length };
}

function shown(timetable: Timetable, at: string): [string, number][] {
  return nextTrams(timetable, outOf(timetable), new Date(at)).map((tram) => [tram.leaves, tram.inMinutes]);
}

test("timetable times count from noon less 12 hours in London on the service day, so the day before, the day of and the day after each clock change are right", () => {
  const morning = everyDay([[8 * 60, "Far End"]]);
  assert.deepEqual(shown(morning, "2026-03-28T07:50:00.000Z"), [["08:00", 10]]);
  assert.deepEqual(shown(morning, "2026-03-29T06:50:00.000Z"), [["08:00", 10]]);
  assert.deepEqual(shown(morning, "2026-03-30T06:50:00.000Z"), [["08:00", 10]]);
  assert.deepEqual(shown(morning, "2026-10-24T06:50:00.000Z"), [["08:00", 10]]);
  assert.deepEqual(shown(morning, "2026-10-25T07:50:00.000Z"), [["08:00", 10]]);
  assert.deepEqual(shown(morning, "2026-10-26T07:50:00.000Z"), [["08:00", 10]]);
  const night = everyDay([[30, "Far End"], [24 * 60 + 30, "Top End"]]);
  assert.deepEqual(shown(night, "2026-03-28T00:20:00.000Z"), [["00:30", 10], ["00:30", 10]]);
  assert.deepEqual(shown(night, "2026-03-28T23:20:00.000Z"), [["23:30", 10], ["00:30", 70]]);
  assert.deepEqual(shown(night, "2026-03-29T23:20:00.000Z"), [["00:30", 10], ["00:30", 10]]);
  assert.deepEqual(shown(night, "2026-10-24T23:20:00.000Z"), [["00:30", 10], ["01:30", 70]]);
  assert.deepEqual(shown(night, "2026-10-25T00:20:00.000Z"), [["01:30", 10]]);
  assert.deepEqual(shown(night, "2026-10-26T00:20:00.000Z"), [["00:30", 10], ["00:30", 10]]);
});

test("the view is marked scheduled on the reply and each board, says when the timetable was built, is stale past 15 days, and names the setting whose stop isn't in it", async () => {
  const timetable = await sample();
  const view = viewOfTimetable(timetable, 8, new Date("2026-12-01T07:50:00.000Z"));
  assert.equal(view.scheduled, true);
  assert.deepEqual(view.timetable, { built: built.toISOString(), runsUntil: "2026-12-31", tried: null, failed: null });
  assert.deepEqual({ ...view.out, trams: view.out.trams.length }, { from: "Example Square", to: "Example Quay", trams: 1, message: null, updated: built.toISOString(), stale: false, scheduled: true });
  assert.deepEqual(view.home.trams.map((tram) => [tram.leaves, tram.destination]), [["08:30", "Example Square"]]);
  assert.equal(viewOfTimetable(timetable, 8, new Date("2026-12-15T02:59:00.000Z")).out.stale, false);
  assert.equal(viewOfTimetable(timetable, 8, new Date("2026-12-15T03:01:00.000Z")).out.stale, true);
  const lost = await buildTimetable(linesFrom(sampleFeed), { out: { from: "Nowhere", to: "Elsewhere" }, home: sampleStops.home }, built);
  assert.equal(viewOfTimetable(lost, 8, built).out.message, "TRAMS_FROM and TRAMS_TO aren't tram stops in TfGM's timetable: GET /trams/stops lists the names it uses");
  assert.equal(viewOfTimetable(lost, 8, built).home.message, null);
  const half = await buildTimetable(linesFrom(sampleFeed), { out: { from: "Example Square", to: "Elsewhere" }, home: sampleStops.home }, built);
  assert.equal(viewOfTimetable(half, 8, built).out.message, "TRAMS_TO isn't a tram stop in TfGM's timetable: GET /trams/stops lists the names it uses");
});

test("a journey's tram from the timetable is marked scheduled, and a stale timetable gives none", async () => {
  const timetable = await sample();
  const view = viewOfTimetable(timetable, 8, new Date("2026-12-01T07:00:00.000Z"));
  assert.deepEqual(tramAfter("07:50", view.out, 8, 7 * 60), { leaves: "08:00", inMinutes: 60, destination: "Far End", platform: null, catch: 10, tight: false, scheduled: true });
  assert.equal(tramAfter("07:50", { ...view.out, stale: true }, 8, 7 * 60), null);
});

test("the stored file is checked before it's used: a wrong version, a bad service or a tram with a bad time is refused", async () => {
  const timetable = await sample();
  assert.equal(isTimetable(JSON.parse(JSON.stringify(timetable))), true);
  assert.equal(isTimetable({ ...timetable, version: 2 }), false);
  assert.equal(isTimetable({ ...timetable, services: { WK: { ...timetable.services.WK, days: "11111" } } }), false);
  assert.equal(isTimetable({ ...timetable, out: { ...outOf(timetable), trams: [["WK", 3000, "Far End"]] } }), false);
  assert.equal(isTimetable({ ...timetable, built: "soon" }), false);
  assert.equal(isTimetable(null), false);
});

test("the download is one GET to the timetable address with no key, never following a redirect, and refuses a reply too big, an error status or a cut-off", async () => {
  await inFolder(async (dir) => {
    const file = join(dir, "feed.zip");
    const ok = fakeFetch(() => new Response(new Uint8Array(sampleZip())));
    assert.equal(await download(settings, file, ok.fetcher), sampleZip().length);
    assert.deepEqual(ok.calls.map((call) => [call.url, call.init?.redirect, JSON.stringify(call.init?.headers)]), [[settings.url, "error", JSON.stringify({ accept: "application/zip" })]]);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    await assert.rejects(download(settings, file, fakeFetch(() => new Response("x", { status: 404 })).fetcher), { message: "TfGM replied 404, so check TRAM_TIMETABLE_URL" });
    await assert.rejects(download(settings, file, fakeFetch(() => new Response("x", { status: 503 })).fetcher), { message: "TfGM replied 503" });
    await assert.rejects(download(settings, file, fakeFetch(() => new Response("x".repeat(100), { headers: { "content-length": "100" } })).fetcher, 1000, 50), { message: "the download is over 0.00005 MB" });
    await assert.rejects(download(settings, file, fakeFetch(() => new Response(new ReadableStream({ pull: (controller) => controller.enqueue(new Uint8Array(40)) }))).fetcher, 1000, 100), { message: "the download is over 0.0001 MB" });
    assert.ok((await stat(file)).size <= 100);
    const redirect = (async () => {
      throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") });
    }) as typeof fetch;
    await assert.rejects(download(settings, file, redirect), { message: "TfGM's timetable address redirected somewhere else, so check TRAM_TIMETABLE_URL" });
    const cut = fakeFetch(() => new Response(new ReadableStream({ start: (controller) => controller.error(new Error("socket hang up")) })));
    await assert.rejects(download(settings, file, cut.fetcher), { message: "TfGM couldn't be reached (the download was cut off)" });
  });
});

test("refresh downloads once when there's no timetable, keeps it (mode 600, the zip removed), serves the scheduled view and the stop list, and downloads again only after a week or when the stops change", async () => {
  await inFolder(async (dir) => {
    const { fetcher, calls } = fakeFetch(() => new Response(new Uint8Array(sampleZip())));
    const logged: [Record<string, number | string>, string][] = [];
    const timetable = createTramTimetable({ settings, dir, fetcher, log: { info: (facts, line) => logged.push([facts, line]), warn: (facts, line) => logged.push([facts, line]) } });
    await assert.rejects(timetable.view(), { message: notYet });
    await assert.rejects(timetable.stops(), { message: notYet });
    assert.equal(await timetable.refresh(built), true);
    assert.equal(calls.length, 1);
    assert.deepEqual(await readdir(join(dir, timetableFolder)), [timetableFile]);
    assert.equal((await stat(join(dir, timetableFolder, timetableFile))).mode & 0o777, 0o600);
    assert.equal((await stat(join(dir, timetableFolder))).mode & 0o777, 0o700);
    const view = await timetable.view(new Date("2026-12-01T07:50:00.000Z"));
    assert.deepEqual([view.scheduled, view.out.trams.map((tram) => tram.leaves), view.timetable?.built, view.timetable?.failed], [true, ["08:00"], built.toISOString(), null]);
    assert.deepEqual(await timetable.stops(), ["Example Quay", "Example Square", "Far End", "Top End"]);
    assert.equal(logged.length, 1);
    assert.deepEqual(Object.keys(logged[0][0]).sort(), ["bytes", "home", "ms", "out", "step", "trips"]);
    assert.ok(!JSON.stringify(logged).includes("Example"));
    assert.equal(await timetable.refresh(new Date(built.getTime() + everyMs - 60_000)), false);
    assert.equal(calls.length, 1);
    assert.equal(await timetable.refresh(new Date(built.getTime() + everyMs)), true);
    assert.equal(calls.length, 2);
    const moved = createTramTimetable({ settings: { ...settings, out: { from: "Example Quay", to: "Far End" } }, dir, fetcher });
    await assert.rejects(moved.view(), { message: notYet });
    assert.equal(await moved.refresh(new Date(built.getTime() + everyMs)), true);
    assert.equal(calls.length, 3);
  });
});

test("with no stops set yet, the timetable is still downloaded so GET /trams/stops can list TfGM's names, the trams say which two settings to add, and adding them downloads it again", async () => {
  await inFolder(async (dir) => {
    const { fetcher, calls } = fakeFetch(() => new Response(new Uint8Array(sampleZip())));
    const bare = createTramTimetable({ settings: { url: settings.url, out: null, home: null, change: 8 }, dir, fetcher });
    assert.equal(await bare.refresh(built), true);
    assert.deepEqual(await bare.stops(), ["Example Quay", "Example Square", "Far End", "Top End"]);
    await assert.rejects(bare.view(), { message: noStops });
    assert.equal(noStops, "Set TRAMS_FROM and TRAMS_TO in api/.env to two of the names GET /trams/stops lists");
    const stored = JSON.parse(await readFile(join(dir, timetableFolder, timetableFile), "utf8"));
    assert.deepEqual([stored.out, stored.home, isTimetable(stored)], [null, null, true]);
    assert.equal(await bare.refresh(new Date(built.getTime() + 60_000)), false);
    const set = createTramTimetable({ settings, dir, fetcher });
    assert.equal(await set.refresh(new Date(built.getTime() + 60_000)), true);
    assert.equal(calls.length, 2);
    assert.equal((await set.view(new Date("2026-12-01T07:50:00.000Z"))).out.trams.length, 1);
  });
});

test("a failed download keeps the last good timetable, says why on the view, waits 6 hours before trying again, and is logged with numbers only", async () => {
  await inFolder(async (dir) => {
    let answer = () => new Response(new Uint8Array(sampleZip()));
    const { fetcher, calls } = fakeFetch(() => answer());
    const logged: [Record<string, number | string>, string][] = [];
    const timetable = createTramTimetable({ settings, dir, fetcher, log: { warn: (facts, line) => logged.push([facts, line]) } });
    assert.equal(await timetable.refresh(built), true);
    answer = () => new Response("<html>gone</html>");
    const week = new Date(built.getTime() + everyMs);
    assert.equal(await timetable.refresh(week), false);
    const view = await timetable.view(week);
    assert.deepEqual([view.out.trams.length >= 0, view.timetable?.built, view.timetable?.failed, view.timetable?.tried], [true, built.toISOString(), "the timetable download isn't a zip file", week.toISOString()]);
    assert.deepEqual(logged, [[{ step: "failed", ms: logged[0][0].ms }, "tram timetable download failed"]]);
    assert.equal(await timetable.refresh(new Date(week.getTime() + retryMs - 1)), false);
    assert.equal(calls.length, 2);
    answer = () => new Response(new Uint8Array(sampleZip()));
    assert.equal(await timetable.refresh(new Date(week.getTime() + retryMs)), true);
    assert.equal(calls.length, 3);
    assert.deepEqual(await readdir(join(dir, timetableFolder)), [timetableFile]);
  });
  await inFolder(async (dir) => {
    const timetable = createTramTimetable({ settings, dir, fetcher: fakeFetch(() => new Response("x", { status: 500 })).fetcher });
    assert.equal(await timetable.refresh(built), false);
    await assert.rejects(timetable.view(), { message: `${notYet}. The last try failed: TfGM replied 500` });
    await assert.rejects(timetable.stops(), { message: `${notYet}. The last try failed: TfGM replied 500` });
  });
});

test("two refreshes at once share one download, and a broken stored file counts as none", async () => {
  await inFolder(async (dir) => {
    const { fetcher, calls } = fakeFetch(() => new Response(new Uint8Array(sampleZip())));
    const timetable = createTramTimetable({ settings, dir, fetcher });
    assert.deepEqual(await Promise.all([timetable.refresh(built), timetable.refresh(built)]), [true, true]);
    assert.equal(calls.length, 1);
    await writeFile(join(dir, timetableFolder, timetableFile), "{ not json");
    await assert.rejects(timetable.view(), { message: notYet });
    assert.equal(await timetable.refresh(built), true);
    assert.equal(calls.length, 2);
    assert.ok(isTimetable(JSON.parse(await readFile(join(dir, timetableFolder, timetableFile), "utf8"))));
  });
});

test("a zip without the tram files, or a feed whose zip is fine but has no trams, fails with the reason kept", async () => {
  await inFolder(async (dir) => {
    const timetable = createTramTimetable({ settings, dir, fetcher: fakeFetch(() => new Response(new Uint8Array(zipOf([{ name: "readme.txt", text: "hello" }])))).fetcher });
    assert.equal(await timetable.refresh(built), false);
    await assert.rejects(timetable.view(), { message: `${notYet}. The last try failed: the timetable has no routes.txt` });
  });
});

test("live first, the timetable only when the live read fails; either alone is used as it is", async () => {
  const live: TramsView = { at: "x", change: 8, out: { from: "a", to: "b", trams: [], message: null, updated: null, stale: false }, home: { from: "b", to: "a", trams: [], message: null, updated: null, stale: false } };
  const scheduled: TramsView = { ...live, scheduled: true };
  const fake = { refresh: async () => false, view: async () => scheduled, stops: async () => [] };
  assert.equal(tramsFrom(undefined, undefined), undefined);
  const liveOnly = async () => live;
  assert.equal(tramsFrom(liveOnly, undefined), liveOnly);
  assert.equal(await tramsFrom(undefined, fake)?.(), scheduled);
  assert.equal(await tramsFrom(liveOnly, fake)?.(), live);
  assert.equal(await tramsFrom(async () => Promise.reject(new Error("TfGM refused the key (401)")), fake)?.(), scheduled);
});
