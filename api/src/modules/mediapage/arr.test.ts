import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { arrPoster, arrWhys, mostCalendarItems, mostComing, mostTitleLength, posterFile, posterMostBytes, readQueue, readRadarr, readSonarr, smallPosterFile, tidyText, type Coming } from "./arr.js";
import { mediaCallMs, replyMostBytes } from "./ask.js";

const key = "0123456789abcdef0123456789abcdef";
const from = new Date("2026-11-28T00:00:00.000Z");
const to = new Date("2026-12-05T00:00:00.000Z");
const posterPattern = /^(jellyfin-item-[0-9a-f]{32}|sonarr-series-\d{1,9}|radarr-movie-\d{1,9})$/;

type Handler = (request: IncomingMessage, response: ServerResponse, url: URL) => void;
type Asked = { path: string; query: URLSearchParams; key: string | undefined; raw: string };

async function standIn(t: TestContext, handler: Handler) {
  const asked: Asked[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in");
    asked.push({ path: url.pathname, query: url.searchParams, key: request.headers["x-api-key"] as string | undefined, raw: request.url ?? "" });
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

const posterImages = [{ coverType: "banner", url: "/MediaCover/7/banner.jpg" }, { coverType: "poster", url: "/MediaCover/7/poster.jpg", remoteUrl: "https://example.org/p.jpg" }];

function episode(over: Record<string, unknown> = {}) {
  return { id: 1, seriesId: 7, seasonNumber: 2, episodeNumber: 5, title: "The Lantern Road", airDate: "2026-11-29", airDateUtc: "2026-11-29T21:00:00Z", hasFile: false, monitored: true, series: { id: 7, title: "Northern Lights", images: posterImages }, ...over };
}

function movie(over: Record<string, unknown> = {}) {
  return { id: 45, title: "Harbour of Glass", year: 2026, inCinemas: "2026-10-01T00:00:00Z", digitalRelease: "2026-12-02T00:00:00Z", physicalRelease: "2026-12-04T00:00:00Z", hasFile: true, monitored: true, images: [{ coverType: "poster", url: "/MediaCover/45/poster.jpg" }], ...over };
}

function serve(body: unknown): Handler {
  return (_request, response, url) => (url.pathname === "/api/v3/calendar" ? json(response, body) : json(response, { message: "Not Found" }, 404));
}

test("Sonarr is asked once for its calendar between from and to, with its series included and the key only in the X-Api-Key header", async (t) => {
  const { asked, url } = await standIn(t, serve([episode()]));
  await readSonarr({ url: `${url}/`, key, from, to });
  assert.equal(asked.length, 1);
  assert.equal(asked[0].path, "/api/v3/calendar");
  assert.deepEqual([...asked[0].query.entries()], [["start", "2026-11-28T00:00:00.000Z"], ["end", "2026-12-05T00:00:00.000Z"], ["includeSeries", "true"]]);
  assert.equal(asked[0].key, key);
  assert.ok(!asked[0].raw.includes(key));
});

test("Radarr is asked once for its calendar between from and to, with the key only in the X-Api-Key header", async (t) => {
  const { asked, url } = await standIn(t, serve([movie()]));
  await readRadarr({ url, key, from, to });
  assert.equal(asked.length, 1);
  assert.equal(asked[0].path, "/api/v3/calendar");
  assert.deepEqual([...asked[0].query.entries()], [["start", "2026-11-28T00:00:00.000Z"], ["end", "2026-12-05T00:00:00.000Z"]]);
  assert.equal(asked[0].key, key);
  assert.ok(!asked[0].raw.includes(key));
});

test("each Sonarr episode gives its title, series, season, episode, air time in UTC, whether it's downloaded and its series poster, soonest first", async (t) => {
  const { url } = await standIn(t, serve([
    episode({ id: 2, airDateUtc: "2026-12-01T20:00:00.000Z", title: "Cold Water", episodeNumber: 6, hasFile: true }),
    episode(),
    episode({ id: 3, seriesId: 8, seasonNumber: 0, episodeNumber: 1, title: null, airDateUtc: "2026-11-30T19:30:00+01:00", series: { id: 8, title: "Quiet Harbour", images: [{ coverType: "fanart" }] } }),
  ]));
  const coming = await readSonarr({ url, key, from, to });
  assert.deepEqual(coming, [
    { title: "The Lantern Road", kind: "episode", series: "Northern Lights", season: 2, episode: 5, at: "2026-11-29T21:00:00.000Z", hasFile: false, poster: "sonarr-series-7" },
    { title: "Quiet Harbour", kind: "episode", series: "Quiet Harbour", season: 0, episode: 1, at: "2026-11-30T18:30:00.000Z", hasFile: false, poster: null },
    { title: "Cold Water", kind: "episode", series: "Northern Lights", season: 2, episode: 6, at: "2026-12-01T20:00:00.000Z", hasFile: true, poster: "sonarr-series-7" },
  ] satisfies Coming[]);
  for (const one of coming) if (one.poster !== null) assert.match(one.poster, posterPattern);
});

test("each Radarr film gives its title, its earliest cinema, digital or physical release inside the window, whether it's downloaded and its poster", async (t) => {
  const { url } = await standIn(t, serve([
    movie(),
    movie({ id: 46, title: "Paper Moons", inCinemas: "2026-11-28T00:00:00Z", digitalRelease: null, physicalRelease: undefined, hasFile: null, images: [] }),
    movie({ id: 47, title: "The Long Thaw", inCinemas: "2026-12-05T00:00:00Z", digitalRelease: "2027-01-01T00:00:00Z", physicalRelease: "not a date", hasFile: false }),
    movie({ id: 48, title: "Too Late", inCinemas: "2026-12-05T00:00:01Z", digitalRelease: "2026-11-27T23:59:59Z", physicalRelease: null }),
  ]));
  assert.deepEqual(await readRadarr({ url, key, from, to }), [
    { title: "Paper Moons", kind: "film", series: null, season: null, episode: null, at: "2026-11-28T00:00:00.000Z", hasFile: false, poster: null },
    { title: "Harbour of Glass", kind: "film", series: null, season: null, episode: null, at: "2026-12-02T00:00:00.000Z", hasFile: true, poster: "radarr-movie-45" },
  ] satisfies Coming[], "The Long Thaw comes out at the very start of the eighth day, which is past the window");
});

test("one odd episode or film is dropped and never blanks the rest, and odd fields become null or false rather than guessed", async (t) => {
  const odd = [null, "episode", 7, [episode()], episode({ title: "", series: { title: " \u200b " } }), episode({ airDateUtc: "2026-11-29" }), episode({ airDateUtc: 1_764_450_000_000 }), episode({ airDateUtc: "2026-13-45T99:00:00Z" }), episode({ airDateUtc: `2026-11-29T21:00:00Z${" ".repeat(40)}` }), episode({ airDateUtc: "2026-11-27T23:59:59Z" }), episode({ airDateUtc: "2026-12-05T00:00:01Z" })];
  const fine = episode({ seriesId: "7", seasonNumber: "2", episodeNumber: 1.5, hasFile: "true", series: { id: 0, title: { text: "Northern Lights" }, images: "poster" } });
  const { url } = await standIn(t, serve([...odd, fine, episode({ seriesId: 1_000_000_000, series: { id: -1, title: "Big Ids", images: posterImages } }), episode({ seriesId: undefined, series: { id: 9, title: "Fallback Id", images: posterImages } })]));
  assert.deepEqual(await readSonarr({ url, key, from, to }), [
    { title: "The Lantern Road", kind: "episode", series: null, season: null, episode: null, at: "2026-11-29T21:00:00.000Z", hasFile: false, poster: null },
    { title: "The Lantern Road", kind: "episode", series: "Big Ids", season: 2, episode: 5, at: "2026-11-29T21:00:00.000Z", hasFile: false, poster: null },
    { title: "The Lantern Road", kind: "episode", series: "Fallback Id", season: 2, episode: 5, at: "2026-11-29T21:00:00.000Z", hasFile: false, poster: "sonarr-series-9" },
  ]);
  const films = await standIn(t, serve([null, movie({ title: 12 }), movie({ title: "\u202e\u2066" }), movie({ inCinemas: null, digitalRelease: null, physicalRelease: null }), movie({ id: "45", hasFile: 1, images: [{ coverType: "Poster" }] }), movie({ id: 46, title: "Kept", images: null })]));
  assert.deepEqual((await readRadarr({ url: films.url, key, from, to })).map((one) => [one.title, one.hasFile, one.poster]), [["Harbour of Glass", false, null], ["Kept", true, null]]);
});

test("a reply that isn't a list is said in plain words, and an empty list is no coming items", async (t) => {
  for (const body of [{ records: [] }, null, "[]", 3]) {
    const { url } = await standIn(t, serve(body));
    await assert.rejects(readSonarr({ url, key, from, to }), { message: "Sonarr's calendar wasn't what the hub expected" });
    await assert.rejects(readRadarr({ url, key, from, to }), { message: "Radarr's calendar wasn't what the hub expected" });
  }
  const { url } = await standIn(t, serve([]));
  assert.deepEqual(await readSonarr({ url, key, from, to }), []);
});

test("at most 14 soonest items come back, from at most the first 2000 Sonarr or Radarr send", async (t) => {
  assert.deepEqual([mostComing, mostCalendarItems], [14, 2000]);
  const many = Array.from({ length: 30 }, (_, n) => episode({ title: `Part ${String(n).padStart(2, "0")}`, airDateUtc: new Date(Date.parse("2026-12-04T00:00:00Z") - n * 3_600_000).toISOString() }));
  const { url } = await standIn(t, serve(many));
  const coming = await readSonarr({ url, key, from, to });
  assert.deepEqual(coming.map((one) => one.title), Array.from({ length: 14 }, (_, n) => `Part ${String(29 - n).padStart(2, "0")}`));
  const flood = [...Array.from({ length: mostCalendarItems }, () => movie({ title: "Late", inCinemas: "2026-12-04T12:00:00Z", digitalRelease: null, physicalRelease: null })), movie({ title: "Past the cap", inCinemas: "2026-11-28T01:00:00Z" })];
  const films = await standIn(t, serve(flood));
  const read = await readRadarr({ url: films.url, key, from, to });
  assert.equal(read.length, 14);
  assert.ok(read.every((one) => one.title === "Late"));
});

test("names are tidied of control, zero-width, bidi and filler characters and cut to 80 UTF-16 units without splitting a surrogate pair", async (t) => {
  assert.equal(mostTitleLength, 80);
  assert.equal(tidyText("  Northern\n\tLights\u0000 \u200bpart\u00ad two\u202e\u2066\u200d \u2028end\ud800 ", 80), "Northern Lights part two end");
  assert.equal(tidyText(`${"a".repeat(79)}\u{1f3ac}`, 80), "a".repeat(79));
  assert.equal(tidyText(`${"a".repeat(78)}\u{1f3ac}b`, 80), `${"a".repeat(78)}\u{1f3ac}`);
  assert.equal(tidyText(`${"a".repeat(78)} \u{1f3ac}`, 80), "a".repeat(78));
  assert.equal(tidyText("\u3164\u115f\u2800\ufffc\ue000", 80), "");
  assert.equal(tidyText(42, 80), "");
  const long = `\u202eNorthern ${"\u{1f30c}".repeat(60)}`;
  const { url } = await standIn(t, serve([episode({ title: long, series: { id: 7, title: `Lights\u0007\u0085${"x".repeat(200)}`, images: posterImages } })]));
  const [one] = await readSonarr({ url, key, from, to });
  assert.equal(one.title, `Northern ${"\u{1f30c}".repeat(35)}`);
  assert.equal(one.title.length, 79);
  assert.equal(one.series, `Lights ${"x".repeat(73)}`);
  for (const text of [one.title, one.series ?? ""]) {
    assert.ok(text.length <= 80);
    assert.ok(!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(text), JSON.stringify(text));
    assert.ok(text.isWellFormed());
  }
});

test("a refused key, another status, a reply that isn't JSON, a redirect, no answer in time, a reply too big, or no connection, are each said in plain words, never with the key", async (t) => {
  const cases: [Handler, string, string, number?][] = [
    [(_q, r) => json(r, { message: `Unauthorized ${key}` }, 401), "Sonarr refused the hub's key: check SONARR_API_KEY", "Radarr refused the hub's key: check RADARR_API_KEY"],
    [(_q, r) => json(r, { message: key }, 403), "Sonarr refused the hub's key: check SONARR_API_KEY", "Radarr refused the hub's key: check RADARR_API_KEY"],
    [(_q, r) => json(r, { message: key }, 500), "Sonarr replied 500", "Radarr replied 500"],
    [(_q, r) => json(r, [], 204), "Sonarr replied 204", "Radarr replied 204"],
    [(_q, r) => (r.writeHead(200), r.end(`<html>${key}</html>`)), "Sonarr's reply wasn't JSON", "Radarr's reply wasn't JSON"],
    [(_q, r, u) => (u.pathname === "/elsewhere" ? json(r, [episode()]) : (r.writeHead(302, { location: `/elsewhere?k=${key}` }), r.end())), "Sonarr answered with a redirect, which isn't followed", "Radarr answered with a redirect, which isn't followed"],
    [(_q, r, u) => (u.pathname === "/elsewhere" ? json(r, [episode()]) : (r.writeHead(301, { location: "http://192.0.2.1/elsewhere" }), r.end())), "Sonarr answered with a redirect, which isn't followed", "Radarr answered with a redirect, which isn't followed"],
    [(_q, r) => (r.writeHead(307), r.end()), "Sonarr answered with a redirect, which isn't followed", "Radarr answered with a redirect, which isn't followed"],
    [() => undefined, "Sonarr didn't answer within 0.2 seconds", "Radarr didn't answer within 0.2 seconds"],
    [(_q, r) => (r.writeHead(200, { "content-type": "application/json" }), r.write("[")), "Sonarr didn't answer within 0.2 seconds", "Radarr didn't answer within 0.2 seconds"],
    [(_q, r) => (r.writeHead(200, { "content-length": String(replyMostBytes + 1) }), r.end()), "Sonarr's reply was too big", "Radarr's reply was too big"],
    [(_q, r) => (r.writeHead(200), r.end(`[${'"x",'.repeat(replyMostBytes / 4)}"x"]`)), "Sonarr's reply was too big", "Radarr's reply was too big", 5_000],
  ];
  for (const [handler, sonarrWhy, radarrWhy, ms = 200] of cases) {
    for (const [read, why] of [[readSonarr, sonarrWhy], [readRadarr, radarrWhy]] as const) {
      const { asked, url } = await standIn(t, handler);
      await assert.rejects(read({ url, key, from, to, ms }), (error: Error) => error.message === why && !error.message.includes(key) && !error.message.includes("0123456789") && !String(error.stack).includes(key), why);
      assert.ok(!asked.some((one) => one.path === "/elsewhere"), "a redirect is never followed");
    }
  }
  await assert.rejects(readSonarr({ url: "http://127.0.0.1:1", key, from, to }), { message: "couldn't reach Sonarr" });
  await assert.rejects(readRadarr({ url: "http://127.0.0.1:1", key, from, to }), { message: "couldn't reach Radarr" });
});

test("the hub waits 5 seconds for Sonarr and Radarr by default, never follows a redirect, and stops reading after 8 MB", async (t) => {
  assert.deepEqual([mediaCallMs, replyMostBytes, posterMostBytes], [5_000, 8 * 1024 * 1024, 2 * 1024 * 1024]);
  const inits: RequestInit[] = [];
  const fetcher: typeof fetch = async (_url, init) => (inits.push(init ?? {}), new Response("[]", { status: 200 }));
  await readSonarr({ url: "http://sonarr:8989", key, from, to, fetcher });
  await readRadarr({ url: "http://radarr:7878", key, from, to, fetcher });
  await arrPoster({ url: "http://radarr:7878", key, kind: "movie", id: 1, fetcher: async (_url, init) => (inits.push(init ?? {}), new Response(new Uint8Array([1]), { headers: { "content-type": "image/jpeg" } })) });
  for (const init of inits) {
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.method, "GET");
  }
  const { url } = await standIn(t, () => undefined);
  const started = performance.now();
  await assert.rejects(readSonarr({ url, key, from, to }), { message: "Sonarr didn't answer within 5 seconds" });
  assert.ok(performance.now() - started >= 4_900);
});

test("an odd window, address or key is refused before anything is asked", async (t) => {
  const { asked, url } = await standIn(t, serve([]));
  const refusals: [Promise<unknown>, string][] = [
    [readSonarr({ url, key, from: to, to: from }), "the hub asked Sonarr for an odd time window"],
    [readRadarr({ url, key, from: new Date(Number.NaN), to }), "the hub asked Radarr for an odd time window"],
    [readSonarr({ url, key, from, to: new Date(from.getTime() + 63 * 86_400_000) }), "the hub asked Sonarr for an odd time window"],
    [readSonarr({ url, key, from: "2026-11-28" as unknown as Date, to }), "the hub asked Sonarr for an odd time window"],
    [readSonarr({ url: "sonarr:8989", key, from, to }), "Sonarr's address isn't a web address"],
    [readRadarr({ url: "file:///etc/passwd", key, from, to }), "Radarr's address isn't a web address"],
    [readRadarr({ url: `http://user:${key}@radarr:7878`, key, from, to }), "Radarr's address isn't a web address"],
    [readRadarr({ url: `${url}/?apikey=${key}`, key, from, to }), "Radarr's address isn't a web address"],
    [readSonarr({ url, key: "", from, to }), "Sonarr has no key: set SONARR_API_KEY"],
    [readRadarr({ url, key: "abc\r\nx-other: 1", from, to }), "Radarr has no key: set RADARR_API_KEY"],
    [arrPoster({ url, key: " ", kind: "series", id: 7 }), "Sonarr has no key: set SONARR_API_KEY"],
  ];
  for (const [promise, why] of refusals) await assert.rejects(promise, (error: Error) => error.message === why && !error.message.includes(key), why);
  assert.equal(asked.length, 0);
  assert.deepEqual(await readSonarr({ url: `${url}/sub/`, key, from, to }).catch(() => "asked"), "asked");
  assert.equal(asked[0].path, "/sub/api/v3/calendar");
});

function pictures(type = "image/jpeg", body: Uint8Array | string = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])): Handler {
  return (_request, response, url) => {
    if (/^\/api\/v3\/mediacover\/\d+\/poster-(500|250)\.jpg$/.test(url.pathname)) {
      response.writeHead(200, { "content-type": type });
      return response.end(body);
    }
    json(response, { message: "Not Found" }, 404);
  };
}

