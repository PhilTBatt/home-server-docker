// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { anchorOf, labelSides, bandsView, clockText, dayLine, doingAt, durationText, endOf, hoursView, introAt, introMs, isDayMapPage, livePlay, positionAt, readDayMap, rewindPoint, rewound, scrubbedTo, setSpeed, smoothPath, splitTrail, statsOf, stepPlay, ticksView, xOf } from "./wall-daymap.js";

const zeros = () => new Array(25).fill(0);

/** @returns {import("./wall-daymap.js").DayMapPage} */
function page() {
  const jarvis = zeros();
  jarvis[8] = 3;
  const songs = zeros();
  songs[7] = 12;
  return {
    kind: "daymap",
    guest: false,
    day: "2026-11-30",
    today: true,
    length: 1440,
    now: 1160,
    drawing: [
      { m: 390, x: 900, y: 300, k: "walk" },
      { m: 422, x: 880, y: 320, k: "gap" },
      { m: 434, x: 820, y: 330, k: "walk" },
      { m: 453, x: 500, y: 200, k: "ride" },
      { m: 525, x: 300, y: 250, k: "walk" },
    ],
    stops: [
      { name: "Example Home", home: true, from: 0, to: 421, x: 900, y: 300 },
      { name: "Example Office", home: false, from: 525, to: null, x: 300, y: 250 },
    ],
    strip: [
      { row: "where", kind: "home", from: 0, to: 421, label: "Example Home" },
      { row: "where", kind: "walk", from: 422, to: 434, label: null },
      { row: "where", kind: "ride", from: 435, to: 453, label: null },
      { row: "where", kind: "place", from: 525, to: 1160, label: "Example Office" },
      { row: "doing", kind: "gaming", from: 1080, to: 1140, label: "Test Fortress" },
    ],
    hours: { jarvis, pages: zeros(), songs, commits: zeros() },
    modes: [{ m: 1110, to: "gaming" }],
    totals: { rideMinutes: 18, walkMetres: 5100, away: { name: "Example Office", minutes: 635 }, points: 24 },
    sources: { music: "on", games: "on", commits: "off", modes: "on" },
  };
}

test("the wall and the phone take only a day map of the hub's own shape: a drawing in the 1000 by 560 box, names of 40 characters, and guest with nothing else", () => {
  assert.equal(isDayMapPage(page()), true);
  assert.deepEqual(readDayMap({ kind: "daymap", guest: true, day: "today" }), { kind: "daymap", guest: true, day: "today" });
  assert.equal(readDayMap({ kind: "daymap", guest: true, day: "today", stops: [] }), null, "a guest page carries nothing more");
  for (const broken of [
    { ...page(), drawing: [{ m: 1, x: 1001, y: 1, k: "walk" }] },
    { ...page(), drawing: [{ m: 1, x: 1.5, y: 1, k: "walk" }] },
    { ...page(), drawing: [{ m: 1, x: 1, y: 1, k: "walk", lat: 53 }].map(({ lat, ...rest }) => ({ ...rest, k: "fly" })) },
    { ...page(), stops: [{ name: "x".repeat(41), home: false, from: 0, to: null, x: 1, y: 1 }] },
    { ...page(), stops: [{ name: "A\u202eB", home: false, from: 0, to: null, x: 1, y: 1 }] },
    { ...page(), strip: [{ row: "where", kind: "home", from: 5, to: 5, label: null }] },
    { ...page(), hours: { ...page().hours, songs: [1] } },
    { ...page(), now: null },
    { ...page(), today: false },
    { ...page(), modes: [{ m: 1, to: "<b>" }] },
    { ...page(), kind: "mail" },
  ]) assert.equal(readDayMap(broken), null, JSON.stringify(broken).slice(0, 120));
});

test("the trail splits at the playhead into what's been and the ghost still to come, breaks at a gap, and the dot sits on the line", () => {
  const split = splitTrail(page().drawing, 440);
  assert.equal(split.walk.length, 1, "the first walk ends at the gap");
  assert.deepEqual(split.walk[0].map(({ x, y }) => [x, y]), [[880, 320], [820, 330]], "the walk after the gap, not a line across it");
  assert.equal(split.ride.length, 1);
  const cut = split.ride[0].at(-1);
  assert.ok(cut !== undefined && cut.x < 820 && cut.x > 500, "the ride is cut where the playhead is");
  assert.equal(split.ghost.length, 1);
  assert.deepEqual(split.ghost[0][0], cut);
  assert.deepEqual(positionAt(page().drawing, 300), { x: 900, y: 300 }, "before the first fix, the first one");
  assert.deepEqual(positionAt(page().drawing, 2000), { x: 300, y: 250 });
  assert.deepEqual(positionAt(page().drawing, 489), { x: 400, y: 225 });
  assert.equal(positionAt([], 10), null);
  assert.equal(smoothPath([]), "");
  assert.equal(smoothPath([{ x: 1, y: 2 }, { x: 3, y: 4 }]), "M1 2 L3 4");
  assert.equal(smoothPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]), "M0 0 Q10 0 10 5 L10 10");
});

