// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { detailPages } from "./wall-cards.js";
import { shapeFeature } from "./wall-geo.js";
import { pageGroups } from "./wall-pages.js";
import { isReachDrawer, isViewsName } from "./wall-preact.js";
import { haloMetres, reachKeyOf, reachShapes, reachView, readReachPage, ringAround, toneFor } from "./wall-reach.js";

/** @type {import("./wall-reach.js").ReachShown} */
const page = {
  kind: "reach",
  guest: false,
  state: "ready",
  why: null,
  standIn: true,
  from: "home",
  day: "2026-03-10",
  leaves: "08:00",
  at: Date.UTC(2026, 2, 10, 7, 0),
  origin: [1.612, 55.206],
  points: [
    [1.603, 55.201, 13, 1, null],
    [1.6, 55.2, 16, 0, "Alpha Central 16"],
    [2.2, 55.6, 28, 0, "Bravo Junction 28"],
    [2.8, 55.85, 45, 0, "Foxtrot 45"],
    [4.6, 55.35, 60, 0, "Hotel Halt 60"],
  ],
  unplaced: 2,
  bands: [15, 30, 45, 60],
  endMetresAMinute: 61.54,
  endMinutes: 15,
  counts: [1, 2, 1, 1],
  reads: 4,
  note: "How far in an hour from home, leaving at 08:00 on Tuesday 10 March, by train, tram and walking.",
  credit: "Made-up trains",
};

test("the hour map's details are read strictly: a wrong type, an extra field or a minute past the hour refuses the whole page, and a guest page is only kind and guest", () => {
  assert.equal(readReachPage(page), page);
  assert.deepEqual(readReachPage({ kind: "reach", guest: true }), { kind: "reach", guest: true });
  for (const bad of [null, {}, { kind: "reach", guest: true, origin: [1, 2] }, { ...page, kind: "map" }, { ...page, extra: 1 }, { ...page, state: "busy" }, { ...page, from: "office" }, { ...page, leaves: "8:00" }, { ...page, origin: [200, 55] }, { ...page, points: [[1, 55, 61, 0, null]] }, { ...page, points: [[1, 55, 10, 2, null]] }, { ...page, points: [[1, 55, 10, 0, "x".repeat(41)]] }, { ...page, bands: [15, 30, 30, 60] }, { ...page, counts: [1, 2] }, { ...page, note: 5 }, { ...page, points: Array.from({ length: 301 }, () => page.points[0]) }]) assert.equal(readReachPage(bad), null, JSON.stringify(bad).slice(0, 90));
});

test("each stop is a glowing pin coloured by its band, trams a little fainter and unlabelled, with a halo as far as you'd walk in the time left (at most 15 minutes), nearest drawn last", () => {
  assert.deepEqual([toneFor(page, 0), toneFor(page, 15), toneFor(page, 16), toneFor(page, 45), toneFor(page, 60)], ["mint", "mint", "accent", "yellow", "warm"]);
  assert.equal(haloMetres(page, 13), 15 * 61.54);
  assert.equal(haloMetres(page, 50), 10 * 61.54);
  assert.equal(haloMetres(page, 60), 0);
  const shapes = reachShapes(page);
  assert.deepEqual(shapes.stops.map((one) => (one.kind === "pin" ? [one.tone, one.label ?? null, one.fade ?? 1] : null)), [["warm", "Hotel Halt 60", 1], ["yellow", "Foxtrot 45", 1], ["accent", "Bravo Junction 28", 1], ["accent", "Alpha Central 16", 1], ["mint", null, 0.75]]);
  assert.equal(shapes.halos.length, 4, "no halo at the hour's edge");
  assert.ok(shapes.halos.every((one) => one.kind === "area" && one.ring.length === 24 && one.fade === 0.5));
  assert.deepEqual(shapes.origin, [{ kind: "label", at: [1.612, 55.206], label: "HOME", tone: "soft" }]);
  for (const shape of [...shapes.halos, ...shapes.stops, ...shapes.origin]) assert.notEqual(shapeFeature(shape), null);
  const ring = ringAround([2, 55], 1000);
  assert.ok(Math.abs((ring[6][1] - 55) * 110_540 - 1000) < 1);
  assert.equal(reachShapes({ ...page, origin: null }).origin.length, 0);
});

test("the header says where from and when, how many stops, what the halos mean, or why there's nothing yet, with the band counts as a key", () => {
  const view = reachView(page);
  assert.equal(view.heading, "From home, leaving 08:00");
  assert.equal(view.status, "5 stops within the hour, 2 more beyond the map's stations. Each halo is how far you'd walk from that stop in the time left, up to 15 minutes");
  assert.deepEqual(view.keys, [{ band: 15, tone: "mint", count: 1 }, { band: 30, tone: "accent", count: 2 }, { band: 45, tone: "yellow", count: 1 }, { band: 60, tone: "warm", count: 1 }]);
  assert.equal(view.empty, null);
  assert.equal(reachView({ ...page, state: "working", why: "Working it out", points: [], counts: [0, 0, 0, 0] }).status, "Working it out (4 reads so far)");
  assert.equal(reachView({ ...page, state: "waiting", why: "No station near", points: [] }).empty, "No station near");
  assert.notEqual(reachKeyOf(page), reachKeyOf({ ...page, state: "working" }));
  assert.equal(reachKeyOf({ kind: "reach", guest: true }), "guest");
});

