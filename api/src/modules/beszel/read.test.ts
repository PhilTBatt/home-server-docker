import assert from "node:assert/strict";
import { createServer, request as plainRequest, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { beszelWhys, containersOf, createBeszel, mostContainers, mostTemperatures, readRefused, signInPath, signInRefused, temperaturesOf, type BeszelFacts } from "./read.js";
import { askAgainMs, beatGivenUpMs, beatLateMs, beatMs, keptMs, keptUntil, watchedMs, watchedOldMs } from "./read.js";
import { liveEveryMs, liveOldMs, livePath, liveTopic } from "./live.js";
import type { BeszelSettings } from "./settings.js";
import type { BeszelHost, BeszelRead } from "./types.js";

const user = "hub@example.org";
const password = "fake-beszel-pass-7Qx";
const firstToken = "fake-beszel-token-ABCDEF0123456789";
const systemId = "abcdefghij12345";
const start = Date.parse("2026-11-28T12:00:00Z");

type Asked = { method: string; path: string; query: URLSearchParams; authorization: string | undefined; body: string };
type Fake = { badToken?: 401 | 200;
  role: unknown;
  hands: string;
  valid: string;
  signIn: number;
  read: number;
  systems: unknown[];
  containers: unknown[];
  stats: unknown[];
  redirect: boolean;
  live: unknown;
  liveStatus: number;
  liveClosed: number;
};

function pbDate(at: number): string {
  return new Date(at).toISOString().replace("T", " ");
}

function system(more: Record<string, unknown> = {}) {
  return { id: systemId, name: "your-server", status: "up", updated: pbDate(start - 20_000), info: { cpu: 12.5, mp: 54.1, dp: 61, dt: 48, la: [0.5, 0.4, 0.3], u: 86_400, v: "0.21.2", pu: [7, 2], t: 8 }, ...more };
}

function container(name: string, more: Record<string, unknown> = {}) {
  return { id: "0123456789ab", system: systemId, name, image: "example/image:1", ports: "", status: "Up 3 hours", health: 0, cpu: 3.2, memory: 140.4, net: 10, updatable: false, updated: start - 30_000, ...more };
}

function stats(t: Record<string, unknown> = { cpu_thermal: 54.2, nvme: 41 }, created = start - 40_000) {
  return { stats: { cpu: 12, mp: 54, dp: 61, t, la: [0.5, 0.4, 0.3] }, created: pbDate(created) };
}

function json(response: ServerResponse, body: unknown, status = 200) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function standIn(t: TestContext, over: Partial<Fake> = {}) {
  const fake: Fake = { role: "readonly", hands: firstToken, valid: firstToken, signIn: 200, read: 200, systems: [system()], containers: [container("api"), container("caddy", { health: 2 })], stats: [stats()], redirect: false, live: { info: {}, container: [] }, liveStatus: 200, liveClosed: 0, ...over };
  const asked: Asked[] = [];
  const streams = new Map<string, ServerResponse>();
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    request.on("end", () => {
      const url = new URL(request.url ?? "/", "http://stand-in");
      asked.push({ method: request.method ?? "", path: url.pathname, query: url.searchParams, authorization: request.headers.authorization, body });
      if (url.pathname === "/elsewhere") return json(response, { token: firstToken, record: { role: "readonly" } });
      if (fake.redirect) return (response.writeHead(302, { location: "/elsewhere" }), response.end());
      if (url.pathname === livePath && request.method === "GET") {
        const clientId = `client${streams.size + 1}`;
        streams.set(clientId, response);
        response.on("close", () => fake.liveClosed++);
        if (fake.liveStatus !== 200) return json(response, { message: "no" }, fake.liveStatus);
        response.writeHead(200, { "content-type": "text/event-stream" });
        return response.write(`event:PB_CONNECT\ndata:${JSON.stringify({ clientId })}\n\n`);
      }
      if (url.pathname === livePath && request.method === "POST") {
        if (request.headers.authorization !== fake.valid) return json(response, { message: "no" }, 401);
        const sent = JSON.parse(body) as { clientId: string; subscriptions: string[] };
        response.writeHead(204);
        response.end();
        return streams.get(sent.clientId)?.write(`event:${sent.subscriptions[0]}\ndata:${JSON.stringify(fake.live)}\n\n`);
      }
      if (url.pathname === signInPath && request.method === "POST") {
        if (fake.signIn !== 200) return json(response, { message: `no ${password} ${user}` }, fake.signIn);
        const record: Record<string, unknown> = { id: "userid000000001", email: user, verified: true };
        if (fake.role !== undefined) record.role = fake.role;
        return json(response, { token: fake.hands, record });
      }
      const match = /^\/api\/collections\/([a-z_]+)\/records$/.exec(url.pathname);
      if (match === null || request.method !== "GET") return json(response, { message: "no" }, 404);
      if (request.headers.authorization !== fake.valid) return fake.badToken === 401 ? json(response, { message: `bad token ${request.headers.authorization}` }, 401) : json(response, { page: 1, perPage: 50, totalItems: 0, totalPages: 0, items: [] });
      if (fake.read !== 200) return json(response, { message: `no ${firstToken}` }, fake.read);
      const items = match[1] === "systems" ? fake.systems : match[1] === "containers" ? fake.containers : match[1] === "system_stats" ? fake.stats : [];
      json(response, { page: 1, perPage: 50, totalItems: items.length, totalPages: 1, items });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve()))));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { fake, asked, url };
}

function settingsFor(url: string, more: Partial<BeszelSettings> = {}): BeszelSettings {
  return { on: true, url, user, password, system: "", ...more };
}

function clocked(url: string, more: Partial<BeszelSettings> = {}) {
  const clock = { at: start };
  const logs: BeszelFacts[] = [];
  const reader = createBeszel(settingsFor(url, more), { now: () => clock.at, log: (facts) => logs.push(facts) });
  return { clock, logs, reader };
}

const signIns = (asked: Asked[]) => asked.filter((one) => one.path === signInPath).length;
const reads = (asked: Asked[], name: string) => asked.filter((one) => one.path === `/api/collections/${name}/records`);

const seenWhys: string[] = [];
const seenOutputs: string[] = [];

function keep(read: BeszelRead, logs: BeszelFacts[] = []): BeszelRead {
  if (read.source.why !== null) seenWhys.push(read.source.why);
  seenOutputs.push(JSON.stringify(read), JSON.stringify(logs));
  return read;
}

