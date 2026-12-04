import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Network } from "../network/network.js";
import type { WallSources } from "../wall/picture.js";
import type { WhoHome } from "./home.js";

const wallToken = "test-wall-token-0123456789abcdef0123";
const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", WALL_STANDBY: "20", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off", NETWORK_TAILSCALE: "on", TAILSCALE_CLIENT_ID: "test-client-id", TAILSCALE_CLIENT_SECRET: "test-client-secret" };
const wallSources: Partial<WallSources> = { doctor: async () => ({ state: "ok", summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
const network: Network = { page: async () => ({ kind: "network", guest: false, adguard: { state: "off", why: null, queries: null, blocked: null, statsHours: null, logCapped: false }, tailscale: { state: "ok", why: null }, devices: [] }) };

async function wallPicture(more: Record<string, string>, whoHome?: WhoHome) {
  const app = await buildApp({ logger: false, config: readConfig({ ...env, ...more }), wallSources, network, whoHome });
  const response = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
  await app.close();
  assert.equal(response.statusCode, 200);
  return response.json() as Record<string, unknown>;
}

test("the wall's picture carries arrived, a whole number of arrivals, only with WHO_HOME=on", async () => {
  const counted: WhoHome = { arrivals: () => 3, settled: async () => {} };
  const on = await wallPicture({ WHO_HOME: "on", HOME_PHONE: "Phone" }, counted);
  assert.equal(on.arrived, 3);
  assert.ok(Number.isSafeInteger(on.arrived));
  const off = await wallPicture({ WHO_HOME: "off", HOME_PHONE: "Phone" }, counted);
  assert.equal("arrived" in off, false, "off: the picture has no arrived");
  const unset = await wallPicture({});
  assert.equal("arrived" in unset, false);
  assert.deepEqual(Object.keys(off).sort(), Object.keys(unset).sort());
});

test("the phone's name never reaches the wall's picture", async () => {
  const picture = await wallPicture({ WHO_HOME: "on", HOME_PHONE: "Secret-Phone-Name" }, { arrivals: () => 0, settled: async () => {} });
  assert.doesNotMatch(JSON.stringify(picture), /secret-phone-name/i);
  assert.equal(picture.arrived, 0);
});
