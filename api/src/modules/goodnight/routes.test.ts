import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Modes } from "../modes/modes.js";
import type { Reminders } from "../reminders/reminders.js";
import type { GoodnightPage } from "./goodnight.js";
import { goodnightOff, goodnightRoutes } from "./routes.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off" };
const wallToken = "made-up-wall-token-0123456789abcdef";
const goodHeader = { authorization: "Bearer test-token-0123456789abcdef0123456789" };

test("GET /goodnight gives the page as it is, kept from the browser's cache", async () => {
  const page = { kind: "goodnight", line: "Night. Sleep well." } as GoodnightPage;
  const app = Fastify();
  app.register(goodnightRoutes, { prefix: "/goodnight", read: async () => page });
  const reply = await app.inject({ method: "GET", url: "/goodnight" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, page, "no-store"]);
});

test("GET /goodnight is a 404 saying how to switch it on while GOODNIGHT is off", async () => {
  const app = Fastify();
  app.register(goodnightRoutes, { prefix: "/goodnight" });
  const reply = await app.inject({ method: "GET", url: "/goodnight" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Goodnight is switched off: set GOODNIGHT to on in api/.env" }]);
  assert.deepEqual(goodnightOff, reply.json());
});

test("with GOODNIGHT off the hub has no route, no page and no feature for it; with it on, the hub's token reads it and the wall's doesn't, and the page needs WALL_PREACT too", async () => {
  const off = await buildApp({ logger: false, config: readConfig({ ...env, WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", WALL_PREACT: "on" }) });
  assert.equal((await off.inject({ method: "GET", url: "/goodnight", headers: goodHeader })).statusCode, 404);
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "goodnight"));
  assert.equal("goodnight" in (await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
  await off.close();
  const alone = await buildApp({ logger: false, config: readConfig({ ...env, WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", GOODNIGHT: "on" }) });
  assert.equal((await alone.inject({ method: "GET", url: "/goodnight", headers: goodHeader })).statusCode, 200, "the route, so Jarvis and Claude Code, need GOODNIGHT alone");
  assert.ok(!(await alone.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "goodnight"), "the page is Preact only, so it needs WALL_PREACT too");
  await alone.close();
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const soon = new Date(Date.now() + 60 * 60_000).toISOString();
  const reminders = { list: () => [{ id: "00000001", text: "Bins out", kind: "reminder", mode: null, first: soon, at: soon, repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: soon }] } as unknown as Reminders;
  const config = readConfig({ ...env, WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", MODES: "on", REMINDERS: "on", NTFY_TOPIC: "made-up-topic-0123456789", WALL_PREACT: "on", GOODNIGHT: "on" });
  const app = await buildApp({ logger: false, config, modes, reminders });
  const read = await app.inject({ method: "GET", url: "/goodnight", headers: goodHeader });
  assert.equal(read.statusCode, 200);
  assert.equal(read.json().kind, "goodnight");
  assert.ok(read.body.includes("Bins out"), "the hub's token reads the reminders on it");
  for (const auth of [{ cookies: { wall_token: wallToken } }, { headers: { authorization: `Bearer ${wallToken}` } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/goodnight", ...auth })).statusCode, 401, "the wall's token only reads the page while it's open");
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().goodnight, true);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
  assert.deepEqual(listed.find((page: { id: string }) => page.id === "goodnight"), { id: "goodnight", title: "Goodnight", say: ["goodnight", "good night", "night night", "show me goodnight", "show me tomorrow", "show me today and tomorrow"], private: false });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "goodnight", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/goodnight", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(page.kind, "goodnight");
  assert.equal(page.guest, false);
  mode = "guest";
  const guest = (await app.inject({ method: "GET", url: "/wall/pages/goodnight", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(guest.guest, true);
  assert.ok(!JSON.stringify(guest).includes("Bins out"), "in guest mode the wall gets nothing private");
  assert.equal(guest.line, "Goodnight. Sleep well.");
  const guestRead = await app.inject({ method: "GET", url: "/goodnight", headers: goodHeader });
  assert.equal(guestRead.json().guest, true, "the route is guest-safe in guest mode too");
  await app.close();
});