test("the hub signs in with the read-only user's email and password, then only GETs the system, its containers and its newest 1m stats with the raw token", async (t) => {
  const { asked, url } = await standIn(t);
  const { reader, logs } = clocked(url);
  const read = keep(await reader.read(), logs);
  assert.deepEqual(asked[0].method, "POST");
  assert.deepEqual(JSON.parse(asked[0].body), { identity: user, password });
  assert.equal(asked[0].authorization, undefined);
  for (const one of asked.slice(1)) assert.deepEqual([one.method, one.authorization], ["GET", firstToken]);
  assert.deepEqual(asked.slice(1).map((one) => one.path).sort(), ["/api/collections/containers/records", "/api/collections/system_stats/records", "/api/collections/systems/records"]);
  const containers = reads(asked, "containers")[0].query;
  assert.deepEqual([containers.get("filter"), containers.get("perPage"), containers.get("sort")], [`(system='${systemId}')`, "1000", "name"]);
  const latest = reads(asked, "system_stats")[0].query;
  assert.deepEqual([latest.get("filter"), latest.get("perPage"), latest.get("sort")], [`(system='${systemId}' && type='1m')`, "1", "-created"]);
  assert.deepEqual(read, {
    source: { state: "ok", why: null },
    host: { name: "your-server", status: "up", cpu: 12.5, memoryPct: 54.1, diskPct: 61, load: [0.5, 0.4, 0.3], hottest: { sensor: "cpu_thermal", celsius: 54.2 }, temperatures: [{ sensor: "cpu_thermal", celsius: 54.2 }, { sensor: "nvme", celsius: 41 }], uptimeSeconds: 86_400, updates: { total: 7, security: 2 }, agent: "0.21.2", seenAt: "2026-11-28T11:59:40.000Z" },
    containers: [
      { name: "api", health: "none", status: "Up 3 hours", cpu: 3.2, memoryMB: 140.4, image: "example/image:1", seenAt: "2026-11-28T11:59:30.000Z" },
      { name: "caddy", health: "healthy", status: "Up 3 hours", cpu: 3.2, memoryMB: 140.4, image: "example/image:1", seenAt: "2026-11-28T11:59:30.000Z" },
    ],
    dropped: 0,
    stale: 0,
  });
  assert.deepEqual(logs, [{ containers: 2, dropped: 0, stale: 0, ms: 0, state: "ok" }]);
});

test("a user whose role isn't readonly is refused, its token dropped and never used, and the sign-in waits 5 minutes", async (t) => {
  for (const role of ["admin", "user", undefined, "READONLY", 1]) {
    const { asked, url } = await standIn(t, { role });
    const { reader, clock, logs } = clocked(url);
    const read = keep(await reader.read(), logs);
    assert.deepEqual(read, { source: { state: "failed", why: beszelWhys.notReadOnly }, host: null, containers: [], dropped: 0, stale: 0 }, String(role));
    assert.equal(asked.length, 1, "nothing is read with a token that isn't read-only");
    clock.at += 4 * 60_000;
    assert.equal(keep(await reader.read()).source.why, beszelWhys.notReadOnly);
    assert.equal(asked.length, 1);
    clock.at += 61_000;
    await reader.read();
    assert.equal(signIns(asked), 2, "tried again after 5 minutes");
    assert.equal(reads(asked, "systems").length, 0);
  }
});

test("the token is kept and used again for every read until Beszel refuses it", async (t) => {
  const { asked, url } = await standIn(t);
  const { reader, clock } = clocked(url);
  for (let n = 0; n < 4; n++) {
    assert.equal(keep(await reader.read()).source.state, "ok");
    clock.at += 31_000;
  }
  assert.equal(signIns(asked), 1);
  assert.equal(reads(asked, "systems").length, 4);
});

test("after a 401 the hub signs in again at most once a minute", async (t) => {
  const { fake, asked, url } = await standIn(t, { badToken: 401 });
  const { reader, clock } = clocked(url);
  await reader.read();
  fake.hands = "fake-beszel-token-two-0000000000";
  fake.valid = fake.hands;
  clock.at += 31_000;
  const refused = keep(await reader.read());
  assert.deepEqual(refused.source, { state: "failed", why: "Beszel refused the hub's read (401)" });
  assert.equal(signIns(asked), 1, "the last sign-in was under a minute ago");
  clock.at += 31_000;
  assert.equal(keep(await reader.read()).source.state, "ok");
  assert.equal(signIns(asked), 2);
  assert.equal(reads(asked, "systems").at(-1)?.authorization, fake.hands);
  fake.hands = "fake-beszel-token-three-00000000";
  fake.valid = fake.hands;
  clock.at += 61_000;
  assert.equal(keep(await reader.read()).source.state, "ok", "signed in again and read again within one read");
  assert.equal(signIns(asked), 3);
  fake.valid = "fake-beszel-token-nobody-has-000";
  clock.at += 31_000;
  assert.equal(keep(await reader.read()).source.why, "Beszel refused the hub's read (401)");
  assert.equal(signIns(asked), 3);
  clock.at += 31_000;
  assert.equal(keep(await reader.read()).source.why, "Beszel refused the hub's read (401)");
  assert.equal(signIns(asked), 4, "one sign-in, a minute after the last");
  assert.equal(keep(await reader.read()).source.why, "Beszel refused the hub's read (401)");
  assert.equal(signIns(asked), 4, "a cached read asks nothing");
});

test("a refused sign-in (400, 401 or 403) is kept for 5 minutes and says password sign-in may be off; other failures wait a minute", async (t) => {
  for (const status of [400, 401, 403]) {
    const { fake, asked, url } = await standIn(t, { signIn: status });
    const { reader, clock } = clocked(url);
    const why = `Beszel refused the sign-in (${status}): wrong login or password sign-in is off`;
    assert.equal(keep(await reader.read()).source.why, why);
    fake.signIn = 200;
    for (const step of [31_000, 60_000, 60_000, 60_000, 60_000]) {
      clock.at += step;
      assert.equal(keep(await reader.read()).source.why, why);
    }
    assert.equal(signIns(asked), 1);
    clock.at += 30_000;
    assert.equal(keep(await reader.read()).source.state, "ok");
    assert.equal(signIns(asked), 2);
  }
  const { fake, asked, url } = await standIn(t, { signIn: 500 });
  const { reader, clock } = clocked(url);
  assert.equal(keep(await reader.read()).source.why, "Beszel replied 500");
  fake.signIn = 200;
  clock.at += 31_000;
  assert.equal(keep(await reader.read()).source.why, "Beszel replied 500");
  clock.at += 30_000;
  assert.equal(keep(await reader.read()).source.state, "ok");
  assert.equal(signIns(asked), 2);
  const tooOften = await standIn(t, { signIn: 429 });
  assert.equal(keep(await clocked(tooOften.url).reader.read()).source.why, beszelWhys.signInTooOften);
});

test("without BESZEL_SYSTEM there must be exactly one system; with it, the one with exactly that name", async (t) => {
  const other = system({ id: "zyxwvutsrq54321", name: "other-box" });
  const cases: [Partial<Fake>, string, string | null][] = [
    [{ systems: [] }, "", beszelWhys.noSystems],
    [{ systems: [system(), other] }, "", "Beszel shares 2 systems: set BESZEL_SYSTEM"],
    [{ systems: [system(), other] }, "your-server", null],
    [{ systems: [system(), other] }, "Your-Server", beszelWhys.noSuchSystem],
    [{ systems: [other] }, "your-server", beszelWhys.noSuchSystem],
    [{ systems: [system()] }, "your-server", null],
  ];
  for (const [over, chosen, why] of cases) {
    const { asked, url } = await standIn(t, over);
    const read = keep(await clocked(url, { system: chosen }).reader.read());
    assert.equal(read.source.why, why, `${chosen} ${JSON.stringify(over)}`);
    if (why === null) assert.equal(reads(asked, "containers")[0].query.get("filter"), `(system='${systemId}')`);
    else assert.equal(reads(asked, "containers").length, 0);
  }
});

