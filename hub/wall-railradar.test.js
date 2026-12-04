// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { detailPages } from "./wall-cards.js";
import { overlayLayers, shapeFeature } from "./wall-geo.js";
import { pageGroups } from "./wall-pages.js";
import { isRailRadarDrawer, isViewsName } from "./wall-preact.js";
import { dotAt, fadeAt, radarCounts, radarDots, radarStill, radarView, readRadarPage, stillTickMs, tickFor, tickMs } from "./wall-railradar.js";

const minute = 60_000;
const t0 = Date.UTC(2026, 2, 10, 8, 0);

/** @type {import("./wall-railradar.js").RadarPage} */
const page = {
  kind: "railradar",
  state: "ok",
  why: null,
  standIn: true,
  at: t0,
  askedAt: t0,
  everyMs: 10 * minute,
  box: [1.3, 54.7, 4.9, 56.1],
  stations: [
    { code: "XBJ", name: "Bravo Junction", lon: 2.2, lat: 55.6, radar: true },
    { code: "XEB", name: "Echo Bridge", lon: 4.2, lat: 55.5, radar: true },
    { code: "XHH", name: "Hotel Halt", lon: 4.6, lat: 55.35, radar: false },
  ],
  pairs: [[0, 1]],
  trains: [
    { late: 2, v: [[0, t0 - minute, t0], [1, t0 + 20 * minute, t0 + 21 * minute]] },
    { late: 12, v: [[1, null, t0 + 5 * minute]] },
    { late: null, v: [[0, t0 - 60 * minute, t0 - 59 * minute]] },
  ],
  note: "Positions are estimated from the trains' times at the stations, not GPS",
  credit: "Made-up trains. Made-up station places",
};

test("the radar's details are read strictly: any wrong type or out-of-range index refuses the whole page", () => {
  assert.equal(readRadarPage(page), page);
  for (const bad of [null, {}, { ...page, kind: "map" }, { ...page, state: "busy" }, { ...page, at: "now" }, { ...page, box: [1, 2, 0, 3] }, { ...page, stations: [{ ...page.stations[0], extra: 1 }] }, { ...page, stations: [{ ...page.stations[0], code: "xbj" }] }, { ...page, pairs: [[0, 9]] }, { ...page, trains: [{ late: null, v: [[7, t0, t0]] }] }, { ...page, trains: [{ late: null, v: [[0, null, null]] }] }, { ...page, note: 5 }, { ...page, trains: Array.from({ length: 121 }, () => page.trains[0]) }]) assert.equal(readRadarPage(bad), null, JSON.stringify(bad).slice(0, 80));
});

test("a dot sits at its station while it's there, moves in a straight line by its times between two, and is gone before and after", () => {
  const train = page.trains[0];
  assert.deepEqual(dotAt(train, page.stations, t0 - 30_000), { at: [2.2, 55.6], late: false, moving: false });
  assert.deepEqual(dotAt(train, page.stations, t0 + 10 * minute), { at: [3.2, 55.55], late: false, moving: true });
  assert.equal(dotAt(train, page.stations, t0 - 4 * minute), null);
  assert.equal(dotAt(train, page.stations, t0 + 24 * minute), null);
  assert.deepEqual(dotAt(page.trains[1], page.stations, t0 + 4 * minute), { at: [4.2, 55.5], late: true, moving: false });
  const long = { late: null, v: /** @type {import("./wall-railradar.js").RadarVisit[]} */ ([[0, null, t0], [1, t0 + 50 * minute, null]]) };
  assert.equal(dotAt(long, page.stations, t0 + 25 * minute), null, "a leg over 45 minutes isn't drawn");
  assert.deepEqual(radarCounts(page, t0 + 4 * minute), { moving: 1, still: 1 });
});

test("dots are glowing pins, warm when 5 or more minutes late, and fade once the last read is old, never below a quarter", () => {
  const dots = radarDots(page, t0 + 4 * minute).map((one) => (one.kind === "pin" ? { ...one, at: one.at.map((n) => Math.round(n * 1000) / 1000) } : one));
  assert.deepEqual(dots, [{ kind: "pin", at: [2.6, 55.58], tone: "accent" }, { kind: "pin", at: [4.2, 55.5], tone: "warm" }]);
  assert.equal(fadeAt(page, t0 + 15 * minute), 1);
  assert.equal(fadeAt(page, t0 + 40 * minute), 0.25);
  assert.equal(fadeAt(page, t0 + 99 * minute), 0.25);
  assert.ok(fadeAt(page, t0 + 25 * minute) < 1 && fadeAt(page, t0 + 25 * minute) > 0.25);
  const old = { ...page, trains: [{ late: null, v: /** @type {import("./wall-railradar.js").RadarVisit[]} */ ([[0, t0 + 25 * minute, t0 + 26 * minute]]) }] };
  assert.deepEqual(radarDots(old, t0 + 25 * minute), [{ kind: "pin", at: [2.2, 55.6], tone: "accent", fade: fadeAt(page, t0 + 25 * minute) }]);
});

test("the still parts are a faint frame for the box, thin faint lines between stations, labelled squares for the radar's stations and fainter unlabelled ones for the rest", () => {
  const still = radarStill(page);
  assert.deepEqual(still.frame, [{ kind: "line", path: [[1.3, 54.7], [4.9, 54.7], [4.9, 56.1], [1.3, 56.1], [1.3, 54.7]], tone: "soft", fade: 0.2 }]);
  assert.deepEqual(still.lines, [{ kind: "line", path: [[2.2, 55.6], [4.2, 55.5]], tone: "mint", fade: 0.45 }]);
  assert.deepEqual(still.stations.map((one) => [one.kind, one.label ?? null, (one.kind === "label" ? undefined : one.fade) ?? 1]), [["area", "Bravo Junction", 1], ["area", "Echo Bridge", 1], ["area", null, 0.35]]);
  for (const shape of [...still.frame, ...still.lines, ...still.stations, ...radarDots(page, t0)]) assert.notEqual(shapeFeature(shape), null);
});