test("a poster is the series' or film's 500-high poster from its mediacover, with the key only in the header, and comes back with its picture type", async (t) => {
  assert.equal(posterFile, "poster-500.jpg");
  const { asked, url } = await standIn(t, pictures("image/jpeg; charset=binary"));
  assert.deepEqual(await arrPoster({ url, key, kind: "series", id: 7 }), { type: "image/jpeg", body: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]) });
  const png = await standIn(t, pictures("IMAGE/PNG"));
  assert.equal((await arrPoster({ url: png.url, key, kind: "movie", id: 45 })).type, "image/png");
  assert.deepEqual([asked[0].path, png.asked[0].path], ["/api/v3/mediacover/7/poster-500.jpg", "/api/v3/mediacover/45/poster-500.jpg"]);
  for (const one of [...asked, ...png.asked]) {
    assert.equal(one.key, key);
    assert.ok(!one.raw.includes(key));
    assert.equal([...one.query.keys()].length, 0);
  }
});

test("with MEDIA_POSTER_SIZE=small a poster is Sonarr's or Radarr's own 250-high copy of it, the size the wall draws, and nothing else about the ask changes", async (t) => {
  assert.equal(smallPosterFile, "poster-250.jpg");
  const { asked, url } = await standIn(t, pictures());
  assert.equal((await arrPoster({ url, key, kind: "series", id: 7, size: "small" })).type, "image/jpeg");
  assert.equal((await arrPoster({ url, key, kind: "movie", id: 45, size: "small" })).type, "image/jpeg");
  assert.equal((await arrPoster({ url, key, kind: "movie", id: 45 })).type, "image/jpeg");
  assert.deepEqual(asked.map((one) => one.path), ["/api/v3/mediacover/7/poster-250.jpg", "/api/v3/mediacover/45/poster-250.jpg", "/api/v3/mediacover/45/poster-500.jpg"]);
  for (const one of asked) {
    assert.equal(one.key, key);
    assert.equal([...one.query.keys()].length, 0);
  }
});

