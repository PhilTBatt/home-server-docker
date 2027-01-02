import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { liveCallMs, liveEveryMs, liveMostBytes, liveMostContainers, liveOf, liveOldMs, livePath, liveReading, liveTopic, withLive, type LiveReading } from "./live.js";
import type { BeszelRead } from "./types.js";

const token = "fake-beszel-token-ABCDEF0123456789";
const systemId = "abcdefghij12345";
const url = "http://beszel.example:8090";
const start = Date.parse("2026-11-28T12:00:00Z");
const metrics = { info: { cpu: 91, mp: 62.5, dp: 70, la: [2, 1.5, 1] }, container: [{ n: "api", c: 44, m: 300 }, { n: "caddy", c: 0.5, m: 20.25 }] };
const reading: LiveReading = { cpu: 91, memoryPct: 62.5, diskPct: 70, load: [2, 1.5, 1], containers: [{ name: "api", cpu: 44, memoryMB: 300 }, { name: "caddy", cpu: 0.5, memoryMB: 20.25 }] };
const connect = `event:PB_CONNECT\ndata:${JSON.stringify({ clientId: "client1" })}\n\n`;
const update = `event:${liveTopic(systemId)}\ndata:${JSON.stringify(metrics)}\n\n`;

type Piece = string | Uint8Array;
type Call = { url: string; method: string; headers: Record<string, string>; body: string | null; redirect: unknown; signal: AbortSignal | null };
type Fake = { status: number; noBody: boolean; first: Piece[]; post: number; then: Piece[]; ends: "never" | "first" | "then"; hangs: "no" | "GET" | "POST" };

const bytes = (piece: Piece) => (typeof piece === "string" ? new TextEncoder().encode(piece) : piece);

function standIn(over: Partial<Fake> = {}) {
  const fake: Fake = { status: 200, noBody: false, first: [connect], post: 204, then: [update], ends: "never", hangs: "no", ...over };
  const calls: Call[] = [];
  let stream: ReadableStreamDefaultController<Uint8Array> | null = null;
  const hung = (signal: AbortSignal | null) =>
    new Promise<Response>((_, reject) => {
      signal?.addEventListener("abort", () => reject(new DOMException("This operation was aborted", "AbortError")));
    });
  const fetcher = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const signal = init.signal ?? null;
    const method = init.method ?? "GET";
    calls.push({ url: String(input), method, headers: Object.fromEntries(new Headers(init.headers)), body: typeof init.body === "string" ? init.body : null, redirect: init.redirect, signal });
    if (fake.hangs === method) return hung(signal);
    if (method === "POST") {
      if (fake.post >= 200 && fake.post < 300) {
        for (const piece of fake.then) stream?.enqueue(bytes(piece));
        if (fake.ends === "then") stream?.close();
      }
      return new Response(fake.post === 204 ? null : "{}", { status: fake.post });
    }
    if (fake.noBody) return new Response(null, { status: fake.status });
    if (fake.status !== 200) return new Response("no", { status: fake.status });
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        stream = controller;
        for (const piece of fake.first) controller.enqueue(bytes(piece));
        if (fake.ends === "first") controller.close();
        signal?.addEventListener("abort", () => {
          try {
            controller.error(new DOMException("This operation was aborted", "AbortError"));
          } catch {
            return;
          }
        });
      },
    });
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
  const read = (ms?: number) => liveReading({ url, token, systemId, fetcher, ms });
  const stopped = () => calls.length > 0 && calls.every((one) => one.signal !== null && one.signal.aborted);
  return { fake, calls, fetcher, read, stopped };
}

async function turns(): Promise<void> {
  for (let n = 0; n < 5; n++) await new Promise((resolve) => setImmediate(resolve));
}

function aRead(): BeszelRead {
  return {
    source: { state: "ok", why: null },
    host: { name: "your-server", status: "up", cpu: 12.5, memoryPct: 54.1, diskPct: 61, load: [0.5, 0.4, 0.3], hottest: { sensor: "cpu_thermal", celsius: 54.2 }, temperatures: [{ sensor: "cpu_thermal", celsius: 54.2 }], uptimeSeconds: 86_400, updates: { total: 7, security: 2 }, agent: "0.21.2", seenAt: "2026-11-28T11:59:40.000Z", swap: { totalMB: 4096, usedMB: 3072 } },
    containers: [
      { name: "api", health: "healthy", status: "Up 3 hours", cpu: 3.2, memoryMB: 140.4, image: "example/api:1", seenAt: "2026-11-28T11:59:30.000Z" },
      { name: "caddy", health: "unhealthy", status: "Up 2 days", cpu: 1, memoryMB: 30, image: "example/caddy:2", seenAt: "2026-11-28T11:59:30.000Z" },
      { name: "stopped-since", health: "starting", status: "Up 1 minute", cpu: 9, memoryMB: 900, image: "example/other:3", seenAt: "2026-11-28T11:59:30.000Z" },
    ],
    dropped: 2,
    stale: 1,
  };
}

