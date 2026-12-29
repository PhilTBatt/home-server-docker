import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createBoards } from "./boards.js";
import { boxView } from "../filament/climate.js";
import { guestSensorsPage, sensorsWallPage } from "./page.js";
import { sensorsStore } from "./privacy.js";
import { createSensors, gapMs, keptMs, mostSteps, quietAfterMs, readKept, stepMs, type BoardView, type Reading } from "./sensors.js";

const start = Date.parse("2026-12-22T10:00:00.000Z");
const at = (ms: number) => new Date(start + ms);

async function made(file?: string | null) {
  const dir = await mkdtemp(join(tmpdir(), "sensors-"));
  const boards = createBoards({ file: join(dir, "sensor-boards.json") });
  await boards.load();
  for (const [id, name, role] of [["room", "My room", "room"], ["filament-box", "Filament box", "filament"], ["room-door", "Door", "door"], ["room-window", "Window", "window"]] as const) await boards.add({ id, name, role }, at(0));
  const readings = file === undefined ? join(dir, "sensor-readings.json") : file;
  const sensors = createSensors({ boards, file: readings });
  await sensors.load();
  return { dir, boards, sensors, readings };
}

test("the latest reading of each board is kept: numbers as sent, when something last moved, and since when a door has been open or shut", async () => {
  const { sensors } = await made(null);
  assert.equal(sensors.latest("room"), null);
  assert.equal(sensors.take({ board: "room", uptime: 5, readings: { temp: 21.5, humidity: 48, motion: true, light: 300 } }, at(0)), "taken");
  assert.deepEqual(sensors.latest("room"), { board: "room", at: at(0).toISOString(), temp: 21.5, humidity: 48, light: 300, pressure: null, motion: { now: true, lastAt: at(0).toISOString() }, open: null });
  sensors.take({ board: "room", uptime: 65, readings: { temp: 21.6, humidity: 47, motion: false, light: 2 } }, at(60_000));
  assert.deepEqual(sensors.latest("room")?.motion, { now: false, lastAt: at(0).toISOString() }, "still says when it last moved");
  sensors.take({ board: "room-door", uptime: 1, readings: { open: false } }, at(0));
  sensors.take({ board: "room-door", uptime: 61, readings: { open: false } }, at(60_000));
  assert.deepEqual(sensors.latest("room-door")?.open, { now: false, since: at(0).toISOString() });
  sensors.take({ board: "room-door", uptime: 70, readings: { open: true } }, at(70_000));
  sensors.take({ board: "room-door", uptime: 130, readings: { open: true } }, at(130_000));
  assert.deepEqual(sensors.latest("room-door")?.open, { now: true, since: at(70_000).toISOString() });
  assert.equal(sensors.first("door")?.board, "room-door");
  assert.equal(sensors.first("window"), null);
  assert.equal(sensors.take({ board: "garage", uptime: 1, readings: { open: true } }, at(0)), "unknown");
});

test("with two boards of one kind the first that's still talking is the one read, so a board that was replaced and never removed doesn't hide the new one", async () => {
  const { boards, sensors } = await made(null);
  await boards.add({ id: "filamentbox-1", name: "New box", role: "filament" }, at(0));
  sensors.take({ board: "filament-box", uptime: 1, readings: { humidity: 40 } }, at(0));
  sensors.take({ board: "filamentbox-1", uptime: 1, readings: { humidity: 20 } }, at(quietAfterMs));
  assert.equal(sensors.first("filament")?.board, "filament-box", "both talking: the first one added");
  sensors.take({ board: "filamentbox-1", uptime: 1, readings: { humidity: 21 } }, at(quietAfterMs + gapMs));
  assert.equal(sensors.first("filament")?.board, "filamentbox-1", "the first has gone quiet");
  sensors.take({ board: "filament-box", uptime: 1, readings: { humidity: 41 } }, at(quietAfterMs + gapMs));
  assert.equal(sensors.first("filament")?.board, "filament-box");
});

