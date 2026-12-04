// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { marksByWords, marksHead, marksKey, marksMost, marksOverlay, placeMarks, readGeoMarks } from "./wall-geo-marks.js";
import { detailEvery, phoneEveryMs } from "./wall-cards.js";
import { geoPageView, mapMarksNote, mapNote, overlayLayers, readGeoPage, shapeFeature } from "./wall-geo.js";

const pin = { kind: "pin", at: [-2.1, 52.6], label: "Made-up Town" };
const marks = { by: "claude", title: "Trip", seq: 3, shapes: [pin, { kind: "label", at: [-1.4, 53.9], label: "North" }], held: 0 };

test("a label is a shape of its own: text at a point, with no dot, and never empty", () => {
  assert.deepEqual(shapeFeature({ kind: "label", at: [-2.1, 52.6], label: "Made-up Town", tone: "soft" }), { type: "Feature", geometry: { type: "Point", coordinates: [-2.1, 52.6] }, properties: { kind: "label", label: "Made-up Town", tone: "soft" } });
  for (const bad of [{ kind: "label", at: [-2.1, 52.6] }, { kind: "label", at: [-2.1, 52.6], label: "   " }, { kind: "label", at: [200, 0], label: "x" }]) assert.equal(shapeFeature(bad), null, JSON.stringify(bad));
  const layers = overlayLayers("marks");
  const text = layers.find((layer) => layer.id === "shapes-marks-text");
  assert.deepEqual(text?.filter, ["==", ["get", "kind"], "label"]);
  for (const layer of layers.filter((one) => one.type === "circle")) assert.deepEqual(layer.filter, ["==", ["get", "kind"], "pin"], "labels get no dot");
  assert.deepEqual(layers.find((layer) => layer.id === "shapes-marks-label")?.filter, ["all", ["!=", ["get", "label"], ""], ["!=", ["get", "kind"], "label"]], "and aren't drawn twice");
});

test("the page reads marks strictly: who put them up, a title, a sequence number and good shapes only, at most twenty", () => {
  assert.deepEqual(readGeoMarks(marks), marks);
  assert.deepEqual(readGeoMarks({ ...marks, title: null }), { ...marks, title: "" });
  for (const bad of [null, [], { ...marks, by: "someone" }, { ...marks, seq: "3" }, { ...marks, seq: 1.5 }, { ...marks, shapes: "x" }]) assert.equal(readGeoMarks(bad), null, JSON.stringify(bad));
  assert.deepEqual(readGeoMarks({ ...marks, shapes: [pin, { kind: "pin", at: [0, 99] }, { kind: "blob" }] })?.shapes, [pin]);
  assert.equal(readGeoMarks({ ...marks, shapes: Array.from({ length: 30 }, () => pin) })?.shapes.length, marksMost);
  assert.equal(readGeoMarks({ ...marks, held: -2 })?.held, 0);
  assert.deepEqual(readGeoPage({ kind: "map" }), { kind: "map" }, "without marks switched on the page reads as before");
  assert.deepEqual(readGeoPage({ kind: "map", marks: null }), { kind: "map", marks: null });
  assert.deepEqual(readGeoPage({ kind: "map", marks }), { kind: "map", marks });
});

test("the page's head says who put the marks up and how many, and when guests are here, how many of Phil's places it kept off", () => {
  assert.deepEqual(marksByWords, { jarvis: "Jarvis", claude: "Claude Code" });
  assert.equal(marksHead(null), null);
  assert.deepEqual(marksHead(readGeoMarks(marks)), { by: "Claude Code", title: "Trip", note: "2 marks from Claude Code" });
  assert.deepEqual(marksHead(readGeoMarks({ ...marks, by: "jarvis", title: "", shapes: [pin], held: 1 })), { by: "Jarvis", title: "The map", note: "1 mark from Jarvis · 1 mark with your places kept off while guests are here" });
  assert.equal(marksHead(readGeoMarks({ ...marks, shapes: [], held: 2 }))?.note, "Nothing to show from Claude Code · 2 marks with your places kept off while guests are here");
  assert.equal(geoPageView({ kind: "map" }).note, mapNote);
  assert.equal("marks" in geoPageView({ kind: "map" }), false);
  assert.equal(geoPageView({ kind: "map", marks: null }).note, mapNote);
  assert.equal(geoPageView({ kind: "map", marks: readGeoMarks(marks) }).note, `2 marks from Claude Code. ${mapMarksNote}`);
});

test("marks go on their own overlay and the view fits them; the same marks aren't drawn twice; new marks, guest mode's fewer marks, or none redraw", () => {
  /** @type {string[]} */
  const calls = [];
  const map = { show: (/** @type {string} */ name, /** @type {readonly unknown[]} */ shapes) => (calls.push(`show ${name} ${shapes.length}`), shapes.length), clear: (/** @type {string} */ name) => void calls.push(`clear ${name}`), fit: (/** @type {string} */ to) => void calls.push(`fit ${to}`) };
  const read = /** @type {import("./wall-geo-marks.js").GeoMarks} */ (readGeoMarks(marks));
  assert.equal(placeMarks(map, null, null), null);
  assert.deepEqual(calls, []);
  const drawn = placeMarks(map, read, null);
  assert.equal(drawn, marksKey(read));
  assert.deepEqual(calls.splice(0), [`show ${marksOverlay} 2`, "fit shapes"]);
  assert.equal(placeMarks(map, read, drawn), drawn);
  assert.deepEqual(calls, []);
  const guest = { ...read, shapes: [pin], held: 1 };
  const fewer = placeMarks(map, /** @type {any} */ (guest), drawn);
  assert.notEqual(fewer, drawn);
  assert.deepEqual(calls.splice(0), [`show ${marksOverlay} 1`, "fit shapes"]);
  assert.equal(placeMarks(map, { ...read, shapes: [] }, fewer), null);
  assert.deepEqual(calls.splice(0), [`clear ${marksOverlay}`, "fit file"]);
});

test("while the map is open its details are read every 3 seconds, so new marks show quickly, and the view and the wall use the marks", () => {
  assert.equal(detailEvery("map"), phoneEveryMs);
  const view = readFileSync(new URL("./src/wall-geo-view.tsx", import.meta.url), "utf8");
  assert.match(view, /held\.marks = placeMarks\(held\.map, view\.marks \?\? null, held\.marks\);/);
  assert.match(view, /one\.marks = placeMarks\(one\.map, view\.marks \?\? null, null\);/);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showGeo("), wall.indexOf("function showDevices("));
  assert.match(body, /setText\(byId\("geo-by"\), head\?\.by \?\? \(byLine\(open\.page\.by\) \|\| "On the wall"\)\);/);
  assert.match(body, /setText\(byId\("geo-title"\), head\?\.title \?\? "The map"\);/);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<span id="geo-title" class="geo-title">The map<\/span>/);
});