test("the topic asked for is Beszel's rt_metrics for the one system, with its options written as JSON in the address", () => {
  assert.equal(liveTopic(systemId), "rt_metrics?options=%7B%22query%22%3A%7B%22system%22%3A%22abcdefghij12345%22%7D%7D");
  assert.deepEqual(JSON.parse(decodeURIComponent(liveTopic(systemId).split("options=")[1])), { query: { system: systemId } });
  assert.deepEqual([livePath, liveEveryMs, liveCallMs, liveOldMs, liveMostBytes, liveMostContainers], ["/api/realtime", 15_000, 4_000, 30_000, 512 * 1024, 100]);
});

test("a live reading holds the host's cpu, memory, disk and load and each container's name, cpu and memory", () => {
  assert.deepEqual(liveOf(metrics), reading);
  assert.deepEqual(liveOf({ container: [] }), { cpu: null, memoryPct: null, diskPct: null, load: null, containers: [] });
  assert.deepEqual(liveOf({ info: "no", container: [{ n: "api" }] }), { cpu: null, memoryPct: null, diskPct: null, load: null, containers: [{ name: "api", cpu: null, memoryMB: null }] });
});

test("a live reading's odd numbers become null, and a load needs three good numbers", () => {
  const odd = liveOf({ info: { cpu: 100.1, mp: -1, dp: "61", la: [1, 2] }, container: [{ n: "a", c: -1, m: "140" }, { n: "b", c: Number.NaN, m: Number.POSITIVE_INFINITY }, { n: "c", c: 250, m: 0 }] });
  assert.deepEqual(odd, { cpu: null, memoryPct: null, diskPct: null, load: null, containers: [{ name: "a", cpu: null, memoryMB: null }, { name: "b", cpu: null, memoryMB: null }, { name: "c", cpu: 250, memoryMB: 0 }] });
  assert.deepEqual(liveOf({ info: { cpu: 0, mp: 100, dp: 99.9, la: [0, 0.1, 9, 44] }, container: [] }), { cpu: 0, memoryPct: 100, diskPct: 99.9, load: [0, 0.1, 9], containers: [] });
  for (const la of [[1, 2, -3], [1, "2", 3], [1, 2, Number.NaN], "1,2,3", null]) assert.equal(liveOf({ info: { la }, container: [] })?.load, null, JSON.stringify(la));
});

test("containers with names that aren't a container's are dropped, and at most 100 are read", () => {
  const names = ["api", "-bad", "has space", "", "x".repeat(128), "x".repeat(129), "a.b_c-d", "né", "semi;colon", 7, null];
  const read = liveOf({ container: [...names.map((n) => ({ n, c: 1, m: 2 })), "not a record", null, ["api"], { c: 1, m: 2 }] });
  assert.deepEqual(read?.containers.map((one) => one.name), ["api", "x".repeat(128), "a.b_c-d"]);
  const many = liveOf({ container: Array.from({ length: liveMostContainers + 5 }, (_, n) => ({ n: `c${n}`, c: 1, m: 2 })) });
  assert.deepEqual([many?.containers.length, many?.containers[0].name, many?.containers.at(-1)?.name], [100, "c0", "c99"]);
  const behind = liveOf({ container: [...Array.from({ length: liveMostContainers }, () => ({ n: "-bad" })), { n: "late" }] });
  assert.deepEqual(behind?.containers, [], "the 100 are counted before the names are checked");
});

test("a live reading whose container isn't a list, or that isn't a record, is no reading", () => {
  for (const data of [null, undefined, 7, "text", [], [{ container: [] }], {}, { info: { cpu: 1 } }, { info: { cpu: 1 }, container: null }, { container: {} }, { container: "api" }]) assert.equal(liveOf(data), null, JSON.stringify(data));
});

