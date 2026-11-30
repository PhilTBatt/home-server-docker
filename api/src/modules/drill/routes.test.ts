import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { backupDrill, drillOff } from "./routes.js";
import type { Drill, DrillRead } from "./types.js";

const shown: DrillRead = { source: { state: "ok", why: null }, checkedAt: "2026-12-01T05:00:12.000Z", result: "pass", bytes: 4096, step: null, stale: false };

test("GET /backup-drill gives the result as it is, kept from the browser's cache", async () => {
  let asked = 0;
  const reader: Drill = { read: async () => (asked++, shown), problems: () => [] };
  const app = Fastify();
  app.register(backupDrill, { prefix: "/backup-drill", drill: reader });
  const reply = await app.inject({ method: "GET", url: "/backup-drill" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"], asked], [200, shown, "no-store", 1]);
  assert.deepEqual(Object.keys(reply.json()), ["source", "checkedAt", "result", "bytes", "step", "stale"]);
});

test("GET /backup-drill is a 404 saying how to switch it on while BACKUP_DRILL is off", async () => {
  const app = Fastify();
  app.register(backupDrill, { prefix: "/backup-drill" });
  const reply = await app.inject({ method: "GET", url: "/backup-drill" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The restore drill's result is switched off: set BACKUP_DRILL to on in api/.env" }]);
  assert.deepEqual(drillOff, reply.json());
});
