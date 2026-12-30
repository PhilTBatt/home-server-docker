import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadSearches } from "../deals/searches.js";
import { dealSources, filamentDealsHook, filamentEveryMinutes, filamentFileFits, filamentSearches, filamentWantedFile, filamentWantedText, typeStock, typicalPerKg } from "./deals.js";
import type { Spool } from "./stock.js";

function spool(id: string, more: Partial<Spool> = {}): Spool {
  return { id, type: "PLA", colour: { name: "White", hex: "#FFFFFF" }, brand: null, pricePence: null, bought: null, shop: null, gramsNew: 1000, gramsLeft: 100, boxed: true, since: "2026-12-30T10:00:00.000Z", on: null, toldOut: false, added: "2026-12-30T10:00:00.000Z", uses: [], ...more };
}

test("a type is watched only when its spools together are under the low line and the hub has a guide price: what he paid per kilo, or the typical price for PLA", () => {
  assert.deepEqual(filamentSearches([spool("00000001")], 250), [{ id: "filament-pla", name: "1kg PLA filament", group: "other", switch: "off", query: "1kg PLA filament", conditions: ["new"], guidePrice: typicalPerKg.PLA, maxPrice: typicalPerKg.PLA, everyMinutes: filamentEveryMinutes, alertsPerDay: 3 }]);
  assert.deepEqual(filamentSearches([spool("00000001"), spool("00000002", { gramsLeft: 150 })], 250), [], "250 g of PLA in all is not under 250");
  assert.deepEqual(filamentSearches([spool("00000001", { pricePence: 1400 }), spool("00000002", { pricePence: 900, gramsNew: 500, gramsLeft: 0 })], 250).map((one) => [one.guidePrice, one.maxPrice]), [[16, 16]]);
  assert.deepEqual(filamentSearches([spool("00000001", { type: "PETG" })], 250), [], "no price paid and no typical price for PETG, so the hub can't say what's cheap");
  assert.deepEqual(typeStock([spool("00000001", { type: "PETG" }), spool("00000002", { type: "petg", pricePence: 2000 })], 250), [{ type: "PETG", grams: 200, spools: 2, low: true, guide: 20, guideFrom: "paid", watched: true }]);
  assert.deepEqual(typeStock([spool("00000001", { pricePence: 1 })], 250)[0].guide, null, "a silly price is no guide");
});

test("PLA and PLA+ both running low are two searches, and every type said to be watched has one", () => {
  const spools = [spool("00000001"), spool("00000002", { type: "PLA+", pricePence: 1800 }), spool("00000003", { type: "PETG +", pricePence: 1900 }), spool("00000004", { type: "ABCDEFGHIJKLMNOPQRSTU++", pricePence: 2000 })];
  assert.deepEqual(filamentSearches(spools, 250).map((one) => [one.id, one.query, one.guidePrice]), [["filament-abcdefghijklmnopqrstu-plus-plus", "1kg ABCDEFGHIJKLMNOPQRSTU++ filament", 20], ["filament-petg-plus", "1kg PETG + filament", 19], ["filament-pla", "1kg PLA filament", 16.5], ["filament-pla-plus", "1kg PLA+ filament", 18]]);
  assert.equal(typeStock(spools, 250).filter((one) => one.watched).length, 4);
  assert.ok(filamentFileFits(filamentWantedText(spools, 250)));
});

test("the file is one the deal watcher's own reader takes, every search switched off, holding only his own words and prices, and it's written even when empty", async () => {
  const dir = await mkdtemp(join(tmpdir(), "filament-deals-"));
  const notes: string[] = [];
  const hook = filamentDealsHook({ dir, lowGrams: 250, note: (event) => void notes.push(event) });
  await hook([]);
  assert.deepEqual(JSON.parse(await readFile(join(dir, filamentWantedFile), "utf8")), { searches: [] });
  assert.equal((await stat(join(dir, filamentWantedFile))).mode & 0o777, 0o600);
  await hook([]);
  assert.deepEqual(notes, ["written"], "only written when it changes");
  await hook([spool("00000001"), spool("00000002", { type: "PETG", pricePence: 2200 })]);
  const text = await readFile(join(dir, filamentWantedFile), "utf8");
  assert.equal(text, filamentWantedText([spool("00000001"), spool("00000002", { type: "PETG", pricePence: 2200 })], 250));
  assert.ok(filamentFileFits(text));
  assert.ok(JSON.parse(text).searches.every((one: { switch: string }) => one.switch === "off"));
  await writeFile(join(dir, "searches.json"), JSON.stringify({ more: [{ file: filamentWantedFile, switch: "on" }], searches: [] }));
  const on = await loadSearches(join(dir, "searches.json"), dealSources);
  assert.deepEqual(on.searches.map((one) => [one.id, one.on, one.guidePrice, one.maxPrice]), [["filament-petg", true, 2200, 2200], ["filament-pla", true, 1650, 1650]]);
  await writeFile(join(dir, "searches.json"), JSON.stringify({ more: [filamentWantedFile], searches: [] }));
  assert.deepEqual((await loadSearches(join(dir, "searches.json"), dealSources)).searches.map((one) => one.on), [false, false]);
  await hook([spool("00000001", { gramsLeft: 900 })]);
  assert.deepEqual(JSON.parse(await readFile(join(dir, filamentWantedFile), "utf8")), { searches: [] }, "not low any more, so nothing is watched");
  assert.equal(filamentFileFits(JSON.stringify({ searches: [{ id: "BAD" }] })), false);
});

test("a write that fails is noted and never thrown, so a missing deals folder can't stop the stock", async () => {
  const notes: string[] = [];
  await filamentDealsHook({ dir: "/nowhere/at/all", lowGrams: 250, note: (event) => void notes.push(event) })([spool("00000001")]);
  assert.deepEqual(notes, ["not written"]);
});
