import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { monitors, monitorsOff } from "./routes.js";
import type { Kuma, KumaRead } from "./types.js";

const shown: KumaRead = { source: { state: "ok", why: null }, title: "Home", monitors: [{ id: 1, name: "Jellyfin", group: "Media", type: "http", state: "up", pingMs: 12, uptime24: 1, seenAt: "2026-11-28T12:00:00.000Z" }], up: 1, down: 0, pending: 0, maintenance: 0, unknown: 0, incident: null, dropped: 0 };

test("GET /monitors gives Kuma's read as it is, kept from the browser's cache", async () => {
  let asked = 0;
  const kuma: Kuma = { read: async () => (asked++, shown) };
  const app = Fastify();
  app.register(monitors, { prefix: "/monitors", kuma });
  const reply = await app.inject({ method: "GET", url: "/monitors" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"], asked], [200, shown, "no-store", 1]);
  assert.deepEqual(Object.keys(reply.json()), ["source", "title", "monitors", "up", "down", "pending", "maintenance", "unknown", "incident", "dropped"]);
});

test("GET /monitors is a 404 saying how to switch it on while HEALTH_KUMA is off", async () => {
  const app = Fastify();
  app.register(monitors, { prefix: "/monitors" });
  const reply = await app.inject({ method: "GET", url: "/monitors" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Kuma's monitors are switched off: set HEALTH_KUMA to on in api/.env" }]);
  assert.deepEqual(monitorsOff, reply.json());
});
