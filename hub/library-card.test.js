// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { askMostMs, cardApps, cardShelves, fromWords, guestShelvesSays, playAnswer, playMostMs, playSlowSays, queryOf, readItems, readShelves, readTitle, readVideos, searchesWords, slowSays, titleSheet, youtubeLine } from "./library-card.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";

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

test("the card lives on the Watch and play page, hidden until the library is on, with every element the card asks for and YouTube's links leaving the hub safely", () => {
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

const hangs = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));

/**
 * @param {Record<string, unknown>} [replies]
 */
async function watching(replies = {}) {
  const good = pageReplies();
  const [first, second] = good["/api/library"].shelves[0].items;
  const titleOf = (/** @type {{ id: string, title: string }} */ one) => ({ ...title, id: one.id, title: one.title, type: "film", seasons: [], next: { id: one.id, title: one.title, season: null, episode: null, fromMinutes: 6 } });
  const page = await openPage({ features: { ...featuresOf("all"), library: true, libraryPlay: true, libraryPhone: true, libraryWall: true, libraryYoutube: true }, replies: { ...good, "/api/library/search": { items: [item(film, "A found film")] }, "/api/library/youtube": { source: { state: "ok", why: null }, videos: [{ id: "abcdefghijk", title: "From a channel", channel: "A channel" }] }, "/api/library/youtube/search": { searchesLeft: 1, videos: [{ id: "zzzzzzzzzzz", title: "A found video", channel: "Another" }] }, [`/api/library/titles/${first.id}`]: titleOf(first), [`/api/library/titles/${second.id}`]: titleOf(second), ...replies } });
  await page.open("media");
  const search = async (/** @type {string} */ words, box = "lib-search") => {
    page.byId(`${box === "lib-search" ? "lib-search" : "lib-youtube"}-text`).value = words;
    page.byId(`${box === "lib-search" ? "lib-search" : "lib-youtube"}-form`).dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  const tile = (/** @type {number} */ at) => page.byId("lib-shelves").querySelectorAll(".lib-tile")[at];
  const plays = () => page.byId("lib-apps").querySelectorAll("button");
  return { page, search, tile, plays };
}

test("a search has a way back to the library: its own button, the phone's back, and a search for nothing, at once and with no signal", async () => {
  const { page, search } = await watching();
  const shelves = page.text("lib-shelves");
  const line = page.text("lib-status");
  assert.equal(page.shown("lib-search-back"), false);
  const at = page.view.history.at;
  for (const way of ["button", "back", "empty"]) {
    page.byId("lib-search-text").focus();
    await search("found");
    assert.notEqual(/** @type {any} */ (page.page).activeElement?.id, "lib-search-text", "the keyboard goes, so what's found can be seen");
    assert.deepEqual([page.shown("lib-search-back"), page.view.history.at, /A found film/.test(page.text("lib-shelves"))], [true, at + 1, true], way);
    const good = page.replies["/api/library"];
    page.replies["/api/library"] = offline;
    if (way === "button") await page.click("lib-search-back");
    if (way === "back") await page.back();
    if (way === "empty") await search("  ");
    await page.pass(5);
    assert.deepEqual([page.text("lib-shelves"), page.text("lib-status"), page.byId("lib-search-text").value, page.shown("lib-search-back"), page.view.history.at], [shelves, line, "", false, at], way);
    page.replies["/api/library"] = good;
  }
  await search("found");
  await page.click(page.byId("lib-shelves").querySelector(".lib-tile"));
  assert.equal(page.shown("lib-search-back"), false, "a title has its own");
  await page.back();
  assert.deepEqual([page.shown("lib-sheet"), page.shown("lib-search-back"), /A found film/.test(page.text("lib-shelves"))], [false, true, true], "back from a title is the search it came from");
  await page.back();
  assert.equal(page.text("lib-shelves"), shelves);
});

test("a YouTube search has a way back to your channels, and says one search left as one", async () => {
  const { page, search } = await watching();
  const videos = page.text("lib-youtube-list");
  assert.match(videos, /From a channel/);
  await search("found", "youtube");
  assert.deepEqual([page.byId("lib-youtube-back").hasAttribute("hidden"), /A found video/.test(page.text("lib-youtube-list")), page.text("lib-youtube-status")], [false, true, "From YouTube · 1 search left today."]);
  await page.click("lib-youtube-back");
  assert.deepEqual([page.byId("lib-youtube-back").hasAttribute("hidden"), page.text("lib-youtube-list"), page.byId("lib-youtube-text").value], [true, videos, ""]);
  assert.equal(searchesWords(2), "From YouTube · 2 searches left today.");
});

test("a search, a title or a video search the hub never answers ends by itself and says so, and the next one works", async () => {
  const { page, search, tile } = await watching({ "/api/library/search": hangs, "/api/library/youtube/search": hangs });
  const shelves = page.text("lib-shelves");
  await search("found");
  await search("found", "youtube");
  assert.equal(page.text("lib-status"), "Searching...");
  await page.pass(askMostMs + 500);
  assert.deepEqual([page.text("lib-status"), page.text("lib-youtube-status"), page.text("lib-shelves")], [slowSays, slowSays, shelves]);
  page.replies["/api/library/search"] = { items: [item(film, "A found film")] };
  await search("found");
  assert.match(page.text("lib-shelves"), /A found film/);
  await page.click("lib-search-back");
  const first = pageReplies()["/api/library"].shelves[0].items[0];
  page.replies[`/api/library/titles/${first.id}`] = hangs;
  await page.click(tile(0));
  await page.pass(askMostMs + 500);
  assert.equal(page.text("lib-sheet-title"), slowSays);
});

test("a title that couldn't be opened offers nothing to press but the way back, and starting again is ticked for one title only", async () => {
  const first = pageReplies()["/api/library"].shelves[0].items[0];
  const { page, tile } = await watching();
  await page.click(tile(0));
  assert.deepEqual(["lib-from-start-row", "lib-show-wall", "lib-play-phone"].map((id) => page.shown(id)), [true, true, true]);
  page.byId("lib-from-start").checked = true;
  await page.click("lib-back");
  await page.click(tile(1));
  assert.deepEqual([page.byId("lib-from-start").checked, page.text("lib-sheet-next").endsWith("from 6 min in")], [false, true]);
  await page.click("lib-back");
  page.replies[`/api/library/titles/${first.id}`] = () => replied(502, { error: "couldn't reach Jellyfin" });
  await page.click(tile(0));
  assert.equal(page.text("lib-sheet-title"), "Couldn't open it: couldn't reach Jellyfin.");
  assert.deepEqual(["lib-from-start-row", "lib-show-wall", "lib-play-phone"].map((id) => page.shown(id)), [false, false, false]);
});

test("what came of a play is said in view, only on the title it was for, and the buttons work again whatever happened", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const { page, tile, plays } = await watching({ "POST /api/library/play": () => new Promise((done) => waiting.push(done)) });
  await page.click(tile(0));
  await page.click(plays()[0]);
  assert.deepEqual([page.text("lib-answer"), plays()[0].disabled, /** @type {any} */ (page.page).scrolledInto?.id], ["Asking Projector...", true, "lib-answer"]);
  await page.click("lib-back");
  await page.click(tile(1));
  waiting[0]({ ok: true, state: "playing" });
  await page.settle();
  assert.deepEqual([page.text("lib-answer"), plays()[0].disabled], ["", false], "nothing about the other film");
  const [first, second] = pageReplies()["/api/library"].shelves[0].items;
  page.replies[`/api/library/titles/${second.id}`] = offline;
  page.replies["POST /api/library/play"] = offline;
  await page.click(plays()[0]);
  assert.deepEqual([page.text("lib-answer"), plays()[0].disabled], ["Couldn't reach the API.", false]);
  page.replies["POST /api/library/play"] = hangs;
  await page.click(plays()[0]);
  await page.pass(playMostMs + 500);
  assert.deepEqual([page.text("lib-answer"), plays()[0].disabled], [playSlowSays, false]);
  assert.notEqual(first.id, second.id);
});

