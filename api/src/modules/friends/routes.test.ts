import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import type { Steam } from "../steam/types.js";
import { steamOf } from "../games/stand-in.js";
import { friendsOff } from "./routes.js";
import type { Friends, FriendsRead } from "./types.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const steamOn = { STEAM: "on", STEAM_API_KEY: "AAAABBBBCCCCDDDDEEEEFFFF00001111", STEAM_ID: "76561190000000077" };
const r9 = { WALL_PREACT: "on", WALL_GAMES_R9: "on", WALL_GAME_CARD: "on" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wall = { cookies: { wall_token: fewest.WALL_TOKEN } };
const shown = steamOf({ appid: 440, name: "Test Fortress", since: "2026-11-29T19:05:00.000Z" });
const steam: Steam = { read: () => shown, refresh: async () => shown, start: () => undefined, stop: () => undefined };
const answer: FriendsRead = { at: "2026-11-30T20:00:00.000Z", accounts: [{ platform: "steam", state: "ok", why: null, online: 2, friends: 9, checked: 9 }], online: [{ platform: "steam", name: "Player One", state: "online", game: "Test Fortress", sameGame: true }, { platform: "steam", name: "Player Two", state: "away", game: null, sameGame: false }], more: 0 };

function counted(): { friends: Friends; asked: () => number } {
  let asked = 0;
  return {
    friends: {
      read: () => answer,
      fresh: async () => {
        asked++;
        return answer;
      },
    },
    asked: () => asked,
  };
}

async function appIn(mode: "gaming" | "normal" | "guest", env: Record<string, string>, friends?: Friends) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (mode !== "normal") await modes.set({ mode, until: null, by: "phone" }, new Date());
  return buildApp({ logger: false, config, modes, steam, ...(friends === undefined ? {} : { friends }) });
}

test("GET /friends is a 404 that names the switch while GAMES_FRIENDS is off, or on without Steam or Xbox", async () => {
  for (const env of [steamOn, { GAMES_FRIENDS: "on" }]) {
    const reply = await (await appIn("normal", env)).inject({ method: "GET", url: "/friends", headers: hub });
    assert.equal(reply.statusCode, 404);
    assert.deepEqual(reply.json(), friendsOff);
  }
});

test("with GAMES_FRIENDS on, GET /friends answers with the hub's token (never the wall's), uncached by the browser", async () => {
  const one = counted();
  const app = await appIn("normal", { ...steamOn, GAMES_FRIENDS: "on" }, one.friends);
  const reply = await app.inject({ method: "GET", url: "/friends", headers: hub });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  assert.deepEqual(reply.json(), answer);
  assert.equal((await app.inject({ method: "GET", url: "/friends", ...wall })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/friends" })).statusCode, 401);
});

test("the wall's picture carries friends only with GAMES_FRIENDS, WALL_GAMES_R9 and WALL_PREACT on, and only in gaming mode; guest mode never asks", async () => {
  const on = counted();
  const gaming = (await (await appIn("gaming", { ...steamOn, ...r9, GAMES_FRIENDS: "on" }, on.friends)).inject({ method: "GET", url: "/wall", ...wall })).json();
  assert.equal(gaming.gamesR9, true);
  assert.deepEqual(gaming.friends, { on: 2, off: 7, stars: [{ platform: "steam", name: "Player One", state: "online", game: "Test Fortress", same: true }, { platform: "steam", name: "Player Two", state: "away", game: null, same: false }] });
  assert.equal(on.asked(), 1);
  for (const mode of ["normal", "guest"] as const) {
    const other = counted();
    const picture = (await (await appIn(mode, { ...steamOn, ...r9, GAMES_FRIENDS: "on" }, other.friends)).inject({ method: "GET", url: "/wall", ...wall })).json();
    assert.equal(picture.friends, null, mode);
    assert.equal(other.asked(), 0, `${mode}: friends aren't asked`);
    assert.ok(!JSON.stringify(picture).includes("Player One"), mode);
  }
});

test("with any of the switches off, the picture has no friends key and nothing is asked; with WALL_GAMES_R9 off it's as before", async () => {
  for (const env of [{ ...steamOn, GAMES_FRIENDS: "on", WALL_GAME_CARD: "on" } as Record<string, string>, { ...steamOn, GAMES_FRIENDS: "on", WALL_GAMES_R9: "on", WALL_GAME_CARD: "on" }, { ...steamOn, GAMES_FRIENDS: "on", WALL_PREACT: "on", WALL_GAME_CARD: "on" }, { ...steamOn, ...r9 }]) {
    const one = counted();
    const picture = (await (await appIn("gaming", env, one.friends)).inject({ method: "GET", url: "/wall", ...wall })).json();
    assert.equal("friends" in picture, false, JSON.stringify(env));
    assert.equal(one.asked(), 0);
    assert.equal("gamesR9" in picture, env.WALL_GAMES_R9 === "on" && env.WALL_PREACT === "on", JSON.stringify(env));
  }
});
