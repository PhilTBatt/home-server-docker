// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { alongTrack, countWords, readTramRadarPage, tramDots, tramLines, tramRadarView, tramsEstimated, tramsMost, tramTickMs } from "./wall-tram-radar.js";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { isTramRadarDrawer, isViewsName } from "./wall-preact.js";
import { shapesToFeatures } from "./wall-geo.js";

const page = {
  kind: "trams",
  at: "2026-12-01T08:03:00.000Z",
  estimated: true,
  from: "live",
  fellBack: false,
  count: 2,
  trams: [
    { to: "Dell End", track: [[3.03, 55, 0], [3.035, 55.0004, 30], [3.04, 55, 60]] },
    { to: "Alder Cross", track: [[3.04, 55, 0]] },
  ],
  lines: [[[3, 55], [3.02, 55]], [[3.02, 55], [3.04, 55]]],
  linesKey: "5-2-4",
  updated: "2026-12-01T08:03:00.000Z",
  credit: "Trams: Transport for Greater Manchester's open data (timetable under the ODbL)",
  note: "Estimated: worked out from waits.",
};

test("the page is read strictly: its kind, estimated, where it came from, the trams' tracks in time order from now and the lines, and anything else refuses it", () => {
  const read = readTramRadarPage(page);
  assert.ok(read !== null);
  assert.equal(read.at, Date.parse(page.at));
  assert.equal(read.trams.length, 2);
  assert.deepEqual(read.lines, page.lines);
  /** @type {((one: any) => void)[]} */
  const broken = [
    (one) => (one.kind = "map"),
    (one) => (one.estimated = false),
    (one) => (one.from = "gps"),
    (one) => (one.at = "soon"),
    (one) => (one.trams[0].track = [[3.03, 55, 5]]),
    (one) => (one.trams[0].track = [[3.03, 55, 0], [3.04, 55, 30], [3.05, 55, 10]]),
    (one) => (one.trams[0].track = [[300, 55, 0]]),
    (one) => (one.trams[0].track = [[3, 55, 0.5]]),
    (one) => (one.trams[0].track = []),
    (one) => (one.trams = Array.from({ length: tramsMost + 1 }, () => ({ to: "x", track: [[3, 55, 0]] }))),
    (one) => (one.lines = [[[3, 55]]]),
    (one) => (one.lines = [[[3, 95], [3, 55]]]),
    (one) => (one.count = -1),
    (one) => (one.linesKey = 7),
    (one) => (one.updated = 5),
  ];
  for (const change of broken) {
    const one = structuredClone(page);
    change(one);
    assert.equal(readTramRadarPage(one), null, change.toString());
  }
  for (const bad of [null, [], "trams", {}]) assert.equal(readTramRadarPage(bad), null);
});

test("TfGM's words are plain text: hidden characters are stripped and destinations cut", () => {
  const one = structuredClone(page);
  one.trams[0].to = "Dell\u200b End\u0007";
  one.note = "Estimated\u202e";
  const read = readTramRadarPage(one);
  assert.equal(read?.trams[0].to, "Dell End");
  assert.equal(read?.note, "Estimated");
});

