import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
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
const on = { ...base, LIBRARY: "on", LIBRARY_JELLYFIN_USER: user, LIBRARY_JELLYFIN_TOKEN: token };
const youtubeKey = `AIza${"a".repeat(35)}`;
const channel = `UC${"b".repeat(22)}`;

function refused(more: Record<string, string>, message: RegExp) {
  assert.throws(() => readConfig({ ...base, ...more }), message, JSON.stringify(more));
}

test("with LIBRARY off nothing about the library is in the config, and the wall's and phone's lists don't change", () => {
  const config = readConfig(base);
  assert.equal("library" in config, false);
  assert.equal("library" in config.wall, false);
  const shown = featuresShown(config, false);
  for (const key of ["library", "libraryPlay", "libraryPhone", "libraryYoutube", "libraryWall"]) assert.equal(key in shown, false, key);
});

test("LIBRARY needs the hub's own Jellyfin user and token, and each part has its own switch that needs LIBRARY", () => {
  const config = readConfig(on);
  assert.deepEqual(config.library, { on: true, url: "http://jellyfin:8096", user, token, genres: [], play: false, phone: false, youtube: null });
  refused({ LIBRARY: "on" }, /Missing settings in api\/\.env: LIBRARY_JELLYFIN_USER, LIBRARY_JELLYFIN_TOKEN/);
  refused({ LIBRARY: "on", LIBRARY_JELLYFIN_USER: "admin", LIBRARY_JELLYFIN_TOKEN: token }, /LIBRARY_JELLYFIN_USER \(the hub's own Jellyfin user's id/);
  refused({ LIBRARY: "on", LIBRARY_JELLYFIN_USER: user, LIBRARY_JELLYFIN_TOKEN: "short" }, /LIBRARY_JELLYFIN_TOKEN \(the hub's own/);
  for (const name of ["LIBRARY_PLAY", "LIBRARY_PHONE", "LIBRARY_YOUTUBE"]) refused({ [name]: "on" }, new RegExp(`${name} \\(on needs LIBRARY=on too\\)`));
  const all = readConfig({ ...on, LIBRARY_PLAY: "on", LIBRARY_PHONE: "on", LIBRARY_GENRES: "Fantasy,Anime", LIBRARY_YOUTUBE: "on", YOUTUBE_API_KEY: youtubeKey, LIBRARY_YOUTUBE_CHANNELS: channel });
  assert.deepEqual([all.library?.play, all.library?.phone, all.library?.genres, all.library?.youtube], [true, true, ["Fantasy", "Anime"], { key: youtubeKey, channels: [channel] }]);
  assert.throws(() => readConfig({ ...on, LIBRARY_YOUTUBE: "on", YOUTUBE_API_KEY: "nope", LIBRARY_YOUTUBE_CHANNELS: channel }), /YOUTUBE_API_KEY \(the YouTube Data API key/);
  assert.throws(() => readConfig({ ...on, LIBRARY_YOUTUBE: "on", YOUTUBE_API_KEY: youtubeKey }), /Missing settings in api\/\.env: LIBRARY_YOUTUBE_CHANNELS/);
  assert.throws(() => readConfig({ ...on, LIBRARY_JELLYFIN_URL: "http://user:pw@jellyfin:8096" }), /LIBRARY_JELLYFIN_URL/);
});

test("WALL_LIBRARY needs the wall, Preact and the library", () => {
  refused({ WALL_LIBRARY: "on" }, /WALL_LIBRARY \(on needs WALL=on, WALL_PREACT=on and LIBRARY=on too\)/);
  assert.throws(() => readConfig({ ...on, WALL_LIBRARY: "on" }), /WALL_LIBRARY/);
  assert.equal(readConfig({ ...on, WALL_PREACT: "on", WALL_LIBRARY: "on" }).wall.library, true);
});

test("genres and channels are short plain names and proper ids, each once", () => {
  assert.deepEqual(readGenres(""), []);
  assert.deepEqual(readGenres("Science Fiction, Documentary"), ["Science Fiction", "Documentary"]);
  for (const bad of ["a,b,c,d,e", "Fantasy,fantasy", "<b>", "x", "Sci-Fi;drop"]) assert.equal(readGenres(bad), null, bad);
  assert.deepEqual(readChannels(`${channel},UC${"c".repeat(22)}`), [channel, `UC${"c".repeat(22)}`]);
  for (const bad of ["", `${channel},${channel}`, "UCshort", Array.from({ length: 11 }, (_, i) => `UC${String(i).padStart(22, "x")}`).join(",")]) assert.equal(readChannels(bad), null, bad);
});

function fakeLibrary(): Library {
  const shelves = { kind: "library" as const, source: { state: "ok" as const, why: null }, counts: { films: 3, shows: 1 }, shelves: [], libraries: [], sessions: [], playOn: false, phoneOn: false, youtube: { state: "off" as const, why: null } };
  return { shelves: async () => shelves, search: async () => ({ items: [], dropped: 0 }), browse: async () => ({ items: [], total: 0, start: 0 }), title: async () => { throw new Error("no"); }, sessions: async () => [], play: async () => ({ ok: true, state: "playing", device: null }), poster: async () => ({ type: "image/png", body: new Uint8Array([1]) }), youtube: async () => ({ source: { state: "off", why: null }, channels: [], searchesLeft: 0 }), youtubeSearch: async () => ({ why: "off", searchesLeft: 0 }), stream: async () => { throw new Error("no"); }, show: () => undefined, shown: () => null, posters: { get: async () => null, size: () => ({ entries: 0, bytes: 0 }) } };
}

test("the app serves the library to the hub's token, lets the wall's token read posters only, and gives the wall's page only with WALL_LIBRARY", async () => {
  const library = fakeLibrary();
  const plain = await buildApp({ logger: false, config: readConfig(on), library });
  const hub = { authorization: `Bearer ${apiToken}` };
  const wall = { authorization: `Bearer ${wallToken}` };
  assert.equal((await plain.inject({ method: "GET", url: "/library", headers: hub })).statusCode, 200);
  assert.equal((await plain.inject({ method: "GET", url: "/library", headers: wall })).statusCode, 401);
  assert.equal((await plain.inject({ method: "GET", url: `/library/poster/jellyfin-item-${user}`, headers: wall })).statusCode, 200);
  assert.equal((await plain.inject({ method: "GET", url: `/library/stream/${user}`, headers: wall })).statusCode, 401);
  assert.equal((await plain.inject({ method: "POST", url: "/library/show", headers: hub, payload: { itemId: user } })).statusCode, 404);
  assert.equal((await plain.inject({ method: "GET", url: "/wall/pages/library", headers: hub })).statusCode, 404);
  await plain.close();
  const walled = await buildApp({ logger: false, config: readConfig({ ...on, WALL_PREACT: "on", WALL_LIBRARY: "on" }), library });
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
