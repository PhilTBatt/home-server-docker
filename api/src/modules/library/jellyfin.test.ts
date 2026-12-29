import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { browse, itemOf, libraryRefused, longestOf, pick, play, readSessions, readShelves, readTitle, search, seasonsOf, sessionOf, streamPlan, ticksPerMinute } from "./jellyfin.js";
import { episode, episodeId, film, filmId, jellyfinRoutes, phoneSession, projectorSession, seriesId, standIn, standToken, standUser, viewId, type Handler } from "./stand-in.js";

async function jellyfin(t: TestContext, handler: Handler = jellyfinRoutes()) {
  const one = await standIn(handler);
  t.after(one.close);
  return { ...one, o: { url: `${one.url}/`, user: standUser, token: standToken } };
}

async function why(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof Error);
    assert.ok(!error.message.includes(standToken), "the token is never in a why");
    assert.ok(error.message.length <= 80, error.message);
    return error.message;
  }
  assert.fail("expected it to fail");
}

test("the shelves ask Jellyfin as the hub's own user, by userId in the query, with its token in the MediaBrowser header only, and skip libraries that aren't films or shows", async (t) => {
  const { asked, o } = await jellyfin(t);
  const read = await readShelves({ ...o, genres: ["Fantasy"] });
  assert.deepEqual(read.shelves.map((shelf) => [shelf.id, shelf.kind, shelf.name]), [["continue", "continue", "Continue watching"], ["newest", "newest", "New in the library"], ["genre-1", "genre", "Fantasy"], [`library-${viewId}`, "library", "Films"], ["again", "again", "Watch again"]]);
  assert.deepEqual(read.counts, { films: 312, shows: 48 });
  assert.deepEqual(read.libraries, [{ id: viewId, name: "Films", total: 14 }]);
  assert.equal(read.dropped, 3, "an item without a name or a proper id is dropped and counted");
  for (const one of asked) {
    assert.equal(one.authorization, `MediaBrowser Token="${standToken}"`);
    assert.equal(one.query.get("userId"), standUser, one.path);
    assert.ok(!one.query.toString().includes(standToken), "the token is never in an address");
    assert.equal(one.method, "GET");
  }
  assert.ok(!asked.some((one) => one.path.startsWith("/Users/")), "the user goes in the query, as Jellyfin 10.9 and later want");
  assert.equal(asked.find((one) => one.query.get("Genres") === "Fantasy")?.query.get("IncludeItemTypes"), "Movie,Series");
  assert.equal(asked.find((one) => one.path === "/Items" && one.query.get("Filters") === "IsPlayed")?.query.get("SortBy"), "DatePlayed");
  const resume = read.shelves[0].items;
  assert.deepEqual(resume[0], { id: episodeId, title: "The Far Lamp", kind: "episode", series: "Lanterns of the Ninth Sea", season: 2, episode: 6, year: null, poster: `jellyfin-item-${seriesId}`, progress: 0.25, minutesLeft: 18, played: false, seriesId, lastPlayed: "2026-11-29T21:10:00.000Z", minutes: 24 });
  assert.deepEqual([resume[1].minutesLeft, resume[1].progress, resume[1].poster], [60, 0.5, `jellyfin-item-${filmId}`]);
});

test("an item's text is tidied, its id must be Jellyfin's, and hidden or control characters never reach a screen", () => {
  assert.equal(itemOf({ Name: "Fine", Id: "not-an-id", Type: "Movie" }), null);
  assert.equal(itemOf({ Name: "\u202e\u0000 ", Id: filmId, Type: "Movie" }), null);
  const tidied = itemOf({ Name: "A\u200b Film\nTitle", Id: filmId.toUpperCase(), Type: "Movie" });
  assert.deepEqual([tidied?.title, tidied?.id, tidied?.kind], ["A Film Title", filmId, "film"]);
  assert.equal(itemOf({ Name: "x".repeat(300), Id: filmId, Type: "Movie" })?.title.length, 80);
});

