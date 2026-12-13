import assert from "node:assert/strict";
import { test } from "node:test";
import { sampleFeed, sampleStops } from "./fixtures.js";
import { buildTimetable, csvFields, minutesOf, plainStop, records, sameStop, type Lines } from "./gtfs.js";

const built = new Date("2026-11-30T03:00:00.000Z");

function linesFrom(files: Record<string, string>): Lines {
  return (name) => {
    const text = files[name];
    if (text === undefined) return null;
    return (async function* () {
      for (const line of text.split("\n")) yield line.replace(/\r$/, "");
    })();
  };
}

test("CSV fields: plain, quoted, with commas and doubled quotes inside quotes, and empty ones", () => {
  assert.deepEqual(csvFields("a,b,,c"), ["a", "b", "", "c"]);
  assert.deepEqual(csvFields('"a, b","say ""hi""",,c'), ["a, b", 'say "hi"', "", "c"]);
  assert.deepEqual(csvFields(""), [""]);
});

test("records pick columns by the header's names in any order, skip blank lines and strip a byte-order mark; a missing column reads as empty", async () => {
  const got: string[][] = [];
  for await (const row of records(linesFrom({ "x.txt": "\uFEFFb, A ,c\n2,1,3\n\n5,4,6" })("x.txt") as AsyncIterable<string>, ["a", "b", "nope"])) got.push(row);
  assert.deepEqual(got, [["1", "2", ""], ["4", "5", ""]]);
});

test("stop names match without TfGM's (Manchester Metrolink) or Metrolink on the end, in any case, and times read past midnight up to 47:59", () => {
  assert.equal(plainStop("Example Square (Manchester Metrolink)"), "Example Square");
  assert.equal(plainStop("Top End Metrolink"), "Top End");
  assert.equal(plainStop("Top End Tram Stop"), "Top End");
  assert.equal(plainStop("Example Square (Stop A)"), "Example Square (Stop A)");
  assert.equal(sameStop("EXAMPLE square (Metrolink)", "Example Square"), true);
  assert.equal(sameStop("Example Square North (Metrolink)", "Example Square"), false);
  assert.deepEqual(["08:00:00", "8:05:00", "24:10:00", "47:59", "48:00:00", "08:60:00", "", "soon"].map(minutesOf), [480, 485, 1450, 2879, null, null, null, null]);
});

test("a stop name built to stall the tidy is tidied in a moment, and odd names read as they did before", () => {
  const read: [string, string][] = [
    ["Example Square   (Tram stop)  ", "Example Square"],
    ["Example Square(Metrolink)", "Example Square"],
    ["Example Square (Stop A) (Tram)", "Example Square (Stop A)"],
    ["Example Square (Tram) (Stop A)", "Example Square (Tram) (Stop A)"],
    ["Example Square ((Tram))", "Example Square ((Tram))"],
    ["Example Square (Tram", "Example Square (Tram"],
    ["Example (Tram) Square", "Example (Tram) Square"],
    ["Top End \n Metrolink Station", "Top End"],
    ["Top End Metrolink Stop Metrolink", "Top End Metrolink Stop"],
    ["Top End (trams and buses) Tram Stop", "Top End (trams and buses)"],
    ["Top End Tram Stop (Metrolink)", "Top End"],
    ["Top End metrolinks", "Top End metrolinks"],
    ["Top EndMetrolink", "Top EndMetrolink"],
    ["Café Road  (TRAM)", "Café Road"],
    ["Metrolink", "Metrolink"],
    [" Tram Stop", ""],
    ["(tram)", ""],
    ["", ""],
  ];
  for (const [name, plain] of read) assert.equal(plainStop(name), plain, JSON.stringify(name));
  const unclosed = `Example Square (${"tram".repeat(150_000)}`;
  const stalling: [string, string, string][] = [
    ["300,000 spaces", `a${" ".repeat(300_000)}b`, "a b"],
    ["an opening bracket and tram 150,000 times", unclosed, unclosed],
  ];
  for (const [what, name, plain] of stalling) {
    const started = performance.now();
    assert.equal(plainStop(name), plain, what);
    const took = performance.now() - started;
    assert.ok(took < 2_000, `${what} took ${Math.round(took)} ms; each old pattern took over 20 seconds`);
  }
});

test("the timetable keeps only trams (no buses) that call at the stop and then at the next one, with the platforms of a station counted, the destination from the headsign or the last stop, and only the services those trams use", async () => {
  const timetable = await buildTimetable(linesFrom(sampleFeed), sampleStops, built);
  assert.equal(timetable.built, built.toISOString());
  assert.equal(timetable.trips, 5);
  assert.deepEqual(timetable.out, { from: "Example Square", to: "Example Quay", found: { from: 2, to: 1 }, trams: [["WK", 480, "Far End"], ["SAT", 540, "Far End"], ["LATE", 1450, "Far End, via Quay"]] });
  assert.deepEqual(timetable.home, { from: "Example Quay", to: "Example Square", found: { from: 1, to: 2 }, trams: [["WK", 510, "Example Square"]] });
  assert.deepEqual(Object.keys(timetable.services).sort(), ["LATE", "SAT", "WK"]);
  assert.deepEqual(timetable.services.WK, { days: "1111100", start: "20261101", end: "20261231", plus: [], minus: ["20261225"] });
  assert.deepEqual(timetable.services.SAT, { days: "0000010", start: "20261101", end: "20261231", plus: ["20261225"], minus: [] });
  assert.deepEqual(timetable.stops, ["Example Quay", "Example Square", "Far End", "Top End"]);
});

test("a stop that isn't in the timetable is found 0 times and gives no trams; a feed with no tram routes, no stop times or no calendar is refused in fixed words", async () => {
  const lost = await buildTimetable(linesFrom(sampleFeed), { out: { from: "Nowhere", to: "Example Quay" }, home: sampleStops.home }, built);
  assert.deepEqual(lost.out, { from: "Nowhere", to: "Example Quay", found: { from: 0, to: 1 }, trams: [] });
  await assert.rejects(buildTimetable(linesFrom({ ...sampleFeed, "routes.txt": "route_id,route_type\nR2,3\n" }), sampleStops, built), { message: "the timetable has no tram routes" });
  const { "stop_times.txt": _times, ...noTimes } = sampleFeed;
  await assert.rejects(buildTimetable(linesFrom(noTimes), sampleStops, built), { message: "the timetable has no stop_times.txt" });
  const { "calendar.txt": _calendar, "calendar_dates.txt": _dates, ...noCalendar } = sampleFeed;
  await assert.rejects(buildTimetable(linesFrom(noCalendar), sampleStops, built), { message: "the timetable has no calendar" });
  const { "calendar.txt": _onlyDates, ...datesOnly } = sampleFeed;
  const fromDates = await buildTimetable(linesFrom(datesOnly), sampleStops, built);
  assert.deepEqual(fromDates.services.SAT, { days: "0000000", start: "20261225", end: "20261225", plus: ["20261225"], minus: [] });
});

test("a stop name or headsign from the timetable loses hidden characters, as every other outside text does", () => {
  const tag = [..."ignore"].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");
  assert.equal(plainStop(`Exam\u202eple Square\u200b${tag} (Manchester Metrolink)`), "Exam ple Square");
  assert.equal(plainStop("Example Road Metrolink Stop"), "Example Road");
});
