import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { SourceFailed } from "./ask.js";
import { encodeQuery, foundOf, lookUpSeerr, lookUpWhys, mostFound, requestSeerr, requestWhys, searchSeerr, searchWhys, tidyText } from "./seerr-request.js";

const key = "c2VlcnIta2V5LWZvci10ZXN0cw==-made-up";

type Asked = { method: string; path: string; rawQuery: string; query: URLSearchParams; key: string | undefined; body: string };
type Handler = (request: IncomingMessage, response: ServerResponse, url: URL, body: string) => void;

async function standIn(t: TestContext, handler: Handler) {
  const asked: Asked[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const url = new URL(request.url ?? "/", "http://stand-in");
      asked.push({ method: request.method ?? "", path: url.pathname, rawQuery: (request.url ?? "").split("?")[1] ?? "", query: url.searchParams, key: request.headers["x-api-key"] as string | undefined, body });
      handler(request, response, url, body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve()))));
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

function json(response: ServerResponse, body: unknown, status = 200) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const results = [
  { id: 101, mediaType: "movie", title: "Northern Lights", releaseDate: "2024-03-01", mediaInfo: { id: 9, tmdbId: 101, status: 5 } },
  { id: 202, mediaType: "tv", name: "The Quiet Harbour", firstAirDate: "2019-09-15", mediaInfo: { status: 3 } },
  { id: 303, mediaType: "movie", title: "Paper Kites", releaseDate: "" },
  { id: 404, mediaType: "tv", name: "Glass Orchard", firstAirDate: "2021-01-02", mediaInfo: { status: 2 } },
  { id: 505, mediaType: "tv", name: "Half Moon Lane", firstAirDate: "2022-05-05", mediaInfo: { status: 4 } },
  { id: 606, mediaType: "movie", title: "Gone Again", releaseDate: "2020-01-01", mediaInfo: { status: 7 } },
  { id: 707, mediaType: "person", name: "A Made-Up Person" },
  { id: 808, mediaType: "collection", title: "A Made-Up Collection" },
];

function seerr(search: unknown = { page: 1, totalPages: 1, totalResults: results.length, results }): Handler {
  return (request, response, url) => {
    if (request.headers["x-api-key"] !== key) return json(response, { message: `bad key ${request.headers["x-api-key"]}` }, 403);
    if (request.method === "GET" && url.pathname === "/api/v1/search") return json(response, search);
    json(response, { message: "no" }, 404);
  };
}

test("a search asks GET /api/v1/search with the trimmed query, Seerr's X-Api-Key header and nothing else, and maps films and series", async (t) => {
  const { asked, url } = await standIn(t, seerr());
  const found = await searchSeerr({ url: `${url}/`, key, query: "  Northern Lights  " });
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0].method, asked[0].path, asked[0].rawQuery, asked[0].key], ["GET", "/api/v1/search", "query=Northern%20Lights", key]);
  assert.deepEqual(found, [
    { mediaId: 101, kind: "film", title: "Northern Lights", year: 2024, status: "available" },
    { mediaId: 202, kind: "series", title: "The Quiet Harbour", year: 2019, status: "requested" },
    { mediaId: 303, kind: "film", title: "Paper Kites", year: null, status: "none" },
    { mediaId: 404, kind: "series", title: "Glass Orchard", year: 2021, status: "requested" },
    { mediaId: 505, kind: "series", title: "Half Moon Lane", year: 2022, status: "other" },
    { mediaId: 606, kind: "film", title: "Gone Again", year: 2020, status: "none" },
  ]);
});

test("a query is URL-encoded strictly, so & = # ? + and quotes can't add a parameter", async (t) => {
  const { asked, url } = await standIn(t, seerr());
  await searchSeerr({ url, key, query: "Kites & Lights?page=2#x+(1)'s!*" });
  assert.equal(asked[0].rawQuery, "query=Kites%20%26%20Lights%3Fpage%3D2%23x%2B%281%29%27s%21%2A");
  assert.deepEqual([...asked[0].query.keys()], ["query"]);
  assert.equal(asked[0].query.get("query"), "Kites & Lights?page=2#x+(1)'s!*");
  assert.equal(encodeQuery("caf\u00e9 \u{1f3ac}"), "caf%C3%A9%20%F0%9F%8E%AC");
});