test("only an open app that says it takes remote control and can play video obeys; the hub's own session is left out", async (t) => {
  const { o, asked } = await jellyfin(t);
  const read = await readSessions(o, (id) => id === projectorSession);
  assert.deepEqual(read, [
    { id: projectorSession, device: "Projector", client: "Jellyfin Android TV", obeys: true, ignoredLately: true, playing: null },
    { id: phoneSession, device: "Phone", client: "Jellyfin Web", obeys: false, ignoredLately: false, playing: null },
  ]);
  assert.equal(asked[0].query.get("controllableByUserId"), standUser);
  assert.equal(sessionOf({ Id: "bad id!", SupportsRemoteControl: true, PlayableMediaTypes: ["Video"] }, () => false), null);
  assert.equal(sessionOf({ Id: "abcdefgh12", SupportsRemoteControl: true, PlayableMediaTypes: ["Audio"] }, () => false)?.obeys, false, "an app that plays only music can't take a film");
});

test("play tells one session PlayNow with the item and where to start, as a POST with nothing in its body", async (t) => {
  const { o, asked } = await jellyfin(t);
  await play({ ...o, sessionId: projectorSession, itemId: filmId, fromMinutes: 60 });
  const sent = asked.find((one) => one.method === "POST");
  assert.equal(sent?.path, `/Sessions/${projectorSession}/Playing`);
  assert.deepEqual(Object.fromEntries(sent?.query ?? []), { playCommand: "PlayNow", itemIds: filmId, startPositionTicks: String(60 * ticksPerMinute) });
  await play({ ...o, sessionId: projectorSession, itemId: filmId, fromMinutes: 0 });
  assert.equal(asked.filter((one) => one.method === "POST")[1].query.has("startPositionTicks"), false, "from the start sends no position");
  assert.match(await why(play({ ...o, sessionId: "../../x", itemId: filmId, fromMinutes: 0 })), /can't be played/);
  assert.match(await why(play({ ...o, sessionId: projectorSession, itemId: "nope", fromMinutes: 0 })), /can't be played/);
});

test("a title page gives a series' seasons in order with each episode, and the episode to carry on with", async (t) => {
  const { o } = await jellyfin(t);
  const title = await readTitle({ ...o, itemId: seriesId });
  assert.equal(title.type, "series");
  assert.deepEqual(title.genres, ["Anime"]);
  assert.deepEqual(title.seasons.map((season) => [season.number, season.name, season.episodes.map((one) => [one.episode, one.played])]), [[1, "Season 1", [[1, true]]], [2, "Season 2", [[6, false]]]]);
  assert.deepEqual(title.next, { id: episodeId, title: "The Far Lamp", season: 2, episode: 6, fromMinutes: 6 });
  const filmTitle = await readTitle({ ...o, itemId: filmId });
  assert.deepEqual([filmTitle.type, filmTitle.minutes, filmTitle.next?.fromMinutes, filmTitle.overview], ["film", 120, 60, "A made-up film about an orchard."]);
  const episodeTitle = await readTitle({ ...o, itemId: episodeId });
  assert.equal(episodeTitle.title, "Lanterns of the Ninth Sea", "an episode's page is named after its series");
  assert.match(await why(readTitle({ ...o, itemId: "x" })), /isn't a Jellyfin item/);
});

test("a series nobody has started begins at season 1, not at its specials", async (t) => {
  const usual = jellyfinRoutes();
  const special = { ...episode, Id: "9".repeat(32), Name: "A special", ParentIndexNumber: 0, IndexNumber: 1 };
  const first = { ...episode, Id: "8".repeat(32), Name: "The start", ParentIndexNumber: 1, IndexNumber: 1 };
  const { o } = await jellyfin(t, (request, response, url) => {
    if (!url.pathname.startsWith("/Shows/")) return usual(request, response, url);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ Items: url.pathname.endsWith("/Episodes") ? [special, first] : [] }));
  });
  assert.deepEqual((await readTitle({ ...o, itemId: seriesId })).next, { id: "8".repeat(32), title: "The start", season: 1, episode: 1, fromMinutes: 0 });
});

test("seasons are capped and an episode without a season goes under Specials", () => {
  const many = { Items: Array.from({ length: 100 }, (_, i) => ({ ...episode, Id: `${String(i).padStart(2, "0")}${"a".repeat(30)}`, IndexNumber: i })) };
  assert.equal(seasonsOf(many, null)[0].episodes.length, 60);
  assert.equal(seasonsOf({ Items: [{ ...episode, ParentIndexNumber: undefined }] }, null)[0].name, "Specials");
});

