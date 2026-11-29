import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { updates, updatesOff } from "./routes.js";
import type { Updates, UpdatesRead } from "./types.js";

const shown: UpdatesRead = { source: { state: "ok", why: null }, checkedAt: "2026-11-28T11:30:05.000Z", total: 12, security: 3, reboot: false, stale: false };

test("GET /updates gives the count as it is, kept from the browser's cache", async () => {
  let asked = 0;
  const reader: Updates = { read: async () => (asked++, shown) };
  const app = Fastify();
  app.register(updates, { prefix: "/updates", updates: reader });
  const reply = await app.inject({ method: "GET", url: "/updates" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"], asked], [200, shown, "no-store", 1]);
  assert.deepEqual(Object.keys(reply.json()), ["source", "checkedAt", "total", "security", "reboot", "stale"]);
});

test("GET /updates is a 404 saying how to switch it on while SECURITY_UPDATES is off", async () => {
  const app = Fastify();
  app.register(updates, { prefix: "/updates" });
  const reply = await app.inject({ method: "GET", url: "/updates" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The update count is switched off: set SECURITY_UPDATES to on in api/.env" }]);
  assert.deepEqual(updatesOff, reply.json());
});
