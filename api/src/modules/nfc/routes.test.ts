import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { nfc, nfcOff, nfcView } from "./routes.js";

test("GET /nfc gives the three flows and each tag's fixed text, in that order", async () => {
  const app = Fastify();
  app.register(nfc, { prefix: "/nfc", on: true });
  const reply = await app.inject({ method: "GET", url: "/nfc" });
  assert.deepEqual([reply.statusCode, reply.headers["cache-control"]], [200, "no-store"]);
  assert.deepEqual(reply.json(), { flows: ["up", "leave", "bedtime"], tags: { up: "homehub:up", leave: "homehub:leave", bedtime: "homehub:bedtime" } });
  assert.deepEqual(Object.keys(reply.json()), ["flows", "tags"]);
  assert.deepEqual(Object.keys(reply.json().tags), ["up", "leave", "bedtime"]);
  for (const text of Object.values(reply.json().tags)) assert.equal(typeof text, "string");
});

test("GET /nfc is a 404 saying how to switch it on while NFC is off", async () => {
  const app = Fastify();
  app.register(nfc, { prefix: "/nfc", on: false });
  const reply = await app.inject({ method: "GET", url: "/nfc" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "NFC flows are switched off: set NFC to on in api/.env" }]);
  assert.deepEqual(nfcOff, reply.json());
});

test("nfcView gives a fresh copy each time, so nothing can change the next reply", () => {
  const first = nfcView();
  first.flows.pop();
  first.tags.up = "changed";
  assert.deepEqual(nfcView().flows, ["up", "leave", "bedtime"]);
  assert.equal(nfcView().tags.up, "homehub:up");
});

test("POST /nfc isn't a route: the flows run through the modes and morning routes", async () => {
  const app = Fastify();
  app.register(nfc, { prefix: "/nfc", on: true });
  const reply = await app.inject({ method: "POST", url: "/nfc", payload: {} });
  assert.equal(reply.statusCode, 404);
});
