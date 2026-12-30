import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { createPosterCache } from "../mediapage/posters.js";
import { SourceFailed } from "../mediapage/ask.js";
import { RangeRefused, type Library } from "./library.js";
import { badPick, badPlay, badQuery, libraryOff, libraryRoutes, noItem, noPoster, phoneOff, playOff, privateNow, readPlay, readQuery, readShow, streamSecurity, wallOff, youtubeOff, type LibraryRouteOptions } from "./routes.js";
import type { LibraryShelves, LibraryTitle, PlayOutcome } from "./types.js";

const itemId = "aaaaaaaabbbbccccddddeeeeeeeeeeee";
const sessionId = "5e55105e55105e55105e55105e551050";
const shelves: LibraryShelves = { kind: "library", source: { state: "ok", why: null }, counts: { films: 1, shows: 0 }, unwatched: null, funny: null, longest: null, shelves: [], libraries: [], sessions: [], playOn: true, phoneOn: true, youtube: { state: "off", why: null } };
const title: LibraryTitle = { kind: "title", id: itemId, title: "The Glass Orchard", type: "film", year: 2024, overview: null, genres: [], poster: null, minutes: 120, progress: null, played: false, seasons: [], next: null, sessions: [], playOn: true, phoneOn: true };

function standLibrary(parts: Partial<Library> = {}) {
  const asked: { what: string; with: unknown }[] = [];
  const library: Library = {
    shelves: async (guest) => (asked.push({ what: "shelves", with: guest }), shelves),
    search: async (query) => (asked.push({ what: "search", with: query }), { items: [], dropped: 0 }),
    pick: async (wanted) => (asked.push({ what: "pick", with: wanted }), { items: [], dropped: 0 }),
    browse: async (viewId, start) => (asked.push({ what: "browse", with: [viewId, start] }), { items: [], total: 0, start }),
    title: async (id, guest) => (asked.push({ what: "title", with: [id, guest] }), title),
    sessions: async () => [],
    play: async (id, session, fromStart): Promise<PlayOutcome> => (asked.push({ what: "play", with: [id, session, fromStart] }), { ok: true, state: "playing", device: "Projector" }),
    poster: async (id) => (asked.push({ what: "poster", with: id }), { type: "image/jpeg", body: new Uint8Array([1, 2, 3]) }),
    youtube: async () => ({ source: { state: "ok", why: null }, channels: [], subscriptions: { state: "off", why: null, channels: 0, at: null }, searchesLeft: 50 }),
    youtubeSearch: async (query) => (asked.push({ what: "youtubeSearch", with: query }), { videos: [], searchesLeft: 49 }),
    stream: async (id, range) => (asked.push({ what: "stream", with: [id, range] }), { status: 206, type: "video/mp4", length: "3", range: "bytes 0-2/10", body: new Response("abc").body as ReadableStream<Uint8Array>, direct: true }),
    show: (id) => void asked.push({ what: "show", with: id }),
    shown: () => null,
    hold: () => null,
    posters: createPosterCache(() => null),
    ...parts,
  };
  return { library, asked };
}

async function appWith(options: Partial<LibraryRouteOptions> & { library?: Library }, lines?: string[]) {
  const app = Fastify(lines === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void lines.push(line) } } });
  app.register(libraryRoutes, { prefix: "/library", play: false, phone: false, youtube: false, ...options });
  await app.ready();
  return app;
}

test("with LIBRARY off every library route is a 404 saying how to switch it on", async () => {
  const app = await appWith({ library: undefined, play: true, phone: true, youtube: true, openWall: () => "opened" });
  for (const [method, url] of [["GET", "/library"], ["GET", "/library/search?q=x"], ["GET", `/library/titles/${itemId}`], ["GET", `/library/browse/${itemId}`], ["GET", "/library/sessions"], ["POST", "/library/play"], ["GET", `/library/stream/${itemId}`], ["GET", "/library/youtube"], ["GET", "/library/youtube/search?q=x"], ["POST", "/library/show"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "POST" ? { itemId, sessionId } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, libraryOff], url);
  }
  assert.equal((await app.inject({ method: "GET", url: `/library/poster/jellyfin-item-${itemId}` })).statusCode, 404);
});

