import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { keyShape, patternRoutes, patternsOff } from "./routes.js";
import type { Patterns } from "./service.js";
import { RemindersNotSaved } from "../reminders/reminders.js";
import { reminderNotSaved } from "../reminders/routes.js";

function fake(): { patterns: Patterns; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    patterns: {
      load: async () => {},
      sync: async () => {
        calls.push("sync");
        return 0;
      },
      view: () => ({ offerable: true, blocked: null, patterns: [{ key: "bedtime", kind: "bedtime", seen: "seen", offer: "offer", at: "23:00" }], offered: null, since: "2026-11-20", days: 9 }),
      offer: async (key) => (key === "trains" ? { refused: "A suggestion was already offered today: at most one a day", status: 409 } : { offered: key }),
      accept: async (key) => (key === "backup" ? { refused: "That suggestion wasn't offered in the last 12 hours: offer it first", status: 409 } : { done: "set the reminder 0000000e" }),
    },
  };
}

test("GET /patterns counts the feed first, then gives the view, never cached", async () => {
  const { patterns, calls } = fake();
  const app = Fastify();
  await app.register(patternRoutes, { prefix: "/patterns", patterns });
  const reply = await app.inject({ method: "GET", url: "/patterns" });
  assert.deepEqual([reply.statusCode, reply.headers["cache-control"], reply.json().patterns[0].key, calls], [200, "no-store", "bedtime", ["sync"]]);
});

test("the posts take exactly one key and pass the hub's refusals on with their status", async () => {
  const { patterns } = fake();
  const app = Fastify();
  await app.register(patternRoutes, { prefix: "/patterns", patterns });
  for (const payload of [{}, { key: 1 }, { key: "bedtime", more: true }, { key: "x".repeat(21) }, []]) {
    for (const url of ["/patterns/offered", "/patterns/accept"]) {
      const reply = await app.inject({ method: "POST", url, payload });
      assert.deepEqual([reply.statusCode, reply.json()], [400, { error: keyShape }], JSON.stringify(payload));
    }
  }
  assert.deepEqual((await app.inject({ method: "POST", url: "/patterns/offered", payload: { key: "bedtime" } })).json(), { offered: "bedtime" });
  const once = await app.inject({ method: "POST", url: "/patterns/offered", payload: { key: "trains" } });
  assert.deepEqual([once.statusCode, once.json().error], [409, "A suggestion was already offered today: at most one a day"]);
  const early = await app.inject({ method: "POST", url: "/patterns/accept", payload: { key: "backup" } });
  assert.equal(early.statusCode, 409);
  assert.deepEqual((await app.inject({ method: "POST", url: "/patterns/accept", payload: { key: "bedtime" } })).json(), { done: "set the reminder 0000000e" });
});

test("switched off, every route is a 404 in the same words", async () => {
  const app = Fastify();
  await app.register(patternRoutes, { prefix: "/patterns" });
  for (const [method, url] of [["GET", "/patterns"], ["POST", "/patterns/offered"], ["POST", "/patterns/accept"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "POST" ? { key: "bedtime" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, patternsOff]);
  }
});

test("a suggestion whose reminder couldn't be saved is a 500 in the reminders' own words", async () => {
  const { patterns } = fake();
  const app = Fastify();
  await app.register(patternRoutes, { prefix: "/patterns", patterns: { ...patterns, accept: async () => Promise.reject(new RemindersNotSaved()) } });
  const reply = await app.inject({ method: "POST", url: "/patterns/accept", payload: { key: "bedtime" } });
  assert.deepEqual([reply.statusCode, reply.json()], [500, reminderNotSaved]);
});
