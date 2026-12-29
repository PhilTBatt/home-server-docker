import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { lookLocked } from "./routes.js";

const token = "test-token-0123456789abcdef0123456789";
const env = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), API_TOKEN: token, WALL_TOKEN: "test-wall-token-0123456789abcdef0123", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", LOCKDOWN: "on" };
const callers = { "the hub's token": { headers: { authorization: `Bearer ${token}` } }, "the phone's login": { cookies: { hub_token: token } } };

test("on the real hub a lockdown shuts the new look's pages to the phone's login and the hub's token too", async () => {
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "look-locked-"))) });
  await lockdown.load();
  const app = await buildApp({ logger: false, config: readConfig(env), lockdown });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: callers["the hub's token"].headers, payload: { page: "server", by: "words" } })).statusCode, 200);
  for (const [who, sent] of Object.entries(callers)) for (const url of ["/wall/look/home", "/wall/look/server", "/wall/look/places"]) assert.equal((await app.inject({ url, ...sent })).statusCode, 200, `${who} ${url} before`);
  await lockdown.lock("phone", new Date());
  for (const [who, sent] of Object.entries(callers)) {
    for (const url of ["/wall/look/home", "/wall/look/server", "/wall/look/server?tab=health", "/wall/look/places"]) {
      const reply = await app.inject({ url, ...sent });
      assert.deepEqual([reply.statusCode, reply.json()], [423, lookLocked], `${who} ${url}`);
    }
  }
  await app.close();
});
