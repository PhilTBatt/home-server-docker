import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { createKuma, freshBeat, heartbeatTime, joined, kumaRefused, kumaWhys, mostMonitors, newestBeat, staleBeatMs, uptimeOf, type KumaFacts } from "./read.js";
import { readKumaUrl, type KumaSettings } from "./settings.js";
import type { KumaRead } from "./types.js";

const slug = "home";
const start = Date.parse("2026-11-28T12:00:00Z");

type Asked = { method: string; path: string; headers: Record<string, string | string[] | undefined> };
type Fake = { page: unknown; beats: unknown; pageStatus: number; beatsStatus: number; raw: string | null; redirect: boolean; waitMs: number };

function kumaDate(at: number): string {
  return new Date(at).toISOString().replace("T", " ").replace("Z", "");
}

function beat(status: number, at: number, ping: unknown = 20) {
  return { status, time: kumaDate(at), msg: "", ping };
}

function monitor(id: unknown, name: unknown, more: Record<string, unknown> = {}) {
  return { id, name, type: "http", sendUrl: 0, ...more };
}

function page(groups: unknown[] = [{ id: 1, name: "Media", weight: 1, monitorList: [monitor(1, "Jellyfin"), monitor(2, "Seerr")] }, { id: 2, name: "Network", weight: 2, monitorList: [monitor(3, "AdGuard", { type: "dns" })] }], more: Record<string, unknown> = {}) {
  return { config: { slug, title: "Home Hub", description: null, published: true }, incidents: [], publicGroupList: groups, maintenanceList: [], ...more };
}

function beats(more: Record<string, unknown> = {}) {
  return {
    heartbeatList: { "1": [beat(0, start - 120_000), beat(1, start - 60_000, 12)], "2": [beat(1, start - 120_000), beat(0, start - 60_000, null)], "3": [beat(2, start - 30_000)] },
    uptimeList: { "1_24": 0.998, "2_24": 0.5, "3_24": 1 },
    ...more,
  };
}

function json(response: ServerResponse, body: unknown, status = 200) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function standIn(t: TestContext, over: Partial<Fake> = {}) {
  const fake: Fake = { page: page(), beats: beats(), pageStatus: 200, beatsStatus: 200, raw: null, redirect: false, waitMs: 0, ...over };
  const asked: Asked[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in");
    asked.push({ method: request.method ?? "", path: url.pathname, headers: request.headers });
    const answer = () => {
      if (url.pathname === "/elsewhere") return json(response, page());
      if (fake.redirect) return (response.writeHead(302, { location: "/elsewhere" }), response.end());
      if (fake.raw !== null) return (response.writeHead(200, { "content-type": "application/json" }), response.end(fake.raw));
      if (url.pathname === `/api/status-page/heartbeat/${slug}`) return fake.beatsStatus === 200 ? json(response, fake.beats) : json(response, { status: "fail", msg: "Status Page Not Found" }, fake.beatsStatus);
      if (url.pathname === `/api/status-page/${slug}`) return fake.pageStatus === 200 ? json(response, fake.page) : json(response, { status: "fail", msg: "Status Page Not Found" }, fake.pageStatus);
      json(response, { status: "fail", msg: "Status Page Not Found" }, 404);
    };
    if (fake.waitMs > 0) setTimeout(answer, fake.waitMs);
    else answer();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve()))));
  const port = (server.address() as AddressInfo).port;
  return { fake, asked, url: `http://127.0.0.1:${port}`, port };
}

function settingsFor(url: string, more: Partial<KumaSettings> = {}): KumaSettings {
  return { on: true, url, slug, ...more };
}

function clocked(url: string, more: Partial<KumaSettings> = {}) {
  const clock = { at: start };
  const logs: KumaFacts[] = [];
  const reader = createKuma(settingsFor(url, more), { now: () => clock.at, log: (facts) => logs.push(facts) });
  return { clock, logs, reader };
}

