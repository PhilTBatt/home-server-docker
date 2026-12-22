import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { hubSettings } from "../settings/registry.js";
import { createBoards } from "./boards.js";
import { outsideFrom, sensorRules } from "./rules.js";
import { createSensors } from "./sensors.js";
import { automationsView, readSensorRules } from "./settings.js";

const fewest = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), MODES: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", NTFY_TOPIC: "test-topic" };
const ready = { ...fewest, ...sessionsOn, WALL: "on", SENSORS: "on", LIGHTS: "on", LIGHTS_BULBS: "desk@192.168.1.51", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const all = { sensors: true, wall: true, lights: true, place: true, topic: true };

test("the three automations each have a switch that starts off, and two numbers with defaults", () => {
  assert.deepEqual(readConfig(ready).sensors, { on: true });
  assert.deepEqual(readConfig({ ...ready, SENSORS_WAKE_WALL: "on", SENSORS_DOOR_LIGHTS: "on", SENSORS_WINDOW_PING: "on" }).sensors, { on: true, wall: { minutes: 20 }, doorLights: true, windowPing: { below: 8 } });
  assert.deepEqual(readConfig({ ...ready, SENSORS_WAKE_WALL: "on", SENSORS_EMPTY_MINUTES: "45", SENSORS_WINDOW_PING: "on", SENSORS_COLD_BELOW: "-2" }).sensors, { on: true, wall: { minutes: 45 }, windowPing: { below: -2 } });
  assert.deepEqual(readConfig({ ...ready, SENSORS_EMPTY_MINUTES: "45" }).sensors, { on: true }, "a number alone switches nothing on");
  assert.equal(readConfig({ ...fewest }).sensors, undefined);
  assert.throws(() => readConfig({ ...ready, LOGIN_SESSIONS: "off" }), /SENSORS \(on needs LOGIN_SESSIONS=on too\)/, "a board's token is made by the phone's tap, which the hub's token in a cookie mustn't pass for");
  const keys = hubSettings.filter((one) => one.key.startsWith("SENSORS")).map((one) => [one.key, one.category, one.phone ?? "desk"]);
  assert.deepEqual(keys, [["SENSORS", "house", "desk"], ["SENSORS_WAKE_WALL", "house", "desk"], ["SENSORS_DOOR_LIGHTS", "house", "desk"], ["SENSORS_WINDOW_PING", "house", "desk"]]);
  assert.ok(hubSettings.filter((one) => one.category === "house").length <= 25);
});

test("a switch without what it needs, or a number out of range, stops the API starting and says which", () => {
  const refused = (lines: Record<string, string>) => {
    try {
      readConfig({ ...ready, ...lines });
      return "";
    } catch (error) {
      return (error as Error).message;
    }
  };
  assert.match(refused({ SENSORS: "off", SENSORS_WAKE_WALL: "on" }), /SENSORS_WAKE_WALL \(on needs SENSORS=on and the wall/);
  assert.match(refused({ WALL_TOKEN: "", SENSORS_WAKE_WALL: "on" }), /SENSORS_WAKE_WALL \(on needs/);
  assert.match(refused({ LIGHTS: "off", SENSORS_DOOR_LIGHTS: "on" }), /SENSORS_DOOR_LIGHTS \(on needs SENSORS=on, LIGHTS=on and the forecast's place/);
  assert.match(refused({ FORECAST_LATITUDE: "", FORECAST_LONGITUDE: "", SENSORS_DOOR_LIGHTS: "on" }), /SENSORS_DOOR_LIGHTS/);
  assert.match(refused({ NTFY_TOPIC: "", SENSORS_WINDOW_PING: "on" }), /SENSORS_WINDOW_PING \(on needs/);
  assert.match(refused({ SENSORS_WAKE_WALL: "yes" }), /SENSORS_WAKE_WALL \(off or on\)/);
  for (const odd of ["4", "121", "20.5", "twenty", "020", "-5"]) assert.match(refused({ SENSORS_EMPTY_MINUTES: odd }), /SENSORS_EMPTY_MINUTES \(how many minutes/, odd);
  for (const odd of ["-11", "26", "8.5", "cold", "08"]) assert.match(refused({ SENSORS_COLD_BELOW: odd }), /SENSORS_COLD_BELOW \(cold is colder than/, odd);
  assert.deepEqual(readSensorRules({ SENSORS_WAKE_WALL: "on" }, { ...all, sensors: false }).settings, {});
  assert.deepEqual(readSensorRules({ SENSORS_COLD_BELOW: "0", SENSORS_WINDOW_PING: "on" }, all), { settings: { windowPing: { below: 0 } }, notAllowed: [] });
});

test("the phone's list says which of the three are on, with their numbers, and is empty for guests", async () => {
  assert.deepEqual(automationsView(undefined).map((one) => [one.id, one.on, one.setting]), [["wall", false, "SENSORS_WAKE_WALL"], ["doorLights", false, "SENSORS_DOOR_LIGHTS"], ["windowPing", false, "SENSORS_WINDOW_PING"]]);
  const view = automationsView({ wall: { minutes: 45 }, windowPing: { below: 3 } });
  assert.deepEqual(view.map((one) => one.on), [true, false, true]);
  assert.match(view[0].detail, /still for 45 minutes/);
  assert.match(view[2].detail, /colder than 3\u00b0C outside/);
  for (const one of view) assert.ok(one.name.length <= 120 && one.detail.length <= 120);
  const dir = await mkdtemp(join(tmpdir(), "sensor-rules-app-"));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config: readConfig({ ...ready, SENSORS_DOOR_LIGHTS: "on" }), sensorsFiles: { boards: join(dir, "boards.json"), readings: null }, pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json") });
  assert.deepEqual((await app.inject({ method: "GET", url: "/sensors", headers: hub })).json().automations.map((one: { id: string; on: boolean }) => [one.id, one.on]), [["wall", false], ["doorLights", true], ["windowPing", false]]);
  await app.close();
});

test("the wall is told the room's signs only with the rule on and something to say, as soon as they change, and the rules are made only for the switches that are on", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sensor-rules-wall-"));
  const config = readConfig({ ...ready, WALL: "on", SENSORS_WAKE_WALL: "on", SENSORS_EMPTY_MINUTES: "5" });
  const boards = createBoards({ file: join(dir, "boards.json") });
  await boards.add({ id: "room", name: "My room", role: "room" }, new Date());
  const sensors = createSensors({ boards, file: null });
  const state = { locked: false };
  const rules = sensorRules(config, { parts: { boards, sensors }, mode: () => "normal", locked: () => state.locked });
  assert.ok(rules?.presence !== undefined);
  assert.deepEqual([rules.doorLights, rules.windowCold], [undefined, undefined]);
  assert.equal(sensorRules(readConfig(ready), { parts: { boards, sensors }, mode: () => "normal", locked: () => false }), undefined, "no switch on, nothing made");
  assert.equal(sensorRules(config, { parts: undefined, mode: () => "normal", locked: () => false }), undefined);
  const both = sensorRules(readConfig({ ...ready, SENSORS_DOOR_LIGHTS: "on", SENSORS_WINDOW_PING: "on" }), { parts: { boards, sensors }, mode: () => "normal", locked: () => false });
  assert.deepEqual([both?.presence, both?.doorLights, both?.windowCold], [undefined, undefined, undefined], "without the room's lights or a way to send, those two aren't made");
  both?.stop();
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, sensors: { boards, sensors }, wallPresence: rules.presence, pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json") });
  const told = async (after = -1) => (await app.inject({ method: "GET", url: `/wall/jarvis?after=${after}`, headers: hub })).json();
  const first = await told();
  assert.equal("presence" in first, false, "no board heard from: what the wall is told is as it was");
  const started = Date.now();
  const waiting = told(first.seq);
  setTimeout(() => sensors.take({ board: "room", uptime: 1, readings: { motion: true } }, new Date()), 50);
  assert.deepEqual((await waiting).presence, { moved: 1, empty: false });
  assert.ok(Date.now() - started < 2500, "the wall's wait ends when the room stirs, not at its timeout");
  assert.equal("presence" in (await app.inject({ method: "GET", url: "/wall", headers: hub })).json(), false, "the picture itself is untouched");
  state.locked = true;
  assert.equal("presence" in (await told()), false);
  rules.stop();
  await app.close();
});

test("how cold it is outside comes from the forecast's chosen source, and is unknown when that hasn't answered or is stale", () => {
  const hour = { at: "2026-12-22T18:00:00.000Z", temp: 3.4, feels: 1, rainChance: 0, rainMm: 0, sky: "clear" as const, windMph: 2, gustMph: 4, day: false };
  const source = (over: object) => ({ source: "openmeteo" as const, state: "ok" as const, why: null, fetchedAt: hour.at, stale: false, now: hour, hours: [], days: [], ...over });
  const forecast = (sources: ReturnType<typeof source>[]) => ({ read: () => ({ on: true, chosen: "openmeteo" as const, sources, summary: null, credit: "" }), compare: async () => ({ note: "", since: null, hoursCompared: 0, leads: [] }), refresh: async () => {}, start: () => () => {} });
  assert.equal(outsideFrom(forecast([source({})]))(), 3.4);
  assert.equal(outsideFrom(forecast([source({ stale: true })]))(), null);
  assert.equal(outsideFrom(forecast([source({ state: "failed", now: null })]))(), null);
  assert.equal(outsideFrom(forecast([source({ source: "metoffice" })]))(), null);
  assert.equal(outsideFrom(forecast([source({ now: { ...hour, temp: null } })]))(), null);
  assert.equal(outsideFrom(undefined)(), null);
});