test("the strip, the hour ticks and the scrub bar are placed by minute across the bar; labels show only where they fit", () => {
  const bands = bandsView(page(), 500, 150, 1240);
  assert.deepEqual(bands.map((band) => [band.kind, band.lit, band.label]), [["home", true, "Example Home"], ["walk", true, ""], ["ride", true, ""], ["place", false, "Example Office"], ["gaming", false, ""]]);
  assert.equal(xOf(720, 1440, 150, 1240), 695);
  assert.equal(xOf(-5, 1440, 0, 100), 0);
  const ticks = ticksView(page(), 0, 1440);
  assert.deepEqual(ticks.map((tick) => [tick.kind, tick.size, tick.count]), [["jarvis", 2, 3], ["songs", 4, 12]]);
  assert.deepEqual(hoursView(page(), 0, 100).map((hour) => hour.label), ["00:00", "03:00", "06:00", "09:00", "12:00", "15:00", "18:00", "21:00", "24:00"]);
});

test("the times are the clock's on the two days it changes, when a day is 23 or 25 hours long", () => {
  const spring = { ...page(), day: "2027-03-28", length: 1380, now: 1060 };
  assert.deepEqual([0, 59, 60, 120, 1379].map((minute) => clockText(minute, 1380)), ["00:00", "00:59", "02:00", "03:00", "23:59"]);
  assert.equal(dayLine(spring), "Sunday 28 Mar \u00b7 now 18:40");
  const autumn = { ...page(), day: "2027-10-31", length: 1500, now: 1180 };
  assert.deepEqual([0, 119, 120, 180, 1499].map((minute) => clockText(minute, 1500)), ["00:00", "01:59", "01:00", "02:00", "23:59"]);
  assert.equal(dayLine(autumn), "Sunday 31 Oct \u00b7 now 18:40");
  for (const one of [spring, autumn]) assert.deepEqual(hoursView(one, 0, 100).map((hour) => hour.label), ["00:00", "03:00", "06:00", "09:00", "12:00", "15:00", "18:00", "21:00", "24:00"]);
  assert.deepEqual([hoursView(spring, 0, 1380)[1].x, hoursView(spring, 0, 1380)[8].x, hoursView(autumn, 0, 1500)[1].x, hoursView(autumn, 0, 1500)[8].x], [120, 1380, 240, 1500]);
});

test("the words: durations, the day line, the stats and what he was doing at the playhead", () => {
  assert.deepEqual([durationText(42), durationText(102), durationText(500)], ["42 m", "1 h 42 m", "8 h 20 m"]);
  assert.deepEqual([clockText(0), clockText(1160), clockText(1439.9)], ["00:00", "19:20", "23:59"]);
  assert.equal(dayLine(page()), "Monday 30 Nov · now 19:20");
  assert.equal(dayLine({ ...page(), today: false, now: null }), "Yesterday, Monday 30 Nov");
  assert.deepEqual(statsOf(page()), ["18 m riding", "5.1 km on foot", "10 h 35 m at Example Office"]);
  assert.deepEqual(statsOf({ ...page(), totals: { rideMinutes: 0, walkMetres: 50, away: null, points: 0 } }), []);
  assert.equal(doingAt(page(), 100).text, "At Example Home");
  assert.equal(doingAt(page(), 440).text, "On a train or in a car");
  assert.equal(doingAt(page(), 1100).text, "At Example Office, Playing Test Fortress");
  assert.equal(doingAt({ ...page(), strip: [], drawing: [] }, 5).text, "", "the empty map says it once, in the middle");
});

