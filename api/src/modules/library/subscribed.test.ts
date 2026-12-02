import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { Subscriptions, SubscriptionsRead } from "../google/youtube.js";
import { createLibrary, subscribedState, subscriptionsWhy } from "./library.js";
import type { LibrarySettings, YoutubeSettings } from "./settings.js";
import { jellyfinRoutes, standIn, standToken, standUser } from "./stand-in.js";

const key = `AIza${"k".repeat(35)}`;
const chosen = `UC${"a".repeat(22)}`;
const followed = `UC${"b".repeat(22)}`;
const uploads = (id: string) => `UU${id.slice(2)}`;

function subscriptionsOf(read: SubscriptionsRead | (() => Promise<SubscriptionsRead>), token: string | null = "ya29.not-real-token") {
  let reads = 0;
  const subs: Subscriptions = {
    read: async () => (reads += 1, typeof read === "function" ? read() : read),
    token: async () => token,
  };
  return { subs, reads: () => reads };
}

const okRead = (...channels: string[]): SubscriptionsRead => ({ source: { state: "ok", why: null }, at: "2026-11-30T20:00:00.000Z", accounts: [{ id: "a", label: "Home", state: "ok", why: null, channels: channels.length }], channels });

async function libraryWith(t: TestContext, youtube: YoutubeSettings, subs?: Subscriptions) {
  const stand = await standIn(jellyfinRoutes({ playing: null, obey: true }));
  t.after(stand.close);
  const asked: { url: URL; headers: Record<string, string> }[] = [];
  const fetcher = (async (input: string, init: { headers: Record<string, string> }) => {
    const url = new URL(input);
    if (url.hostname !== "www.googleapis.com") return fetch(input, init as RequestInit);
    asked.push({ url, headers: init.headers });
    const last = url.pathname.split("/").at(-1);
    if (last === "channels") {
      const ids = (url.searchParams.get("id") ?? "").split(",");
      return Response.json({ items: ids.map((id) => ({ id, snippet: { title: id === chosen ? "Chosen Channel" : "Followed Channel" }, contentDetails: { relatedPlaylists: { uploads: uploads(id) } } })) });
    }
    if (last === "playlistItems") {
      const from = url.searchParams.get("playlistId") === uploads(chosen) ? "c" : "f";
      return Response.json({ items: [{ snippet: { title: from === "c" ? "A chosen video" : "A followed video", channelTitle: from === "c" ? "Chosen Channel" : "Followed Channel", publishedAt: from === "c" ? "2026-11-28T10:00:00Z" : "2026-11-29T10:00:00Z", resourceId: { videoId: `${from}bcdefghijk` } } }] });
    }
    if (last === "search") return Response.json({ items: [{ id: { videoId: "sbcdefghijk" }, snippet: { title: "Sauropods", channelTitle: "A channel" } }] });
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  const lines: { facts: Record<string, unknown>; line: string }[] = [];
  const settings: LibrarySettings = { on: true, url: stand.url, user: standUser, token: standToken, genres: [], play: false, phone: false, youtube };
  const library = createLibrary(settings, { fetcher, now: () => Date.parse("2026-11-30T20:00:00Z"), log: (facts, line) => void lines.push({ facts, line }), subscriptions: subs });
  return { library, asked, lines };
}

test("with LIBRARY_YOUTUBE_SUBS off the subscriptions are never read and the typed channels work as before", async (t) => {
  const { subs, reads } = subscriptionsOf(okRead(followed));
  const { library, asked } = await libraryWith(t, { key, channels: [chosen], subscriptions: false }, subs);
  const shelf = await library.youtube();
  assert.equal(reads(), 0);
  assert.deepEqual(shelf.subscriptions, { state: "off", why: null, channels: 0, at: null });
  assert.deepEqual(shelf.channels.map((one) => [one.id, one.from]), [[chosen, "chosen"]]);
  assert.ok(asked.every((one) => one.headers["x-goog-api-key"] === key && one.headers.authorization === undefined));
});

test("subscribed channels join the typed ones, once each, with the key when there is one, and the log has counts only", async (t) => {
  const { subs } = subscriptionsOf(okRead(followed, chosen));
  const { library, asked, lines } = await libraryWith(t, { key, channels: [chosen], subscriptions: true }, subs);
  const shelf = await library.youtube();
  assert.deepEqual(shelf.source, { state: "ok", why: null });
  assert.deepEqual(shelf.subscriptions, { state: "ok", why: null, channels: 2, at: "2026-11-30T20:00:00.000Z" });
  assert.deepEqual(shelf.channels.map((one) => [one.id, one.name, one.from]), [[chosen, "Chosen Channel", "chosen"], [followed, "Followed Channel", "subscribed"]]);
  assert.equal(asked[0].url.searchParams.get("id"), `${chosen},${followed}`);
  assert.ok(asked.every((one) => one.headers["x-goog-api-key"] === key && one.headers.authorization === undefined), "the sign-in is used only for the subscriptions when there's a key");
  const said = lines.find((one) => one.line === "read YouTube's channels");
  assert.deepEqual(said?.facts, { channels: 2, subscribed: 1, videos: 2 });
  assert.ok(!JSON.stringify(lines).includes("Followed") && !JSON.stringify(lines).includes("UC"));
});

test("without a key every YouTube call goes with the signed-in account's token in its header, never in an address", async (t) => {
  const { subs } = subscriptionsOf(okRead(followed));
  const { library, asked } = await libraryWith(t, { key: null, channels: [], subscriptions: true }, subs);
  const shelf = await library.youtube();
  assert.deepEqual(shelf.channels.map((one) => one.from), ["subscribed"]);
  const found = await library.youtubeSearch("sauropods");
  assert.ok("videos" in found && found.videos.length === 1);
  assert.deepEqual(asked.map((one) => one.url.pathname.split("/").at(-1)), ["channels", "playlistItems", "search"]);
  for (const one of asked) {
    assert.equal(one.headers.authorization, "Bearer ya29.not-real-token");
    assert.equal(one.headers["x-goog-api-key"], undefined);
    assert.ok(!one.url.toString().includes("ya29"));
  }
});

test("without a key or a YouTube sign-in, the shelf and searches say so in plain words", async (t) => {
  const { subs } = subscriptionsOf(okRead(followed), null);
  const { library, asked } = await libraryWith(t, { key: null, channels: [], subscriptions: true }, subs);
  const why = "no Google account is signed in with YouTube and there's no YOUTUBE_API_KEY";
  assert.deepEqual((await library.youtube()).source, { state: "failed", why });
  assert.deepEqual(await library.youtubeSearch("x"), { why, searchesLeft: 49 });
  assert.equal(asked.length, 0);
});

test("subscriptions that can't be read leave the typed channels showing, and fail the shelf only when there's nothing else", async (t) => {
  const failed: SubscriptionsRead = { source: { state: "failed", why: "Google refused to share it" }, at: null, accounts: [], channels: [] };
  const { subs } = subscriptionsOf(failed);
  const typed = await libraryWith(t, { key, channels: [chosen], subscriptions: true }, subs);
  const shelf = await typed.library.youtube();
  assert.deepEqual([shelf.source.state, shelf.subscriptions.state, shelf.subscriptions.why, shelf.channels.length], ["ok", "failed", "Google refused to share it", 1]);
  const alone = await libraryWith(t, { key, channels: [], subscriptions: true }, subscriptionsOf(failed).subs);
  assert.deepEqual((await alone.library.youtube()).source, { state: "failed", why: subscriptionsWhy });
  assert.ok(subscriptionsWhy.length <= 80);
  const thrown = await libraryWith(t, { key, channels: [], subscriptions: true }, subscriptionsOf(async () => Promise.reject(new Error("boom"))).subs);
  assert.deepEqual((await thrown.library.youtube()).subscriptions.state, "failed");
  assert.equal(subscribedState(null).state, "failed");
  assert.deepEqual(subscribedState({ ...okRead(followed), accounts: [{ id: "a", label: null, state: "ok", why: null, channels: 1 }, { id: "b", label: null, state: "no-access", why: "sign in again", channels: 0 }] }), { state: "ok", why: "sign in again", channels: 1, at: "2026-11-30T20:00:00.000Z" });
});

test("in guest mode the wall's YouTube shelf has the typed channels only, never what Phil subscribes to", async (t) => {
  const { subs } = subscriptionsOf(okRead(followed));
  const { library } = await libraryWith(t, { key, channels: [chosen], subscriptions: true }, subs);
  const full = (await library.shelves(false)).shelves.find((shelf) => shelf.kind === "youtube");
  const guest = (await library.shelves(true)).shelves.find((shelf) => shelf.kind === "youtube");
  assert.deepEqual(full?.items.map((item) => item.series), ["Followed Channel", "Chosen Channel"]);
  assert.deepEqual(guest?.items.map((item) => item.series), ["Chosen Channel"]);
  const onlyFollowed = await libraryWith(t, { key: null, channels: [], subscriptions: true }, subscriptionsOf(okRead(followed)).subs);
  assert.equal((await onlyFollowed.library.shelves(true)).shelves.some((shelf) => shelf.kind === "youtube"), false);
  assert.equal((await onlyFollowed.library.shelves(false)).shelves.some((shelf) => shelf.kind === "youtube"), true);
});

test("the YouTube list is kept while the subscriptions are the same, and built again at once when they change, such as after signing in again", async (t) => {
  let current: SubscriptionsRead = { source: { state: "failed", why: "sign in again" }, at: null, accounts: [], channels: [] };
  const { subs } = subscriptionsOf(async () => current);
  const { library, asked } = await libraryWith(t, { key, channels: [chosen], subscriptions: true }, subs);
  assert.equal((await library.youtube()).subscriptions.state, "failed");
  await library.youtube();
  const calls = asked.length;
  assert.equal(calls, 2, "one channels call and one uploads call, kept for the second read");
  current = okRead(followed);
  const shelf = await library.youtube();
  assert.deepEqual([shelf.subscriptions.state, shelf.channels.map((one) => one.from)], ["ok", ["chosen", "subscribed"]]);
  assert.ok(asked.length > calls);
});

test("a fresh read of the same subscriptions keeps the uploads already read, so a failing account never makes the hub re-read every channel's uploads", async (t) => {
  let current: SubscriptionsRead = okRead(followed);
  const { subs } = subscriptionsOf(async () => current);
  const { library, asked } = await libraryWith(t, { key, channels: [chosen], subscriptions: true }, subs);
  await library.youtube();
  const calls = asked.length;
  current = { ...okRead(followed), accounts: [{ id: "a", label: null, state: "ok", why: null, channels: 1 }, { id: "b", label: null, state: "failed", why: "YouTube answered 500", channels: 0 }] };
  const shelf = await library.youtube();
  assert.equal(asked.length, calls);
  assert.deepEqual([shelf.subscriptions.state, shelf.subscriptions.why, shelf.channels.map((one) => one.from)], ["ok", "YouTube answered 500", ["chosen", "subscribed"]]);
  current = { source: { state: "failed", why: "YouTube's daily quota for the hub's Google Cloud project is used up" }, at: null, accounts: [], channels: [] };
  const failing = await library.youtube();
  assert.deepEqual([failing.source.state, failing.subscriptions.state, failing.channels.map((one) => one.from)], ["ok", "failed", ["chosen"]]);
  assert.equal(asked.length, calls + 2);
});
