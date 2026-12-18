import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createLeaveNudge } from "./leave.js";
import { leaveRoute } from "./leave-routes.js";

test("GET /trains/leave gives the nudge's view of today, and is a 404 while it's off", async () => {
  const nudge = createLeaveNudge({ nudge: true, train: "07:14", walk: 12, spare: 0, link: null }, { days: ["tue"], send: async () => {} });
  const now = new Date("2026-12-01T06:30:00Z");
  nudge.see([{ due: "07:14", expected: "07:17", platform: "2", cancelled: false }], now);
  const app = Fastify();
  app.register(leaveRoute, { prefix: "/trains/leave", nudge, now: () => now });
  const reply = await app.inject({ method: "GET", url: "/trains/leave" });
  assert.deepEqual([reply.statusCode, reply.json()], [200, { state: "waiting", day: "2026-12-01", usual: "07:14", train: "07:14", expected: "07:17", platform: "2", usualCancelled: false, leaveAt: "07:05", lastCall: null, stoppedBy: null, board: "live" }]);
  const off = Fastify();
  off.register(leaveRoute, { prefix: "/trains/leave" });
  const gone = await off.inject({ method: "GET", url: "/trains/leave" });
  assert.deepEqual([gone.statusCode, gone.json()], [404, { error: "The leave-now nudge is switched off: it needs TRAIN_ALERTS=on, LEAVE_TRAIN and LEAVE_WALK_MINUTES in api/.env" }]);
});