test("with guests here the shelves are read again as a guest's, and what you've been watching is gone from the page before that", async () => {
  const good = pageReplies()["/api/library"];
  const { page } = await watching();
  assert.match(page.text("lib-shelves"), /Continue watching/);
  page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode: "guest" };
  /** @type {((reply: unknown) => void) | undefined} */
  let give;
  page.replies["/api/library"] = () => new Promise((done) => (give = done));
  await page.click(page.byId("mode-buttons").children[1]);
  assert.deepEqual([page.byId("lib-card").classList.contains("hushed"), page.text("lib-shelves")], [true, ""]);
  give?.({ ...good, guest: true, shelves: good.shelves.slice(1) });
  await page.settle();
  assert.deepEqual([page.byId("lib-card").classList.contains("hushed"), /Continue watching/.test(page.text("lib-shelves")), page.text("lib-status")], [false, false, `412 films · 63 shows · ${guestShelvesSays}`]);
});

test("an episode and a season are big enough to tap", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  for (const name of ["lib-season-name", "lib-episode-pick"]) assert.match(css, new RegExp(`\\.${name} \\{[^}]*min-height: 44px;`), name);
});

/**
 * @returns {{ reply: () => Promise<unknown>, give: (reply: unknown) => void }}
 */
function late() {
  /** @type {(reply: unknown) => void} */
  let give = () => {};
  const waiting = new Promise((done) => (give = done));
  return { reply: () => waiting, give: (reply) => give(reply) };
}