test("the hour map is a full page drawn only by its Preact file, asked for while open, in Your day, let go when it shuts, with rch- classes that clash with nothing and nothing of its own under Jarvis's caption", () => {
  assert.equal(isReachDrawer({ drawReach: () => {}, forgetReach: () => {} }), true);
  for (const views of [null, {}, { drawReach: () => {} }, { drawRailRadar: () => {}, forgetRailRadar: () => {} }]) assert.equal(isReachDrawer(views), false);
  assert.ok(isViewsName("wall-reach-view"));
  assert.ok(detailPages.includes("reach"));
  assert.ok(pageGroups.find((group) => group.name === "Your day")?.ids.includes("reach"));
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /^fullPages\.push\("rch-shown"\);$/m);
  const body = wall.slice(wall.indexOf("function showReach("), wall.indexOf("function showRailRadar("));
  assert.match(body, /if \(box\.dataset\.shown !== undefined && isReachDrawer\(loaded\)\) loaded\.forgetReach\(byId\("rch-body"\)\);/);
  assert.match(wall, /\|\| reachShown \|\|/);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-reach\.css">/);
  assert.match(html, /<section id="rch-page" class="rch-page" aria-label="How far in an hour" hidden>/);
  const css = readFileSync(new URL("./wall-reach.css", import.meta.url), "utf8");
  const mine = new Set([...css.matchAll(/\.(rch-[a-z-]+)/g)].map((found) => found[1]));
  const others = readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".css") && name !== "wall-reach.css").map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  for (const name of mine) assert.ok(!others.includes(`.${name}`), `${name} is used elsewhere`);
  assert.match(css, /body\.captioned \.rch-veil \{\n  opacity: 1;\n\}/);
  assert.match(css, /\.rch-time \{[^}]*top: 8px;/, "the page's time bar is at the top, not the bottom");
  const bottoms = [...css.matchAll(/\n\.([a-z-]+)[^{]*\{[^}]*bottom: (\d+)(?:px)?;/g)].map((found) => found[1]);
  assert.deepEqual(bottoms, ["rch-body", "rch-veil"], "only the map's frame and its veil reach the bottom");
  assert.doesNotMatch(css, /@keyframes (?!rch-in)/, "nothing moves but the page fading in");
});

test("the Preact file draws the header, the frame and veil, the band key and the note, holds still with no timer, and shows only words to guests", async () => {
  const built = await build({ entryPoints: [new URL("./src/wall-reach-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", external: ["./geo-map-gl.js"] });
  const views = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  assert.deepEqual([typeof views.drawReach, typeof views.forgetReach], ["function", "function"]);
  const node = views.ReachPanel({ view: reachView(page), status: "drawn" });
  const classes = JSON.stringify(node, (key, value) => (key === "__o" || key === "__" ? undefined : value)).match(/"class":"(rch-[a-z -]+)"/g);
  assert.deepEqual(classes, ['"class":"rch-head"', '"class":"rch-heading"', '"class":"rch-status"', '"class":"rch-frame"', '"class":"rch-canvas"', '"class":"rch-veil"', '"class":"rch-side"', '"class":"rch-keys"', '"class":"rch-key rch-mint"', '"class":"rch-swatch"', '"class":"rch-band"', '"class":"rch-count"', '"class":"rch-key rch-accent"', '"class":"rch-swatch"', '"class":"rch-band"', '"class":"rch-count"', '"class":"rch-key rch-yellow"', '"class":"rch-swatch"', '"class":"rch-band"', '"class":"rch-count"', '"class":"rch-key rch-warm"', '"class":"rch-swatch"', '"class":"rch-band"', '"class":"rch-count"', '"class":"rch-note"', '"class":"rch-credit"']);
  const source = readFileSync(new URL("./src/wall-reach-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /setInterval|setTimeout|requestAnimationFrame/, "a still page: nothing to pause while hidden");
  assert.match(source, /one\.map\.remove\(\);\n    held\.delete\(box\);/);
  assert.match(source, /if \(page\.guest\) \{\n    forgetReach\(box\);/);
  assert.doesNotMatch(source, /maplibre|pmtiles/, "only geo-map-gl.ts imports the map's packages");
});

test("while the map is being worked out the wall asks for it every 3 seconds instead of every 30, and only then", async () => {
  const { detailEvery, phoneEveryMs, detailEveryMs } = await import("./wall-cards.js");
  assert.equal(detailEvery("reach", { kind: "reach", guest: false, state: "working" }), phoneEveryMs);
  assert.equal(detailEvery("reach", page), detailEveryMs);
  assert.equal(detailEvery("reach", { kind: "reach", guest: true }), detailEveryMs);
  assert.equal(detailEvery("railradar", { kind: "reach", state: "working" }), detailEveryMs);
});
