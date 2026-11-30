import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { BeszelContainer, BeszelHost, BeszelRead } from "../beszel/types.js";
import type { DoctorReport } from "../system/doctor.js";
import { buildPicture, type WallSources } from "./picture.js";
import { cityFacts, serverMapPage, serverNodes } from "./server-map.js";

const at = new Date("2026-11-30T19:23:18.000Z");
const seenAt = "2026-11-30T19:00:00.000Z";
const sources: WallSources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };
const wallToken = "test-wall-token-0123456789abcdef0123";
const token = "test-token-0123456789abcdef0123456789";
const env = { API_TOKEN: token, QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };
const report: DoctorReport = { state: "ok", summary: "Everything looks fine.", checks: [] } as unknown as DoctorReport;
const box = (name: string, extra: Partial<BeszelContainer> = {}): BeszelContainer => ({ name, health: "none", status: "Up 3 hours", cpu: 2, memoryMB: 100, image: "example/image:1", seenAt, ...extra });
const host = (extra: Partial<BeszelHost> = {}): BeszelHost => ({ name: "your-server", status: "up", cpu: 12.4, memoryPct: 40, diskPct: 82.36, load: [0.5, 0.4, 0.3], hottest: null, temperatures: [], uptimeSeconds: 3600, updates: null, agent: "0.21.2", seenAt, ...extra });
const read = (containers: BeszelContainer[], extra: Partial<BeszelRead> = {}): BeszelRead => ({ source: { state: "ok", why: null }, host: host(), containers, dropped: 0, stale: 0, ...extra });

test("WALL_CITY and WALL_CITY_STANDBY are left out unless on, need WALL_PREACT, WALL_CITY and WALL_STANDBY in turn, and refuse anything else", () => {
  const plain = readConfig(base).wall;
  assert.equal("city" in plain, false);
  assert.equal("cityStandby" in plain, false);
  assert.equal("city" in readConfig({ ...base, WALL_CITY: "off", WALL_CITY_STANDBY: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_PREACT: "on", WALL_CITY: "on" }).wall.city, true);
  assert.equal(readConfig({ ...base, WALL_PREACT: "on", WALL_CITY: "on", WALL_STANDBY: "20", WALL_CITY_STANDBY: "on" }).wall.cityStandby, true);
  assert.throws(() => readConfig({ ...base, WALL_CITY: "on" }), { message: "Settings in api/.env with a value that isn't allowed: WALL_CITY (on needs WALL_PREACT=on too)" });
  assert.throws(() => readConfig({ ...base, WALL_PREACT: "on", WALL_STANDBY: "20", WALL_CITY_STANDBY: "on" }), { message: "Settings in api/.env with a value that isn't allowed: WALL_CITY_STANDBY (on needs WALL_CITY=on and WALL_STANDBY set to minutes too)" });
  assert.throws(() => readConfig({ ...base, WALL_PREACT: "on", WALL_CITY: "on", WALL_CITY_STANDBY: "on" }), { message: "Settings in api/.env with a value that isn't allowed: WALL_CITY_STANDBY (on needs WALL_CITY=on and WALL_STANDBY set to minutes too)" });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...base, WALL_PREACT: "on", WALL_CITY: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_CITY (off or on)" }, value);
});

test("the server page carries the city's facts only when asked, so with WALL_CITY off it's exactly as before", () => {
  const beszel = read([box("docker-api-1")]);
  const before = serverMapPage(report, beszel);
  assert.equal("city" in before, false);
  assert.equal("city" in serverMapPage(report, beszel, "your-server", false), false);
  const city = serverMapPage(report, beszel, "your-server", true);
  assert.deepEqual({ ...city, city: undefined }, { ...before, host: "your-server", city: undefined }, "nothing else changes");
  assert.deepEqual(city.city, { use: [{ id: "api", mb: 100, cpu: 2 }], disk: 82.4 });
});

test("the city's facts are memory and CPU per container from Beszel, summed over replicas, numbers only, and nothing when Beszel isn't read", () => {
  const facts = cityFacts(read([box("docker-jarvis-1", { memoryMB: 1210.46, cpu: 44.6 }), box("docker-whisper-1", { memoryMB: 400, cpu: 60 }), box("docker-whisper-2", { memoryMB: 380.2, cpu: 70 }), box("docker-kuma-1", { memoryMB: null, cpu: Number.NaN }), box("docker-sonarr-1", { memoryMB: -5, cpu: 3 }), box("someone-else-1", { memoryMB: 999 })]));
  assert.deepEqual(facts.use, [
    { id: "jarvis", mb: 1210, cpu: 45 },
    { id: "whisper", mb: 780, cpu: 100 },
    { id: "sonarr", mb: null, cpu: 3 },
    { id: "kuma", mb: null, cpu: null },
  ]);
  assert.ok(facts.use.every((one) => serverNodes.some((node) => node.id === one.id && node.container !== undefined)), "only the map's own containers");
  assert.deepEqual(cityFacts(null), { use: [], disk: null });
  assert.deepEqual(cityFacts(undefined), { use: [], disk: null });
  assert.deepEqual(cityFacts(read([box("docker-api-1")], { source: { state: "failed", why: "no" } })), { use: [], disk: null });
  assert.equal(cityFacts(read([], { host: null })).disk, null);
  assert.equal(cityFacts(read([], { host: host({ diskPct: 140 }) })).disk, 100);
  assert.equal(cityFacts(read([], { host: host({ diskPct: null }) })).disk, null);
});

test("the picture says cityStandby only when asked, and nothing else changes", async () => {
  const off = await buildPicture(sources, { speaking: "wobble", preact: true, trainAlerts: null }, at);
  assert.equal("cityStandby" in off, false);
  assert.equal("cityStandby" in (await buildPicture(sources, { speaking: "wobble", preact: true, cityStandby: false, trainAlerts: null }, at)), false);
  const on = await buildPicture(sources, { speaking: "wobble", preact: true, cityStandby: true, trainAlerts: null }, at);
  assert.equal(on.cityStandby, true);
  assert.deepEqual({ ...on, cityStandby: undefined }, { ...off, cityStandby: undefined });
});

test("GET /wall and the server page carry the city only with its switches on", async () => {
  const read = async (extra: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...extra }) });
    const wall = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
    await app.close();
    assert.equal(wall.statusCode, 200);
    return wall.json() as Record<string, unknown>;
  };
  assert.equal("cityStandby" in (await read({})), false);
  assert.equal("cityStandby" in (await read({ WALL_PREACT: "on", WALL_CITY: "on", WALL_STANDBY: "20" })), false);
  assert.equal((await read({ WALL_PREACT: "on", WALL_CITY: "on", WALL_STANDBY: "20", WALL_CITY_STANDBY: "on" })).cityStandby, true);
});

test("GET /wall/pages/server gives the city's facts with WALL_CITY=on and leaves them out with it off", async () => {
  const details = async (extra: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...extra }), wallSources: { doctor: async () => ({ state: "ok", summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) } });
    const answer = await app.inject({ method: "GET", url: "/wall/pages/server", cookies: { wall_token: wallToken } });
    await app.close();
    assert.equal(answer.statusCode, 200);
    return (answer.json() as { details: Record<string, unknown> }).details;
  };
  const off = await details({});
  assert.equal(off.kind, "server");
  assert.equal("city" in off, false);
  assert.equal("city" in (await details({ WALL_PREACT: "on" })), false);
  assert.deepEqual((await details({ WALL_PREACT: "on", WALL_CITY: "on" })).city, { use: [], disk: null }, "Beszel off: the city has no readings, only states");
});
