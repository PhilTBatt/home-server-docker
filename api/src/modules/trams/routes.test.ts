import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { TramsView } from "./board.js";
import { tramsRoute } from "./routes.js";

const shown: TramsView = { at: "2026-12-01T08:30:00.000Z", change: 8, out: { from: "Example Square", to: "Example Quay", trams: [], message: null, updated: null, stale: false }, home: { from: "Example Quay", to: "Example Square", trams: [], message: null, updated: null, stale: false } };

test("with trams off, GET /trams is a 404 saying how to switch them on", async () => {
  const app = Fastify();
  app.register(tramsRoute, { prefix: "/trams" });
  const reply = await app.inject({ method: "GET", url: "/trams" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Tram times are switched off: set TRAMS or TRAM_TIMETABLE to on in api/.env" }]);
});

test("with trams on, GET /trams gives TfGM's trams, not kept by the browser", async () => {
  const app = Fastify();
  app.register(tramsRoute, { prefix: "/trams", trams: async () => shown });
  const reply = await app.inject({ method: "GET", url: "/trams" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, shown, "no-store"]);
});

test("a TfGM failure is a 502 in plain words", async () => {
  const app = Fastify();
  app.register(tramsRoute, { prefix: "/trams", trams: async () => {
    throw new Error("TfGM refused the key (401), so check TFGM_KEY and TRAMS_KEY_HEADER");
  } });
  const reply = await app.inject({ method: "GET", url: "/trams" });
  assert.deepEqual([reply.statusCode, reply.json()], [502, { error: "Couldn't get the tram times: TfGM refused the key (401), so check TFGM_KEY and TRAMS_KEY_HEADER" }]);
});

test("GET /trams/stops lists the timetable's tram stops, is a 404 with the timetable off (saying which switch), and a 502 before the first download", async () => {
  const off = Fastify();
  off.register(tramsRoute, { prefix: "/trams" });
  const offReply = await off.inject({ method: "GET", url: "/trams/stops" });
  assert.deepEqual([offReply.statusCode, offReply.json()], [404, { error: "Tram times are switched off: set TRAMS or TRAM_TIMETABLE to on in api/.env" }]);
  const live = Fastify();
  live.register(tramsRoute, { prefix: "/trams", trams: async () => shown });
  const liveReply = await live.inject({ method: "GET", url: "/trams/stops" });
  assert.deepEqual([liveReply.statusCode, liveReply.json()], [404, { error: "The tram timetable is switched off: set TRAM_TIMETABLE to on in api/.env" }]);
  const on = Fastify();
  on.register(tramsRoute, { prefix: "/trams", trams: async () => shown, stops: async () => ["Example Quay", "Example Square"] });
  const onReply = await on.inject({ method: "GET", url: "/trams/stops" });
  assert.deepEqual([onReply.statusCode, onReply.json(), onReply.headers["cache-control"]], [200, { stops: ["Example Quay", "Example Square"] }, "no-store"]);
  const early = Fastify();
  early.register(tramsRoute, { prefix: "/trams", trams: async () => shown, stops: async () => {
    throw new Error("The tram timetable hasn't been downloaded yet");
  } });
  const earlyReply = await early.inject({ method: "GET", url: "/trams/stops" });
  assert.deepEqual([earlyReply.statusCode, earlyReply.json()], [502, { error: "Couldn't read the tram stops: The tram timetable hasn't been downloaded yet" }]);
});