test("asked for a board that can say something, one of its kind that can't is passed over", async () => {
  const { boards, sensors } = await made(null);
  await boards.add({ id: "room-1", name: "No motion", role: "room" }, at(0));
  await boards.add({ id: "room-2", name: "Motion", role: "room" }, at(0));
  sensors.take({ board: "room-1", uptime: 1, readings: { humidity: 20 } }, at(0));
  sensors.take({ board: "room-2", uptime: 1, readings: { motion: true } }, at(0));
  assert.equal(sensors.first("room", (last) => last.motion !== null)?.board, "room-2");
});

test("a board that posts again within two seconds is dropped, one board never slows another, and a later post is taken", async () => {
  const { sensors } = await made(null);
  assert.equal(gapMs, 2000);
  assert.equal(sensors.take({ board: "room-door", uptime: 1, readings: { open: false } }, at(0)), "taken");
  assert.equal(sensors.take({ board: "room-door", uptime: 1, readings: { open: true } }, at(500)), "fast");
  assert.equal(sensors.take({ board: "room-door", uptime: 1, readings: { open: true } }, at(1999)), "fast");
  assert.equal(sensors.latest("room-door")?.open?.now, false, "a dropped post changes nothing");
  assert.equal(sensors.take({ board: "room-window", uptime: 1, readings: { open: true } }, at(500)), "taken");
  assert.equal(sensors.take({ board: "room-door", uptime: 3, readings: { open: true } }, at(2000)), "taken");
  let taken = 0;
  for (let ms = 10_000; ms < 70_000; ms += 100) if (sensors.take({ board: "room", uptime: 1, readings: { temp: 20 } }, at(ms)) === "taken") taken++;
  assert.equal(taken, 30, "a flood is cut to one post every two seconds");
});

test("a board not heard from for five minutes is quiet: when it was last heard, and never what it last said, for the phone, the wall and Jarvis alike", async () => {
  const { sensors } = await made(null);
  sensors.take({ board: "room", uptime: 1, readings: { temp: 21.5, humidity: 48 } }, at(0));
  sensors.take({ board: "room-window", uptime: 1, readings: { open: true } }, at(0));
  const fresh = sensors.view(at(quietAfterMs));
  assert.deepEqual(fresh.map((board) => [board.id, board.quiet, board.heardAt]), [["room", false, at(0).toISOString()], ["filament-box", true, null], ["room-door", true, null], ["room-window", false, at(0).toISOString()]]);
  assert.equal(sensors.heard("room", at(quietAfterMs)), true);
  const stale = sensors.view(at(quietAfterMs + 1));
  assert.deepEqual(stale.map((board) => board.quiet), [true, true, true, true]);
  assert.deepEqual(stale.map((board) => [board.heardAt, board.temp, board.humidity, board.light, board.motion, board.open]), [[at(0).toISOString(), null, null, null, null, null], [null, null, null, null, null, null], [null, null, null, null, null, null], [at(0).toISOString(), null, null, null, null, null]]);
  assert.deepEqual([fresh[0].temp, fresh[3].open?.now], [21.5, true]);
  assert.equal(sensors.heard("room", at(quietAfterMs + 1)), false);
  assert.equal(sensors.heard("filament-box", at(0)), false);
  assert.deepEqual(sensorsWallPage(fresh), { kind: "sensors", boards: 4, room: { name: "My room", temp: 21.5, humidity: 48, quiet: false }, filament: { name: "Filament box", temp: null, humidity: null, quiet: true }, door: { name: "Door", open: null, since: null, quiet: true }, window: { name: "Window", open: true, since: at(0).toISOString(), quiet: false } });
  assert.deepEqual(sensorsWallPage(stale).room, { name: "My room", temp: null, humidity: null, quiet: true });
  assert.deepEqual(sensorsWallPage([]), { kind: "sensors", boards: 0, room: null, filament: null, door: null, window: null });
});

