// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailPages } from "./wall-cards.js";
import { stopAt } from "./wall-mum.js";
import { pageGroups } from "./wall-pages.js";
import { cityWidth, countersOf, frameSeconds, galaxyOf, isOffPage, leavingSeconds, longDay, mostNotesDrawn, offCity, offKey, offScene, offView, overLine, ownLine, panesOf, skyDome, stepAt } from "./wall-show-off.js";

const now = Date.parse("2026-12-18T17:30:00Z");
/** @type {import("./wall-show-off.js").CityBuilding[]} */
const first = [{ id: "adguard", district: "civic" }, { id: "homepage", district: "civic" }];
/** @type {import("./wall-show-off.js").CityBuilding[]} */
const later = [...first, { id: "jarvis", district: "voice" }, { id: "jellyfin", district: "media" }, { id: "brand-new", district: "watch" }];

/** @returns {import("./wall-show-off.js").Frame[]} */
function frames() {
  return [
    { day: "2026-08-25", title: "The first plot", buildings: first, added: ["adguard", "homepage"], days: 1, commits: 1, patches: 0, tests: null, records: 0 },
    { day: "2026-11-21", title: "The voice quarter", buildings: later.slice(0, 4), added: ["jarvis"], days: 89, commits: 247, patches: 0, tests: null, records: 40 },
    { day: "2026-12-18", title: "Today", buildings: later, added: ["brand-new"], days: 116, commits: 723, patches: 345, tests: 11574, records: 270 },
  ];
}

/** @returns {import("./wall-sky.js").SkyPage} */
function sky() {
  return { kind: "sky", at: "2026-12-18T17:30:00.000Z", dark: "night", sunAlt: -20, starsUp: 2, moon: { az: 180, alt: 40, lit: 0.6, phase: "waxing gibbous", direction: "south", up: true, rises: null, sets: null }, planets: [{ name: "Mercury", az: 10, alt: -5, mag: 0, direction: "north", up: false }, { name: "Venus", az: 10, alt: -5, mag: -4, direction: "north", up: false }, { name: "Mars", az: 10, alt: -5, mag: 1, direction: "north", up: false }, { name: "Jupiter", az: 170, alt: 40, mag: -2, direction: "south", up: true }, { name: "Saturn", az: 10, alt: -5, mag: 1, direction: "north", up: false }], stars: [[180, 50, 1, 2], [200, 30, 2, 3]], lines: [[180, 50, 200, 30]], credit: "Stars: a catalogue" };
}

/**
 * @param {Partial<import("./wall-show-off.js").OffPage>} fields
 * @returns {import("./wall-show-off.js").OffPage}
 */
function samplePage(fields = {}) {
  return {
    kind: "showoff",
    stops: [
      { id: "hello", from: 0, to: 7, part: "looks", title: "Hello", line: "Hello, I'm Jarvis.", big: null, small: null },
      { id: "galaxy", from: 7, to: 20, part: "looks", title: "My memory", line: "This is my memory.", big: "1,399", small: "notes in my memory", clusters: [{ count: 1200, recent: 12 }, { count: 199, recent: 0 }] },
      { id: "sky", from: 20, to: 33, part: "looks", title: "The sky right now", line: "This is the sky.", big: "2", small: "stars above us", sky: sky() },
      { id: "city", from: 33, to: 45, part: "looks", title: "Where I live", line: "This is my city.", big: "21", small: "programs running now", buildings: later },
      { id: "built", from: 45, to: 75, part: "built", title: "How I was built", line: "This is how I was built.", big: null, small: null, frames: frames() },
      { id: "month", from: 75, to: 91, part: "use", title: "What I'm for", line: "This is what I do.", big: null, small: null, tiles: [{ id: "answers", value: 1284, label: "questions answered", when: "in the last month" }, { id: "bins", value: 1, label: "bin night remembered", when: "since 18 December" }] },
      { id: "live", from: 91, to: 106, part: "use", title: "Live right now", line: "And this is live.", big: null, small: null, board: { name: "Example Central", at: "2026-12-18T17:30:00Z", rows: [{ due: "17:33", destination: "Edinburgh", platform: "4", expected: "On time", cancelled: false }, { due: "17:45", destination: "Leeds", platform: null, expected: "Cancelled", cancelled: true }] } },
    ],
    seconds: 106,
    say: ["show me the stars", "show me how you work"],
    credit: "Stars: a catalogue",
    ...fields,
  };
}

