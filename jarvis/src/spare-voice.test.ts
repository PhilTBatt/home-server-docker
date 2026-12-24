import assert from "node:assert/strict";
import { test } from "node:test";
import { onlineTroubles, OnlineVoiceProblem, type OnlineTrouble } from "./online-voice.js";
import { awayKnownMs, createRests, firstRestMs, headStartMs, lateMs, longRestMs, nextRestMs, NothingSent, OnlineResting, spareVoice } from "./spare-voice.js";
import { soundFor, type SpeechEngine } from "./speech.js";

type Asked = { words: string; signal: AbortSignal; started: () => void; give(byte: number): void; fail(error: unknown): void };

function byHand(name: string, sampleRate = 24_000) {
  const asked: Asked[] = [];
  let checks: () => Promise<void> = async () => {};
  const engine = (started: () => void): SpeechEngine => ({
    name,
    sampleRate,
    splitsSentences: false,
    async *speak(text, signal) {
      for await (const words of text) {
        yield await new Promise<Uint8Array>((resolve, reject) => {
          asked.push({ words, signal, started, give: (byte) => resolve(new Uint8Array(8).fill(byte)), fail: reject });
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      }
    },
    check: () => checks(),
  });
  return { asked, engine, checking: (job: () => Promise<void>) => (checks = job) };
}

function setUp(headStart = 20, late = 5_000) {
  const online = byHand("ElevenLabs");
  const anyway: boolean[] = [];
  const kokoro = byHand("Kokoro");
  const seen = { slow: 0, stepped: [] as OnlineTrouble[] };
  const engine = spareVoice({ online: (started, tried = false) => (anyway.push(tried), online.engine(started)), spare: kokoro.engine(() => {}), slow: () => void seen.slow++, stepped: (trouble) => void seen.stepped.push(trouble), headStartMs: headStart, lateMs: late });
  return { online, kokoro, seen, engine, anyway };
}

const never = () => new AbortController().signal;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(ready: () => boolean): Promise<void> {
  for (let tries = 0; !ready() && tries < 400; tries++) await pause(5);
  assert.ok(ready(), "it never happened");
}

test("while the online voice starts in time and keeps coming, Kokoro is never asked", async () => {
  const { online, kokoro, seen, engine } = setUp();
  const sound = soundFor(engine, "Good evening.", never());
  await until(() => online.asked.length === 1);
  online.asked[0].started();
  await pause(60);
  online.asked[0].give(1);
  assert.deepEqual(await sound, new Uint8Array(8).fill(1));
  assert.deepEqual([kokoro.asked.length, seen.slow, seen.stepped], [0, 0, []]);
  assert.deepEqual([headStartMs, lateMs], [500, 500]);
});

test("a sentence the online voice can't say is said whole by Kokoro, once, and the reason is passed on", async () => {
  for (const trouble of onlineTroubles) {
    const { online, kokoro, seen, engine } = setUp();
    const sound = soundFor(engine, "Good evening.", never());
    await until(() => online.asked.length === 1);
    online.asked[0].fail(new OnlineVoiceProblem(trouble, "x"));
    await until(() => kokoro.asked.length === 1);
    kokoro.asked[0].give(2);
    assert.deepEqual(await sound, new Uint8Array(8).fill(2));
    assert.deepEqual([online.asked.length, kokoro.asked.map((one) => one.words), seen.slow, seen.stepped], [1, ["Good evening."], 0, [trouble]]);
  }
});

test("nothing sent in a lockdown is Kokoro speaking, and not trouble; anything unexpected counts as away", async () => {
  for (const [error, stepped] of [[new NothingSent(), []], [new Error("odd"), ["away"]]] as const) {
    const { online, kokoro, seen, engine } = setUp();
    const sound = soundFor(engine, "Good evening.", never());
    await until(() => online.asked.length === 1);
    online.asked[0].fail(error);
    await until(() => kokoro.asked.length === 1);
    kokoro.asked[0].give(2);
    await sound;
    assert.deepEqual(seen.stepped, stepped);
  }
});

test("with no sound after the head start both make it: Kokoro ready first is used and the online one called off", async () => {
  const { online, kokoro, seen, engine } = setUp();
  const sound = soundFor(engine, "Good evening.", never());
  await until(() => kokoro.asked.length === 1);
  assert.equal(online.asked[0].signal.aborted, false);
  kokoro.asked[0].give(2);
  assert.deepEqual(await sound, new Uint8Array(8).fill(2));
  assert.equal(online.asked[0].signal.aborted, true);
  assert.deepEqual([seen.slow, seen.stepped], [1, ["away"]]);
});

test("a voice that has begun but isn't whole in time loses its lead: Kokoro starts too, and whichever is whole first is used", async () => {
  for (const winner of ["online", "spare"] as const) {
    const { online, kokoro, seen, engine } = setUp(5_000, 20);
    const sound = soundFor(engine, "Good evening.", never());
    await until(() => online.asked.length === 1);
    await pause(40);
    assert.equal(kokoro.asked.length, 0, "it hasn't begun, so it's the head start that counts");
    online.asked[0].started();
    await until(() => kokoro.asked.length === 1);
    if (winner === "online") online.asked[0].give(1);
    else kokoro.asked[0].give(2);
    assert.deepEqual(await sound, new Uint8Array(8).fill(winner === "online" ? 1 : 2));
    assert.equal((winner === "online" ? kokoro : online).asked[0].signal.aborted, true);
    assert.deepEqual([seen.slow, seen.stepped], winner === "online" ? [0, []] : [1, ["away"]], "being slower than Kokoro counts towards a rest");
  }
});

test("with Kokoro down, an online voice that was only resting is tried anyway; one with a bad key, or that has just been tried, isn't", async () => {
  const { online, kokoro, engine, anyway } = setUp();
  const sound = soundFor(engine, "Good evening.", never());
  await until(() => online.asked.length === 1);
  online.asked[0].fail(new OnlineResting("away", "x"));
  await until(() => kokoro.asked.length === 1);
  kokoro.asked[0].fail(new Error("Kokoro is down"));
  await until(() => online.asked.length === 2);
  online.asked[1].give(1);
  assert.deepEqual([await sound, anyway], [new Uint8Array(8).fill(1), [false, true]]);
  for (const why of [new OnlineResting("key", "x"), new OnlineVoiceProblem("away", "x")]) {
    const lost = setUp();
    const silent = assert.rejects(soundFor(lost.engine, "Good evening.", never()), { message: "Kokoro is down" });
    await until(() => lost.online.asked.length === 1);
    lost.online.asked[0].fail(why);
    await until(() => lost.kokoro.asked.length === 1);
    lost.kokoro.asked[0].fail(new Error("Kokoro is down"));
    await silent;
    assert.equal(lost.online.asked.length, 1);
  }
  const both = setUp();
  const nothing = assert.rejects(soundFor(both.engine, "Good evening.", never()), { message: "Kokoro is down" });
  await until(() => both.online.asked.length === 1);
  both.online.asked[0].fail(new OnlineResting("away", "x"));
  await until(() => both.kokoro.asked.length === 1);
  both.kokoro.asked[0].fail(new Error("Kokoro is down"));
  await until(() => both.online.asked.length === 2);
  both.online.asked[1].fail(new OnlineVoiceProblem("away", "x"));
  await nothing;
});

test("a miss is old news a few minutes after its rest is over, and is forgotten; a bad key isn't", () => {
  let at = 1_000;
  const rests = createRests(() => at);
  rests.failed("away");
  at += awayKnownMs - 1;
  assert.equal(rests.trouble(), "away");
  at += 1;
  assert.equal(rests.trouble(), null);
  rests.failed("away");
  assert.equal(rests.resting(), null, "a miss long ago isn't the first of two in a row");
  rests.failed("away");
  at += firstRestMs + awayKnownMs - 1;
  assert.equal(rests.trouble(), "away");
  at += 1;
  assert.equal(rests.trouble(), null);
  rests.failed("key");
  at += longRestMs * 10;
  assert.equal(rests.trouble(), "key");
});

test("and the online voice ready first is used, with Kokoro called off and nothing said about it", async () => {
  const { online, kokoro, seen, engine } = setUp();
  const sound = soundFor(engine, "Good evening.", never());
  await until(() => kokoro.asked.length === 1);
  online.asked[0].started();
  online.asked[0].give(1);
  assert.deepEqual(await sound, new Uint8Array(8).fill(1));
  assert.equal(kokoro.asked[0].signal.aborted, true);
  assert.deepEqual([seen.slow, seen.stepped], [0, []]);
});

test("after a head start, the online voice failing leaves Kokoro's sentence to finish, not to start again", async () => {
  const { online, kokoro, seen, engine } = setUp();
  const sound = soundFor(engine, "Good evening.", never());
  await until(() => kokoro.asked.length === 1);
  online.asked[0].fail(new OnlineVoiceProblem("away", "x"));
  await pause(10);
  kokoro.asked[0].give(2);
  assert.deepEqual(await sound, new Uint8Array(8).fill(2));
  assert.deepEqual([kokoro.asked.length, kokoro.asked[0].signal.aborted, seen.slow, seen.stepped], [1, false, 0, ["away"]]);
});

test("Kokoro failing after a head start waits for the online voice, and only when both fail does Kokoro's own error go up", async () => {
  const saved = setUp();
  const sound = soundFor(saved.engine, "Good evening.", never());
  await until(() => saved.kokoro.asked.length === 1);
  saved.kokoro.asked[0].fail(new Error("Kokoro replied 500"));
  await pause(10);
  saved.online.asked[0].give(1);
  assert.deepEqual(await sound, new Uint8Array(8).fill(1));
  const lost = setUp();
  const silent = soundFor(lost.engine, "Good evening.", never());
  const refused = assert.rejects(silent, { message: "Kokoro replied 500" });
  await until(() => lost.kokoro.asked.length === 1);
  lost.kokoro.asked[0].fail(new Error("Kokoro replied 500"));
  await pause(10);
  lost.online.asked[0].fail(new OnlineVoiceProblem("away", "x"));
  await refused;
  assert.deepEqual(lost.seen.stepped, []);
});

test("cutting him off stops whichever is speaking, never starts the other, and isn't a failure", async () => {
  const early = setUp();
  const off = new AbortController();
  const cut = assert.rejects(soundFor(early.engine, "Good evening.", off.signal), { message: "cut off" });
  await until(() => early.online.asked.length === 1);
  off.abort(new Error("cut off"));
  await cut;
  await pause(60);
  assert.deepEqual([early.online.asked[0].signal.aborted, early.kokoro.asked.length, early.seen.slow, early.seen.stepped], [true, 0, 0, []]);
  const both = setUp();
  const later = new AbortController();
  const stopped = assert.rejects(soundFor(both.engine, "Good evening.", later.signal), { message: "cut off" });
  await until(() => both.kokoro.asked.length === 1);
  later.abort(new Error("cut off"));
  await stopped;
  assert.deepEqual([both.online.asked[0].signal.aborted, both.kokoro.asked[0].signal.aborted, both.seen.slow, both.seen.stepped], [true, true, 0, []]);
});

test("each piece gives one whole sound, in order, at the rate both of them make, and an empty piece none", async () => {
  const { online, engine } = setUp(5_000);
  async function* pieces() {
    yield "One.";
    yield "  ";
    yield "Two.";
  }
  const heard: number[][] = [];
  const over = (async () => {
    for await (const sound of engine.speak(pieces(), never())) heard.push([...sound]);
  })();
  await until(() => online.asked.length === 1);
  online.asked[0].give(1);
  await until(() => online.asked.length === 2);
  online.asked[1].give(2);
  await over;
  assert.deepEqual(heard, [Array(8).fill(1), Array(8).fill(2)]);
  assert.deepEqual([engine.name, engine.sampleRate, engine.splitsSentences], ["ElevenLabs", 24_000, false]);
});

test("he has a voice if either is fine, and with neither the reason is Kokoro's", async () => {
  const bad = (why: string) => () => Promise.reject(new Error(why));
  const { online, kokoro, engine } = setUp();
  await engine.check(never());
  online.checking(bad("no key"));
  await engine.check(never());
  kokoro.checking(bad("Couldn't reach Kokoro"));
  await assert.rejects(engine.check(never()), { message: "Couldn't reach Kokoro" });
  online.checking(async () => {});
  await engine.check(never());
});

test("one miss is tried again at once; two in a row rest it a minute, and then five at a time until it works", () => {
  let at = 0;
  const rests = createRests(() => at);
  assert.deepEqual([rests.resting(), rests.trouble()], [null, null]);
  rests.failed("away");
  assert.deepEqual([rests.resting(), rests.trouble()], [null, "away"]);
  rests.failed("away");
  assert.equal(rests.resting(), "away");
  at += firstRestMs - 1;
  assert.equal(rests.resting(), "away");
  at += 1;
  assert.deepEqual([rests.resting(), rests.trouble()], [null, "away"]);
  rests.failed("away");
  at += nextRestMs - 1;
  assert.equal(rests.resting(), "away");
  at += 1;
  assert.equal(rests.resting(), null);
  rests.worked();
  assert.equal(rests.trouble(), null);
  rests.failed("away");
  assert.equal(rests.resting(), null);
  assert.deepEqual([firstRestMs, nextRestMs, longRestMs], [60_000, 300_000, 600_000]);
});

test("a bad key, an empty plan or a lost voice rests it ten minutes at once, or until something works", () => {
  for (const trouble of ["key", "plan", "voice-gone"] as const) {
    let at = 5;
    const rests = createRests(() => at);
    rests.failed(trouble);
    at += longRestMs - 1;
    assert.equal(rests.resting(), trouble);
    at += 1;
    assert.equal(rests.resting(), null);
    rests.failed(trouble);
    rests.worked();
    assert.equal(rests.resting(), null);
  }
});
