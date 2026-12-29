import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { test } from "node:test";
import { buildApp } from "./app.js";
import { proxyNamePattern, readConfig } from "./config.js";
import { plainHttpRefused, tooManyWrong } from "./modules/auth/routes.js";
import { createLocation } from "./modules/location/location.js";
import { notHttps, notTailnet, positionsPath } from "./modules/location/routes.js";
import type { LocationStore } from "./modules/location/store.js";
import { createProxyTrust, forwardedHeaders, plainAddress, proxyFound, proxyFreshMs, proxyGivenUp, proxyIgnored, proxyMostUnanswered, proxyNotFound, proxyStuckMs, proxyWarnMs, systemLookup, type ProxyFacts } from "./proxy.js";
import type { QuietLogger } from "./request-logs.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const locationToken = "location-token-0123456789abcdef0123";
const guarded = { ...fewest, LOGIN_GUARD: "on", LOCATION: "on", LOCATION_TOKEN: locationToken };
const proxied = { ...guarded, TRUSTED_PROXY: "caddy" };
const caddy = "172.18.0.5";
const other = "172.18.0.9";
const start = Date.parse("2026-12-14T08:00:00.000Z");
const addressLogger: QuietLogger = { serializers: { req: (request) => ({ remoteAddress: request.ip }) } };
const fromPhone = { "x-forwarded-for": "100.64.0.2", "x-forwarded-proto": "https", "x-forwarded-host": "hub.home" };
const rightLogin = { token: fewest.API_TOKEN };
const fix = { lat: 0.0011, lon: 0.001, acc: 8, tst: Math.floor(start / 1000), batt: 70, bs: 1 };

function memoryStore(): LocationStore {
  const trail = new Map<string, string[]>();
  const saved = new Map<string, string>();
  return {
    places: async () => JSON.stringify({ places: [] }),
    append: async (day, lines) => void trail.set(day, [...(trail.get(day) ?? []), ...lines]),
    read: async (day) => trail.get(day) ?? "missing",
    load: async (name) => saved.get(name) ?? "missing",
    save: async (name, text) => void saved.set(name, text),
    trailDays: async () => [...trail.keys()].sort(),
    remove: async (day) => void trail.delete(day),
  };
}

async function hubWith(env: Record<string, string>, answers: { found: string[] | "fails" } = { found: [caddy] }) {
  const config = readConfig(env);
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      for (const line of String(chunk).split("\n")) if (line.trim() !== "") lines.push(JSON.parse(line) as Record<string, unknown>);
      done();
    },
  });
  const clock = { at: start };
  const asked: string[] = [];
  const logger: QuietLogger & { stream: Writable } = { ...addressLogger, stream };
  const lookup = async (name: string) => {
    asked.push(name);
    if (answers.found === "fails") throw new Error("ENOTFOUND");
    return answers.found;
  };
  const location = config.location === undefined ? undefined : createLocation(config.location, { store: memoryStore(), now: () => start + 2 * 60_000 });
  const app = await buildApp({ logger, config, location, proxyLookup: lookup, proxyNow: () => clock.at });
  const proxyLines = () => lines.filter((line) => line.proxy !== undefined).map((line) => [line.level, line.proxy, line.msg]);
  const seenFrom = () => lines.filter((line) => line.req !== undefined).map((line) => (line.req as { remoteAddress?: string }).remoteAddress);
  return { app, lines, clock, asked, answers, proxyLines, seenFrom };
}

test("TRUSTED_PROXY is unset unless given, is a plain name or address, and anything else is refused by name", () => {
  assert.ok(!("trustedProxy" in readConfig(fewest)));
  assert.ok(!("trustedProxy" in readConfig({ ...fewest, TRUSTED_PROXY: "" })));
  assert.equal(readConfig({ ...fewest, TRUSTED_PROXY: "caddy" }).trustedProxy, "caddy");
  assert.equal(readConfig({ ...fewest, TRUSTED_PROXY: "172.18.0.5" }).trustedProxy, "172.18.0.5");
  for (const bad of ["Caddy", "caddy ", " caddy", "caddy:80", "http://caddy", "on", "off", "true", "false", "yes", "no", "all", "none", "*", "0.0.0.0/0", "-caddy", "a".repeat(64)]) {
    assert.throws(() => readConfig({ ...fewest, TRUSTED_PROXY: bad }), /TRUSTED_PROXY \(the proxy's name on Docker's network, which is caddy, or left empty\)/, bad);
  }
  assert.ok(proxyNamePattern.test("caddy"));
  assert.deepEqual(forwardedHeaders, ["x-forwarded-for", "x-forwarded-proto", "x-forwarded-host"]);
});