const seenWhys: string[] = [];
const seenOutputs: string[] = [];

function keep(read: KumaRead, logs: KumaFacts[] = []): KumaRead {
  if (read.source.why !== null) seenWhys.push(read.source.why);
  seenOutputs.push(JSON.stringify(read), JSON.stringify(logs));
  return read;
}

const failedRead = (why: string): KumaRead => ({ source: { state: "failed", why }, title: null, monitors: [], up: 0, down: 0, pending: 0, maintenance: 0, unknown: 0, incident: null, dropped: 0 });

test("the hub GETs the status page and its heartbeats with no login, and each monitor takes its newest heartbeat's state", async (t) => {
  const { asked, url } = await standIn(t);
  const { reader, logs } = clocked(url);
  const read = keep(await reader.read(), logs);
  assert.deepEqual(asked.map((one) => [one.method, one.path]).sort(), [["GET", "/api/status-page/heartbeat/home"], ["GET", "/api/status-page/home"]]);
  for (const one of asked) assert.deepEqual([one.headers.authorization, one.headers.cookie, one.headers.accept], [undefined, undefined, "application/json"]);
  assert.deepEqual(read, {
    source: { state: "ok", why: null },
    title: "Home Hub",
    monitors: [
      { id: 1, name: "Jellyfin", group: "Media", type: "http", state: "up", pingMs: 12, uptime24: 0.998, seenAt: "2026-11-28T11:59:00.000Z" },
      { id: 2, name: "Seerr", group: "Media", type: "http", state: "down", pingMs: null, uptime24: 0.5, seenAt: "2026-11-28T11:59:00.000Z" },
      { id: 3, name: "AdGuard", group: "Network", type: "dns", state: "pending", pingMs: 20, uptime24: 1, seenAt: "2026-11-28T11:59:30.000Z" },
    ],
    up: 1,
    down: 1,
    pending: 1,
    maintenance: 0,
    unknown: 0,
    incident: null,
    dropped: 0,
  });
  assert.deepEqual(logs, [{ monitors: 3, down: 1, dropped: 0, ms: 0, state: "ok" }]);
});

test("a slug with capitals is asked for in lowercase, as Kuma lowercases every slug", async (t) => {
  const { asked, url } = await standIn(t);
  assert.equal(keep(await clocked(url, { slug: "HOME" }).reader.read()).source.state, "ok");
  assert.deepEqual(asked.map((one) => one.path).sort(), ["/api/status-page/heartbeat/home", "/api/status-page/home"]);
});

test("a monitor with no heartbeat, or only odd ones, is unknown; maintenance is its own state", async (t) => {
  const { url } = await standIn(t, {
    page: page([{ name: "All", monitorList: [monitor(1, "One"), monitor(2, "Two"), monitor(3, "Three"), monitor(4, "Four")] }]),
    beats: { heartbeatList: { "1": [beat(3, start - 1000)], "2": [], "3": [{ status: 7, time: kumaDate(start) }, { status: "1", time: kumaDate(start) }, null, { status: 1.5 }] }, uptimeList: {} },
  });
  const read = keep(await clocked(url).reader.read());
  assert.deepEqual(read.monitors.map((one) => [one.id, one.state, one.pingMs, one.seenAt, one.uptime24]), [[1, "maintenance", 20, "2026-11-28T11:59:59.000Z", null], [2, "unknown", null, null, null], [3, "unknown", null, null, null], [4, "unknown", null, null, null]]);
  assert.deepEqual([read.up, read.down, read.pending, read.maintenance, read.unknown], [0, 0, 0, 1, 3]);
});