test("playing, the phone's video, YouTube and the wall each stay 404s until their own switch is on", async () => {
  const { library, asked } = standLibrary();
  const app = await appWith({ library });
  assert.deepEqual((await app.inject({ method: "POST", url: "/library/play", payload: { itemId, sessionId } })).json(), playOff);
  assert.deepEqual((await app.inject({ method: "GET", url: `/library/stream/${itemId}` })).json(), phoneOff);
  assert.deepEqual((await app.inject({ method: "GET", url: "/library/youtube" })).json(), youtubeOff);
  assert.deepEqual((await app.inject({ method: "GET", url: "/library/youtube/search?q=x" })).json(), youtubeOff);
  assert.deepEqual((await app.inject({ method: "POST", url: "/library/show", payload: { itemId } })).json(), wallOff);
  assert.equal((await app.inject({ method: "GET", url: `/library/poster/youtube-video-abcdefghijk` })).statusCode, 404, "YouTube's pictures too");
  assert.deepEqual(asked.filter((one) => one.what !== "shelves"), []);
  assert.equal((await app.inject({ method: "GET", url: "/library" })).statusCode, 200);
});

test("play takes only an item id and an open app's id, sends what the library answers, and logs ids and states only", async () => {
  const { library, asked } = standLibrary();
  const lines: string[] = [];
  const app = await appWith({ library, play: true }, lines);
  const reply = await app.inject({ method: "POST", url: "/library/play", payload: { itemId, sessionId, fromStart: true } });
  assert.deepEqual([reply.statusCode, reply.json()], [200, { ok: true, state: "playing", device: "Projector" }]);
  assert.deepEqual(asked.at(-1), { what: "play", with: [itemId, sessionId, true] });
  for (const payload of [{}, { itemId }, { itemId, sessionId, extra: 1 }, { itemId: "x", sessionId }, { itemId, sessionId: "a b" }, { itemId, sessionId, fromStart: "yes" }]) {
    const bad = await app.inject({ method: "POST", url: "/library/play", payload });
    assert.deepEqual([bad.statusCode, bad.json()], [400, badPlay], JSON.stringify(payload));
  }
  const logged = lines.map((line) => JSON.parse(line)).find((line) => line.library?.state === "playing");
  assert.deepEqual(logged.library, { item: itemId, session: sessionId.slice(0, 8), ok: true, state: "playing" });
  assert.ok(!lines.join("").includes("Projector"), "a device's name never goes in the log");
});

test("an app that didn't start is a 502 with the plain why; one that can't take it, or has gone, is a 409", async () => {
  for (const [state, code] of [["no answer", 502], ["refused", 409], ["not ready", 409], ["failed", 502]] as const) {
    const { library } = standLibrary({ play: async () => ({ ok: false, state, device: null, why: "it was asked but didn't start" }) });
    const reply = await (await appWith({ library, play: true })).inject({ method: "POST", url: "/library/play", payload: { itemId, sessionId } });
    assert.deepEqual([reply.statusCode, reply.json().state, reply.json().error], [code, state, "it was asked but didn't start"], state);
  }
});

test("search, titles and browsing check what they're given before asking Jellyfin", async () => {
  const { library, asked } = standLibrary();
  const app = await appWith({ library });
  assert.equal((await app.inject({ method: "GET", url: "/library/search?q=%20lanterns%0A%20" })).statusCode, 200);
  assert.deepEqual(asked.at(-1), { what: "search", with: "lanterns" });
  for (const url of ["/library/search", "/library/search?q=", `/library/search?q=${"x".repeat(101)}`]) assert.deepEqual((await app.inject({ method: "GET", url })).json(), badQuery, url);
  assert.deepEqual((await app.inject({ method: "GET", url: "/library/titles/../../x" })).statusCode, 404);
  assert.deepEqual((await app.inject({ method: "GET", url: "/library/titles/xyz" })).json(), noItem);
  assert.deepEqual((await app.inject({ method: "GET", url: `/library/browse/${itemId}?start=-1` })).json(), noItem);
  assert.equal((await app.inject({ method: "GET", url: `/library/browse/${itemId}?start=48` })).statusCode, 200);
  assert.deepEqual(asked.at(-1), { what: "browse", with: [itemId, 48] });
  assert.equal(readQuery("a\u202eb"), "a b");
  assert.equal(readPlay({ itemId, sessionId })?.fromStart, false);
  assert.deepEqual(readShow({ itemId, by: "jarvis" }), { itemId, by: "jarvis" });
  assert.equal(readShow({ itemId, by: "wand" }), null);
});