test("a poster that isn't there, isn't a picture we serve, is empty or too big, redirects, or doesn't come in time is refused in plain words, never with the key", async (t) => {
  const cases: [Handler, "series" | "movie", string, number?][] = [
    [(_q, r) => json(r, { message: key }, 404), "series", "Sonarr has no poster for that"],
    [(_q, r) => json(r, { message: key }, 401), "movie", "Radarr refused the hub's key: check RADARR_API_KEY"],
    [(_q, r) => json(r, { message: key }, 502), "movie", "Radarr replied 502"],
    [pictures("image/svg+xml", `<svg>${key}</svg>`), "series", "Sonarr's poster wasn't a picture"],
    [pictures("text/html", `<html>${key}</html>`), "movie", "Radarr's poster wasn't a picture"],
    [pictures(""), "movie", "Radarr's poster wasn't a picture"],
    [pictures("image/jpeg", new Uint8Array(0)), "series", "Sonarr's poster wasn't a picture"],
    [pictures("image/jpeg", new Uint8Array(posterMostBytes + 1)), "series", "Sonarr's poster was too big", 5_000],
    [(_q, r) => (r.writeHead(200, { "content-type": "image/png", "content-length": String(posterMostBytes + 1) }), r.end()), "movie", "Radarr's poster was too big"],
    [(_q, r, u) => (u.pathname === "/elsewhere" ? pictures()(_q, r, u) : (r.writeHead(302, { location: "/elsewhere" }), r.end())), "series", "Sonarr answered with a redirect, which isn't followed"],
    [() => undefined, "movie", "Radarr didn't answer within 0.2 seconds"],
  ];
  for (const [handler, kind, why, ms = 200] of cases) {
    const { asked, url } = await standIn(t, handler);
    await assert.rejects(arrPoster({ url, key, kind, id: 7, ms }), (error: Error) => error.message === why && !error.message.includes(key), why);
    assert.ok(!asked.some((one) => one.path === "/elsewhere"));
  }
  assert.deepEqual((await arrPoster({ url: (await standIn(t, pictures("image/jpeg", new Uint8Array(posterMostBytes)))).url, key, kind: "series", id: 1 })).body.byteLength, posterMostBytes);
});

