import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { londonNow } from "../trains/alerts.js";
import { createCountdowns } from "./countdowns.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };

async function store() {
  return createCountdowns({ file: join(await mkdtemp(join(tmpdir(), "p233-countdowns-app-")), "countdowns.json") });
}

function daysFromToday(days: number): string {
  const today = londonNow(new Date()).day;
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

test("COUNTDOWNS is left out unless set to on, isn't a feature or a switch chore, and anything else is refused in the usual words", () => {
  assert.ok(!("countdowns" in readConfig(fewest)));
  assert.ok(!("countdowns" in readConfig({ ...fewest, COUNTDOWNS: "off" })));
  assert.deepEqual(readConfig({ ...fewest, COUNTDOWNS: "on" }).countdowns, { on: true });
  assert.equal(Object.keys(readConfig({ ...fewest, COUNTDOWNS: "on" }).features).length, 23);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...fewest, COUNTDOWNS: value }), { message: "Settings in api/.env with a value that isn't allowed: COUNTDOWNS (off or on)" }, value);
});

test("with COUNTDOWNS off, every /countdowns route is a 404 saying how to switch it on, the phone isn't told and the wall's picture has no countdowns", async () => {
  const app = await buildApp({ logger: false, config: readConfig(fewest), countdowns: await store() });
  for (const [method, url] of [["GET", "/countdowns"], ["POST", "/countdowns"], ["DELETE", "/countdowns/00000001"]] as const) {
    const reply = await app.inject({ method, url, headers: hub, payload: method === "POST" ? { name: "Christmas", day: 25, month: 12 } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Countdowns are switched off: set COUNTDOWNS to on in api/.env" }], `${method} ${url}`);
  }
  assert.equal("countdowns" in (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json(), false);
  assert.equal("countdowns" in (await app.inject({ method: "GET", url: "/wall", headers: wall })).json(), false);
});

test("with COUNTDOWNS on, the hub's token sets, lists and cancels, the wall's token can't, the phone is told, and the wall's picture carries the soonest", async () => {
  const app = await buildApp({ logger: false, config: readConfig({ ...fewest, COUNTDOWNS: "on" }), countdowns: await store() });
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().countdowns, true);
  for (const auth of [{ headers: wall }, { cookies: { wall_token: fewest.WALL_TOKEN } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/countdowns", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/countdowns", payload: { name: "x", day: 1 }, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "DELETE", url: "/countdowns/00000001", ...auth })).statusCode, 401);
  }
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall", headers: wall })).json().countdowns, []);
  const date = daysFromToday(12);
  const set = await app.inject({ method: "POST", url: "/countdowns", headers: hub, payload: { name: "Example trip", date } });
  assert.deepEqual([set.statusCode, set.json().countdown.days], [201, 12]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall", headers: wall })).json().countdowns, [{ name: "Example trip", date, days: 12 }]);
  const listed = (await app.inject({ method: "GET", url: "/countdowns", headers: hub })).json();
  assert.equal(listed.countdowns.length, 1);
  assert.equal((await app.inject({ method: "DELETE", url: `/countdowns/${listed.countdowns[0].id}`, headers: hub })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall", headers: wall })).json().countdowns, []);
});
