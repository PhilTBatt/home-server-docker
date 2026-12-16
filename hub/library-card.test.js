// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { cardApps, cardShelves, fromWords, playAnswer, queryOf, readItems, readShelves, readTitle, readVideos, titleSheet, youtubeLine } from "./library-card.js";

const film = "aaaaaaaabbbbccccddddeeeeeeeeeeee";
const series = "9999999988887777666655555555555f";

/** @param {string} id @param {string} title @param {Record<string, unknown>} more */
function item(id, title, more = {}) {
  return { id, title, kind: "film", series: null, season: null, episode: null, year: 2024, poster: `jellyfin-item-${id}`, progress: null, minutesLeft: null, played: false, ...more };
}

const sessions = [
  { id: "5e55105e55105e55105e55105e551050", device: "Projector", client: "Jellyfin Android TV", obeys: true, ignoredLately: false, playing: null },
  { id: "0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b", device: null, client: "Jellyfin Web", obeys: false, ignoredLately: false, playing: null },
  { id: "1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c", device: "Laptop", client: "Jellyfin Media Player", obeys: true, ignoredLately: true, playing: null },
];

const title = {
  kind: "title", id: series, title: "Lanterns of the Ninth Sea", type: "series", year: 2023, overview: "A made-up series.", genres: ["Anime", "Fantasy"], poster: `jellyfin-item-${series}`, minutes: null, progress: null, played: false,
  seasons: [{ number: 1, name: "Season 1", episodes: [{ id: `01${"b".repeat(30)}`, title: "Harbour Light", season: 1, episode: 1, minutes: 24, progress: null, played: true }, { id: `02${"b".repeat(30)}`, title: "The Far Lamp", season: 1, episode: 2, minutes: 24, progress: 0.25, played: false }] }],
  next: { id: `02${"b".repeat(30)}`, title: "The Far Lamp", season: 1, episode: 2, fromMinutes: 6 },
  sessions,
};

test("the phone's shelves are the hub's, each poster from the hub's own address, and YouTube's tiles open YouTube", () => {
  const shelves = readShelves({ kind: "library", source: { state: "ok", why: null }, counts: { films: 3, shows: 1 }, shelves: [{ id: "continue", name: "Continue watching", kind: "continue", total: null, items: [item(`03${"b".repeat(30)}`, "The Far Lamp", { kind: "episode", series: "Lanterns of the Ninth Sea", season: 1, episode: 2, minutesLeft: 18 })] }, { id: "youtube", name: "New on YouTube", kind: "youtube", total: null, items: [item("abcdefghijk", "Sauropods", { kind: "other", series: "A channel", poster: "youtube-video-abcdefghijk", year: null })] }, { id: "again", name: "Watch again", kind: "again", total: null, items: [] }], sessions: [], youtube: { state: "ok", why: null } });
  assert.ok(shelves !== null);
  const view = cardShelves(shelves);
  assert.deepEqual(view.map((shelf) => shelf.name), ["Continue watching", "New on YouTube"], "an empty shelf isn't shown");
  assert.deepEqual(view[0].tiles[0], { key: `continue-03${"b".repeat(30)}`, id: `03${"b".repeat(30)}`, title: "Lanterns of the Ninth Sea", sub: "S1 E2 · 18 min left", url: `/api/library/poster/jellyfin-item-03${"b".repeat(30)}`, youtube: false });
  assert.deepEqual([view[1].tiles[0].youtube, view[1].tiles[0].sub], [true, "A channel"]);
  assert.equal(readShelves({ kind: "media" }), null);
});

test("the title sheet plays the episode to carry on with unless Phil picks another, and says which apps can take it", () => {
  const read = readTitle(title);
  assert.ok(read !== null);
  const sheet = titleSheet(read, null);
  assert.deepEqual(sheet.playing, { id: `02${"b".repeat(30)}`, label: "S1 E2: The Far Lamp", fromMinutes: 6 });
  assert.equal(sheet.meta, "2023 · 1 season · Anime, Fantasy");
  assert.deepEqual(sheet.seasons[0].episodes.map((one) => [one.label, one.played, one.chosen]), [["1. Harbour Light · 24 min", true, false], ["2. The Far Lamp · 24 min", false, true]]);
  const picked = titleSheet(read, `01${"b".repeat(30)}`);
  assert.deepEqual(picked.playing, { id: `01${"b".repeat(30)}`, label: "S1 E1: Harbour Light", fromMinutes: 0 });
  assert.deepEqual(cardApps(read.sessions).map((app) => [app.name, app.ready, app.word]), [["Projector", true, "Open and ready"], ["Jellyfin Web", false, "Doesn't take remote play"], ["Laptop", true, "Didn't start last time: try again or check the app"]]);
  assert.equal(fromWords({ fromMinutes: 6 }, false), "from 6 min in");
  assert.equal(fromWords({ fromMinutes: 6 }, true), "from the start");
});

test("the answer to a play says plainly whether the app started, and never shows an odd why", () => {
  assert.equal(playAnswer({ ok: true, state: "playing" }, "Projector"), "Playing on Projector.");
  assert.equal(playAnswer({ ok: false, state: "no answer", why: "x" }, "Projector"), "Projector was asked but didn't start: its Jellyfin app may not take remote play.");
  assert.equal(playAnswer({ ok: false, state: "refused" }, "Phone"), "Phone doesn't take remote play.");
  assert.equal(playAnswer({ ok: false, state: "not ready" }, "Phone"), "Phone isn't open any more.");
  assert.equal(playAnswer({ ok: false, state: "failed", why: "couldn't reach Jellyfin" }, "Phone"), "Couldn't play on Phone: couldn't reach Jellyfin.");
  assert.equal(playAnswer({ ok: false, state: "failed", why: "bad\u202ewhy" }, "Phone"), "Couldn't play on Phone.");
  assert.equal(playAnswer(null, "Phone"), "Couldn't read the hub's answer.");
});

