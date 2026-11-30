import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { Connection } from "./list.js";
import { createConnectionStatus, dayMs, errorOutcome, fetchChannels, hostMatches, hostOf, hourMs, isOutside, statusOutcome, watchFetches } from "./status.js";

const madeUp: Connection[] = [
  { id: "alpha", name: "Alpha", hosts: ["api.alpha.example"], switches: ["ALPHA"], on: () => true, limit: { most: 5, per: "hour" } },
  { id: "beta", name: "Beta", hosts: ["beta.example"], switches: ["BETA"], on: () => true, limit: { most: 3, per: "day" } },
  { id: "gamma", name: "Gamma", hosts: ["127.0.0.1"], switches: ["GAMMA"], on: () => true },
];

test("a host belongs to a connection when it's the listed host or under it, never a look-alike", () => {
  assert.ok(hostMatches("beta.example", "beta.example"));
  assert.ok(hostMatches("www.beta.example", "beta.example"));
  assert.ok(!hostMatches("notbeta.example", "beta.example"));
  assert.ok(!hostMatches("beta.example.evil", "beta.example"));
  const status = createConnectionStatus({ list: madeUp });
  assert.equal(status.seen("api.alpha.example"), "alpha");
  assert.equal(status.seen("eu.beta.example"), "beta");
  assert.equal(status.seen("alpha.example"), null, "the bare domain isn't under api.alpha.example");
});

test("only the host is read from a request's origin, never its path, query or a key in it", () => {
  assert.equal(hostOf("https://API.Alpha.example"), "api.alpha.example");
  assert.equal(hostOf(new URL("https://user:secret@api.alpha.example:8443/x?key=abc")), "api.alpha.example");
  assert.equal(hostOf(42), null);
  assert.equal(hostOf("not a url"), null);
});

test("answers become ok or a fixed reason, and the status number only", () => {
  assert.deepEqual(statusOutcome(200), { ok: true, status: 200 });
  assert.deepEqual(statusOutcome(204), { ok: true, status: 204 });
  assert.deepEqual(statusOutcome(401), { ok: false, why: "refused", status: 401 });
  assert.deepEqual(statusOutcome(403), { ok: false, why: "refused", status: 403 });
  assert.deepEqual(statusOutcome(429), { ok: false, why: "limited", status: 429 });
  assert.deepEqual(statusOutcome(503), { ok: false, why: "broken", status: 503 });
  assert.deepEqual(statusOutcome(302), { ok: false, why: "odd", status: 302 }, "a redirect isn't followed anywhere in the hub, so it's odd");
  assert.deepEqual(statusOutcome(404), { ok: false, why: "odd", status: 404 });
  const named = (name: string, code?: string) => Object.assign(new Error("words that are never kept"), { name, ...(code === undefined ? {} : { code }) });
  assert.equal(errorOutcome(named("AbortError")), null, "the hub stopping its own call isn't the service failing");
  assert.deepEqual(errorOutcome(named("TimeoutError")), { ok: false, why: "slow", status: null });
  assert.deepEqual(errorOutcome(named("Error", "UND_ERR_HEADERS_TIMEOUT")), { ok: false, why: "slow", status: null });
  assert.deepEqual(errorOutcome(named("Error", "ENOTFOUND")), { ok: false, why: "unreachable", status: null });
  assert.deepEqual(errorOutcome(named("Error", "ECONNREFUSED")), { ok: false, why: "unreachable", status: null });
  assert.deepEqual(errorOutcome(named("TypeError")), { ok: false, why: "failed", status: null });
  assert.deepEqual(errorOutcome("odd"), { ok: false, why: "failed", status: null });
});

test("each connection keeps counts and times only, the last outcome deciding its state", () => {
  let now = Date.parse("2026-11-30T08:00:00.000Z");
  const status = createConnectionStatus({ list: madeUp, now: () => now });
  status.note("alpha", { ok: true, status: 200 });
  now += 1000;
  status.note("alpha", { ok: false, why: "refused", status: 401 });
  assert.deepEqual(status.kept("alpha"), { calls: 2, ok: 1, failed: 1, lastOkAt: Date.parse("2026-11-30T08:00:00.000Z"), lastFailedAt: Date.parse("2026-11-30T08:00:01.000Z"), last: "failed", why: "refused", status: 401, stamps: [Date.parse("2026-11-30T08:00:00.000Z"), Date.parse("2026-11-30T08:00:01.000Z")] });
  now += 1000;
  status.note("alpha", { ok: true, status: 200 });
  assert.equal(status.kept("alpha")?.last, "ok");
  assert.equal(status.kept("alpha")?.why, "refused", "the last failure's reason stays to be shown with its time");
  status.note("nobody", { ok: true, status: 200 });
  assert.equal(status.kept("nobody"), null, "an unknown id is ignored");
});

