import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { batchOff, notify } from "./routes.js";
import type { Batcher, BatchView } from "./batch.js";

const shown: BatchView = { minutes: 30, count: 2, titles: [{ at: "2026-11-29T12:00:00.000Z", title: "Deal: GPU" }, { at: "2026-11-29T12:05:00.000Z", title: "Home Hub: all clear" }], nextAt: "2026-11-29T12:30:00.000Z" };

test("GET /notify/held gives the count, titles and when they'll be sent, kept from the browser's cache", async () => {
  let asked = 0;
  const batcher: Batcher = { load: async () => {}, take: () => false, tick: async () => {}, view: () => (asked++, shown) };
  const app = Fastify();
  app.register(notify, { prefix: "/notify", batcher });
  const reply = await app.inject({ method: "GET", url: "/notify/held" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"], asked], [200, shown, "no-store", 1]);
  assert.deepEqual(Object.keys(reply.json()), ["minutes", "count", "titles", "nextAt"]);
});

test("GET /notify/held is a 404 saying how to switch it on while NOTIFY_BATCH is off", async () => {
  const app = Fastify();
  app.register(notify, { prefix: "/notify" });
  const reply = await app.inject({ method: "GET", url: "/notify/held" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Batching phone alerts is switched off: set NOTIFY_BATCH to on in api/.env" }]);
  assert.deepEqual(batchOff, reply.json());
});