test("a search's answer that comes after you've gone back is dropped, the next search is its own, and however many there were one step back leaves them", async () => {
  const [old, next] = [late(), late()];
  const { page, search } = await watching();
  const shelves = page.text("lib-shelves");
  const at = page.view.history.at;
  await search("found");
  await search("found again");
  assert.equal(page.view.history.at, at + 1, "one step, not one for each search");
  page.replies["/api/library/search"] = old.reply;
  await search("old");
  await page.click("lib-search-back");
  assert.equal(page.text("lib-shelves"), shelves);
  page.replies["/api/library/search"] = next.reply;
  const asks = () => page.asked("/api/library/search");
  const before = asks();
  await search("next");
  assert.equal(asks(), before + 1, "it doesn't wait for the one left behind");
  old.give({ items: [item(film, "The old one")] });
  await page.settle();
  assert.deepEqual([page.text("lib-status"), /The old one/.test(page.text("lib-shelves"))], ["Searching...", false]);
  await search("next");
  assert.equal(asks(), before + 1, "the next one's still going, so it isn't asked twice");
  next.give({ items: [item(film, "The next one")] });
  await page.settle();
  assert.match(page.text("lib-shelves"), /The next one/);
});

test("the shelves that come while a search is up wait behind it, and are there when it fails or you go back, and a miss of theirs isn't said over it", async () => {
  const good = pageReplies()["/api/library"];
  const [shelves, find] = [late(), late()];
  const { page, search } = await watching({ "/api/library": shelves.reply, "/api/library/search": find.reply });
  await search("found");
  shelves.give(good);
  await page.settle();
  assert.deepEqual([page.text("lib-status"), page.text("lib-shelves")], ["Searching...", ""]);
  find.give(replied(502, { error: "couldn't reach Jellyfin" }));
  await page.settle();
  assert.deepEqual([page.text("lib-status"), /Continue watching/.test(page.text("lib-shelves"))], ["Couldn't search: couldn't reach Jellyfin.", true]);

  const slower = late();
  const second = await watching({ "/api/library": slower.reply });
  await second.search("found");
  slower.give(good);
  await second.page.settle();
  assert.match(second.page.text("lib-shelves"), /A found film/);
  second.page.replies["/api/library"] = offline;
  await second.page.click("lib-search-back");
  assert.match(second.page.text("lib-shelves"), /Continue watching/, "kept while the search was up");

  const missed = late();
  const third = await watching({ "/api/library": missed.reply });
  await third.search("found");
  missed.give(offline);
  await third.page.settle();
  assert.equal(third.page.text("lib-status"), "1 found");
  third.page.replies["/api/library"] = good;
  await third.page.click("lib-search-back");
  assert.match(third.page.text("lib-shelves"), /Continue watching/, "never read, so they're asked for");
});