test("the system's id must be 15 lowercase letters and digits before it goes in a filter", async (t) => {
  for (const id of ["ABCDEFGHIJ12345", "abcdefghij1234", "abcdefghij123456", "abc') || (1=1", 7, null]) {
    const { asked, url } = await standIn(t, { systems: [system({ id })] });
    assert.equal(keep(await clocked(url).reader.read()).source.why, beszelWhys.oddId, String(id));
    assert.equal(reads(asked, "containers").length + reads(asked, "system_stats").length, 0);
  }
});

test("a system that's down or paused fails the source but still gives the host, with no containers asked for", async (t) => {
  for (const [status, why] of [["down", beszelWhys.agentDown], ["paused", beszelWhys.paused], ["pending", beszelWhys.pending], ["odd", beszelWhys.oddStatus]]) {
    const { asked, url } = await standIn(t, { systems: [system({ status })] });
    const read = keep(await clocked(url).reader.read());
    assert.deepEqual([read.source, read.containers, read.host?.status, read.host?.hottest], [{ state: "failed", why }, [], status === "odd" ? "other" : status, { sensor: "dashboard", celsius: 48 }]);
    assert.equal(reads(asked, "containers").length, 0);
  }
});

test("containers with odd fields are dropped and counted, ones not updated in 3 minutes are counted as stale, and fields are checked and tidied", async (t) => {
  const longStatus = `Up 3 hours ${"and more ".repeat(10)}`;
  const items = [
    container("radarr", { cpu: 150, memory: -1, status: longStatus, image: `odd\u0000image\u200b${"x".repeat(100)}` }),
    container("jellyfin", { health: 3, cpu: null, memory: 2048.5 }),
    container("kuma", { health: 1, status: 7, image: null }),
    container("old-one", { updated: start - 3 * 60_000 - 1 }),
    container("just-in-time", { updated: start - 3 * 60_000 }),
    container("-bad"),
    container("has space"),
    container("x".repeat(129)),
    container("elsewhere", { system: "zyxwvutsrq54321" }),
    container("sick", { health: 7 }),
    container("when", { updated: "2026-11-28 12:00:00.000Z" }),
    container("health-missing", { health: undefined }),
    "not a record",
    null,
  ];
  const { url } = await standIn(t, { containers: items });
  const { reader, logs } = clocked(url);
  const read = keep(await reader.read(), logs);
  assert.deepEqual([read.dropped, read.stale], [8, 1]);
  assert.deepEqual(read.containers.map((one) => [one.name, one.health]), [["health-missing", "none"], ["jellyfin", "unhealthy"], ["just-in-time", "none"], ["kuma", "starting"], ["radarr", "none"]]);
  const radarr = read.containers.find((one) => one.name === "radarr");
  assert.deepEqual([radarr?.cpu, radarr?.memoryMB, radarr?.status.length, radarr?.image.length, radarr?.image.startsWith("odd image x")], [null, null, 40, 80, true]);
  assert.ok(radarr !== undefined && radarr.status.length <= 40 && !/\s$/.test(radarr.status));
  const kuma = read.containers.find((one) => one.name === "kuma");
  assert.deepEqual([kuma?.status, kuma?.image], ["", ""]);
  assert.deepEqual(logs, [{ containers: 5, dropped: 8, stale: 1, ms: 0, state: "ok" }]);
  const many = Array.from({ length: mostContainers + 5 }, (_, n) => container(`c${String(n).padStart(3, "0")}`));
  const capped = containersOf({ items: many }, systemId, start);
  assert.deepEqual([capped.containers.length, capped.dropped, capped.containers[0].name, capped.containers.at(-1)?.name], [100, 5, "c000", "c099"]);
  assert.throws(() => containersOf({ items: "no" }, systemId, start), { message: beszelWhys.oddContainers });
});

test("temperatures come from the newest 1m stats, at most 8, hottest first, sensors tidied and odd readings dropped; the hottest falls back to info.dt", async (t) => {
  const many: Record<string, unknown> = { "odd\u0000sensor": 70, "": 66, hot: 151, cold: -51, text: "50", [`long${"y".repeat(60)}`]: 30 };
  for (let n = 0; n < 10; n++) many[`core${n}`] = 40 + n;
  const temperatures = temperaturesOf(stats(many), start);
  assert.equal(temperatures.length, mostTemperatures);
  assert.deepEqual(temperatures.slice(0, 3), [{ sensor: "odd sensor", celsius: 70 }, { sensor: "core9", celsius: 49 }, { sensor: "core8", celsius: 48 }]);
  assert.ok(temperatures.every((one, i) => one.sensor.length <= 40 && (i === 0 || temperatures[i - 1].celsius >= one.celsius)));
  assert.deepEqual(temperaturesOf(stats({ a: -50, b: 150 }), start), [{ sensor: "b", celsius: 150 }, { sensor: "a", celsius: -50 }]);
  assert.deepEqual(temperaturesOf({ stats: {}, created: pbDate(start) }, start), []);
  assert.deepEqual(temperaturesOf(null, start), []);
  assert.deepEqual(temperaturesOf(stats({ a: 50 }, start - 4 * 60_000), start), [], "stats older than 3 minutes aren't the temperature now");
  const fallbacks: [Partial<Fake>, unknown][] = [
    [{ stats: [] }, { sensor: "dashboard", celsius: 48 }],
    [{ stats: [stats({})] }, { sensor: "dashboard", celsius: 48 }],
    [{ stats: [stats({ a: 300 })] }, { sensor: "dashboard", celsius: 48 }],
    [{ stats: [], systems: [system({ info: { cpu: 1 } })] }, null],
    [{ stats: [], systems: [system({ info: { dt: 200 } })] }, null],
    [{ stats: [stats({ cpu: 30 })] }, { sensor: "cpu", celsius: 30 }],
  ];
  for (const [over, hottest] of fallbacks) {
    const { url } = await standIn(t, over);
    const read = keep(await clocked(url).reader.read());
    assert.deepEqual([read.source.state, read.host?.hottest], ["ok", hottest], JSON.stringify(over));
  }
});

test("the host's numbers are checked: odd ones become null rather than failing the read", async (t) => {
  const { url } = await standIn(t, { systems: [system({ info: { cpu: 101, mp: -1, dp: "61", la: [1, 2], u: -5, v: 3, pu: ["7"] }, updated: "soon", name: "home\u0000server" })] });
  const host = keep(await clocked(url).reader.read()).host;
  assert.deepEqual(host, { name: "home server", status: "up", cpu: null, memoryPct: null, diskPct: null, load: null, hottest: { sensor: "cpu_thermal", celsius: 54.2 }, temperatures: [{ sensor: "cpu_thermal", celsius: 54.2 }, { sensor: "nvme", celsius: 41 }], uptimeSeconds: null, updates: null, agent: null, seenAt: null });
  const partial = await standIn(t, { systems: [system({ info: { pu: [3] } })] });
  assert.deepEqual(keep(await clocked(partial.url).reader.read()).host?.updates, { total: 3, security: null });
});

