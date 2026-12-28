// @ts-check
import { marksHead, readGeoMarks } from "./wall-geo-marks.js";

export const mapTilesPath = "/map/tiles/uk.pmtiles";
export const mapFontsPath = "/map/fonts/{fontstack}/{range}.pbf";
export const mapFont = "Noto Sans Medium";
export const mapFontRanges = ["0-255", "256-511", "8192-8447"];
export const mapWorkerFile = "maplibre-gl-worker.mjs";
export const mapCssFile = "maplibre-gl.css";
export const mapSource = "base";
export const mapAttribution = "\u00a9 OpenStreetMap contributors \u00b7 Protomaps";
export const mapTones = { accent: "#5fd4f4", mint: "#5ee3b0", warm: "#ff9f5a", blue: "#8fa8ff", yellow: "#f5d547", soft: "#c9d4e0" };
export const mapToneNames = /** @type {MapTone[]} */ (Object.keys(mapTones));
export const mapGround = { sea: "#000000", land: "#04080d", urban: "#0a1824" };
export const shapesMost = 400;
export const pointsMost = 2000;
export const labelMost = 40;
export const overlayNameRule = /^[a-z][a-z0-9-]{0,23}$/;
export const overlaysMost = 8;
export const fadeLeast = 0.1;
export const sameNameMetres = 8000;
export const mapMaxZoom = 16;
export const mapMarksNote = "Nothing outside sees what the map shows.";
export const mapNote = "OpenStreetMap through Protomaps, served from the hub's own file. Nothing outside sees what the map shows.";
export const mapStatusWords = {
  loading: "Opening the map",
  drawn: "",
  "no-file": "There's no map file yet. It goes in hub/map/tiles/uk.pmtiles: see The map in the README.",
  "no-webgl": "This screen can't draw the map: it needs WebGL.",
  failed: "The map didn't open. The browser's console says why.",
};

const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g;

/**
 * @typedef {"accent" | "mint" | "warm" | "blue" | "yellow" | "soft"} MapTone
 * @typedef {[number, number]} LngLat
 * @typedef {{ kind: "pin", at: LngLat, label?: string, tone?: MapTone, fade?: number }} MapPin
 * @typedef {{ kind: "line", path: LngLat[], label?: string, tone?: MapTone, fade?: number }} MapLine
 * @typedef {{ kind: "area", ring: LngLat[], label?: string, tone?: MapTone, fade?: number }} MapArea
 * @typedef {{ kind: "label", at: LngLat, label: string, tone?: MapTone }} MapLabel
 * @typedef {MapPin | MapLabel | MapLine | MapArea} MapShape
 * @typedef {[LngLat, LngLat]} MapBounds
 * @typedef {number | { top: number, bottom: number, left: number, right: number }} MapRoom
 * @typedef {{ type: "Feature", geometry: { type: "Point", coordinates: LngLat } | { type: "LineString", coordinates: LngLat[] } | { type: "Polygon", coordinates: LngLat[][] }, properties: { kind: "pin" | "label" | "line" | "area", label: string, tone: MapTone, fade?: number } }} ShapeFeature
 * @typedef {{ type: "FeatureCollection", features: ShapeFeature[] }} ShapeCollection
 * @typedef {"loading" | "drawn" | "no-file" | "no-webgl" | "failed"} MapStatus
 * @typedef {{ kind: "map", marks?: import("./wall-geo-marks.js").GeoMarks | null }} GeoPage
 * @typedef {{ title: string, note: string, attribution: string, marks?: import("./wall-geo-marks.js").GeoMarks | null }} GeoPageView
 * @typedef {{ minLon: number, minLat: number, maxLon: number, maxLat: number }} FileEdges
 * @typedef {Record<string, unknown>} StyleLayer
 * @typedef {{ version: 8, name: string, glyphs: string, sources: Record<string, { type: "vector", url: string, attribution: string }>, layers: StyleLayer[] }} MapStyle
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is LngLat}
 */