test("a YouTube search's way back: a search for nothing, an answer left behind, and channels that were never read", async () => {
  const [videos, find] = [late(), late()];
  const { page, search } = await watching({ "/api/library/youtube": offline });
  assert.equal(page.text("lib-youtube-status"), "Couldn't reach the API.");
  page.byId("lib-youtube-text").focus();
  await search("found", "youtube");
  assert.notEqual(/** @type {any} */ (page.page).activeElement?.id, "lib-youtube-text", "the keyboard goes, so what's found can be seen");
  page.replies["/api/library/youtube"] = { source: { state: "ok", why: null }, videos: [{ id: "abcdefghijk", title: "From a channel", channel: "A channel" }] };
  page.replies["/api/library/youtube/search"] = find.reply;
  await search("found again", "youtube");
  await search("  ", "youtube");
  assert.deepEqual([page.byId("lib-youtube-back").hasAttribute("hidden"), /From a channel/.test(page.text("lib-youtube-list"))], [true, true]);
  find.give({ searchesLeft: 1, videos: [{ id: "zzzzzzzzzzz", title: "Left behind", channel: "Another" }] });
  await page.settle();
  assert.doesNotMatch(page.text("lib-youtube-list"), /Left behind/);
  page.replies["/api/library/youtube"] = videos.reply;
  await page.pass(61_000);
  page.replies["/api/library/youtube/search"] = { searchesLeft: 1, videos: [{ id: "zzzzzzzzzzz", title: "A found video", channel: "Another" }] };
  await search("found", "youtube");
  videos.give(offline);
  await page.settle();
  assert.equal(page.text("lib-youtube-status"), "From YouTube · 1 search left today.", "a miss of the channels isn't said over it");
});

test("reading a title again after a play never puts it over another title, and one that's never answered gives the buttons back", async () => {
  const [first, second] = pageReplies()["/api/library"].shelves[0].items;
  const again = late();
  const { page, tile, plays } = await watching({ "POST /api/library/play": { ok: true, state: "playing" } });
  await page.click(tile(0));
  const good = page.replies[`/api/library/titles/${first.id}`];
  page.replies[`/api/library/titles/${first.id}`] = again.reply;
  await page.click(plays()[0]);
  await page.click("lib-back");
  await page.click(tile(1));
  again.give(good);
  await page.settle();
  assert.equal(page.text("lib-sheet-title"), second.title);
  page.replies[`/api/library/titles/${second.id}`] = hangs;
  await page.click(plays()[0]);
  await page.pass(askMostMs + 500);
  assert.deepEqual([page.text("lib-answer"), plays()[0].disabled], ["Playing on Projector.", false]);
});