test("a stats read that fails only loses the temperatures", async (t) => {
  const { url } = await standIn(t, { stats: "not a list" as never });
  const read = keep(await clocked(url).reader.read());
  assert.deepEqual([read.source.state, read.host?.temperatures, read.host?.hottest], ["ok", [], { sensor: "dashboard", celsius: 48 }]);
});

test("a redirect is never followed, and a reply that isn't JSON, too odd, or another status says so in fixed words", async (t) => {
  const redirect = await standIn(t, { redirect: true });
  assert.equal(keep(await clocked(redirect.url).reader.read()).source.why, beszelWhys.redirect);
  assert.ok(!redirect.asked.some((one) => one.path === "/elsewhere"));
  for (const [status, why] of [[500, "Beszel replied 500"], [403, "Beszel refused the hub's read (403)"], [429, beszelWhys.readTooOften]] as const) {
    const { url } = await standIn(t, { read: status });
    assert.equal(keep(await clocked(url).reader.read()).source.why, why);
  }
  const odd = await standIn(t, { systems: "no" as never });
  assert.equal(keep(await clocked(odd.url).reader.read()).source.why, beszelWhys.oddSystems);
  const shapes: [unknown, string][] = [[{ token: 7, record: {} }, beszelWhys.oddSignIn], [{ token: "has space", record: { role: "readonly" } }, beszelWhys.oddSignIn], [{ token: firstToken }, beszelWhys.oddSignIn]];
  for (const [body, why] of shapes) {
    const fetcher = (async () => Response.json(body)) as unknown as typeof fetch;
    assert.equal(keep(await createBeszel(settingsFor("http://beszel.example:8090"), { fetcher }).read()).source.why, why);
  }
  const html = (async () => new Response(`<html>${password}</html>`)) as unknown as typeof fetch;
  assert.equal(keep(await createBeszel(settingsFor("http://beszel.example:8090"), { fetcher: html }).read()).source.why, beszelWhys.notJson);
  const thrown = (async () => {
    throw new Error(`boom ${password}`);
  }) as unknown as typeof fetch;
  assert.equal(keep(await createBeszel(settingsFor("http://beszel.example:8090"), { fetcher: thrown }).read()).source.why, beszelWhys.unreachable);
  assert.equal(keep(await createBeszel(settingsFor("http://127.0.0.1:1")).read()).source.why, beszelWhys.unreachable);
});

test("reads are kept 30 seconds, callers at once share one read, and only real reads are logged", async (t) => {
  const { asked, url } = await standIn(t);
  const { reader, clock, logs } = clocked(url);
  const [a, b, c] = await Promise.all([reader.read(), reader.read(), reader.read()]);
  assert.ok(a === b && b === c);
  assert.equal(reads(asked, "systems").length, 1);
  clock.at += 29_999;
  assert.equal(await reader.read(), a);
  clock.at += 1;
  assert.notEqual(await reader.read(), a);
  assert.equal(reads(asked, "systems").length, 2);
  clock.at -= 10_000;
  await reader.read();
  assert.equal(reads(asked, "systems").length, 3, "a clock going back starts again");
  assert.equal(logs.length, 3);
  assert.ok(logs.every((one) => Object.keys(one).join() === "containers,dropped,stale,ms,state" && ["containers", "dropped", "stale", "ms"].every((key) => typeof one[key] === "number")));
});

test("a log that throws never breaks a read", async (t) => {
  const { url } = await standIn(t);
  const reader = createBeszel(settingsFor(url), { log: () => {
    throw new Error("log down");
  } });
  assert.equal((await reader.read()).source.state, "ok");
});

test("every fixed why is at most 80 characters, and every why seen in these tests is one of them", () => {
  const statuses = [400, 401, 403, 404, 429, 500, 502, 503, 599];
  const all = Object.values(beszelWhys).flatMap((one) => (typeof one === "string" ? [one] : statuses.map((status) => one(status))));
  all.push(...statuses.flatMap((status) => [signInRefused(status), readRefused(status)]), beszelWhys.manySystems(1000), ...Array.from({ length: 9 }, (_, n) => beszelWhys.manySystems(n + 2)));
  for (const why of all) assert.ok(why.length <= 80 && /^[\x20-\x7E]+$/.test(why), why);
  const known = new Set(all);
  for (const why of seenWhys) assert.ok(known.has(why), why);
  assert.ok(seenWhys.length > 30);
});

test("no read, why or log in these tests holds the password, the email or a token", () => {
  const everything = seenOutputs.join("\n");
  for (const secret of [password, user, firstToken, "fake-beszel-token"]) assert.ok(!everything.includes(secret), secret);
});

test("PocketBase answers a lapsed token as a guest with no systems, so the hub signs in again; a fresh token that still sees none waits 5 minutes", async (t) => {
  const { fake, asked, url } = await standIn(t);
  const { reader, clock } = clocked(url);
  assert.equal(keep(await reader.read()).source.state, "ok");
  fake.hands = "fake-beszel-token-after-a-week-00";
  fake.valid = fake.hands;
  clock.at += 61_000;
  const after = keep(await reader.read());
  assert.equal(after.source.state, "ok", "the empty guest answer led to a new sign-in and a good read");
  assert.equal(signIns(asked), 2);
  assert.equal(reads(asked, "systems").at(-1)?.authorization, fake.hands);
  fake.systems = [];
  clock.at += 61_000;
  assert.deepEqual(keep(await reader.read()).source, { state: "failed", why: "Beszel shares no systems with the hub's user" });
  assert.equal(signIns(asked), 3, "one more sign-in to rule out a lapsed token");
  clock.at += 2 * 60_000;
  assert.equal(keep(await reader.read()).source.why, "Beszel shares no systems with the hub's user");
  assert.equal(signIns(asked), 3, "no sign-in for 5 minutes after a fresh token still saw nothing");
  clock.at += 3 * 60_000 + 1_000;
  await reader.read();
  assert.equal(signIns(asked), 4);
});

test("with the memory watch's swap on, the host also carries the newest 1m stats' swap in MB; without it the host is as before, swap key and all", async (t) => {
  const withSwap = { stats: { cpu: 12, mp: 54, dp: 61, t: { cpu_thermal: 54.2 }, la: [0.5, 0.4, 0.3], swap: [4 * 1024 ** 3, 3 * 1024 ** 3], s: 4, su: 3 }, created: pbDate(start - 40_000) };
  const { url } = await standIn(t, { stats: [withSwap] });
  const on = createBeszel(settingsFor(url), { now: () => start, swap: true });
  const read = keep(await on.read());
  assert.deepEqual(read.host?.swap, { totalMB: 4096, usedMB: 3072 });
  const off = createBeszel(settingsFor(url), { now: () => start });
  const plain = await off.read();
  assert.equal(plain.host !== null && "swap" in plain.host, false);
  assert.deepEqual({ ...read.host, swap: undefined }, { ...plain.host, swap: undefined });
});