/**
 * @param {number} i
 * @param {Record<string, unknown>} fields
 */
function withStop(i, fields) {
  const page = samplePage();
  return { ...page, stops: page.stops.map((stop, at) => (at === i ? { ...stop, ...fields } : stop)) };
}

test("the wall knows the page, and reads it strictly", () => {
  assert.ok(detailPages.includes("showoff"));
  assert.ok(pageGroups.find((group) => group.name === "Jarvis")?.ids.includes("showoff"));
  assert.equal(isOffPage(samplePage()), true);
  for (const bad of [null, {}, samplePage({ stops: [] }), { ...samplePage(), kind: "mum" }, samplePage({ seconds: 107 }), samplePage({ say: ["a", "b", "c", "d", "e"] }), samplePage({ credit: "" }), withStop(0, { id: "mail" }), withStop(0, { part: "mail" }), withStop(0, { line: "x".repeat(161) }), withStop(0, { line: "a\u0007" }), withStop(1, { from: 8 }), withStop(1, { clusters: [] }), withStop(1, { clusters: [{ count: 2, recent: 3 }] }), withStop(1, { clusters: undefined }), withStop(2, { sky: { ...sky(), extra: 1 } }), withStop(3, { buildings: [{ id: "Not An Id", district: "civic" }] }), withStop(3, { buildings: [] }), withStop(4, { frames: [] }), withStop(4, { frames: [{ ...frames()[0], day: "yesterday" }] }), withStop(4, { frames: [{ ...frames()[0], commits: "lots" }] }), withStop(5, { tiles: [{ id: "answers", value: 1, label: "x", when: "y" }] }), withStop(5, { tiles: [{ id: "a", value: -1, label: "x", when: "y" }, { id: "b", value: 1, label: "x", when: "y" }] }), withStop(6, { board: { ...samplePage().stops[6].board, rows: [] } }), withStop(6, { board: undefined })]) assert.equal(isOffPage(bad), false, JSON.stringify(bad)?.slice(0, 200));
});

test("each stop shows in turn with the one before fading out, then over to you, on the same clock as Show mum", () => {
  const page = samplePage();
  assert.deepEqual([0, 6.9, 7, 20, 105.9, 106, 200].map((at) => offView(page, at * 1000, now).scene?.id ?? "over"), ["hello", "hello", "galaxy", "sky", "live", "over", "over"]);
  assert.equal(offView(page, 7_200, now).leaving?.id, "hello");
  assert.equal(offView(page, (7 + leavingSeconds) * 1000, now).leaving, null);
  assert.equal(offView(page, 0, now).leaving, null);
  assert.equal(offView(page, 106_500, now).leaving?.id, "live");
  const over = offView(page, 120_000, now);
  assert.deepEqual([over.headline, over.done, over.scene, over.say], [overLine, true, null, page.say]);
  assert.deepEqual(stopAt(page, 8_000), { index: 1, done: false, into: 1 });
  assert.deepEqual(stopAt(page, 107_000), { index: 7, done: true, into: 1 });
});

test("the three parts light up in turn, and one with nothing in it isn't listed", () => {
  const states = (/** @type {number} */ at) => offView(samplePage(), at * 1000, now).parts.map((part) => `${part.id} ${part.state}`);
  assert.deepEqual(states(10), ["looks now", "built next", "use next"]);
  assert.deepEqual(states(50), ["looks past", "built now", "use next"]);
  assert.deepEqual(states(95), ["looks past", "built past", "use now"]);
  assert.deepEqual(states(110), ["looks past", "built past", "use past"]);
  const short = samplePage({ stops: samplePage().stops.slice(0, 5), seconds: 75 });
  assert.deepEqual(offView(short, 0, now).parts.map((part) => part.id), ["looks", "built"]);
});

test("it's drawn again only when the stop, its step or its board changes", () => {
  const page = samplePage();
  assert.equal(offKey(page, 9_000), offKey(page, 19_000));
  assert.notEqual(offKey(page, 7_500), offKey(page, 9_000), "the last stop is let go");
  assert.notEqual(offKey(page, 47_000), offKey(page, 50_000), "the city's next step");
  assert.equal(offKey(page, 62_000), offKey(page, 74_000), "it rests on today");
  assert.notEqual(offKey(page, 95_000), offKey({ ...page, stops: page.stops.map((stop) => (stop.board === undefined ? stop : { ...stop, board: { ...stop.board, name: "Another" } })) }, 95_000));
  assert.equal(offView(page, 50_000, now).key, offKey(page, 50_000));
});

