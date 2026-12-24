import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Modes } from "../modes/modes.js";
import { connectionsPage } from "../wall/connections.js";
import { privateInGuest } from "../wall/routes.js";
import { connections, connectionsOff } from "./routes.js";
import { createConnectionStatus } from "./status.js";
import type { ConnectionsView } from "./view.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off" };
const wallToken = "made-up-wall-token-0123456789abcdef";
const goodHeader = { authorization: "Bearer test-token-0123456789abcdef0123456789" };

test("GET /connections gives the view as it is, kept from the browser's cache", async () => {
  const view = { since: "2026-11-30T08:00:00.000Z" } as ConnectionsView;
  const app = Fastify();
  app.register(connections, { prefix: "/connections", read: async () => view });
  const reply = await app.inject({ method: "GET", url: "/connections" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, view, "no-store"]);
});

test("GET /connections is a 404 that says so in a hub without the page", async () => {
  const app = Fastify();
  app.register(connections, { prefix: "/connections" });
  const reply = await app.inject({ method: "GET", url: "/connections" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The connections page is switched off" }]);
  assert.deepEqual(connectionsOff, reply.json());
});

test("without the page the hub has no route, no page and no feature for it; it's built in, so the hub's token reads it and the wall's doesn't, and the page is on the wall", async () => {
  const off = await buildApp({ logger: false, config: { ...readConfig({ ...env, WALL_TOKEN: wallToken }), connections: undefined } });
  assert.equal((await off.inject({ method: "GET", url: "/connections", headers: goodHeader })).statusCode, 404);
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "connections"));
  assert.equal("connections" in (await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
  await off.close();
  const alone = await buildApp({ logger: false, config: readConfig(env) });
  assert.equal((await alone.inject({ method: "GET", url: "/connections", headers: goodHeader })).statusCode, 200, "the route, so Jarvis and Claude Code, needs no wall");
  await alone.close();
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const config = readConfig({ ...env, WALL_TOKEN: wallToken, STEAM: "on", STEAM_API_KEY: "0123456789ABCDEF0123456789ABCDEF", STEAM_ID: "76561190000000000" });
  const status = createConnectionStatus();
  status.note("steam", { ok: false, why: "refused", status: 403 });
  const app = await buildApp({ logger: false, config, modes, connections: status, steam: { read: () => ({}) as never, refresh: async () => ({}) as never, start: () => undefined, stop: () => undefined } });
  const read = await app.inject({ method: "GET", url: "/connections", headers: goodHeader });
  assert.equal(read.statusCode, 200);
  assert.equal(read.json().connections.find((row: { id: string }) => row.id === "steam").state, "failing");
  assert.equal(read.json().expiryList, "off");
  assert.ok(!read.body.includes("0123456789ABCDEF"));
  assert.equal((await app.inject({ method: "GET", url: "/connections", cookies: { wall_token: wallToken } })).statusCode, 401, "the wall's token only reads the page while it's open");
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().connections, true);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
  assert.deepEqual(listed.find((page: { id: string }) => page.id === "connections"), { id: "connections", title: "Your connections", say: ["show me my connections", "show me the connections", "show me my accounts"], private: true });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "connections", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/connections", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(page.kind, "connections");
  assert.deepEqual(page.rows[0], { id: "steam", name: "Steam", state: "failing", switches: ["STEAM"], lastOkAt: null, lastFailedAt: page.rows[0].lastFailedAt, lastFailure: "the key or sign-in was refused", limit: null, expiry: null, needsLook: true }, "a failing one comes first");
  mode = "guest";
  const guest = await app.inject({ method: "GET", url: "/wall/pages/connections", cookies: { wall_token: wallToken } });
  assert.deepEqual([guest.statusCode, guest.json()], [403, privateInGuest]);
  assert.deepEqual(connectionsPage({} as ConnectionsView, true), { kind: "connections", guest: true, at: null, since: null, summary: "", counts: null, rows: [] }, "and the page itself has nothing for a guest either");
  await app.close();
});
