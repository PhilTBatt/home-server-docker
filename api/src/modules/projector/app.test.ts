import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { lockWith } from "../notify/notifier.js";
import { pauseChoresWith } from "../chores/chores.js";
import type { Modes } from "../modes/modes.js";
import { createLgTv, createTvGate, lgWordsFor, readLgPairing } from "./lg.js";
import { createLgStandIn, type LgStandIn } from "./lg-stand-in.js";
import { lgUris } from "./lg-talk.js";
import { lgGuest, lgLocked, noProjector, type TvRemote } from "./routes.js";
import { createKeptStore } from "./store.js";

const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "EVENTS", "MORNING", "SWITCHES"];
const jarvisToken = "test-jarvis-token-0123456789abcdef0123";
const wallToken = "test-wall-token-0123456789abcdef0123";
const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: jarvisToken, QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])), MODES: "on", LOCKDOWN: "on", WALL: "on", WALL_TOKEN: wallToken, PROJECTOR: "on", PROJECTOR_TVS: "lg:bedroom@192.168.1.31", PROJECTOR_OPEN_HUB: "on", HUB_HOSTNAME: "example-server" };
const phone = { hub_token: env.API_TOKEN };
const jarvis = { authorization: `Bearer ${jarvisToken}` };
const stands: LgStandIn[] = [];
after(async () => {
  lockWith(undefined);
  pauseChoresWith(undefined);
  for (const one of stands) await one.close();
});

async function built() {
  const tv = await createLgStandIn();
  stands.push(tv);
  const folder = await mkdtemp(join(tmpdir(), "lg-app-"));
  const gate = createTvGate();
  const remote = createLgTv({ host: "192.168.1.31", store: createKeptStore(readLgPairing, folder, () => 1, "tv-bedroom.json"), words: lgWordsFor("bedroom", "tv-bedroom.json"), gate, connect: tv.connect, wake: async () => true });
  const bedroom: TvRemote = { id: "bedroom", name: "bedroom", kind: "lg", gate, remote };
  let mode = "normal";
  const modes = { view: () => ({ mode, since: "2026-12-25T10:00:00Z", until: null, by: "phone", overriddenAt: null }), watch: () => {}, onChange: () => {} } as unknown as Modes;
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "lg-lock-"))) });
  await lockdown.load();
  const app = await buildApp({ logger: false, config: readConfig(env), tvs: [bedroom], modes, lockdown });
  return { app, tv, remote, lockdown, setMode: (next: string) => void (mode = next) };
}

async function pairedApp() {
  const made = await built();
  assert.equal((await made.app.inject({ method: "POST", url: "/projector/tvs/bedroom/pair", cookies: phone })).statusCode, 202);
  for (let tries = 0; tries < 2_000 && made.remote.status().busy !== null; tries++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(made.remote.status().paired, true);
  return made;
}

test("with an LG TV and no projector the hub starts, the phone pairs it and opens the wall on it, and Jarvis's words reach the same routes", async () => {
  const { app, tv } = await pairedApp();
  const features = (await app.inject({ method: "GET", url: "/system/features", cookies: phone })).json();
  assert.deepEqual([features.tvs, features.tvsOnly], [true, true]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/projector", cookies: phone })).json(), noProjector);
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/open", cookies: phone })).json(), { opened: true, told: true });
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/open", headers: jarvis, payload: {} })).json(), { opened: true, told: true });
  assert.deepEqual(new Set(tv.heard.filter((one) => one.uri === lgUris.open).map((one) => one.payload.target)), new Set(["https://example-server/wall.html"]));
  assert.deepEqual((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/power", headers: jarvis, payload: { on: false } })).json(), { sent: true, was: true, on: false });
  assert.equal((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/forget", headers: jarvis })).statusCode, 403);
  await app.close();
});

test("the wall's own token, a stranger and an address of someone's choosing get nowhere near the TV", async () => {
  const { app, tv } = await pairedApp();
  const before = tv.sockets();
  for (const headers of [{ authorization: `Bearer ${wallToken}` }, {}]) assert.equal((await app.inject({ method: "POST", url: "/projector/tvs/bedroom/open", headers })).statusCode, 401);
  assert.equal(tv.sockets(), before);
  await app.inject({ method: "POST", url: "/projector/tvs/bedroom/open", cookies: phone, payload: { url: "https://example.com/", target: "https://example.com/" } });
  assert.deepEqual(tv.heard.filter((one) => one.uri === lgUris.open).map((one) => one.payload.target), ["https://example-server/wall.html"]);
  await app.close();
});

test("guest mode and a lockdown shut it for the phone and for Jarvis, the TV hears nothing, and it works again after", async () => {
  const { app, tv, lockdown, setMode } = await pairedApp();
  const before = tv.sockets();
  const tries = async (status: number, said: unknown) => {
    for (const asked of [{ cookies: phone }, { headers: jarvis }]) for (const [path, payload] of [["power", { on: true }], ["power", { on: false }], ["open", {}], ["pair", {}], ["forget", {}]] as const) {
      const response = await app.inject({ method: "POST", url: `/projector/tvs/bedroom/${path}`, payload, ...asked });
      assert.deepEqual([response.statusCode, response.json()], [status, said], path);
    }
  };
  setMode("guest");
  await tries(409, lgGuest);
  setMode("normal");
  await lockdown.lock("phone", new Date());
  await tries(423, lgLocked);
  assert.equal(tv.sockets(), before);
  assert.equal((await app.inject({ method: "GET", url: "/projector/tvs", cookies: phone })).json().tvs[0].paired, true);
  await app.close();
});
