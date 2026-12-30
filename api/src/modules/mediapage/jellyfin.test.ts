import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { jellyfinPoster, newestAsked, newestMost, newestUrl, playingMost, posterMostBytes, readJellyfin, sessionsUrl, tidy } from "./jellyfin.js";

const key = "0123456789abcdef0123456789abcdef";
const filmId = "aaaaaaaabbbbccccddddeeeeeeeeeeee";
const episodeId = "1111111122223333444455555555555a";
const seriesId = "9999999988887777666655555555555f";

type Handler = (request: IncomingMessage, response: ServerResponse, url: URL) => void;
type Asked = { path: string; query: URLSearchParams; authorization: string | undefined; accept: string | undefined };

async function standIn(t: TestContext, handler: Handler) {
  const asked: Asked[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in");
    asked.push({ path: url.pathname, query: url.searchParams, authorization: request.headers.authorization, accept: request.headers.accept });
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

const film = { Name: "Northern Lights", Id: filmId, Type: "Movie", ProductionYear: 2024, DateCreated: "2026-11-27T20:15:00.0000000Z", RunTimeTicks: 67_200_000_000, ProviderIds: { Tmdb: "1001", Imdb: "tt1" }, ImageTags: { Primary: "tag1" } };
const episode = { Name: "The Lantern Road", Id: episodeId, Type: "Episode", SeriesName: "Harbour Town", SeriesId: seriesId, SeriesPrimaryImageTag: "tag2", ParentIndexNumber: 2, IndexNumber: 5, ProductionYear: 2025, DateCreated: "2026-11-28T08:00:00Z", ProviderIds: { Tmdb: "77" }, ImageTags: { Primary: "tag3" } };
const playingFilm = { Id: "s1", UserName: "Sam", DeviceName: "Living Room TV", Client: "Jellyfin Android TV", PlayState: { PositionTicks: 18_000_000_000, IsPaused: false }, NowPlayingItem: { Name: "Northern Lights", Type: "Movie", Id: filmId, RunTimeTicks: 72_000_000_000, ImageTags: { Primary: "tag1" } } };
const playingEpisode = { Id: "s2", UserName: "Guest", DeviceName: null, Client: "Jellyfin Web", PlayState: { PositionTicks: 6_000_000_000, IsPaused: true }, NowPlayingItem: { Name: "The Lantern Road", Type: "Episode", SeriesName: "Harbour Town", SeriesId: seriesId, SeriesPrimaryImageTag: "tag2", Id: episodeId, RunTimeTicks: 24_000_000_000 } };
const idle = { Id: "s3", UserName: "Sam", DeviceName: "Phone", PlayState: {} };

function jellyfin(items: unknown = { Items: [episode, film], StartIndex: 0 }, sessions: unknown = [playingEpisode, idle, playingFilm]): Handler {
  return (_request, response, url) => {
    if (url.pathname === "/Items") return json(response, items);
    if (url.pathname === "/Sessions") return json(response, sessions);
    json(response, { error: "no" }, 404);
  };
}

async function why(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof Error);
    assert.ok(!error.message.includes(key), "the key must never be in a why");
    assert.ok(error.message.length <= 80, `why too long: ${error.message}`);
    return error.message;
  }
  assert.fail("expected it to fail");
}

test("Jellyfin is asked for its newest films and episodes by date added and for its recently active sessions, with the key in the MediaBrowser header only", async (t) => {
  const { asked, url } = await standIn(t, jellyfin());
  await readJellyfin({ url: `${url}/`, key });
  assert.deepEqual(asked.map((one) => one.path).sort(), ["/Items", "/Sessions"]);
  for (const one of asked) {
    assert.equal(one.authorization, `MediaBrowser Token="${key}"`);
    assert.equal(one.accept, "application/json");
    for (const value of one.query.values()) assert.ok(!value.includes(key));
  }
  const items = asked.find((one) => one.path === "/Items")?.query;
  assert.deepEqual(Object.fromEntries(items ?? []), { SortBy: "DateCreated", SortOrder: "Descending", IncludeItemTypes: "Movie,Episode", ExcludeLocationTypes: "Virtual", Recursive: "true", Fields: "DateCreated,ProviderIds", EnableImageTypes: "Primary", ImageTypeLimit: "1", EnableUserData: "false", EnableTotalRecordCount: "false", Limit: String(newestAsked) });
  assert.equal(asked.find((one) => one.path === "/Sessions")?.query.get("ActiveWithinSeconds"), "960");
  assert.equal(newestUrl("http://192.0.2.5:8096//"), `http://192.0.2.5:8096/Items?${new URL(newestUrl("http://x")).search.slice(1)}`);
  assert.equal(sessionsUrl("http://192.0.2.5:8096/"), "http://192.0.2.5:8096/Sessions?ActiveWithinSeconds=960");
});

