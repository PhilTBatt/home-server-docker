import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createBoards } from "./boards.js";
import { sensorsStore } from "./privacy.js";
import { pressureRange, readPost } from "./reader.js";
import { createSensors, readKept, stepMs } from "./sensors.js";

const start = Date.parse("2026-12-22T10:00:00.000Z");
const at = (ms: number) => new Date(start + ms);

async function made() {
  const dir = await mkdtemp(join(tmpdir(), "pressure-"));
  const boards = createBoards({ file: join(dir, "sensor-boards.json") });
  await boards.load();
  await boards.add({ id: "room", name: "My room", role: "room" }, at(0));
  const readings = join(dir, "sensor-readings.json");
  const sensors = createSensors({ boards, file: readings });
  await sensors.load();
  return { boards, sensors, readings };
}

test("pressure is a reading like the others: hectopascals from 300 to 1100, to a tenth, and nothing outside that", () => {
  assert.deepEqual(pressureRange, [300, 1100]);
  assert.deepEqual(readPost({ v: 1, board: "room", uptime: 1, readings: { pressure: 1013.25 } })?.readings, { pressure: 1013.3 });
  for (const bad of [299, 1101, "1013", null, true, Number.NaN]) assert.equal(readPost({ v: 1, board: "room", uptime: 1, readings: { pressure: bad } }), null, String(bad));
});

test("the latest reading and the view carry the pressure, null for a board without one, and a quiet board shows none", async () => {
  const { sensors } = await made();
  sensors.take({ board: "room", uptime: 1, readings: { temp: 21, humidity: 45, pressure: 1013.2, light: 150 } }, at(0));
  assert.equal(sensors.latest("room")?.pressure, 1013.2);
  assert.equal(sensors.view(at(1000))[0].pressure, 1013.2);
  assert.equal(sensors.view(at(6 * 60_000))[0].pressure, null, "a board quiet for five minutes shows no pressure as now");
  sensors.take({ board: "room", uptime: 600, readings: { temp: 21 } }, at(10 * 60_000));
  assert.equal(sensors.latest("room")?.pressure, null);
});

test("pressure is kept as one average every quarter of an hour beside the temperature and humidity, and a step with only a pressure is kept", async () => {
  const { sensors, boards, readings } = await made();
  for (let minute = 0; minute < 30; minute++) sensors.take({ board: "room", uptime: minute * 60, readings: minute < 15 ? { temp: 20, humidity: 50, pressure: minute < 5 ? 1010 : 1013 } : { pressure: 1000.4 } }, at(minute * 60_000));
  await sensors.tick(at(30 * 60_000));
  assert.deepEqual(sensors.view(at(30 * 60_000))[0].trend, [{ at: at(0).toISOString(), temp: 20, humidity: 50, pressure: 1012 }, { at: at(stepMs).toISOString(), temp: null, humidity: null, pressure: 1000.4 }]);
  const again = createSensors({ boards, file: readings });
  await again.load();
  assert.deepEqual(again.view(at(30 * 60_000))[0].trend, sensors.view(at(30 * 60_000))[0].trend, "it comes back after a restart");
  assert.equal(again.latest("room")?.pressure, 1000.4);
});

test("a readings file from before pressure still loads, with no pressure in it, and one with a pressure out of range is refused whole", async () => {
  const { boards, readings } = await made();
  const old = { v: 1, boards: { room: { last: { board: "room", at: at(0).toISOString(), temp: 21, humidity: 45, light: 150, motion: null, open: null }, steps: [{ at: at(0).toISOString(), temp: 21, humidity: 45 }] } } };
  await writeFile(readings, JSON.stringify(old));
  const sensors = createSensors({ boards, file: readings });
  await sensors.load();
  assert.deepEqual(sensors.latest("room"), { board: "room", at: at(0).toISOString(), temp: 21, humidity: 45, light: 150, pressure: null, motion: null, open: null });
  assert.deepEqual(sensors.view(at(1000))[0].trend, [{ at: at(0).toISOString(), temp: 21, humidity: 45, pressure: null }]);
  sensors.take({ board: "room", uptime: 1, readings: { pressure: 990 } }, at(20 * 60_000));
  await sensors.tick(at(31 * 60_000));
  assert.ok((await readFile(readings, "utf8")).includes('"pressure":990'));
  const bad = structuredClone(old) as { boards: { room: { last: Record<string, unknown>; steps: Record<string, unknown>[] } } };
  bad.boards.room.last.pressure = 5000;
  assert.equal(readKept(JSON.stringify(bad)), null);
  bad.boards.room.last.pressure = 1000;
  bad.boards.room.steps[0].pressure = "high";
  assert.equal(readKept(JSON.stringify(bad)), null);
  bad.boards.room.steps[0].pressure = 1000;
  bad.boards.room.steps[0].extra = 1;
  assert.equal(readKept(JSON.stringify(bad)), null);
});

test("the privacy page says the store holds pressure, in few enough words", async () => {
  const { boards, sensors } = await made();
  const store = sensorsStore({ boards, sensors });
  assert.ok(store.holds.includes("pressure") && store.holds.length <= 240);
});
