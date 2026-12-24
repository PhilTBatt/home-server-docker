import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { createJarvisDesk } from "../wall/jarvis.js";

const env = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), MODES: "on", NTFY_TOPIC: "test-topic", LOCKDOWN: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off" };
const hub = { authorization: `Bearer ${env.API_TOKEN}` };

async function hubWith() {
  const config = readConfig(env);
  const desk = createJarvisDesk();
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "answer-app-"))) });
  await lockdown.load();
  const app = await buildApp({ logger: false, config, jarvisDesk: desk, modes, lockdown });
  const answered = async () => {
    for (const activity of ["speaking", "done"]) assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis", headers: hub, payload: { activity, muted: false, heard: null, said: null, lookUp: null, using: [{ id: "server", state: "done" }] } })).statusCode, 200, activity);
    return desk.view(Date.now()).page?.id ?? null;
  };
  return { app, modes, lockdown, answered };
}

test("on the real hub an answer about the server opens The server by itself", async () => {
  const { app, answered } = await hubWith();
  assert.equal(await answered(), "server");
  await app.close();
});

test("on the real hub nothing opens by itself after an answer while guests are here", async () => {
  const { app, modes, answered } = await hubWith();
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.equal(await answered(), null);
  await app.close();
});

test("on the real hub nothing opens by itself after an answer at bedtime", async () => {
  const { app, modes, answered } = await hubWith();
  await modes.set({ mode: "bedtime", until: null, by: "phone" }, new Date());
  assert.equal(await answered(), null);
  await app.close();
});

test("on the real hub nothing opens by itself after an answer in a lockdown, so nothing is waiting on the desk when it's undone", async () => {
  const { app, lockdown, answered } = await hubWith();
  await lockdown.lock("phone", new Date());
  assert.equal(await answered(), null);
  await app.close();
});