test("every field of a new item and a playing session is read, newest first, playing before paused, idle sessions left out", async (t) => {
  const { url } = await standIn(t, jellyfin({ Items: [film, episode, { Name: "Odd Folder", Id: "ffffffff-ffff-ffff-ffff-FFFFFFFFFFFF", Type: "Series", ImageTags: { Primary: "x" } }, { Name: "Clip", Type: "Video" }] }));
  const read = await readJellyfin({ url, key });
  assert.deepEqual(read.newest, [
    { title: "The Lantern Road", kind: "episode", series: "Harbour Town", season: 2, episode: 5, year: 2025, addedAt: "2026-11-28T08:00:00.000Z", poster: `jellyfin-item-${seriesId}`, minutes: null, tmdb: null },
    { title: "Northern Lights", kind: "film", series: null, season: null, episode: null, year: 2024, addedAt: "2026-11-27T20:15:00.000Z", poster: `jellyfin-item-${filmId}`, minutes: 112, tmdb: 1001 },
    { title: "Odd Folder", kind: "series", series: null, season: null, episode: null, year: null, addedAt: null, poster: "jellyfin-item-ffffffffffffffffffffffffffffffff", minutes: null, tmdb: null },
    { title: "Clip", kind: "other", series: null, season: null, episode: null, year: null, addedAt: null, poster: null, minutes: null, tmdb: null },
  ]);
  assert.deepEqual(read.playing, [
    { title: "Northern Lights", series: null, who: "Sam", device: "Living Room TV", progress: 0.25, paused: false, poster: `jellyfin-item-${filmId}` },
    { title: "The Lantern Road", series: "Harbour Town", who: "Guest", device: "Jellyfin Web", progress: 0.25, paused: true, poster: `jellyfin-item-${seriesId}` },
  ]);
  for (const one of [...read.newest, ...read.playing]) if (one.poster !== null) assert.match(one.poster, /^(jellyfin-item-[0-9a-f]{32}|sonarr-series-\d{1,9}|radarr-movie-\d{1,9})$/);
});

test("an episode without a series poster falls back to its own, and nothing without a poster tag gets a poster id", async (t) => {
  const { url } = await standIn(t, jellyfin({ Items: [{ ...episode, SeriesPrimaryImageTag: null }, { ...episode, SeriesId: "../../etc", SeriesPrimaryImageTag: "t", ImageTags: {} }, { ...film, ImageTags: { Primary: "" } }, { ...film, Id: "not-a-guid" }] }, []));
  const read = await readJellyfin({ url, key });
  assert.deepEqual(read.newest.map((one) => one.poster), [`jellyfin-item-${episodeId}`, null, null, null]);
});

