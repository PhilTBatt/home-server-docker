import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { fiveASideCallers, fiveASideDay, fiveASideGuest, fiveASideLocked, fiveASideShape } from "./routes.js";
import { createFiveASide, dayAllowed, lastRow, mostScores, playedDay, readScoresFile, scoreWords } from "./scores.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", LOCKDOWN: "on", PRIVACY: "on", PRIVACY_FORGET: "on" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${env.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${env.WALL_TOKEN}` };
const phone = { hub_token: env.API_TOKEN };
const at = new Date("2026-12-22T21:10:00.000Z");

const fileIn = async () => join(await mkdtemp(join(tmpdir(), "five-")), "five-a-side.json");

async function appWith() {
  const config = readConfig(env);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "five-lock-"))) });
  await lockdown.load();
  const file = await fileIn();
  const app = await buildApp({ logger: false, config, modes, lockdown, fiveASideFile: file });
  return { app, modes, lockdown, file };
}

test("a score is said the way he'd say it, his goals first", () => {
  assert.deepEqual([{ us: 7, them: 5 }, { us: 4, them: 6 }, { us: 3, them: 3 }].map(scoreWords), ["won 7\u20135", "lost 4\u20136", "drew 3\u20133"]);
  const score = (day: string) => ({ day, us: 7, them: 5, at: at.toISOString() });
  assert.deepEqual([lastRow(score("2026-12-15"), at), lastRow(score("2026-12-01"), at), lastRow(score("2026-12-21"), at), lastRow(null, at)], [["Last week", "won 7\u20135"], ["Last time", "won 7\u20135"], ["Last time", "won 7\u20135"], null]);
});

test("a score told after midnight is for the night before, and one can go two weeks back but never ahead", () => {
  assert.deepEqual([playedDay(at), playedDay(new Date("2026-12-23T00:40:00Z")), playedDay(new Date("2026-12-23T04:00:00Z"))], ["2026-12-22", "2026-12-22", "2026-12-23"]);
  assert.deepEqual(["2026-12-22", "2026-12-08", "2026-12-07", "2026-12-23"].map((day) => dayAllowed(day, at)), [true, true, false, false]);
});

test("one score a day is kept, a second corrects it, the newest is last, and it's all still there after a restart, in a private file", async () => {
  const file = await fileIn();
  const scores = createFiveASide({ file });
  await scores.note({ us: 7, them: 5, day: "2026-12-15" }, at);
  assert.equal((await scores.note({ us: 6, them: 3, day: "2026-12-22" }, at)).changed, true);
  assert.equal((await scores.note({ us: 6, them: 4, day: "2026-12-22" }, at)).changed, true);
  assert.equal((await scores.note({ us: 6, them: 4, day: "2026-12-22" }, at)).changed, false);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const again = createFiveASide({ file });
  const view = await again.view(at);
  assert.deepEqual([view.last?.us, view.last?.them, view.games.length, view.won, view.lost, view.drawn], [6, 4, 2, 2, 0, 0]);
  assert.deepEqual([(await again.on("2026-12-22"))?.them, (await again.before("2026-12-22"))?.day, await again.on("2026-12-16")], [4, "2026-12-15", null]);
});

test("a file that isn't the right shape is never written over, and a save that fails changes nothing", async () => {
  const file = await fileIn();
  await writeFile(file, '{"games":[{"day":"2026-12-22","us":6,"them":4}]}');
  const scores = createFiveASide({ file });
  await assert.rejects(scores.view(at));
  await assert.rejects(scores.note({ us: 1, them: 0, day: "2026-12-22" }, at));
  assert.match(await readFile(file, "utf8"), /"us":6/);
  const game = { day: "2026-12-22", us: 6, them: 4, at: at.toISOString() };
  for (const bad of ["x", "[]", '{"games":{}}', JSON.stringify({ games: [game, game] }), JSON.stringify({ games: [{ ...game, us: 51 }] }), JSON.stringify({ games: [{ ...game, day: "2026-02-30" }] }), JSON.stringify({ games: [{ ...game, who: "x" }] }), JSON.stringify({ games: Array.from({ length: mostScores + 1 }, () => game) })]) assert.equal(readScoresFile(bad), null, bad.slice(0, 60));
  const failing = createFiveASide({ file: await fileIn(), save: async () => { throw new Error("full"); } });
  await assert.rejects(failing.note({ us: 1, them: 0, day: "2026-12-22" }, at));
  assert.equal((await failing.view(at)).last, null);
});

test("the phone, the hub's token and Jarvis can note and read a score; the wall can't, and an odd one is refused", async () => {
  const { app } = await appWith();
  const noted = await app.inject({ method: "POST", url: "/five-a-side", headers: jarvis, payload: { us: 6, them: 4 } });
  assert.deepEqual([noted.statusCode, noted.json().result, noted.json().again], [201, "won", false]);
  assert.equal((await app.inject({ method: "POST", url: "/five-a-side", cookies: phone, payload: { us: 6, them: 4 } })).statusCode, 200);
  assert.equal((await app.inject({ url: "/five-a-side", headers: hub })).json().last.us, 6);
  for (const method of ["GET", "POST"] as const) assert.ok([401, 403].includes((await app.inject({ method, url: "/five-a-side", headers: wall, payload: method === "POST" ? { us: 1, them: 0 } : undefined })).statusCode));
  for (const payload of [{}, { us: 6 }, { us: "6", them: 4 }, { us: 6.5, them: 4 }, { us: -1, them: 4 }, { us: 51, them: 4 }, { us: 6, them: 4, who: "x" }, { us: 6, them: 4, day: "yesterday" }]) assert.deepEqual([(await app.inject({ method: "POST", url: "/five-a-side", headers: hub, payload })).statusCode, (await app.inject({ method: "POST", url: "/five-a-side", headers: hub, payload })).json()], [400, fiveASideShape], JSON.stringify(payload));
  assert.deepEqual((await app.inject({ method: "POST", url: "/five-a-side", headers: hub, payload: { us: 6, them: 4, day: "2020-01-01" } })).json(), fiveASideDay);
  assert.match(fiveASideCallers.error, /never by the wall/);
  await app.close();
});

test("in guest mode and in lockdown nothing is read or noted", async () => {
  const { app, modes, lockdown } = await appWith();
  await app.inject({ method: "POST", url: "/five-a-side", headers: hub, payload: { us: 6, them: 4 } });
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  for (const method of ["GET", "POST"] as const) {
    const reply = await app.inject({ method, url: "/five-a-side", headers: jarvis, payload: method === "POST" ? { us: 1, them: 0 } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [409, fiveASideGuest], method);
  }
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  await lockdown.lock("phone", new Date());
  for (const method of ["GET", "POST"] as const) {
    const reply = await app.inject({ method, url: "/five-a-side", headers: hub, payload: method === "POST" ? { us: 1, them: 0 } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [423, fiveASideLocked], method);
  }
  await app.close();
});

test("the scores are under what the hub knows about him, counted, and forgotten from there", async () => {
  const { app, file } = await appWith();
  await app.inject({ method: "POST", url: "/five-a-side", headers: hub, payload: { us: 6, them: 4 } });
  const row = (await app.inject({ url: "/privacy", headers: hub })).json().stores.find((one: { id: string }) => one.id === "five-a-side");
  assert.deepEqual([row.title, row.place, row.items, row.unit, row.bytes > 0], ["Your five-a-side scores", "disk", 1, "games", true]);
  assert.equal((await app.inject({ method: "POST", url: "/privacy/five-a-side/forget", cookies: phone, payload: { yes: "five-a-side" } })).statusCode, 200);
  assert.equal(await readFile(file, "utf8"), '{"games":[]}\n');
  await app.close();
});
