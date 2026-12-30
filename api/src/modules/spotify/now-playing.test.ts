import assert from "node:assert/strict";
import { test } from "node:test";
import { deviceWord } from "../wall/picture.js";
import { SpotifyProblem } from "./auth.js";
import type { Item, Playing, SpotifyClient } from "./client.js";
import { contextOf, createMusicNow, finishesAt, forgetting, musicFailedMs, musicKeptMs, musicWhys } from "./now-playing.js";

const song = (n: number, durationMs: number | null = 200_000): Item => ({ kind: "track", name: `Song ${n}`, by: ["The Testers"], album: `Album ${n}`, uri: `spotify:track:${n}`, durationMs });
const playing = (more: Partial<Playing> = {}): Playing => ({ active: true, playing: true, item: song(0), progressMs: 50_000, device: { id: "speaker1", name: "Somebody's room", type: "speaker", active: true, volumePercent: 40, supportsVolume: true, restricted: false, privateSession: false }, shuffle: false, repeat: "off", context: { kind: "playlist", uri: "spotify:playlist:x" }, ...more });
const volume = (percent: number | null, id = "speaker1") => ({ ...(playing().device as NonNullable<Playing["device"]>), id, volumePercent: percent });

function setUp(answers: { playing?: () => Playing | Promise<Playing>; next?: () => Item[] | Promise<Item[]> } = {}) {
  const state = { ms: 1_000_000, dipped: false, playing: answers.playing ?? (() => playing()), next: answers.next ?? (() => [song(1), song(2)]) };
  const asked = { playing: 0, queue: 0 };
  const client = {
    playing: async () => (asked.playing++, state.playing()),
    queue: async () => (asked.queue++, { current: null, next: await state.next() }),
  };
  const music = createMusicNow({ client, dip: { state: () => ({ dipped: state.dipped, line: "", at: null }) }, covers: { idFor: (uri) => (uri === "spotify:track:0" ? "00000000000000aa" : null) }, deviceWord, now: () => state.ms });
  return { music, state, asked };
}

test("what's playing comes with its album, its cover's id, the volume, where from in words, and never the speaker's or the playlist's name", async () => {
  const { music } = setUp();
  const read = await music.read();
  assert.deepEqual(read, {
    state: "playing",
    why: null,
    at: 1_000_000,
    lastGoodAt: 1_000_000,
    song: { title: "Song 0", by: "The Testers", album: "Album 0", durationMs: 200_000, cover: "00000000000000aa" },
    progressMs: 50_000,
    volume: 40,
    device: "a speaker",
    context: "From a playlist",
    next: [1, 2].map((n) => ({ title: `Song ${n}`, by: "The Testers", album: `Album ${n}`, durationMs: 200_000, cover: null })),
    more: 0,
    capped: false,
    endsAt: 1_000_000 + 150_000 + 400_000,
  });
  assert.doesNotMatch(JSON.stringify(read), /Somebody|spotify:/);
});

test("something Spotify won't name, like an advert, is playing without a song, and nothing on at all isn't", async () => {
  const advert = await setUp({ playing: () => playing({ item: null }) }).music.read();
  assert.deepEqual([advert.state, advert.song, advert.unnamed], ["nothing", null, true]);
  assert.equal("unnamed" in (await setUp({ playing: () => playing({ item: null, playing: false }) }).music.read()), false);
  assert.equal("unnamed" in (await setUp({ playing: () => playing({ active: false, playing: false, item: null }) }).music.read()), false);
});

test("every screen shares one answer: Spotify is asked once in fifteen seconds, and the song still moves on between", async () => {
  const { music, state, asked } = setUp();
  await Promise.all([music.read(), music.read(), music.playing(), music.queue()]);
  state.ms += 10_000;
  assert.equal((await music.read()).progressMs, 60_000);
  assert.equal((await music.playing()).progressMs, 60_000);
  assert.deepEqual(asked, { playing: 1, queue: 1 });
  state.ms += musicKeptMs;
  await music.read();
  assert.deepEqual(asked, { playing: 2, queue: 2 });
});

test("a song that ends inside those fifteen seconds is asked about again, and so is one after he skips it", async () => {
  const { music, state, asked } = setUp({ playing: () => playing({ progressMs: 195_000 }) });
  await music.read();
  state.ms += 4_000;
  await music.read();
  assert.equal(asked.playing, 1);
  state.ms += 2_000;
  await music.read();
  assert.equal(asked.playing, 2);
  music.forget();
  await music.read();
  assert.equal(asked.playing, 3);
});

test("a change made through the hub forgets the kept answer, whether or not Spotify took it", async () => {
  let forgot = 0;
  const client = forgetting({ next: async () => ({ done: true }), pause: async () => Promise.reject(new Error("no")), playing: async () => playing() } as unknown as SpotifyClient, () => forgot++);
  await client.next(undefined);
  await assert.rejects(client.pause(undefined));
  await client.playing();
  assert.equal(forgot, 2);
});