test("the view says Estimated, how many trams and where it came from, including when the live boards failed", () => {
  const read = readTramRadarPage(page);
  assert.ok(read !== null);
  const view = tramRadarView(read);
  assert.equal(view.badge, tramsEstimated);
  assert.equal(view.badge, "Estimated");
  assert.equal(view.count, "2 trams");
  assert.equal(view.source, "From TfGM's live boards");
  assert.equal(tramRadarView({ ...read, from: "timetable" }).source, "From TfGM's timetable");
  assert.match(tramRadarView({ ...read, from: "timetable", fellBack: true }).source, /didn't answer/);
  assert.deepEqual([0, 1, 7].map(countWords), ["No trams running", "1 tram", "7 trams"]);
});

test("between reads each dot moves along its track by the seconds since the read, and holds at the track's end; with motion off it stays where the read put it", () => {
  const track = /** @type {[number, number, number][]} */ (page.trams[0].track);
  assert.deepEqual(alongTrack(track, 0), [3.03, 55]);
  assert.deepEqual(alongTrack(track, 15).map((one) => Math.round(one * 1e6) / 1e6), [3.0325, 55.0002]);
  assert.deepEqual(alongTrack(track, 60), [3.04, 55]);
  assert.deepEqual(alongTrack(track, 600), [3.04, 55]);
  assert.deepEqual(alongTrack([[3, 55, 0]], 30), [3, 55]);
  const read = readTramRadarPage(page);
  assert.ok(read !== null);
  const view = tramRadarView(read);
  const at = view.at + 30_000;
  const moving = tramDots(view, at, true);
  assert.deepEqual(moving.map((one) => (one.kind === "pin" ? one.at : null)), [[3.035, 55.0004], [3.04, 55]]);
  assert.deepEqual(tramDots(view, at, false).map((one) => (one.kind === "pin" ? one.at : null)), [[3.03, 55], [3.04, 55]]);
  assert.ok(moving.every((one) => one.tone === "yellow" && one.label === undefined), "no labels: dots only");
  assert.equal(shapesToFeatures(moving).collection.features.length, 2, "the map component accepts them");
  assert.deepEqual(tramLines(view).map((one) => one.kind), ["line", "line"]);
  assert.equal(tramTickMs, 1000);
});

test("the trams page is a full page in Your day, asks for details while open, drawn only by its Preact file, let go when it shuts, with its own tmr- classes", () => {
  assert.equal(isTramRadarDrawer({ drawTramRadar: () => {}, forgetTramRadar: () => {} }), true);
  for (const views of [null, {}, { drawTramRadar: () => {} }, { drawGeo: () => {}, forgetGeo: () => {} }]) assert.equal(isTramRadarDrawer(views), false);
  assert.ok(isViewsName("wall-tram-radar-view"));
  assert.ok(detailPages.includes("trams"));
  assert.ok(pageGroups.find((group) => group.name === "Your day")?.ids.includes("trams"));
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /^fullPages\.push\("tmr-shown"\);$/m, "a full page, so nothing behind it is pointable");
  const body = wall.slice(wall.indexOf("function showTramRadar("), wall.indexOf("function showGeo("));
  assert.match(body, /open\?\.page\.id === "trams" \? readTramRadarPage\(detailsShown\(detail, "trams", Date\.now\(\)\)\) : null/);
  assert.match(body, /if \(box\.dataset\.shown !== undefined && isTramRadarDrawer\(loaded\)\) loaded\.forgetTramRadar\(byId\("tmr-body"\)\);\n    delete box\.dataset\.shown;\n    return false;/, "the map, its timer and its WebGL context go as soon as the page shuts");
  assert.match(wall, /\|\| mapShown \|\| tramsShown \|\|/, "the main page's card stays shut under it");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-tram-radar\.css">/);
  assert.match(html, /<section id="tmr-page" class="tmr-page" aria-label="Trams on the map" hidden>/);
  const css = readFileSync(new URL("./wall-tram-radar.css", import.meta.url), "utf8");
  const mine = new Set([...css.matchAll(/\.(tmr-[a-z-]+)/g)].map((found) => found[1]));
  assert.ok(mine.size >= 15);
  for (const [, name] of css.matchAll(/^\.([a-z][a-z0-9-]*)/gm)) assert.ok(name.startsWith("tmr-") || name === "stage", name);
  const others = readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".css") && name !== "wall-tram-radar.css").map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  for (const name of mine) assert.ok(!others.includes(`.${name}`), `${name} is used elsewhere`);
  assert.match(css, /body\.captioned \.tmr-veil \{\n  opacity: 1;\n\}/, "the bottom darkens while Jarvis's caption shows");
  assert.match(css, /body\.captioned \.tmr-credit \{\n  opacity: 0;\n\}/, "the credit steps aside for the caption");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

test("the view file ticks the dots once a second only while the map is drawn, the screen is visible and motion is allowed, and stops the timer when the page goes", () => {
  const view = readFileSync(new URL("./src/wall-tram-radar-view.tsx", import.meta.url), "utf8");
  assert.match(view, /if \(!motionAllowed\(\) \|\| document\.hidden \|\| one\.map\.status\(\) !== "drawn"\) return;\n  one\.timer = setInterval\(\(\) => drawDots\(one\), tramTickMs\);/);
  assert.match(view, /prefers-reduced-motion: reduce/);
  assert.match(view, /onVisible: \(\) => \(document\.hidden \? stopTicking\(one\) : startTicking\(one\)\)/);
  assert.match(view, /document\.addEventListener\("visibilitychange", one\.onVisible\);/);
  const forget = view.slice(view.indexOf("export function forgetTramRadar("));
  assert.match(forget, /stopTicking\(one\);\n    document\.removeEventListener\("visibilitychange", one\.onVisible\);\n    one\.map\.remove\(\);/);
  assert.match(view, /if \(one\.map\.status\(\) !== "drawn" \|\| one\.linesKey === one\.view\.linesKey\) return;/, "the lines are drawn once, not every read");
});