test("the map's shapes take an optional fade that every overlay layer multiplies in, and a shape without one is drawn exactly as before", () => {
  assert.deepEqual(shapeFeature({ kind: "pin", at: [1, 2] })?.properties, { kind: "pin", label: "", tone: "accent" });
  assert.equal(shapeFeature({ kind: "pin", at: [1, 2], fade: 0.5 })?.properties.fade, 0.5);
  assert.equal(shapeFeature({ kind: "pin", at: [1, 2], fade: 0 })?.properties.fade, 0.1);
  for (const fade of [1, 2, Number.NaN, "0.5"]) assert.equal(shapeFeature({ kind: "pin", at: [1, 2], fade })?.properties.fade, undefined, String(fade));
  const layers = JSON.stringify(overlayLayers("rr-trains"));
  assert.equal(layers.split('["coalesce",["get","fade"],1]').length - 1, 8);
});

test("the header says the positions are estimated, when it last asked and next will, or why it isn't asking; made-up trains say so", () => {
  const view = radarView(page);
  assert.match(view.note, /estimated/);
  assert.match(view.note, /not GPS/);
  assert.equal(view.status, "0 moving, 1 at a station. Asked at 08:00, again at 08:10 while this is open");
  assert.equal(view.standIn, true);
  assert.equal(view.empty, null);
  const held = radarView({ ...page, state: "held", why: "Nearly used up" });
  assert.equal(held.status, "Nearly used up. Last asked at 08:00");
  assert.equal(radarView({ ...page, state: "waiting", why: "Waiting for places", trains: [] }).empty, "Waiting for places");
});

test("the dots move once a second, or every 10 seconds when still (low power or reduced motion)", () => {
  assert.deepEqual([tickFor(false), tickFor(true), tickMs, stillTickMs], [1000, 10000, 1000, 10000]);
});

test("the radar is a full page drawn only by its Preact file, asked for while open, in Your day, let go when it shuts, with rr- classes that clash with nothing and nothing of its own under Jarvis's caption", () => {
  assert.equal(isRailRadarDrawer({ drawRailRadar: () => {}, forgetRailRadar: () => {} }), true);
  for (const views of [null, {}, { drawRailRadar: () => {} }, { drawGeo: () => {}, forgetGeo: () => {} }]) assert.equal(isRailRadarDrawer(views), false);
  assert.ok(isViewsName("wall-railradar-view"));
  assert.ok(detailPages.includes("railradar"));
  assert.ok(pageGroups.find((group) => group.name === "Your day")?.ids.includes("railradar"));
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /^fullPages\.push\("rr-shown"\);$/m);
  const body = wall.slice(wall.indexOf("function showRailRadar("), wall.indexOf("function showGeo("));
  assert.match(body, /if \(box\.dataset\.shown !== undefined && isRailRadarDrawer\(loaded\)\) loaded\.forgetRailRadar\(byId\("rr-body"\)\);/);
  assert.match(wall, /\|\| radarShown \|\|/);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-railradar\.css">/);
  assert.match(html, /<section id="rr-page" class="rr-page" aria-label="Rail radar" hidden>/);
  const css = readFileSync(new URL("./wall-railradar.css", import.meta.url), "utf8");
  const mine = new Set([...css.matchAll(/\.(rr-[a-z-]+)/g)].map((found) => found[1]));
  const others = readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".css") && name !== "wall-railradar.css").map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  for (const name of mine) assert.ok(!others.includes(`.${name}`), `${name} is used elsewhere`);
  assert.match(css, /body\.captioned \.rr-veil \{\n  opacity: 1;\n\}/);
  assert.match(css, /\.rr-time \{[^}]*top: 8px;/, "the page's time bar is at the top, not the bottom");
  const bottoms = [...css.matchAll(/\n\.([a-z-]+)[^{]*\{[^}]*bottom: (\d+)(?:px)?;/g)].map((found) => found[1]);
  assert.deepEqual(bottoms, ["rr-body", "rr-veil"], "only the map's frame and its veil reach the bottom");
});

test("the Preact file draws the header, the map's frame and veil, and starts and stops its tick with the page's visibility", async () => {
  const built = await build({ entryPoints: [new URL("./src/wall-railradar-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", external: ["./geo-map-gl.js"] });
  const views = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  assert.deepEqual([typeof views.drawRailRadar, typeof views.forgetRailRadar], ["function", "function"]);
  const node = views.RadarPanel({ view: radarView(page), status: "drawn" });
  const classes = JSON.stringify(node, (key, value) => (key === "__o" || key === "__" ? undefined : value)).match(/"class":"(rr-[a-z-]+)"/g);
  assert.deepEqual(classes, ['"class":"rr-head"', '"class":"rr-note"', '"class":"rr-status"', '"class":"rr-credit"', '"class":"rr-frame"', '"class":"rr-canvas"', '"class":"rr-veil"']);
  const source = readFileSync(new URL("./src/wall-railradar-view.tsx", import.meta.url), "utf8");
  assert.match(source, /if \(document\.hidden\) return;/);
  assert.match(source, /document\.addEventListener\("visibilitychange", fresh\.onShown\);/);
  assert.match(source, /document\.removeEventListener\("visibilitychange", one\.onShown\);\n  one\.map\.remove\(\);/);
  assert.doesNotMatch(source, /maplibre|pmtiles/, "only geo-map-gl.ts imports the map's packages");
});