test("whoever subscribes hears every reading taken, with what changed, until it unsubscribes; one that throws stops nobody else", async () => {
  const { sensors } = await made(null);
  const heard: Reading[] = [];
  sensors.onReading(() => {
    throw new Error("broken listener");
  });
  const stop = sensors.onReading((reading) => heard.push(reading));
  sensors.take({ board: "room-door", uptime: 1, readings: { open: false } }, at(0));
  sensors.take({ board: "room-door", uptime: 9, readings: { open: true } }, at(8000));
  sensors.take({ board: "room-door", uptime: 9, readings: { open: false } }, at(8500));
  sensors.take({ board: "room-door", uptime: 69, readings: { open: true } }, at(68_000));
  sensors.take({ board: "room", uptime: 1, readings: { temp: 20, motion: true } }, at(0));
  sensors.take({ board: "room", uptime: 61, readings: { temp: 20, motion: true } }, at(60_000));
  assert.deepEqual(heard.map((one) => [one.board, one.role, one.at.getTime() - start, one.changed.open, one.changed.motion, one.latest.open?.now ?? null]), [["room-door", "door", 0, true, false, false], ["room-door", "door", 8000, true, false, true], ["room-door", "door", 68_000, false, false, true], ["room", "room", 0, false, true, null], ["room", "room", 60_000, false, false, null]]);
  stop();
  sensors.take({ board: "room", uptime: 121, readings: { temp: 20 } }, at(120_000));
  assert.equal(heard.length, 5);
});

test("temperature and humidity are kept as one average every quarter of an hour for two days, in a private file, and come back after a restart", async () => {
  const { sensors, boards, readings } = await made();
  assert.ok(typeof readings === "string");
  for (let minute = 0; minute < 45; minute++) sensors.take({ board: "room", uptime: minute * 60, readings: { temp: minute < 15 ? 20 : minute < 30 ? 22 : 24, humidity: 50, motion: false } }, at(minute * 60_000));
  sensors.take({ board: "room-door", uptime: 1, readings: { open: true } }, at(0));
  await sensors.tick(at(45 * 60_000));
  assert.deepEqual(sensors.view(at(45 * 60_000))[0].trend, [{ at: at(0).toISOString(), temp: 20, humidity: 50, pressure: null }, { at: at(stepMs).toISOString(), temp: 22, humidity: 50, pressure: null }, { at: at(2 * stepMs).toISOString(), temp: 24, humidity: 50, pressure: null }]);
  assert.equal((await stat(readings)).mode & 0o777, 0o600);
  const again = createSensors({ boards, file: readings });
  await again.load();
  assert.equal(again.view(at(45 * 60_000))[0].trend.length, 3);
  assert.deepEqual(again.latest("room-door")?.open, { now: true, since: at(0).toISOString() }, "a door's since-when survives a restart");
  assert.equal(again.take({ board: "room", uptime: 1, readings: { temp: 20 } }, at(45 * 60_000)), "taken");
  assert.equal(mostSteps, 192);
  await sensors.tick(at(keptMs + 20 * 60_000));
  assert.deepEqual(sensors.view(at(keptMs + 20 * 60_000))[0].trend.map((step) => step.temp), [24], "steps older than two days are dropped");
  assert.deepEqual(sensors.view(at(keptMs + 60 * 60_000))[0].trend, []);
});

