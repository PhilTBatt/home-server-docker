import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { NetworkPage } from "../network/network.js";
import type { Devices, DevicesPage, NameResult } from "./devices.js";
import { devices, devicesOff } from "./routes.js";

const empty: DevicesPage = { kind: "devices", guest: false, scout: { state: "failed", why: "The scout hasn't run yet: see home-hub-scout@<user>.timer", at: null, ping: "off", pingWhy: null, answered: null, others: [] }, counts: { known: 0, online: 0, newToday: 0, named: 0 }, devices: [] };

function fake(result: NameResult = "ok") {
  const asked: unknown[] = [];
  const tracker: Devices = {
    check: async () => undefined,
    page: async (guest, network) => (asked.push(["page", guest, network !== undefined]), { ...empty, guest }),
    name: async (id, name, kind) => (asked.push(["name", id, name, kind]), result),
  };
  return { asked, tracker };
}

test("GET /devices gives the page, in guest mode while the hub is in guest mode, with the network's names when it's on, and never cached", async () => {
  const { asked, tracker } = fake();
  let guest = false;
  const app = Fastify();
  app.register(devices, { prefix: "/devices", devices: tracker, guest: () => guest, network: async () => ({}) as NetworkPage });
  const reply = await app.inject({ method: "GET", url: "/devices" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, empty, "no-store"]);
  guest = true;
  assert.equal((await app.inject({ method: "GET", url: "/devices" })).json().guest, true);
  assert.deepEqual(asked, [["page", false, true], ["page", true, true]]);
});

test("GET /devices and naming are 404s with no tracker to read, saying it's switched off", async () => {
  const app = Fastify();
  app.register(devices, { prefix: "/devices", guest: () => false });
  for (const [method, url] of [["GET", "/devices"], ["POST", "/devices/0123456789ab/name"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "POST" ? { name: "x" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, devicesOff]);
  }
  assert.match(devicesOff.error, /^Device tracking is switched off/);
});

test("POST /devices/<id>/name takes a name and a kind and nothing else", async () => {
  const { asked, tracker } = fake();
  const app = Fastify();
  app.register(devices, { prefix: "/devices", devices: tracker, guest: () => false });
  const reply = await app.inject({ method: "POST", url: "/devices/0123456789ab/name", payload: { name: "Xbox", kind: "console" } });
  assert.deepEqual([reply.statusCode, reply.json()], [200, { ok: true }]);
  assert.deepEqual(asked, [["name", "0123456789ab", "Xbox", "console"]]);
  for (const payload of [{ name: "Xbox", mac: "aa" }, [1], "Xbox"]) assert.equal((await app.inject({ method: "POST", url: "/devices/0123456789ab/name", payload: payload as never, headers: { "content-type": "application/json" } })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/devices/not-an-id/name", payload: { name: "x" } })).statusCode, 404);
  assert.equal(asked.length, 1);
});

test("naming says what went wrong in fixed words", async () => {
  for (const [result, code] of [["bad", 400], ["unknown", 404], ["not saved", 500]] as const) {
    const { tracker } = fake(result);
    const app = Fastify();
    app.register(devices, { prefix: "/devices", devices: tracker, guest: () => false });
    assert.equal((await app.inject({ method: "POST", url: "/devices/0123456789ab/name", payload: { name: "Xbox" } })).statusCode, code);
  }
});

test("GET /devices says when the names he'd given were put aside, and never to guests", async () => {
  let guest = false;
  const app = Fastify();
  const tracker = { check: async () => {}, page: async () => ({ kind: "devices" }) as unknown as DevicesPage, name: async () => "ok" as const, namesAside: async () => "2026-12-28T08:00:00.000Z" };
  app.register(devices, { prefix: "/devices", devices: tracker, guest: () => guest });
  assert.deepEqual((await app.inject({ url: "/devices" })).json(), { kind: "devices", aside: "2026-12-28T08:00:00.000Z" });
  guest = true;
  assert.deepEqual((await app.inject({ url: "/devices" })).json(), { kind: "devices" });
});