test("with swap on and Beszel's system not up, the bare host has no swap read", async (t) => {
  const { url } = await standIn(t, { systems: [system({ status: "down" })] });
  const read = await createBeszel(settingsFor(url), { now: () => start, swap: true }).read();
  assert.equal(read.source.state, "failed");
  assert.equal(read.host !== null && "swap" in read.host, false);
});

type Sent = { method: string; path: string; at: number };

const recordsPath = (name: string) => `/api/collections/${name}/records`;
const seenAgo = (ms: number, info: Record<string, unknown> = {}) => [system({ updated: pbDate(start - ms), info: { ...system().info, ...info } })];
const everyTwo = (last: number) => Array.from({ length: last / askAgainMs + 1 }, (_, n) => n * askAgainMs);

function readSeen(seenAt: string | null, state: "ok" | "failed" = "ok"): BeszelRead {
  const host: BeszelHost = { name: "your-server", status: "up", cpu: 12.5, memoryPct: 54.1, diskPct: 61, load: [0.5, 0.4, 0.3], hottest: null, temperatures: [], uptimeSeconds: 86_400, updates: null, agent: "0.21.2", seenAt };
  return { source: state === "ok" ? { state, why: null } : { state, why: beszelWhys.agentDown }, host, containers: [], dropped: 0, stale: 0 };
}

async function turns(): Promise<void> {
  for (let n = 0; n < 5; n++) await new Promise((resolve) => setImmediate(resolve));
}

async function until(done: () => boolean, what: string): Promise<void> {
  const giveUp = Date.now() + 5_000;
  while (!done()) {
    assert.ok(Date.now() < giveUp, what);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function plainFetch(address: string, init: RequestInit = {}): Promise<Response> {
  return new Promise((resolve, reject) => {
    const asking = plainRequest(address, { method: init.method ?? "GET", headers: Object.fromEntries(new Headers(init.headers)), agent: false, signal: init.signal ?? undefined }, (answer) => {
      const status = answer.statusCode ?? 500;
      if (status === 204) answer.resume();
      resolve(new Response(status === 204 ? null : (Readable.toWeb(answer) as ReadableStream<Uint8Array>), { status, headers: Object.entries(answer.headers).flatMap(([name, value]): [string, string][] => (typeof value === "string" ? [[name, value]] : [])) }));
    });
    asking.on("error", reject);
    asking.end(typeof init.body === "string" ? init.body : undefined);
  });
}

function watched(t: TestContext, stand: { fake: Fake; url: string }, options: { live?: boolean } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const clock = { at: start };
  const logs: BeszelFacts[] = [];
  const sent: Sent[] = [];
  const held: { gate: Promise<void> | null } = { gate: null };
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    sent.push({ method: init?.method ?? "GET", path, at: clock.at - start });
    if (held.gate !== null && path === recordsPath("systems")) await held.gate;
    return plainFetch(String(input), init);
  }) as typeof fetch;
  const reader = createBeszel(settingsFor(stand.url), { now: () => clock.at, log: (facts) => logs.push(facts), fetcher, ...options });
  const watch = (how?: { live?: boolean; forMs?: number }): Promise<BeszelRead> => {
    assert.ok(reader.watch !== undefined);
    return reader.watch(how);
  };
  const times = (path: string, method = "GET") => sent.filter((one) => one.path === path && one.method === method).map((one) => one.at);
  const settle = async () => {
    await turns();
    await until(() => logs.length === times(recordsPath("systems")).length && stand.fake.liveClosed === times(livePath).length, "every read and live reading that began has ended");
    await turns();
  };
  const advance = async (ms: number) => {
    clock.at += ms;
    t.mock.timers.tick(ms);
    await settle();
  };
  const stepTo = async (offset: number) => {
    while (clock.at - start < offset) await advance(askAgainMs / 8);
  };
  const hold = () => {
    let release = () => {};
    held.gate = new Promise<void>((resolve) => (release = resolve));
    return () => {
      held.gate = null;
      release();
    };
  };
  return { clock, logs, sent, reader, watch, times, settle, advance, stepTo, hold };
}

test("a good read is kept until Beszel's next sample is due, a minute and a second and a half after the last, and never longer than 30 seconds", () => {
  assert.deepEqual([keptMs, beatMs, beatLateMs, askAgainMs, beatGivenUpMs], [30_000, 60_000, 1_500, 2_000, 15_000]);
  const seen = (ago: number) => readSeen(new Date(start - ago).toISOString());
  assert.equal(keptUntil(seen(50_000), start, start), start + 11_500);
  assert.equal(keptUntil(seen(50_000), start - 400, start), start + 11_500, "from when the sample was taken, not when the read began");
  assert.equal(keptUntil(seen(61_499), start, start), start + 1);
  assert.equal(keptUntil(seen(31_500), start, start), start + 30_000);
  assert.equal(keptUntil(seen(31_499), start, start), start + 30_000, "never longer than 30 seconds");
  assert.equal(keptUntil(seen(20_000), start - 5_000, start), start + 25_000, "30 seconds from when the read began");
  assert.equal(keptUntil(seen(0), start, start), start + 30_000);
});

test("when Beszel's sample is late the read is kept 2 seconds at a time for 15 seconds past due, then 30 seconds again", () => {
  const seen = (ago: number) => readSeen(new Date(start - ago).toISOString());
  assert.equal(keptUntil(seen(61_500), start, start), start + 2_000);
  assert.equal(keptUntil(seen(70_000), start, start), start + 2_000);
  assert.equal(keptUntil(seen(76_499), start, start), start + 2_000);
  assert.equal(keptUntil(seen(76_500), start, start), start + 30_000, "given up on after 15 seconds");
  assert.equal(keptUntil(seen(10 * 60_000), start, start), start + 30_000);
  assert.equal(keptUntil(seen(70_000), start - 29_000, start), start + 1_000, "asking again never goes past 30 seconds from the read");
});

test("a failed read, one with no sample time and one whose sample is in the future are kept 30 seconds", () => {
  const late = new Date(start - 50_000).toISOString();
  assert.equal(keptUntil(readSeen(late, "failed"), start, start), start + 30_000);
  assert.equal(keptUntil(readSeen(null), start, start), start + 30_000);
  assert.equal(keptUntil(readSeen("not a date"), start, start), start + 30_000);
  assert.equal(keptUntil(readSeen(new Date(start + 1).toISOString()), start, start), start + 30_000);
  assert.equal(keptUntil({ ...readSeen(late), host: null }, start, start), start + 30_000);
  assert.equal(keptUntil(readSeen(late), start - 12_000, start), start + 11_500);
});