test("odd items and sessions are dropped or their odd fields blanked, never blanking the rest", async (t) => {
  const items = [
    null, 7, "text", [], { Id: filmId }, { Name: "" }, { Name: 5 }, { Name: "\u200b\u202e " },
    { ...film, Name: "Kept", ProductionYear: "2024", DateCreated: "yesterday", RunTimeTicks: -1, ProviderIds: { Tmdb: "../1" } },
    { ...episode, Name: "Also Kept", ParentIndexNumber: -1, IndexNumber: 1.5, SeriesName: { a: 1 }, ProductionYear: 99999, DateCreated: "0001-01-01T00:00:00.0000000Z" },
    { ...film, Name: "Third", ProductionYear: 1500, DateCreated: "2026-13-45T99:99:99Z", ImageTags: "x", RunTimeTicks: "9", Type: { x: 1 } },
  ];
  const sessions = [
    null, "x", { NowPlayingItem: null }, { NowPlayingItem: { Name: "" } }, { NowPlayingItem: "x" },
    { UserName: 5, DeviceName: ["x"], Client: 7, PlayState: "x", NowPlayingItem: { Name: "Kept Playing", RunTimeTicks: 0 } },
    { PlayState: { PositionTicks: -5, IsPaused: "yes" }, NowPlayingItem: { Name: "Negative", RunTimeTicks: 100 } },
    { PlayState: { PositionTicks: 500, IsPaused: 1 }, NowPlayingItem: { Name: "Past The End", RunTimeTicks: 100, Type: "Movie", SeriesName: "Not A Series" } },
    { PlayState: { PositionTicks: "50" }, NowPlayingItem: { Name: "String Ticks", RunTimeTicks: Number.MAX_VALUE * 10 } },
  ];
  const { url } = await standIn(t, jellyfin({ Items: items }, sessions));
  const read = await readJellyfin({ url, key });
  assert.deepEqual(read.newest, [
    { title: "Kept", kind: "film", series: null, season: null, episode: null, year: null, addedAt: null, poster: `jellyfin-item-${filmId}`, minutes: null, tmdb: null },
    { title: "Also Kept", kind: "episode", series: null, season: null, episode: null, year: null, addedAt: null, poster: `jellyfin-item-${seriesId}`, minutes: null, tmdb: null },
    { title: "Third", kind: "other", series: null, season: null, episode: null, year: null, addedAt: null, poster: null, minutes: null, tmdb: null },
  ]);
  assert.deepEqual(read.playing, [
    { title: "Kept Playing", series: null, who: null, device: null, progress: null, paused: false, poster: null },
    { title: "Negative", series: null, who: null, device: null, progress: null, paused: false, poster: null },
    { title: "Past The End", series: null, who: null, device: null, progress: 1, paused: false, poster: null },
    { title: "String Ticks", series: null, who: null, device: null, progress: null, paused: false, poster: null },
  ].slice(0, playingMost));
});

test("names are tidied of control, zero-width and direction characters and cut in UTF-16 units without splitting a pair; who and device at 40", async (t) => {
  const long = `${"a".repeat(79)}\ud83c\udfac and more`;
  const sessions = [{ UserName: `${"b".repeat(39)}\ud83d\ude00`, DeviceName: `TV\u0000\u001b[31m\u202e\u2066Room\u200d\ufeff\u00ad\n\tTwo`, NowPlayingItem: { Name: long, Type: "Episode", SeriesName: `Harbour\u200bTown\u0085`, RunTimeTicks: 10 } }];
  const { url } = await standIn(t, jellyfin({ Items: [{ ...film, Name: `${"c".repeat(100)}` }, { ...film, Name: `\u202aNorthern\u202c Lights\r\n` }] }, sessions));
  const read = await readJellyfin({ url, key });
  assert.equal(read.newest[0].title, "c".repeat(80));
  assert.equal(read.newest[1].title, "Northern Lights");
  assert.equal(read.playing[0].title, "a".repeat(79));
  assert.equal(read.playing[0].series, "HarbourTown");
  assert.equal(read.playing[0].who, "b".repeat(39));
  assert.equal(read.playing[0].device, "TV [31mRoom Two");
  const wide = await standIn(t, jellyfin({ Items: [] }, [{ ...playingFilm, DeviceName: "d".repeat(60) }, { ...playingFilm, DeviceName: "", Client: "e".repeat(60) }]));
  assert.deepEqual((await readJellyfin({ url: wide.url, key })).playing.map((one) => one.device), ["d".repeat(40), "e".repeat(40)]);
  assert.equal(tidy(`${"x".repeat(78)}\ud83d\ude00z`, 80), `${"x".repeat(78)}\ud83d\ude00`);
  assert.equal(tidy(`lone\ud800 high and \udc00low`, 80), "lone high and low");
  assert.equal(tidy("\u200b", 80), null);
  for (const text of [...read.newest.map((one) => one.title), read.playing[0].title, read.playing[0].who ?? "", read.playing[0].device ?? ""]) {
    assert.doesNotMatch(text, /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/);
  }
});