test("playing the day: 1x is live, 8x and 60x run from the playhead or from just before he first moved, rewind goes back there, and scrubbing stops it", () => {
  const today = page();
  assert.equal(endOf(today), 1160);
  assert.equal(endOf({ ...today, today: false, now: null }), 1440);
  assert.equal(rewindPoint(today), 407);
  const live = livePlay(today, 0);
  assert.deepEqual(live, { t: 1160, speed: 1, playing: true, at: 0 });
  const eight = setSpeed(live, today, 8, 0);
  assert.deepEqual([eight.t, eight.speed], [407, 8], "8x from the end starts the replay again");
  assert.equal(stepPlay(eight, today, 60_000).t, 415, "8x: a minute of the day each 7.5 seconds");
  const sixty = setSpeed({ ...eight, t: 600 }, today, 60, 0);
  assert.deepEqual([sixty.t, stepPlay(sixty, today, 1000).t], [600, 601]);
  const caught = stepPlay(sixty, today, 10 * 60_000);
  assert.deepEqual([caught.t, caught.speed, caught.playing], [1160, 1, false], "a fast replay stops at now and drops back to 1x");
  assert.equal(stepPlay(livePlay(today, 0), today, 5000).t, 1160, "live stays at now");
  assert.deepEqual(setSpeed(live, today, 7, 0).speed, 1, "only 1x, 8x and 60x");
  assert.deepEqual(rewound(today, 5), { t: 407, speed: 8, playing: true, at: 5 });
  assert.deepEqual(scrubbedTo(today, 9999, 3), { t: 1160, speed: 1, playing: false, at: 3 });
  assert.equal(stepPlay(scrubbedTo(today, 500, 0), today, 60_000).t, 500);
  const yesterday = { ...today, today: false, now: null };
  assert.equal(livePlay(yesterday, 0).playing, false);
});

test("on the wall the page replays the day in its first 12 seconds and then sits at now; low power and reduced motion show now at once", () => {
  assert.equal(introAt(page(), 0, false), 407);
  assert.equal(introAt(page(), introMs, false), 1160);
  assert.ok(introAt(page(), introMs / 2, false) > 407 + (1160 - 407) / 2, "eased, quick at first");
  assert.equal(introAt(page(), 0, true), 1160);
});

test("the page's styles are its own (dy-) and hidden while it isn't shown, the ring pauses, and low power stops every animation", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const section = /<section id="daymap"[^]*?<\/section>/.exec(html)?.[0] ?? "";
  const classes = [...section.matchAll(/class="([^"]+)"/g)].flatMap((match) => match[1].split(" "));
  assert.ok(classes.length > 10);
  for (const name of classes) assert.match(name, /^dy-/, name);
  assert.doesNotMatch(section, /style=/);
  const before = css.slice(0, css.indexOf(".dy-page {"));
  assert.doesNotMatch(before, /\.dy-/, "no earlier rule uses the prefix");
  assert.match(css, /\.dy-page\[hidden\] \{\n  display: none;/);
  assert.match(css, /\.dy-page\[hidden\] \.dy-dot-ring \{\n  animation-play-state: paused;/);
  assert.match(css, /\.dy-page\.dy-guest-on > :not\(\.dy-head\):not\(\.dy-guest\):not\(\.dy-time\) \{\n  visibility: hidden;/);
  const own = [...css.matchAll(/(?:^|\n)\.dy-[^{]*\{[^}]*\}/g)].map((match) => match[0]).join("\n");
  const sizes = [...own.matchAll(/font-size: (\d+)px/g)].map((match) => Number(match[1]));
  assert.ok(sizes.length > 8);
  for (const size of sizes) assert.ok(size >= 14, String(size));
});

test("a stop's name goes below its mark when it would sit on a name already placed nearby", () => {
  assert.deepEqual(labelSides([{ name: "A", home: false, from: 0, to: 1, x: 300, y: 300 }, { name: "B", home: false, from: 2, to: 3, x: 290, y: 340 }, { name: "C", home: false, from: 4, to: null, x: 800, y: 100 }, { name: "D", home: false, from: 5, to: null, x: null, y: null }]), ["above", "below", "above", "above"]);
});

test("a name with no room above its place goes below it, so the top of the map never cuts it off", () => {
  const at = (/** @type {number} */ y) => labelSides([{ name: "A", home: false, from: 0, to: 1, x: 300, y }])[0];
  assert.deepEqual([at(48), at(69), at(70), at(300)], ["below", "below", "above", "above"]);
});

test("names near the left or right edge are anchored inwards so they stay on the map", () => {
  assert.deepEqual([anchorOf(20), anchorOf(500), anchorOf(990)], ["start", "middle", "end"]);
});
