import assert from "node:assert/strict";
import { test } from "node:test";
import { metofficeDaytime, metofficeSkies, metofficeSky, skyWords, wmoSkies, wmoSky } from "./sky.js";

test("every WMO code in Open-Meteo's table has a sky, in the contract's groups", () => {
  const documented = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 97, 99];
  assert.deepEqual(Object.keys(wmoSkies).map(Number).sort((a, b) => a - b), documented);
  assert.deepEqual(documented.map(wmoSky), ["clear", "clear", "partly", "cloudy", "fog", "fog", "drizzle", "drizzle", "drizzle", "drizzle", "drizzle", "rain", "rain", "heavy-rain", "rain", "heavy-rain", "snow", "snow", "snow", "snow", "showers", "showers", "showers", "snow", "snow", "thunder", "thunder", "thunder", "thunder"]);
  for (const odd of [4, 50, 100, -1, 1.5, "3", null, undefined]) assert.equal(wmoSky(odd), "unknown");
});

test("every Met Office significant weather code from -1 to 30 but 4 has a sky, and day or night where the code says", () => {
  const codes = Array.from({ length: 32 }, (_, index) => index - 1).filter((code) => code !== 4);
  assert.deepEqual(Object.keys(metofficeSkies).map(Number).sort((a, b) => a - b), codes);
  assert.deepEqual([-1, 0, 1, 5, 7, 9, 11, 12, 15, 18, 21, 24, 30].map(metofficeSky), ["drizzle", "clear", "clear", "fog", "cloudy", "showers", "drizzle", "rain", "heavy-rain", "sleet", "hail", "snow", "thunder"]);
  for (const odd of [4, 31, -2, "7", null]) assert.equal(metofficeSky(odd), "unknown");
  assert.deepEqual([0, 1, 2, 3, 7, 28, 29, "1"].map(metofficeDaytime), [false, true, false, true, null, false, true, null]);
});

test("every sky has plain words", () => {
  for (const words of Object.values(skyWords)) assert.match(words, /^[a-z ]{3,20}$/);
});
