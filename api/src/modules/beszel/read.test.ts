import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { beszelWhys, containersOf, createBeszel, mostContainers, mostTemperatures, readRefused, signInPath, signInRefused, temperaturesOf, type BeszelFacts } from "./read.js";
import type { BeszelSettings } from "./settings.js";
import type { BeszelRead } from "./types.js";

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
  const fake: Fake = { role: "readonly", hands: firstToken, valid: firstToken, signIn: 200, read: 200, systems: [system()], containers: [container("api"), container("caddy", { health: 2 })], stats: [stats()], redirect: false, ...over };
  const asked: Asked[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    request.on("end", () => {
      const url = new URL(request.url ?? "/", "http://stand-in");
      asked.push({ method: request.method ?? "", path: url.pathname, query: url.searchParams, authorization: request.headers.authorization, body });
      if (url.pathname === "/elsewhere") return json(response, { token: firstToken, record: { role: "readonly" } });
      if (fake.redirect) return (response.writeHead(302, { location: "/elsewhere" }), response.end());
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