test("at most 12 new items and 4 playing sessions are kept", async (t) => {
  const items = Array.from({ length: 40 }, (_, n) => ({ ...film, Name: `Film ${n}`, DateCreated: new Date(Date.UTC(2026, 10, 28) - n * 60_000).toISOString() }));
  const sessions = Array.from({ length: 9 }, (_, n) => ({ ...playingFilm, UserName: `User ${n}` }));
  const { url } = await standIn(t, jellyfin({ Items: items }, sessions));
  const read = await readJellyfin({ url, key });
  assert.equal(newestMost, 12);
  assert.equal(playingMost, 4);
  assert.deepEqual(read.newest.map((one) => one.title), Array.from({ length: 12 }, (_, n) => `Film ${n}`));
  assert.deepEqual(read.playing.map((one) => one.who), ["User 0", "User 1", "User 2", "User 3"]);
});

test("newest first even when Jellyfin's order is off, undated ones last", async (t) => {
  const { url } = await standIn(t, jellyfin({ Items: [{ ...film, Name: "Undated", DateCreated: null }, { ...film, Name: "Older", DateCreated: "2026-11-01T00:00:00Z" }, { ...film, Name: "Newer", DateCreated: "2026-11-20T00:00:00+01:00" }] }, []));
  assert.deepEqual((await readJellyfin({ url, key })).newest.map((one) => [one.title, one.addedAt]), [["Newer", "2026-11-19T23:00:00.000Z"], ["Older", "2026-11-01T00:00:00.000Z"], ["Undated", null]]);
});

test("a reply that isn't the shape Jellyfin documents fails with a fixed why", async (t) => {
  for (const [items, sessions, expected] of [
    [{ Items: "x" }, [], "Jellyfin's newest items weren't what the hub expected"],
    [[film], [], "Jellyfin's newest items weren't what the hub expected"],
    [{ Items: [] }, { Sessions: [] }, "Jellyfin's sessions weren't what the hub expected"],
    [{ Items: [] }, null, "Jellyfin's sessions weren't what the hub expected"],
  ] as const) {
    const { url } = await standIn(t, jellyfin(items, sessions));
    assert.equal(await why(readJellyfin({ url, key })), expected);
  }
  const { url } = await standIn(t, (_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(`{"Items": [ ${key}`);
  });
  assert.equal(await why(readJellyfin({ url, key })), "Jellyfin's reply wasn't JSON");
});

test("refusals and errors give fixed whys without the key or the reply's text", async (t) => {
  for (const [status, expected] of [[401, "Jellyfin refused the hub's key (401): check JELLYFIN_API_KEY"], [403, "Jellyfin refused the hub's key (403): check JELLYFIN_API_KEY"], [500, "Jellyfin replied 500"], [404, "Jellyfin replied 404"]] as const) {
    const { url } = await standIn(t, (_request, response) => json(response, { error: `bad key ${key}` }, status));
    assert.equal(await why(readJellyfin({ url, key })), expected);
  }
  assert.equal(await why(readJellyfin({ url: "http://127.0.0.1:1", key })), "couldn't reach Jellyfin");
});

test("a redirect is never followed, so the key never goes anywhere else", async (t) => {
  const elsewhere = await standIn(t, jellyfin());
  const { url } = await standIn(t, (_request, response) => {
    response.writeHead(302, { location: `${elsewhere.url}/Items` });
    response.end();
  });
  assert.equal(await why(readJellyfin({ url, key })), "Jellyfin answered with a redirect, which isn't followed");
  assert.equal(await why(jellyfinPoster({ url, key, itemId: filmId })), "Jellyfin answered with a redirect, which isn't followed");
  assert.equal(elsewhere.asked.length, 0);
});

test("a reply over 8 MB is refused, by its length or as it streams", async (t) => {
  const { url } = await standIn(t, (_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    const chunk = "x".repeat(1024 * 1024);
    for (let n = 0; n < 9; n++) response.write(chunk);
    response.end();
  });
  assert.equal(await why(readJellyfin({ url, key })), "Jellyfin's reply was too big");
  const declared = await standIn(t, (_request, response) => {
    response.writeHead(200, { "content-type": "application/json", "content-length": String(9 * 1024 * 1024) });
    response.write("{");
  });
  assert.equal(await why(readJellyfin({ url: declared.url, key })), "Jellyfin's reply was too big");
});