test("a read is asked for again as soon as Beszel's next sample is due, every 2 seconds while that sample is late, and every 30 once it's given up on", async (t) => {
  const { fake, asked, url } = await standIn(t, { systems: seenAgo(50_000) });
  const { reader, clock } = clocked(url);
  const first = keep(await reader.read());
  clock.at = start + 11_499;
  assert.equal(await reader.read(), first);
  assert.equal(reads(asked, "systems").length, 1);
  clock.at = start + 11_500;
  assert.notEqual(await reader.read(), first);
  assert.equal(reads(asked, "systems").length, 2, "the next sample was due");
  for (let late = 2_000; late <= 16_000; late += 2_000) {
    clock.at = start + 11_500 + late - 1;
    await reader.read();
    assert.equal(reads(asked, "systems").length, late / 2_000 + 1, `${late} ms late, a millisecond early`);
    clock.at += 1;
    await reader.read();
    assert.equal(reads(asked, "systems").length, late / 2_000 + 2, `${late} ms late`);
  }
  clock.at = start + 11_500 + 16_000 + 29_999;
  await reader.read();
  assert.equal(reads(asked, "systems").length, 10, "a sample over 15 seconds late is asked for every 30 seconds");
  fake.systems = [system({ updated: pbDate(clock.at - 40_000) })];
  clock.at += 1;
  assert.equal(keep(await reader.read()).host?.seenAt, new Date(clock.at - 40_001).toISOString());
  assert.equal(reads(asked, "systems").length, 11);
  clock.at += 21_498;
  await reader.read();
  assert.equal(reads(asked, "systems").length, 11);
  clock.at += 1;
  await reader.read();
  assert.equal(reads(asked, "systems").length, 12, "and a sample that did come sets the time again");
});

test("a failed read is kept 30 seconds however old the sample it carries", async (t) => {
  const { asked, url } = await standIn(t, { systems: [system({ status: "down", updated: pbDate(start - 50_000) })] });
  const { reader, clock } = clocked(url);
  const first = keep(await reader.read());
  assert.deepEqual([first.source.why, first.host?.seenAt], [beszelWhys.agentDown, new Date(start - 50_000).toISOString()]);
  clock.at = start + 29_999;
  assert.equal(await reader.read(), first);
  clock.at = start + 30_000;
  assert.notEqual(await reader.read(), first);
  assert.equal(reads(asked, "systems").length, 2);
});

test("the first read asks for the systems first; once the system's id is known a read asks for the systems, containers and stats at once, three asks in one round", async (t) => {
  const stand = await standIn(t);
  const { reader, clock, sent } = watched(t, stand);
  assert.equal(keep(await reader.read()).source.state, "ok");
  assert.deepEqual(stand.asked.slice(0, 2).map((one) => one.path), [signInPath, recordsPath("systems")]);
  assert.deepEqual(stand.asked.slice(2).map((one) => one.path).sort(), [recordsPath("containers"), recordsPath("system_stats")]);
  clock.at += 31_000;
  const going = reader.read();
  for (let n = 0; n < 50; n++) await Promise.resolve();
  assert.deepEqual(sent.slice(4).map((one) => one.path), [recordsPath("containers"), recordsPath("system_stats"), recordsPath("systems")], "all three are on their way before any answer is back");
  const second = keep(await going);
  assert.equal(second.source.state, "ok");
  assert.deepEqual(second.containers.map((one) => one.name), ["api", "caddy"]);
  assert.equal(second.host?.hottest?.celsius, 54.2);
  await turns();
  assert.equal(stand.asked.length, 7, "nothing is asked twice");
  for (const one of stand.asked.slice(4)) assert.deepEqual([one.method, one.authorization], ["GET", firstToken]);
  assert.equal(reads(stand.asked, "containers")[1].query.get("filter"), `(system='${systemId}')`);
  assert.equal(reads(stand.asked, "system_stats")[1].query.get("filter"), `(system='${systemId}' && type='1m')`);
  assert.equal(signIns(stand.asked), 1);
});

test("when the system's id has changed, what was asked early for the old id is thrown away and asked again for the new one", async (t) => {
  const other = "zyxwvutsrq54321";
  const stand = await standIn(t);
  const { fake, asked } = stand;
  const { reader, clock, hold } = watched(t, stand);
  await reader.read();
  clock.at += 31_000;
  const release = hold();
  const going = reader.read();
  await until(() => reads(asked, "containers").length === 2 && reads(asked, "system_stats").length === 2, "the containers and stats are asked for while the systems are still out");
  assert.equal(reads(asked, "systems").length, 1);
  fake.systems = [system({ id: other })];
  fake.containers = [container("moved", { system: other })];
  fake.stats = [stats({ nvme: 33 })];
  release();
  const read = keep(await going);
  assert.deepEqual([read.source.state, read.containers.map((one) => one.name), read.dropped, read.host?.hottest], ["ok", ["moved"], 0, { sensor: "nvme", celsius: 33 }]);
  assert.deepEqual(reads(asked, "containers").map((one) => one.query.get("filter")), [`(system='${systemId}')`, `(system='${systemId}')`, `(system='${other}')`]);
  assert.deepEqual(reads(asked, "system_stats").map((one) => one.query.get("filter")), [`(system='${systemId}' && type='1m')`, `(system='${systemId}' && type='1m')`, `(system='${other}' && type='1m')`]);
  clock.at += 31_000;
  assert.deepEqual(keep(await reader.read()).containers.map((one) => one.name), ["moved"]);
  await turns();
  assert.equal(reads(asked, "containers").length, 4, "the new id is the one asked early from then on");
  assert.equal(reads(asked, "containers")[3].query.get("filter"), `(system='${other}')`);
});

test("while a watch's 20 seconds last a timer reads again the moment the kept read runs out, so the next watch() has it without asking", async (t) => {
  assert.equal(watchedMs, 20_000);
  const stand = await standIn(t, { systems: seenAgo(50_000) });
  const { watch, advance, times, sent } = watched(t, stand);
  const first = keep(await watch());
  assert.deepEqual([first.source.state, first.host?.cpu], ["ok", 12.5]);
  await advance(11_499);
  assert.deepEqual(times(recordsPath("systems")), [0]);
  stand.fake.systems = seenAgo(-10_000, { cpu: 40 });
  await advance(1);
  assert.deepEqual(times(recordsPath("systems")), [0, 11_500], "nobody asked: the timer did");
  const before = sent.length;
  const second = keep(await watch());
  assert.equal(second.host?.cpu, 40);
  assert.equal(sent.length, before, "the watch had nothing to wait for");
  assert.equal(reads(stand.asked, "systems").length, 2);
});

test("when nobody has watched for 20 seconds the timer stops asking", async (t) => {
  const stand = await standIn(t, { systems: seenAgo(62_000) });
  const { watch, stepTo, times, sent, logs } = watched(t, stand);
  keep(await watch(), logs);
  await stepTo(90_000);
  assert.deepEqual(times(recordsPath("systems")), everyTwo(16_000), "every 2 seconds for a late sample, and the read due at 46 seconds was never made");
  assert.equal(sent.length, 1 + 3 * 9);
  assert.equal(stand.asked.length, sent.length);
  const quiet = await standIn(t, { systems: seenAgo(62_000) });
  const unwatched = watched(t, quiet);
  await unwatched.reader.read();
  await unwatched.stepTo(40_000);
  assert.deepEqual(unwatched.times(recordsPath("systems")), [0], "a plain read() starts no timer");
});

