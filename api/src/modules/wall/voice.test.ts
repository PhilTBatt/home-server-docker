import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import { clipKeptMs, clipMs, createWallVoice, listenedMs, mostClipMs, takenWaitMs } from "./voice.js";
import { afterWrong, noClip, noWallListening, noWallTook, notAClip, seqWrong, voiceByJarvis, voiceInGuest, voiceOff, wallVoice } from "./voice-routes.js";

function wavOf(samples: number, rate = 24_000): Buffer {
  const data = samples * 2;
  const wav = Buffer.alloc(44 + data);
  wav.write("RIFF", 0, "latin1");
  wav.writeUInt32LE(36 + data, 4);
  wav.write("WAVE", 8, "latin1");
  wav.write("fmt ", 12, "latin1");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "latin1");
  wav.writeUInt32LE(data, 40);
  for (let at = 44; at < wav.length; at += 2) wav.writeInt16LE(((at / 2) % 200) - 100, at);
  return wav;
}

test("a clip is 16-bit mono WAV as Jarvis writes it, its length worked out from the header, and anything else is refused", () => {
  assert.equal(clipMs(wavOf(24_000)), 1000);
  assert.equal(clipMs(wavOf(8000, 16_000)), 500);
  assert.equal(clipMs(wavOf((mostClipMs / 1000) * 24_000)), mostClipMs);
  assert.equal(clipMs(wavOf((mostClipMs / 1000) * 24_000 + 24)), null, "longer than a sentence could be");
  const stereo = wavOf(100);
  stereo.writeUInt16LE(2, 22);
  const cut = wavOf(100).subarray(0, 100);
  const float = wavOf(100);
  float.writeUInt16LE(3, 20);
  for (const wrong of [Buffer.from("not a wav at all, just some words to fill it out to more than forty-four bytes"), stereo, cut, float, Buffer.alloc(44)]) assert.equal(clipMs(wrong), null);
});

test("only the newest clip is kept, for 20 seconds, and a wait ends as soon as a newer one comes", async () => {
  const voice = createWallVoice();
  assert.deepEqual(voice.news(0), { seq: 0, clip: null });
  assert.deepEqual(voice.add(wavOf(12_000), 1000), { seq: 1, ms: 500 });
  assert.deepEqual(voice.add(wavOf(24_000), 2000), { seq: 2, ms: 1000 });
  assert.equal(voice.clip(1, 2000), null, "an older clip is gone");
  assert.equal(voice.clip(2, 2000)?.length, 44 + 48_000);
  assert.deepEqual(voice.news(2000 + clipKeptMs + 1), { seq: 2, clip: null });
  assert.equal(voice.clip(2, 2000 + clipKeptMs + 1), null);
  const at = { now: 5000 };
  const waiting = voice.wait(2, 10_000, new AbortController().signal, () => at.now);
  voice.add(wavOf(2400), 5000);
  assert.deepEqual(await waiting, { seq: 3, clip: { ms: 100 } });
  assert.deepEqual(await voice.wait(1, 10_000, new AbortController().signal, () => at.now), { seq: 3, clip: { ms: 100 } }, "behind, it answers at once");
  const stop = new AbortController();
  const stopped = voice.wait(3, 10_000, stop.signal, () => at.now);
  stop.abort();
  assert.equal((await stopped).seq, 3);
});

async function voiceApp(options: { on?: boolean; mode?: string | null; logs?: string[] } = {}) {
  const clock = { at: 1_000_000 };
  const mode = { now: options.mode ?? null };
  const app = Fastify(options.logs === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.logs?.push(line) } } });
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  await app.register(wallVoice, { prefix: "/wall/voice", on: options.on ?? true, mode: () => mode.now, now: () => clock.at, waitMs: 30, takenMs: 200 });
  return { app, clock, mode };
}

