import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { addressOf, blockedReasons, logPageSize, logUrl, mostLogPages, readAdguard, statsHoursOf } from "./adguard.js";

const user = "hub-reader";
const password = "s3cret-adguard-pass:word";
const since = Date.parse("2026-11-27T10:00:00Z");

type Handler = (request: IncomingMessage, response: ServerResponse, url: URL) => void;

async function standIn(t: TestContext, handler: Handler) {
  const asked: { path: string; query: URLSearchParams; authorization: string | undefined }[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in");
    asked.push({ path: url.pathname, query: url.searchParams, authorization: request.headers.authorization });
    handler(request, response, url);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve()))));
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

function json(response: ServerResponse, body: unknown, status = 200) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const clients = {
  clients: [{ name: "Laptop", ids: ["192.0.2.10", "2001:DB8::10", "aa:bb:cc:dd:ee:ff"], tags: [] }],
  auto_clients: [{ ip: "192.0.2.20", name: "tv.example.home", source: "ARP" }, { ip: "192.0.2.10", name: "duplicate", source: "ARP" }, { ip: "not-an-ip", name: "odd" }],
  supported_tags: [],
};
const stats = { num_dns_queries: 900, num_blocked_filtering: 120, top_clients: [{ "192.0.2.10": 400 }, { "2001:db8::10": 50 }, { "192.0.2.20": 300 }, { "100.64.0.2": 100 }, { "192.0.2.30": "lots" }] };

function entry(client: string, name: string, time = "2026-11-28T09:00:00Z", reason = "FilteredBlackList") {
  return { client, question: { name, type: "A", class: "IN" }, reason, time, status: "NOERROR" };
}

function adguard(log: unknown = { data: [entry("192.0.2.10", "ads.example.com"), entry("192.0.2.10", "ads.example.com"), entry("192.0.2.10", "track.example.net"), entry("2001:db8::10", "ADS.example.com."), entry("100.64.0.2", "ads.example.org"), entry("192.0.2.10", "allowed.example.com", undefined, "NotFilteredNotFound"), entry("192.0.2.10", "evening.example.com", "2026-11-27T22:00:00Z"), entry("192.0.2.10", "older.example.com", "2026-11-27T09:59:59Z")], oldest: "2026-11-27T09:59:59Z" }): Handler {
  return (_request, response, url) => {
    if (url.pathname === "/control/clients") return json(response, clients);
    if (url.pathname === "/control/stats") return json(response, stats);
    if (url.pathname === "/control/stats/config") return json(response, { enabled: true, interval: 7 * 24 * 60 * 60 * 1000, ignored: [], ignored_enabled: false });
    if (url.pathname === "/control/querylog") return json(response, log);
    json(response, { error: "no" }, 404);
  };
}

test("AdGuard is asked for its clients, its stats, its stats settings and the last day's blocked queries, with the hub's own login as HTTP Basic auth", async (t) => {
  const { asked, url } = await standIn(t, adguard());
  await readAdguard({ url, user, password, since });
  assert.deepEqual(asked.map((one) => one.path).sort(), ["/control/clients", "/control/querylog", "/control/stats", "/control/stats/config"]);
  for (const one of asked) assert.equal(one.authorization, `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`);
  const log = asked.find((one) => one.path === "/control/querylog");
  assert.deepEqual(log?.query.getAll("reason"), ["FilteredBlackList", "FilteredSafeBrowsing", "FilteredParental", "FilteredBlockedService"]);
  assert.equal(log?.query.get("limit"), "1000");
  assert.equal(log?.query.has("older_than"), false);
  assert.deepEqual([...blockedReasons], ["FilteredBlackList", "FilteredSafeBrowsing", "FilteredParental", "FilteredBlockedService"]);
  assert.equal(logUrl("http://adguard:3000", "2026-11-28T08:00:00Z"), "http://adguard:3000/control/querylog?limit=1000&reason=FilteredBlackList&reason=FilteredSafeBrowsing&reason=FilteredParental&reason=FilteredBlockedService&older_than=2026-11-28T08%3A00%3A00Z");
});