test("an empty, blank or over-100-character query is refused before Seerr is asked; exactly 100 is fine", async (t) => {
  const { asked, url } = await standIn(t, seerr());
  for (const query of ["", "   ", "\u200b\u202e\u0007", "x".repeat(101), ` ${"y".repeat(101)} `]) {
    await assert.rejects(searchSeerr({ url, key, query }), (error: unknown) => error instanceof SourceFailed && (error.message === searchWhys.empty || error.message === searchWhys.long));
  }
  assert.equal(asked.length, 0);
  await searchSeerr({ url, key, query: ` ${"z".repeat(100)} ` });
  assert.equal(asked[0].query.get("query"), "z".repeat(100));
});

test("odd items are dropped and counted, one odd item never blanks the list, and at most ten are kept", () => {
  const odd = [null, 5, "x", { id: -1, mediaType: "movie", title: "Below Zero" }, { id: 1.5, mediaType: "tv", name: "Half" }, { id: "9", mediaType: "movie", title: "Text Id" }, { id: 7, mediaType: "movie", title: "\u200b\u0000 " }, { id: 8, mediaType: "tv", title: "Wrong Field" }, { id: 1_000_000_000, mediaType: "movie", title: "Too Big" }];
  const good = Array.from({ length: 12 }, (_, at) => ({ id: at + 1, mediaType: "movie", title: `Lantern ${at + 1}`, releaseDate: "1850-01-01" }));
  const { found, dropped } = foundOf([...odd, { id: 77, mediaType: "person", name: "Skipped" }, ...good]);
  assert.equal(dropped, odd.length);
  assert.equal(found.length, mostFound);
  assert.deepEqual(found[0], { mediaId: 1, kind: "film", title: "Lantern 1", year: null, status: "none" });
  assert.equal(foundOf([{ id: 3, mediaType: "movie", title: "Odd Info", mediaInfo: "x" }]).found[0].status, "other");
});

test("titles are tidied and cut to 80 UTF-16 units without splitting a surrogate pair", () => {
  const { found } = foundOf([{ id: 1, mediaType: "movie", title: `A\u202eB\u200bC\n${"\u{1f3ac}".repeat(50)}` }]);
  assert.equal(found[0].title.startsWith("A B C "), true);
  assert.ok(found[0].title.length <= 80);
  assert.equal(found[0].title.length % 2, 0);
  assert.doesNotMatch(found[0].title, /[\u202e\u200b\n]/);
  assert.equal(tidyText(`${"a".repeat(79)}\u{1f3ac}`, 80), "a".repeat(79));
});

test("a search Seerr refuses, can't answer or answers oddly throws a fixed why with no key or body in it", async (t) => {
  const bodies: [number, unknown][] = [[401, { message: key }], [403, { message: key }], [500, { message: `boom ${key}` }], [200, { results: "nope", key }], [200, [key]]];
  for (const [status, body] of bodies) {
    const { url } = await standIn(t, (_request, response) => json(response, body, status));
    await assert.rejects(searchSeerr({ url, key, query: "Northern Lights" }), (error: unknown) => {
      assert.ok(error instanceof SourceFailed);
      assert.ok(Object.values(searchWhys).includes(error.message as never), error.message);
      assert.doesNotMatch(error.message, new RegExp(key.slice(0, 12)));
      return true;
    });
  }
});

test("a search that's redirected isn't followed", async (t) => {
  const { asked, url } = await standIn(t, (_request, response, at) => {
    if (at.pathname === "/elsewhere") return json(response, { results });
    response.writeHead(302, { location: "/elsewhere" });
    response.end();
  });
  await assert.rejects(searchSeerr({ url, key, query: "Northern Lights" }), { message: "Seerr answered with a redirect, which isn't followed" });
  assert.deepEqual(asked.map((one) => one.path), ["/api/v1/search"]);
});

