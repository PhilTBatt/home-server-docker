import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { builtInHub } from "../../built-in.js";
import { checkSettings } from "../../check-settings.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import type { Devices } from "../devices/devices.js";
import type { Steam } from "../steam/types.js";
import { notSwitches, settingNames, startProblems } from "../settings/check.js";
import { hubSettings } from "../settings/registry.js";
import { steamOf } from "./stand-in.js";

const gone = "WALL_GAME_CARD";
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

test("the old look's card of what's being played is gone: whatever a leftover WALL_GAME_CARD line says, the hub starts, nothing is said about it and the wall's picture has no game, in gaming mode or out of it", async () => {
  const wanted = readConfig({ ...fewest, ...steamOn });
  for (const left of ["on", "off", "", "maybe", " on ", "ON", "0", "sk-not-a-key"]) {
    const env = { ...fewest, ...steamOn, [gone]: left };
    assert.deepEqual(readConfig(env), wanted, left);
    assert.deepEqual(checkSettings(env), checkSettings({ ...fewest, ...steamOn }), left);
    assert.deepEqual(startProblems(env), [], left);
  }
  for (const mode of ["gaming", "normal"] as const) {
    const picture = (await (await appIn(mode, { ...steamOn, [gone]: "on" })).inject({ method: "GET", url: "/wall", ...wall })).json();
    assert.equal(picture.mode, mode);
    assert.equal("game" in picture, false, mode);
    assert.ok(!JSON.stringify(picture).includes("Test Fortress"), mode);
  }
  assert.deepEqual([settingNames.has(gone), hubSettings.some((entry) => entry.key === gone), notSwitches.includes(gone), (builtInHub as readonly string[]).includes(gone)], [false, false, false, false], "it's on no list, so no page offers it and no chore writes it");
});

test("with Steam saying nothing, the new look's games page still says something is on the Xbox from a console the devices scout sees online (patch 99), and a real game comes first", async () => {
  const devices: Devices = { check: async () => undefined, page: async () => Promise.reject(new Error("unused")), name: async () => "ok", consoleOn: () => ({ name: "", since: "2026-11-29T19:30:00.000Z" }) };
  const config = readConfig({ ...fewest, ...steamOn });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const page = async (read: Steam["read"]) => {
    const app = await buildApp({ logger: false, config, modes, devices, steam: { ...steam, read } });
    const opened = await app.inject({ method: "POST", url: "/wall/page", headers: { authorization: `Bearer ${fewest.API_TOKEN}` }, payload: { page: "games", by: "words" } });
    assert.equal(opened.statusCode, 200, opened.body);
    const reply = await app.inject({ method: "GET", url: "/wall/look/games", ...wall });
    assert.equal(reply.statusCode, 200);
    return JSON.stringify(reply.json());
  };
  const on = await page(heard(Date.now()));
  assert.ok(on.includes("Test Fortress") && !on.includes("Something on the Xbox"));
  const quiet = await page(heard(Date.now() - 20 * 60_000));
  assert.ok(quiet.includes("Something on the Xbox") && !quiet.includes("Test Fortress"), `Steam last answered twenty minutes ago, so its game isn't said to be on: ${quiet.slice(0, 900)}`);
});
