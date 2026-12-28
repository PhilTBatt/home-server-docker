import assert from "node:assert/strict";
import { test } from "node:test";
import { musicWhys, type MusicNow, type MusicSong } from "../../spotify/now-playing.js";
import type { LookPage } from "../types.js";
import { lengthOf, lettersOf, moreWords, musicLook } from "./music.js";

const now = new Date("2026-05-12T19:32:00Z");
const plain = (value: unknown) => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " "));
const song = (title: string, more: Partial<MusicSong> = {}): MusicSong => ({ title, by: "Ivy Marlowe", album: "City Lights", durationMs: 192_000, cover: null, ...more });
const playing = (more: Partial<MusicNow> = {}): MusicNow => ({ state: "playing", why: null, at: now.getTime(), lastGoodAt: now.getTime(), song: song("Midnight Arcade", { by: "The Neon Foxes", durationMs: 215_000, cover: "0123456789abcdef" }), progressMs: 89_000, volume: 40, device: "a speaker", context: "From a playlist", next: ["Paper Lanterns", "Run the Lights", "Honeycomb Sky", "Slow Trains", "Glass Garden"].map((title) => song(title)), more: 0, capped: false, endsAt: Date.parse("2026-05-12T20:10:00Z"), ...more });
const none = (more: Partial<MusicNow> = {}): MusicNow => playing({ state: "nothing", song: null, progressMs: null, volume: null, device: null, context: null, next: null, endsAt: null, ...more });
const read = async (given: MusicNow | Error, says = { moves: true, adds: true }, guest = false): Promise<LookPage> => plain(await (musicLook({ music: { read: async () => { if (given instanceof Error) throw given; return given; } }, says: () => says }) as NonNullable<ReturnType<typeof musicLook>>)({ tab: null, guest, now, picked: null }));
const body = (page: LookPage, id: string) => page.tabs.find((tab) => tab.id === id)?.body;

test("with Spotify off there's no page", () => {
  assert.equal(musicLook({}), undefined);
});

test("Now playing says the song, who by, the album, where it's from and how loud, with the cover's own address on the hub", async () => {
  const page = await read(playing());
  assert.deepEqual([page.title, page.under, page.tabs.map((tab) => tab.id)], ["Now playing", "On a speaker", ["music", "upnext"]]);
  const music = body(page, "music");
  assert.deepEqual([music?.kick, music?.big, music?.sub, music?.tone], ["Now playing", "Midnight Arcade", "The Neon Foxes", "media"]);
  assert.deepEqual(music?.rows, [["Album", "City Lights"], ["From", "a playlist"], ["Volume", "40%"]]);
  assert.deepEqual(music?.draw, { look: "record", letters: "MA", title: "Midnight Arcade", cover: "/api/spotify/cover/0123456789abcdef", progressMs: 89_000, durationMs: 215_000, playing: true });
  assert.equal((body(await read(playing({ song: song("x", { cover: "../../secret" }) })), "music")?.draw as { cover: unknown }).cover, null);
});

test("what isn't known isn't there: no album on a podcast, no volume, no context", async () => {
  const page = await read(playing({ song: song("Why the Tide Goes Out", { album: null, by: "A Made-up Podcast" }), volume: null, context: "From a podcast", device: null }));
  assert.deepEqual([body(page, "music")?.rows, page.under], [[["From", "a podcast"]], "On Spotify"]);
  assert.deepEqual(body(await read(playing({ volume: null, context: null, song: song("x", { album: null }) })), "music")?.rows, []);
});

test("paused is its own state, and says how to start it again only when he can", async () => {
  const music = body(await read(playing({ state: "paused" })), "music");
  assert.deepEqual([music?.kick, music?.sub, (music?.draw as { playing: boolean }).playing], ["Paused", "The Neon Foxes. Say “resume the music”.", false]);
  assert.equal(body(await read(playing({ state: "paused" }), { moves: false, adds: false }), "music")?.sub, "The Neon Foxes");
});

test("Up next has six songs with their lengths, counts the rest, and says when they finish only when that's known", async () => {
  const next = body(await read(playing()), "upnext");
  assert.deepEqual([next?.big, next?.sub], ["Paper Lanterns", "Four more after that."]);
  assert.deepEqual(next?.rows, [["Skip to it", "“next song”"], ["Add one", "“play … after this”"], ["These finish", "about 21:10"]]);
  assert.deepEqual((next?.draw as { songs: unknown[] }).songs[0], { title: "Paper Lanterns", by: "Ivy Marlowe", length: "3:12" });
  const lots = body(await read(playing({ next: Array.from({ length: 6 }, () => song("x", { durationMs: null })), more: 14, capped: true, endsAt: null }), { moves: false, adds: false }), "upnext");
  assert.deepEqual([lots?.sub, lots?.rows, (lots?.draw as { songs: { length: string }[] }).songs[5].length], ["At least 19 more after that.", [], ""]);
  assert.equal(moreWords(0, false), "That’s the last one lined up.");
});

test("with nothing queued there's no Up next, and a queue that couldn't be read says so without taking the song down", async () => {
  assert.deepEqual((await read(playing({ next: [] }))).tabs.map((tab) => tab.id), ["music"]);
  const page = await read(playing({ next: null }));
  assert.deepEqual([body(page, "music")?.state, body(page, "upnext")?.state], ["ok", "failed"]);
});

test("nothing playing, not signed in, asked to wait and no answer are four different things", async () => {
  const said = async (given: MusicNow | Error) => { const one = body(await read(given), "music"); return [one?.state, one?.kick, one?.big]; };
  assert.deepEqual(await said(none()), ["empty", "Now playing", "Nothing’s playing"]);
  assert.deepEqual(await said(none({ state: "failed", why: musicWhys.signedOut })), ["empty", "Spotify", "Not signed in"]);
  assert.deepEqual(await said(none({ state: "failed", why: musicWhys.waiting })), ["failed", "Asked to wait", "From Spotify"]);
  assert.deepEqual(await said(none({ state: "failed", why: musicWhys.silent })), ["failed", "No answer", "From Spotify"]);
  assert.deepEqual(await said(new Error("no")), ["failed", "No answer", "From Spotify"]);
  assert.equal(body(await read(none({ state: "failed", why: musicWhys.silent, lastGoodAt: Date.parse("2026-05-12T19:05:00Z") })), "music")?.sub, "It last worked at 20:05. I’ll keep trying.");
});

test("an advert has no name, and it's never called nothing", async () => {
  const music = body(await read(none({ unnamed: true })), "music");
  assert.deepEqual([music?.state, music?.big, music?.sub], ["empty", "Something’s playing", "Spotify hasn’t said what it is. It doesn’t for adverts, so it may be one of those."]);
});

test("Spotify that last answered yesterday says so", async () => {
  assert.equal(body(await read(none({ state: "failed", why: musicWhys.silent, lastGoodAt: Date.parse("2026-05-11T19:05:00Z") })), "music")?.sub, "It last worked at 20:05 yesterday. I’ll keep trying.");
});

test("guests see the song, and a playlist's name is never on the page for anybody", async () => {
  assert.equal(body(await read(playing(), undefined, true), "music")?.big, "Midnight Arcade");
  for (const given of [playing(), playing({ state: "paused" }), none()]) assert.doesNotMatch(JSON.stringify(await read(given, undefined, true)), /“(?:resume|next|play)/, "he turns those down for a guest, so none is offered");
  assert.deepEqual([lengthOf(192_000), lengthOf(3_725_000), lettersOf("“Heroes”"), lettersOf("!!!")], ["3:12", "1:02:05", "H", "♪"]);
});