test("with TRUSTED_PROXY unset, forwarded headers are believed from any address, exactly as before, and no name is ever looked up", async () => {
  const { app, asked, proxyLines, seenFrom } = await hubWith(guarded);
  const login = await app.inject({ method: "POST", url: "/auth/login", remoteAddress: other, headers: fromPhone, payload: rightLogin });
  assert.equal(login.statusCode, 200);
  assert.match(String(login.headers["set-cookie"]), /; Secure(;|$)/);
  const plain = await app.inject({ method: "POST", url: "/auth/login", remoteAddress: other, payload: rightLogin });
  assert.deepEqual([plain.statusCode, plain.json()], [403, plainHttpRefused]);
  const position = await app.inject({ method: "POST", url: positionsPath, remoteAddress: other, headers: { ...fromPhone, authorization: `Bearer ${locationToken}` }, payload: fix });
  assert.equal(position.statusCode, 200);
  assert.deepEqual(asked, []);
  assert.deepEqual(proxyLines(), []);
  assert.deepEqual([...new Set(seenFrom())], ["100.64.0.2", other]);
});

test("with TRUSTED_PROXY set, forwarded headers from the proxy's address are believed: an https login passes LOGIN_GUARD, the pause counts as before, a position is taken, and the log has the device's address", async () => {
  const { app, asked, proxyLines, seenFrom } = await hubWith(proxied);
  const login = await app.inject({ method: "POST", url: "/auth/login", remoteAddress: caddy, headers: fromPhone, payload: rightLogin });
  assert.equal(login.statusCode, 200);
  assert.match(String(login.headers["set-cookie"]), /; Secure(;|$)/);
  const cookie = login.cookies.find((one) => one.name === "hub_token")?.value ?? "";
  assert.equal((await app.inject({ method: "GET", url: "/health", remoteAddress: caddy, headers: fromPhone, cookies: { hub_token: cookie } })).statusCode, 200);
  const overHttp = await app.inject({ method: "POST", url: "/auth/login", remoteAddress: caddy, headers: { ...fromPhone, "x-forwarded-proto": "http" }, payload: rightLogin });
  assert.deepEqual([overHttp.statusCode, overHttp.json()], [403, plainHttpRefused], "what the proxy says is believed when it says plain http too");
  const position = await app.inject({ method: "POST", url: positionsPath, remoteAddress: caddy, headers: { ...fromPhone, authorization: `Bearer ${locationToken}` }, payload: fix });
  assert.equal(position.statusCode, 200);
  const overHttpPosition = await app.inject({ method: "POST", url: positionsPath, remoteAddress: caddy, headers: { ...fromPhone, "x-forwarded-proto": "http", authorization: `Bearer ${locationToken}` }, payload: fix });
  assert.deepEqual([overHttpPosition.statusCode, overHttpPosition.json()], [403, notHttps]);
  const offTailnet = await app.inject({ method: "POST", url: positionsPath, remoteAddress: caddy, headers: { ...fromPhone, "x-forwarded-for": "203.0.113.7", authorization: `Bearer ${locationToken}` }, payload: fix });
  assert.deepEqual([offTailnet.statusCode, offTailnet.json()], [403, notTailnet]);
  for (let i = 0; i < 10; i++) assert.equal((await app.inject({ method: "POST", url: "/auth/login", remoteAddress: caddy, headers: { ...fromPhone, "x-forwarded-for": `100.64.0.${i + 10}` }, payload: { token: "wrong" } })).statusCode, 401);
  const paused = await app.inject({ method: "POST", url: "/auth/login", remoteAddress: caddy, headers: fromPhone, payload: rightLogin });
  assert.deepEqual([paused.statusCode, paused.json()], [429, tooManyWrong], "the pause is one count for every device, whatever address each came from");
  assert.deepEqual(asked, ["caddy"], "one look-up serves every request for the next few seconds");
  assert.deepEqual(proxyLines(), [[30, { addresses: 1 }, proxyFound]]);
  assert.deepEqual(seenFrom().slice(0, 2), [caddy, "100.64.0.2"], "only the very first request's opening line, written before the first look-up, has the proxy's own address");
  assert.equal(seenFrom().filter((address) => address === caddy).length, 1);
  assert.ok(seenFrom().includes("100.64.0.19"));
});

