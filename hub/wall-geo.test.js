// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { cleanLabel, featuresBounds, fileBounds, geoPageView, geoStatusLine, isLngLat, isOverlayName, labelMost, mapAttribution, mapFont, mapFontRanges, mapFontsPath, mapStatusWords, mapStyle, mapTilesPath, mapToneNames, mapTones, overlayLayers, overlaySource, ownOrigin, placesFilter, pointsMost, readGeoPage, shapeFeature, shapesMost, shapesToFeatures } from "./wall-geo.js";
import { detailPages } from "./wall-cards.js";
import { isGeoDrawer, isViewsName } from "./wall-preact.js";

const styleSpec = "@maplibre/maplibre-gl-style-spec";
const { validateStyleMin } = /** @type {{ validateStyleMin: (style: unknown) => { message: string }[] }} */ (await import(styleSpec));
const origin = "https://hub.home";
const protomapsLayers = ["earth", "water", "landcover", "landuse", "roads", "transit", "boundaries", "places", "buildings", "pois"];

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function strings(value) {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

test("the style is valid for MapLibre, its own and its overlays' layers both", () => {
  const style = mapStyle(origin);
  assert.deepEqual(validateStyleMin(style), []);
  const withShapes = { ...style, sources: { ...style.sources, [overlaySource("trial")]: { type: "geojson", data: shapesToFeatures([]).collection } }, layers: [...style.layers, ...overlayLayers("trial")] };
  assert.deepEqual(validateStyleMin(withShapes), []);
  assert.equal(new Set(withShapes.layers.map((layer) => layer.id)).size, withShapes.layers.length);
});

test("every address in the style is the hub's own: the tiles through pmtiles:// and the fonts, with no sprite, so nothing asks another site", () => {
  const style = mapStyle(origin);
  assert.equal(style.glyphs, `${origin}${mapFontsPath}`);
  assert.equal(style.sources.base.url, `pmtiles://${origin}${mapTilesPath}`);
  assert.equal("sprite" in style, false, "no icons, so no sprite sheet to fetch");
  const addresses = strings(style).filter((one) => /:\/\//.test(one));
  assert.deepEqual(addresses.sort(), [style.glyphs, style.sources.base.url].sort());
  assert.doesNotMatch(JSON.stringify(style), /protomaps\.(com|github\.io)|cdn\.|openstreetmap\.org|maptiler|mapbox\.com|googleapis/);
  for (const layer of style.layers) {
    assert.ok(!("icon-image" in /** @type {Record<string, unknown>} */ (layer.layout ?? {})), `${layer.id} uses no icon`);
    assert.ok(!("fill-pattern" in /** @type {Record<string, unknown>} */ (layer.paint ?? {})), `${layer.id} uses no pattern`);
  }
});

test("the style's address comes only from a plain http or https origin, never a path or another scheme", () => {
  assert.equal(ownOrigin("https://hub.home"), "https://hub.home");
  assert.equal(ownOrigin("http://127.0.0.1:8080"), "http://127.0.0.1:8080");
  for (const bad of ["https://hub.home/", "https://hub.home/wall.html", "file:///srv", "data:text/html,x", "", "hub.home", "https://user@hub.home"]) {
    assert.equal(ownOrigin(bad), null, bad);
    assert.throws(() => mapStyle(bad), /own origin/, bad);
  }
});

test("the style reads only Protomaps' layers, uses one font that's in the repo with the ranges it needs, and keeps words big enough to read across a room", () => {
  const style = mapStyle(origin);
  for (const layer of style.layers) if ("source-layer" in layer) assert.ok(protomapsLayers.includes(String(layer["source-layer"])), String(layer.id));
  const fonts = new Set(style.layers.flatMap((layer) => (layer.layout && "text-font" in /** @type {object} */ (layer.layout) ? /** @type {string[]} */ (/** @type {Record<string, unknown>} */ (layer.layout)["text-font"]) : [])));
  assert.deepEqual([...fonts], [mapFont]);
  const folder = new URL(`./map/fonts/${mapFont}/`, import.meta.url);
  assert.deepEqual(readdirSync(folder).sort(), mapFontRanges.map((range) => `${range}.pbf`).sort());
  for (const range of mapFontRanges) assert.ok(readFileSync(new URL(`${range}.pbf`, folder)).length > 30_000, range);
  assert.match(readFileSync(new URL("./map/fonts/OFL.txt", import.meta.url), "utf8"), /SIL OPEN FONT LICENSE Version 1\.1/);
  for (const layer of style.layers) {
    const size = /** @type {Record<string, unknown>} */ (layer.layout ?? {})["text-size"];
    if (size === undefined) continue;
    const numbers = typeof size === "number" ? [size] : Array.isArray(size) && size[0] === "step" ? size.slice(2).filter((_, i) => i % 2 === 0) : Array.isArray(size) && size[0] === "interpolate" ? size.slice(3).filter((_, i) => i % 2 === 1) : [];
    assert.ok(numbers.length > 0, `${layer.id} has a size the test can read`);
    for (const one of numbers) assert.ok(typeof one === "number" && one >= 14, `${layer.id}: ${one}px is too small to read across a room`);
  }
});

test("the look is dark: a black sea and background, thin lines, and every colour from the wall's own palette", () => {
  const style = mapStyle(origin);
  const ground = style.layers.find((layer) => layer.id === "ground");
  assert.deepEqual(/** @type {Record<string, unknown>} */ (ground?.paint)["background-color"], "#000000");
  const palette = new Set([...Object.values(mapTones), "#000000", "#04080d", "#0a1824", "#0d1a26", "#e4ecf5"]);
  for (const colour of strings(style.layers).filter((one) => one.startsWith("#"))) assert.ok(palette.has(colour), colour);
  for (const layer of style.layers.filter((one) => one.type === "line" && !String(one.id).endsWith("glow"))) {
    const width = /** @type {Record<string, unknown>} */ (layer.paint)["line-width"];
    const most = typeof width === "number" ? width : Math.max(.../** @type {unknown[]} */ (width).slice(3).filter((_, i) => i % 2 === 1).map(Number));
    assert.ok(most <= 3, `${layer.id} stays a thin line`);
  }
});

test("OpenStreetMap and Protomaps are credited on the map itself, from the source", () => {
  assert.equal(mapAttribution, "\u00a9 OpenStreetMap contributors \u00b7 Protomaps");
  assert.equal(mapStyle(origin).sources.base.attribution, mapAttribution);
  assert.equal(geoPageView({ kind: "map" }).attribution, mapAttribution);
});

test("a shape is a pin, a line or an area with places in range, a plain label of at most 40 characters and a tone from the wall's list", () => {
  assert.deepEqual(shapeFeature({ kind: "pin", at: [-1.5, 53.8], label: "A pin", tone: "warm" }), { type: "Feature", geometry: { type: "Point", coordinates: [-1.5, 53.8] }, properties: { kind: "pin", label: "A pin", tone: "warm" } });
  assert.deepEqual(shapeFeature({ kind: "line", path: [[0, 50], [1, 51]] })?.properties, { kind: "line", label: "", tone: "accent" });
  const area = shapeFeature({ kind: "area", ring: [[0, 50], [1, 50], [1, 51]], tone: "mint" });
  assert.deepEqual(area?.geometry, { type: "Polygon", coordinates: [[[0, 50], [1, 50], [1, 51], [0, 50]]] }, "a ring is closed for MapLibre");
  assert.deepEqual(shapeFeature({ kind: "area", ring: [[0, 50], [1, 50], [1, 51], [0, 50]] })?.geometry.coordinates, [[[0, 50], [1, 50], [1, 51], [0, 50]]], "and not closed twice");
  for (const bad of [null, "pin", [], {}, { kind: "dot", at: [0, 0] }, { kind: "pin" }, { kind: "pin", at: [181, 0] }, { kind: "pin", at: [0, 86] }, { kind: "pin", at: [0, Number.NaN] }, { kind: "pin", at: ["0", "0"] }, { kind: "pin", at: [0, 0, 0] }, { kind: "line", path: [[0, 0]] }, { kind: "line", path: [[0, 0], [0, 200]] }, { kind: "area", ring: [[0, 0], [1, 1]] }, { kind: "area", ring: [[0, 0], [1, 1], [0, 0]] }, { kind: "line", path: Array.from({ length: pointsMost + 1 }, (_, i) => [0, i / 1e4]) }]) assert.equal(shapeFeature(bad), null, JSON.stringify(bad)?.slice(0, 60));
  assert.equal(shapeFeature({ kind: "pin", at: [0, 0], tone: "purple" })?.properties.tone, "accent", "an unknown tone falls back to the accent");
  assert.deepEqual(mapToneNames, ["accent", "mint", "warm", "blue", "yellow", "soft"]);
  assert.equal(isLngLat([-180, -85]) && isLngLat([180, 85]), true);
});

test("labels are text only: hidden characters come out, and they're cut by code points", () => {
  assert.equal(cleanLabel("  A\u200bB\u202eC\u0007 "), "ABC");
  assert.equal(cleanLabel("<b>x</b>"), "<b>x</b>", "markup stays as text: MapLibre draws labels as glyphs, never HTML");
  assert.equal([...cleanLabel("\u{1F682}".repeat(50))].length, labelMost);
  assert.equal(cleanLabel(42), "");
  assert.equal(cleanLabel("x".repeat(80)).length, labelMost);
});

test("at most 400 shapes are drawn, and the bad ones are counted as dropped", () => {
  const pins = Array.from({ length: shapesMost + 5 }, (_, i) => ({ kind: "pin", at: [0, i / 1000] }));
  const { collection, dropped } = shapesToFeatures([...pins.slice(0, 3), { kind: "pin", at: [999, 0] }, ...pins.slice(3)]);
  assert.equal(collection.features.length, shapesMost - 1);
  assert.equal(dropped, shapesMost + 6 - (shapesMost - 1));
  assert.deepEqual(shapesToFeatures("nope"), { collection: { type: "FeatureCollection", features: [] }, dropped: 0 });
});

test("the map fits the file's own edges, read from its header, or the shapes drawn on it", () => {
  assert.deepEqual(fileBounds({ minLon: -8.65, minLat: 49.86, maxLon: 1.77, maxLat: 60.86 }), [[-8.65, 49.86], [1.77, 60.86]]);
  for (const bad of [null, {}, { minLon: 1, minLat: 2, maxLon: 1, maxLat: 3 }, { minLon: 0, minLat: 50, maxLon: 1, maxLat: 49 }, { minLon: "0", minLat: 0, maxLon: 1, maxLat: 1 }, { minLon: -200, minLat: 0, maxLon: 1, maxLat: 1 }]) assert.equal(fileBounds(bad), null, JSON.stringify(bad));
  const { collection } = shapesToFeatures([{ kind: "pin", at: [-2, 53] }, { kind: "line", path: [[-1, 52], [0, 54.5]] }, { kind: "area", ring: [[-3, 51], [-2.5, 51], [-2.5, 51.5]] }]);
  assert.deepEqual(featuresBounds(collection), [[-3, 51], [0, 54.5]]);
  assert.equal(featuresBounds(shapesToFeatures([]).collection), null);
});

test("overlays are named a to z, 0 to 9 and dashes, and each gets its own source and glowing layers", () => {
  for (const good of ["trains", "trams-live", "a1"]) assert.ok(isOverlayName(good), good);
  for (const bad of ["", "Trains", "1a", "a b", "a/b", "x".repeat(25)]) assert.equal(isOverlayName(bad), false, bad);
  assert.throws(() => overlayLayers("Bad Name"), /overlay's name/);
  const layers = overlayLayers("trains");
  assert.ok(layers.every((layer) => layer.source === "shapes-trains" && String(layer.id).startsWith("shapes-trains-")));
  assert.deepEqual(layers.map((layer) => layer.type), ["fill", "line", "line", "line", "circle", "circle", "symbol", "symbol"]);
  assert.notEqual(overlaySource("trains"), "base");
});

test("the wall's page reads only { kind: map }, and says what's wrong in plain words when it can't draw", () => {
  assert.deepEqual(readGeoPage({ kind: "map" }), { kind: "map" });
  assert.deepEqual(readGeoPage({ kind: "map", extra: "dropped" }), { kind: "map" });
  for (const bad of [null, {}, { kind: "room" }, [], "map"]) assert.equal(readGeoPage(bad), null);
  assert.deepEqual(Object.keys(mapStatusWords), ["loading", "drawn", "no-file", "no-webgl", "failed"]);
  assert.equal(geoStatusLine("drawn"), "");
  assert.match(geoStatusLine("no-file"), /hub\/map\/tiles\/uk\.pmtiles/);
  assert.equal(geoStatusLine(/** @type {any} */ ("weird")), mapStatusWords.failed);
});

test("the map's page is a full page drawn only by its Preact file, let go as soon as it shuts, with its own geo- classes that clash with nothing", () => {
  assert.equal(isGeoDrawer({ drawGeo: () => {}, forgetGeo: () => {} }), true);
  for (const views of [null, {}, { drawGeo: () => {} }, { forgetGeo: () => {} }, { drawGeo: "x", forgetGeo: () => {} }, { drawRoomTwin: () => {}, forgetRoomTwin: () => {} }]) assert.equal(isGeoDrawer(views), false);
  assert.ok(isViewsName("wall-geo-view"));
  assert.ok(detailPages.includes("map"), "the wall asks for the page's details while it's open");
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /^fullPages\.push\("geo-shown"\);$/m, "a full page, so nothing behind it is pointable");
  const body = wall.slice(wall.indexOf("function showGeo("), wall.indexOf("function showDevices("));
  assert.match(body, /open\?\.page\.id === "map" \? readGeoPage\(detailsShown\(detail, "map", Date\.now\(\)\)\) : null/);
  assert.match(body, /const views = preactPages\.viewsFor\("wall-geo-view"\);/);
  assert.match(body, /if \(drawer === null\) return true;\n  const key = JSON\.stringify\(view\);/);
  assert.match(body, /if \(box\.dataset\.shown !== undefined && isGeoDrawer\(loaded\)\) loaded\.forgetGeo\(byId\("geo-body"\)\);\n    delete box\.dataset\.shown;\n    return false;/, "the map and its WebGL context go as soon as the page shuts");
  assert.match(wall, /\|\| roomShown \|\| geoShown \|\| builtShown/, "the main page's card stays shut under it");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-geo\.css">/);
  assert.match(html, /<section id="geo-page" class="geo-page" aria-label="The map" hidden>/);
  const css = readFileSync(new URL("./wall-geo.css", import.meta.url), "utf8");
  const mine = new Set([...css.matchAll(/\.(geo-[a-z-]+)/g)].map((found) => found[1]));
  assert.ok(mine.size >= 10);
  const others = readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".css") && name !== "wall-geo.css").map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  for (const name of mine) assert.ok(!others.includes(`.${name}`), `${name} is used elsewhere`);
  assert.match(css, /body\.captioned \.geo-veil \{\n  opacity: 1;\n\}/, "the bottom of the map darkens while Jarvis's caption shows");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

test("the map's file and only it is git-ignored, and the backup leaves it out, since it can be made again", () => {
  const ignored = readFileSync(new URL("../.gitignore", import.meta.url), "utf8").split("\n");
  assert.ok(ignored.includes("hub/map/tiles/"));
  const backup = readFileSync(new URL("../host/backup.sh", import.meta.url), "utf8");
  assert.match(backup, /^skipped=\(.*--exclude "\$docker_dir\/hub\/map\/tiles".*\)$/m);
  assert.deepEqual([...backup.matchAll(/^ *restic backup .*$/gm)].map(([line]) => line.includes('"${skipped[@]}"')), [true, true], "the dry run and the real run both leave it out");
  assert.ok(existsSync(new URL("./map/fonts/OFL.txt", import.meta.url)));
});

test("a town the map would name beside a pin that already has its name isn't named again, and the same name elsewhere still is", async () => {
  const drawn = shapesToFeatures([{ kind: "pin", at: [-1.5, 53.8], label: "Stonebridge" }, { kind: "pin", at: [-2.2, 53.5], label: "Millbank Parkway" }, { kind: "pin", at: [-1.5, 53.8], label: "08:21" }, { kind: "pin", at: [-1.9, 53.7] }]).collection;
  const filter = placesFilter([drawn]);
  const style = mapStyle(origin);
  const places = /** @type {any} */ (style.layers.find((layer) => layer.id === "places"));
  assert.deepEqual(places.filter, placesFilter([]), "with nothing drawn every town is named");
  assert.deepEqual(validateStyleMin({ ...style, layers: style.layers.map((layer) => (layer.id === "places" ? { ...layer, filter } : layer)) }), []);
  const { featureFilter } = await import(styleSpec);
  const zoom = 10;
  const shown = (/** @type {string} */ name, /** @type {number} */ lon, /** @type {number} */ lat) => {
    const wide = 2 ** zoom;
    const x = ((lon + 180) / 360) * wide;
    const y = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * wide;
    const feature = { type: 1, properties: { kind: "locality", name }, geometry: [[{ x: Math.round((x % 1) * 8192), y: Math.round((y % 1) * 8192) }]] };
    return featureFilter(filter, "layers[0].filter").filter({ zoom }, feature, { z: zoom, x: Math.floor(x), y: Math.floor(y) });
  };
  assert.deepEqual([shown("Stonebridge", -1.52, 53.8), shown("Millbank", -2.22, 53.49), shown("Lakeside", -1.52, 53.8), shown("Stone", -1.52, 53.8)], [false, false, true, true]);
  assert.deepEqual([shown("Stonebridge", -3, 52), shown("Millbank", -1.52, 53.8)], [true, true]);
});