test("Show on the wall says it was put there, ends if the hub never answers, and a title with nothing to play has no box for starting again", async () => {
  const [first, second] = pageReplies()["/api/library"].shelves[0].items;
  const { page, tile } = await watching({ "POST /api/library/show": {} });
  await page.click(tile(0));
  await page.click("lib-show-wall");
  assert.equal(page.text("lib-answer"), "Put on the wall for two minutes.");
  page.replies["POST /api/library/show"] = hangs;
  await page.click("lib-show-wall");
  await page.pass(askMostMs + 500);
  assert.equal(page.text("lib-answer"), slowSays);
  await page.click("lib-back");
  page.replies[`/api/library/titles/${second.id}`] = { ...title, id: second.id, title: second.title, type: "film", seasons: [], next: null };
  await page.click(tile(1));
  assert.deepEqual([page.text("lib-sheet-next"), page.shown("lib-from-start-row")], ["Nothing in this to play yet.", false]);
  assert.notEqual(first.id, second.id);
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<label id="lib-from-start-row" class="lib-check" hidden>/, "nor before one's been opened");
  assert.match(readFileSync(new URL("./style.css", import.meta.url), "utf8"), /\n\.lib-check\[hidden\],\n(?:\.[a-z-]+\[hidden\],?\s)+\{\n {2}display: none;/, "and hidden is hidden, whatever else its rule says");
});

test("guests coming while the library's being read, searched or has a title open leave nothing of what you've been watching on the page", async () => {
  const good = pageReplies()["/api/library"];
  const guest = { ...good, guest: true, shelves: good.shelves.slice(1) };
  const mode = async (/** @type {any} */ page, /** @type {string} */ to) => {
    page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode: to };
    await page.pass(11_000);
  };
  const [shelves, videos] = [late(), late()];
  const reading = await watching({ "/api/library": shelves.reply, "/api/library/youtube": videos.reply });
  reading.page.replies["/api/library"] = guest;
  reading.page.replies["/api/library/youtube"] = { guest: true, source: { state: "ok", why: null }, videos: [] };
  await mode(reading.page, "guest");
  shelves.give(good);
  videos.give({ source: { state: "ok", why: null }, videos: [{ id: "abcdefghijk", title: "From a subscription", channel: "A channel" }] });
  await reading.page.settle();
  assert.deepEqual([/Continue watching/.test(reading.page.text("lib-shelves")), reading.page.text("lib-youtube-list")], [false, ""], "an answer asked for before they came");

  const searching = await watching();
  await searching.search("found");
  await searching.search("found", "youtube");
  searching.page.replies["/api/library"] = guest;
  searching.page.replies["/api/library/youtube"] = hangs;
  await mode(searching.page, "guest");
  await searching.page.click("lib-search-back");
  await searching.page.click("lib-youtube-back");
  assert.deepEqual([/Continue watching/.test(searching.page.text("lib-shelves")), searching.page.text("lib-youtube-list")], [false, ""], "going back from a search");

  const watched = { ...title, id: good.shelves[0].items[0].id };
  const open = await watching({ [`/api/library/titles/${watched.id}`]: watched });
  await open.page.click(open.tile(0));
  const seen = () => open.page.byId("lib-episodes").querySelectorAll(".lib-watched").length;
  assert.equal(seen(), 1);
  open.page.replies["/api/library"] = offline;
  await mode(open.page, "guest");
  assert.deepEqual([seen(), open.page.shown("lib-sheet"), open.page.text("lib-sheet-title")], [0, true, watched.title], "which episodes you've watched");
  open.page.replies["/api/library"] = guest;
  await open.page.click("lib-back");
  assert.deepEqual([/Continue watching/.test(open.page.text("lib-shelves")), open.page.byId("lib-shelves").children.length > 0], [false, true], "and the shelves are read as they shut it");
});