test("a monitor whose newest heartbeat is over 2 hours old, or has no time, is unknown, as a paused monitor keeps its last beat", async (t) => {
  assert.equal(staleBeatMs, 2 * 60 * 60 * 1000);
  const { url } = await standIn(t, {
    page: page([{ name: "All", monitorList: [monitor(1, "Edge"), monitor(2, "Paused"), monitor(3, "No time"), monitor(4, "Ahead")] }]),
    beats: { heartbeatList: { "1": [beat(1, start - staleBeatMs)], "2": [beat(0, start - staleBeatMs - 1000)], "3": [{ status: 1, time: "junk", ping: 5 }], "4": [beat(1, start + 30_000)] }, uptimeList: { "2_24": 0 } },
  });
  const read = keep(await clocked(url).reader.read());
  assert.deepEqual(read.monitors.map((one) => [one.id, one.state, one.pingMs, one.seenAt]), [[1, "up", 20, "2026-11-28T10:00:00.000Z"], [2, "unknown", null, "2026-11-28T09:59:59.000Z"], [3, "unknown", null, null], [4, "up", 20, "2026-11-28T12:00:30.000Z"]]);
  assert.deepEqual([read.up, read.down, read.unknown], [2, 0, 2]);
  const later = clocked(url);
  later.clock.at = start + 3 * 60 * 60 * 1000;
  assert.equal(keep(await later.reader.read()).unknown, 4);
  assert.equal(freshBeat({ state: "up", pingMs: 1, seenAt: null }, start), null);
  assert.equal(joined(page(), beats(), start + staleBeatMs + 60_001).unknown, 3);
  assert.equal(joined(page(), beats(), start).unknown, 0);
});

test("monitors and groups with odd fields are dropped and counted, names are tidied and cut, and a monitor shown twice is listed once", async (t) => {
  const groups = [
    { name: "Media \u202eevil\u202c\u0007 group that is much too long to fit in forty", monitorList: [monitor(1, " Jelly\u200bfin\n"), monitor(0, "Zero"), monitor(-1, "Minus"), monitor(1.5, "Half"), monitor("4", "Text id"), monitor(Number.MAX_SAFE_INTEGER + 2, "Huge"), monitor(5, ""), monitor(6, "\u200b\u0000"), monitor(7, 42), null, "monitor", monitor(8, "x".repeat(70), { type: "keyword-and-more-words-than-twenty" })] },
    { name: 12, monitorList: [monitor(1, "Jellyfin again"), monitor(9, "Nine", { type: 3 })] },
    { name: "No list" },
    "group",
    null,
  ];
  const { url } = await standIn(t, { page: page(groups, { config: { title: `  Home\u0000 Hub ${"t".repeat(80)}` } }), beats: { heartbeatList: {}, uptimeList: {} } });
  const read = keep(await clocked(url).reader.read());
  assert.deepEqual(read.monitors.map((one) => [one.id, one.name, one.group, one.type]), [
    [1, "Jelly fin", "Media evil group that is much too long t", "http"],
    [8, "x".repeat(60), "Media evil group that is much too long t", "keyword-and-more-wor"],
    [9, "Nine", "", ""],
  ]);
  assert.equal(read.dropped, 13);
  assert.equal(read.title, `Home Hub ${"t".repeat(51)}`);
  assert.ok(read.monitors.every((one) => one.name.length <= 60 && one.group.length <= 40 && one.type.length <= 20));
});

test("at most 200 monitors are kept, the rest counted as dropped", async (t) => {
  const list = Array.from({ length: mostMonitors + 7 }, (_, index) => monitor(index + 1, `Monitor ${index + 1}`));
  const { url } = await standIn(t, { page: page([{ name: "Many", monitorList: list }]), beats: { heartbeatList: {}, uptimeList: {} } });
  const read = keep(await clocked(url).reader.read());
  assert.deepEqual([read.monitors.length, read.dropped, read.unknown, read.monitors.at(-1)?.id], [200, 7, 200, 200]);
});

