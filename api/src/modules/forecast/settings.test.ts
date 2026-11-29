import assert from "node:assert/strict";
import { test } from "node:test";
import { coordinateText, readCoordinate, sourcesOf, validMetofficeKey } from "./settings.js";

test("coordinates are rounded to 2 decimal places, about a kilometre, before anything is sent", () => {
  assert.deepEqual(["10.004", "10.005", "-10.006", "0", "-0.004", "90", "-180", "20.123456789"].map((text) => readCoordinate(text, 180)), [10, 10.01, -10.01, 0, 0, 90, -180, 20.12]);
  assert.ok(Object.is(readCoordinate("-0.004", 90), 0));
  for (const odd of ["", "91", "-90.01", "1e1", "0x1", " 1", "1 ", "+1", "1.", ".5", "NaN", "Infinity", "1,5", "1000"]) assert.equal(readCoordinate(odd, 90), null, odd);
  assert.deepEqual([10, 20.1, -0.001, 0].map(coordinateText), ["10.00", "20.10", "0.00", "0.00"]);
});

test("the Met Office key is 10 to 400 printable characters with no spaces", () => {
  assert.ok(validMetofficeKey("fake-metoffice-key-0123456789"));
  assert.ok(validMetofficeKey("k".repeat(400)));
  for (const odd of ["short", "k".repeat(401), "has a space here", "tab\tseparated", "caf\u00e9-key-0123456"]) assert.ok(!validMetofficeKey(odd), odd);
});

test("both means Open-Meteo first, then the Met Office", () => {
  assert.deepEqual([sourcesOf("openmeteo"), sourcesOf("metoffice"), sourcesOf("both")], [["openmeteo"], ["metoffice"], ["openmeteo", "metoffice"]]);
});