test("his caption goes for the line already written large, and stays for anything else he says", () => {
  const page = samplePage();
  assert.deepEqual(["This is my city.", overLine, "It's twenty past five.", "", null].map((said) => ownLine(page, said)), [true, true, false, false, false]);
});

test("the galaxy has a star for every note, the new ones bright, inside its picture, and the same each time", () => {
  const galaxy = galaxyOf([{ count: 120, recent: 22 }, { count: 96, recent: 0 }, { count: 41, recent: 41 }, { count: 1, recent: 1 }]);
  assert.equal(galaxy.stars.length, 258);
  const tones = [...new Set(galaxy.stars.map((star) => star.tone))];
  assert.equal(tones.length, 4, "a colour for each folder, and no name");
  assert.deepEqual(tones.map((tone) => galaxy.stars.filter((star) => star.tone === tone && star.bright).length), [22, 0, 41, 1]);
  for (const one of [...galaxy.stars, ...galaxy.haze]) assert.ok(one.x - one.r >= 0 && one.y - one.r >= 0 && one.x + one.r <= galaxy.size && one.y + one.r <= galaxy.size, JSON.stringify(one));
  assert.deepEqual(galaxyOf([{ count: 5, recent: 1 }]), galaxyOf([{ count: 5, recent: 1 }]));
  assert.equal(galaxyOf([{ count: 1, recent: 0 }]).stars.length, 1);
  const many = galaxyOf([{ count: 4000, recent: 10 }, { count: 2000, recent: 0 }]);
  assert.ok(many.stars.length <= mostNotesDrawn + 2, "a big brain is thinned out");
  assert.ok(many.stars.some((star) => star.bright));
});

test("the city grows a step at a time, only the new ones rising, with each number as it was then", () => {
  const stop = samplePage().stops[4];
  const all = frames();
  assert.deepEqual([0, frameSeconds - 0.1, frameSeconds, 2 * frameSeconds, 29].map((into) => stepAt(all, into)), [0, 0, 1, 2, 2]);
  const start = offScene(stop, 0, now).built;
  assert.deepEqual([start?.date, start?.title, start?.city.buildings.length, start?.city.buildings.every((one) => one.fresh)], ["25 August 2026", "The first plot", 2, true]);
  assert.equal(start?.city.orb, null, "no light on his tower until it's built");
  const middle = offScene(stop, frameSeconds, now).built;
  assert.deepEqual(middle?.city.buildings.filter((one) => one.fresh).map((one) => one.id), ["jarvis"]);
  assert.ok(middle?.city.orb);
  assert.deepEqual(middle?.counters.map((one) => [one.value, one.label, one.known]), [[89, "days", true], [247, "commits", true], [0, "patches", true], [0, "tests", false], [40, "decisions written down", true]]);
  const end = offScene(stop, 29, now).built;
  assert.equal(end?.city.buildings.length, 5, "one with no plot of its own gets a spare");
  assert.deepEqual(end?.counters.map((one) => one.value), [116, 723, 345, 11574, 270]);
  assert.equal(longDay("2026-08-05"), "5 August 2026");
});

test("a number the hub doesn't have isn't shown, not even as a nought", () => {
  const bare = frames().map((frame) => ({ ...frame, commits: null, patches: null, tests: null, records: null }));
  assert.deepEqual(countersOf(bare, 2).map((one) => one.label), ["days"]);
  assert.deepEqual(countersOf(bare, 0), [{ label: "day", value: 1, known: true }]);
  const none = frames().map((frame) => ({ ...frame, patches: 0 }));
  assert.ok(!countersOf(none, 2).some((one) => one.label === "patches"));
});

test("windows are lit the same way every time and stay on their wall", () => {
  const city = offCity(cityWidth, later, []);
  assert.deepEqual(offCity(cityWidth, later, []), city);
  assert.ok(city.buildings.every((one) => one.lit !== "" && one.dark !== ""));
  const { lit, dark } = panesOf("0,100 40,120 40,20 0,0", 3, 4);
  const spots = [...(lit + dark).matchAll(/[ML]([\d.-]+),([\d.-]+)/g)].map((spot) => [Number(spot[1]), Number(spot[2])]);
  assert.ok(spots.length > 40);
  for (const [x, y] of spots) assert.ok(x >= 0 && x <= 40 && y >= x / 2 && y <= 100 + x / 2, `${x},${y}`);
});