test("an odd poster id or kind is refused before anything is asked", async (t) => {
  const { asked, url } = await standIn(t, pictures());
  for (const id of [0, -1, 1.5, 1_000_000_000, Number.NaN, "7" as unknown as number]) await assert.rejects(arrPoster({ url, key, kind: "series", id }), { message: "the hub asked Sonarr for an odd poster" });
  await assert.rejects(arrPoster({ url, key, kind: "episode" as "series", id: 7 }), { message: "the hub asked Sonarr for an odd poster" });
  await assert.rejects(arrPoster({ url, key, kind: "movie", id: 2 ** 31 }), { message: "the hub asked Radarr for an odd poster" });
  assert.equal(asked.length, 0);
  assert.equal((await arrPoster({ url, key, kind: "movie", id: 999_999_999 })).type, "image/jpeg");
  assert.equal(asked[0].path, "/api/v3/mediacover/999999999/poster-500.jpg");
});

test("every why is fixed wording, at most 80 characters, and never holds a key", () => {
  for (const who of ["Sonarr", "Radarr"] as const) {
    const whys = arrWhys(who);
    assert.equal(whys.length, 16);
    for (const why of whys) {
      assert.ok(why.length <= 80, why);
      assert.ok(!why.includes(key));
      assert.ok(/^[\x20-\x7e]+$/.test(why), why);
    }
  }
});