test("a missing title is null, and the first pinned incident's title is tidied and cut to 80", async (t) => {
  const incidents = [{ title: "Not pinned", pin: false }, { title: "\u200b", pin: true }, { title: 5, pin: true }, { title: ` Disk\u0007 swap ${"w".repeat(90)}`, pin: true, style: "danger", content: "anything" }, { title: "Later", pin: true }];
  const { url } = await standIn(t, { page: page(undefined, { config: { slug }, incidents }) });
  const read = keep(await clocked(url).reader.read());
  assert.equal(read.title, null);
  assert.equal(read.incident, `Disk swap ${"w".repeat(70)}`);
  const none = await standIn(t, { page: page(undefined, { incidents: "none" }) });
  assert.equal(keep(await clocked(none.url).reader.read()).incident, null);
});

test("Kuma's heartbeat times are read as UTC, ISO times are taken too, and anything else is null", () => {
  assert.equal(heartbeatTime("2026-11-28 12:00:00.123"), "2026-11-28T12:00:00.123Z");
  assert.equal(heartbeatTime("2026-11-28 12:00:00"), "2026-11-28T12:00:00.000Z");
  assert.equal(heartbeatTime("2026-11-28 12:00:00.5"), "2026-11-28T12:00:00.500Z");
  assert.equal(heartbeatTime("2026-11-28T12:00:00.123Z"), "2026-11-28T12:00:00.123Z");
  assert.equal(heartbeatTime("2026-11-28T12:00:00+01:00"), "2026-11-28T11:00:00.000Z");
  assert.equal(heartbeatTime("2026-11-28T12:00:00"), "2026-11-28T12:00:00.000Z");
  assert.equal(heartbeatTime("2028-02-29 00:00:00"), "2028-02-29T00:00:00.000Z");
  for (const junk of ["", "yesterday", "2026-02-30 00:00:00", "2026-02-29 00:00:00", "2026-13-01 00:00:00", "2026-11-28 24:00:00", "2026-11-28 12:60:00", "2026-11-28 12:00:00.1234", "2026-11-28 12:00:00Z", " 2026-11-28 12:00:00", "28/11/2026 12:00", "1970-01-01 00:00:00", `2026-11-28 12:00:00${" ".repeat(40)}`, 1_795_867_200_000, null, undefined, {}]) assert.equal(heartbeatTime(junk), null, JSON.stringify(junk));
});

test("the newest heartbeat wins by its time, whatever the order; one with no time loses to a timed one; with no times the last wins", () => {
  assert.deepEqual(newestBeat([beat(0, start), beat(1, start - 60_000), beat(2, start - 30_000)]), { state: "down", pingMs: 20, seenAt: "2026-11-28T12:00:00.000Z" });
  assert.deepEqual(newestBeat([beat(1, start - 1000), { status: 0, time: "junk", ping: 5 }]), { state: "up", pingMs: 20, seenAt: "2026-11-28T11:59:59.000Z" });
  assert.deepEqual(newestBeat([{ status: 0, time: "junk", ping: 5 }, beat(1, start - 1000)]), { state: "up", pingMs: 20, seenAt: "2026-11-28T11:59:59.000Z" });
  assert.deepEqual(newestBeat([{ status: 0, time: null, ping: 5 }, { status: 3, ping: 6 }]), { state: "maintenance", pingMs: 6, seenAt: null });
  assert.deepEqual(newestBeat([beat(0, start), beat(1, start)]), { state: "up", pingMs: 20, seenAt: "2026-11-28T12:00:00.000Z" }, "a tie goes to the later one, as Kuma lists oldest first");
  for (const ping of [-1, 600_001, "12", null, Number.MAX_VALUE]) assert.equal(newestBeat([beat(1, start, ping)])?.pingMs, null, String(ping));
  assert.equal(newestBeat([beat(1, start, 0)])?.pingMs, 0);
  for (const odd of [undefined, null, "list", {}, [], [null, 1, "x", { status: 4 }, { status: -1 }]]) assert.equal(newestBeat(odd), null, JSON.stringify(odd));
});

