import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createBudget } from "./budget.js";
import { xbox, xboxOff } from "./routes.js";
import type { Xbox, XboxRead } from "./types.js";

const shown: XboxRead = { platform: "xbox", source: { state: "ok", why: null }, at: "2026-11-29T18:00:00.000Z", online: "online", playing: { id: "1111111111", name: "Test Racer", since: "2026-11-29T17:40:00.000Z", detail: null }, recent: [], achievements: [], budget: { perHour: 120, usedLastHour: 4 } };

test("GET /xbox gives the last read as it is, without asking OpenXBL, kept from the browser's cache", async () => {
  let refreshed = 0;
  const reader: Xbox = { read: () => shown, refresh: async () => (refreshed++, shown), get: async () => ({}), budget: createBudget(), start: () => undefined, stop: () => undefined };
  const app = Fastify();
  app.register(xbox, { prefix: "/xbox", xbox: reader });
  const reply = await app.inject({ method: "GET", url: "/xbox" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"], refreshed], [200, shown, "no-store", 0]);
  assert.deepEqual(Object.keys(reply.json()), ["platform", "source", "at", "online", "playing", "recent", "achievements", "budget"]);
  for (const method of ["POST", "PUT", "DELETE"] as const) assert.equal((await app.inject({ method, url: "/xbox" })).statusCode, 404);
});

test("GET /xbox is a 404 saying how to switch it on while XBOX is off", async () => {
  const app = Fastify();
  app.register(xbox, { prefix: "/xbox" });
  const reply = await app.inject({ method: "GET", url: "/xbox" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Xbox is switched off: set XBOX to on in api/.env" }]);
  assert.deepEqual(xboxOff, reply.json());
});