test("with subscriptions on, the phone's YouTube list is newest first; with them off it keeps the channels' order", () => {
  const channels = [{ videos: [{ id: "aaaaaaaaaaa", title: "Older", publishedAt: "2026-11-20T10:00:00Z" }] }, { videos: [{ id: "bbbbbbbbbbb", title: "Newer", publishedAt: "2026-11-29T10:00:00Z" }, { id: "ccccccccccc", title: "Undated" }] }];
  assert.deepEqual(readVideos({ channels }).map((one) => one.title), ["Older", "Newer", "Undated"]);
  assert.deepEqual(readVideos({ channels, subscriptions: { state: "off" } }).map((one) => one.title), ["Older", "Newer", "Undated"]);
  assert.deepEqual(readVideos({ channels, subscriptions: { state: "ok", channels: 2 } }).map((one) => one.title), ["Newer", "Older", "Undated"]);
});

test("the YouTube line says where the videos came from, and why the subscriptions couldn't be read", () => {
  assert.equal(youtubeLine({ source: { state: "ok", why: null } }), "Newest from your channels. Videos open in YouTube.");
  assert.equal(youtubeLine({ source: { state: "ok", why: null }, subscriptions: { state: "off" } }), "Newest from your channels. Videos open in YouTube.");
  assert.equal(youtubeLine({ source: { state: "ok", why: null }, subscriptions: { state: "ok", why: null, channels: 12 } }), "Newest from your channels and 12 subscriptions, newest first. Videos open in YouTube.");
  assert.equal(youtubeLine({ source: { state: "ok", why: null }, subscriptions: { state: "ok", why: "The second Google account was signed in without YouTube.", channels: 1 } }), "Newest from your channels and 1 subscription, newest first. Videos open in YouTube. The second Google account was signed in without YouTube.");
  assert.equal(youtubeLine({ source: { state: "ok", why: null }, subscriptions: { state: "failed", why: "YouTube answered 500" } }), "Newest from your channels. Your subscriptions couldn't be read: YouTube answered 500. Videos open in YouTube.");
  assert.equal(youtubeLine({ source: { state: "failed", why: "no key" }, subscriptions: { state: "failed", why: "x" } }), "YouTube couldn't be read: no key.");
  assert.equal(youtubeLine({ source: { state: "failed", why: "odd\u202ewhy" } }), "YouTube couldn't be read: couldn't check.");
});

test("search results, YouTube videos and searches are checked before they're drawn", () => {
  assert.deepEqual(readItems({ items: [item(film, "Fine"), item("x", "Bad id"), { title: "No id" }] }).map((one) => one.title), ["Fine"]);
  const videos = readVideos({ channels: [{ videos: [{ id: "abcdefghijk", title: "Sauropods", channel: "A channel" }, { id: "../x", title: "Bad" }, { id: "abcdefghijl", title: "Odd\u202etitle" }] }] });
  assert.deepEqual(videos, [{ id: "abcdefghijk", title: "Sauropods", channel: "A channel", url: "https://www.youtube.com/watch?v=abcdefghijk", poster: "/api/library/poster/youtube-video-abcdefghijk" }]);
  assert.equal(readVideos({ videos: [{ id: "abcdefghijk", title: "Found" }] }).length, 1);
  assert.equal(queryOf("  lanterns   sea "), "lanterns sea");
  for (const bad of ["", "   ", "x".repeat(101), "a\u202eb"]) assert.equal(queryOf(bad), null, bad);
});

test("the card lives in the Media tab, hidden until the library is on, with every element the card asks for and YouTube's links leaving the hub safely", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const source = readFileSync(new URL("./library-card.js", import.meta.url), "utf8");
  const media = html.slice(html.indexOf('id="page-media"'), html.indexOf('id="page-wall"'));
  assert.match(media, /<section id="lib-card" class="card lib-card" aria-labelledby="lib-heading" hidden>/);
  for (const id of [...source.matchAll(/byId\("([a-z-]+)"\)/g)].map((match) => match[1])) assert.match(media, new RegExp(`id="${id}"`), id);
  const blanks = source.match(/link\.target = "_blank";/g) ?? [];
  assert.ok(blanks.length >= 2);
  assert.equal((source.match(/link\.target = "_blank";\n\s+link\.rel = "noopener noreferrer";/g) ?? []).length, blanks.length, "every link that opens YouTube drops the opener and the referrer");
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|eval\(|new Function/);
  assert.match(source, /\/api\/library\/stream\//, "the phone's video comes from the hub's own address, so media-src 'self' is enough");
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const classes = [...source.matchAll(/make\("[a-z0-9]+", `?"?([^"`,)]+)/g)].flatMap((match) => match[1].split(" ")).filter((name) => /^lib-[a-z-]*[a-z]$/.test(name));
  assert.ok(classes.length > 20);
  for (const name of new Set(classes)) assert.ok(css.includes(`.${name}`), `${name} is styled`);
});