test("the sky looks south with its planets named on screen, and the big number is a number only when it is one", () => {
  const scene = offScene(samplePage().stops[2], 1, now);
  assert.ok(skyDome.cy < 100, "the top of the screen is overhead");
  assert.deepEqual(scene.sky?.names.map((one) => one.name), ["Jupiter"]);
  assert.equal(scene.sky?.light, false);
  assert.deepEqual(offScene(samplePage().stops[1], 1, now).big, { value: 1399, text: "1,399", small: "notes in my memory" });
  assert.equal(offScene({ ...samplePage().stops[1], big: "lots" }, 1, now).big?.value, null);
});

test("the live board reads as the departures page does", () => {
  assert.deepEqual(offScene(samplePage().stops[6], 1, now).board, { name: "Example Central", lines: [{ time: "17:33", destination: "Edinburgh", via: "", platform: "4", status: "On time", late: false, cancelled: false }, { time: "17:45", destination: "Leeds", via: "", platform: "", status: "Cancelled", late: true, cancelled: true }] });
});

test("its styles are its own, nothing is too small to read from across a room, and it all holds still when asked", () => {
  const css = readFileSync(new URL("./wall-show-off.css", import.meta.url), "utf8");
  const ours = new Set([...css.matchAll(/\.(shw-[a-z0-9-]+)/g)].map((match) => match[1]));
  assert.ok(ours.size > 40);
  const others = ["wall.css", "wall-mum.css", "wall-sky.css", "wall-growth.css", "wall-city.css", "wall-low-power.css", "style.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  for (const name of ours) assert.ok(!new RegExp(`\\.${name}(?![a-z0-9-])`).test(others), name);
  const sizes = [...css.matchAll(/^\.([a-z0-9-]+) \{[^}]*?font-size: (\d+)px/gm)].map((match) => [match[1], Number(match[2])]);
  for (const [name, size] of sizes) assert.ok(Number(size) >= (name === "shw-credit" ? 14 : 19), `${name} ${size}`);
  assert.match(css, /body\.low-power \.shw-going \{\n {2}display: none;/, "with no fade, the last stop goes at once");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n {2}\.shw-going \{\n {4}display: none;/);
  assert.match(readFileSync(new URL("./wall-mum.css", import.meta.url), "utf8"), /@media \(prefers-reduced-motion: reduce\) \{\n {2}\.sm-page,\n {2}\.sm-page \* \{\n {4}animation: none !important;/, "and it's inside the same box");
  const looping = [...css.matchAll(/^\.([a-z0-9-]+) \{[^}]*?infinite/gm)].map((match) => match[1]);
  assert.deepEqual(looping.sort(), ["shw-galaxy-disc", "shw-me", "shw-orb", "shw-ring-wide"], "two moving layers at most on any one stop");
});

test("the wall runs it through Show mum's own box and drawer, keeps what it last read, and hides his caption only for the tour's own lines", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function offPageNow("), wall.indexOf("function showGoodnight("));
  assert.match(body, /if \(showingOff\.openFor !== openKey\(open\)\) Object\.assign\(showingOff, \{ openFor: openKey\(open\), page: null \}\);/);
  assert.match(body, /if \(isOffPage\(got\)\) showingOff\.page = got;/, "a read that fails leaves the one it has");
  assert.match(body, /drawer\.drawMum\(byId\("sm-scene"\), offView\(off, elapsed, Date\.now\(\)\)\);/);
  assert.match(body, /stage\.classList\.toggle\("shw-said", ownLine\(off, state\.jarvis\?\.said \?\? null\)\);/);
  assert.match(readFileSync(new URL("./wall.html", import.meta.url), "utf8"), /<link rel="stylesheet" href="wall-show-off\.css">/);
});

test("anything else he says covers the names of the three parts, so they step aside rather than show half cut", () => {
  const css = readFileSync(new URL("./wall-show-off.css", import.meta.url), "utf8");
  assert.match(css, /body\.captioned \.stage\.shw-up:not\(\.shw-said\) \.shw-parts \{\n  opacity: 0;\n\}/);
});