test("with TRUSTED_PROXY set, the same headers from any other address are ignored: the request is plain http from its own address", async () => {
  const { app, proxyLines, seenFrom, lines } = await hubWith(proxied);
  const login = await app.inject({ method: "POST", url: "/auth/login", remoteAddress: other, headers: fromPhone, payload: rightLogin });
  assert.deepEqual([login.statusCode, login.json()], [403, plainHttpRefused]);
  assert.equal(login.headers["set-cookie"], undefined);
  const position = await app.inject({ method: "POST", url: positionsPath, remoteAddress: other, headers: { ...fromPhone, authorization: `Bearer ${locationToken}` }, payload: fix });
  assert.deepEqual([position.statusCode, position.json()], [403, notTailnet]);
  const pairing = await app.inject({ method: "POST", url: "/wall/pair", remoteAddress: other, headers: fromPhone, payload: {} });
  assert.equal(pairing.statusCode, 403, "a screen can't pair either");
  const bearer = await app.inject({ method: "GET", url: "/health", remoteAddress: other, headers: { ...fromPhone, authorization: `Bearer ${fewest.API_TOKEN}` } });
  assert.equal(bearer.statusCode, 200, "a token in a header works as before, as Jarvis and the MCP server send it");
  assert.deepEqual([...new Set(seenFrom())], [other]);
  assert.deepEqual(proxyLines(), [[30, { addresses: 1 }, proxyFound], [40, { ignored: 1 }, proxyIgnored]]);
  assert.equal(JSON.stringify(lines.filter((line) => line.proxy !== undefined)).includes("100.64.0.2"), false, "the proxy's lines hold counts, never an address");
});

test("with TRUSTED_PROXY set, a route sees each forwarded header, the host one too, only when the proxy sent it", async () => {
  const { app } = await hubWith(proxied);
  app.get("/health/forwarded", async (request) => ({ headers: ["x-forwarded-for", "x-forwarded-proto", "x-forwarded-host"].map((name) => request.headers[name] ?? null), host: request.host, protocol: request.protocol, ip: request.ip }));
  const ask = async (from: string) => (await app.inject({ method: "GET", url: "/health/forwarded", remoteAddress: from, headers: { ...fromPhone, host: "api:3000", authorization: `Bearer ${fewest.API_TOKEN}` } })).json();
  assert.deepEqual(await ask(caddy), { headers: ["100.64.0.2", "https", "hub.home"], host: "hub.home", protocol: "https", ip: "100.64.0.2" });
  assert.deepEqual(await ask(other), { headers: [null, null, null], host: "api:3000", protocol: "http", ip: other });
});

