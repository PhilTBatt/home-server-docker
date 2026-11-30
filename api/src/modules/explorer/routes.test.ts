import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { explorerOff, type Explorer, type ExplorerPage } from "./explorer.js";
import { explorer } from "./routes.js";

const empty: ExplorerPage = { kind: "explorer", guest: false, everyMinutes: 60, lastLooked: null, looks: { mdns: { state: "waiting", why: "x", at: null, asked: 0, heard: 0, cut: false }, ssdp: { state: "waiting", why: "x", at: null, asked: 0, heard: 0, cut: false } }, counts: { devices: 0, services: 0, couldUse: 0 }, devices: [], more: 0 };

test("GET /explorer gives the page, in guest form while the hub is in guest mode, never cached", async () => {
  const asked: boolean[] = [];
  const reader: Explorer = { page: async (guest) => (asked.push(guest), { ...empty, guest }) };
  let guest = false;
  const app = Fastify();
  app.register(explorer, { prefix: "/explorer", explorer: reader, guest: () => guest });
  const reply = await app.inject({ method: "GET", url: "/explorer" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, empty, "no-store"]);
  guest = true;
  assert.equal((await app.inject({ method: "GET", url: "/explorer" })).json().guest, true);
  assert.deepEqual(asked, [false, true]);
  assert.equal((await app.inject({ method: "POST", url: "/explorer" })).statusCode, 404, "there's nothing to send it");
});

test("GET /explorer is a 404 saying how to switch it on while EXPLORER is off", async () => {
  const app = Fastify();
  app.register(explorer, { prefix: "/explorer", guest: () => false });
  const reply = await app.inject({ method: "GET", url: "/explorer" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, explorerOff]);
  assert.match(explorerOff.error, /EXPLORER \(and DEVICES\) to on/);
});