test("the window takes its start and leaves out its end, so something at the start of today is kept and something at the start of the eighth day isn't", async (t) => {
  const { url } = await standIn(t, serve([episode({ id: 4, airDateUtc: from.toISOString(), title: "At The Start" }), episode({ id: 5, airDateUtc: to.toISOString(), title: "At The End" })]));
  assert.deepEqual((await readSonarr({ url, key, from, to })).map((one) => one.title), ["At The Start"]);
  const films = await standIn(t, serve([movie({ id: 46, title: "Starts Today", inCinemas: null, digitalRelease: from.toISOString(), physicalRelease: null }), movie({ id: 47, title: "Starts Next Week", inCinemas: null, digitalRelease: to.toISOString(), physicalRelease: null })]));
  assert.deepEqual((await readRadarr({ url: films.url, key, from, to })).map((one) => one.title), ["Starts Today"]);
});

const hash = "ABCDEF0123456789ABCDEF0123456789ABCDEF01";
const queuedSeries = (over: Record<string, unknown> = {}) => ({ downloadId: hash, seasonNumber: 2, series: { id: 12, title: "Harbour Town", images: [{ coverType: "poster" }] }, episode: { seasonNumber: 2, episodeNumber: 5, title: "x" }, title: "Harbour.Town.S02E05.1080p", ...over });

