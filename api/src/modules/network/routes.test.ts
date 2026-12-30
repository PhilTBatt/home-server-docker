import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Network, NetworkPage } from "./network.js";
import { network, networkOff } from "./routes.js";

const empty: NetworkPage = { kind: "network", guest: false, adguard: { state: "off", why: null, queries: null, blocked: null, statsHours: null, logCapped: false }, tailscale: { state: "ok", why: null }, devices: [] };

test("GET /network gives the network page as the hub's own, never in guest mode, and kept from no cache of the browser's", async () => {
  const asked: boolean[] = [];
  const reader: Network = { page: async (guest) => (asked.push(guest), { ...empty, guest }) };
  const app = Fastify();
  app.register(network, { prefix: "/network", network: reader });
  const reply = await app.inject({ method: "GET", url: "/network" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, empty, "no-store"]);
  assert.deepEqual(asked, [false]);
});

test("GET /network is a 404 saying how to switch it on while both sources are off", async () => {
  const app = Fastify();
  app.register(network, { prefix: "/network" });
  const reply = await app.inject({ method: "GET", url: "/network" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, networkOff]);
  assert.match(networkOff.error, /ADGUARD_USER and ADGUARD_PASSWORD, or TAILSCALE_CLIENT_ID and TAILSCALE_CLIENT_SECRET/);
});

test("GET /network is the guests' view only for a caller the hub says is one", async () => {
  const asked: boolean[] = [];
  const reader: Network = { page: async (guest) => (asked.push(guest), { ...empty, guest }) };
  const app = Fastify();
  app.register(network, { prefix: "/network", network: reader, guest: (request) => request.headers["x-who"] === "phone" });
  assert.equal((await app.inject({ method: "GET", url: "/network", headers: { "x-who": "phone" } })).json().guest, true);
  assert.equal((await app.inject({ method: "GET", url: "/network" })).json().guest, false);
  assert.deepEqual(asked, [true, false]);
});
