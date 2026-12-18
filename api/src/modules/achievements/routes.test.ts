import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import type { Steam } from "../steam/types.js";
import { steamOf } from "../games/stand-in.js";
import { titleFor } from "../events/feed.js";
import { createAchievements } from "./watch.js";
import { achievementsOff, afterWrong } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const steamOn = { STEAM: "on", STEAM_API_KEY: "AAAABBBBCCCCDDDDEEEEFFFF00001111", STEAM_ID: "76561190000000077" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wall = { cookies: { wall_token: fewest.WALL_TOKEN } };

async function appWith(env: Record<string, string>, mode: "normal" | "bedtime" | "guest" | "away" = "normal") {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (mode !== "normal") await modes.set({ mode, until: null, by: "phone" }, new Date());
  let read = steamOf(null);
  const steam: Steam = { read: () => read, refresh: async () => read, start: () => undefined, stop: () => undefined };
  const achievements = createAchievements({ readers: { steam: () => read }, quiet: () => ["bedtime", "away", "guest"].includes(modes.view().mode) });
  achievements.tick();
  read = steamOf(null, [{ appid: 440, name: "Test Fortress", unlocked: 1, total: 9, at: new Date().toISOString(), latest: [{ apiname: "WIN", name: "Won one", unlockedAt: new Date(Date.now() + 1000).toISOString() }] }]);
  achievements.tick();
  return buildApp({ logger: false, config, modes, steam, achievements });
}

test("ACHIEVEMENTS is left out unless set to on, and anything else is refused", () => {
  assert.equal(readConfig(fewest).achievements, undefined);
  assert.deepEqual(readConfig({ ...fewest, ACHIEVEMENTS: "on" }).achievements, { on: true });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...fewest, ACHIEVEMENTS: value }), { message: "Settings in api/.env with a value that isn't allowed: ACHIEVEMENTS (off or on)" }, value);
});

test("with ACHIEVEMENTS off, or on with neither Steam nor Xbox, GET /achievements is a 404 and the picture has no sparks", async () => {
  for (const env of [steamOn, { ACHIEVEMENTS: "on" }]) {
    const app = await appWith(env);
    const reply = await app.inject({ method: "GET", url: "/achievements", headers: hub });
    assert.deepEqual([reply.statusCode, reply.json()], [404, achievementsOff]);
  }
  assert.equal("sparks" in (await (await appWith(steamOn)).inject({ method: "GET", url: "/wall", ...wall })).json(), false);
});

test("with ACHIEVEMENTS and Steam on, the hub's token reads the news after a seq, the wall's can't, and the wall's picture carries the sparks in every mode, bedtime and away too, so the wall sees them and drops them", async () => {
  const app = await appWith({ ...steamOn, ACHIEVEMENTS: "on" });
  const reply = await app.inject({ method: "GET", url: "/achievements?after=0", headers: hub });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  const body = reply.json();
  assert.deepEqual([body.seq, body.quiet, body.news.map((one: { name: string }) => one.name)], [body.news[0].seq, false, ["Won one"]]);
  assert.deepEqual(Object.keys(body.news[0]), ["seq", "platform", "game", "name", "unlockedAt", "seenAt"]);
  assert.deepEqual((await app.inject({ method: "GET", url: `/achievements?after=${body.seq}`, headers: hub })).json().news, []);
  for (const after of ["-1", "x", "1.5", "1234567890123"]) assert.deepEqual([(await app.inject({ method: "GET", url: `/achievements?after=${after}`, headers: hub })).statusCode], [400], after);
  assert.deepEqual((await app.inject({ method: "GET", url: "/achievements?after=x", headers: hub })).json(), afterWrong);
  for (const auth of [{ headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } }, wall, {}]) assert.equal((await app.inject({ method: "GET", url: "/achievements", ...auth })).statusCode, 401);
  const picture = (await app.inject({ method: "GET", url: "/wall", ...wall })).json();
  assert.deepEqual(picture.sparks, [{ seq: body.seq, platform: "steam", game: "Test Fortress", name: "Won one" }]);
  for (const mode of ["bedtime", "away"] as const) {
    const { sparks } = (await (await appWith({ ...steamOn, ACHIEVEMENTS: "on" }, mode)).inject({ method: "GET", url: "/wall", ...wall })).json() as { sparks: { name: string }[] };
    assert.deepEqual(sparks.map((one) => one.name), ["Won one"], mode);
  }
  const guest = await appWith({ ...steamOn, ACHIEVEMENTS: "on" }, "guest");
  assert.equal((await guest.inject({ method: "GET", url: "/achievements", headers: hub })).json().quiet, true, "in guest mode Jarvis is told to keep it to himself");
  assert.equal((await guest.inject({ method: "GET", url: "/wall", ...wall })).json().sparks.length, 1, "the wall still sparks in guest mode: Phil named bedtime and standby only");
});

test("the feed's title says the platform and how many, never a name", () => {
  assert.equal(titleFor("game.achievement", { platform: "steam", count: 1 }), "A Steam achievement unlocked");
  assert.equal(titleFor("game.achievement", { platform: "xbox", count: 1 }), "An Xbox achievement unlocked");
  assert.equal(titleFor("game.achievement", { platform: "xbox", count: 3 }), "3 Xbox achievements unlocked");
});
