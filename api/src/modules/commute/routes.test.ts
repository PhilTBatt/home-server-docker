import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { commuteWaysFor } from "./settings.js";
import { createCommute } from "./log.js";
import { commuteOff, monthShape } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "on", RAIL_DATA_KEY: "test-rail-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/test-board/", TRAIN_ALERTS: "on", TRAIN_ALERT_DAYS: "mon,wed", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45", NTFY_TOPIC: "test-topic", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wall = { cookies: { wall_token: fewest.WALL_TOKEN } };

async function appWith(env: Record<string, string>, guest = false) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (guest) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const commute = createCommute(commuteWaysFor({ trains: config.trains, alerts: config.trainAlerts, leave: config.leave, home: config.trainWatch?.home ?? null }), { file: join(await mkdtemp(join(tmpdir(), "b137-routes-")), "commute.json") });
  return buildApp({ logger: false, config, modes, commute });
}

test("COMMUTE_STATS is left out unless on, needs TRAIN_ALERTS, and anything else is refused", () => {
  assert.equal(readConfig(fewest).commute, undefined);
  assert.equal(readConfig({ ...fewest, COMMUTE_STATS: "off" }).commute, undefined);
  assert.deepEqual(readConfig({ ...fewest, COMMUTE_STATS: "on" }).commute, { on: true });
  assert.throws(() => readConfig({ ...fewest, COMMUTE_STATS: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: COMMUTE_STATS (off or on)" });
  assert.throws(() => readConfig({ ...fewest, TRAIN_ALERTS: "off", COMMUTE_STATS: "on" }), { message: "Settings in api/.env with a value that isn't allowed: COMMUTE_STATS (on needs TRAIN_ALERTS=on too, since the journeys are read from the train alerts' boards)" });
});

test("COMMUTE_STATS on makes the commute page private in guest mode, listed or not, and once only", () => {
  assert.ok(!readConfig(fewest).wall.privatePages.includes("commute"));
  assert.deepEqual(readConfig({ ...fewest, COMMUTE_STATS: "on" }).wall.privatePages, ["commute", "roadmap"]);
  assert.deepEqual(readConfig({ ...fewest, COMMUTE_STATS: "on", WALL_PRIVATE_PAGES: "deals,commute" }).wall.privatePages, ["deals", "commute", "roadmap"]);
});

test("with COMMUTE_STATS off GET /commute is a 404 that says how, the page isn't listed and the features list doesn't say commute", async () => {
  const app = await appWith({});
  const reply = await app.inject({ method: "GET", url: "/commute", headers: hub });
  assert.deepEqual([reply.statusCode, reply.json()], [404, commuteOff]);
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "commute"));
  assert.equal("commute" in (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json(), false);
});

test("with it on GET /commute gives the month, takes a month asked for, refuses any other, and the wall's token can't read it", async () => {
  const app = await appWith({ COMMUTE_STATS: "on" });
  const reply = await app.inject({ method: "GET", url: "/commute", headers: hub });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  const body = reply.json();
  assert.match(body.month, /^\d{4}-\d\d$/);
  assert.deepEqual([body.stats.journeys, body.lateFrom, body.trams, body.months.length], [0, 5, "not counted", 6]);
  assert.equal((await app.inject({ method: "GET", url: "/commute?month=2026-11", headers: hub })).json().month, "2026-11");
  const bad = await app.inject({ method: "GET", url: "/commute?month=november", headers: hub });
  assert.deepEqual([bad.statusCode, bad.json()], [400, monthShape]);
  assert.equal((await app.inject({ method: "GET", url: "/commute", ...wall })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().commute, true);
});

test("the commute page opens on the wall with its details, and in guest mode it's hidden", async () => {
  const app = await appWith({ COMMUTE_STATS: "on" });
  assert.ok((await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "commute"));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "commute", by: "words" } })).statusCode, 200);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages;
  assert.deepEqual(listed.find((page: { id: string }) => page.id === "commute"), { id: "commute", title: "Your commute", say: ["show me my commute", "show me the commute", "show me my commute stats"], private: true });
  const details = await app.inject({ method: "GET", url: "/wall/pages/commute", ...wall });
  assert.equal(details.statusCode, 200);
  assert.equal(details.json().details.kind, "commute");
  const guest = await appWith({ COMMUTE_STATS: "on" }, true);
  assert.notEqual((await guest.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "commute", by: "words" } })).statusCode, 200);
});