test("a live reading opens the stream without the token, subscribes with it by POST under the stream's client id, and gives the first rt_metrics event", async () => {
  const { calls, read, stopped } = standIn();
  assert.deepEqual(await read(), reading);
  assert.deepEqual(calls.map((one) => [one.method, one.url]), [["GET", `${url}/api/realtime`], ["POST", `${url}/api/realtime`]]);
  assert.deepEqual(calls[0].headers, { accept: "text/event-stream" });
  assert.equal(calls[0].body, null);
  assert.deepEqual(calls[1].headers, { "content-type": "application/json", authorization: token });
  assert.deepEqual(JSON.parse(calls[1].body ?? ""), { clientId: "client1", subscriptions: [liveTopic(systemId)] });
  assert.ok(!JSON.stringify(calls[0]).includes(token) && !(calls[1].body ?? "").includes(token), "the token is only ever a header of the POST");
  assert.deepEqual(calls.map((one) => one.redirect), ["error", "error"]);
  assert.ok(calls[0].signal !== null && calls[0].signal === calls[1].signal);
  assert.ok(stopped(), "the stream is shut once the reading is in");
});

test("events are read whole however the stream cuts them up, and ones that aren't JSON or aren't rt_metrics are passed over", async () => {
  const whole = new TextEncoder().encode(`event:${liveTopic(systemId)}\ndata:${JSON.stringify({ ...metrics, container: [{ n: "api", c: 44, m: 300 }], note: "é€😀" })}\n\n`);
  const cut = standIn({ first: Array.from(connect, (letter) => letter), then: Array.from(whole, (byte) => new Uint8Array([byte])) });
  assert.deepEqual(await cut.read(), { ...reading, containers: [{ name: "api", cpu: 44, memoryMB: 300 }] });
  assert.equal(cut.calls.length, 2);
  const joined = standIn({ first: [`${connect}event:other\ndata:{"container":[]}\n\n`, ": keep-alive\n\n"], then: ["id:7\nevent:other\ndata:{\"container\":[{\"n\":\"wrong\"}]}\n\n", "event:rt_metrics\ndata:not json\n\n", "data:{\"container\":[{\"n\":\"no-event\"}]}\n\n", update, `event:rt_metrics\ndata:${JSON.stringify({ container: [{ n: "later" }] })}\n\n`] });
  assert.deepEqual(await joined.read(), reading);
  assert.equal(joined.calls.filter((one) => one.method === "POST").length, 1, "subscribed once");
  const spaced = standIn({ first: [": hello\n\n", "retry:1000\n\n", "id: client1\nevent: PB_CONNECT\ndata: {\"clientId\":\n", "data: \"client1\"}\n\n"], then: [`id: x\nevent: rt_metrics\ndata: {"info":{"cpu":5},\ndata: "container":[{"n":"api","c":1,"m":2}]}\n\n`] });
  assert.deepEqual(await spaced.read(), { cpu: 5, memoryPct: null, diskPct: null, load: null, containers: [{ name: "api", cpu: 1, memoryMB: 2 }] });
  assert.deepEqual(JSON.parse(spaced.calls[1].body ?? ""), { clientId: "client1", subscriptions: [liveTopic(systemId)] });
  const atOnce = standIn({ first: [connect + update], then: [] });
  assert.deepEqual(await atOnce.read(), reading);
  assert.ok(cut.stopped() && joined.stopped() && spaced.stopped() && atOnce.stopped());
});

test("the first rt_metrics event is the answer, so one that isn't a reading gives none", async () => {
  const odd = standIn({ then: [`event:rt_metrics\ndata:${JSON.stringify({ info: { cpu: 1 } })}\n\n`, update] });
  assert.equal(await odd.read(), null);
  assert.ok(odd.stopped());
});