test("with TRUSTED_PROXY set, a request with no forwarded headers is never looked up or logged about: the healthcheck, Jarvis and the MCP server", async () => {
  const { app, asked, proxyLines } = await hubWith(proxied, { found: "fails" });
  assert.equal((await app.inject({ method: "GET", url: "/health", headers: { authorization: `Bearer ${fewest.API_TOKEN}` } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/health", remoteAddress: other, headers: { authorization: `Bearer ${fewest.API_TOKEN}` } })).statusCode, 200);
  assert.deepEqual(asked, []);
  assert.deepEqual(proxyLines(), []);
});

test("when the proxy's address changes, the new one is believed within 5 seconds and the old one no longer is", async () => {
  const { app, clock, answers, asked, proxyLines } = await hubWith(proxied);
  const login = (from: string) => app.inject({ method: "POST", url: "/auth/login", remoteAddress: from, headers: fromPhone, payload: rightLogin });
  assert.equal((await login(caddy)).statusCode, 200);
  answers.found = ["172.18.0.7"];
  clock.at += proxyFreshMs - 1;
  assert.equal((await login(caddy)).statusCode, 200, "inside 5 seconds the last answer stands");
  assert.equal(asked.length, 1);
  clock.at += 1;
  assert.equal((await login("172.18.0.7")).statusCode, 200, "the first request after that is looked up before it's judged");
  assert.equal((await login(caddy)).statusCode, 403);
  assert.equal(asked.length, 2);
  assert.deepEqual(proxyLines().map((line) => line[1]), [{ addresses: 1 }, { addresses: 1 }, { ignored: 1 }]);
});

test("when the proxy's name has no address, nothing is trusted, it's said once as a warning, and it's believed again as soon as the name has one", async () => {
  const { app, clock, answers, asked, proxyLines } = await hubWith(proxied, { found: "fails" });
  const login = (from: string) => app.inject({ method: "POST", url: "/auth/login", remoteAddress: from, headers: fromPhone, payload: rightLogin });
  assert.deepEqual([(await login(caddy)).statusCode, (await login(caddy)).json()], [403, plainHttpRefused]);
  clock.at += proxyFreshMs;
  assert.equal((await login(caddy)).statusCode, 403);
  assert.equal(asked.length, 2);
  assert.deepEqual(proxyLines(), [[40, { addresses: 0 }, proxyNotFound], [40, { ignored: 1 }, proxyIgnored]]);
  answers.found = [];
  clock.at += proxyFreshMs;
  assert.equal((await login(caddy)).statusCode, 403, "a name that answers with no address is the same");
  answers.found = [caddy];
  clock.at += proxyFreshMs;
  assert.equal((await login(caddy)).statusCode, 200);
  assert.deepEqual(proxyLines().map((line) => line[1]), [{ addresses: 0 }, { ignored: 1 }, { addresses: 1 }]);
  answers.found = "fails";
  clock.at += proxyFreshMs;
  assert.equal((await login(caddy)).statusCode, 403, "an address the name used to have isn't kept once the name stops answering");
  assert.deepEqual(proxyLines().map((line) => line[1]).slice(3), [{ addresses: 0 }]);
});

test("over a real connection, the address the request really came from is the one judged", async () => {
  const trusted = await hubWith(proxied, { found: ["127.0.0.1"] });
  const untrusted = await hubWith(proxied, { found: [caddy] });
  try {
    const ask = async (app: typeof trusted.app) => {
      const address = await app.listen({ port: 0, host: "127.0.0.1" });
      return fetch(`${address}/auth/login`, { method: "POST", headers: { ...fromPhone, "content-type": "application/json" }, body: JSON.stringify(rightLogin) });
    };
    assert.equal((await ask(trusted.app)).status, 200);
    const refused = await ask(untrusted.app);
    assert.deepEqual([refused.status, await refused.json()], [403, plainHttpRefused]);
    assert.deepEqual(untrusted.seenFrom(), ["127.0.0.1"]);
  } finally {
    await trusted.app.close();
    await untrusted.app.close();
  }
});

test("the ignored-headers warning is written at most once a minute, with how many since the last", async () => {
  const logs: [string, ProxyFacts][] = [];
  const clock = { at: start };
  const trust = createProxyTrust({ name: "caddy", lookup: async () => [caddy], now: () => clock.at, log: (level, facts) => void logs.push([level, facts]) });
  trust.ignored();
  trust.ignored();
  trust.ignored();
  clock.at += proxyWarnMs - 1;
  trust.ignored();
  assert.deepEqual(logs, [["warn", { ignored: 1 }]]);
  clock.at += 1;
  trust.ignored();
  assert.deepEqual(logs, [["warn", { ignored: 1 }], ["warn", { ignored: 4 }]]);
});

test("a look-up that never answers is given up on after its wait, counts as no address, and holds no request up for longer", async () => {
  const logs: ProxyFacts[] = [];
  const trust = createProxyTrust({ name: "caddy", lookup: () => new Promise<string[]>(() => {}), waitMs: 20, log: (_level, facts) => void logs.push(facts) });
  const began = Date.now();
  await trust.fresh();
  assert.ok(Date.now() - began < 2_000);
  assert.equal(trust.trusts(caddy), false);
  assert.deepEqual(logs, [{ addresses: 0 }]);
});

test("while a look-up that was given up on still hasn't answered, no new one is started for a minute, however many requests and 5-second windows pass in it, and nothing is trusted meanwhile", async () => {
  const logs: ProxyFacts[] = [];
  const clock = { at: start };
  let started = 0;
  const trust = createProxyTrust({ name: "caddy", lookup: () => (started++, new Promise<string[]>(() => {})), waitMs: 10, now: () => clock.at, log: (_level, facts) => void logs.push(facts) });
  for (let window = 0; window < 8; window++) {
    await Promise.all(Array.from({ length: 25 }, () => trust.fresh()));
    assert.equal(trust.trusts(caddy), false);
    clock.at += proxyFreshMs;
  }
  assert.equal(started, 1);
  assert.deepEqual(logs, [{ addresses: 0 }]);
});

test("once the look-up that was given up on answers, late, its answer isn't used: the next window starts a new one, and only one is ever unanswered at a time", async () => {
  const clock = { at: start };
  const waiting: ((found: string[]) => void)[] = [];
  let started = 0;
  let unanswered = 0;
  let most = 0;
  const lookup = () => {
    started++;
    most = Math.max(most, ++unanswered);
    return new Promise<string[]>((resolve) => waiting.push(resolve)).finally(() => void unanswered--);
  };
  const trust = createProxyTrust({ name: "caddy", lookup, waitMs: 10, now: () => clock.at });
  await trust.fresh();
  clock.at += proxyFreshMs;
  await trust.fresh();
  assert.equal(started, 1);
  waiting[0]?.([other]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(trust.trusts(other), false, "an answer that came after its wait is thrown away");
  clock.at += proxyFreshMs;
  const next = trust.fresh();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(started, 2);
  waiting[1]?.([caddy]);
  await next;
  assert.deepEqual([trust.trusts(caddy), trust.trusts(other)], [true, false]);
  clock.at += proxyFreshMs;
  const during = trust.fresh();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(started, 3);
  await during;
  clock.at += proxyFreshMs;
  const waits = trust.fresh();
  setTimeout(() => waiting[2]?.([other]), 2);
  await waits;
  assert.equal(started, 4, "one that answers during the next window's wait lets that window start its own");
  assert.equal(most, 1);
  assert.equal(trust.trusts(other), false, "and that window's own look-up hasn't answered, so nothing is trusted");
});

test("a look-up still unanswered after a minute is no longer waited on: one new one starts and a warning with a count is logged, and Caddy is trusted again once a new one answers, even if the old one answers late", async () => {
  const logs: [string, ProxyFacts, string][] = [];
  const clock = { at: start };
  const waiting: ((found: string[]) => void)[] = [];
  let started = 0;
  const lookup = () => (++started <= 2 ? new Promise<string[]>((resolve) => waiting.push(resolve)) : Promise.resolve([caddy]));
  const trust = createProxyTrust({ name: "caddy", lookup, waitMs: 10, now: () => clock.at, log: (level, facts, message) => void logs.push([level, facts, message]) });
  assert.equal(proxyStuckMs, 60_000);
  for (; clock.at < start + proxyStuckMs; clock.at += proxyFreshMs) {
    await Promise.all(Array.from({ length: 5 }, () => trust.fresh()));
    assert.deepEqual([started, trust.trusts(caddy)], [1, false]);
  }
  await trust.fresh();
  assert.deepEqual([started, trust.trusts(caddy)], [2, false], "a minute on, the first is given up on and a second starts, which hasn't answered either");
  waiting[0]?.([other]);
  await new Promise((resolve) => setImmediate(resolve));
  for (clock.at += proxyFreshMs; clock.at < start + 2 * proxyStuckMs; clock.at += proxyFreshMs) {
    await trust.fresh();
    assert.deepEqual([started, trust.trusts(caddy), trust.trusts(other)], [2, false, false], "the first answering late isn't used, and no third starts before the second has had its minute");
  }
  await trust.fresh();
  assert.deepEqual([started, trust.trusts(caddy)], [3, true]);
  for (let window = 0; window < 30; window++) {
    clock.at += proxyFreshMs;
    await trust.fresh();
  }
  clock.at += 10 * proxyStuckMs;
  await trust.fresh();
  assert.equal(trust.trusts(caddy), true);
  assert.deepEqual(logs.map(([level, facts]) => [level, facts]), [["warn", { addresses: 0 }], ["warn", { givenUp: 1 }], ["warn", { givenUp: 2 }], ["info", { addresses: 1 }]], "look-ups that answered are never counted as given up on, however long the quiet after them");
  assert.equal(logs[1]?.[2], proxyGivenUp);
});

test("a name service that never answers is left with at most two look-ups unanswered at once, the stuck one and one more, however long it goes on and however many requests come", async () => {
  const logs: ProxyFacts[] = [];
  const clock = { at: start };
  let started = 0;
  const trust = createProxyTrust({ name: "caddy", lookup: () => (started++, new Promise<string[]>(() => {})), waitMs: 5, now: () => clock.at, log: (_level, facts) => void logs.push(facts) });
  assert.equal(proxyMostUnanswered, 2);
  for (; clock.at <= start + 10 * proxyStuckMs; clock.at += proxyFreshMs) {
    await Promise.all(Array.from({ length: 10 }, () => trust.fresh()));
    assert.ok(started <= proxyMostUnanswered, `${started} look-ups started by ${(clock.at - start) / 1000} seconds`);
    assert.equal(trust.trusts(caddy), false);
  }
  assert.equal(started, 2, "the second starts a minute in, and with both stuck no third ever does");
  assert.deepEqual(logs, [{ addresses: 0 }, { givenUp: 1 }]);
});

test("with two look-ups stuck, Caddy is trusted again once the second answers, and a stuck one answering late frees its place for one more", async () => {
  const clock = { at: start };
  const waiting: ((found: string[]) => void)[] = [];
  let started = 0;
  let open = 0;
  let mostOpen = 0;
  const lookup = () => {
    started++;
    open++;
    mostOpen = Math.max(mostOpen, open);
    const answer = started <= 2 || started === 4 ? new Promise<string[]>((resolve) => waiting.push(resolve)) : Promise.resolve([caddy]);
    return answer.finally(() => void open--);
  };
  const trust = createProxyTrust({ name: "caddy", lookup, waitMs: 5, now: () => clock.at });
  for (; clock.at <= start + 5 * proxyStuckMs; clock.at += proxyFreshMs) await trust.fresh();
  assert.deepEqual([started, trust.trusts(caddy)], [2, false]);
  waiting[1]?.([other]);
  await new Promise((resolve) => setImmediate(resolve));
  clock.at += proxyFreshMs;
  await trust.fresh();
  assert.deepEqual([started, trust.trusts(caddy), trust.trusts(other)], [3, true, false], "the second answering lets a third start, which answers, while the first still hasn't");
  for (let window = 0; window < 3; window++) {
    clock.at += proxyFreshMs;
    await trust.fresh();
  }
  assert.equal(started, 4);
  assert.equal(trust.trusts(caddy), false, "the fourth hasn't answered");
  for (clock.at += proxyFreshMs; clock.at <= start + 12 * proxyStuckMs; clock.at += proxyFreshMs) await trust.fresh();
  assert.deepEqual([started, mostOpen], [4, 2], "with the first and fourth both stuck, nothing more starts");
  waiting[0]?.([other]);
  await new Promise((resolve) => setImmediate(resolve));
  clock.at += proxyFreshMs;
  await trust.fresh();
  assert.deepEqual([started, trust.trusts(caddy), mostOpen], [5, true, 2], "the first answering late frees its place, so the fourth is given up on and a fifth answers");
});

test("a look-up that fails outright isn't counted as unanswered: the next window asks again", async () => {
  const clock = { at: start };
  let started = 0;
  const trust = createProxyTrust({ name: "caddy", lookup: async () => (started++, Promise.reject(new Error("ENOTFOUND"))), now: () => clock.at });
  await trust.fresh();
  clock.at += proxyFreshMs;
  await trust.fresh();
  assert.equal(started, 2);
});

test("look-ups that overlap share one answer, addresses are compared in their plain form, and nothing is trusted before the first look-up", async () => {
  let asked = 0;
  const trust = createProxyTrust({ name: "caddy", lookup: async () => (asked++, ["::ffff:172.18.0.5", "FD00::5"]), now: () => start });
  assert.equal(trust.trusts(caddy), false);
  await Promise.all([trust.fresh(), trust.fresh(), trust.fresh()]);
  assert.equal(asked, 1);
  assert.equal(trust.trusts(caddy), true);
  assert.equal(trust.trusts("::ffff:172.18.0.5"), true);
  assert.equal(trust.trusts("fd00::5"), true);
  assert.equal(trust.trusts(other), false);
  assert.equal(trust.trusts(undefined), false);
  assert.equal(plainAddress("::FFFF:10.0.0.1"), "10.0.0.1");
});

test("the look-up the API uses gives every address a name has, and an address as itself", async () => {
  assert.deepEqual(await systemLookup("127.0.0.1"), ["127.0.0.1"]);
  await assert.rejects(systemLookup("no-such-proxy.invalid"));
});
