import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { adminRefused, policyUnknown } from "./jellyfin.js";
import { confirmTries, createLibrary, guestShelves, londonDay, RangeRefused, readRange, searchesADay, shelvesKeptMs, shownKeptMs } from "./library.js";
import { libraryWallPage } from "./page.js";
import type { LibrarySettings } from "./settings.js";
import { episodeId, filmId, jellyfinRoutes, json, phoneSession, projectorSession, seriesId, standIn, standToken, standUser, viewId, type Handler } from "./stand-in.js";

const youtubeKey = `AIza${"a".repeat(35)}`;

async function libraryWith(t: TestContext, more: Partial<LibrarySettings> = {}, handler?: Handler, state = { playing: null as string | null, obey: true }) {
  const stand = await standIn(handler ?? jellyfinRoutes(state));
  t.after(stand.close);
  const clock = { at: Date.parse("2026-11-30T20:00:00Z") };
  const waits: number[] = [];
  const lines: { facts: Record<string, unknown>; line: string }[] = [];
  const settings: LibrarySettings = { on: true, url: stand.url, user: standUser, token: standToken, genres: [], play: true, phone: true, youtube: null, ...more };
  const library = createLibrary(settings, { now: () => clock.at, wait: async (ms) => void waits.push(ms), log: (facts, line) => void lines.push({ facts, line }) });
  return { library, stand, clock, waits, lines, state };
}

test("the shelves are read once a minute for every screen, and the log holds counts only, never a title", async (t) => {
  const { library, stand, clock, lines } = await libraryWith(t);
  const first = await library.shelves(false);
  assert.equal(first.source.state, "ok");
  assert.deepEqual([first.playOn, first.phoneOn, first.youtube.state], [true, true, "off"]);
  assert.equal(first.sessions.length, 2);
  const asks = stand.asked.length;
  await library.shelves(false);
  clock.at += shelvesKeptMs - 1;
  await library.shelves(true);
  assert.equal(stand.asked.length, asks, "kept for a minute, guest or not");
  clock.at += 1;
  await library.shelves(false);
  assert.ok(stand.asked.length > asks);
  for (const { facts } of lines) assert.ok(Object.values(facts).every((value) => typeof value === "number" || typeof value === "boolean" || value === null), JSON.stringify(facts));
  assert.ok(!JSON.stringify(lines).includes("Lanterns"));
});

test("in guest mode the wall leaves out what's been watched and the open apps, and keeps the rest", async (t) => {
  const { library } = await libraryWith(t);
  const page = await library.shelves(true);
  assert.ok(!page.shelves.some((shelf) => shelf.kind === "continue" || shelf.kind === "again"));
  assert.ok(page.shelves.some((shelf) => shelf.kind === "newest"));
  assert.deepEqual(page.sessions, []);
  assert.deepEqual(guestShelves({ ...page, shelves: [{ id: "continue", name: "c", kind: "continue", total: null, items: [] }] }).shelves, []);
  assert.equal((await library.shelves(false)).unwatched, 188);
  assert.equal(page.unwatched, null, "guests never learn how much he's watched");
  assert.ok(page.shelves.length > 0 && page.shelves.every((shelf) => shelf.items.every((item) => item.lastPlayed === null)), "nor when he watched something");
  const title = await library.title(seriesId, true);
  assert.deepEqual(title.sessions, [], "nor on a title page");
});

test("play picks the episode to carry on with, sends it, then checks that the app really started it", async (t) => {
  const { library, stand, waits } = await libraryWith(t);
  const outcome = await library.play(seriesId, projectorSession, false);
  assert.deepEqual(outcome, { ok: true, state: "playing", device: "Projector" });
  const sent = stand.asked.find((one) => one.method === "POST");
  assert.equal(sent?.query.get("itemIds"), episodeId);
  assert.equal(sent?.query.get("startPositionTicks"), String(6 * 600_000_000));
  assert.deepEqual(waits, [3_000]);
  await library.play(filmId, projectorSession, true);
  assert.equal(stand.asked.filter((one) => one.method === "POST")[1].query.has("startPositionTicks"), false, "from the start");
});

test("an app that takes the command but doesn't start is shown as ignoring remote play for an hour", async (t) => {
  const { library, waits, clock } = await libraryWith(t, {}, undefined, { playing: null, obey: false });
  const outcome = await library.play(filmId, projectorSession, false);
  assert.deepEqual([outcome.ok, outcome.state], [false, "no answer"]);
  assert.equal(waits.length, confirmTries);
  assert.equal((await library.sessions()).find((one) => one.id === projectorSession)?.ignoredLately, true);
  assert.equal((await library.shelves(false)).sessions[0].ignoredLately, true, "the shelves are read again so they show it");
  clock.at += 60 * 60_000;
  assert.equal((await library.sessions()).find((one) => one.id === projectorSession)?.ignoredLately, false);
});

