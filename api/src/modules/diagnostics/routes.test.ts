import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Chores } from "../chores/chores.js";
import type { Modes } from "../modes/modes.js";
import { diagnosticsOff, diagnosticsRoutes } from "./routes.js";
import { createDiagnostics, type DiagnosticsView } from "./run.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off" };
const wallToken = "made-up-wall-token-0123456789abcdef";
const goodHeader = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wallOn = { WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble" };

test("GET /diagnostics waits for a whole run and gives it, kept from the browser's cache", async () => {
  const app = Fastify();
  app.register(diagnosticsRoutes, { prefix: "/diagnostics", diagnostics: createDiagnostics({ checks: [{ id: "backup", run: async () => ({ state: "ok", detail: "Fine", needs: [] }) }], offer: false }) });
  const reply = await app.inject({ method: "GET", url: "/diagnostics" });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  const view = reply.json() as DiagnosticsView;
  assert.deepEqual([view.running, view.state, view.steps.map((step) => step.state)], [false, "ok", ["ok"]]);
});

test("GET /diagnostics is a 404 saying how to switch it on while DIAGNOSTICS is off", async () => {
  const app = Fastify();
  app.register(diagnosticsRoutes, { prefix: "/diagnostics" });
  const reply = await app.inject({ method: "GET", url: "/diagnostics" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Diagnostics are switched off: set DIAGNOSTICS to on in api/.env" }]);
  assert.deepEqual(diagnosticsOff, reply.json());
});

test("with DIAGNOSTICS off there's no route, page or feature; on, the hub's token runs all five for real and the wall's doesn't, and the page needs WALL_PREACT too", async () => {
  const off = await buildApp({ logger: false, config: readConfig({ ...env, ...wallOn, WALL_PREACT: "on" }) });
  assert.equal((await off.inject({ method: "GET", url: "/diagnostics", headers: goodHeader })).statusCode, 404);
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "diagnostics"));
  assert.equal("diagnostics" in (await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "diagnostics", by: "words" } })).statusCode, 404);
  await off.close();
  const alone = await buildApp({ logger: false, config: readConfig({ ...env, ...wallOn, DIAGNOSTICS: "on" }) });
  const read = await alone.inject({ method: "GET", url: "/diagnostics", headers: goodHeader });
  assert.equal(read.statusCode, 200, "the route, so Jarvis and Claude Code, need DIAGNOSTICS alone");
  const view = read.json() as DiagnosticsView;
  assert.deepEqual(view.steps.map((step) => step.id), ["doctor", "connections", "backup", "security", "suites"]);
  assert.deepEqual(view.steps.map((step) => step.state === "waiting" || step.state === "running"), [false, false, false, false, false], "every one has a real answer");
  assert.deepEqual([view.steps[1].state, view.steps[4].state], ["off", "off"], "connections and chores are off here");
  assert.equal(view.offer, null, "nothing to offer while chores are off");
  assert.equal((await alone.inject({ method: "GET", url: "/diagnostics", cookies: { wall_token: wallToken } })).statusCode, 401, "the wall's token only reads the page while it's open");
  assert.ok(!(await alone.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "diagnostics"), "the page is Preact only");
  await alone.close();
});

test("on the wall: opening the page starts a run whose ticks the wall reads as they come, private in guest mode, and the chores are only read, never asked", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const asked: string[] = [];
  const chores: Chores = { request: async (job) => { asked.push(job); return { refused: "no", status: 409 }; }, result: async () => null, latest: async (job) => { asked.push(`latest ${job}`); return { id: "0123456789abcdef", state: "done", job, exit: 0, timedOut: false, seconds: 100, startedAt: "2026-11-30T04:00:00Z", endedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"), limitSeconds: 900, why: null, output: [] }; } };
  const app = await buildApp({ logger: false, config: readConfig({ ...env, ...wallOn, MODES: "on", CHORES: "on", WALL_PREACT: "on", DIAGNOSTICS: "on" }), modes, chores });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
  assert.deepEqual(listed.find((page: { id: string }) => page.id === "diagnostics"), { id: "diagnostics", title: "Diagnostics", say: ["run diagnostics", "run the diagnostics", "run a diagnostic", "run a full diagnostic", "run full diagnostics", "show me the diagnostics"], private: false });
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/diagnostics", cookies: { wall_token: wallToken } })).statusCode, 404, "nothing runs until the page is open");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "diagnostics", by: "words" } })).statusCode, 200);
  const first = (await app.inject({ method: "GET", url: "/wall/pages/diagnostics", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(first.kind, "diagnostics");
  assert.equal(first.guest, false);
  assert.deepEqual(first.steps.map((step: { id: string }) => step.id), ["doctor", "connections", "backup", "security", "suites"]);
  let later = first;
  for (let i = 0; i < 250 && later.running; i++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    later = (await app.inject({ method: "GET", url: "/wall/pages/diagnostics", cookies: { wall_token: wallToken } })).json().details;
  }
  assert.equal(later.startedAt, first.startedAt, "the same run while the page stays open");
  assert.equal(later.running, false);
  assert.equal(later.steps[4].state, "ok");
  assert.equal(later.offer, "Want the suites run now? Say run the suites, and I'll ask for your yes before starting them.");
  assert.deepEqual(asked, ["latest run-tests"], "the suites are read, never started");
  mode = "guest";
  const guest = (await app.inject({ method: "GET", url: "/wall/pages/diagnostics", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual(guest, { kind: "diagnostics", guest: true, startedAt: null, endedAt: null, running: false, state: null, summary: "", needCount: 0, needs: [], offer: null, steps: [] });
  await app.close();
});