test("a stream that's refused, has no body, opens with another event or gives an odd client id gives no reading, and nothing is sent with the token", async () => {
  const hello = (clientId: unknown, event = "PB_CONNECT") => `event:${event}\ndata:${JSON.stringify({ clientId })}\n\n`;
  const cases: Partial<Fake>[] = [
    { status: 404 },
    { status: 401 },
    { status: 500 },
    { status: 204, noBody: true },
    { noBody: true },
    { first: [update] },
    { first: [hello("client1", "pb_connect")] },
    { first: [hello("client1", "")] },
    { first: ["data:{\"clientId\":\"client1\"}\n\n"] },
    { first: [hello("has space")] },
    { first: [hello("")] },
    { first: [hello("a".repeat(101))] },
    { first: [hello("abc/../def")] },
    { first: [hello(7)] },
    { first: [hello(null)] },
    { first: ["event:PB_CONNECT\ndata:{}\n\n"] },
    { first: ["event:PB_CONNECT\ndata:[\"client1\"]\n\n"] },
    { first: ["event:PB_CONNECT\ndata:\"client1\"\n\n"] },
  ];
  for (const over of cases) {
    const { calls, read, stopped } = standIn(over);
    assert.equal(await read(), null, JSON.stringify(over));
    assert.deepEqual(calls.map((one) => one.method), ["GET"], JSON.stringify(over));
    assert.ok(!JSON.stringify(calls).includes(token));
    assert.ok(stopped(), JSON.stringify(over));
  }
  const longest = standIn({ first: [hello("a".repeat(100))] });
  assert.deepEqual(await longest.read(), reading);
  assert.equal(JSON.parse(longest.calls[1].body ?? "").clientId, "a".repeat(100));
});

test("a refused subscription gives no reading and shuts the stream", async () => {
  for (const post of [400, 401, 403, 404, 429, 500]) {
    const { calls, read, stopped } = standIn({ post, then: [update] });
    assert.equal(await read(), null, String(post));
    assert.equal(calls.length, 2);
    assert.ok(stopped(), String(post));
  }
  const fine = standIn({ post: 200 });
  assert.deepEqual(await fine.read(), reading);
});

test("a stream that ends before the reading gives none", async () => {
  for (const over of [{ first: [], ends: "first" }, { first: ["event:PB_CONNECT\ndata:{\"clientId\":"], ends: "first" }, { then: [], ends: "then" }, { then: [": keep-alive\n\n", update.slice(0, -1)], ends: "then" }] as Partial<Fake>[]) {
    const { read, stopped } = standIn(over);
    assert.equal(await read(), null, JSON.stringify(over));
    assert.ok(stopped());
  }
});

test("a fetch that throws gives no reading, whichever ask it was", async () => {
  const calls: string[] = [];
  const thrown = (async () => {
    calls.push("GET");
    throw new Error(`boom ${token}`);
  }) as unknown as typeof fetch;
  assert.equal(await liveReading({ url, token, systemId, fetcher: thrown }), null);
  assert.deepEqual(calls, ["GET"]);
  const inner = standIn();
  const second = (async (input: string | URL | Request, init?: RequestInit) => {
    if (init?.method === "POST") throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") });
    return inner.fetcher(input, init);
  }) as typeof fetch;
  assert.equal(await liveReading({ url, token, systemId, fetcher: second }), null);
  assert.ok(inner.stopped());
});

test("a stream is read up to 512 KiB and no further", async () => {
  const size = new TextEncoder().encode(connect + update).byteLength;
  const padding = (length: number) => `:${"x".repeat(length - 3)}\n\n`;
  const just = standIn({ then: [padding(liveMostBytes - size), update] });
  assert.deepEqual(await just.read(), reading, "exactly 512 KiB is read");
  const over = standIn({ then: [padding(liveMostBytes - size + 1), update] });
  assert.equal(await over.read(), null, "a byte more isn't");
  assert.ok(just.stopped() && over.stopped());
  const before = standIn({ first: [padding(liveMostBytes), connect] });
  assert.equal(await before.read(), null);
  assert.deepEqual(before.calls.map((one) => one.method), ["GET"]);
  let pulls = 0;
  const kilobyte = new TextEncoder().encode("x".repeat(1024));
  const endless = (async (_: string | URL | Request, init?: RequestInit) => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls++;
        controller.enqueue(kilobyte);
      },
    });
    init?.signal?.addEventListener("abort", () => void body.cancel().catch(() => undefined));
    return new Response(body);
  }) as typeof fetch;
  assert.equal(await liveReading({ url, token, systemId, fetcher: endless }), null);
  assert.ok(pulls > 512 && pulls <= 515, String(pulls));
});