export function isLngLat(value) {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === "number" && typeof value[1] === "number" && Number.isFinite(value[0]) && Number.isFinite(value[1]) && value[0] >= -180 && value[0] <= 180 && value[1] >= -85 && value[1] <= 85;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function cleanLabel(value) {
  if (typeof value !== "string") return "";
  return [...value.replace(hidden, "").trim()].slice(0, labelMost).join("");
}

/**
 * @param {unknown} value
 * @returns {MapTone}
 */
function toneOf(value) {
  return typeof value === "string" && mapToneNames.includes(/** @type {MapTone} */ (value)) ? /** @type {MapTone} */ (value) : "accent";
}

/**
 * @param {unknown} value
 * @returns {{ fade?: number }}
 */
function fadeOf(value) {
  return typeof value === "number" && Number.isFinite(value) && value < 1 ? { fade: Math.max(fadeLeast, value) } : {};
}

/**
 * @param {unknown} value
 * @param {number} least
 * @returns {LngLat[] | null}
 */
function pathOf(value, least) {
  if (!Array.isArray(value) || value.length < least || value.length > pointsMost || !value.every(isLngLat)) return null;
  return value.map((point) => /** @type {LngLat} */ ([point[0], point[1]]));
}

/**
 * @param {unknown} shape
 * @returns {ShapeFeature | null}
 */
export function shapeFeature(shape) {
  if (!isObject(shape)) return null;
  const properties = { kind: /** @type {"pin" | "label" | "line" | "area"} */ ("pin"), label: cleanLabel(shape.label), tone: toneOf(shape.tone), ...fadeOf(shape.fade) };
  if (shape.kind === "pin") {
    if (!isLngLat(shape.at)) return null;
    return { type: "Feature", geometry: { type: "Point", coordinates: [shape.at[0], shape.at[1]] }, properties };
  }
  if (shape.kind === "label") {
    if (!isLngLat(shape.at) || properties.label === "") return null;
    return { type: "Feature", geometry: { type: "Point", coordinates: [shape.at[0], shape.at[1]] }, properties: { ...properties, kind: "label" } };
  }
  if (shape.kind === "line") {
    const path = pathOf(shape.path, 2);
    if (path === null) return null;
    return { type: "Feature", geometry: { type: "LineString", coordinates: path }, properties: { ...properties, kind: "line" } };
  }
  if (shape.kind === "area") {
    const ring = pathOf(shape.ring, 3);
    if (ring === null) return null;
    const first = ring[0];
    const last = ring[ring.length - 1];
    const closed = first[0] === last[0] && first[1] === last[1] ? ring : [...ring, first];
    if (closed.length < 4) return null;
    return { type: "Feature", geometry: { type: "Polygon", coordinates: [closed] }, properties: { ...properties, kind: "area" } };
  }
  return null;
}

/**
 * @param {unknown} shapes
 * @returns {{ collection: ShapeCollection, dropped: number }}
 */
export function shapesToFeatures(shapes) {
  const list = Array.isArray(shapes) ? shapes : [];
  const features = list.slice(0, shapesMost).map(shapeFeature);
  const kept = /** @type {ShapeFeature[]} */ (features.filter((one) => one !== null));
  return { collection: { type: "FeatureCollection", features: kept }, dropped: list.length - kept.length };
}

/**
 * @param {ShapeCollection} collection
 * @returns {MapBounds | null}
 */
export function featuresBounds(collection) {
  /** @type {LngLat[]} */
  const points = collection.features.flatMap((one) => (one.geometry.type === "Point" ? [one.geometry.coordinates] : one.geometry.type === "LineString" ? one.geometry.coordinates : one.geometry.coordinates[0]));
  if (points.length === 0) return null;
  const lons = points.map((point) => point[0]);
  const lats = points.map((point) => point[1]);
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ];
}

/**
 * @param {unknown} header
 * @returns {MapBounds | null}
 */
export function fileBounds(header) {
  if (!isObject(header)) return null;
  const south = [header.minLon, header.minLat];
  const north = [header.maxLon, header.maxLat];
  if (!isLngLat(south) || !isLngLat(north) || south[0] >= north[0] || south[1] >= north[1]) return null;
  return [south, north];
}

/**
 * @param {string} name
 * @returns {boolean}
 */
export function isOverlayName(name) {
  return overlayNameRule.test(name);
}

/**
 * @param {string} origin
 * @returns {string | null}
 */