test("an app that doesn't take remote control, or isn't open, is never sent anything", async (t) => {
  const { library, stand } = await libraryWith(t);
  assert.deepEqual(await library.play(filmId, phoneSession, false), { ok: false, state: "refused", device: "Phone", why: "that Jellyfin app doesn't take remote play" });
  assert.deepEqual(await library.play(filmId, "ffffffffffffffff", false), { ok: false, state: "not ready", device: null, why: "that Jellyfin app isn't open any more" });
  assert.ok(!stand.asked.some((one) => one.method === "POST"));
});

test("YouTube's searches are capped at 50 a London day, counted before asking", async (t) => {
  let asked = 0;
  const fetcher = (async () => (asked += 1, new Response(JSON.stringify({ items: [] }), { headers: { "content-type": "application/json" } }))) as unknown as typeof fetch;
  const clock = { at: Date.parse("2026-11-30T20:00:00Z") };
  const library = createLibrary({ on: true, url: "http://127.0.0.1:9", user: standUser, token: standToken, genres: [], play: false, phone: false, youtube: { key: youtubeKey, channels: [`UC${"a".repeat(22)}`], subscriptions: false } }, { fetcher, now: () => clock.at });
  for (let i = 0; i < searchesADay; i += 1) assert.ok(!("why" in (await library.youtubeSearch("dinosaurs"))));
  const refused = await library.youtubeSearch("dinosaurs");
  assert.deepEqual(refused, { why: "the hub's 50 YouTube searches for today are used up", searchesLeft: 0 });
  assert.equal(asked, searchesADay);
  clock.at = Date.parse("2026-12-01T00:00:01Z");
  assert.equal(londonDay(clock.at), "2026-12-01");
  assert.ok(!("why" in (await library.youtubeSearch("dinosaurs"))), "a new London day starts again");
});

test("a title put on the wall is shown for two minutes, then the wall goes back to the shelves", async (t) => {
  const { library, clock } = await libraryWith(t);
  assert.equal((await libraryWallPage(library, false)).look, "shelves");
  library.show(seriesId);
  const page = await libraryWallPage(library, false);
  assert.equal(page.look, "title");
  assert.equal(page.look === "title" ? page.counts.films : null, 312);
  clock.at += shownKeptMs;
  assert.equal(library.shown(), null);
  assert.equal((await libraryWallPage(library, false)).look, "shelves");
});

test("with guests here no shelf and no title on the wall says what's been watched or how far, and he still sees it himself", async (t) => {
  const { library } = await libraryWith(t);
  const marks = async (guest: boolean) => (await library.shelves(guest)).shelves.flatMap((shelf) => shelf.items.map((item) => [item.played, item.progress, item.minutesLeft]));
  assert.ok((await marks(false)).some(([, progress, left]) => progress !== null && left !== null));
  assert.ok((await marks(true)).length > 0 && (await marks(true)).every(([played, progress, left]) => played === false && progress === null && left === null));
  library.show(seriesId);
  const his = await libraryWallPage(library, false);
  assert.ok(his.look === "title" && his.title.seasons.some((season) => season.episodes.some((one) => one.played)));
  const theirs = await libraryWallPage(library, true);
  assert.ok(theirs.look === "title" && his.look === "title");
  assert.ok(theirs.title.seasons.length === his.title.seasons.length && theirs.title.seasons.every((season) => season.episodes.every((one) => !one.played && one.progress === null)));
  assert.deepEqual([theirs.title.played, theirs.title.progress, theirs.title.next], [false, null, his.title.next], "what Play would start stays");
});

test("a title that's held with its page stays past its two minutes, the newest one put up is the one held, and it goes once nothing holds it", async (t) => {
  const { library, clock } = await libraryWith(t);
  assert.equal(library.hold(), null, "nothing up, nothing to hold");
  library.show(seriesId);
  const again = library.hold();
  assert.ok(again !== null);
  clock.at += shownKeptMs * 10;
  again();
  assert.equal(library.shown(), seriesId);
  library.show("another");
  again();
  clock.at += shownKeptMs - 1;
  again();
  clock.at += shownKeptMs - 1;
  assert.equal(library.shown(), "another");
  clock.at += 1;
  assert.equal(library.shown(), null);
});

