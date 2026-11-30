import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createOnBoard } from "./change-watch.js";
import { onBoardRoute } from "./on-board-routes.js";

const now = new Date("2026-11-30T08:05:00Z");

test("on my way notes a tap for the change watch, with the train if one is named", async () => {
  const onBoard = createOnBoard();
  const app = Fastify();
  app.register(onBoardRoute, { prefix: "/trains/on-board", onBoard, now: () => now });
  const plain = await app.inject({ method: "POST", url: "/trains/on-board" });
  assert.deepEqual([plain.statusCode, plain.json(), onBoard.peek(now)], [200, { ok: true, leaves: null }, { at: now.getTime(), minutes: 8 * 60 + 5, leaves: null }]);
  const named = await app.inject({ method: "POST", url: "/trains/on-board", payload: { leaves: "08:13" } });
  assert.deepEqual([named.statusCode, onBoard.peek(now)?.leaves], [200, "08:13"]);
  const bad = await app.inject({ method: "POST", url: "/trains/on-board", payload: { leaves: "soon" } });
  assert.deepEqual([bad.statusCode, bad.json()], [400, { error: "leaves must be a 24-hour time, like 07:14" }]);
});

test("with the change watch off, it's a 404", async () => {
  const app = Fastify();
  app.register(onBoardRoute, { prefix: "/trains/on-board" });
  const reply = await app.inject({ method: "POST", url: "/trains/on-board", payload: {} });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Watching the change is switched off" }]);
});