test("what Sonarr and Radarr are downloading comes back by its torrent's hash, with their own clean name and poster", async (t) => {
  const sonarr = await standIn(t, (_q, r) => json(r, { records: [queuedSeries()] }));
  assert.deepEqual(await readQueue({ url: sonarr.url, key }, "Sonarr"), [{ hash: hash.toLowerCase(), title: "Harbour Town", season: 2, episode: 5, poster: "sonarr-series-12" }]);
  assert.equal(sonarr.asked[0].path, "/api/v3/queue");
  assert.equal(sonarr.asked[0].key, key);
  assert.ok(!sonarr.asked[0].raw.includes(key));
  assert.deepEqual(Object.fromEntries(sonarr.asked[0].query), { page: "1", pageSize: "200", includeUnknownSeriesItems: "false", includeSeries: "true", includeEpisode: "true" });
  const radarr = await standIn(t, (_q, r) => json(r, { records: [{ downloadId: hash, movie: { id: 45, title: "Winter\u200b Road", images: [] } }] }));
  assert.deepEqual(await readQueue({ url: radarr.url, key }, "Radarr"), [{ hash: hash.toLowerCase(), title: "Winter Road", season: null, episode: null, poster: null }]);
  assert.deepEqual(Object.fromEntries(radarr.asked[0].query), { page: "1", pageSize: "200", includeUnknownMovieItems: "false", includeMovie: "true" });
});