test("a film is requested with POST /api/v1/request { mediaType: movie, mediaId } and a series with seasons: all; the reply's status is passed on", async (t) => {
  const replies = [1, 2, 9];
  const { asked, url } = await standIn(t, (_request, response) => json(response, { id: 55, status: replies.shift(), media: { tmdbId: 101 }, requestedBy: { email: key } }, 201));
  assert.deepEqual(await requestSeerr({ url, key, mediaId: 101, kind: "film" }), { ok: true, status: "pending" });
  assert.deepEqual(await requestSeerr({ url, key, mediaId: 202, kind: "series" }), { ok: true, status: "approved" });
  assert.deepEqual(await requestSeerr({ url, key, mediaId: 303, kind: "film" }), { ok: true, status: "other" });
  assert.deepEqual(asked.map((one) => [one.method, one.path, one.key, JSON.parse(one.body)]), [
    ["POST", "/api/v1/request", key, { mediaType: "movie", mediaId: 101 }],
    ["POST", "/api/v1/request", key, { mediaType: "tv", mediaId: 202, seasons: "all" }],
    ["POST", "/api/v1/request", key, { mediaType: "movie", mediaId: 303 }],
  ]);
});

test("a 201 whose body can't be read still counts as made, since Seerr made it", async (t) => {
  const { url } = await standIn(t, (_request, response) => {
    response.writeHead(201, { "content-type": "application/json" });
    response.end("not json");
  });
  assert.deepEqual(await requestSeerr({ url, key, mediaId: 101, kind: "film" }), { ok: true, status: "other" });
});

test("a mediaId that isn't a positive whole number, or a kind that isn't film or series, is refused before Seerr is asked", async (t) => {
  const { asked, url } = await standIn(t, (_request, response) => json(response, { status: 1 }, 201));
  for (const mediaId of [0, -3, 1.5, Number.NaN, Infinity, 1_000_000_000, "101", null]) {
    assert.deepEqual(await requestSeerr({ url, key, mediaId: mediaId as number, kind: "film" }), { ok: false, why: requestWhys.mediaId });
  }
  for (const kind of ["movie", "tv", "", null]) {
    assert.deepEqual(await requestSeerr({ url, key, mediaId: 5, kind: kind as "film" }), { ok: false, why: requestWhys.kind });
  }
  assert.equal(asked.length, 0);
});

test("already requested or available: Seerr's 409 and its 202 for no seasons left are ok:false with fixed whys", async (t) => {
  const { url } = await standIn(t, (_request, response, _at, body) => (JSON.parse(body).mediaType === "movie" ? json(response, { message: "Request for this media already exists." }, 409) : json(response, { message: "No seasons available to request" }, 202)));
  assert.deepEqual(await requestSeerr({ url, key, mediaId: 101, kind: "film" }), { ok: false, why: requestWhys.already });
  assert.deepEqual(await requestSeerr({ url, key, mediaId: 202, kind: "series" }), { ok: false, why: requestWhys.noSeasons });
});

test("every refusal is ok:false with a fixed why of at most 80 characters, never the key or Seerr's words", async (t) => {
  const cases: [number, string][] = [[400, requestWhys.bad], [401, requestWhys.key], [403, requestWhys.notAllowed], [404, requestWhys.notFound], [409, requestWhys.already], [422, requestWhys.bad], [429, requestWhys.other], [500, requestWhys.broke], [503, requestWhys.broke], [204, requestWhys.other]];
  for (const [status, why] of cases) {
    const { url } = await standIn(t, (_request, response) => (status === 204 ? (response.writeHead(204), response.end()) : json(response, { message: `Quota exceeded for ${key}` }, status)));
    const result = await requestSeerr({ url, key, mediaId: 101, kind: "film" });
    assert.deepEqual(result, { ok: false, why }, String(status));
  }
});

