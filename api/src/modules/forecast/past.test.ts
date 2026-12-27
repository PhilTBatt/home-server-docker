import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createPastWeather, mightBeIcy, pastFile, rainWas, readPast, wasWords, withPast, type PastHour } from "./past.js";
import type { ForecastHour } from "./types.js";

const now = (change: Partial<ForecastHour> = {}): ForecastHour => ({ at: "2026-12-22T12:00:00.000Z", temp: 6, feels: 4, rainChance: 10, rainMm: 0, sky: "cloudy", windMph: 5, gustMph: 9, day: true, ...change });
const hour = (time: string, change: Partial<PastHour> = {}): PastHour => ({ at: `2026-12-22T${time}:00.000Z`, temp: 6, sky: "cloudy", rainMm: 0, ...change });

test("each hour keeps its last temperature and stays wet once it has rained, and only today and yesterday are kept", () => {
  const at = Date.parse("2026-12-22T12:40:00Z");
  const old = { ...hour("12:00"), at: "2026-12-20T23:00:00.000Z" };
  const first = withPast([old], now({ sky: "rain", rainMm: 1 }), at - 30 * 60_000);
  const second = withPast(first, now({ temp: 5 }), at);
  assert.deepEqual(second, [{ at: "2026-12-22T12:00:00.000Z", temp: 5, sky: "rain", rainMm: 1 }]);
});

test("the hours survive a restart in a private file, and a damaged one is moved aside", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "past-"));
  const at = Date.parse("2026-12-22T12:10:00Z");
  const past = createPastWeather(folder);
  await past.note(now(), at);
  assert.equal((await stat(join(folder, pastFile))).mode & 0o777, 0o600);
  const again = createPastWeather(folder);
  await again.load();
  assert.deepEqual(again.read(at), past.read(at));
  await writeFile(join(folder, pastFile), "{\"hours\":[{\"at\":\"never\"}]}");
  const damaged = createPastWeather(folder);
  await damaged.load();
  assert.deepEqual(damaged.read(at), []);
  assert.deepEqual((await readdir(folder)).sort(), [`${pastFile}.bad`]);
  assert.equal(readPast(JSON.parse(await readFile(join(folder, `${pastFile}.bad`), "utf8"))), null);
});

test("what the weather was is said from the hours it saw, and nothing when it saw none", () => {
  const hours = [hour("11:00", { sky: "rain" }), hour("12:00"), hour("13:00", { temp: 7 })];
  const from = new Date("2026-12-22T12:20:00Z");
  const to = new Date("2026-12-22T13:25:00Z");
  assert.equal(wasWords(hours, from, to), "dry, 7\u00b0");
  assert.equal(rainWas(hours, from, to), "missed it");
  assert.equal(rainWas([hour("12:00"), hour("13:00")], from, to), null);
  assert.equal(rainWas([hour("12:00", { sky: "showers" })], from, to), "caught you");
  assert.equal(rainWas([hour("11:00", { sky: "rain" }), hour("12:00")], from, to), null);
  assert.equal(wasWords([], from, to), null);
  assert.equal(wasWords([hour("12:00")], from, to), "6\u00b0", "an hour nobody saw isn't dry");
  assert.equal(wasWords([hour("12:00", { sky: "unknown", rainMm: null }), hour("13:00")], from, to), "6\u00b0");
  assert.equal(wasWords([hour("13:00", { sky: "rain" })], from, to), "wet, 6\u00b0");
});

test("a path might be icy only when it's two degrees or less and it has been wet in the last twelve hours", () => {
  const at = new Date("2026-12-22T18:40:00Z");
  const cold = [now({ at: "2026-12-22T18:00:00.000Z", temp: 2 })];
  assert.equal(mightBeIcy([hour("09:00", { sky: "rain" })], cold, at), true);
  assert.equal(mightBeIcy([hour("05:00", { sky: "rain" })], cold, at), false);
  assert.equal(mightBeIcy([hour("09:00", { sky: "rain" })], [now({ at: "2026-12-22T18:00:00.000Z", temp: 3 })], at), false);
  assert.equal(mightBeIcy([hour("09:00")], cold, at), false);
  assert.equal(mightBeIcy([hour("09:00", { sky: "rain" })], [], at), false);
});