test("each client gets its addresses, its queries over the stats period and its blocked count and domains from the last 24 hours of the log, blocked entries only", async (t) => {
  const { url } = await standIn(t, adguard());
  const read = await readAdguard({ url, user, password, since });
  assert.deepEqual([read.queries, read.blocked, read.statsHours, read.logCapped], [900, 120, 168, false]);
  assert.deepEqual(read.clients.map((client) => [client.name, client.addresses, client.queries, client.blocked]), [
    ["Laptop", ["192.0.2.10", "2001:db8::10"], 450, 5],
    ["tv.example.home", ["192.0.2.20"], 300, 0],
    ["", ["100.64.0.2"], 100, 1],
  ]);
  assert.deepEqual(read.clients[0].domains, [["ads.example.com", 3], ["evening.example.com", 1], ["track.example.net", 1]]);
  assert.deepEqual(read.clients[0].ids, ["192.0.2.10", "2001:db8::10", "aa:bb:cc:dd:ee:ff"]);
});

test("null lists, as AdGuard sends for empty ones, are read as empty", async (t) => {
  const { url } = await standIn(t, (_request, response, at) => json(response, at.pathname === "/control/stats" ? { num_dns_queries: 0, num_blocked_filtering: 0, top_clients: null } : at.pathname === "/control/clients" ? { clients: null, auto_clients: null } : { data: null, oldest: "" }));
  assert.deepEqual(await readAdguard({ url, user, password, since }), { queries: 0, blocked: 0, statsHours: null, logCapped: false, clients: [] });
});

test("the log is read a page at a time, older each time, until a page is short, goes past 24 hours or repeats, at most four pages, and says when it hit that cap", async (t) => {
  const full = (time: string, length = logPageSize) => ({ data: Array.from({ length }, () => entry("192.0.2.10", "ads.example.com", time)), oldest: time });
  const paging = async (page: (n: number) => unknown) => {
    let n = 0;
    const { asked, url } = await standIn(t, (request, response, at) => (at.pathname === "/control/querylog" ? json(response, page(n++)) : adguard()(request, response, at)));
    const read = await readAdguard({ url, user, password, since });
    return { olderThan: asked.filter((one) => one.path === "/control/querylog").map((one) => one.query.get("older_than")), blocked: read.clients[0].blocked, capped: read.logCapped };
  };
  assert.equal(mostLogPages, 4);
  assert.deepEqual(await paging((n) => full(`2026-11-28T0${9 - n}:00:00Z`)), { olderThan: [null, "2026-11-28T09:00:00Z", "2026-11-28T08:00:00Z", "2026-11-28T07:00:00Z"], blocked: 4 * logPageSize, capped: true });
  assert.deepEqual(await paging(() => full("2026-11-28T10:00:00Z")), { olderThan: [null, "2026-11-28T10:00:00Z"], blocked: 2 * logPageSize, capped: false });
  assert.deepEqual(await paging(() => full("2026-11-27T09:00:00Z")), { olderThan: [null], blocked: 0, capped: false });
  assert.deepEqual(await paging(() => full("2026-11-28T10:00:00Z", 5)), { olderThan: [null], blocked: 5, capped: false });
});

test("a refused login, another status, a reply that isn't JSON or isn't the right shape, a redirect, no answer in time, or no connection, are each said in plain words, never with the login", async (t) => {
  const cases: [Handler, string][] = [
    [(_q, r) => json(r, { error: `bad ${password}` }, 401), "AdGuard refused the hub's login (401): check ADGUARD_USER and ADGUARD_PASSWORD"],
    [(_q, r) => json(r, { error: "no" }, 403), "AdGuard refused the hub's login (403): check ADGUARD_USER and ADGUARD_PASSWORD"],
    [(_q, r) => json(r, { error: password }, 500), "AdGuard replied 500"],
    [(_q, r) => (r.writeHead(200), r.end(`<html>${password}</html>`)), "AdGuard's reply wasn't JSON"],
    [(_q, r, u) => json(r, u.pathname === "/control/clients" ? [password] : {}), "AdGuard's client list wasn't what the hub expected"],
    [(_q, r, u) => json(r, u.pathname === "/control/clients" ? { clients: password } : {}), "AdGuard's client list wasn't what the hub expected"],
    [(_q, r, u) => (u.pathname === "/elsewhere" ? json(r, {}) : (r.writeHead(302, { location: "/elsewhere" }), r.end())), "AdGuard answered with a redirect, which isn't followed"],
    [() => undefined, "AdGuard didn't answer within 0.2 seconds"],
  ];
  for (const [handler, why] of cases) {
    const { asked, url } = await standIn(t, handler);
    await assert.rejects(readAdguard({ url, user, password, since, ms: 200 }), (error: Error) => error.message === why && !error.message.includes(password) && !error.message.includes(user), why);
    assert.ok(!asked.some((one) => one.path === "/elsewhere"), "a redirect is never followed");
  }
  await assert.rejects(readAdguard({ url: "http://127.0.0.1:1", user, password, since }), { message: "couldn't reach AdGuard" });
});