test("a key that can't go in the header is refused before anything is asked", async (t) => {
  const { asked, url } = await standIn(t, jellyfin());
  for (const bad of ["", 'abc"def', "abc\r\nX-Other: 1", "abc def", "abc\\def", "a".repeat(201), "\u00e9t\u00e9"]) {
    assert.equal(await why(readJellyfin({ url, key: bad })), "JELLYFIN_API_KEY isn't a usable key");
    assert.equal(await why(jellyfinPoster({ url, key: bad, itemId: filmId })), "JELLYFIN_API_KEY isn't a usable key");
  }
  assert.equal(asked.length, 0);
});

test("the fetcher given is used, and every call carries redirect error and a 5 second limit", async () => {
  const seen: RequestInit[] = [];
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    seen.push(init ?? {});
    return new Response(JSON.stringify(String(_url).includes("/Sessions") ? [] : { Items: [] }), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  assert.deepEqual(await readJellyfin({ url: "http://192.0.2.5:8096", key, fetcher }), { newest: [], playing: [] });
  const pictures = (async (_url: string | URL | Request, init?: RequestInit) => {
    seen.push(init ?? {});
    return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });
  }) as typeof fetch;
  assert.deepEqual(await jellyfinPoster({ url: "http://192.0.2.5:8096", key, itemId: filmId, fetcher: pictures }), { type: "image/png", body: new Uint8Array([1, 2, 3]) });
  assert.equal(seen.length, 3);
  for (const init of seen) {
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
  }
});

test("a Jellyfin that doesn't answer is given up on after 5 seconds, for the read and the poster", async (t) => {
  const limits: number[] = [];
  const limitOf = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", (ms: number) => (limits.push(ms), limitOf(ms / 25)));
  const { url } = await standIn(t, () => undefined);
  const started = Date.now();
  const [read, poster] = await Promise.all([why(readJellyfin({ url, key })), why(jellyfinPoster({ url, key, itemId: filmId }))]);
  assert.equal(read, "Jellyfin didn't answer within 5 seconds");
  assert.equal(poster, "Jellyfin didn't answer within 5 seconds");
  const took = Date.now() - started;
  assert.ok(took >= 190 && took < 3_000, `took ${took} ms`);
  assert.ok(limits.length >= 2 && limits.every((ms) => ms === 5_000), `each is given 5 seconds: ${limits}`);
});

test("a poster is fetched as the item's Primary image, sized for the wall, with the key in the header only", async (t) => {
  const picture = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const { asked, url } = await standIn(t, (_request, response) => {
    response.writeHead(200, { "content-type": "Image/JPEG; charset=binary" });
    response.end(picture);
  });
  const got = await jellyfinPoster({ url: `${url}/`, key, itemId: filmId });
  assert.deepEqual(got, { type: "image/jpeg", body: picture });
  assert.equal(asked.length, 1);
  assert.equal(asked[0].path, `/Items/${filmId}/Images/Primary`);
  assert.deepEqual(Object.fromEntries(asked[0].query), { maxHeight: "720", quality: "90" });
  assert.equal(asked[0].authorization, `MediaBrowser Token="${key}"`);
  assert.equal(asked[0].accept, "image/*");
});

test("with MEDIA_POSTER_SIZE=small a poster is asked for 250 high, the size the wall draws, with the same quality, and nothing else changes", async (t) => {
  const picture = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const { asked, url } = await standIn(t, (_request, response) => {
    response.writeHead(200, { "content-type": "image/jpeg" });
    response.end(picture);
  });
  assert.deepEqual(await jellyfinPoster({ url, key, itemId: filmId, size: "small" }), { type: "image/jpeg", body: picture });
  await jellyfinPoster({ url, key, itemId: filmId });
  assert.deepEqual(asked.map((one) => [one.path, Object.fromEntries(one.query)]), [
    [`/Items/${filmId}/Images/Primary`, { maxHeight: "250", quality: "90" }],
    [`/Items/${filmId}/Images/Primary`, { maxHeight: "720", quality: "90" }],
  ]);
  assert.equal(asked[0].authorization, `MediaBrowser Token="${key}"`);
});