test("a title opened while a search is on its way isn't left with a step of Back under it that shows nothing, and one opened from a search keeps its way back", async () => {
  const [find, newer] = [late(), late()];
  const { page, search, tile } = await watching({ "/api/library/search": find.reply });
  const [line, shelves, at] = [page.text("lib-status"), page.text("lib-shelves"), page.view.history.at];
  await search("found");
  await page.click(tile(0));
  find.give({ items: [item(film, "A found film")] });
  await page.settle();
  await page.back();
  assert.deepEqual([page.shown("lib-sheet"), page.text("lib-shelves"), page.text("lib-status"), page.view.history.at], [false, shelves, line, at], "he went for the title instead");
  const first = pageReplies()["/api/library"].shelves[0].items[0];
  page.replies["/api/library/search"] = { items: [item(first.id, first.title)] };
  await search("found");
  page.replies["/api/library/search"] = newer.reply;
  await search("newer");
  await page.click(tile(0));
  newer.give({ items: [item(film, "A newer film")] });
  await page.settle();
  assert.equal(page.shown("lib-search-back"), false, "the title has its own");
  await page.click("lib-back");
  assert.deepEqual([page.shown("lib-search-back"), /A newer film/.test(page.text("lib-shelves"))], [true, true]);
  const [lost, video] = [late(), late()];
  page.replies["/api/library/search"] = lost.reply;
  await search("lost");
  await page.click("lib-search-back");
  lost.give(offline);
  await page.settle();
  assert.equal(page.text("lib-status"), line);
  await search("found", "youtube");
  const channels = "Newest from your channels. Videos open in YouTube.";
  page.replies["/api/library/youtube/search"] = video.reply;
  await search("lost", "youtube");
  await page.click("lib-youtube-back");
  video.give(offline);
  await page.settle();
  assert.equal(page.text("lib-youtube-status"), channels);
});

test("what a search finds once he's gone to another page is dropped, so the phone's back never has a step that does nothing", async () => {
  const find = late();
  const { page, search } = await watching({ "/api/library/search": find.reply });
  const [line, shelves] = [page.text("lib-status"), page.text("lib-shelves")];
  await search("found");
  await page.click("tab-button-more");
  await page.pass(10);
  const at = [page.view.history.at, page.view.history.length];
  find.give({ items: [item(film, "A found film")] });
  await page.settle();
  assert.deepEqual([page.view.history.at, page.view.history.length], at);
  await page.click("tab-button-media");
  await page.pass(10);
  assert.deepEqual([page.shown("lib-search-back"), page.text("lib-shelves"), page.text("lib-status"), page.byId("lib-search-text").value], [false, shelves, line, ""]);
});

test("videos found a while ago are gone when you come back to the page, and their way back with them", async () => {
  const { page, search } = await watching();
  await search("found", "youtube");
  await page.click("tab-button-home");
  await page.pass(61_000);
  await page.open("media");
  await page.settle();
  assert.deepEqual([page.byId("lib-youtube-back").hasAttribute("hidden"), /From a channel/.test(page.text("lib-youtube-list"))], [true, true]);
});

test("an episode he's part way through carries on from there when it's tapped, and one he's seen or not started is from the start", () => {
  const read = readTitle({ ...title, seasons: [{ ...title.seasons[0], episodes: [...title.seasons[0].episodes, { id: `04${"b".repeat(30)}`, title: "The Tide Bell", season: 1, episode: 3, minutes: 24, progress: 0.5, played: false }, { id: `05${"b".repeat(30)}`, title: "The Last Oar", season: 1, episode: 4, minutes: 24, progress: 0.5, played: true }] }] });
  assert.ok(read !== null);
  assert.deepEqual(["01", "02", "04", "05"].map((at) => titleSheet(read, `${at}${"b".repeat(30)}`).playing?.fromMinutes), [0, 6, 12, 0]);
});

test("where one video would have carried on from is never used for the next one on the phone", async () => {
  const { page, tile } = await watching();
  const video = page.byId("lib-video");
  Object.assign(video, { currentTime: 0, seekable: { length: 1, end: () => 7_200 } });
  await page.click(tile(0));
  await page.click("lib-play-phone");
  await page.click("lib-back");
  await page.click(tile(1));
  page.byId("lib-from-start").checked = true;
  await page.click("lib-play-phone");
  video.dispatchEvent(pageEvent("loadedmetadata"));
  assert.equal(video.currentTime, 0);
  page.byId("lib-from-start").checked = false;
  await page.click("lib-play-phone");
  video.dispatchEvent(pageEvent("loadedmetadata"));
  assert.equal(video.currentTime, 360);
});