test("forMs sets how long a watch lasts in place of 20 seconds, and a later, shorter watch never cuts it short", async (t) => {
  const brief = await standIn(t, { systems: seenAgo(62_000) });
  const short = watched(t, brief);
  await short.watch({ forMs: 5_000 });
  await short.stepTo(90_000);
  assert.deepEqual(short.times(recordsPath("systems")), [0, 2_000, 4_000]);
  const lasting = await standIn(t, { systems: seenAgo(62_000) });
  const long = watched(t, lasting);
  await long.watch({ forMs: 50_000 });
  await long.watch({ forMs: 1_000 });
  await long.watch();
  await long.stepTo(90_000);
  assert.deepEqual(long.times(recordsPath("systems")), [...everyTwo(16_000), 46_000]);
  const none = await standIn(t, { systems: seenAgo(62_000) });
  const off = watched(t, none);
  await off.watch({ forMs: 0 });
  await off.stepTo(40_000);
  assert.deepEqual(off.times(recordsPath("systems")), [0]);
});

test("when a read is due and a good one under 2 minutes old is there, watch() answers with that one at once while the new read runs", async (t) => {
  assert.equal(watchedOldMs, 2 * 60_000);
  const stand = await standIn(t);
  const { fake, asked } = stand;
  const { reader, watch, clock, hold, times, settle } = watched(t, stand);
  const first = keep(await watch({ forMs: 0 }));
  clock.at = start + 60_000;
  fake.systems = seenAgo(-55_000, { cpu: 77 });
  let release = hold();
  assert.equal(await watch({ forMs: 0 }), first, "answered while the new read was still out");
  await turns();
  assert.deepEqual(times(recordsPath("systems")), [0, 60_000], "and the new read is on its way");
  release();
  const second = keep(await reader.read());
  assert.equal(second.host?.cpu, 77);
  assert.equal(await watch({ forMs: 0 }), second);
  assert.equal(reads(asked, "systems").length, 2);
  clock.at = start + 60_000 + 119_999;
  fake.systems = seenAgo(-170_000, { cpu: 33 });
  release = hold();
  assert.equal(await watch({ forMs: 0 }), second, "a millisecond under 2 minutes old");
  release();
  const third = keep(await reader.read());
  assert.equal(third.host?.cpu, 33);
  clock.at += 120_000;
  fake.systems = seenAgo(-290_000, { cpu: 21 });
  const fourth = keep(await watch({ forMs: 0 }));
  assert.equal(fourth.host?.cpu, 21, "one 2 minutes old isn't given: the watch waits for the new read");
  assert.equal(reads(asked, "systems").length, 4);
  fake.read = 500;
  clock.at += 31_000;
  assert.equal(await watch({ forMs: 0 }), fourth);
  assert.equal(keep(await reader.read()).source.why, "Beszel replied 500");
  clock.at += 31_000;
  assert.equal(keep(await watch({ forMs: 0 })).source.why, "Beszel replied 500", "once a read has failed the old good one isn't answered again, so the page never swaps between the two");
  await settle();
  clock.at += 60_000;
  assert.equal(keep(await watch({ forMs: 0 })).source.why, "Beszel replied 500");
  fake.read = 200;
  clock.at += 31_000;
  fake.systems = seenAgo(start - clock.at + 10_000, { cpu: 55 });
  const fifth = keep(await watch({ forMs: 0 }));
  assert.deepEqual([fifth.source.state, fifth.host?.cpu], ["ok", 55], "once Beszel answers again the watch waits for that read: there was no old one left to give");
  clock.at += 31_000;
  fake.systems = seenAgo(start - clock.at + 10_000, { cpu: 66 });
  release = hold();
  assert.equal(await watch({ forMs: 0 }), fifth, "and the good read after the failures is the one answered with while the next runs");
  release();
  assert.equal(keep(await reader.read()).host?.cpu, 66);
  assert.equal(reads(asked, "systems").length, 9);
  clock.at = start - 1_000;
  const back = keep(await watch({ forMs: 0 }));
  assert.deepEqual([back.source.state, back.host?.cpu], ["ok", 66]);
  assert.notEqual(back, fifth, "a clock that went back waits for a new read");
});

test("with live readings on in the hub and asked for by the watch, one is taken over /api/realtime, with the token only on the POST, and laid over the records", async (t) => {
  const stand = await standIn(t, { systems: seenAgo(1_000), live: { info: { cpu: 91, mp: 62.5, dp: 70, la: [2, 1.5, 1] }, container: [{ n: "brand-new", c: 1, m: 20 }, { n: "api", c: 44, m: 300 }] } });
  const { asked, fake } = stand;
  const { reader, watch, clock, advance, times, settle, logs } = watched(t, stand, { live: true });
  const before = keep(await watch({ live: true }), logs);
  assert.deepEqual([before.host?.cpu, before.containers.map((one) => one.name)], [12.5, ["api", "caddy"]]);
  await advance(249);
  assert.deepEqual(times(livePath), []);
  await advance(1);
  const live = asked.filter((one) => one.path === livePath);
  assert.deepEqual(live.map((one) => [one.method, one.authorization]), [["GET", undefined], ["POST", firstToken]]);
  assert.equal(live[0].query.toString(), "");
  assert.deepEqual(JSON.parse(live[1].body), { clientId: "client1", subscriptions: [liveTopic(systemId)] });
  assert.equal(fake.liveClosed, 1, "the stream is shut once the reading is in");
  const seenAt = new Date(start + 250).toISOString();
  const after = keep(await watch({ live: true }), logs);
  assert.deepEqual(after.host, { ...before.host, cpu: 91, memoryPct: 62.5, diskPct: 70, load: [2, 1.5, 1], seenAt });
  assert.deepEqual(after.containers, [
    { name: "api", health: "none", status: "Up 3 hours", cpu: 44, memoryMB: 300, image: "example/image:1", seenAt },
    { name: "brand-new", health: "none", status: "", cpu: 1, memoryMB: 20, image: "", seenAt },
  ]);
  assert.deepEqual([after.source, after.dropped, after.stale], [before.source, 0, 0]);
  assert.equal(await reader.read(), before, "read() is never laid over");
  assert.equal(reads(asked, "systems").length, 1);
  assert.equal(liveOldMs, 30_000);
  clock.at = start + 250 + 29_999;
  assert.equal((await watch({ forMs: 0 })).host?.cpu, 91, "a live reading a millisecond under 30 seconds old still shows");
  await settle();
  clock.at += 1;
  const old = keep(await watch({ forMs: 0 }));
  assert.deepEqual([old.host?.cpu, old.containers.map((one) => one.name)], [12.5, ["api", "caddy"]]);
});

test("live readings are taken every 15 seconds on the watch's own timer, and stop 20 seconds after the last watch that asked for them while the records carry on", async (t) => {
  assert.equal(liveEveryMs, 15_000);
  const stand = await standIn(t, { systems: seenAgo(1_000), live: { info: { cpu: 91 }, container: [{ n: "api", c: 44, m: 300 }] } });
  const { watch, stepTo, times } = watched(t, stand, { live: true });
  await watch({ live: true, forMs: 120_000 });
  await stepTo(16_000);
  assert.deepEqual(times(livePath), [250, 15_250]);
  await watch({ live: true });
  await stepTo(60_250);
  assert.deepEqual(times(livePath), [250, 15_250, 30_250], "none at 45 seconds: nobody had asked for live since 16");
  assert.deepEqual(times(livePath, "POST"), [250, 15_250, 30_250]);
  assert.deepEqual(times(recordsPath("systems")), [0, 30_000, 60_000]);
  assert.equal(stand.fake.liveClosed, 3);
  assert.equal(signIns(stand.asked), 1);
});