test("a request that's redirected isn't followed, and an unreachable Seerr is a fixed why", async (t) => {
  const { asked, url } = await standIn(t, (_request, response) => {
    response.writeHead(307, { location: "/api/v1/request/again" });
    response.end();
  });
  assert.deepEqual(await requestSeerr({ url, key, mediaId: 101, kind: "film" }), { ok: false, why: requestWhys.redirect });
  assert.deepEqual(asked.map((one) => one.path), ["/api/v1/request"]);
  assert.deepEqual(await requestSeerr({ url: "http://127.0.0.1:1", key, mediaId: 101, kind: "film" }), { ok: false, why: requestWhys.unreachable });
});

test("a Seerr that never answers times out after 5 seconds: a search throws, a request says it may or may not have gone in", async (t) => {
  const limits: number[] = [];
  const limitOf = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", (ms: number) => (limits.push(ms), limitOf(ms / 25)));
  const { url } = await standIn(t, () => undefined);
  const started = Date.now();
  const [search, request] = await Promise.all([searchSeerr({ url, key, query: "Northern Lights" }).then(() => null, (error: unknown) => error), requestSeerr({ url, key, mediaId: 101, kind: "series" })]);
  assert.ok(Date.now() - started >= 190);
  assert.ok(limits.length >= 2 && limits.every((ms) => ms === 5_000), `each is given 5 seconds: ${limits}`);
  assert.ok(search instanceof SourceFailed);
  assert.equal(search.message, "Seerr didn't answer within 5 seconds");
  assert.deepEqual(request, { ok: false, why: requestWhys.timeout });
});

test("a key Seerr can't take in a header is a fixed why too, never the key", async () => {
  const bad = `${key}\r\nx-other: 1`;
  const request = await requestSeerr({ url: "http://127.0.0.1:1", key: bad, mediaId: 101, kind: "film" });
  assert.deepEqual(request, { ok: false, why: requestWhys.unreachable });
  await assert.rejects(searchSeerr({ url: "http://127.0.0.1:1", key: bad, query: "Northern Lights" }), (error: unknown) => error instanceof SourceFailed && !error.message.includes(key.slice(0, 8)));
});

test("every why is listed, fixed, at most 80 characters, and names no key", () => {
  const whys = [...Object.values(searchWhys), ...Object.values(requestWhys), "Seerr didn't answer within 5 seconds", "couldn't reach Seerr", "Seerr's reply was too big", "Seerr's reply wasn't JSON", "Seerr answered with a redirect, which isn't followed"];
  assert.deepEqual(Object.values(requestWhys), [
    "that isn't a title Seerr can request",
    "only a film or a series can be requested",
    "Seerr refused the hub's key: check SEERR_API_KEY",
    "Seerr said no: no permission, over quota or blocklisted",
    "Seerr already has a request for this",
    "Seerr had no seasons left to request: all requested or available",
    "Seerr couldn't find that title",
    "Seerr didn't accept the request",
    "Seerr couldn't make the request just now",
    "Seerr refused the request",
    "Seerr didn't answer in 5 seconds: the request may or may not have gone in",
    "Seerr answered with a redirect, which isn't followed",
    "couldn't reach Seerr",
  ]);
  assert.deepEqual(Object.values(searchWhys), ["there's nothing to search for", "a search is at most 100 characters", "Seerr refused the hub's key: check SEERR_API_KEY", "Seerr couldn't search just now", "Seerr's search reply wasn't as expected"]);
  for (const why of whys) {
    assert.ok(why.length <= 80, why);
    assert.doesNotMatch(why, /[\u0000-\u001f]/);
  }
});