test("a live reading that takes over 4 seconds, or the time it was given, is given up and the stream shut", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const cases: [Partial<Fake>, number | undefined, number, number][] = [
    [{ then: [] }, undefined, liveCallMs, 2],
    [{ first: [] }, undefined, liveCallMs, 1],
    [{ hangs: "GET" }, undefined, liveCallMs, 1],
    [{ hangs: "POST" }, undefined, liveCallMs, 2],
    [{ then: [": keep-alive\n\n"] }, 250, 250, 2],
    [{ hangs: "GET" }, 9_000, 9_000, 1],
  ];
  for (const [over, ms, limit, asks] of cases) {
    const { calls, read, stopped } = standIn(over);
    const ended: (LiveReading | null)[] = [];
    const going = read(ms).then((got) => ended.push(got));
    await turns();
    assert.equal(calls.length, asks, JSON.stringify(over));
    t.mock.timers.tick(limit - 1);
    await turns();
    assert.deepEqual([ended, stopped()], [[], false], `${JSON.stringify(over)} a millisecond early`);
    t.mock.timers.tick(1);
    await going;
    assert.deepEqual([ended, stopped()], [[null], true], JSON.stringify(over));
    assert.equal(calls.length, asks);
  }
});

test("a reading that came in time isn't undone by the time limit passing afterwards", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { read, calls } = standIn();
  assert.deepEqual(await read(), reading);
  t.mock.timers.tick(liveCallMs * 2);
  await turns();
  assert.equal(calls.length, 2);
});

