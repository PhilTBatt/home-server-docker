import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { mediaCallMs } from "./ask.js";
import { downloadOf, mostTorrents, qbitNoEta, qbitStates, readQbit, readSeerrRequests, requestStatusOf, requestsTaken, tidy, titlesAtOnce, unknownTitle } from "./downloads-requests.js";
import { cutUnits } from "../../unseen.js";

const key = "k3y-SECRET-0123456789abcdef";

type Handler = (request: IncomingMessage, response: ServerResponse, url: URL) => void;
type Seen = { path: string; query: URLSearchParams; headers: IncomingMessage["headers"]; method: string | undefined };

async function standIn(t: TestContext, handler: Handler) {
  const asked: Seen[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in");
    asked.push({ path: url.pathname, query: url.searchParams, headers: request.headers, method: request.method });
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

function torrent(over: Record<string, unknown> = {}) {
  return { name: "Northern Lights S01E02 1080p", progress: 0.5, state: "downloading", eta: 120, size: 1_500_000_000, total_size: 2_000_000_000, hash: "a".repeat(40), dlspeed: 1024, added_on: 1_764_300_000, ...over };
}

test("qBittorrent is asked once for every torrent, newest added first, with the key as a Bearer header and nothing else that carries it", async (t) => {
  const { asked, url } = await standIn(t, (_q, r) => json(r, [torrent()]));
  await readQbit({ url: `${url}/`, key });
  assert.equal(asked.length, 1);
  assert.equal(asked[0].method, "GET");
  assert.equal(asked[0].path, "/api/v2/torrents/info");
  assert.deepEqual(Object.fromEntries(asked[0].query), { filter: "all", sort: "added_on", reverse: "true" });
  assert.equal(asked[0].headers.authorization, `Bearer ${key}`);
  assert.equal(asked[0].headers["x-api-key"], undefined);
});

test("each torrent gives its name, progress from 0 to 1, mapped state, ETA in seconds and selected size in bytes", async (t) => {
  const { url } = await standIn(t, (_q, r) => json(r, [
    torrent(),
    torrent({ name: "Harbour Town", progress: 1, state: "uploading", eta: 3600, size: 700, completion_on: 1_778_605_200 }),
    torrent({ name: "Quiet Hills", progress: 0.25, state: "stalledDL", eta: qbitNoEta, size: 0, dlspeed: 0, num_seeds: 0, num_complete: 0, hash: "B".repeat(40) }),
    torrent({ name: "Glass River", progress: 0.1, state: "queuedDL", eta: qbitNoEta + 1, size: -5, num_seeds: 1, num_complete: -1, completion_on: -1, hash: "../x", dlspeed: "fast" }),
    torrent({ name: "Slow River", num_seeds: 2, num_complete: 9, completion_on: 1_778_605_200 }),
  ]));
  assert.deepEqual(await readQbit({ url, key }), [
    { name: "Northern Lights S01E02 1080p", progress: 0.5, state: "downloading", etaSeconds: 120, sizeBytes: 1_500_000_000, speed: 1024, seeds: null, doneAt: null, hash: "a".repeat(40) },
    { name: "Harbour Town", progress: 1, state: "seeding", etaSeconds: null, sizeBytes: 700, speed: 1024, seeds: null, doneAt: "2026-05-12T17:00:00.000Z", hash: "a".repeat(40) },
    { name: "Quiet Hills", progress: 0.25, state: "stalled", etaSeconds: null, sizeBytes: 0, speed: 0, seeds: 0, doneAt: null, hash: "b".repeat(40) },
    { name: "Glass River", progress: 0.1, state: "queued", etaSeconds: null, sizeBytes: null, speed: null, seeds: null, doneAt: null, hash: null },
    { name: "Slow River", progress: 0.5, state: "downloading", etaSeconds: 120, sizeBytes: 1_500_000_000, speed: 1024, seeds: 9, doneAt: null, hash: "a".repeat(40) },
  ]);
});

test("every state string qBittorrent sends is mapped, and any other one is other", () => {
  const expected: Record<string, string> = {
    error: "error", missingFiles: "error", uploading: "seeding", stoppedUP: "done", pausedUP: "done", queuedUP: "done", stalledUP: "seeding", checkingUP: "queued", forcedUP: "seeding",
    allocating: "downloading", downloading: "downloading", metaDL: "downloading", forcedMetaDL: "downloading", stoppedDL: "paused", pausedDL: "paused", queuedDL: "queued", stalledDL: "stalled",
    checkingDL: "queued", forcedDL: "downloading", checkingResumeData: "queued", moving: "other", unknown: "other",
    "": "other", DOWNLOADING: "other", constructor: "other", toString: "other", __proto__: "other", hasOwnProperty: "other",
  };
  for (const [state, want] of Object.entries(expected)) assert.equal(downloadOf(torrent({ state }))?.state, want, state);
  assert.equal(downloadOf(torrent({ state: 7 }))?.state, "other");
  assert.equal(downloadOf(torrent({ state: undefined }))?.state, "other");
  assert.deepEqual(new Set(Object.values(qbitStates)), new Set(["downloading", "paused", "stalled", "queued", "seeding", "done", "error", "other"]));
});

test("a bad torrent is dropped and the rest still show; odd numbers are made safe", async (t) => {
  const { url } = await standIn(t, (_q, r) => json(r, [
    null, 5, "x", [], {},
    torrent({ name: 12 }), torrent({ name: "" }), torrent({ name: "\u200b\u0007 " }), torrent({ progress: "0.5" }), torrent({ progress: null }),
    torrent({ name: "Over", progress: 1.7, eta: 1.5, size: 1e300 }),
    torrent({ name: "Under", progress: -0.2, eta: -1, size: "9" }),
  ]));
  assert.deepEqual(await readQbit({ url, key }), [
    { name: "Over", progress: 1, state: "downloading", etaSeconds: null, sizeBytes: null, speed: 1024, seeds: null, doneAt: null, hash: "a".repeat(40) },
    { name: "Under", progress: 0, state: "downloading", etaSeconds: null, sizeBytes: null, speed: 1024, seeds: null, doneAt: null, hash: "a".repeat(40) },
  ]);
});

test("names are tidied of control, zero-width and bidi characters and cut to 80 UTF-16 units without splitting a pair", async (t) => {
  const long = `${"a".repeat(79)}\u{1F3AC}tail`;
  const { url } = await standIn(t, (_q, r) => json(r, [torrent({ name: "\u202eNorthern\u200b\u0000 Lights\n\u2028S01\u2066 " }), torrent({ name: long })]));
  const read = await readQbit({ url, key });
  assert.equal(read[0].name, "Northern Lights S01");
  assert.equal(read[1].name, "a".repeat(79));
  assert.equal(cutUnits(`${"b".repeat(78)}\u{1F3AC}`, 80), `${"b".repeat(78)}\u{1F3AC}`);
  assert.equal(tidy(`x\ud800y`, 80), "x y");
  assert.equal(tidy("   ", 80), null);
  assert.equal(tidy(3, 80), null);
});

test("at most 500 torrents are read", async (t) => {
  const { url } = await standIn(t, (_q, r) => json(r, Array.from({ length: 600 }, (_, n) => torrent({ name: `Torrent ${n}` }))));
  const read = await readQbit({ url, key });
  assert.equal(mostTorrents, 500);
  assert.equal(read.length, 500);
  assert.equal(read[499].name, "Torrent 499");
});

function request(id: number, over: Record<string, unknown> = {}, media: Record<string, unknown> = {}) {
  return {
    id, status: 2, type: "movie", is4k: false, createdAt: "2026-11-27T18:30:00.000Z", updatedAt: "2026-11-27T18:30:00.000Z",
    media: { id: id + 100, mediaType: "movie", tmdbId: 1000 + id, tvdbId: null, status: 3, status4k: 1, ...media },
    requestedBy: { id: 1, email: "you@example.org", username: "", plexUsername: null, jellyfinUsername: "you", displayName: "you", userType: 3 },
    ...over,
  };
}

const titles: Record<string, string> = { "/api/v1/movie/1001": "Northern Lights", "/api/v1/tv/1002": "Harbour Town", "/api/v1/movie/1003": "Quiet Hills", "/api/v1/tv/1004": "Glass River" };

function seerr(results: unknown[], extra: (url: URL, r: ServerResponse) => boolean = () => false): Handler {
  return (_q, r, url) => {
    if (extra(url, r)) return;
    if (url.pathname === "/api/v1/request") return json(r, { pageInfo: { page: 1, pages: 1, results: results.length }, results });
    const title = titles[url.pathname];
    if (title === undefined) return json(r, { message: "Unable to retrieve movie." }, 404);
    return json(r, url.pathname.startsWith("/api/v1/movie/") ? { id: 1, title, originalTitle: "x" } : { id: 1, name: title, originalName: "x" });
  };
}

test("Seerr is asked for its newest 8 requests and each title once, with the key only in X-Api-Key", async (t) => {
  const { asked, url } = await standIn(t, seerr([request(1), request(2, { type: "tv" }, { mediaType: "tv" }), request(3, {}, { tmdbId: 1001 })]));
  await readSeerrRequests({ url: `${url}//`, key });
  assert.deepEqual(asked.map((one) => one.path), ["/api/v1/request", "/api/v1/movie/1001", "/api/v1/tv/1002"]);
  assert.deepEqual(Object.fromEntries(asked[0].query), { take: "8", skip: "0", filter: "all", sort: "added", sortDirection: "desc" });
  for (const one of asked) {
    assert.equal(one.method, "GET");
    assert.equal(one.headers["x-api-key"], key);
    assert.equal(one.headers.authorization, undefined);
    assert.equal(one.query.toString().includes(key), false);
  }
});

test("each request gives its title, kind, status, when it was asked and who asked", async (t) => {
  const { url } = await standIn(t, seerr([
    request(1, { status: 1 }),
    request(2, { type: "tv", createdAt: "2026-11-26T09:00:00Z" }, { mediaType: "tv", status: 4 }),
    request(3, { status: 5 }, { status: 5 }),
    request(4, { type: "tv", status: 3, requestedBy: { email: "guest@example.org", displayName: "guest@example.org", plexUsername: "Sam \u202eQ" } }, { mediaType: "tv" }),
  ]));
  assert.deepEqual(await readSeerrRequests({ url, key }), [
    { title: "Northern Lights", kind: "film", status: "pending", requestedAt: "2026-11-27T18:30:00.000Z", by: "you", tmdb: 1001, owner: true },
    { title: "Harbour Town", kind: "series", status: "partly available", requestedAt: "2026-11-26T09:00:00.000Z", by: "you", tmdb: 1002, owner: true },
    { title: "Quiet Hills", kind: "film", status: "available", requestedAt: "2026-11-27T18:30:00.000Z", by: "you", tmdb: 1003, owner: true },
    { title: "Glass River", kind: "series", status: "declined", requestedAt: "2026-11-27T18:30:00.000Z", by: "Sam Q", tmdb: 1004, owner: false },
  ]);
});

test("every request and media status pair is mapped, and anything else is other", () => {
  const cases: [number | null, number | null, string][] = [
    [1, 5, "pending"], [3, 5, "declined"], [4, 5, "other"], [null, 5, "other"], [6, 5, "other"], [0, 5, "other"],
    [2, 1, "approved"], [2, 2, "approved"], [2, 3, "processing"], [2, 4, "partly available"], [2, 5, "available"], [2, 6, "approved"], [2, 7, "approved"], [2, null, "approved"],
    [5, 3, "processing"], [5, 4, "partly available"], [5, 5, "available"], [5, 6, "other"], [5, 7, "other"], [5, null, "other"],
  ];
  for (const [requestStatus, mediaStatus, want] of cases) assert.equal(requestStatusOf(requestStatus, mediaStatus), want, `${requestStatus}/${mediaStatus}`);
});

test("a 4K request reads the 4K availability, and the kind comes from the media when the request has no type", async (t) => {
  const { url } = await standIn(t, seerr([request(1, { is4k: true }, { status: 5, status4k: 4 }), request(2, { type: undefined }, { mediaType: "tv" })]));
  const read = await readSeerrRequests({ url, key });
  assert.deepEqual(read.map((one) => [one.title, one.kind, one.status]), [["Northern Lights", "film", "partly available"], ["Harbour Town", "series", "processing"]]);
});

test("a bad request is dropped, odd fields are made null, and a title that can't be looked up gets fixed words", async (t) => {
  const { url } = await standIn(t, seerr([
    null, request(9, { media: null }), request(9, { type: "music" }, { mediaType: "music" }), request(9, {}, { tmdbId: "1009" }), request(9, {}, { tmdbId: 0 }), request(9, {}, { tmdbId: 1e10 }),
    request(5, { createdAt: "not a date", requestedBy: "you" }),
    request(6, { type: "tv", createdAt: 5, requestedBy: { email: "only@example.org", displayName: "only@example.org" } }),
  ]));
  assert.deepEqual(await readSeerrRequests({ url, key }), [
    { title: unknownTitle.film, kind: "film", status: "processing", requestedAt: null, by: null, tmdb: 1005, owner: false },
    { title: unknownTitle.series, kind: "series", status: "processing", requestedAt: null, by: null, tmdb: 1006, owner: false },
  ]);
  for (const words of Object.values(unknownTitle)) assert.ok(words.length <= 80);
});

test("a title lookup that fails, is refused, redirects or has the wrong shape only blanks that title", async (t) => {
  const { url } = await standIn(t, seerr([request(1), request(2, { type: "tv" }), request(3), request(4, { type: "tv" })], (at, r) => {
    if (at.pathname === "/api/v1/movie/1001") return (json(r, { title: 42 }), true);
    if (at.pathname === "/api/v1/tv/1002") return (r.writeHead(302, { location: "http://192.0.2.9/" }), r.end(), true);
    if (at.pathname === "/api/v1/movie/1003") return (r.writeHead(500), r.end(), true);
    if (at.pathname === "/api/v1/tv/1004") return (r.end("not json"), true);
    return false;
  }));
  assert.deepEqual((await readSeerrRequests({ url, key })).map((one) => one.title), [unknownTitle.film, unknownTitle.series, unknownTitle.film, unknownTitle.series]);
});

test("Seerr titles and names are tidied and cut", async (t) => {
  const long = `${"N".repeat(79)}\u{1F3AC}`;
  titles["/api/v1/movie/1001"] = long;
  t.after(() => (titles["/api/v1/movie/1001"] = "Northern Lights"));
  const { url } = await standIn(t, seerr([request(1, { requestedBy: { displayName: `\u200f${"p".repeat(39)}\u{1F600}` } })]));
  const [one] = await readSeerrRequests({ url, key });
  assert.equal(one.title, "N".repeat(79));
  assert.equal(one.by, "p".repeat(39));
});

test("however many requests Seerr sends back, at most 8 are read and at most 9 calls are made", async (t) => {
  const { asked, url } = await standIn(t, seerr(Array.from({ length: 30 }, (_, n) => request(n + 1))));
  const read = await readSeerrRequests({ url, key });
  assert.equal(requestsTaken, 8);
  assert.equal(read.length, 8);
  assert.equal(asked.length, 9);
});

const qbitWhys = ["qBittorrent refused the hub's key (401): check QBIT_API_KEY", "qBittorrent refused the hub's key (403): check QBIT_API_KEY", "qBittorrent replied 500", "qBittorrent's reply wasn't JSON", "qBittorrent's torrent list wasn't what the hub expected", "qBittorrent answered with a redirect, which isn't followed", "qBittorrent's reply was too big", "couldn't reach qBittorrent", "qBittorrent didn't answer within 5 seconds"];
const seerrWhys = ["Seerr refused the hub's key (401): check SEERR_API_KEY", "Seerr refused the hub's key (403): check SEERR_API_KEY", "Seerr replied 500", "Seerr's reply wasn't JSON", "Seerr's request list wasn't what the hub expected", "Seerr answered with a redirect, which isn't followed", "Seerr's reply was too big", "couldn't reach Seerr", "Seerr didn't answer within 5 seconds"];

function failing(kind: string, echoKey: (request: IncomingMessage) => string): Handler {
  return (request, response) => {
    const said = echoKey(request);
    if (kind === "401" || kind === "403" || kind === "500") return json(response, { error: `bad key ${said}` }, Number(kind));
    if (kind === "not json") return (response.writeHead(200, { "content-type": "application/json" }), response.end(`oops ${said}`));
    if (kind === "shape") return json(response, { pageInfo: null, results: { key: said } });
    if (kind === "redirect") return (response.writeHead(307, { location: `http://192.0.2.9/?k=${said}` }), response.end());
    if (kind === "too big") return (response.writeHead(200, { "content-length": String(9 * 1024 * 1024) }), response.write("["), undefined);
  };
}

async function closedUrl(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return `http://127.0.0.1:${port}`;
}

const failures = ["401", "403", "500", "not json", "shape", "redirect", "too big"];

test("every way qBittorrent and Seerr can fail is said in fixed words of at most 80 characters, never with the key or the reply", async (t) => {
  for (const [who, read, whys, echo] of [
    ["qbit", readQbit, qbitWhys, (q: IncomingMessage) => String(q.headers.authorization)],
    ["seerr", readSeerrRequests, seerrWhys, (q: IncomingMessage) => String(q.headers["x-api-key"])],
  ] as const) {
    const seen: string[] = [];
    for (const kind of failures) {
      const { url } = await standIn(t, kind === "shape" && who === "qbit" ? (_q, r) => json(r, { torrents: [] }) : failing(kind, echo));
      const error = await read({ url, key }).then(() => null, (e: unknown) => e);
      assert.ok(error instanceof Error, `${who} ${kind}`);
      seen.push(error.message);
      assert.equal(JSON.stringify({ ...error, message: error.message, stack: error.stack }).includes(key), false, `${who} ${kind}`);
    }
    seen.push(await read({ url: await closedUrl(), key }).then(() => "", (e: Error) => e.message));
    assert.deepEqual(seen, whys.slice(0, 8));
    for (const why of whys) {
      assert.ok(why.length <= 80, why);
      assert.equal(why.includes(key), false);
    }
  }
});

test("a source that doesn't answer is given up on after 5 seconds", async (t) => {
  assert.equal(mediaCallMs, 5_000);
  const limits: number[] = [];
  const limitOf = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", (ms: number) => (limits.push(ms), limitOf(ms / 25)));
  const { url } = await standIn(t, () => undefined);
  const started = Date.now();
  const [qbit, seerrWhy] = await Promise.all([readQbit({ url, key }).then(() => "", (e: Error) => e.message), readSeerrRequests({ url, key }).then(() => "", (e: Error) => e.message)]);
  assert.deepEqual([qbit, seerrWhy], [qbitWhys[8], seerrWhys[8]]);
  const took = Date.now() - started;
  assert.ok(took >= 190 && took < 3_000, String(took));
  assert.ok(limits.length >= 2 && limits.every((ms) => ms === 5_000), `each is given 5 seconds: ${limits}`);
});

test("every call goes through the passed fetcher with redirects refused and a time limit", async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    if (url.includes("/torrents/info")) return Response.json([]);
    if (url.includes("/api/v1/request")) return Response.json({ results: [request(1)] });
    return Response.json({ title: "Northern Lights" });
  }) as typeof fetch;
  await readQbit({ url: "http://qbittorrent.example:8081", key, fetcher });
  await readSeerrRequests({ url: "http://seerr.example:5055", key, fetcher });
  assert.equal(seen.length, 3);
  for (const { url, init } of seen) {
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(url.includes(key), false);
  }
});

test("Seerr's titles are asked several at a time, never more than 4 at once, and each request keeps its own title", async () => {
  let running = 0;
  let most = 0;
  const results = Array.from({ length: requestsTaken }, (_, n) => ({ id: n + 1, status: 1, type: "movie", createdAt: "2026-11-28T10:00:00.000Z", media: { mediaType: "movie", tmdbId: 2000 + n, status: 1 } }));
  const fetcher = (async (input: unknown) => {
    const path = new URL(String(input)).pathname;
    if (path === "/api/v1/request") return Response.json({ results });
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 20));
    running -= 1;
    return Response.json({ title: `Film ${path.split("/").pop()}` });
  }) as typeof fetch;
  const started = Date.now();
  const read = await readSeerrRequests({ url: "http://seerr:5055", key, fetcher });
  assert.deepEqual(read.map((one) => one.title), results.map((one) => `Film ${one.media.tmdbId}`));
  assert.equal(titlesAtOnce, 4);
  assert.equal(most, titlesAtOnce, "several at once, but bounded");
  assert.ok(Date.now() - started < requestsTaken * 20, "not one after another");
});