test("posters are served only for the hub's own ids, never sniffed or scripted", async () => {
  const { library, asked } = standLibrary();
  const app = await appWith({ library, youtube: true });
  const reply = await app.inject({ method: "GET", url: `/library/poster/jellyfin-item-${itemId}` });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["content-type"], "image/jpeg");
  assert.equal(reply.headers["content-security-policy"], "default-src 'none'; sandbox");
  assert.equal(reply.headers["x-content-type-options"], "nosniff");
  assert.equal((await app.inject({ method: "GET", url: "/library/poster/youtube-video-abcdefghijk" })).statusCode, 200);
  for (const bad of ["jellyfin-item-x", "sonarr-series-1", "youtube-video-short", "..%2F..%2Fetc"]) assert.deepEqual((await app.inject({ method: "GET", url: `/library/poster/${bad}` })).json(), noPoster, bad);
  assert.equal(asked.filter((one) => one.what === "poster").length, 2);
});

test("the phone's video passes the Range on, sends the part with its own headers, and can't be sniffed or kept", async () => {
  const { library, asked } = standLibrary();
  const app = await appWith({ library, phone: true });
  const reply = await app.inject({ method: "GET", url: `/library/stream/${itemId}`, headers: { range: "bytes=0-2" } });
  assert.equal(reply.statusCode, 206);
  assert.equal(reply.body, "abc");
  for (const [name, value] of Object.entries(streamSecurity)) assert.equal(reply.headers[name], value, name);
  assert.deepEqual([reply.headers["content-type"], reply.headers["content-range"], reply.headers["accept-ranges"]], ["video/mp4", "bytes 0-2/10", "bytes"]);
  assert.deepEqual(asked.at(-1), { what: "stream", with: [itemId, "bytes=0-2"] });
  await app.inject({ method: "GET", url: `/library/stream/${itemId}`, headers: { range: "bytes=0-1,4-5" } });
  assert.deepEqual(asked.at(-1), { what: "stream", with: [itemId, null] }, "an odd Range is dropped");
});

test("a Range Jellyfin can't serve is passed back to the phone as a 416 with the video's length", async () => {
  const { library } = standLibrary({ stream: async () => Promise.reject(new RangeRefused("bytes */100")) });
  const app = await appWith({ library, phone: true });
  const reply = await app.inject({ method: "GET", url: `/library/stream/${itemId}`, headers: { range: "bytes=200-" } });
  assert.deepEqual([reply.statusCode, reply.headers["content-range"], reply.json()], [416, "bytes */100", { error: "Jellyfin can't send that part of the video" }]);
  for (const [name, value] of Object.entries(streamSecurity)) assert.equal(reply.headers[name], value, name);
  const bare = await (await appWith({ library: standLibrary({ stream: async () => Promise.reject(new RangeRefused(null)) }).library, phone: true })).inject({ method: "GET", url: `/library/stream/${itemId}` });
  assert.deepEqual([bare.statusCode, bare.headers["content-range"]], [416, undefined]);
});

test("show puts a real title on the wall through the wall's own page, and is refused while the library is private in guest mode", async () => {
  const opened: string[] = [];
  const { library, asked } = standLibrary();
  const app = await appWith({ library, openWall: (by) => (opened.push(by), "opened") });
  const reply = await app.inject({ method: "POST", url: "/library/show", payload: { itemId, by: "jarvis" } });
  assert.deepEqual([reply.statusCode, reply.json()], [200, { shown: itemId, seconds: 120 }]);
  assert.deepEqual(opened, ["jarvis"]);
  assert.deepEqual(asked.filter((one) => one.what === "show"), [{ what: "show", with: itemId }]);
  const guarded = await appWith({ library, openWall: () => "private" });
  assert.deepEqual((await guarded.inject({ method: "POST", url: "/library/show", payload: { itemId } })).json(), privateNow);
  assert.equal((await app.inject({ method: "POST", url: "/library/show", payload: { itemId: "x" } })).statusCode, 400);
});