test("with live readings off in the hub, or not asked for by the watch, /api/realtime is never asked", async (t) => {
  const live = { info: { cpu: 91 }, container: [{ n: "api", c: 44, m: 300 }] };
  const cases: [{ live?: boolean }, { live?: boolean; forMs: number }][] = [[{ live: true }, { forMs: 120_000 }], [{ live: true }, { live: false, forMs: 120_000 }], [{}, { live: true, forMs: 120_000 }], [{ live: false }, { live: true, forMs: 120_000 }]];
  for (const [hub, how] of cases) {
    const stand = await standIn(t, { systems: seenAgo(1_000), live });
    const { watch, stepTo, sent, times } = watched(t, stand, hub);
    await watch(how);
    await stepTo(40_000);
    const read = keep(await watch(how));
    assert.deepEqual([read.host?.cpu, read.containers.map((one) => one.name)], [12.5, ["api", "caddy"]], JSON.stringify([hub, how]));
    assert.deepEqual(times(recordsPath("systems")), [0, 30_000]);
    assert.ok(!sent.some((one) => one.path === livePath) && !stand.asked.some((one) => one.path === livePath), JSON.stringify([hub, how]));
  }
});

test("when the records are newer than the live reading they stand as they are, less any container the live reading didn't list and that hasn't been seen since", async (t) => {
  const stand = await standIn(t, { systems: seenAgo(58_000), live: { info: { cpu: 91 }, container: [{ n: "api", c: 44, m: 300 }, { n: "caddy", c: 2, m: 50 }] } });
  const { fake } = stand;
  const { reader, watch, clock, advance, times } = watched(t, stand, { live: true });
  await watch({ live: true, forMs: 1_000 });
  await advance(250);
  assert.deepEqual(times(livePath), [250]);
  await advance(9_750);
  assert.deepEqual([times(livePath), times(recordsPath("systems"))], [[250], [0]]);
  fake.systems = seenAgo(-9_000, { cpu: 20 });
  fake.containers = [container("api", { updated: start + 9_000 }), container("caddy"), container("gone"), container("just-seen", { updated: start + 250 }), container("newer", { updated: start + 9_000 })];
  const plain = keep(await reader.read());
  assert.deepEqual(plain.containers.map((one) => one.name), ["api", "caddy", "gone", "just-seen", "newer"]);
  const read = keep(await watch({ forMs: 0 }));
  assert.deepEqual(read.containers, plain.containers.filter((one) => one.name !== "gone"), "the listed ones keep the records' own numbers");
  assert.deepEqual(read.host, plain.host);
  assert.equal(read.host?.cpu, 20);
  clock.at = start + 250 + 29_999;
  assert.deepEqual((await watch({ forMs: 0 })).containers.map((one) => one.name), ["api", "caddy", "just-seen", "newer"]);
  clock.at += 1;
  assert.equal(await watch({ forMs: 0 }), plain, "a live reading 30 seconds old says nothing about what's running");
  fake.containers = [container("api", { updated: start + 9_000 }), container("caddy", { updated: start + 9_000 })];
  const all = await standIn(t, { systems: seenAgo(58_000), live: fake.live });
  const same = watched(t, all, { live: true });
  await same.watch({ live: true, forMs: 1_000 });
  await same.advance(250);
  same.clock.at = start + 10_000;
  all.fake.systems = seenAgo(-9_000);
  const whole = await same.reader.read();
  assert.equal(await same.watch({ forMs: 0 }), whole, "with nothing to leave out the read is handed on as it is");
});

test("a live reading that Beszel keeps refusing is tried once every 15 seconds, never faster, and the records still come through", async (t) => {
  const stand = await standIn(t, { systems: seenAgo(1_000), liveStatus: 404, live: { info: { cpu: 91 }, container: [{ n: "api", c: 44, m: 300 }] } });
  const { watch, stepTo, times, logs } = watched(t, stand, { live: true });
  for (let at = 0; at < 60_000; at += 10_000) {
    await stepTo(at);
    const read = keep(await watch({ live: true }), logs);
    assert.deepEqual([read.source.state, read.host?.cpu, read.containers.map((one) => one.name)], ["ok", 12.5, ["api", "caddy"]], String(at));
  }
  await stepTo(60_000);
  assert.deepEqual(times(livePath), [250, 15_250, 30_250, 45_250]);
  assert.deepEqual(times(livePath, "POST"), [], "nothing is sent with the token to a stream that was refused");
  assert.deepEqual(times(recordsPath("systems")), [0, 30_000, 60_000]);
  assert.equal(stand.asked.filter((one) => one.path === livePath).length, 4);
  stand.fake.liveStatus = 200;
  await stepTo(60_250);
  assert.equal((await watch({ live: true })).host?.cpu, 91, "and a reading that does come is laid over as usual");
});

test("with live readings asked for before Beszel has ever let the hub in, the watch's timer waits 15 seconds between tries rather than firing four times a second", async (t) => {
  const armed = async (over: Partial<Fake>, last: number) => {
    const stand = await standIn(t, { systems: seenAgo(1_000), ...over });
    const { watch, clock, sent, logs } = watched(t, stand, { live: true });
    const mocked = globalThis.setTimeout;
    const due: number[] = [];
    globalThis.setTimeout = ((run: () => void, ms?: number) => {
      due.push(clock.at - start + (ms ?? 0));
      return mocked(run, ms);
    }) as typeof setTimeout;
    try {
      for (let at = 0; at <= last; at += askAgainMs / 8) {
        if (at % 10_000 === 0) {
          const read = keep(await watch({ live: true }), logs);
          assert.equal(read.source.state, "failed", String(at));
        }
        clock.at += askAgainMs / 8;
        t.mock.timers.tick(askAgainMs / 8);
        await turns();
        await until(() => logs.length === 1 + Math.floor((clock.at - start) / keptMs), "every read that began has ended");
        await turns();
      }
    } finally {
      globalThis.setTimeout = mocked;
    }
    return { due, sent, asked: stand.asked };
  };
  const shut = await armed({ signIn: 500 }, 59_000);
  assert.deepEqual(shut.due, [250, 15_250, 30_000, 30_250, 45_250, 60_000], "no token: one timer for each live try and each read, and none between");
  assert.deepEqual(shut.sent.map((one) => [one.path, one.at]), [[signInPath, 0]], "with no token nothing is asked but the one sign-in a minute");
  assert.equal(signIns(shut.asked), 1);
  const blank = await armed({ read: 500 }, 59_000);
  assert.deepEqual(blank.due, [250, 15_250, 30_000, 30_250, 45_250, 60_000], "a token but no system found yet: the same");
  assert.deepEqual(blank.sent.map((one) => [one.path, one.at]), [[signInPath, 0], [recordsPath("systems"), 0], [recordsPath("systems"), 30_000]]);
  assert.ok(![...shut.asked, ...blank.asked].some((one) => one.path === livePath), "a live reading is never asked for without both");
});
