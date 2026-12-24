// @ts-check

const longName = "The Extraordinarily Long Song About a Lighthouse Keeper Who Never Slept (Live at the Harbour, 2024 Remaster)";
/** @param {string} id @param {string} name @param {any} body */
const tab = (id, name, body) => ({ id, name, body: { state: "ok", kick: "", sub: "", rows: [], draw: null, ...body } });
/** @param {any[]} tabs @param {any} [more] */
const page = (tabs, more = {}) => ({ kind: "look", id: "music", title: "Now playing", under: "On a speaker", bar: "tabs", at: "2026-05-12T19:32:00.000Z", opens: "music", guest: false, tabs, ...more });
const songs = [["Paper Lanterns", "Ivy Marlowe", "3:12"], ["Run the Lights", "Static Parade", "4:05"], ["Honeycomb Sky", "Lowland Choir", "3:40"], ["Slow Trains", "The Neon Foxes", "5:01"], ["Glass Garden", "Ivy Marlowe", "2:58"], ["Night Ferry", "Static Parade", "3:33"]].map(([title, by, length]) => ({ title, by, length }));
const record = { look: "record", letters: "MA", title: "Midnight Arcade", cover: "/api/spotify/cover/0123456789abcdef", progressMs: 89_000, durationMs: 215_000, playing: true };

const now = tab("music", "Now playing", { kick: "Now playing", big: "Midnight Arcade", sub: "The Neon Foxes", tone: "media", rows: [["Album", "City Lights"], ["From", "a playlist"], ["Volume", "40%"]], draw: record });
const next = tab("upnext", "Up next", { kick: "Up next", big: "Paper Lanterns", sub: "Five more after that.", tone: "media", rows: [["Skip to it", "“next song”"], ["Add one", "“play … after this”"], ["These finish", "about 21:10"]], draw: { look: "queue", songs } });
/** @param {any} body */
const nothing = (body) => page([tab("music", "Now playing", body)], { under: "What’s on Spotify" });

export const full = page([now, next]);
export const plain = page([{ ...now, body: { ...now.body, draw: { ...record, cover: null } } }, next]);
export const paused = page([{ ...now, body: { ...now.body, kick: "Paused", sub: "The Neon Foxes. Say “resume the music”.", tone: "soft", draw: { ...record, playing: false } } }, next]);
export const podcast = page([{ ...now, body: { ...now.body, big: "Why the Tide Goes Out", sub: "A Made-up Podcast", rows: [["From", "a podcast"], ["Volume", "40%"]], draw: { ...record, letters: "WT", title: "Why the Tide Goes Out", cover: null, progressMs: 3_725_000, durationMs: 5_460_000 } } }, { ...next, body: { ...next.body, sub: "That’s the last one lined up.", draw: { look: "queue", songs: songs.slice(0, 1) } } }]);
export const long = page([
  { ...now, body: { ...now.body, big: "The Extraordinarily Long…", sub: "The Extraordinarily Long Band Name, Somebody Else With a Long Name, A Third Person and Their Orchestra", rows: [["Album", "The Extraordinarily Long…"], ["From", "a playlist"], ["Volume", "100%"]], draw: { ...record, letters: "TE", title: longName, cover: null, progressMs: null, durationMs: null } } },
  { ...next, body: { ...next.body, big: "The Extraordinarily Long…", sub: "At least 19 more after that.", draw: { look: "queue", songs: songs.map((one) => ({ title: longName, by: longName, length: "1:02:33" })) } } },
], { under: "On a games console" });
export const empty = nothing({ state: "empty", kick: "Now playing", big: "Nothing’s playing", sub: "Say “play”, then a song or somebody’s name.", tone: "media" });
export const signedout = nothing({ state: "empty", kick: "Spotify", big: "Not signed in", sub: "Sign in on the Spotify page on your phone, and what’s playing turns up here.", tone: "next" });
export const failed = nothing({ state: "failed", kick: "No answer", big: "From Spotify", sub: "It last worked at 20:05. I’ll keep trying.", tone: "stone" });
export const waiting = nothing({ state: "failed", kick: "Asked to wait", big: "From Spotify", sub: "Spotify asked the hub to slow down. I’ll try again by myself.", tone: "stone" });
export const noqueue = page([now, tab("upnext", "Up next", { state: "failed", kick: "No answer", big: "From Spotify’s queue", sub: "I’ll keep trying.", tone: "stone" })]);
