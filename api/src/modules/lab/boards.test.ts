import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { readPost } from "../sensors/reader.js";
import { loadedSensors } from "../sensors/setup.js";
import { labBoards, labReadings, startLabBoards } from "./boards.js";

const fewest = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };

test("the lab's pretend boards post made-up readings in the contract's own shape, for the four boards", () => {
  assert.deepEqual(labBoards.map((board) => [board.id, board.role]), [["room", "room"], ["filament-box", "filament"], ["room-door", "door"], ["room-window", "window"]]);
  for (let turn = 0; turn < 120; turn++) for (const board of labBoards) assert.notEqual(readPost({ v: 1, board: board.id, uptime: turn * 60, readings: labReadings(board.id, turn) }), null, `${board.id} at ${turn}`);
  assert.deepEqual(Object.keys(labReadings("room", 0)), ["temp", "humidity", "motion", "light"]);
  assert.deepEqual([labReadings("room-door", 7), labReadings("room-door", 8), labReadings("room-window", 21), labReadings("room-window", 25)], [{ open: true }, { open: false }, { open: true }, { open: false }]);
});

test("in the lab they call in through the hub's own route with tokens of their own, so the token check and the reader are the real ones; outside the lab, or with the sensors off, nothing starts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lab-boards-"));
  const config = readConfig({ ...fewest, ...sessionsOn, SENSORS: "on" });
  const sensors = await loadedSensors(config, { files: { boards: join(dir, "boards.json"), readings: null } });
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, sensors, pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json") });
  const sent: Record<string, string>[] = [];
  const post = async (headers: Record<string, string>, payload: unknown) => {
    sent.push(headers);
    return (await app.inject({ method: "POST", url: "/sensors/readings", headers, payload: payload as object })).statusCode;
  };
  assert.equal(await startLabBoards(undefined, sensors, post), undefined);
  assert.equal(await startLabBoards({ standin: "http://lab-standin.invalid" }, undefined, post), undefined);
  assert.equal(sent.length, 0);
  let clock = Date.parse("2026-12-22T10:00:00.000Z");
  const counts: number[] = [];
  const running = await startLabBoards({ standin: "http://lab-standin.invalid" }, sensors, post, { every: 3_600_000, now: () => new Date(clock), log: (facts) => counts.push(facts.taken) });
  assert.ok(running !== undefined);
  assert.deepEqual(counts, [4]);
  assert.equal(new Set(sent.map((headers) => headers.authorization)).size, 4, "each with its own token");
  const read = (await app.inject({ method: "GET", url: "/sensors", headers: hub })).json();
  assert.deepEqual(read.boards.map((board: { id: string; quiet: boolean }) => [board.id, board.quiet]), [["room", false], ["filament-box", false], ["room-door", false], ["room-window", false]]);
  assert.deepEqual([read.boards[0].temp, read.boards[1].humidity, read.boards[2].open.now], [20.5, 22, false]);
  clock += 60_000;
  assert.equal(await running.turn(), 0, "a second round at once is dropped by the route's own two-second rule, like any board's");
  running.stop();
  const again = await startLabBoards({ standin: "http://lab-standin.invalid" }, sensors, post, { every: 3_600_000, now: () => new Date(clock + 60_000) });
  assert.equal(sensors?.boards.list().length, 4, "a second start adds no board twice");
  again?.stop();
  await app.close();
});
