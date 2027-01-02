import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { fewest, hub, jarvis, page, phone, wall } from "../gadgets/test-app.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { flightsGuest, flightsLocked, flightsPhone } from "./routes.js";
import { draft, film } from "./test-kit.js";

test("in the whole hub: the phone saves a flight and its film, Jarvis and the hub's token read only its numbers, the wall gets nothing, guests and a lockdown shut it, and Forget clears it", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "flights-app-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const config = readConfig({ ...fewest, ...sessionsOn, MODES: "on", LOCKDOWN: "on", WALL: "on", PRIVACY: "on", PRIVACY_FORGET: "on" });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const flightsFolder = join(dir, "flights");
  const app = await buildApp({ logger: false, config: { ...config, flights: { folder: flightsFolder } }, loginSessions: testSessions(), modes, lockdown });
  t.after(() => app.close());
  const mine = { cookies: phone, headers: page };
  const { flight } = (await app.inject({ method: "POST", url: "/flights", ...mine, payload: draft() })).json() as { flight: { id: string } };
  const filmAt = `/flights/${flight.id}/film`;
  assert.equal((await app.inject({ method: "PUT", url: filmAt, cookies: phone, headers: { ...page, "content-type": "application/octet-stream" }, payload: film() })).statusCode, 200);
  for (const headers of [hub, jarvis]) {
    assert.deepEqual([(await app.inject({ url: "/flights", headers })).statusCode, (await app.inject({ url: `/flights/${flight.id}`, headers })).json().flight.path.length], [200, 4]);
    const shut = await app.inject({ url: filmAt, headers });
    assert.deepEqual([shut.statusCode, shut.json()], [403, flightsPhone]);
  }
  for (const url of ["/flights", `/flights/${flight.id}`, filmAt]) assert.equal((await app.inject({ url, headers: wall })).statusCode, 401, url);
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  for (const who of [mine, { headers: jarvis }]) assert.deepEqual((await app.inject({ url: "/flights", ...who })).json(), flightsGuest);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  const counted = ((await app.inject({ url: "/privacy", ...mine })).json() as { stores: { id: string; items: number }[] }).stores.find((one) => one.id === "flights");
  assert.equal(counted?.items, 1);
  const forgot = await app.inject({ method: "POST", url: "/privacy/flights/forget", ...mine, payload: { yes: "flights" } });
  assert.deepEqual([forgot.statusCode, (await readdir(dir)).includes("flights")], [200, false]);
  await lockdown.lock("phone", new Date());
  assert.deepEqual((await app.inject({ url: filmAt, ...mine })).json(), flightsLocked);
});