async function fetchClip(app: Awaited<ReturnType<typeof voiceApp>>["app"], seq: number) {
  for (let tries = 0; tries < 50; tries += 1) {
    const clip = await app.inject({ method: "GET", url: `/wall/voice/clip?seq=${seq}` });
    if (clip.statusCode === 200) return clip;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  throw new Error("the clip never came");
}

async function postTaken(app: Awaited<ReturnType<typeof voiceApp>>["app"], seq: number, wav: Buffer) {
  const posting = app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav" }, payload: wav });
  await fetchClip(app, seq);
  return posting;
}

test("Jarvis posts a clip, the wall hears of it with next and takes it with clip, and both are cached nowhere", async () => {
  const logs: string[] = [];
  const { app, clock } = await voiceApp({ logs });
  const empty = await app.inject({ method: "GET", url: "/wall/voice/next?after=-1" });
  assert.deepEqual([empty.statusCode, empty.json()], [200, { seq: 0, clip: null }]);
  const posting = app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav" }, payload: wavOf(24_000) });
  const news = await app.inject({ method: "GET", url: "/wall/voice/next?after=0" });
  assert.deepEqual(news.json(), { seq: 1, clip: { ms: 1000 } });
  assert.equal(news.headers["cache-control"], "no-store");
  const clip = await app.inject({ method: "GET", url: "/wall/voice/clip?seq=1" });
  assert.deepEqual([clip.statusCode, clip.headers["content-type"], clip.headers["cache-control"], clip.rawPayload.length], [200, "audio/wav", "no-store", 44 + 48_000]);
  const posted = await posting;
  assert.deepEqual([posted.statusCode, posted.json()], [200, { seq: 1, ms: 1000 }], "the post answers once the wall has taken the clip");
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/voice/clip?seq=2" })).json(), noClip);
  clock.at += clipKeptMs + 1;
  assert.equal((await app.inject({ method: "GET", url: "/wall/voice/clip?seq=1" })).statusCode, 404, "an old clip isn't played late");
  const line = logs.find((one) => one.includes("wallVoice"));
  assert.ok(line !== undefined);
  assert.deepEqual(JSON.parse(line).wallVoice, { seq: 1, bytes: 44 + 48_000, ms: 1000, taken: true }, "numbers only");
});

test("next waits for a newer clip, and gives up quietly after its wait", async () => {
  const { app } = await voiceApp();
  const waited = await app.inject({ method: "GET", url: "/wall/voice/next?after=0" });
  assert.deepEqual(waited.json(), { seq: 0, clip: null });
  const asking = app.inject({ method: "GET", url: "/wall/voice/next?after=0" });
  await app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav" }, payload: wavOf(2400) });
  assert.deepEqual((await asking).json(), { seq: 1, clip: { ms: 100 } });
});

test("bad numbers, bad sound and a switched-off hub are refused", async () => {
  const { app } = await voiceApp();
  for (const after of ["", "-2", "1.5", "x", "9999999999"]) assert.deepEqual((await app.inject({ method: "GET", url: `/wall/voice/next?after=${after}` })).json(), afterWrong, after);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/voice/next" })).json(), afterWrong);
  for (const seq of ["0", "-1", "a"]) assert.deepEqual((await app.inject({ method: "GET", url: `/wall/voice/clip?seq=${seq}` })).json(), seqWrong, seq);
  const words = await app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav" }, payload: Buffer.from("x".repeat(100)) });
  assert.deepEqual([words.statusCode, words.json()], [415, notAClip]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/voice", payload: { sound: "no" } })).statusCode, 415);
  const { app: off } = await voiceApp({ on: false });
  for (const [method, url] of [["GET", "/wall/voice/next?after=0"], ["GET", "/wall/voice/clip?seq=1"], ["POST", "/wall/voice"]] as const) {
    const refused = await off.inject({ method, url, ...(method === "POST" ? { headers: { "content-type": "audio/wav" }, payload: wavOf(100) } : {}) });
    assert.deepEqual([refused.statusCode, refused.json()], [404, voiceOff], url);
  }
});

test("in guest mode the hub takes no clip, so Jarvis speaks on the server, and the wall is given none", async () => {
  const { app, mode } = await voiceApp();
  await app.inject({ method: "GET", url: "/wall/voice/next?after=-1" });
  assert.equal((await postTaken(app, 1, wavOf(2400))).statusCode, 200);
  mode.now = "guest";
  const refused = await app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav" }, payload: wavOf(2400) });
  assert.deepEqual([refused.statusCode, refused.json()], [409, voiceInGuest]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/voice/next?after=0" })).json(), { seq: 1, clip: null });
  assert.equal((await app.inject({ method: "GET", url: "/wall/voice/clip?seq=1" })).statusCode, 404);
  mode.now = "normal";
  assert.equal((await app.inject({ method: "GET", url: "/wall/voice/clip?seq=1" })).statusCode, 200);
});

test("with no wall listening the hub takes no clip, so Jarvis speaks on the server: a wall must be waiting on next or have asked in the last 25 seconds", async () => {
  const { app, clock } = await voiceApp();
  const post = () => app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav" }, payload: wavOf(2400) });
  const unheard = await post();
  let seq = 0;
  const taken = () => postTaken(app, (seq += 1), wavOf(2400));
  assert.deepEqual([unheard.statusCode, unheard.json()], [409, noWallListening], "no wall has ever asked");
  assert.equal(listenedMs, 25_000);
  await app.inject({ method: "GET", url: "/wall/voice/next?after=0" });
  assert.equal((await taken()).statusCode, 200, "a wall asked just now");
  clock.at += listenedMs;
  assert.equal((await taken()).statusCode, 200, "25 seconds on, it still counts");
  clock.at += 1;
  assert.deepEqual((await post()).json(), noWallListening, "the projector went off, so he speaks on the server");
  const asking = app.inject({ method: "GET", url: "/wall/voice/next?after=2" });
  await new Promise((resolve) => setTimeout(resolve, 5));
  clock.at += 10 * listenedMs;
  const heard = await taken();
  assert.deepEqual([heard.statusCode, heard.json().seq], [200, 3], "a wall waiting on next is listening, however long it has waited");
  assert.deepEqual((await asking).json(), { seq: 3, clip: { ms: 100 } });
});

test("stop ends his voice on the wall at once: the seq moves on with no clip, a waiting wall hears of it, and the last clip can't be fetched", async () => {
  const { app } = await voiceApp();
  await app.inject({ method: "GET", url: "/wall/voice/next?after=-1" });
  await app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav" }, payload: wavOf(24_000) });
  const asking = app.inject({ method: "GET", url: "/wall/voice/next?after=1" });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const stopped = await app.inject({ method: "POST", url: "/wall/voice/stop" });
  assert.deepEqual([stopped.statusCode, stopped.json()], [200, { seq: 2 }]);
  assert.deepEqual((await asking).json(), { seq: 2, clip: null });
  assert.equal((await app.inject({ method: "GET", url: "/wall/voice/clip?seq=1" })).statusCode, 404);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/voice/stop" })).json(), { seq: 3 }, "stopping when nothing plays does no harm");
  const { app: off } = await voiceApp({ on: false });
  assert.deepEqual((await off.inject({ method: "POST", url: "/wall/voice/stop" })).json(), voiceOff);
});

test("in guest mode next still waits before it answers, so a wall isn't asking over and over", async () => {
  const { app, mode } = await voiceApp();
  mode.now = "guest";
  const started = Date.now();
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/voice/next?after=0" })).json(), { seq: 0, clip: null });
  assert.ok(Date.now() - started >= 25, "it waited its 30 ms");
});

test("a clip no wall takes within 2 seconds is given back: the post answers 409, so Jarvis speaks on the server, and the wall can't play it late", async () => {
  assert.equal(takenWaitMs, 2_000);
  assert.match(noWallTook.error, /no wall is listening/i, "Jarvis reads it as no wall");
  const logs: string[] = [];
  const { app } = await voiceApp({ logs });
  await app.inject({ method: "GET", url: "/wall/voice/next?after=-1" });
  const started = Date.now();
  const untaken = await app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav" }, payload: wavOf(2400) });
  assert.deepEqual([untaken.statusCode, untaken.json()], [409, noWallTook], "the wall's page hung, or it can't play sound");
  assert.ok(Date.now() - started >= 190, "it waited its 200 ms");
  assert.equal((await app.inject({ method: "GET", url: "/wall/voice/clip?seq=1" })).statusCode, 404, "given back, so it's never played after the server spoke it");
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/voice/next?after=-1" })).json(), { seq: 1, clip: null });
  const taken = await postTaken(app, 2, wavOf(2400));
  assert.deepEqual([taken.statusCode, taken.json()], [200, { seq: 2, ms: 100 }]);
  const first = app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav" }, payload: wavOf(2400) });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = postTaken(app, 4, wavOf(4800));
  const [replaced, newest] = await Promise.all([first, second]);
  assert.deepEqual([replaced.statusCode, newest.statusCode], [409, 200], "a clip a newer one replaced before the wall took it is given back");
  const lines = logs.filter((one) => one.includes("wallVoice")).map((one) => JSON.parse(one).wallVoice);
  assert.deepEqual(lines[0], { seq: 1, bytes: 44 + 4800, ms: 100, taken: false }, "numbers only");
  assert.deepEqual(lines[1], { seq: 2, bytes: 44 + 4800, ms: 100, taken: true });
});

test("only Jarvis, or the hub's token he uses without his own, sends his voice to the wall or stops it: the phone's login and the wall's token are refused, and the wall hears nothing", async () => {
  const { app } = await voiceApp();
  await app.inject({ method: "GET", url: "/wall/voice/next?after=-1" });
  for (const caller of ["login", "wall", "deckbuilder", "location", "none"] as Caller[]) {
    const clip = await app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav", "x-test-caller": caller }, payload: wavOf(2400) });
    assert.deepEqual([clip.statusCode, clip.json()], [403, voiceByJarvis], caller);
    const stop = await app.inject({ method: "POST", url: "/wall/voice/stop", headers: { "x-test-caller": caller } });
    assert.deepEqual([stop.statusCode, stop.json()], [403, voiceByJarvis], caller);
  }
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/voice/next?after=-1", headers: { "x-test-caller": "wall" } })).json(), { seq: 0, clip: null });
  let seq = 0;
  for (const caller of ["jarvis", "hub"] as Caller[]) {
    const posting = app.inject({ method: "POST", url: "/wall/voice", headers: { "content-type": "audio/wav", "x-test-caller": caller }, payload: wavOf(2400) });
    seq += 1;
    await fetchClip(app, seq);
    assert.equal((await posting).statusCode, 200, caller);
    seq += 1;
    assert.deepEqual((await app.inject({ method: "POST", url: "/wall/voice/stop", headers: { "x-test-caller": caller } })).json(), { seq }, caller);
  }
});