export function ownOrigin(origin) {
  try {
    const url = new URL(origin);
    return (url.protocol === "https:" || url.protocol === "http:") && url.origin === origin ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * @param {readonly unknown[]} stops
 * @returns {unknown[]}
 */
function byZoom(...stops) {
  return ["interpolate", ["linear"], ["zoom"], ...stops];
}

const name = ["coalesce", ["get", "name:en"], ["get", "name"]];
const font = [mapFont];

const locality = ["==", ["get", "kind"], "locality"];

/**
 * @param {readonly ShapeCollection[]} drawn
 * @returns {unknown[]}
 */
export function placesFilter(drawn) {
  const named = drawn.flatMap((one) => one.features).filter((one) => one.geometry.type === "Point" && /\p{L}/u.test(one.properties.label));
  if (named.length === 0) return locality;
  return ["all", locality, ["!", ["any", ...named.map((one) => ["all", ["<", ["distance", one.geometry], sameNameMetres], ["==", ["index-of", ["concat", name, " "], `${one.properties.label} `], 0]])]]];
}

/**
 * @returns {StyleLayer[]}
 */
function baseLayers() {
  const s = mapSource;
  return [
    { id: "ground", type: "background", paint: { "background-color": mapGround.sea } },
    { id: "earth", type: "fill", source: s, "source-layer": "earth", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": mapGround.land } },
    { id: "urban-far", type: "fill", source: s, "source-layer": "landcover", filter: ["==", ["get", "kind"], "urban_area"], paint: { "fill-color": mapGround.urban, "fill-opacity": byZoom(4, 0.9, 8, 0) } },
    { id: "urban-near", type: "fill", source: s, "source-layer": "landuse", minzoom: 7, filter: ["in", ["get", "kind"], ["literal", ["residential", "commercial", "industrial", "retail"]]], paint: { "fill-color": mapGround.urban, "fill-opacity": byZoom(7, 0, 9, 0.7) } },
    { id: "water", type: "fill", source: s, "source-layer": "water", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": mapGround.sea } },
    { id: "rivers", type: "line", source: s, "source-layer": "water", minzoom: 8, filter: ["all", ["==", ["geometry-type"], "LineString"], ["==", ["get", "kind"], "river"]], paint: { "line-color": mapTones.blue, "line-opacity": 0.35, "line-width": byZoom(8, 0.5, 14, 1.5) } },
    { id: "coast-glow", type: "line", source: s, "source-layer": "earth", paint: { "line-color": mapTones.accent, "line-opacity": 0.22, "line-width": byZoom(3, 4, 10, 10), "line-blur": byZoom(3, 4, 10, 8) } },
    { id: "coast", type: "line", source: s, "source-layer": "earth", paint: { "line-color": mapTones.accent, "line-opacity": 0.8, "line-width": byZoom(3, 0.6, 10, 1.2) } },
    { id: "buildings", type: "fill", source: s, "source-layer": "buildings", minzoom: 13, paint: { "fill-color": "#0d1a26", "fill-opacity": 0.8 } },
    { id: "roads-minor", type: "line", source: s, "source-layer": "roads", minzoom: 11, filter: ["in", ["get", "kind"], ["literal", ["minor_road", "other"]]], paint: { "line-color": mapTones.soft, "line-opacity": 0.16, "line-width": byZoom(11, 0.4, 16, 2) } },
    { id: "roads-major", type: "line", source: s, "source-layer": "roads", minzoom: 7, filter: ["==", ["get", "kind"], "major_road"], paint: { "line-color": mapTones.soft, "line-opacity": byZoom(7, 0.18, 12, 0.35), "line-width": byZoom(7, 0.4, 16, 3) } },
    { id: "roads-motorway-glow", type: "line", source: s, "source-layer": "roads", minzoom: 6, filter: ["==", ["get", "kind"], "highway"], paint: { "line-color": mapTones.blue, "line-opacity": 0.2, "line-width": byZoom(6, 3, 14, 8), "line-blur": byZoom(6, 3, 14, 6) } },
    { id: "roads-motorway", type: "line", source: s, "source-layer": "roads", minzoom: 4, filter: ["==", ["get", "kind"], "highway"], paint: { "line-color": mapTones.blue, "line-opacity": byZoom(4, 0.45, 9, 0.8), "line-width": byZoom(4, 0.6, 14, 2) } },
    { id: "rail-glow", type: "line", source: s, "source-layer": "roads", minzoom: 8, filter: ["==", ["get", "kind"], "rail"], paint: { "line-color": mapTones.mint, "line-opacity": 0.18, "line-width": byZoom(8, 3, 14, 7), "line-blur": byZoom(8, 3, 14, 5) } },
    { id: "rail", type: "line", source: s, "source-layer": "roads", minzoom: 5, filter: ["==", ["get", "kind"], "rail"], paint: { "line-color": mapTones.mint, "line-opacity": byZoom(5, 0.4, 10, 0.7), "line-width": byZoom(5, 0.6, 14, 1.4) } },
    { id: "borders-region", type: "line", source: s, "source-layer": "boundaries", filter: [">", ["get", "kind_detail"], 2], paint: { "line-color": mapTones.soft, "line-opacity": 0.28, "line-width": 0.7, "line-dasharray": [3, 3] } },
    { id: "borders-country", type: "line", source: s, "source-layer": "boundaries", filter: ["<=", ["get", "kind_detail"], 2], paint: { "line-color": mapTones.soft, "line-opacity": 0.55, "line-width": 1, "line-dasharray": [4, 2] } },
    { id: "sea-names", type: "symbol", source: s, "source-layer": "water", filter: ["in", ["get", "kind"], ["literal", ["sea", "ocean", "bay", "strait"]]], layout: { "text-field": name, "text-font": font, "text-size": 14, "text-transform": "uppercase", "text-letter-spacing": 0.3, "text-max-width": 8 }, paint: { "text-color": mapTones.blue, "text-opacity": 0.55 } },
    { id: "areas", type: "symbol", source: s, "source-layer": "places", minzoom: 10, filter: ["in", ["get", "kind"], ["literal", ["neighbourhood", "macrohood"]]], layout: { "text-field": name, "text-font": font, "text-size": byZoom(10, 14, 14, 17), "text-transform": "uppercase", "text-letter-spacing": 0.12, "text-max-width": 8 }, paint: { "text-color": mapTones.soft, "text-opacity": 0.75, "text-halo-color": "#000000", "text-halo-width": 2 } },
    { id: "regions", type: "symbol", source: s, "source-layer": "places", maxzoom: 8, filter: ["==", ["get", "kind"], "region"], layout: { "text-field": name, "text-font": font, "text-size": byZoom(4, 14, 7, 17), "text-transform": "uppercase", "text-letter-spacing": 0.25, "text-max-width": 9 }, paint: { "text-color": mapTones.soft, "text-opacity": 0.5, "text-halo-color": "#000000", "text-halo-width": 2 } },
    { id: "city-glow", type: "circle", source: s, "source-layer": "places", maxzoom: 11, filter: ["all", ["==", ["get", "kind"], "locality"], [">=", ["get", "population_rank"], 10]], paint: { "circle-color": mapTones.accent, "circle-opacity": 0.35, "circle-blur": 1, "circle-radius": ["case", [">=", ["get", "population_rank"], 13], 10, 6] } },
    { id: "city-dot", type: "circle", source: s, "source-layer": "places", maxzoom: 11, filter: ["all", ["==", ["get", "kind"], "locality"], [">=", ["get", "population_rank"], 10]], paint: { "circle-color": mapTones.accent, "circle-radius": ["case", [">=", ["get", "population_rank"], 13], 3, 2] } },
    {
      id: "places",
      type: "symbol",
      source: s,
      "source-layer": "places",
      filter: locality,
      layout: {
        "text-field": name,
        "text-font": font,
        "text-size": ["step", ["get", "population_rank"], 14, 11, 17, 13, 22],
        "symbol-sort-key": ["-", 20, ["get", "population_rank"]],
        "text-variable-anchor": ["left", "right", "top", "bottom"],
        "text-radial-offset": 0.7,
        "text-justify": "auto",
        "text-max-width": 9,
        "text-padding": 6,
      },
      paint: { "text-color": "#e4ecf5", "text-halo-color": "#000000", "text-halo-width": 2.5, "text-halo-blur": 1 },
    },
    { id: "countries", type: "symbol", source: s, "source-layer": "places", maxzoom: 7, filter: ["==", ["get", "kind"], "country"], layout: { "text-field": name, "text-font": font, "text-size": byZoom(3, 18, 6, 26), "text-transform": "uppercase", "text-letter-spacing": 0.35, "text-max-width": 10 }, paint: { "text-color": mapTones.soft, "text-opacity": 0.6, "text-halo-color": "#000000", "text-halo-width": 2 } },
  ];
}

/**
 * @param {string} origin
 * @returns {MapStyle}
 */
export function mapStyle(origin) {
  const own = ownOrigin(origin);
  if (own === null) throw new Error("the map's style needs the hub's own origin");
  return {
    version: 8,
    name: "Home Hub dark",
    glyphs: `${own}${mapFontsPath}`,
    sources: { [mapSource]: { type: "vector", url: `pmtiles://${own}${mapTilesPath}`, attribution: mapAttribution } },
    layers: baseLayers(),
  };
}

/**
 * @param {string} overlay
 * @returns {string}
 */
export function overlaySource(overlay) {
  return `shapes-${overlay}`;
}

/**
 * @param {string} overlay
 * @returns {StyleLayer[]}
 */
export function overlayLayers(overlay) {
  if (!isOverlayName(overlay)) throw new Error("an overlay's name is a to z, 0 to 9 and dashes, up to 24 long");
  const source = overlaySource(overlay);
  const colour = ["match", ["get", "tone"], ...mapToneNames.flatMap((tone) => [tone, mapTones[tone]]), mapTones.accent];
  const id = (/** @type {string} */ part) => `${source}-${part}`;
  const area = ["==", ["get", "kind"], "area"];
  const line = ["==", ["get", "kind"], "line"];
  const pin = ["==", ["get", "kind"], "pin"];
  const fade = ["coalesce", ["get", "fade"], 1];
  const times = (/** @type {number} */ most) => ["*", most, fade];
  return [
    { id: id("area"), type: "fill", source, filter: area, paint: { "fill-color": colour, "fill-opacity": times(0.12) } },
    { id: id("area-edge"), type: "line", source, filter: area, paint: { "line-color": colour, "line-opacity": times(0.8), "line-width": 1.2 } },
    { id: id("line-glow"), type: "line", source, filter: line, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": colour, "line-opacity": times(0.3), "line-width": 10, "line-blur": 8 } },
    { id: id("line"), type: "line", source, filter: line, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": colour, "line-opacity": fade, "line-width": 2.5 } },
    { id: id("pin-glow"), type: "circle", source, filter: pin, paint: { "circle-color": colour, "circle-opacity": times(0.4), "circle-radius": 16, "circle-blur": 1 } },
    { id: id("pin"), type: "circle", source, filter: pin, paint: { "circle-color": colour, "circle-opacity": fade, "circle-stroke-opacity": fade, "circle-radius": 5, "circle-stroke-color": "#000000", "circle-stroke-width": 2 } },
    { id: id("text"), type: "symbol", source, filter: ["==", ["get", "kind"], "label"], layout: { "text-field": ["get", "label"], "text-font": font, "text-size": 20, "text-anchor": "center", "text-max-width": 12, "text-letter-spacing": 0.04 }, paint: { "text-color": colour, "text-halo-color": "#000000", "text-halo-width": 3 } },
    { id: id("label"), type: "symbol", source, filter: ["all", ["!=", ["get", "label"], ""], ["!=", ["get", "kind"], "label"]], layout: { "text-field": ["get", "label"], "text-font": font, "text-size": 18, "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 1.1, "text-max-width": 12, "symbol-placement": "point" }, paint: { "text-color": colour, "text-opacity": fade, "text-halo-color": "#000000", "text-halo-width": 2.5 } },
  ];
}

/**
 * @param {unknown} value
 * @returns {GeoPage | null}
 */
export function readGeoPage(value) {
  if (!isObject(value) || value.kind !== "map") return null;
  return "marks" in value ? { kind: "map", marks: readGeoMarks(value.marks) } : { kind: "map" };
}

/**
 * @param {GeoPage} page
 * @returns {GeoPageView}
 */
export function geoPageView(page) {
  const view = { title: page.kind === "map" ? "The map" : "", note: mapNote, attribution: mapAttribution };
  if (page.marks === undefined) return view;
  const head = marksHead(page.marks);
  return { ...view, note: head === null ? mapNote : `${head.note}. ${mapMarksNote}`, marks: page.marks };
}

/**
 * @param {MapStatus} status
 * @returns {string}
 */
export function geoStatusLine(status) {
  return mapStatusWords[status] ?? mapStatusWords.failed;
}
