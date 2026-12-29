import assert from "node:assert/strict";
import { test } from "node:test";
import { findListed, listing } from "../wall/test-list.js";
import { alwaysPrivate } from "../wall/tabs.js";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { DayMap } from "../daymap/daymap.js";
import { createDayTally } from "../daymap/tally.js";
import type { Location } from "../location/location.js";
import { createModes } from "../modes/modes.js";
import { londonNow } from "../trains/alerts.js";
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

test("commute stats are there with the train alerts, whatever a line left for COMMUTE_STATS says", () => {
  for (const left of [undefined, "on", "off", "yes"]) {
    assert.deepEqual(readConfig({ ...fewest, COMMUTE_STATS: left }).commute, { on: true }, `${left}`);
    assert.equal(readConfig({ ...fewest, TRAIN_ALERTS: "off", COMMUTE_STATS: left }).commute, undefined, `${left}`);
  }
});

test("the commute page is private in guest mode, listed or not, and once only", () => {
  assert.ok(!readConfig({ ...fewest, TRAIN_ALERTS: "off" }).wall.privatePages.includes("commute"));
  assert.deepEqual(readConfig(fewest).wall.privatePages, ["commute", "wrapped", "roadmap", "model", "shared", ...alwaysPrivate]);
  assert.deepEqual(readConfig({ ...fewest, WALL_PRIVATE_PAGES: "deals,commute" }).wall.privatePages, ["deals", "commute", "wrapped", "roadmap", "model", "shared", ...alwaysPrivate]);
});

test("without the train alerts GET /commute is a 404 that says how, the page isn't listed and the features list doesn't say commute", async () => {
  const app = await appWith({ TRAIN_ALERTS: "off" });
  const reply = await app.inject({ method: "GET", url: "/commute", headers: hub });
  assert.deepEqual([reply.statusCode, reply.json()], [404, commuteOff]);
  assert.equal(findListed((await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages, "commute"), undefined);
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
  assert.deepEqual(findListed((await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages, "commute"), listing("commute", true));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "commute", by: "words" } })).statusCode, 200);
  const details = await app.inject({ method: "GET", url: "/wall/pages/commute", ...wall });
  assert.equal(details.statusCode, 200);
  assert.equal(details.json().details.kind, "commute");
  const guest = await appWith({ COMMUTE_STATS: "on" }, true);
  assert.notEqual((await guest.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "commute", by: "words" } })).statusCode, 200);
});

test("the commute the train alerts fill in is the one that's shown and forgotten, and it's told how long the ride took", async () => {
  const day = londonNow(new Date()).day;
  const at = (clock: string) => new Date(Date.parse(`${day}T${clock}:00Z`) - (londonNow(new Date(`${day}T12:00:00Z`)).minutes - 720) * 60_000);
  const config = readConfig({ ...fewest, LOCATION: "on", LOCATION_TOKEN: "location-token-0123456789abcdef0123", DAY_MAP: "on", PRIVACY: "on", PRIVACY_FORGET: "on", LEAVE_NUDGE: "off" });
  const file = join(await mkdtemp(join(tmpdir(), "commute-one-")), "commute.json");
  const commute = createCommute([{ way: "morning", start: 420, end: 510, from: 405, until: 570, walk: null, planned: "07:14", walkTo: 0 }], { file });
  const dayMap = { start: () => undefined, stop: () => undefined, whole: async () => ({ view: { day }, legs: [{ kind: "ride", from: 434, to: 466, metres: 9_000 }], places: [] }) } as unknown as DayMap;
  const app = await buildApp({ logger: false, config, commute, dayMap, dayTally: createDayTally({ folder: null }), location: {} as Location });
  assert.equal((await app.inject({ url: "/commute", headers: hub })).json().journeys.length, 0);
  commute.see("morning", { trains: [{ leaves: "07:14", expected: "On time", cancelled: false, arrives: null, arrivesExpected: null, platform: "2" }], connections: null }, at("07:00"));
  assert.equal(await commute.tick(at("09:31")), 1);
  const [journey] = (await app.inject({ url: "/commute", headers: hub })).json().journeys;
  assert.deepEqual([journey.day, journey.taken, journey.ride], [day, "07:14", 32]);
  assert.equal((await app.inject({ method: "POST", url: "/privacy/commute/forget", cookies: { hub_token: fewest.API_TOKEN }, payload: { yes: "commute" } })).statusCode, 200);
  assert.deepEqual([(await commute.kept()).journeys, await readFile(file, "utf8")], [0, '{"journeys":[]}\n']);
  const server = await readFile(new URL("../../../src/server.ts", import.meta.url), "utf8");
  assert.match(server, /await buildApp\(\{[^\n]*\bcommute\b/, "the hub hands over the one it fills in, never leaves the app to make a second");
});
