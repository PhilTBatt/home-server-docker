import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { containers, containersOff } from "./routes.js";
import type { Beszel, BeszelRead } from "./types.js";

const shown: BeszelRead = { source: { state: "ok", why: null }, host: null, containers: [{ name: "api", health: "healthy", status: "Up 3 hours", cpu: 1, memoryMB: 80, image: "example/api:1", seenAt: "2026-11-28T12:00:00.000Z" }], dropped: 0, stale: 0 };

test("GET /containers gives Beszel's read as it is, kept from the browser's cache", async () => {
  let asked = 0;
  const beszel: Beszel = { read: async () => (asked++, shown) };
  const app = Fastify();
  app.register(containers, { prefix: "/containers", beszel });
  const reply = await app.inject({ method: "GET", url: "/containers" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"], asked], [200, shown, "no-store", 1]);
  assert.deepEqual(Object.keys(reply.json()), ["source", "host", "containers", "dropped", "stale"]);
});

test("GET /containers is a 404 saying what it needs without Beszel's login", async () => {
  const app = Fastify();
  app.register(containers, { prefix: "/containers" });
  const reply = await app.inject({ method: "GET", url: "/containers" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Container states are switched off: they need BESZEL_USER and BESZEL_PASSWORD in api/.env" }]);
  assert.deepEqual(containersOff, reply.json());
});
