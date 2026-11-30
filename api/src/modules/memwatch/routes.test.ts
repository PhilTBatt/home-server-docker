import assert from "node:assert/strict";
import Fastify from "fastify";
import { test } from "node:test";
import { memoryWatch, memoryWatchOff } from "./routes.js";
import { beszelRead } from "./fixtures.test.js";
import { memoryUse } from "./use.js";

test("GET /memory-watch is a 404 while the watch is off, and the memory use, not kept by browsers, while it's on", async () => {
  const off = Fastify();
  await off.register(memoryWatch, { prefix: "/memory-watch" });
  const none = await off.inject({ method: "GET", url: "/memory-watch" });
  assert.equal(none.statusCode, 404);
  assert.deepEqual(none.json(), memoryWatchOff);
  const on = Fastify();
  await on.register(memoryWatch, { prefix: "/memory-watch", read: async () => beszelRead() });
  const got = await on.inject({ method: "GET", url: "/memory-watch" });
  assert.equal(got.statusCode, 200);
  assert.equal(got.headers["cache-control"], "no-store");
  assert.deepEqual(got.json(), memoryUse(beszelRead()));
  const failing = Fastify();
  await failing.register(memoryWatch, { prefix: "/memory-watch", read: async () => Promise.reject(new Error("no")) });
  assert.deepEqual((await failing.inject({ method: "GET", url: "/memory-watch" })).json(), memoryUse(null));
});