test("paused, nothing on, not signed in and asked to wait are four different things", async () => {
  const paused = await setUp({ playing: () => playing({ playing: false }) }).music.read();
  assert.deepEqual([paused.state, paused.song?.title, paused.endsAt], ["paused", "Song 0", null]);
  const idle = setUp({ playing: () => playing({ active: false, item: null, playing: false }) });
  assert.deepEqual([(await idle.music.read()).state, idle.asked.queue], ["nothing", 0]);
  for (const [error, why] of [[new SpotifyProblem(409, "private words"), musicWhys.signedOut], [new SpotifyProblem(429, "x", 30), musicWhys.waiting], [new SpotifyProblem(403, "x"), musicWhys.refused], [new SpotifyProblem(502, "x"), musicWhys.silent], [new Error("secret"), musicWhys.silent]] as const) {
    const { music } = setUp({ playing: () => Promise.reject(error) });
    const read = await music.read();
    assert.deepEqual([read.state, read.why, read.song], ["failed", why, null]);
  }
});

test("a failed read is kept half a minute before Spotify is asked again, and says when it last worked", async () => {
  const { music, state, asked } = setUp();
  await music.read();
  state.playing = () => {
    throw new SpotifyProblem(502, "x");
  };
  state.ms += musicKeptMs;
  const failed = await music.read();
  assert.deepEqual([failed.state, failed.lastGoodAt], ["failed", 1_000_000]);
  state.ms += musicKeptMs + 1;
  await music.read();
  assert.equal(asked.playing, 2);
  state.ms += musicFailedMs;
  await music.read();
  assert.equal(asked.playing, 3);
});

test("while his voice has turned the music down, the volume shown is the one from before, for the same speaker only", async () => {
  const { music, state } = setUp();
  await music.read();
  state.dipped = true;
  state.playing = () => playing({ device: volume(12) });
  state.ms += musicKeptMs;
  assert.equal((await music.read()).volume, 40);
  state.playing = () => playing({ device: volume(12, "speaker2") });
  state.ms += musicKeptMs;
  assert.equal((await music.read()).volume, null);
  state.dipped = false;
  state.playing = () => playing({ device: volume(55) });
  state.ms += musicKeptMs;
  assert.equal((await music.read()).volume, 55);
  const fresh = setUp({ playing: () => playing({ device: volume(12) }) });
  fresh.state.dipped = true;
  assert.equal((await fresh.music.read()).volume, null, "with nothing from before, it's left out");
});

test("an answer Spotify gave while the music was turned down never gives its volume as the real one, even once it's back up", async () => {
  const { music, state } = setUp();
  await music.read();
  state.dipped = true;
  state.playing = () => playing({ device: volume(12) });
  state.ms += musicKeptMs;
  await music.playing();
  state.dipped = false;
  state.playing = () => playing();
  state.ms += 5_000;
  assert.equal((await music.read()).volume, 40);
  state.dipped = true;
  state.playing = () => playing({ device: volume(12) });
  state.ms += musicKeptMs;
  assert.equal((await music.read()).volume, 40);
  const fresh = setUp({ playing: () => playing({ device: volume(12) }) });
  fresh.state.dipped = true;
  await fresh.music.playing();
  fresh.state.dipped = false;
  assert.equal((await fresh.music.read()).volume, null, "with nothing from before, it's left out until Spotify is asked again");
});

test("up next is six songs with their lengths and how many more; when it can't be read it's null, not empty", async () => {
  const { music } = setUp({ next: () => Array.from({ length: 20 }, (_, n) => song(n + 1)) });
  const read = await music.read();
  assert.deepEqual([read.next?.length, read.more, read.capped, read.endsAt], [6, 14, true, null]);
  const broken = await setUp({ next: () => Promise.reject(new Error("no")) }).music.read();
  assert.deepEqual([broken.state, broken.next, broken.endsAt], ["playing", null, null]);
});

test("when these finish is only said when it can be known", () => {
  assert.equal(finishesAt(playing(), [song(1)], 1000), 1000 + 150_000 + 200_000);
  for (const [read, next] of [[playing({ repeat: "context" }), []], [playing({ repeat: null }), []], [playing({ playing: false }), []], [playing({ progressMs: null }), []], [playing({ item: song(0, null) }), []], [playing(), [song(1, null)]], [playing(), null], [playing(), Array.from({ length: 20 }, (_, n) => song(n))]] as const) assert.equal(finishesAt(read, next as Item[] | null, 1000), null);
});

test("where a song is from is one of four fixed phrases, or left out", () => {
  assert.deepEqual(["album", "artist", "show", "collection", "constructor"].map((kind) => contextOf({ context: { kind, uri: "x" } })), ["From an album", "From an artist", "From a podcast", null, null]);
  assert.equal(contextOf({ context: null }), null);
});