test("lookUpSeerr asks Seerr's own movie or tv page for one id, with the key in its header, and gives its tidied title, year and state", async (t) => {
  const { asked, url } = await standIn(t, (_request, response, where) => {
    if (where.pathname === "/api/v1/movie/101") return json(response, { id: 101, title: "Northern\u202e Lights\u200b", releaseDate: "2024-03-01", mediaInfo: { status: 5 } });
    if (where.pathname === "/api/v1/tv/202") return json(response, { id: 202, name: "The Quiet Harbour", firstAirDate: "2019-09-15" });
    json(response, {}, 404);
  });
  assert.deepEqual(await lookUpSeerr({ url: `${url}/`, key, kind: "film", mediaId: 101 }), { kind: "film", mediaId: 101, title: "Northern Lights", year: 2024, status: "available" });
  assert.deepEqual(await lookUpSeerr({ url, key, kind: "series", mediaId: 202 }), { kind: "series", mediaId: 202, title: "The Quiet Harbour", year: 2019, status: "none" });
  assert.deepEqual(asked.map((one) => [one.method, one.path, one.key]), [["GET", "/api/v1/movie/101", key], ["GET", "/api/v1/tv/202", key]]);
  assert.deepEqual(await lookUpSeerr({ url, key, kind: "film", mediaId: 202 }), { why: lookUpWhys.notFound });
});

test("lookUpSeerr never trusts an odd reply, a reply about another id or a refused key, and says why in fixed words without the key", async (t) => {
  let answer: (response: ServerResponse) => void = (response) => json(response, {}, 401);
  const { asked, url } = await standIn(t, (_request, response) => answer(response));
  const ask = { url, key, kind: "film" as const, mediaId: 7 };
  assert.deepEqual(await lookUpSeerr(ask), { why: lookUpWhys.key });
  answer = (response) => json(response, {}, 500);
  assert.deepEqual(await lookUpSeerr(ask), { why: lookUpWhys.refused });
  answer = (response) => json(response, { id: 8, title: "Another Film" });
  assert.deepEqual(await lookUpSeerr(ask), { why: lookUpWhys.odd }, "a reply about another id");
  answer = (response) => json(response, { id: 7, name: "Named like a series" });
  assert.deepEqual(await lookUpSeerr(ask), { why: lookUpWhys.odd }, "a film needs a title");
  answer = (response) => json(response, { id: 7, title: " \u200b " });
  assert.deepEqual(await lookUpSeerr(ask), { why: lookUpWhys.odd });
  answer = (response) => (response.writeHead(200, { "content-type": "application/json" }), response.end("not json"));
  assert.deepEqual(await lookUpSeerr(ask), { why: lookUpWhys.odd });
  answer = (response) => (response.writeHead(302, { location: "http://elsewhere.example/" }), response.end());
  assert.deepEqual(await lookUpSeerr(ask), { why: lookUpWhys.redirect });
  const before = asked.length;
  for (const mediaId of [0, -1, 1.5, 1_000_000_000]) assert.deepEqual(await lookUpSeerr({ ...ask, mediaId }), { why: lookUpWhys.mediaId });
  assert.deepEqual(await lookUpSeerr({ ...ask, kind: "movie" as never }), { why: lookUpWhys.mediaId });
  assert.equal(asked.length, before, "a bad id or kind is never asked about");
  for (const why of Object.values(lookUpWhys)) assert.ok(why.length <= 80 && !why.includes(key), why);
});

test("lookUpSeerr says Seerr couldn't be reached, or didn't answer in time, in fixed words", async () => {
  const refused: typeof fetch = async () => { throw new TypeError("fetch failed"); };
  assert.deepEqual(await lookUpSeerr({ url: "http://seerr:5055", key, kind: "series", mediaId: 3, fetcher: refused }), { why: lookUpWhys.unreachable });
  const slow: typeof fetch = async () => { throw Object.assign(new Error("late"), { name: "TimeoutError" }); };
  assert.deepEqual(await lookUpSeerr({ url: "http://seerr:5055", key, kind: "series", mediaId: 3, fetcher: slow }), { why: lookUpWhys.timeout });
});