test("only a 32 hex lowercase item id is asked for", async (t) => {
  const { asked, url } = await standIn(t, () => assert.fail("must not be asked"));
  for (const bad of ["", filmId.toUpperCase(), `${filmId}0`, filmId.slice(1), "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", "../../System/Info", `${filmId.slice(0, 31)}g`, `${filmId}/../x`, 123 as unknown as string]) {
    assert.equal(await why(jellyfinPoster({ url, key, itemId: bad })), "that isn't a Jellyfin poster");
  }
  assert.equal(asked.length, 0);
});

test("a poster that isn't a raster picture, is empty, is missing or is over 2 MB is refused", async (t) => {
  const cases: [Handler, string][] = [
    [(_q, r) => (r.writeHead(200, { "content-type": "text/html" }), r.end(`<p>${key}</p>`)), "Jellyfin's poster wasn't a picture"],
    [(_q, r) => (r.writeHead(200, { "content-type": "image/svg+xml" }), r.end("<svg/>")), "Jellyfin's poster wasn't a picture"],
    [(_q, r) => (r.writeHead(200), r.end("x")), "Jellyfin's poster wasn't a picture"],
    [(_q, r) => (r.writeHead(200, { "content-type": "image/png" }), r.end()), "Jellyfin's poster was empty"],
    [(_q, r) => (r.writeHead(404, { "content-type": "application/json" }), r.end(`{"key":"${key}"}`)), "Jellyfin has no poster for that item"],
    [(_q, r) => (r.writeHead(401), r.end()), "Jellyfin refused the hub's key (401): check JELLYFIN_API_KEY"],
    [(_q, r) => (r.writeHead(500), r.end()), "Jellyfin replied 500"],
    [(_q, r) => (r.writeHead(200, { "content-type": "image/jpeg", "content-length": String(posterMostBytes + 1) }), r.write("x")), "Jellyfin's poster was too big"],
    [(_q, r) => (r.writeHead(200, { "content-type": "image/jpeg" }), r.write(new Uint8Array(posterMostBytes)), r.end(new Uint8Array(1))), "Jellyfin's poster was too big"],
  ];
  for (const [handler, expected] of cases) {
    const { url } = await standIn(t, handler);
    assert.equal(await why(jellyfinPoster({ url, key, itemId: filmId })), expected);
  }
  const exact = await standIn(t, (_q, r) => (r.writeHead(200, { "content-type": "image/webp" }), r.end(new Uint8Array(posterMostBytes))));
  assert.equal((await jellyfinPoster({ url: exact.url, key, itemId: filmId })).body.byteLength, posterMostBytes);
  assert.equal(await why(jellyfinPoster({ url: "http://127.0.0.1:1", key, itemId: filmId })), "couldn't reach Jellyfin");
});

test("every why is fixed wording of at most 80 characters", () => {
  const whys = [
    "Jellyfin's newest items weren't what the hub expected",
    "Jellyfin's sessions weren't what the hub expected",
    "Jellyfin's reply wasn't JSON",
    "Jellyfin's reply was too big",
    "Jellyfin refused the hub's key (401): check JELLYFIN_API_KEY",
    "Jellyfin replied 599",
    "couldn't reach Jellyfin",
    "Jellyfin answered with a redirect, which isn't followed",
    "Jellyfin didn't answer within 5 seconds",
    "JELLYFIN_API_KEY isn't a usable key",
    "that isn't a Jellyfin poster",
    "Jellyfin has no poster for that item",
    "Jellyfin's poster wasn't a picture",
    "Jellyfin's poster was too big",
    "Jellyfin's poster was empty",
  ];
  for (const one of whys) assert.ok(one.length <= 80, one);
});

