import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createGoogleAuth } from "../google/auth.js";
import type { GoogleSettings } from "../google/settings.js";
import { featuresShown } from "../system/shown.js";
import type { Library } from "./library.js";
import { readChannels, readGenres } from "./settings.js";

const wallToken = "test-wall-token-0123456789abcdef0123";
const apiToken = "test-token-0123456789abcdef0123456789";
const env = { API_TOKEN: apiToken, QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };
const user = "0123456789abcdef0123456789abcdef";
const token = "abcdef0123456789abcdef0123456789";
const on = { ...base, LIBRARY_JELLYFIN_USER: user, LIBRARY_JELLYFIN_TOKEN: token };
const youtubeKey = `AIza${"a".repeat(35)}`;
const channel = `UC${"b".repeat(22)}`;

function refused(more: Record<string, string>, message: RegExp) {
  assert.throws(() => readConfig({ ...base, ...more }), message, JSON.stringify(more));
}

test("without the hub's own Jellyfin user nothing about the library is in the config, and the wall's and phone's lists don't change", () => {
  const config = readConfig(base);
  assert.equal("library" in config, false);
  assert.equal("library" in config.wall, false);
  const shown = featuresShown(config, false);
  for (const key of ["library", "libraryPlay", "libraryPhone", "libraryYoutube", "libraryWall"]) assert.equal(key in shown, false, key);
});