test("with guests here the phone's shelves are the guests' ones and its YouTube is the chosen channels only, as on the wall", async () => {
  let guests = false;
  const channel = (from: "chosen" | "subscribed") => ({ id: from, name: from, from, videos: [] });
  const { library, asked } = standLibrary({ youtube: async () => ({ source: { state: "ok", why: null }, channels: [channel("chosen"), channel("subscribed")], subscriptions: { state: "ok", why: null, channels: 1, at: null }, searchesLeft: 50 }) } as Partial<Library>);
  const app = await appWith({ library, youtube: true, guest: () => guests });
  const read = async (url: string) => (await app.inject({ method: "GET", url })).json();
  assert.deepEqual([(await read("/library")).guest, (await read("/library/youtube")).channels.length], [undefined, 2]);
  guests = true;
  assert.equal((await read("/library")).guest, true);
  const youtube = await read("/library/youtube");
  assert.deepEqual([youtube.guest, youtube.channels.map((one: { from: string }) => one.from), youtube.subscriptions.state], [true, ["chosen"], "off"]);
  assert.deepEqual(asked.map((one) => one.with), [false, true], "the shelves are asked for as a guest's");
});

test("with guests here a title doesn't say which episodes have been watched, and still says what Play would start", async () => {
  const episode = (id: string, played: boolean, progress: number | null) => ({ id: id.repeat(32), title: "Harbour Light", season: 1, episode: 1, minutes: 24, progress, played });
  const next = { id: "b".repeat(32), title: "The Far Lamp", season: 1, episode: 2, fromMinutes: 6 };
  const series = { ...title, type: "series", played: true, progress: 0.4, next, seasons: [{ number: 1, name: "Season 1", episodes: [episode("a", true, null), episode("b", false, 0.25)] }] } as unknown as LibraryTitle;
  let guests = false;
  const { library } = standLibrary({ title: async () => series });
  const app = await appWith({ library, guest: () => guests });
  const read = async () => (await app.inject({ method: "GET", url: `/library/titles/${itemId}` })).json();
  assert.deepEqual(await read(), JSON.parse(JSON.stringify(series)));
  guests = true;
  const seen = await read();
  assert.deepEqual([seen.played, seen.progress, seen.seasons[0].episodes.map((one: { played: boolean; progress: number | null }) => [one.played, one.progress]), seen.next], [false, null, [[false, null], [false, null]], next]);
});

test("the hub itself tells the library when guests are here", async () => {
  const env = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", LOCKDOWN: "on", PRIVACY: "on", PRIVACY_FORGET: "on", LIBRARY: "on", LIBRARY_JELLYFIN_USER: "0123456789abcdef0123456789abcdef", LIBRARY_JELLYFIN_TOKEN: "0123456789abcdef0123456789abcdef" };
  const config = readConfig(env);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const { library, asked } = standLibrary();
  const app = await buildApp({ logger: false, config, modes, library });
  const read = async () => (await app.inject({ method: "GET", url: "/library", headers: { authorization: `Bearer ${env.API_TOKEN}` } })).json();
  assert.equal((await read()).guest, undefined);
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.equal((await read()).guest, true);
  assert.deepEqual(asked.filter((one) => one.what === "shelves").map((one) => one.with), [false, true]);
  await app.close();
});