test("24-hour uptime is a share from 0 to 1, a hair outside clamped, anything else null", async (t) => {
  assert.deepEqual([0, 0.998, 1, 1 + 1e-9, -1e-9].map(uptimeOf), [0, 0.998, 1, 1, 0]);
  for (const odd of [1.01, -0.01, 99.8, "1", null, undefined, Infinity, NaN]) assert.equal(uptimeOf(odd), null, String(odd));
  const { url } = await standIn(t, { beats: beats({ uptimeList: { "1_24": 1.5, "2_24": "0.5", "3_24": 1.0000000001, "1_720": 1 } }) });
  assert.deepEqual(keep(await clocked(url).reader.read()).monitors.map((one) => one.uptime24), [null, null, 1]);
  const none = await standIn(t, { beats: beats({ uptimeList: "none" }) });
  assert.deepEqual(keep(await clocked(none.url).reader.read()).monitors.map((one) => one.uptime24), [null, null, null]);
});

test("a status page Kuma doesn't have, and Kuma's other refusals, fail the read in fixed words", async (t) => {
  assert.deepEqual([404, 503, 403, 500].map(kumaRefused), [kumaWhys.noSuchPage, kumaWhys.busy, "Kuma replied 403", "Kuma replied 500"]);
  for (const [over, why] of [[{ pageStatus: 404 }, kumaWhys.noSuchPage], [{ pageStatus: 503 }, kumaWhys.busy], [{ pageStatus: 403 }, "Kuma replied 403"], [{ beatsStatus: 500 }, "Kuma replied 500"], [{ beatsStatus: 404 }, kumaWhys.noSuchPage]] as const) {
    const { url } = await standIn(t, over);
    assert.deepEqual(keep(await clocked(url).reader.read()), failedRead(why), JSON.stringify(over));
  }
});

test("odd answers, a reply that isn't JSON or is too big, and a redirect are refused in fixed words; a redirect is never followed", async (t) => {
  for (const [over, why] of [
    [{ page: [] }, kumaWhys.oddPage],
    [{ page: { config: {}, publicGroupList: {} } }, kumaWhys.oddPage],
    [{ page: { publicGroupList: [] } }, kumaWhys.oddPage],
    [{ beats: { uptimeList: {} } }, kumaWhys.oddHeartbeats],
    [{ beats: { heartbeatList: [] } }, kumaWhys.oddHeartbeats],
    [{ beats: "beats" }, kumaWhys.oddHeartbeats],
    [{ raw: "<html>Kuma</html>" }, kumaWhys.notJson],
    [{ raw: `"${"x".repeat(8 * 1024 * 1024)}"` }, kumaWhys.tooBig],
  ] as const) {
    const { url } = await standIn(t, over);
    assert.deepEqual(keep(await clocked(url).reader.read()), failedRead(why), JSON.stringify(over).slice(0, 80));
  }
  const redirect = await standIn(t, { redirect: true });
  assert.deepEqual(keep(await clocked(redirect.url).reader.read()), failedRead(kumaWhys.redirect));
  assert.ok(!redirect.asked.some((one) => one.path === "/elsewhere"));
});

test("Kuma not answering, or too slowly, says so; a slug that isn't one asks nothing", async (t) => {
  const { url, asked } = await standIn(t);
  const closed = createServer();
  await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
  const port = (closed.address() as AddressInfo).port;
  await new Promise<void>((resolve) => closed.close(() => resolve()));
  assert.deepEqual(keep(await clocked(`http://127.0.0.1:${port}`).reader.read()), failedRead(kumaWhys.unreachable));
  const slow = createKuma(settingsFor(url), { fetcher: (async () => Promise.reject(new DOMException("timed out", "TimeoutError"))) as typeof fetch });
  assert.deepEqual(keep(await slow.read()), failedRead(kumaWhys.slow));
  const thrown = createKuma(settingsFor(url), { fetcher: (async () => Promise.reject("odd")) as typeof fetch });
  assert.deepEqual(keep(await thrown.read()), failedRead(kumaWhys.unreachable));
  const odd = createKuma(settingsFor(url), { fetcher: (async () => ({ ok: true, status: 200, headers: null, body: null })) as unknown as typeof fetch });
  assert.deepEqual(keep(await odd.read()), failedRead(kumaWhys.unknown));
  for (const bad of ["", "-home", "../secret", "home/../x", "home?x=1"]) assert.deepEqual(keep(await clocked(url, { slug: bad }).reader.read()), failedRead(kumaWhys.badSlug), bad);
  assert.equal(asked.length, 0);
});