test("the stats period is AdGuard's interval in milliseconds as whole hours, and unknown if it's missing, odd, or the settings can't be read", async (t) => {
  assert.deepEqual([statsHoursOf({ interval: 86_400_000 }), statsHoursOf({ interval: 3_600_000 }), statsHoursOf({ interval: 7_776_000_000 })], [24, 1, 2160]);
  for (const odd of [{}, { interval: 1 }, { interval: 0 }, { interval: -3_600_000 }, { interval: "86400000" }, { interval: 90 }, null, [86_400_000]]) assert.equal(statsHoursOf(odd), null, JSON.stringify(odd));
  const { asked, url } = await standIn(t, (request, response, at) => (at.pathname === "/control/stats/config" ? json(response, { message: "no" }, 404) : adguard()(request, response, at)));
  const read = await readAdguard({ url, user, password, since });
  assert.deepEqual([read.statsHours, read.queries], [null, 900]);
  const settings = asked.filter((one) => one.path === "/control/stats/config");
  assert.deepEqual(settings.map((one) => [...one.query.keys()]), [[]], "only the GET, never /control/stats/config/update");
  assert.ok(!asked.some((one) => one.path.endsWith("/update")));
});

test("addresses are plain IPv4 or IPv6, never zoned or IPv4-mapped", () => {
  assert.deepEqual(["192.0.2.1", "2001:DB8::1", "2001:0db8:0000::0001", "100.64.0.2", "64:ff9b::192.0.2.1"].map(addressOf), ["192.0.2.1", "2001:db8::1", "2001:db8::1", "100.64.0.2", "64:ff9b::c000:201"]);
  for (const bad of ["fe80::1%eth0", "fe80::1%25eth0", "::ffff:192.0.2.1", "::FFFF:c000:0201", "0:0:0:0:0:ffff:192.0.2.1", "192.0.2.1/24", "aa:bb:cc:dd:ee:ff", "cli123", "", 7]) assert.equal(addressOf(bad), null, String(bad));
});

test("a client AdGuard knows by MAC, CIDR or ClientID gets its log entries by its name and its stats by the addresses learned, so it's one device", async (t) => {
  const persistent = {
    clients: [
      { name: "Kitchen tablet", ids: ["AA:BB:CC:00:11:22"] },
      { name: "Guest range", ids: ["192.0.2.128/25"] },
      { name: "Encrypted phone", ids: ["cli123"] },
    ],
    auto_clients: [{ ip: "192.0.2.40", name: "tablet.example.home", source: "ARP" }, { ip: "192.0.2.200", name: "guest.example.home", source: "ARP" }],
  };
  const named = (client: string, name: string, more: Record<string, unknown> = {}) => ({ ...entry(client, "ads.example.com"), client_info: { name, disallowed: false, disallowed_rule: "", whois: {} }, ...more });
  const log = { data: [named("192.0.2.40", "Kitchen tablet"), named("192.0.2.40", "Kitchen tablet"), named("192.0.2.200", "guest.example.home"), named("192.0.2.60", "Encrypted phone", { client_id: "cli123" }), named("192.0.2.61", "someone.example.home")], oldest: "" };
  const counts = { num_dns_queries: 50, num_blocked_filtering: 5, top_clients: [{ "192.0.2.40": 20 }, { "192.0.2.200": 10 }, { "192.0.2.60": 7 }, { "192.0.2.61": 3 }] };
  const { url } = await standIn(t, (_request, response, at) => json(response, at.pathname === "/control/clients" ? persistent : at.pathname === "/control/stats" ? counts : at.pathname === "/control/querylog" ? log : {}));
  const read = await readAdguard({ url, user, password, since });
  assert.deepEqual(read.clients.map((one) => [one.name, one.addresses, one.queries, one.blocked]), [
    ["Kitchen tablet", ["192.0.2.40"], 20, 2],
    ["Guest range", [], 10, 1],
    ["Encrypted phone", ["192.0.2.60"], 7, 1],
    ["", ["192.0.2.61"], 3, 1],
  ]);
});