test("what Phil or Jarvis searches for never reaches the API's log, in the library or on YouTube", async () => {
  const { library } = standLibrary();
  const lines: string[] = [];
  const app = await appWith({ library, youtube: true }, lines);
  assert.equal((await app.inject({ method: "GET", url: "/library/search?q=private%20film%20words" })).statusCode, 200);
  await app.inject({ method: "GET", url: "/library/youtube/search?q=private%20video%20words" });
  await app.inject({ method: "GET", url: "/library/sessions" });
  assert.ok(lines.some((line) => line.includes("/library/sessions")), "other library routes still log as usual");
  assert.ok(lines.some((line) => line.includes('"found"') && line.includes("searched the library")), "the search's counts are still logged");
  assert.ok(!/private|words/.test(lines.join("")), "the words aren't logged");
  const failing = standLibrary({ youtubeSearch: async () => {
    throw new Error("boom");
  } }).library;
  const quiet: string[] = [];
  const reply = await (await appWith({ library: failing, youtube: true }, quiet)).inject({ method: "GET", url: "/library/youtube/search?q=private%20video%20words" });
  assert.equal(reply.statusCode >= 500, true);
  assert.ok(!/private|words/.test(quiet.join("")), "not even when YouTube's search throws");
});

test("YouTube's search is capped, and says so with a 429", async () => {
  const { library } = standLibrary({ youtubeSearch: async () => ({ why: "the hub's 50 YouTube searches for today are used up", searchesLeft: 0 }) });
  const reply = await (await appWith({ library, youtube: true })).inject({ method: "GET", url: "/library/youtube/search?q=dinosaurs" });
  assert.deepEqual([reply.statusCode, reply.json()], [429, { error: "the hub's 50 YouTube searches for today are used up", searchesLeft: 0 }]);
});

test("a genre or a surprise goes to the reader's pick, never with a search, and an odd one is refused before anything is asked", async () => {
  const lines: string[] = [];
  const { library, asked } = standLibrary();
  const app = await appWith({ library }, lines);
  const answers: [string, unknown][] = [["genre=Comedy", { genre: "Comedy", surprise: false }], ["surprise=yes", { genre: null, surprise: true }], ["genre=Science%20Fiction&surprise=yes", { genre: "Science Fiction", surprise: true }], ["genre=Comedy&surprise=no", { genre: "Comedy", surprise: false }]];
  for (const [query, wanted] of answers) {
    assert.deepEqual((await app.inject({ method: "GET", url: `/library/search?${query}` })).json(), { items: [] });
    assert.deepEqual(asked.at(-1), { what: "pick", with: wanted }, query);
  }
  const before = asked.length;
  for (const query of ["genre=x", "genre=%3Cb%3E", "genre=a%7Cb", "surprise=1", "surprise=no", "q=lamp&genre=Comedy", "q=lamp&surprise=yes", `genre=${"x".repeat(31)}`, "genre=Comedy&genre=Drama"]) {
    const reply = await app.inject({ method: "GET", url: `/library/search?${query}` });
    assert.deepEqual([reply.statusCode, reply.json()], [400, badPick], query);
  }
  assert.equal(asked.length, before);
  assert.ok(!lines.join("").includes("Comedy"));
  const failing = standLibrary({ pick: async () => { throw new SourceFailed("couldn't reach Jellyfin"); } }).library;
  const reply = await (await appWith({ library: failing })).inject({ method: "GET", url: "/library/search?surprise=yes" });
  assert.deepEqual([reply.statusCode, reply.json()], [502, { error: "couldn't reach Jellyfin" }]);
});

test("with guests here a search, a pick and a whole library don't say what's been watched", async () => {
  const item = { id: itemId, title: "The Glass Orchard", kind: "film", series: null, season: null, episode: null, year: 2024, poster: null, progress: 0.5, minutesLeft: 60, played: true, seriesId: null, lastPlayed: "2026-01-01T00:00:00Z", minutes: 120 } as const;
  let guests = false;
  const { library } = standLibrary({ search: async () => ({ items: [item], dropped: 0 }), pick: async () => ({ items: [item], dropped: 0 }), browse: async (_id, start) => ({ items: [item], total: 1, start }) });
  const app = await appWith({ library, guest: () => guests });
  const read = async (url: string) => (await app.inject({ method: "GET", url: `/library/${url}` })).json();
  const asks = ["search?q=glass", "search?surprise=yes", `browse/${itemId}`];
  for (const url of asks) assert.deepEqual((await read(url)).items, [item], url);
  guests = true;
  for (const url of asks) assert.deepEqual((await read(url)).items, [{ ...item, progress: null, minutesLeft: null, played: false, lastPlayed: null }], url);
  assert.equal((await read(`browse/${itemId}`)).total, 1);
});