test("an address with a login in it is never read from settings, and even if given it reaches no reply, why or log", async (t) => {
  const { url, asked, port } = await standIn(t);
  assert.equal(readKumaUrl(`http://hub:fake-kuma-secret@127.0.0.1:${port}`), null);
  const logs: KumaFacts[] = [];
  const read = keep(await createKuma(settingsFor(`http://hub:fake-kuma-secret@127.0.0.1:${port}`), { log: (facts) => logs.push(facts) }).read(), logs);
  assert.equal(read.source.state, "failed");
  assert.ok(Object.values(kumaWhys).includes(read.source.why as never));
  assert.ok(!asked.some((one) => one.headers.authorization !== undefined));
  const good = keep(await clocked(url).reader.read());
  assert.equal(good.source.state, "ok");
});

test("reads are kept 60 seconds, callers at once share one read, failures are kept too, and only real reads are logged", async (t) => {
  const { fake, asked, url } = await standIn(t, { waitMs: 30 });
  const { reader, clock, logs } = clocked(url);
  const [a, b, c] = await Promise.all([reader.read(), reader.read(), reader.read()]);
  keep(a, logs);
  assert.ok(a === b && b === c);
  assert.equal(asked.length, 2);
  clock.at += 59_999;
  assert.equal(await reader.read(), a);
  assert.equal(asked.length, 2);
  fake.pageStatus = 404;
  clock.at += 1;
  assert.equal(keep(await reader.read()).source.why, kumaWhys.noSuchPage);
  assert.equal(asked.length, 4);
  clock.at += 30_000;
  assert.equal((await reader.read()).source.why, kumaWhys.noSuchPage);
  assert.equal(asked.length, 4);
  clock.at -= 120_000;
  await reader.read();
  assert.equal(asked.length, 6, "a clock that went back reads again");
  assert.deepEqual(logs.map((one) => one.state), ["ok", "failed", "failed"]);
  assert.ok(logs.every((one) => Object.keys(one).join() === "monitors,down,dropped,ms,state"));
  assert.ok(logs.every((one) => Object.values(one).every((value) => typeof value === "number" || value === "ok" || value === "failed")));
});

test("a log that throws never breaks a read", async (t) => {
  const { url } = await standIn(t);
  const reader = createKuma(settingsFor(url), { log: () => {
    throw new Error("log broke");
  } });
  assert.equal(keep(await reader.read()).source.state, "ok");
});

test("every fixed why is at most 80 characters, and every why seen in these tests is one of them", () => {
  const known = new Set<string>();
  for (const why of Object.values(kumaWhys)) {
    const words = typeof why === "function" ? why(599) : why;
    assert.ok(words.length <= 80, words);
    if (typeof why !== "function") known.add(words);
  }
  for (const why of seenWhys) assert.ok(known.has(why) || /^Kuma replied \d{3}$/.test(why), why);
  for (const why of Object.values(kumaWhys)) if (typeof why !== "function") assert.ok(seenWhys.includes(why), why);
});

test("no read, why or log in these tests holds Kuma's address, its port or a login", () => {
  const everything = seenOutputs.join("\n");
  for (const hidden of ["127.0.0.1", "fake-kuma-secret", "http://", "status-page"]) assert.ok(!everything.includes(hidden), hidden);
});