test("a door or window board keeps no history, a damaged readings file starts again from nothing, and readings for a removed board go with it", async () => {
  const { sensors, boards, readings, dir } = await made();
  assert.ok(typeof readings === "string");
  sensors.take({ board: "room-window", uptime: 1, readings: { open: true } }, at(0));
  sensors.take({ board: "room", uptime: 1, readings: { temp: 20 } }, at(0));
  await sensors.tick(at(stepMs));
  assert.deepEqual(sensors.view(at(stepMs))[3].trend, []);
  await boards.remove("room");
  assert.equal(sensors.latest("room"), null);
  await sensors.tick(at(stepMs + 1000));
  assert.equal((await readFile(readings, "utf8")).includes('"room":'), false);
  const bad = join(dir, "bad.json");
  for (const text of ["{ not json", JSON.stringify({ v: 1, boards: { room: { last: null, steps: [{ at: "today", temp: 1, humidity: 1 }] } } }), JSON.stringify({ v: 1, boards: { "Room!": { last: null, steps: [] } } }), JSON.stringify({ v: 1, boards: { room: { last: { board: "other", at: at(0).toISOString(), temp: 999, humidity: null, light: null, motion: null, open: null }, steps: [] } } })]) {
    assert.equal(readKept(text), null, text.slice(0, 60));
    await writeFile(bad, text);
    const notes: string[] = [];
    const fresh = createSensors({ boards, file: bad, note: (facts) => notes.push(facts.event) });
    await fresh.load();
    assert.deepEqual([fresh.kept(), notes], [{ items: 0, oldest: null }, ["bad store"]]);
  }
});

test("Forget empties the readings in memory and on disk and keeps the boards and their tokens", async () => {
  const { sensors, boards, readings } = await made();
  assert.ok(typeof readings === "string");
  const token = await boards.reissue("room", at(0));
  sensors.take({ board: "room", uptime: 1, readings: { temp: 20, humidity: 50 } }, at(0));
  sensors.take({ board: "room", uptime: 901, readings: { temp: 20, humidity: 50 } }, at(stepMs));
  await sensors.tick(at(stepMs));
  const store = sensorsStore({ boards, sensors }, { readings, boards: undefined });
  const before = await store.count(at(stepMs));
  assert.deepEqual([before.items, before.unit, before.oldest], [2, "readings", at(0).toISOString()]);
  assert.equal(await store.forget?.(at(stepMs)), "forgot");
  assert.deepEqual(sensors.kept(), { items: 0, oldest: null });
  await assert.rejects(stat(readings));
  await sensors.tick(at(stepMs + 60_000));
  await assert.rejects(stat(readings), "nothing in memory writes it back");
  assert.equal(boards.whose(token), "room");
  for (const words of [store.title, store.holds, store.kept]) assert.match(words, /^[\x20-\x7E]{1,240}$/);
});

test("the wall's box is damp by the workshop's own line, a quiet board with no place on the page is counted, and guests get nothing but that they're guests", () => {
  const board = (role: BoardView["role"], more: Partial<BoardView> = {}): BoardView => ({ id: role, name: role, role, heardAt: null, quiet: false, temp: 21, humidity: null, light: null, pressure: null, motion: null, open: null, trend: [], ...more });
  const damp = (humidity: number, above?: number) => sensorsWallPage([board("filament", { humidity })], above).filament?.damp;
  assert.deepEqual([damp(20), damp(20.1), damp(46), damp(46, 50), damp(51, 50)], [undefined, 20, 20, undefined, 50]);
  for (const humidity of [20, 20.1, 46]) assert.equal(boxView(0, { wetSince: null, told: false }, { at: new Date(0).toISOString(), humidity, temp: 21 }, 20, true).state === "damp", damp(humidity) !== undefined, "the phone's box and the wall's agree");
  assert.equal(sensorsWallPage([board("room", { humidity: 90 })]).room !== null && "damp" in (sensorsWallPage([board("room", { humidity: 90 })]).room as object), false, "a damp room isn't a damp box");
  assert.equal(sensorsWallPage([board("room"), board("room", { id: "b", quiet: true })]).silent, 1);
  assert.equal("silent" in sensorsWallPage([board("room", { quiet: true })]), false, "one that's on the page is seen there");
  assert.deepEqual(guestSensorsPage(), { kind: "sensors", boards: 0, room: null, filament: null, door: null, window: null, guest: true });
});
