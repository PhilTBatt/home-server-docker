import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import type { Devices } from "../devices/devices.js";
import type { Steam } from "../steam/types.js";
import { steamOf } from "./stand-in.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const steamOn = { STEAM: "on", STEAM_API_KEY: "AAAABBBBCCCCDDDDEEEEFFFF00001111", STEAM_ID: "76561190000000077" };
const wall = { cookies: { wall_token: fewest.WALL_TOKEN } };
const shown = steamOf({ appid: 440, name: "Test Fortress", since: "2026-11-29T19:05:00.000Z" });
const heard = (at: number): Steam["read"] => () => ({ ...shown, now: { ...(shown.now as NonNullable<typeof shown.now>), at: new Date(at).toISOString() } });
const steam: Steam = { read: heard(Date.now()), refresh: async () => shown, start: () => undefined, stop: () => undefined };

async function appIn(mode: "gaming" | "normal", env: Record<string, string>) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (mode === "gaming") await modes.set({ mode: "gaming", until: null, by: "voice" }, new Date());
  return buildApp({ logger: false, config, modes, steam });
}

test("with WALL_GAME_CARD and Steam on, the wall's picture in gaming mode says what's playing and since when, read from the Steam reader the hub already has", async () => {
  const picture = (await (await appIn("gaming", { ...steamOn, WALL_GAME_CARD: "on" })).inject({ method: "GET", url: "/wall", ...wall })).json();
  assert.equal(picture.mode, "gaming");
  assert.deepEqual(picture.game, { platform: "steam", name: "Test Fortress", since: "2026-11-29T19:05:00.000Z" });
  assert.equal((await (await appIn("normal", { ...steamOn, WALL_GAME_CARD: "on" })).inject({ method: "GET", url: "/wall", ...wall })).json().game, null, "outside gaming mode, null");
});

test("WALL_GAME_CARD off leaves the picture as it was, and without Steam or Xbox there's nothing to read", async () => {
  assert.equal("game" in (await (await appIn("gaming", steamOn)).inject({ method: "GET", url: "/wall", ...wall })).json(), false);
  assert.equal((await (await appIn("gaming", { WALL_GAME_CARD: "on" })).inject({ method: "GET", url: "/wall", ...wall })).json().game, null);
});

test("with DEVICES on and no account read, the card says Xbox on from a console the devices scout sees online (patch 99), and a real game comes first", async () => {
  const devices: Devices = { check: async () => undefined, page: async () => Promise.reject(new Error("unused")), name: async () => "ok", consoleOn: () => ({ name: "", since: "2026-11-29T19:30:00.000Z" }) };
  const config = readConfig({ ...fewest, DEVICES: "on", WALL_GAME_CARD: "on" });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  await modes.set({ mode: "gaming", until: null, by: "voice" }, new Date());
  const alone = (await (await buildApp({ logger: false, config, modes, devices })).inject({ method: "GET", url: "/wall", ...wall })).json();
  assert.deepEqual(alone.game, { platform: "console", name: "Xbox on", since: "2026-11-29T19:30:00.000Z" });
  const withSteam = readConfig({ ...fewest, ...steamOn, DEVICES: "on", WALL_GAME_CARD: "on" });
  const both = (await (await buildApp({ logger: false, config: withSteam, modes, devices, steam })).inject({ method: "GET", url: "/wall", ...wall })).json();
  assert.equal(both.game.platform, "steam");
  const quiet = (await (await buildApp({ logger: false, config: withSteam, modes, devices, steam: { ...steam, read: heard(Date.now() - 20 * 60_000) } })).inject({ method: "GET", url: "/wall", ...wall })).json();
  assert.equal(quiet.game.platform, "console", "Steam last answered twenty minutes ago, so its game isn't said to be on");
});