test("search and browse ask for films and series by name, a page at a time, and refuse a library id that isn't Jellyfin's", async (t) => {
  const { o, asked } = await jellyfin(t);
  const found = await search({ ...o, query: "lantern" });
  assert.equal(found.items.length, 2);
  assert.equal(asked.at(-1)?.query.get("searchTerm"), "lantern");
  const page = await browse({ ...o, viewId, start: 48 });
  assert.deepEqual([page.start, page.total, asked.at(-1)?.query.get("StartIndex"), asked.at(-1)?.query.get("ParentId"), asked.at(-1)?.query.get("SortBy")], [48, 14, "48", viewId, "SortName"]);
  assert.match(await why(browse({ ...o, viewId: "x", start: 0 })), /isn't a library/);
});

test("a refused token says which setting to check, never the token, and an answer that isn't JSON is a plain why", async (t) => {
  const { o } = await jellyfin(t, (_request, response) => {
    response.writeHead(401);
    response.end();
  });
  assert.equal(await why(readSessions(o)), "Jellyfin refused the hub's user (401): check LIBRARY_JELLYFIN_TOKEN");
  assert.equal(libraryRefused(404), "Jellyfin has no such item for the hub's user");
  assert.match(await why(readSessions({ ...o, token: "bad token\"" })), /isn't a usable token/);
  assert.match(await why(readSessions({ ...o, user: "../x" })), /isn't a Jellyfin user id/);
});

test("the phone gets mp4 and webm files as they are, so it can seek, and anything else as an mp4 Jellyfin makes", () => {
  assert.deepEqual(streamPlan(filmId, "mp4"), { path: `/Videos/${filmId}/stream`, query: { static: "true" }, direct: true });
  assert.deepEqual(streamPlan(filmId, "mov,mp4,m4a"), { path: `/Videos/${filmId}/stream`, query: { static: "true" }, direct: true });
  const made = streamPlan(filmId, film.Container);
  assert.equal(made.direct, false);
  assert.equal(made.path, `/Videos/${filmId}/stream.mp4`);
  assert.deepEqual([made.query.videoCodec, made.query.audioCodec, made.query.container], ["h264", "aac", "mp4"]);
  assert.equal(streamPlan(filmId, null).direct, false);
});

test("the same read counts what isn't watched and the comedies and finds the longest film, and any of them that fails is left out, never the shelves", async (t) => {
  const { asked, o } = await jellyfin(t);
  const read = await readShelves({ ...o, genres: [] });
  assert.deepEqual([read.unwatched, read.funny, read.longest], [188, 21, { id: filmId, title: "The Glass Orchard", minutes: 120 }]);
  assert.equal(asked.find((one) => one.query.get("Filters") === "IsUnplayed")?.query.get("IncludeItemTypes"), "Movie,Series");
  const routes = jellyfinRoutes();
  const broken = await jellyfin(t, (request, response, url) => {
    if (url.searchParams.get("Filters") === "IsUnplayed" || url.searchParams.get("Genres") === "Comedy" || url.searchParams.get("SortBy") === "Runtime,SortName") {
      response.writeHead(500);
      response.end();
      return;
    }
    return routes(request, response, url);
  });
  const without = await readShelves({ ...broken.o, genres: [] });
  assert.deepEqual([without.unwatched, without.funny, without.longest, without.counts.films], [null, null, null, 312]);
  assert.equal(longestOf({ Items: [] }), null);
  assert.equal(longestOf({ Items: [{ ...film, RunTimeTicks: undefined }] }), null);
});

test("a pick by genre is shuffled, and a surprise is one thing he hasn't watched", async (t) => {
  const { o, asked } = await jellyfin(t);
  assert.equal((await pick({ ...o, genre: "Comedy", surprise: false })).items.length, 2);
  assert.deepEqual(["Genres", "SortBy", "Filters", "Limit"].map((name) => asked[0].query.get(name)), ["Comedy", "Random", null, "24"]);
  assert.equal((await pick({ ...o, genre: null, surprise: true })).items.length, 1);
  assert.deepEqual(["Genres", "SortBy", "Filters", "Limit"].map((name) => asked[1].query.get(name)), [null, "Random", "IsUnplayed", "1"]);
});

test("when something was last watched is a real date or nothing", () => {
  const last = (LastPlayedDate: unknown) => itemOf({ ...film, UserData: { LastPlayedDate } })?.lastPlayed;
  assert.equal(last("2026-11-29T21:10:00.0000000Z"), "2026-11-29T21:10:00.000Z");
  for (const bad of [undefined, 5, "yesterday", "0001-01-01T00:00:00Z", "2026-99-99T00:00:00Z"]) assert.equal(last(bad), null, String(bad));
});