test("The library is there with the hub's own Jellyfin user and token, and each part has its own switch that needs them", () => {
  const config = readConfig(on);
  assert.deepEqual(config.library, { on: true, url: "http://jellyfin:8096", user, token, genres: [], play: false, phone: false, youtube: null });
  for (const half of [{ LIBRARY: "on" }, { LIBRARY_JELLYFIN_USER: user }, { LIBRARY_JELLYFIN_TOKEN: token }]) assert.equal("library" in readConfig({ ...base, ...half }), false, "half of the pair is off, and never stops a start");
  assert.deepEqual(readConfig({ ...on, LIBRARY: "off" }).library, config.library);
  for (const name of ["LIBRARY_PLAY", "LIBRARY_PHONE", "LIBRARY_YOUTUBE"]) refused({ [name]: "on" }, new RegExp(`${name} \\(on needs LIBRARY_JELLYFIN_USER and LIBRARY_JELLYFIN_TOKEN set too\\)`));
  for (const name of ["LIBRARY_PLAY", "LIBRARY_PHONE"]) assert.deepEqual(readConfig({ ...base, LIBRARY_JELLYFIN_USER: user, [name]: "on" }).leftOff, ["LIBRARY_JELLYFIN_TOKEN"], "half of the pair never stops a start, with a switch of the library's on or not");
  const all = readConfig({ ...on, LIBRARY_PLAY: "on", LIBRARY_PHONE: "on", LIBRARY_GENRES: "Fantasy,Anime", LIBRARY_YOUTUBE: "on", YOUTUBE_API_KEY: youtubeKey, LIBRARY_YOUTUBE_CHANNELS: channel });
  assert.deepEqual([all.library?.play, all.library?.phone, all.library?.genres, all.library?.youtube], [true, true, ["Fantasy", "Anime"], { key: youtubeKey, channels: [channel], subscriptions: false }]);
  assert.throws(() => readConfig({ ...on, LIBRARY_YOUTUBE: "on", YOUTUBE_API_KEY: "nope", LIBRARY_YOUTUBE_CHANNELS: channel }), /YOUTUBE_API_KEY \(the YouTube Data API key/);
  assert.throws(() => readConfig({ ...on, LIBRARY_YOUTUBE: "on", YOUTUBE_API_KEY: youtubeKey }), /Missing settings in api\/\.env: LIBRARY_YOUTUBE_CHANNELS/);
});

test("a line of the library's that can't be right leaves it off and is named, and never stops a start, with its own switches on or not", () => {
  for (const [name, value] of [["LIBRARY_JELLYFIN_USER", "admin"], ["LIBRARY_JELLYFIN_TOKEN", "short"], ["LIBRARY_JELLYFIN_URL", "http://user:pw@jellyfin:8096"], ["LIBRARY_GENRES", "<b>"]]) for (const more of [{}, { LIBRARY_PLAY: "on", LIBRARY_PHONE: "on", LIBRARY_YOUTUBE: "on", YOUTUBE_API_KEY: youtubeKey, LIBRARY_YOUTUBE_CHANNELS: channel }]) {
    const config = readConfig({ ...on, ...more, [name]: value });
    assert.deepEqual(["library" in config, config.leftOff], [false, [name]], name);
  }
  assert.equal(readConfig(on).leftOff, undefined);
});

test("LIBRARY_YOUTUBE_SUBS is off unless on, needs LIBRARY_YOUTUBE, adds youtube.readonly to the Google sign-in and makes the key and the typed channels optional", () => {
  const id = "123456789012-abcdefghij0123456789klmnopqrstuv.apps.googleusercontent.com";
  const secret = "GOCSPX-madeUpSecretForTests01";
  const youtube = { ...on, LIBRARY_YOUTUBE: "on", YOUTUBE_API_KEY: youtubeKey, LIBRARY_YOUTUBE_CHANNELS: channel };
  assert.equal(readConfig(youtube).library?.youtube?.subscriptions, false);
  assert.throws(() => readConfig({ ...on, LIBRARY_YOUTUBE: "on", LIBRARY_YOUTUBE_CHANNELS: channel }), /Missing settings in api\/\.env: YOUTUBE_API_KEY/);
  assert.equal("google" in readConfig(youtube), false);
  assert.equal(readConfig({ ...youtube, LIBRARY_YOUTUBE_SUBS: "off" }).library?.youtube?.subscriptions, false);
  refused({ LIBRARY_YOUTUBE_SUBS: "on" }, /LIBRARY_YOUTUBE_SUBS \(on needs LIBRARY_YOUTUBE=on too\)/);
  assert.throws(() => readConfig({ ...on, LIBRARY_YOUTUBE_SUBS: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret }), /LIBRARY_YOUTUBE_SUBS \(on needs LIBRARY_YOUTUBE=on/);
  assert.throws(() => readConfig({ ...youtube, LIBRARY_YOUTUBE_SUBS: "yes" }), /LIBRARY_YOUTUBE_SUBS \(off or on\)/);
  assert.throws(() => readConfig({ ...on, LIBRARY_YOUTUBE: "on", LIBRARY_YOUTUBE_SUBS: "on" }), /Missing settings in api\/\.env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET$/m);
  const signedIn = readConfig({ ...on, LIBRARY_YOUTUBE: "on", LIBRARY_YOUTUBE_SUBS: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret });
  assert.deepEqual(signedIn.library?.youtube, { key: null, channels: [], subscriptions: true });
  assert.deepEqual(signedIn.google, { on: true, clientId: id, clientSecret: secret, scopes: ["https://www.googleapis.com/auth/youtube.readonly"], calendar: false, gmail: false, youtube: true });
  const all = readConfig({ ...youtube, LIBRARY_YOUTUBE_SUBS: "on", GOOGLE_CALENDAR: "on", GMAIL: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret });
  assert.deepEqual(all.library?.youtube, { key: youtubeKey, channels: [channel], subscriptions: true });
  assert.deepEqual(all.google?.scopes, ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/gmail.metadata", "https://www.googleapis.com/auth/youtube.readonly"]);
  assert.throws(() => readConfig({ ...youtube, LIBRARY_YOUTUBE_SUBS: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, YOUTUBE_API_KEY: "nope" }), /YOUTUBE_API_KEY \(the YouTube Data API key/);
});

test("with LIBRARY_YOUTUBE_SUBS on the app hands the Google sign-in's subscriptions to the library, and asks youtube.readonly of every sign-in", async () => {
  const id = "123456789012-abcdefghij0123456789klmnopqrstuv.apps.googleusercontent.com";
  const secret = "GOCSPX-madeUpSecretForTests01";
  const config = readConfig({ ...on, LIBRARY_YOUTUBE: "on", LIBRARY_YOUTUBE_SUBS: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret });
  const auth = createGoogleAuth({ settings: config.google as GoogleSettings, dir: "/nowhere-n166" });
  let reads = 0;
  const youtube = { read: async () => (reads += 1, { source: { state: "ok" as const, why: null }, at: "2026-11-30T20:00:00.000Z", accounts: [], channels: [] }), token: async () => null };
  const app = await buildApp({ logger: false, config, google: { auth, youtube } });
  const hub = { authorization: `Bearer ${apiToken}` };
  const shelf = await app.inject({ method: "GET", url: "/library/youtube", headers: hub });
  assert.deepEqual([shelf.statusCode, shelf.json().subscriptions, reads], [200, { state: "ok", why: null, channels: 0, at: "2026-11-30T20:00:00.000Z" }, 1]);
  const accounts = (await app.inject({ method: "GET", url: "/google/accounts", headers: hub })).json();
  assert.deepEqual(accounts.accounts.map((one: { signedIn: boolean }) => one.signedIn), [false, false]);
  const start = (await app.inject({ method: "POST", url: "/google/sign-in", headers: { cookie: `hub_token=${apiToken}`, origin: "https://hub.home" }, payload: { account: "a" } })).json();
  assert.equal(new URL(start.url).searchParams.get("scope"), "https://www.googleapis.com/auth/youtube.readonly");
  await app.close();
});

test("the library's page is on the wall with the wall and the library, whatever a line left for WALL_LIBRARY says", () => {
  for (const left of ["on", "off", "yes"]) {
    assert.equal(featuresShown(readConfig({ ...base, WALL_LIBRARY: left }), false).libraryWall, undefined);
    assert.equal(featuresShown(readConfig({ ...on, WALL_TOKEN: "", WALL_LIBRARY: left }), false).libraryWall, undefined);
    assert.equal(featuresShown(readConfig({ ...on, WALL_LIBRARY: left }), false).libraryWall, true);
  }
});

test("genres and channels are short plain names and proper ids, each once", () => {
  assert.deepEqual(readGenres(""), []);
  assert.deepEqual(readGenres("Science Fiction, Documentary"), ["Science Fiction", "Documentary"]);
  for (const bad of ["a,b,c,d,e", "Fantasy,fantasy", "<b>", "x", "Sci-Fi;drop"]) assert.equal(readGenres(bad), null, bad);
  assert.deepEqual(readChannels(`${channel},UC${"c".repeat(22)}`), [channel, `UC${"c".repeat(22)}`]);
  for (const bad of ["", `${channel},${channel}`, "UCshort", Array.from({ length: 11 }, (_, i) => `UC${String(i).padStart(22, "x")}`).join(",")]) assert.equal(readChannels(bad), null, bad);
});

function fakeLibrary(): Library {
  const shelves = { kind: "library" as const, source: { state: "ok" as const, why: null }, counts: { films: 3, shows: 1 }, unwatched: null, funny: null, longest: null, shelves: [], libraries: [], sessions: [], playOn: false, phoneOn: false, youtube: { state: "off" as const, why: null } };
  return { shelves: async () => shelves, search: async () => ({ items: [], dropped: 0 }), pick: async () => ({ items: [], dropped: 0 }), browse: async () => ({ items: [], total: 0, start: 0 }), title: async () => { throw new Error("no"); }, sessions: async () => [], play: async () => ({ ok: true, state: "playing", device: null }), poster: async () => ({ type: "image/png", body: new Uint8Array([1]) }), youtube: async () => ({ source: { state: "off", why: null }, channels: [], subscriptions: { state: "off", why: null, channels: 0, at: null }, searchesLeft: 0 }), youtubeSearch: async () => ({ why: "off", searchesLeft: 0 }), stream: async () => { throw new Error("no"); }, show: () => undefined, shown: () => null, hold: () => null, posters: { get: async () => null, size: () => ({ entries: 0, bytes: 0 }) } };
}

test("the app serves the library to the hub's token, lets the wall's token read posters only, and gives the wall's page only where the wall has it", async () => {
  const library = fakeLibrary();
  const read = readConfig(on);
  const plain = await buildApp({ logger: false, config: readConfig({ ...on, WALL_TOKEN: "" }), library });
  const hub = { authorization: `Bearer ${apiToken}` };
  const wall = { authorization: `Bearer ${wallToken}` };
  assert.equal((await plain.inject({ method: "GET", url: "/library", headers: hub })).statusCode, 200);
  assert.equal((await plain.inject({ method: "GET", url: "/library", headers: wall })).statusCode, 401);
  assert.equal((await plain.inject({ method: "GET", url: `/library/poster/jellyfin-item-${user}`, headers: wall })).statusCode, 401);
  assert.equal((await plain.inject({ method: "POST", url: "/library/show", headers: hub, payload: { itemId: user } })).statusCode, 404);
  assert.equal((await plain.inject({ method: "GET", url: "/wall/pages/library", headers: hub })).statusCode, 404);
  await plain.close();
  const walled = await buildApp({ logger: false, config: read, library });
  assert.equal((await walled.inject({ method: "GET", url: "/library", headers: wall })).statusCode, 401);
  assert.equal((await walled.inject({ method: "GET", url: `/library/poster/jellyfin-item-${user}`, headers: wall })).statusCode, 200);
  assert.equal((await walled.inject({ method: "GET", url: `/library/stream/${user}`, headers: wall })).statusCode, 401);
  assert.equal((await walled.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "library", by: "words" } })).statusCode, 200);
  const details = await walled.inject({ method: "GET", url: "/wall/pages/library", headers: wall });
  assert.deepEqual([details.statusCode, details.json().details.look, details.json().details.shelves.counts], [200, "shelves", { films: 3, shows: 1 }]);
  const features = (await walled.inject({ method: "GET", url: "/system/features", headers: hub })).json();
  assert.deepEqual([features.library, features.libraryWall, "libraryPlay" in features], [true, true, false]);
  await walled.close();
  const off = await buildApp({ logger: false, config: readConfig(base) });
  assert.equal((await off.inject({ method: "GET", url: "/library", headers: hub })).statusCode, 404);
  await off.close();
});