async function beszel(t: TestContext, how: { redirect?: "GET" | "POST"; metrics?: unknown } = {}) {
  const asked: { method: string; path: string; authorization: string | undefined; accept: string | undefined; body: string }[] = [];
  const streams = new Map<string, ServerResponse>();
  const seen = { closed: 0 };
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    request.on("end", () => {
      const path = new URL(request.url ?? "/", "http://stand-in").pathname;
      asked.push({ method: request.method ?? "", path, authorization: request.headers.authorization, accept: request.headers.accept, body });
      if (path === "/elsewhere" && request.method === "GET") {
        response.writeHead(200, { "content-type": "text/event-stream" });
        return response.end(connect + update);
      }
      if (path !== livePath) return (response.writeHead(404), response.end());
      if (how.redirect === request.method) return (response.writeHead(request.method === "GET" ? 302 : 307, { location: "/elsewhere" }), response.end());
      if (request.method === "GET") {
        const clientId = `client${streams.size + 1}`;
        streams.set(clientId, response);
        response.on("close", () => seen.closed++);
        response.writeHead(200, { "content-type": "text/event-stream" });
        return response.write(`id:${clientId}\nevent:PB_CONNECT\ndata:${JSON.stringify({ clientId })}\n\n`);
      }
      const sent = JSON.parse(body) as { clientId: string; subscriptions: string[] };
      if (request.headers.authorization !== token) return (response.writeHead(401), response.end());
      response.writeHead(204);
      response.end();
      streams.get(sent.clientId)?.write(`event:${sent.subscriptions[0]}\ndata:${JSON.stringify(how.metrics ?? metrics)}\n\n`);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve()))));
  return { asked, seen, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function until(done: () => boolean, what: string): Promise<void> {
  const giveUp = Date.now() + 5_000;
  while (!done()) {
    assert.ok(Date.now() < giveUp, what);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

test("against a real stream the reading comes back, the token goes only with the POST, and the stream is shut afterwards", async (t) => {
  const { asked, seen, url: real } = await beszel(t);
  assert.deepEqual(await liveReading({ url: real, token, systemId }), reading);
  assert.deepEqual(asked.map((one) => [one.method, one.path, one.authorization]), [["GET", livePath, undefined], ["POST", livePath, token]]);
  assert.equal(asked[0].accept, "text/event-stream");
  assert.deepEqual(JSON.parse(asked[1].body), { clientId: "client1", subscriptions: [liveTopic(systemId)] });
  await until(() => seen.closed === 1, "the stream is shut from the hub's end");
  const wrong = await beszel(t);
  assert.equal(await liveReading({ url: wrong.url, token: "fake-beszel-token-nobody-has-000", systemId }), null);
  await until(() => wrong.seen.closed === 1, "a refused subscription shuts the stream too");
});

test("a redirect is never followed, for the stream or for the subscription", async (t) => {
  const stream = await beszel(t, { redirect: "GET" });
  assert.equal(await liveReading({ url: stream.url, token, systemId }), null);
  assert.deepEqual(stream.asked.map((one) => [one.method, one.path]), [["GET", livePath]]);
  const subscription = await beszel(t, { redirect: "POST" });
  assert.equal(await liveReading({ url: subscription.url, token, systemId }), null);
  assert.deepEqual(subscription.asked.map((one) => [one.method, one.path]), [["GET", livePath], ["POST", livePath]]);
  assert.ok(![...stream.asked, ...subscription.asked].some((one) => one.path === "/elsewhere"));
  await until(() => subscription.seen.closed === 1, "the stream is shut when the subscription is sent elsewhere");
});

test("a live reading laid over a read gives known containers its cpu and memory and the time, and keeps their health, status and image", () => {
  const read = aRead();
  const at = start + 5_000;
  const seenAt = "2026-11-28T12:00:05.000Z";
  const laid = withLive(read, { cpu: 91, memoryPct: 62.5, diskPct: 70, load: [2, 1.5, 1], containers: [{ name: "caddy", cpu: 0.5, memoryMB: 20.25 }, { name: "api", cpu: 44, memoryMB: 300 }] }, at);
  assert.deepEqual(laid.containers, [
    { name: "api", health: "healthy", status: "Up 3 hours", cpu: 44, memoryMB: 300, image: "example/api:1", seenAt },
    { name: "caddy", health: "unhealthy", status: "Up 2 days", cpu: 0.5, memoryMB: 20.25, image: "example/caddy:2", seenAt },
  ]);
  assert.deepEqual(laid.host, { ...read.host, cpu: 91, memoryPct: 62.5, diskPct: 70, load: [2, 1.5, 1], seenAt });
  assert.deepEqual([laid.source, laid.dropped, laid.stale], [{ state: "ok", why: null }, 2, 1]);
  assert.deepEqual(read, aRead(), "the read it was given is left as it was");
});

test("a container the live reading has that the read didn't is added with no health, status or image, and one it doesn't list is dropped", () => {
  const laid = withLive(aRead(), { cpu: null, memoryPct: null, diskPct: null, load: null, containers: [{ name: "zebra", cpu: 2, memoryMB: 64 }, { name: "api", cpu: null, memoryMB: null }, { name: "Brand-new", cpu: null, memoryMB: 8 }] }, start);
  const seenAt = "2026-11-28T12:00:00.000Z";
  assert.deepEqual(laid.containers, [
    { name: "Brand-new", health: "none", status: "", cpu: null, memoryMB: 8, image: "", seenAt },
    { name: "api", health: "healthy", status: "Up 3 hours", cpu: null, memoryMB: null, image: "example/api:1", seenAt },
    { name: "zebra", health: "none", status: "", cpu: 2, memoryMB: 64, image: "", seenAt },
  ]);
  const none = withLive(aRead(), { cpu: 1, memoryPct: 2, diskPct: 3, load: [1, 1, 1], containers: [] }, start);
  assert.deepEqual(none.containers, aRead().containers, "a live reading with no containers at all drops none: the read's own stay");
  assert.equal(none.host?.cpu, 1);
});

test("a host number the live reading doesn't have keeps the read's own, and everything else about the host stays", () => {
  const read = aRead();
  const laid = withLive(read, { cpu: null, memoryPct: null, diskPct: null, load: null, containers: [] }, start);
  assert.deepEqual(laid.host, { ...read.host, seenAt: "2026-11-28T12:00:00.000Z" });
  const some = withLive(read, { cpu: 0, memoryPct: null, diskPct: 0, load: null, containers: [] }, start);
  assert.deepEqual([some.host?.cpu, some.host?.memoryPct, some.host?.diskPct, some.host?.load], [0, 54.1, 0, [0.5, 0.4, 0.3]]);
  assert.deepEqual([some.host?.hottest, some.host?.swap, some.host?.uptimeSeconds, some.host?.updates, some.host?.agent, some.host?.name, some.host?.status], [read.host?.hottest, read.host?.swap, 86_400, { total: 7, security: 2 }, "0.21.2", "your-server", "up"]);
});

test("a failed read, or one with no host, is handed back untouched", () => {
  const failed: BeszelRead = { ...aRead(), source: { state: "failed", why: "Beszel can't reach its agent just now" }, containers: [] };
  assert.equal(withLive(failed, reading, start), failed);
  const off: BeszelRead = { ...aRead(), source: { state: "off", why: null } };
  assert.equal(withLive(off, reading, start), off);
  const hostless: BeszelRead = { ...aRead(), host: null };
  assert.equal(withLive(hostless, reading, start), hostless);
});