test("a whole series in one torrent keeps the series but no one episode, and an odd record is left out", async (t) => {
  const { url } = await standIn(t, (_q, r) => json(r, { records: [queuedSeries(), queuedSeries({ episode: { episodeNumber: 6 } }), null, 5, queuedSeries({ downloadId: "../x" }), queuedSeries({ downloadId: "f".repeat(40), series: null }), queuedSeries({ downloadId: "e".repeat(40), series: { title: " " } }), queuedSeries({ downloadId: "d".repeat(40), seasonNumber: -1, series: { id: "7", title: "Quiet Hills", images: [{ coverType: "poster" }] }, episode: null })] }));
  assert.deepEqual(await readQueue({ url, key }, "Sonarr"), [{ hash: hash.toLowerCase(), title: "Harbour Town", season: 2, episode: null, poster: "sonarr-series-12" }, { hash: "d".repeat(40), title: "Quiet Hills", season: null, episode: null, poster: null }]);
  const two = await standIn(t, (_q, r) => json(r, { records: [queuedSeries(), queuedSeries({ seasonNumber: 3, episode: { episodeNumber: 5 } })] }));
  assert.deepEqual((await readQueue({ url: two.url, key }, "Sonarr")).map((one) => [one.season, one.episode]), [[null, null]]);
});

test("a queue that redirects, isn't JSON, has the wrong shape or is refused fails in fixed words, never with the key", async (t) => {
  const cases: [Handler, string][] = [
    [(_q, r) => (r.writeHead(302, { location: "/elsewhere" }), r.end()), "Radarr answered with a redirect, which isn't followed"],
    [(_q, r) => r.end("nope"), "Radarr's reply wasn't JSON"],
    [(_q, r) => json(r, []), "Radarr's queue wasn't what the hub expected"],
    [(_q, r) => json(r, { message: key }, 401), "Radarr refused the hub's key: check RADARR_API_KEY"],
  ];
  for (const [handler, why] of cases) {
    const { asked, url } = await standIn(t, handler);
    await assert.rejects(readQueue({ url, key }, "Radarr"), { message: why });
    assert.ok(!asked.some((one) => one.path === "/elsewhere"));
    assert.ok(arrWhys("Radarr").includes(why));
  }
});