test("a series shows once, as its newest episode, and films as they are, still up to 12", async (t) => {
  const otherSeries = "8888888877776666555544444444444e";
  const items = [
    { ...episode, Name: "Episode 6", Id: "10000000000000000000000000000006", IndexNumber: 6, DateCreated: "2026-11-28T09:00:00Z" },
    { ...episode, Name: "Episode 5", Id: "10000000000000000000000000000005", IndexNumber: 5, DateCreated: "2026-11-28T08:00:00Z" },
    { ...film, Name: "Film A", DateCreated: "2026-11-28T07:00:00Z" },
    { ...episode, Name: "Episode 7", Id: "10000000000000000000000000000007", IndexNumber: 7, DateCreated: "2026-11-28T10:00:00Z" },
    { ...episode, Name: "Other 1", Id: "20000000000000000000000000000001", SeriesId: otherSeries, SeriesName: "Quiet Harbour", DateCreated: "2026-11-28T06:00:00Z" },
    { ...film, Name: "Film A again", DateCreated: "2026-11-28T05:00:00Z" },
    ...Array.from({ length: 30 }, (_, n) => ({ ...episode, Name: `Old ${n}`, Id: `3${String(n).padStart(31, "0")}`, DateCreated: new Date(Date.UTC(2026, 10, 1) - n * 60_000).toISOString() })),
    ...Array.from({ length: 20 }, (_, n) => ({ ...film, Name: `Film ${n}`, DateCreated: new Date(Date.UTC(2026, 9, 1) - n * 60_000).toISOString() })),
  ];
  const { url } = await standIn(t, jellyfin({ Items: items }, []));
  const read = await readJellyfin({ url, key });
  assert.deepEqual(read.newest.map((one) => one.title), ["Episode 7", "Film A", "Other 1", "Film A again", ...Array.from({ length: 8 }, (_, n) => `Film ${n}`)]);
  assert.ok(newestAsked >= 50, "enough are asked for that a season dropping at once still leaves 12 tiles");
});

test("a whole long series added at once doesn't push the other shows and films off: more is asked for once, and only when a full page folds to too few", async (t) => {
  const added = (n: number) => new Date(Date.UTC(2026, 10, 28) - n * 60_000).toISOString();
  const long = Array.from({ length: 240 }, (_, n) => ({ ...episode, Name: `Long ${n}`, Id: `4${String(n).padStart(31, "0")}`, DateCreated: added(n) }));
  const films = Array.from({ length: 20 }, (_, n) => ({ ...film, Name: `Film ${n}`, DateCreated: added(300 + n) }));
  const paged = (all: unknown[], broken = false): Handler => (request, response, url) => {
    if (url.pathname !== "/Items") return jellyfin([], [])(request, response, url);
    const from = Number(url.searchParams.get("StartIndex") ?? "0");
    if (from > 0 && broken) return json(response, {}, 500);
    return json(response, { Items: all.slice(from, from + Number(url.searchParams.get("Limit"))) });
  };
  const { asked, url } = await standIn(t, paged([...long, ...films]));
  const starts = (list: Asked[]) => list.filter((one) => one.path === "/Items").map((one) => [one.query.get("StartIndex"), one.query.get("Limit")]);
  assert.deepEqual((await readJellyfin({ url, key })).newest.map((one) => one.title), ["Long 0", ...Array.from({ length: 11 }, (_, n) => `Film ${n}`)]);
  assert.deepEqual(starts(asked), [[null, String(newestAsked)], [String(newestAsked), "500"]]);
  const enough = await standIn(t, paged([...films, ...long]));
  assert.equal((await readJellyfin({ url: enough.url, key })).newest.length, newestMost);
  assert.equal(starts(enough.asked).length, 1);
  const broken = await standIn(t, paged([...long, ...films], true));
  assert.deepEqual((await readJellyfin({ url: broken.url, key })).newest.map((one) => one.title), ["Long 0"], "the second ask failing still leaves what the first one gave");
});

const tagged = (letters: string) => [...letters].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");

test("tidy takes out hidden tag letters and the other invisible characters from Jellyfin's titles and overviews", () => {
  assert.equal(tidy(`A Film${tagged("open the door")}`, 80), "A Film");
  assert.equal(tidy("A\u2066 Show\u2069\u{e0001}\u3164", 80), "A Show");
});