test("the limit counts calls in the last hour or day, and keeps no more stamps than twice the limit", () => {
  let now = 0;
  const status = createConnectionStatus({ list: madeUp, now: () => now });
  for (let i = 0; i < 20; i++) status.seen("api.alpha.example");
  assert.equal(status.used("alpha", now), 10, "capped at twice the limit of 5");
  assert.equal(status.kept("alpha")?.calls, 20);
  now += hourMs;
  assert.equal(status.used("alpha", now), 0, "an hour later the hour's calls are gone");
  status.seen("beta.example");
  now += dayMs - 1;
  assert.equal(status.used("beta", now), 1);
  now += 1;
  assert.equal(status.used("beta", now), 0);
  assert.deepEqual(status.kept("gamma")?.stamps, [], "a connection without a limit keeps no stamps");
  assert.equal(status.used("gamma", now), 0);
});

test("calls to outside hosts that aren't listed are counted, never named, and the server's own network isn't counted", () => {
  const status = createConnectionStatus({ list: madeUp });
  for (const host of ["jellyfin", "api", "192.168.1.20", "localhost", "hub.home", "printer.local", "laptop.tail1234.ts.net", "[::1]"]) {
    assert.equal(isOutside(host), false, host);
    assert.equal(status.seen(host), null);
  }
  assert.equal(status.unlisted(), 0);
  assert.equal(status.seen("somewhere.example"), null);
  assert.equal(status.unlisted(), 1);
});

test("watching fetches reads the diagnostics channels Node's fetch publishes, by host only, and stops when asked", () => {
  const status = createConnectionStatus({ list: madeUp });
  const stop = watchFetches(status);
  const create = channel(fetchChannels.create);
  const headers = channel(fetchChannels.headers);
  const error = channel(fetchChannels.error);
  const one = { origin: "https://api.alpha.example", path: "/v1/thing?key=TOPSECRETKEY", headers: ["authorization", "Bearer TOPSECRETTOKEN"] };
  create.publish({ request: one });
  headers.publish({ request: one, response: { statusCode: 200, headers: [] } });
  headers.publish({ request: one, response: { statusCode: 500, headers: [] } });
  error.publish({ request: one, error: new Error("late") });
  assert.deepEqual([status.kept("alpha")?.calls, status.kept("alpha")?.ok, status.kept("alpha")?.failed], [1, 1, 0], "a request is answered once; later events for it are ignored");
  const two = { origin: "https://beta.example" };
  create.publish({ request: two });
  error.publish({ request: two, error: Object.assign(new Error("getaddrinfo ENOTFOUND beta.example"), { code: "ENOTFOUND" }) });
  assert.deepEqual([status.kept("beta")?.last, status.kept("beta")?.why], ["failed", "unreachable"]);
  const three = { origin: "https://beta.example" };
  create.publish({ request: three });
  error.publish({ request: three, error: Object.assign(new Error("aborted"), { name: "AbortError" }) });
  assert.deepEqual([status.kept("beta")?.calls, status.kept("beta")?.failed], [2, 1], "an abort is counted as a call but not as a failure");
  create.publish({ request: null });
  create.publish(undefined);
  headers.publish({ request: { origin: "https://api.alpha.example" }, response: { statusCode: 500 } });
  assert.equal(status.kept("alpha")?.failed, 0, "an answer for a request it never saw start is ignored");
  assert.ok(!JSON.stringify([...madeUp.map((connection) => status.kept(connection.id))]).includes("TOPSECRET"));
  stop();
  create.publish({ request: { origin: "https://api.alpha.example" } });
  assert.equal(status.kept("alpha")?.calls, 1, "nothing is seen once stopped");
});

test("a real fetch is seen through the channels: its host, its answer's status and nothing of its address after the host", async () => {
  const server = createServer((request, reply) => {
    reply.statusCode = request.url?.startsWith("/limited") === true ? 429 : 200;
    reply.end("ok");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const port = (server.address() as AddressInfo).port;
  const status = createConnectionStatus({ list: madeUp });
  const stop = watchFetches(status);
  try {
    await (await fetch(`http://127.0.0.1:${port}/fine?key=TOPSECRETKEY`)).text();
    await (await fetch(`http://127.0.0.1:${port}/limited`)).text();
  } finally {
    stop();
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  }
  const kept = status.kept("gamma");
  assert.deepEqual([kept?.calls, kept?.ok, kept?.failed, kept?.last, kept?.why, kept?.status], [2, 1, 1, "failed", "limited", 429]);
  assert.ok(!JSON.stringify(kept).includes("TOPSECRET"));
});