test("a Range header passes on only in its plain bytes form", () => {
  assert.equal(readRange("bytes=0-"), "bytes=0-");
  assert.equal(readRange("bytes=100-200"), "bytes=100-200");
  for (const bad of ["bytes=-", "bytes=0-1,5-6", "items=0-1", "bytes=0-\r\nx: y", 5, undefined]) assert.equal(readRange(bad), null, String(bad));
});

test("the phone's video comes through the hub with the token in the header, a Range only for a file as it is, and only a video type", async (t) => {
  const handler: Handler = (request, response, url) => {
    if (url.pathname.startsWith("/Videos/")) {
      response.writeHead(206, { "content-type": "video/mp4", "content-length": "4", "content-range": "bytes 0-3/100" });
      response.end("abcd");
      return;
    }
    return jellyfinRoutes()(request, response, url);
  };
  const { library, stand } = await libraryWith(t, {}, handler);
  const stream = await library.stream(episodeId, "bytes=0-3", new AbortController().signal);
  assert.deepEqual([stream.status, stream.type, stream.length, stream.range, stream.direct], [206, "video/mp4", "4", "bytes 0-3/100", true]);
  assert.equal(Buffer.from(await new Response(stream.body).arrayBuffer()).toString(), "abcd");
  const video = stand.asked.find((one) => one.path.startsWith("/Videos/"));
  assert.deepEqual([video?.authorization, video?.range, video?.query.get("userId"), video?.query.get("static")], [`MediaBrowser Token="${standToken}"`, "bytes=0-3", standUser, "true"]);
  await library.stream(filmId, "bytes=0-3", new AbortController().signal);
  const made = stand.asked.filter((one) => one.path.startsWith("/Videos/"))[1];
  assert.equal(made.range, undefined, "a made mp4 can't be cut by range");
  await assert.rejects(library.stream(seriesId, null, new AbortController().signal), /isn't a film or an episode/);
});

test("a stream answered with anything but a video is refused", async (t) => {
  const handler: Handler = (request, response, url) => {
    if (url.pathname.startsWith("/Videos/")) {
      response.writeHead(200, { "content-type": "text/html" });
      response.end("<script>");
      return;
    }
    return jellyfinRoutes()(request, response, url);
  };
  const { library } = await libraryWith(t, {}, handler);
  await assert.rejects(library.stream(episodeId, null, new AbortController().signal), /wasn't a video/);
});

test("on the first read the hub checks its Jellyfin user once, and refuses in plain words while it's an administrator", async (t) => {
  const state = { playing: null as string | null, obey: true, admin: true };
  const { library, stand, clock } = await libraryWith(t, {}, undefined, state);
  const page = await library.shelves(false);
  assert.deepEqual([page.source.state, page.source.why, page.shelves.length, page.sessions.length], ["failed", adminRefused, 0, 0]);
  await assert.rejects(library.search("lamp"), { message: adminRefused });
  await assert.rejects(library.stream(episodeId, null, new AbortController().signal), { message: adminRefused });
  await assert.rejects(library.title(filmId, false), { message: adminRefused });
  assert.equal(await library.poster(`jellyfin-item-${filmId}`), null);
  assert.deepEqual([...new Set(stand.asked.map((one) => one.path))], ["/Users/Me"], "nothing else is asked of Jellyfin while it's an administrator");
  state.admin = false;
  clock.at += shelvesKeptMs;
  assert.equal((await library.shelves(false)).source.state, "ok");
  await library.search("lamp");
  await library.browse(viewId, 0);
  assert.equal(stand.asked.filter((one) => one.path === "/Users/Me").length, 6, "checked again only until it passes");
  assert.match(adminRefused, /administrator/);
});

test("a Jellyfin user whose rights can't be read is refused too", async (t) => {
  const handler: Handler = (request, response, url) => {
    if (url.pathname === "/Users/Me") return json(response, { Name: "home-hub", Id: standUser });
    return jellyfinRoutes()(request, response, url);
  };
  const { library } = await libraryWith(t, {}, handler);
  assert.equal((await library.shelves(false)).source.why, policyUnknown);
});

test("a Range Jellyfin can't serve comes back as a 416 with the video's length", async (t) => {
  const handler: Handler = (request, response, url) => {
    if (url.pathname.startsWith("/Videos/")) {
      response.writeHead(416, { "content-range": "bytes */100" });
      response.end();
      return;
    }
    return jellyfinRoutes()(request, response, url);
  };
  const { library } = await libraryWith(t, {}, handler);
  const error = await library.stream(episodeId, "bytes=200-", new AbortController().signal).then(() => null, (failed: unknown) => failed);
  assert.ok(error instanceof RangeRefused);
  assert.equal(error.range, "bytes */100");
});
