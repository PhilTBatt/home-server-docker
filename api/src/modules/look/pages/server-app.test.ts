import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../../app.js";
import { readConfig } from "../../../config.js";
import type { BeszelHost, BeszelRead } from "../../beszel/types.js";
import type { Modes } from "../../modes/modes.js";
import type { LookPage } from "../types.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off", SERVER_BESZEL: "on", BESZEL_URL: "http://beszel:8090", BESZEL_USER: "hub@example.com", BESZEL_PASSWORD: "made-up-password" };
const wallToken = "made-up-wall-token-0123456789abcdef";
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const nothingRuns: BeszelRead = { source: { state: "ok", why: null }, host: null, containers: [], dropped: 0, stale: 0 };

test("on the real hub The server and Security open for him, and a guest gets only a plain city", async (t) => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const app = await buildApp({ logger: false, config: readConfig({ ...env, WALL_TOKEN: wallToken, MODES: "on", NTFY_TOPIC: "made-up-topic-0123456789" }), modes, decisions: async () => [], codeCounts: async () => null, beszel: { read: async () => nothingRuns }, downs: { look: async () => undefined, since: () => null } });
  t.after(() => app.close());
  const open = (page: string) => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "words" } });
  const look = (page: string) => app.inject({ method: "GET", url: `/wall/look/${page}`, cookies: { wall_token: wallToken } });

  assert.equal((await look("security")).statusCode, 404, "never while it isn't open");
  assert.equal((await open("server")).statusCode, 200);
  const server = (await look("server")).json() as LookPage;
  assert.deepEqual(server.tabs.map((tab) => tab.id), ["server", "health", "memory", "growth"]);
  assert.match(server.tabs[0].body?.big ?? "", /^1\d down$/);
  await open("security");
  const security = (await look("security")).json() as LookPage;
  assert.deepEqual(security.tabs.map((tab) => tab.id), ["security", "frontdoor", "keys", "guests", "backup"]);

  mode = "guest";
  const refused = await look("security");
  assert.equal(refused.statusCode, 403);
  assert.doesNotMatch(refused.body, /tabs|walls/);
  await open("server");
  const plain = await look("server");
  assert.deepEqual((plain.json() as LookPage).tabs.map((tab) => [tab.id, tab.body?.big]), [["server", "21 buildings"]]);
  assert.doesNotMatch(plain.body, /down|Jellyfin/);
  const old = (await app.inject({ method: "GET", url: "/wall/pages/server", cookies: { wall_token: wallToken } })).json().details as { nodes: { state: string; id: string }[]; chips: unknown[]; city: unknown };
  const says = [...new Set(old.nodes.map((node) => node.state))];
  assert.deepEqual([says.includes("problem"), old.chips, old.city], [false, [], { use: [], disk: null }], "the old city says no more to a guest");
});

test("on the real hub a test restore that failed shows on Health as well as on Security", async (t) => {
  const today = new Date().toISOString();
  const drill = { read: async () => ({ source: { state: "ok" as const, why: null }, checkedAt: today, result: "fail" as const, bytes: null, step: "compare" as const, stale: false }), problems: () => [] };
  const good = async () => ({ lastRun: { time: today, problem: null }, lastSuccess: today });
  const doctor = async () => ({ state: "ok" as const, summary: "", checkedAt: today, checks: [{ name: "Backups", state: "ok" as const, detail: "", next: null }] });
  const app = await buildApp({ logger: false, config: readConfig({ ...env, WALL_TOKEN: wallToken, BACKUP_DRILL: "on", NTFY_TOPIC: "made-up-topic-0123456789" }), drill, wallSources: { doctor, backup: good }, decisions: async () => [], codeCounts: async () => null, beszel: { read: async () => nothingRuns }, downs: { look: async () => undefined, since: () => null } });
  t.after(() => app.close());
  const look = async (page: string) => {
    await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "words" } });
    return (await app.inject({ method: "GET", url: `/wall/look/${page}`, cookies: { wall_token: wallToken } })).json() as LookPage;
  };
  assert.equal((await look("server")).tabs.find((tab) => tab.id === "health")?.body?.rows[0].join(" "), "Backups need a look");
  assert.ok(JSON.stringify((await look("security")).tabs[0].body).includes("test failed"));
});

test("on the real hub The server shows the processor and the heat the server read off itself, over Beszel's older numbers", async (t) => {
  const host: BeszelHost = { name: "hub", status: "up", cpu: 12, memoryPct: 61, diskPct: 40, load: [0.1, 0.2, 0.3], hottest: { sensor: "coretemp", celsius: 44 }, temperatures: [{ sensor: "coretemp", celsius: 44 }], uptimeSeconds: 86_400, updates: null, agent: "0.12.0", seenAt: new Date().toISOString() };
  let own: { at: number; cpu: number | null; load: null; swap: null; celsius: number | null } | null = { at: Date.now(), cpu: 73.4, load: null, swap: null, celsius: 67.4 };
  const vitals = { read: async () => own ?? Promise.reject(new Error("no /proc here")) };
  const app = await buildApp({ logger: false, config: readConfig({ ...env, WALL_TOKEN: wallToken, NTFY_TOPIC: "made-up-topic-0123456789" }), decisions: async () => [], codeCounts: async () => null, beszel: { read: async () => ({ ...nothingRuns, host }) }, vitals, downs: { look: async () => undefined, since: () => null } });
  t.after(() => app.close());
  const gauges = async () => {
    await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "server", by: "words" } });
    const body = (await app.inject({ method: "GET", url: "/wall/look/server", cookies: { wall_token: wallToken } })).body;
    return [/"name":"CPU","says":"([^"]+)"/.exec(body)?.[1], /"name":"Heat","says":"([^"]+)"/.exec(body)?.[1]];
  };
  assert.deepEqual(await gauges(), ["73%", "67°"]);
  own = { at: Date.now(), cpu: null, load: null, swap: null, celsius: 51 };
  assert.deepEqual(await gauges(), ["12%", "51°"], "Beszel's number stands where the server has none of its own");
  own = null;
  assert.deepEqual(await gauges(), ["12%", "44°"], "and a read of itself that fails leaves Beszel's as they were");
});
