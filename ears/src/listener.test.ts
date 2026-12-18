import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { EarsState } from "./ears.js";
import { frameBytes, frameLevel } from "./levels.js";
import { backgroundMs, beforeMs, behindBytes, checkMs, checkSpanMs, checkSpeechMs, createListener, createRecent, cutInMs, howToRestart, micGaveUpProblem, micQuietMs, micQuietProblem, micReopeningProblem, micReopens, notListening, gapMs, holdMs, lateMs, longestPieceBytes, noChatWaiting, noRoomYet, presenceMs, retryMs, roomFrames, soundAround, soundBytes, stillSpeaking, stillSpeakingPress, wholeMsBytes, wakeHost, wakeOff, wakePort, wakeWord, type Listener, type ListenerDeps } from "./listener.js";
import type { Recording, Stopped } from "./recorder.js";
import type { Detector } from "./silero.js";
import type { By, Tap } from "./tap.js";
import type { WyomingEvent } from "./wyoming.js";
import type { WyomingConnection } from "./wyoming-client.js";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const stillOpen = new Set<() => unknown>();

afterEach(async () => {
  const closing = [...stillOpen];
  stillOpen.clear();
  for (const close of closing) await Promise.resolve().then(close).catch(() => {});
});

async function until(done: () => boolean, ms = 2000): Promise<void> {
  const began = performance.now();
  while (!done()) {
    if (performance.now() - began > ms) throw new Error("waited too long");
    await pause(2);
  }
}

type FakeStream = Recording & { onSound: (sound: Buffer) => void; stopped: string[]; die(reason: string): void; finish(): void };

function fakeDetector() {
  const sent: WyomingEvent[] = [];
  const arrived: (WyomingEvent | null)[] = [];
  let waiting: (() => void) | null = null;
  let closed = false;
  let behind = 0;
  const connection: WyomingConnection = {
    send(event) {
      if (closed) return Promise.reject(new Error("The connection is closed"));
      sent.push(event);
      return Promise.resolve();
    },
    next() {
      return new Promise((resolve, reject) => {
        const check = () => {
          if (arrived.length > 0) resolve(arrived.shift() as WyomingEvent | null);
          else if (closed) reject(new Error("closed at this end"));
          else waiting = check;
        };
        check();
      });
    },
    buffered: () => behind,
    close() {
      closed = true;
      const waiter = waiting;
      waiting = null;
      waiter?.();
    },
  };
  return {
    connection,
    sent,
    types: () => sent.map((event) => event.type),
    say(event: WyomingEvent | null) {
      arrived.push(event);
      const waiter = waiting;
      waiting = null;
      waiter?.();
    },
    detect(lateBy = 0) {
      let since = 0;
      for (const event of sent) {
        if (event.type === "audio-start") since = 0;
        if (event.type === "audio-chunk") since += event.payload?.length ?? 0;
      }
      this.say({ type: "detection", data: { name: "hey_jarvis", timestamp: Math.max(0, Math.floor(since / 32) - 100 - lateBy) }, payload: null });
    },
    behind(bytes: number) {
      behind = bytes;
    },
    get closed() {
      return closed;
    },
  };
}

function setUp(options: Partial<ListenerDeps> & { failConnects?: number; slowStop?: boolean } = {}) {
  const lines: string[] = [];
  const streams: FakeStream[] = [];
  const detectors: ReturnType<typeof fakeDetector>[] = [];
  const failed: string[] = [];
  const started: By[] = [];
  const earsState: { state: EarsState } = { state: "idle" };
  let changes = 0;
  let connects = 0;
  let listener: Listener | null = null;
  const taps: Recording[] = [];
  const created = createListener({
    ears: () => ({
      state: () => earsState.state,
      start(by, over) {
        started.push(by);
        if (earsState.state !== "idle" && !(over === true && earsState.state === "working")) return { ok: false, error: `ears is ${earsState.state}` };
        earsState.state = "recording";
        taps.push((listener as Listener).tap(by));
        return { ok: true };
      },
      fail(why) {
        failed.push(why);
        if (earsState.state === "idle" || earsState.state === "working") earsState.state = "failed";
      },
    }),
    stream(onSound) {
      let finish: (stopped: Stopped) => void = () => {};
      const ended = new Promise<Stopped>((resolve) => (finish = resolve));
      const stopped: string[] = [];
      const end = (reason: string, failedEnd: boolean) => finish({ reason, failed: failedEnd, bytes: 0, ms: 0, sound: new Uint8Array(0) });
      const made: FakeStream = {
        pid: 99,
        ended,
        onSound,
        stopped,
        stop(reason) {
          stopped.push(reason);
          if (!(options.slowStop ?? false)) end(reason, false);
          return ended;
        },
        die: (reason) => end(reason, true),
        finish: () => end(stopped[0] ?? "x", false),
      };
      streams.push(made);
      return made;
    },
    async connect() {
      connects++;
      if (connects <= (options.failConnects ?? 0)) throw new Error("Couldn't reach the Wyoming server at openwakeword:10400 (ENOTFOUND)");
      const detector = fakeDetector();
      detectors.push(detector);
      return detector.connection;
    },
    log: (line) => lines.push(line),
    changed: () => void changes++,
    presenceMs: 60,
    holdMs: 300,
    gapMs: 60,
    retryMs: 60,
    settleMs: 0,
    quietForMs: 200,
    startWithinMs: 1000,
    ...options,
  });
  listener = created;
  stillOpen.add(() => {
    for (const stream of streams) stream.finish();
    return created.close();
  });
  const closing = created.close.bind(created);
  created.close = async () => {
    for (const tap of taps) await tap.stop("the test is over");
    await closing();
  };
  const original = created.tap.bind(created);
  created.tap = (by) => {
    const made = original(by);
    taps.push(made);
    return made;
  };
  const sound = (level: number, frames = 1) => {
    const piece = Buffer.alloc(frameBytes * frames);
    for (let index = 0; index < piece.length / 2; index++) piece.writeInt16LE(index % 2 === 0 ? level : -level, index * 2);
    return piece;
  };
  const connected = async (count = 1) => {
    await until(() => detectors.length >= count && detectors[count - 1].sent.length >= 1, 5000);
    await pause(1);
  };
  return { listener: created, lines, streams, detectors, failed, started, earsState, sound, connected, taps, changes: () => changes, connects: () => connects };
}

test("ears listens for hey_jarvis on openwakeword's port 10400, and these are its timings", () => {
  assert.deepEqual([wakeWord, wakeHost, wakePort], ["hey_jarvis", "openwakeword", 10400]);
  assert.deepEqual([retryMs, presenceMs, holdMs, gapMs, beforeMs, backgroundMs, behindBytes, lateMs], [5000, 5000, 15000, 500, 500, 3000, 64000, 2000]);
  assert.deepEqual(wakeOff, { on: false, listening: false, held: false, problem: null, late: { count: 0, behindMs: null } });
});

test("nothing is opened until a Jarvis chat waits, and then the microphone opens and the wake-word server is asked for hey_jarvis", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, lines } = setUp();
  listener.update();
  await pause(20);
  assert.deepEqual([streams.length, detectors.length], [0, 0]);
  assert.deepEqual(listener.view(), { on: true, listening: false, held: false, problem: null, late: { count: 0, behindMs: null } });
  const done = listener.waiting();
  await connected(1);
  assert.equal(streams.length, 1);
  assert.deepEqual(detectors[0].sent[0], { type: "detect", data: { names: ["hey_jarvis"] }, payload: null });
  assert.deepEqual(lines, ["The microphone is open."]);
  done();
  done();
  await listener.close();
});

test("another wake word can be asked for", { timeout: 5_000 }, async () => {
  const { listener, connected, detectors } = setUp({ word: "hey_mycroft" });
  listener.waiting();
  await connected(1);
  assert.deepEqual(detectors[0].sent[0].data, { names: ["hey_mycroft"] });
  await listener.close();
});

test("sound is fed to the wake-word server between an audio-start and the next audio-stop, as 16-bit mono at 16,000 Hz", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound } = setUp();
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(100));
  streams[0].onSound(sound(100));
  const format = { rate: 16000, width: 2, channels: 1 };
  assert.deepEqual(detectors[0].types(), ["detect", "audio-start", "audio-chunk", "audio-chunk"]);
  assert.deepEqual([detectors[0].sent[1].data, detectors[0].sent[2].data, detectors[0].sent[2].payload?.length], [format, format, frameBytes]);
  assert.equal(listener.view().listening, true);
  await listener.close();
});

test("an odd byte, and anything short of a whole millisecond, waits for the next piece, so the server only gets whole milliseconds, a second at most at a time, in order and nothing lost", { timeout: 5_000 }, async () => {
  assert.deepEqual([wholeMsBytes, longestPieceBytes], [32, 32_000]);
  const { listener, connected, streams, detectors } = setUp();
  listener.waiting();
  await connected(1);
  const all: number[] = [];
  let next = 0;
  for (const size of [3, 1, 1, 33, 61, 3_500, 70_001]) {
    const piece = Buffer.alloc(size);
    for (let index = 0; index < size; index++) piece[index] = (next + index) % 251;
    next += size;
    all.push(...piece);
    streams[0].onSound(piece);
  }
  const chunks = detectors[0].sent.filter((event) => event.type === "audio-chunk").map((event) => event.payload as Uint8Array);
  assert.equal(chunks.every((chunk) => chunk.length % 32 === 0 && chunk.length > 0 && chunk.length <= 32_000), true, chunks.map((chunk) => chunk.length).join(","));
  const sent = chunks.flatMap((chunk) => [...chunk]);
  assert.equal(sent.length, all.length - (all.length % 32));
  assert.deepEqual(sent, all.slice(0, sent.length));
  await listener.close();
});

test("what's left short of a millisecond when listening pauses isn't sent after it starts again", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors } = setUp();
  listener.waiting();
  await connected(1);
  streams[0].onSound(Buffer.alloc(40, 7));
  listener.hold("a1");
  listener.release("a1");
  await pause(80);
  streams[0].onSound(Buffer.alloc(32, 9));
  const last = detectors[0].sent.at(-1);
  assert.deepEqual([detectors[0].types().slice(-2), [...(last?.payload as Uint8Array)]], [["audio-start", "audio-chunk"], Array(32).fill(9)]);
  await listener.close();
});

test("ears counts only the sound openWakeWord has been sent, not a leftover it's still holding, when it judges how late a detection is", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, earsState } = setUp();
  listener.waiting();
  await connected(1);
  for (let piece = 0; piece < 30; piece++) streams[0].onSound(Buffer.alloc(3_200, 0));
  streams[0].onSound(Buffer.alloc(40, 0));
  const theirs = detectors[0].sent.filter((event) => event.type === "audio-chunk").reduce((bytes, event) => bytes + (event.payload as Uint8Array).length, 0) / 32;
  detectors[0].say({ type: "detection", data: { name: "hey_jarvis", timestamp: theirs - lateMs + 0.1 }, payload: null });
  await until(() => earsState.state === "recording");
  earsState.state = "idle";
  await listener.close();
});

test("after a long stretch of pieces that aren't whole milliseconds, openWakeWord's clock, which adds up each piece rounded down to a millisecond, still agrees with ears's, so a detection isn't taken as late", { timeout: 15_000 }, async () => {
  const { listener, connected, streams, detectors, earsState, lines } = setUp({ settleMs: 800, startWithinMs: 5_000 });
  listener.waiting();
  await connected(1);
  const piece = Buffer.alloc(3_410);
  for (let index = 0; index < piece.length / 2; index++) piece.writeInt16LE(index % 2 === 0 ? 40 : -40, index * 2);
  for (let sent = 0; sent < 32_000 * 60 * 15; sent += piece.length) streams[0].onSound(piece);
  const theirs = detectors[0].sent.filter((event) => event.type === "audio-chunk").reduce((ms, event) => ms + Math.trunc(((event.payload as Uint8Array).length / 2 / 16_000) * 1_000), 0);
  detectors[0].say({ type: "detection", data: { name: "hey_jarvis", timestamp: theirs - 100 }, payload: null });
  await until(() => earsState.state === "recording");
  assert.match(lines.at(-1) ?? "", /^Heard the wake word\./);
  earsState.state = "idle";
  await listener.close();
});

test("a sound the stream keeps using afterwards can't change what was sent", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors } = setUp();
  listener.waiting();
  await connected(1);
  const piece = Buffer.from(Array.from({ length: 32 }, (_, index) => index + 1));
  streams[0].onSound(piece);
  piece.fill(0);
  assert.deepEqual([...(detectors[0].sent[2].payload as Uint8Array)], Array.from({ length: 32 }, (_, index) => index + 1));
  await listener.close();
});

test("when no chat has waited for a while, the microphone closes and the wake-word server is let go", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, lines, sound } = setUp();
  const done = listener.waiting();
  await connected(1);
  streams[0].onSound(sound(100));
  done();
  await pause(20);
  assert.equal(streams[0].stopped.length, 0, "a short gap between waits keeps it open");
  await until(() => streams[0].stopped.length === 1, 5000);
  assert.deepEqual(streams[0].stopped, ["no Jarvis chat is listening for the wake word"]);
  assert.equal(detectors[0].closed, true);
  assert.deepEqual(detectors[0].types(), ["detect", "audio-start", "audio-chunk"], "it's let go without an audio-stop, which it would answer into a closed connection");
  assert.equal(lines.at(-1), "The microphone is closed: no Jarvis chat is listening for the wake word.");
  await listener.close();
});

test("a timer that fires a moment before the chat's grace runs out still closes the microphone, rather than leaving it open with no chat waiting", { timeout: 5_000 }, async () => {
  let clock = 1_000;
  let first: number | null = null;
  const now = () => {
    if (first === null) return clock;
    const value = first;
    first = null;
    return value;
  };
  const { listener, connected, streams, sound } = setUp({ now });
  const done = listener.waiting();
  await connected(1);
  streams[0].onSound(sound(100));
  done();
  first = 1_059.99;
  clock = 1_060.01;
  await until(() => streams[0].stopped.length === 1, 1_000);
  assert.deepEqual(streams[0].stopped, ["no Jarvis chat is listening for the wake word"]);
  await listener.close();
});

test("while one wait goes on, the microphone stays open however long it lasts", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors } = setUp();
  const done = listener.waiting();
  await connected(1);
  await pause(200);
  assert.deepEqual(streams[0].stopped, []);
  done();
  await listener.close();
});

test("a mute or a failure closes the microphone and saying why, and nothing is fed while ears isn't idle", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, earsState, sound, lines } = setUp();
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(100));
  earsState.state = "working";
  streams[0].onSound(sound(100));
  assert.deepEqual(detectors[0].types(), ["detect", "audio-start", "audio-chunk", "audio-stop"]);
  assert.equal(listener.view().listening, false);
  listener.update();
  assert.deepEqual(streams[0].stopped, [], "the microphone stays open while Whisper works");
  earsState.state = "muted";
  listener.update();
  assert.deepEqual(streams[0].stopped, ["ears is muted"]);
  assert.equal(lines.at(-1), "The microphone is closed: ears is muted.");
  assert.equal(detectors[0].closed, true);
  earsState.state = "idle";
  listener.update();
  await connected(2);
  assert.equal(streams.length, 2);
  earsState.state = "failed";
  listener.update();
  assert.deepEqual(streams[1].stopped, ["ears is failed"]);
  await listener.close();
});

test("a hold stops the feeding at once, and it starts again half a second after the hold is let go, with a fresh start", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound } = setUp();
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(100));
  listener.hold("aa");
  assert.equal(listener.view().held, true);
  assert.deepEqual(detectors[0].types().slice(-1), ["audio-stop"]);
  streams[0].onSound(sound(100));
  assert.equal(detectors[0].types().filter((type) => type === "audio-chunk").length, 1, "nothing was fed while held");
  listener.release("aa");
  assert.equal(listener.view().held, false);
  streams[0].onSound(sound(100));
  assert.equal(detectors[0].types().filter((type) => type === "audio-chunk").length, 1, "nor in the gap after it");
  await pause(80);
  streams[0].onSound(sound(100));
  assert.deepEqual(detectors[0].types().slice(-2), ["audio-start", "audio-chunk"]);
  await listener.close();
});

test("a hold that isn't let go runs out by itself, and holding again stretches it", { timeout: 5_000 }, async () => {
  const { listener, connected, detectors } = setUp({ holdMs: 150 });
  listener.waiting();
  await connected(1);
  listener.hold("aa");
  await pause(100);
  listener.hold("aa");
  await pause(100);
  assert.equal(listener.view().held, true);
  await until(() => !listener.view().held, 500);
  listener.release("aa");
  assert.equal(listener.view().held, false);
  await listener.close();
});

test("letting go without a hold adds no gap", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound } = setUp({ gapMs: 5000 });
  listener.waiting();
  await connected(1);
  listener.release("aa");
  streams[0].onSound(sound(100));
  assert.deepEqual(detectors[0].types(), ["detect", "audio-start", "audio-chunk"]);
  await listener.close();
});

test("the wake word starts a recording, measuring the room first, and stops feeding the wake-word server while it records", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, started, sound, lines, earsState } = setUp();
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < 5; frame++) streams[0].onSound(sound(50));
  streams[0].onSound(sound(400));
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.deepEqual(started, ["wake"]);
  assert.equal(lines.at(-1), "Heard the wake word. The room's background is 50, so speech is anything above 300.");
  assert.deepEqual(detectors[0].types().slice(-1), ["audio-stop"]);
  assert.equal(listener.view().listening, false);
  const fed = detectors[0].types().filter((type) => type === "audio-chunk").length;
  streams[0].onSound(sound(2000, 2));
  assert.equal(detectors[0].types().filter((type) => type === "audio-chunk").length, fed, "the recording isn't fed to the wake-word server");
  earsState.state = "idle";
  await listener.close();
});

test("the room is measured afresh after each pause, so a loud stretch before a hold doesn't count", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound, lines } = setUp();
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < 5; frame++) streams[0].onSound(sound(900));
  listener.hold("aa");
  listener.release("aa");
  await pause(80);
  streams[0].onSound(sound(30));
  detectors[0].detect();
  await until(() => lines.some((line) => line.startsWith("Heard the wake word.")));
  assert.equal(lines.at(-1), "Heard the wake word. The room's background is 30, so speech is anything above 300.");
  await listener.close();
});

function keeping(options: Partial<ListenerDeps> = {}) {
  const kept: Uint8Array[] = [];
  const made = setUp(options);
  const original = made.listener.tap.bind(made.listener);
  made.listener.tap = (by) => {
    const tap = original(by);
    void tap.stop("asked to stop").then((stopped) => kept.push(stopped.sound));
    return tap;
  };
  return { ...made, kept };
}

test("a detection less than half a second late starts its recording exactly where it always did, half a second before it arrived, so no more of the wake word is in it", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, earsState, kept } = keeping();
  listener.waiting();
  await connected(1);
  for (let value = 1; value <= 60; value++) streams[0].onSound(Buffer.alloc(1600, value));
  detectors[0].detect(50);
  await until(() => kept.length === 1);
  assert.equal(kept[0].length, soundBytes(500), "150 ms late: the half second before it arrived, as before");
  assert.deepEqual([kept[0][0], kept[0].at(-1)], [51, 60]);
  earsState.state = "idle";
  await listener.close();
});

test("a detection that arrives more than half a second late starts its recording at the wake word's own time, so what was said while it was on its way isn't lost", { timeout: 5_000 }, async () => {
  assert.equal(soundBytes(beforeMs) + soundBytes(lateMs), 80_000);
  const { listener, connected, streams, detectors, earsState, kept } = keeping();
  listener.waiting();
  await connected(1);
  for (let value = 1; value <= 60; value++) streams[0].onSound(Buffer.alloc(1600, value));
  detectors[0].detect(1300);
  await until(() => kept.length === 1);
  assert.equal(kept[0].length, soundBytes(1400), "the 1.4 seconds it was late by, and nothing from before its own time");
  assert.deepEqual([kept[0][0], kept[0].at(-1)], [33, 60]);
  earsState.state = "idle";
  await listener.close();
  const latest = keeping();
  latest.listener.waiting();
  await latest.connected(1);
  for (let value = 1; value <= 100; value++) latest.streams[0].onSound(Buffer.alloc(1600, value));
  latest.detectors[0].detect(1900);
  await until(() => latest.kept.length === 1);
  assert.equal(latest.kept[0].length, soundBytes(2000), "the most it can be late by is 2 seconds, and all of that is still kept");
  assert.deepEqual([latest.kept[0][0], latest.kept[0].at(-1)], [61, 100]);
  latest.earsState.state = "idle";
  await latest.listener.close();
});

test("what was said in the last half second before a late detection arrived is judged as part of the recording, so speech in it counts", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound, taps, started } = setUp();
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 10));
  streams[0].onSound(sound(2000, 5));
  streams[0].onSound(sound(20, 3));
  detectors[0].detect(800);
  await until(() => started.length === 1);
  const stopped = await taps[0].ended;
  assert.equal(stopped.reason, "it went quiet for 0.2 seconds after you spoke");
  assert.deepEqual(stopped.speech, { firstMs: 100, speechMs: 200, longestPauseMs: 0 });
  assert.equal(stopped.sound.length, frameBytes * 9, "from the wake word's own time, 0.9 seconds before it arrived");
  await listener.close();
});

test("a detection more than 0.8 seconds late still has its settling time over the chime after it arrives, so a chime with no speech isn't sent to Whisper", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound, taps, started } = setUp({ settleMs: 800, startWithinMs: 2_000 });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 30));
  detectors[0].detect(1300);
  await until(() => started.length === 1);
  streams[0].onSound(sound(2000, 3));
  for (let frame = 0; frame < 30; frame++) streams[0].onSound(sound(20));
  const stopped = await taps[0].ended;
  assert.equal(stopped.reason, "nothing loud enough to be speech came within 2 seconds, so it wasn't sent to Whisper");
  assert.equal(stopped.speech, undefined);
  await listener.close();
});

test("a mute forgets the sound kept from before it, so a wake word after it never carries any", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, earsState, kept } = keeping();
  listener.waiting();
  await connected(1);
  for (let piece = 0; piece < 30; piece++) streams[0].onSound(Buffer.alloc(3200, 9));
  earsState.state = "muted";
  listener.update();
  await until(() => streams[0].stopped.length === 1);
  earsState.state = "idle";
  listener.update();
  await connected(2);
  await until(() => streams.length === 2);
  streams[1].onSound(Buffer.alloc(3200, 7));
  detectors[1].detect();
  await until(() => kept.length === 1);
  assert.equal(kept[0].length, 3200);
  assert.ok(kept[0].every((byte) => byte === 7), "only the sound since the mute");
  earsState.state = "idle";
  await listener.close();
});

test("with interrupting set to wake, a late wake word whose own time was while he spoke keeps only the sound from after his voice", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, earsState, kept } = keeping({ interrupt: "wake", gapMs: 1 });
  listener.waiting();
  await connected(1);
  listener.hold("aa");
  for (let piece = 0; piece < 20; piece++) streams[0].onSound(Buffer.alloc(3200, 9));
  listener.release("aa");
  await pause(30);
  streams[0].onSound(Buffer.alloc(3200, 7));
  detectors[0].detect(500);
  await until(() => kept.length === 1);
  assert.equal(kept[0].length, 3200);
  assert.ok(kept[0].every((byte) => byte === 7), "none of his voice");
  earsState.state = "idle";
  await listener.close();
});

test("the sound ears keeps is never more than it was asked to keep and one piece over, however long it listens", () => {
  const recent = createRecent(80_000);
  for (let piece = 0; piece < 2_000; piece++) {
    recent.push(new Uint8Array(4_000).fill(piece % 251));
    assert.ok(recent.bytes() < 80_000 + 4_000, `${recent.bytes()} bytes kept`);
  }
  assert.equal(recent.bytes(), 80_000);
  assert.equal(recent.all().length, 80_000);
  assert.deepEqual([recent.all()[0], recent.all().at(-1)], [1980 % 251, 1999 % 251]);
  recent.push(new Uint8Array(65_536));
  assert.equal(recent.bytes(), 81_536, "after one piece as big as Node ever hands over, only what's needed to cover what was asked for");
  recent.clear();
  recent.push(new Uint8Array(65_536));
  recent.push(new Uint8Array(65_536));
  assert.equal(recent.bytes(), 131_072, "the most it can hold is what was asked for and one such piece, less a sample");
  assert.ok(recent.bytes() < 80_000 + 65_536);
  recent.clear();
  assert.deepEqual([recent.bytes(), recent.all().length], [0, 0]);
});

test("while it listens ears keeps 2.5 seconds of sound, or 3.5 with the noise check, never more than a piece over, and none once it's muted", { timeout: 5_000 }, async () => {
  for (const [check, keep] of [[undefined, 80_000], [speechChecker().check, 112_000]] as const) {
    const made: { keep: number; recent: ReturnType<typeof createRecent> }[] = [];
    const { listener, connected, streams, earsState } = setUp({
      check,
      recent: (bytes) => {
        const recent = createRecent(bytes);
        made.push({ keep: bytes, recent });
        return recent;
      },
    });
    assert.deepEqual(made.map((one) => one.keep), [keep]);
    listener.waiting();
    await connected(1);
    for (let piece = 0; piece < 1_000; piece++) {
      streams[0].onSound(Buffer.alloc(4_000, 1));
      assert.ok(made[0].recent.bytes() <= keep + 4_000, `${made[0].recent.bytes()} bytes kept`);
    }
    assert.equal(made[0].recent.bytes(), keep);
    earsState.state = "muted";
    listener.update();
    assert.equal(made[0].recent.bytes(), 0, "a mute forgets it at once");
    await listener.close();
  }
});

test("a recording never starts before the sound ears still has, or after now, whatever time the wake word is given", () => {
  const kept = Uint8Array.from({ length: 100 }, (_, index) => index);
  const cut = (woke: number) => {
    const { before, since } = soundAround(kept, 1_000, woke, 20);
    return [before.length, since.length, before[0] ?? null, since[0] ?? null];
  };
  assert.deepEqual(cut(990), [10, 10, 80, 90], "less late than the lead-in: it starts where it always did, and only what came after its own time is judged");
  assert.deepEqual(cut(960), [20, 20, 60, 80], "later than that: it starts at its own time, and is judged from the lead-in's length before now");
  assert.deepEqual(cut(910), [70, 20, 10, 80]);
  assert.deepEqual(cut(900), [80, 20, 0, 80]);
  assert.deepEqual(cut(890), [80, 20, 0, 80], "a time just before the sound ears has");
  assert.deepEqual(cut(100), [80, 20, 0, 80], "a time from long before it");
  assert.deepEqual(cut(-5_000_000), [80, 20, 0, 80]);
  assert.deepEqual(cut(1_000), [20, 0, 80, null]);
  assert.deepEqual(cut(5_000_000), [20, 0, 80, null], "a time after now");
  assert.deepEqual(cut(Number.NaN), [20, 0, 80, null], "no time at all");
  assert.deepEqual(cut(Number.POSITIVE_INFINITY), [20, 0, 80, null]);
  assert.deepEqual(cut(Number.NEGATIVE_INFINITY), [20, 0, 80, null]);
  assert.deepEqual(cut(961), [20, 20, 60, 80], "an odd place is moved back to a whole sample");
  assert.deepEqual(cut(991), [10, 10, 80, 90]);
  const whole = soundAround(kept, 1_000, 960, 20);
  whole.before[0] = 255;
  whole.since[0] = 255;
  assert.deepEqual([kept[60], kept[80]], [60, 80], "what's handed over is a copy");
});

test("a wake-word recording ends itself once it's quiet after speech, and a push one doesn't", { timeout: 5_000 }, async () => {
  const ends: string[] = [];
  const { listener, connected, streams, detectors, earsState, sound } = setUp();
  const original = listener.tap.bind(listener);
  listener.tap = (by) => {
    const made = original(by);
    void made.ended.then((stopped) => ends.push(`${by}: ${stopped.reason}`));
    return made;
  };
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 3));
  detectors[0].detect();
  await until(() => earsState.state === "recording");
  streams[0].onSound(sound(3000, 2));
  streams[0].onSound(sound(10, 2));
  await until(() => ends.length === 1);
  assert.deepEqual(ends, ["wake: it went quiet for 0.2 seconds after you spoke"]);
  earsState.state = "recording";
  const push = listener.tap("push");
  streams[0].onSound(sound(3000, 2));
  streams[0].onSound(sound(10, 20));
  await pause(20);
  assert.equal(ends.length, 1);
  assert.equal((await push.stop("asked to stop")).pauseMs, undefined, "a push recording isn't ended by a pause, so it carries none");
  earsState.state = "idle";
  await listener.close();
});

test("with the speech detector, a wake-word recording is judged by it, not by loudness, each with a fresh detector, and a push one isn't judged", { timeout: 5_000 }, async () => {
  const ends: string[] = [];
  let made = 0;
  const detector = (): Detector => {
    made++;
    return { frame: async (sound) => (new DataView(sound.buffer, sound.byteOffset, sound.length).getInt16(0, true) === 77 ? [0.9] : [0.1]) };
  };
  const { listener, connected, streams, detectors, earsState, sound } = setUp({ detector });
  const original = listener.tap.bind(listener);
  listener.tap = (by) => {
    const made = original(by);
    void made.ended.then((stopped) => ends.push(`${by}: ${stopped.reason} (${stopped.ender ?? "no ender"})`));
    return made;
  };
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 3));
  detectors[0].detect();
  await until(() => earsState.state === "recording");
  streams[0].onSound(sound(77, 2));
  streams[0].onSound(sound(9000, 3));
  await until(() => ends.length === 1);
  assert.deepEqual(ends, ["wake: the speech detector heard no speech for 0.2 seconds after you spoke (silero)"]);
  assert.equal(made, 1);
  earsState.state = "recording";
  const push = listener.tap("push");
  streams[0].onSound(sound(77, 2));
  await push.stop("asked to stop");
  earsState.state = "idle";
  assert.deepEqual([made, ends.at(-1)], [1, "push: asked to stop (no ender)"]);
  streams[0].onSound(sound(20, 3));
  detectors[0].detect();
  await until(() => earsState.state === "recording");
  assert.equal(made, 2);
  await listener.close();
});

test("with no pause given, a wake-word recording carries ears's usual 1.5 seconds", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, earsState, sound } = setUp({ quietForMs: undefined });
  const made: Tap[] = [];
  const original = listener.tap.bind(listener);
  listener.tap = (by) => {
    const tap = original(by);
    made.push(tap);
    return tap;
  };
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 3));
  detectors[0].detect();
  await until(() => made.length === 1);
  assert.equal((await made[0].stop("asked to stop")).pauseMs, 1500);
  earsState.state = "idle";
  await listener.close();
});

test("without the speech detector a wake-word recording ends on loudness and says so", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, earsState, sound } = setUp();
  const ends: string[] = [];
  const original = listener.tap.bind(listener);
  listener.tap = (by) => {
    const made = original(by);
    void made.ended.then((stopped) => ends.push(`${stopped.ender ?? "none"}, ${stopped.pauseMs ?? "no pause"}`));
    return made;
  };
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 3));
  detectors[0].detect();
  await until(() => earsState.state === "recording");
  streams[0].onSound(sound(3000, 2));
  streams[0].onSound(sound(10, 3));
  await until(() => ends.length === 1);
  assert.deepEqual(ends, ["loudness, 200"], "it carries the pause it was ended by, as well as how");
  await listener.close();
});

test("a speech detector that fails is logged once, and that recording ends on loudness against the room before the wake word", { timeout: 5_000 }, async () => {
  const detector = (): Detector => ({ frame: async () => Promise.reject(new Error("model broke")) });
  const { listener, lines, connected, streams, detectors, earsState, sound } = setUp({ detector });
  const ends: string[] = [];
  const original = listener.tap.bind(listener);
  listener.tap = (by) => {
    const made = original(by);
    void made.ended.then((stopped) => ends.push(stopped.reason));
    return made;
  };
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(200, 3));
  detectors[0].detect();
  await until(() => earsState.state === "recording");
  streams[0].onSound(sound(700, 2));
  streams[0].onSound(sound(500, 3));
  await until(() => ends.length === 1);
  assert.deepEqual(ends, ["it went quiet for 0.2 seconds after you spoke"]);
  assert.deepEqual(lines.filter((line) => line.startsWith("The speech detector")), ["The speech detector failed (model broke), so this recording ends on loudness instead."]);
  await listener.close();
});

test("a follow-up recording is judged like a wake-word one against the room from the last wake word, with no settling time and its own wait for speech", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, earsState, sound } = setUp({ settleMs: 800, startWithinMs: 5_000 });
  const follow = (withinMs: number): Tap => {
    let made: Tap | null = null;
    const result = listener.follow(withinMs, () => {
      earsState.state = "recording";
      made = listener.tap("follow");
      return { ok: true as const, id: 1 };
    });
    assert.deepEqual(result, { ok: true, id: 1 });
    return made as unknown as Tap;
  };
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < 5; frame++) streams[0].onSound(sound(400));
  detectors[0].detect();
  await until(() => earsState.state === "recording");
  streams[0].onSound(sound(9000, 10));
  streams[0].onSound(sound(10, 3));
  await until(() => listener.view().listening === false && earsState.state === "recording");
  earsState.state = "idle";
  streams[0].onSound(sound(3000, 5));
  assert.equal(listener.view().listening, true);
  const heard = follow(300);
  streams[0].onSound(sound(1300, 1));
  streams[0].onSound(sound(10, 2));
  const stopped = await heard.ended;
  assert.deepEqual([stopped.reason, stopped.unheard], ["it went quiet for 0.2 seconds after you spoke", undefined], "speech straight away counts, with no settling time, and against the room before the wake word rather than the loud stretch since");
  earsState.state = "idle";
  const quiet = follow(300);
  streams[0].onSound(sound(1000, 3));
  const dropped = await quiet.ended;
  assert.deepEqual([dropped.reason, dropped.unheard, dropped.ender], ["nothing loud enough to be speech came within 0.3 seconds, so it wasn't sent to Whisper", true, "loudness"], "1000 is under three times the room of 400 heard before the wake word, and the wait is the one asked for");
  earsState.state = "idle";
  await listener.close();
});

test("a follow-up is refused for ears's own reason when it isn't idle, while any chat holds the wake word, or before ears has heard the room, starting nothing, and allowed once it's let go", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, sound, earsState } = setUp();
  listener.waiting();
  await connected(1);
  earsState.state = "muted";
  assert.deepEqual(listener.follow(5_000, () => ({ ok: false as const, error: "ears is muted" })), { ok: false, error: "ears is muted" }, "when ears isn't idle, its own reason comes first");
  earsState.state = "idle";
  let asked = 0;
  assert.deepEqual(listener.follow(5_000, () => (asked++, { ok: true as const, id: 1 })), { ok: false, error: noRoomYet });
  assert.equal(noRoomYet, "ears hasn't heard the room yet, so it couldn't tell speech from it");
  streams[0].onSound(sound(50));
  listener.hold("a1");
  assert.deepEqual(listener.follow(5_000, () => (asked++, { ok: true as const, id: 1 })), { ok: false, error: stillSpeaking });
  assert.equal(asked, 0);
  listener.release("a1");
  await pause(80);
  streams[0].onSound(sound(50));
  assert.deepEqual(listener.follow(5_000, () => (asked++, { ok: true as const, id: 2 })), { ok: true, id: 2 });
  assert.equal(stillSpeaking, "a Jarvis chat is still speaking, so ears can't listen for a follow-up yet");
  await listener.close();
});

test("a follow-up before any wake word measures the room from what's been heard since listening began, and with the speech detector is judged by a fresh one", { timeout: 5_000 }, async () => {
  let made = 0;
  const detector = (): Detector => {
    made++;
    return { frame: async (sound) => (new DataView(sound.buffer, sound.byteOffset, sound.length).getInt16(0, true) === 77 ? [0.9] : [0.1]) };
  };
  const { listener, connected, streams, earsState, sound } = setUp({ detector });
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < 5; frame++) streams[0].onSound(sound(500));
  let following: Tap | null = null;
  assert.equal(listener.follow(1_000, () => ((earsState.state = "recording"), (following = listener.tap("follow")), { ok: true as const, id: 3 })).ok, true);
  const tap = following as unknown as Tap;
  streams[0].onSound(sound(77, 2));
  streams[0].onSound(sound(9000, 2));
  const stopped = await tap.ended;
  assert.deepEqual([stopped.reason, stopped.ender, stopped.pauseMs, made], ["the speech detector heard no speech for 0.2 seconds after you spoke", "silero", 200, 1]);
  earsState.state = "idle";
  await listener.close();
});

test("a talk-button press is judged like a wake-word recording, with its settling time and against the room heard just before, keeps none of the sound from before it, and is logged", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, earsState, sound, lines } = setUp({ settleMs: 300, startWithinMs: 5_000 });
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  let made: Tap | null = null;
  const result = listener.press(() => ((earsState.state = "recording"), (made = listener.tap("button")), { ok: true as const, id: 4 }));
  assert.deepEqual(result, { ok: true, id: 4 });
  assert.equal(lines.at(-1), "The talk button was pressed. The room's background is 400, so speech is anything above 1200.");
  const tap = made as unknown as Tap;
  let over = false;
  void tap.ended.then(() => (over = true));
  streams[0].onSound(sound(9000, 3));
  streams[0].onSound(sound(10, 3));
  await pause(30);
  assert.equal(over, false, "loud sound in the settling time, like the chime, isn't speech, so the quiet after it doesn't end the recording");
  assert.equal(tap.speechHeard?.(), false);
  streams[0].onSound(sound(1300, 1));
  assert.equal(tap.speechHeard?.(), true, "it says once it has heard speech");
  streams[0].onSound(sound(1300, 1));
  streams[0].onSound(sound(10, 2));
  const stopped = await tap.ended;
  assert.deepEqual([stopped.reason, stopped.ender, stopped.pauseMs, stopped.sound.length], ["it went quiet for 0.2 seconds after you spoke", "loudness", 200, 3200 * 10], "1300 is over three times the room of 400, and only the sound since the press is kept");
  earsState.state = "idle";
  await listener.close();
});

test("with the speech detector, a press's recording says it has heard speech once the detector hears some after the settling time", { timeout: 5_000 }, async () => {
  const detector = (): Detector => ({ frame: async (sound) => (new DataView(sound.buffer, sound.byteOffset, sound.length).getInt16(0, true) === 77 ? [0.9] : [0.1]) });
  const { listener, connected, streams, earsState, sound } = setUp({ detector, settleMs: 200 });
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(500));
  let made: Tap | null = null;
  listener.press(() => ((earsState.state = "recording"), (made = listener.tap("button")), { ok: true as const, id: 2 }));
  const tap = made as unknown as Tap;
  streams[0].onSound(sound(77, 2));
  await pause(30);
  assert.equal(tap.speechHeard?.(), false, "speech the detector hears in the settling time doesn't count");
  streams[0].onSound(sound(77, 1));
  await until(() => tap.speechHeard?.() === true);
  streams[0].onSound(sound(500, 3));
  const stopped = await tap.ended;
  assert.deepEqual([stopped.ender, stopped.reason], ["silero", "the speech detector heard no speech for 0.2 seconds after you spoke"]);
  earsState.state = "idle";
  await listener.close();
});

test("a press is refused for ears's own reason when it isn't idle, with no chat waiting, while a chat holds the wake word, or before ears has heard the room, starting nothing", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, sound, earsState, lines } = setUp();
  let asked = 0;
  const start = () => (asked++, { ok: true as const, id: asked });
  assert.deepEqual(listener.press(start), { ok: false, error: noChatWaiting });
  assert.equal(noChatWaiting, "no Jarvis chat is waiting with JARVIS_EARS=wake, so nothing would take what you say");
  listener.waiting();
  await connected(1);
  earsState.state = "muted";
  assert.deepEqual(listener.press(() => ({ ok: false as const, error: "ears is muted" })), { ok: false, error: "ears is muted" }, "when ears isn't idle, its own reason comes first");
  earsState.state = "idle";
  assert.deepEqual(listener.press(start), { ok: false, error: noRoomYet });
  streams[0].onSound(sound(50));
  listener.hold("a1");
  assert.deepEqual(listener.press(start), { ok: false, error: stillSpeakingPress });
  assert.equal(stillSpeakingPress, "Jarvis is still speaking, so ears can't listen yet. Press again when he's finished");
  assert.equal(asked, 0);
  assert.equal(lines.filter((line) => line.startsWith("The talk button")).length, 0, "a refused press isn't logged as a press");
  listener.release("a1");
  await pause(80);
  streams[0].onSound(sound(50));
  assert.deepEqual(listener.press(() => ({ ok: false as const, error: "ears is still ending the last recording" })), { ok: false, error: "ears is still ending the last recording" });
  assert.deepEqual(lines.slice(-2).map((line) => line.replace(/[0-9]+/g, "N")), ["The talk button was pressed. The room's background is N, so speech is anything above N.", "Couldn't record after the talk button: ears is still ending the last recording."], "ears refusing it after the press is said, as for the wake word");
  await listener.close();
});

test("a press measures the room from the last second heard, or the last measure when less has been heard since, or what little there is", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, sound, lines } = setUp();
  const start = () => ({ ok: true as const, id: 1 });
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < 3; frame++) streams[0].onSound(sound(500));
  listener.press(start);
  assert.equal(lines.at(-1), "The talk button was pressed. The room's background is 500, so speech is anything above 1500.", "with no earlier measure, a few tenths will do");
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(200));
  listener.press(start);
  assert.equal(lines.at(-1), "The talk button was pressed. The room's background is 200, so speech is anything above 600.", "a second of fresh sound is used");
  listener.hold("a1");
  listener.release("a1");
  await pause(90);
  for (let frame = 0; frame < roomFrames - 1; frame++) streams[0].onSound(sound(2000));
  listener.press(start);
  assert.equal(lines.at(-1), "The talk button was pressed. The room's background is 200, so speech is anything above 600.", "under a second since listening began again, the last measure is kept");
  streams[0].onSound(sound(2000));
  listener.press(start);
  assert.equal(lines.at(-1), "The talk button was pressed. The room's background is 2000, so speech is anything above 6000.", "and a whole second is enough");
  assert.equal(roomFrames, 10);
  await listener.close();
});

test("a detection that arrives when nothing is being fed is ignored, and logged so false wakes can still be counted", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, started, lines, earsState, sound } = setUp();
  listener.waiting();
  await connected(1);
  detectors[0].detect();
  await until(() => lines.includes("Heard the wake word while it wasn't being listened for, so it was ignored."));
  assert.deepEqual(started, []);
  streams[0].onSound(sound(100));
  earsState.state = "working";
  listener.update();
  detectors[0].detect();
  await until(() => lines.filter((line) => line.startsWith("Heard the wake word while")).length === 2);
  assert.deepEqual(started, []);
  earsState.state = "idle";
  await listener.close();
});

function speechChecker(failWith: string | null = null) {
  const heard: number[] = [];
  let made = 0;
  const check = (): Detector => {
    made++;
    return {
      frame: async (sound) => {
        if (failWith !== null) throw new Error(failWith);
        heard.push(sound.length);
        const view = new DataView(sound.buffer, sound.byteOffset, sound.length);
        const chances: number[] = [];
        for (let at = 0; at + 1024 <= sound.length; at += 1024) chances.push(view.getInt16(at, true) === 77 ? 0.9 : 0.1);
        return chances;
      },
    };
  };
  return { check, heard, made: () => made };
}

test("with the noise check, a wake word with speech before it starts a recording, judged on only the 1.5 seconds before the detection's own time", { timeout: 5_000 }, async () => {
  const checker = speechChecker();
  const { listener, connected, streams, detectors, started, sound, earsState, lines } = setUp({ check: checker.check });
  assert.deepEqual([checkMs, checkSpeechMs], [1500, 300]);
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 10));
  streams[0].onSound(sound(77, 15));
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.deepEqual(started, ["wake"]);
  assert.equal(lines.at(-1), "Heard the wake word. The room's background is 20, so speech is anything above 300.");
  assert.ok(checker.heard[0] >= 48_000 && checker.heard[0] < 48_000 + 3200, `it judged ${checker.heard[0]} bytes`);
  assert.equal(listener.view().noise, 0);
  earsState.state = "idle";
  await listener.close();
});

test("with the noise check, a wake word with under 0.3 seconds of speech before it, like a cough, is ignored, counted and logged, and listening carries on, with a fresh detector each time", { timeout: 5_000 }, async () => {
  const checker = speechChecker();
  const { listener, connected, streams, detectors, started, sound, lines, changes } = setUp({ check: checker.check });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 13));
  streams[0].onSound(sound(77, 2));
  const before = changes();
  detectors[0].detect();
  await until(() => listener.view().noise === 1);
  assert.deepEqual(started, []);
  assert.match(lines.at(-1) ?? "", /^Heard the wake word, but the speech detector heard only (64|96|128) ms of speech in the 1\.5 seconds before it, under the 300 ms a spoken wake word has, so it was taken as a noise, like a cough, and ignored\.$/);
  assert.ok(changes() > before, "a waiting chat hears of it");
  assert.equal(listener.view().listening, true, "it still listens");
  streams[0].onSound(sound(77, 4));
  streams[0].onSound(sound(20, 11));
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.equal(listener.view().noise, 1);
  assert.equal(checker.made(), 2, "each wake word gets a detector of its own");
  await listener.close();
});

test("with the noise check, a check that fails takes the wake word, saying so, and without the check nothing is counted", { timeout: 5_000 }, async () => {
  const failing = speechChecker("the model broke");
  const { listener, connected, streams, detectors, started, sound, lines, earsState } = setUp({ check: failing.check });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 15));
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.ok(lines.includes("Couldn't check the wake word for speech (the model broke), so it was taken."), lines.join("\n"));
  earsState.state = "idle";
  await listener.close();
  const plain = setUp();
  plain.listener.waiting();
  await plain.connected(1);
  plain.streams[0].onSound(plain.sound(20, 15));
  plain.detectors[0].detect();
  await until(() => plain.started.length === 1);
  assert.equal(plain.listener.view().noise, undefined);
  plain.earsState.state = "idle";
  await plain.listener.close();
});

test("with the noise check, a wake word that cuts in while Jarvis speaks isn't checked, since the sound before it was his voice", { timeout: 5_000 }, async () => {
  const checker = speechChecker();
  const { listener, connected, streams, detectors, started, sound, earsState } = setUp({ check: checker.check, interrupt: "wake" });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 15));
  listener.hold("chat-1");
  streams[0].onSound(sound(20, 15));
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.equal(checker.made(), 0);
  earsState.state = "idle";
  listener.release("chat-1");
  await listener.close();
});

test("with the noise check, a late detection is judged on the 1.5 seconds before its own time, not before now, so a pause after the wake word doesn't make it a cough", { timeout: 5_000 }, async () => {
  const checker = speechChecker();
  const { listener, connected, streams, detectors, started, sound, earsState } = setUp({ check: checker.check });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 5));
  streams[0].onSound(sound(77, 10));
  streams[0].onSound(sound(20, 14));
  detectors[0].detect(1300);
  await until(() => started.length === 1);
  assert.deepEqual(started, ["wake"]);
  assert.equal(listener.view().noise, 0);
  assert.equal(checker.heard[0], 48_000);
  earsState.state = "idle";
  await listener.close();
});

test("with the noise check, a wake word in the gap after Jarvis speaks, or with his voice in the 1.5 seconds before it, isn't checked, since that sound was his", { timeout: 5_000 }, async () => {
  const checker = speechChecker();
  const { listener, connected, streams, detectors, started, sound, earsState } = setUp({ check: checker.check, interrupt: "wake", gapMs: 5000 });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 15));
  listener.hold("chat-1");
  streams[0].onSound(sound(20, 5));
  listener.release("chat-1");
  streams[0].onSound(sound(20, 2));
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.equal(checker.made(), 0);
  assert.equal(listener.view().noise, 0);
  earsState.state = "idle";
  await listener.close();
  const after = setUp({ check: checker.check, interrupt: "wake" });
  after.listener.waiting();
  await after.connected(1);
  after.listener.hold("chat-2");
  after.streams[0].onSound(after.sound(20, 3));
  after.listener.release("chat-2");
  await pause(80);
  after.streams[0].onSound(after.sound(20, 5));
  after.detectors[0].detect();
  await until(() => after.started.length === 1);
  assert.equal(checker.made(), 0, "his voice was under 1.5 seconds before it, so it isn't judged");
  after.earsState.state = "idle";
  await after.listener.close();
});

test("with the noise check, a second wake word while the first is still being checked is ignored and logged", { timeout: 5_000 }, async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const check = (): Detector => ({ frame: async (sound) => (await gate, Array.from({ length: Math.floor(sound.length / 1024) }, () => 0.9)) });
  const { listener, connected, streams, detectors, started, sound, lines, earsState } = setUp({ check });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 15));
  detectors[0].detect();
  await pause(5);
  detectors[0].detect();
  await until(() => lines.includes("Heard the wake word again while the last one was being checked, so it was ignored."));
  release();
  await until(() => started.length === 1);
  await pause(10);
  assert.equal(started.length, 1);
  earsState.state = "idle";
  await listener.close();
});

test("ears refusing the wake word's recording is logged", { timeout: 5_000 }, async () => {
  const lines: string[] = [];
  const detector = fakeDetector();
  let onSound: ((sound: Buffer) => void) | null = null;
  const listener = createListener({
    ears: () => ({ state: () => "idle", start: () => ({ ok: false, error: "ears is still ending the last recording" }), fail: () => {} }),
    stream(heard) {
      onSound = heard;
      return { pid: 1, ended: new Promise(() => {}), stop: () => new Promise(() => {}) };
    },
    connect: async () => detector.connection,
    log: (line) => lines.push(line),
    changed: () => {},
  });
  listener.waiting();
  await until(() => onSound !== null && detector.sent.length === 1);
  (onSound as unknown as (sound: Buffer) => void)(Buffer.alloc(3200));
  detector.detect();
  await until(() => lines.some((line) => line.startsWith("Couldn't record")));
  assert.equal(lines.at(-1), "Couldn't record after the wake word: ears is still ending the last recording.");
  void listener.close();
});

test("a cut-in that ears refuses to record isn't timed when Jarvis next stops speaking", { timeout: 5_000 }, async () => {
  let refuse = true;
  const made: { listener: Listener | null } = { listener: null };
  const state: { now: EarsState } = { now: "idle" };
  const { listener, connected, streams, detectors, sound, lines } = setUp({
    interrupt: "wake",
    ears: () => ({
      state: () => state.now,
      start(by) {
        if (refuse) return { ok: false, error: "ears is still ending the last recording" };
        state.now = "recording";
        (made.listener as Listener).tap(by);
        return { ok: true };
      },
      fail: () => {},
    }),
  });
  made.listener = listener;
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 40));
  listener.hold("aa");
  streams[0].onSound(sound(20, 5));
  detectors[0].detect();
  await until(() => lines.some((line) => line.startsWith("Couldn't record after the wake word")));
  assert.equal(lines.includes("It came while Jarvis was speaking, so it cuts in."), true);
  listener.release("aa");
  assert.equal(lines.some((line) => line.startsWith("Jarvis stopped speaking")), false, "nothing was recorded, so no cut-in happened to time");
  refuse = false;
  listener.hold("aa");
  streams[0].onSound(sound(20, 5));
  detectors[0].detect();
  await until(() => state.now === "recording");
  listener.release("aa");
  assert.equal(lines.filter((line) => /^Jarvis stopped speaking \d+ ms after the cut-in\.$/.test(line)).length, 1, "a cut-in that is recorded is still timed");
  state.now = "idle";
  await listener.close();
});

test("a push recording opens the microphone even with no chat waiting, and closes it after", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, sound, earsState } = setUp();
  earsState.state = "recording";
  const push = listener.tap("push");
  assert.equal(streams.length, 1);
  streams[0].onSound(sound(500, 2));
  const stopped = push.stop("asked to stop");
  earsState.state = "idle";
  assert.equal((await stopped).sound.length, frameBytes * 2);
  await until(() => streams[0].stopped.length === 1);
  assert.deepEqual(streams[0].stopped, ["no Jarvis chat is listening for the wake word"]);
  await listener.close();
});

test("while any chat holds the wake word, a recording that's already running hears silence instead of him, and hears the room again once it's let go", { timeout: 5_000 }, async () => {
  const { listener, streams, sound, earsState } = setUp();
  earsState.state = "recording";
  const push = listener.tap("push");
  streams[0].onSound(sound(500, 2));
  listener.hold("bb");
  streams[0].onSound(sound(4000, 3));
  listener.release("bb");
  streams[0].onSound(sound(700, 1));
  const stopped = push.stop("asked to stop");
  earsState.state = "idle";
  const kept = (await stopped).sound;
  assert.equal(kept.length, frameBytes * 6);
  const levels = [0, 1, 2, 3, 4, 5].map((index) => frameLevel(kept.subarray(index * frameBytes, (index + 1) * frameBytes)));
  assert.deepEqual(levels, [500, 500, 0, 0, 0, 700]);
  await listener.close();
});

test("a hold that has run out no longer silences a running recording", { timeout: 5_000 }, async () => {
  const { listener, streams, sound, earsState } = setUp({ holdMs: 30 });
  earsState.state = "recording";
  const push = listener.tap("push");
  listener.hold("bb");
  streams[0].onSound(sound(4000, 1));
  await pause(60);
  streams[0].onSound(sound(900, 1));
  const stopped = push.stop("asked to stop");
  earsState.state = "idle";
  const kept = (await stopped).sound;
  assert.deepEqual([frameLevel(kept.subarray(0, frameBytes)), frameLevel(kept.subarray(frameBytes))], [0, 900]);
  await listener.close();
});

test("a microphone that stops by itself fails the recording if there is one, or ears if there isn't", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, failed, detectors, earsState, lines } = setUp();
  listener.waiting();
  await connected(1);
  streams[0].die("the recorder ended by itself with code 1: no such card");
  await until(() => failed.length === 1);
  assert.deepEqual(failed, ["the microphone stopped (the recorder ended by itself with code 1: no such card)"]);
  assert.equal(lines.at(-1), "The microphone is closed: the microphone stopped (the recorder ended by itself with code 1: no such card).");
  earsState.state = "recording";
  const push = listener.tap("push");
  await until(() => streams.length === 2);
  streams[1].die("the recorder was ended by SIGKILL");
  const stopped = await push.ended;
  assert.deepEqual([stopped.reason, stopped.failed], ["the microphone stopped (the recorder was ended by SIGKILL)", true]);
  assert.equal(failed.length, 1);
  earsState.state = "failed";
  await listener.close();
});

test("a wake-word server that can't be reached is a problem that's said once, tried again every few seconds, and cleared when it answers, and the microphone waits for it", { timeout: 5_000 }, async () => {
  const { listener, connected, lines, detectors, connects, streams } = setUp({ failConnects: 2 });
  listener.waiting();
  await until(() => connects() === 1);
  await until(() => listener.view().problem !== null);
  assert.equal(streams.length, 0);
  assert.equal(listener.view().problem, "the wake-word server can't be reached (Couldn't reach the Wyoming server at openwakeword:10400 (ENOTFOUND))");
  await connected(1);
  assert.equal(connects(), 3);
  assert.equal(listener.view().problem, null);
  assert.equal(streams.length, 1);
  assert.deepEqual(
    lines.filter((line) => line.startsWith("The wake word")),
    ["The wake word isn't working: the wake-word server can't be reached (Couldn't reach the Wyoming server at openwakeword:10400 (ENOTFOUND)).", "The wake word is working again."],
  );
  await listener.close();
});

test("a wake-word server that closes the connection or stops taking sound is let go and tried again", { timeout: 5_000 }, async () => {
  const { listener, connected, detectors, streams, sound } = setUp();
  listener.waiting();
  await connected(1);
  detectors[0].say(null);
  await until(() => listener.view().problem !== null);
  assert.equal(listener.view().problem, "the wake-word server stopped answering (it closed the connection)");
  assert.deepEqual(streams[0].stopped, ["the wake-word server can't be used"], "the microphone isn't kept open for nothing");
  await connected(2);
  assert.equal(streams.length, 2);
  detectors[1].behind(64_001);
  streams[1].onSound(sound(100));
  assert.equal(listener.view().problem, "the wake-word server stopped answering (it stopped taking the sound it was sent)");
  assert.equal(detectors[1].closed, true);
  assert.equal(listener.view().listening, false);
  await connected(3);
  detectors[2].behind(64_000);
  streams[2].onSound(sound(100));
  assert.equal(listener.view().listening, true);
  await listener.close();
});

test("a wake-word server that breaks the protocol is let go", { timeout: 5_000 }, async () => {
  const lines: string[] = [];
  let made = 0;
  const listener = createListener({
    ears: () => ({ state: () => "idle", start: () => ({ ok: true }), fail: () => {} }),
    stream: () => ({ pid: 1, ended: new Promise(() => {}), stop: () => Promise.resolve({ reason: "x", failed: false, bytes: 0, ms: 0, sound: new Uint8Array(0) }) }),
    async connect() {
      made++;
      return {
        send: () => Promise.resolve(),
        next: () => Promise.reject(new Error("The Wyoming server sent a header that isn't JSON")),
        buffered: () => 0,
        close: () => {},
      };
    },
    log: (line) => lines.push(line),
    changed: () => {},
    retryMs: 10_000,
  });
  stillOpen.add(() => listener.close());
  listener.waiting();
  await until(() => listener.view().problem !== null);
  assert.equal(listener.view().problem, "the wake-word server stopped answering (The Wyoming server sent a header that isn't JSON)");
  await pause(30);
  assert.equal(made, 1, "it waits before trying again");
  await listener.close();
});

test("closing lets everything go, and nothing is opened afterwards", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors } = setUp();
  listener.waiting();
  await connected(1);
  await listener.close();
  assert.deepEqual(streams[0].stopped, ["ears is shutting down"]);
  assert.equal(detectors[0].closed, true);
  listener.waiting();
  listener.update();
  await pause(20);
  assert.deepEqual([streams.length, detectors.length], [1, 1]);
});

test("every change it makes is reported, so a waiting chat hears of it", { timeout: 5_000 }, async () => {
  const { listener, connected, detectors, streams, sound, changes } = setUp();
  const before = changes();
  listener.waiting();
  await connected(1);
  const opened = changes();
  assert.ok(opened > before);
  streams[0].onSound(sound(100));
  assert.ok(changes() > opened, "starting to feed is reported");
  const feeding = changes();
  listener.hold("aa");
  assert.ok(changes() > feeding, "a hold is reported");
  await listener.close();
});

test("a microphone isn't opened again until the last one has really ended, since only one program can have it", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, earsState } = setUp({ slowStop: true });
  const done = listener.waiting();
  await connected(1);
  earsState.state = "muted";
  listener.update();
  assert.deepEqual(streams[0].stopped, ["ears is muted"]);
  earsState.state = "idle";
  listener.update();
  await connected(2);
  await pause(20);
  assert.equal(streams.length, 1, "the new one waits for the old one to end");
  streams[0].finish();
  await until(() => streams.length === 2);
  done();
  const closed = listener.close();
  streams[1].finish();
  await closed;
});

test("a microphone that dies during a recording isn't replaced by a spare one", { timeout: 5_000 }, async () => {
  const { listener, streams, earsState, lines } = setUp();
  earsState.state = "recording";
  const push = listener.tap("push");
  assert.equal(streams.length, 1);
  streams[0].die("the recorder was ended by SIGKILL");
  await push.ended;
  await pause(10);
  assert.equal(streams.length, 1);
  assert.equal(lines.filter((line) => line === "The microphone is open.").length, 1);
  earsState.state = "failed";
  await listener.close();
});

test("a detection the server sends more than 2 seconds behind the sound, or with no time, or from before the last restart, is ignored and logged", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, started, lines, sound, changes } = setUp();
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < 40; frame++) streams[0].onSound(sound(50));
  const quiet = changes();
  detectors[0].detect(2001);
  await until(() => lines.some((line) => line.startsWith("Heard the wake word, but too late")));
  assert.match(lines.at(-1) ?? "", /^Heard the wake word, but too late to trust \(2\d\d\d ms behind\), so it was ignored\.$/);
  const first = listener.view().late;
  assert.equal(first.count, 1, "chats can see it was ignored, and how late it was");
  assert.equal(changes(), quiet + 1, "and are told at once");
  assert.ok(first.behindMs !== null && first.behindMs > 2000 && first.behindMs < 3000 && Number.isInteger(first.behindMs), String(first.behindMs));
  detectors[0].say({ type: "detection", data: { name: "hey_jarvis" }, payload: null });
  await until(() => lines.at(-1) === "Heard the wake word, but too late to trust (no time given), so it was ignored.");
  assert.deepEqual(listener.view().late, { count: 2, behindMs: null });
  const sentMs = detectors[0].sent.filter((event) => event.type === "audio-chunk").reduce((bytes, event) => bytes + (event.payload as Uint8Array).length, 0) / 32;
  detectors[0].say({ type: "detection", data: { name: "hey_jarvis", timestamp: sentMs - 2500.4 }, payload: null });
  await until(() => listener.view().late.count === 3);
  assert.deepEqual(listener.view().late, { count: 3, behindMs: 2500 }, "rounded to a whole millisecond");
  detectors[0].say({ type: "detection", data: { name: "hey_jarvis", timestamp: 999_999 }, payload: null });
  await until(() => lines.filter((line) => line.startsWith("Heard the wake word, but too late")).length === 4);
  assert.match(lines.at(-1) ?? "", /^Heard the wake word, but too late to trust \(its time is \d+ ms ahead of the sound sent\), so it was ignored\.$/);
  assert.deepEqual(listener.view().late, { count: 4, behindMs: null }, "a time ahead of the sound sent gives no lateness, rather than a negative one");
  assert.deepEqual(started, []);
  detectors[0].detect(1800);
  await until(() => started.length === 1);
  await listener.close();
});

test("a detection's time is counted from the latest audio-start, so one after a hold isn't taken as late", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, started, sound } = setUp({ gapMs: 0 });
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < 40; frame++) streams[0].onSound(sound(50));
  listener.hold("aa");
  streams[0].onSound(sound(50));
  listener.release("aa");
  for (let frame = 0; frame < 10; frame++) streams[0].onSound(sound(50));
  assert.equal(detectors[0].types().filter((type) => type === "audio-start").length, 2);
  detectors[0].detect();
  await until(() => started.length === 1);
  await listener.close();
});

test("holds are kept per chat: one letting go doesn't end another's, and the gap starts when the last lets go", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound } = setUp({ gapMs: 40 });
  listener.waiting();
  await connected(1);
  listener.hold("aa");
  listener.hold("bb");
  listener.release("aa");
  assert.equal(listener.view().held, true);
  streams[0].onSound(sound(100));
  assert.equal(detectors[0].types().includes("audio-chunk"), false);
  listener.release("cc");
  assert.equal(listener.view().held, true);
  listener.release("bb");
  assert.equal(listener.view().held, false);
  streams[0].onSound(sound(100));
  assert.equal(detectors[0].types().includes("audio-chunk"), false, "the gap after the last one");
  await pause(60);
  streams[0].onSound(sound(100));
  assert.equal(detectors[0].types().includes("audio-chunk"), true);
  await listener.close();
});

test("a chat letting go while another still holds starts no gap, so when the other's hold runs out it listens at once", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound } = setUp({ holdMs: 100, gapMs: 1_000 });
  listener.waiting();
  await connected(1);
  listener.hold("aa");
  listener.hold("bb");
  listener.release("aa");
  await pause(150);
  assert.equal(listener.view().held, false);
  streams[0].onSound(sound(100));
  assert.equal(detectors[0].types().includes("audio-chunk"), true);
  await listener.close();
});

test("one chat's hold runs out on its own, while another's goes on", { timeout: 5_000 }, async () => {
  const { listener, connected } = setUp({ holdMs: 100 });
  listener.waiting();
  await connected(1);
  listener.hold("aa");
  await pause(60);
  listener.hold("bb");
  await pause(60);
  assert.equal(listener.view().held, true);
  await until(() => !listener.view().held, 1000);
  await listener.close();
});

test("the room is measured from the last 3 seconds only", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, lines } = setUp();
  listener.waiting();
  await connected(1);
  const level = (value: number) => {
    const piece = Buffer.alloc(3200);
    for (let index = 0; index < 1600; index++) piece.writeInt16LE(index % 2 === 0 ? value : -value, index * 2);
    return piece;
  };
  for (let frame = 0; frame < 30; frame++) streams[0].onSound(level(50));
  for (let frame = 0; frame < 30; frame++) streams[0].onSound(level(1000));
  detectors[0].detect();
  await until(() => lines.some((line) => line.startsWith("Heard the wake word.")));
  assert.equal(lines.find((line) => line.startsWith("Heard the wake word.")), "Heard the wake word. The room's background is 1000, so speech is anything above 3000.");
  await listener.close();
});

test("a chat's wait that's ended twice counts once, so a second chat still keeps the microphone open", { timeout: 5_000 }, async () => {
  const { listener, connected, streams } = setUp();
  const first = listener.waiting();
  await connected(1);
  first();
  first();
  const second = listener.waiting();
  await pause(150);
  assert.deepEqual(streams[0].stopped, []);
  second();
  await listener.close();
});

test("a hold running out is reported even with no sound coming in, so a waiting chat hears of it", { timeout: 5_000 }, async () => {
  const { listener, connected, changes } = setUp({ holdMs: 50 });
  listener.waiting();
  await connected(1);
  listener.hold("aa");
  const before = changes();
  await pause(120);
  assert.ok(changes() > before);
  await listener.close();
});

test("with the word check, a recording after the talk button looks at the words with ears's usual pause, and only a chat waiting with judge on, or one that was a moment ago, is asked about unsure ones", { timeout: 5_000 }, async () => {
  const looks: { sound: Uint8Array; answer: (text: string) => void }[] = [];
  const { listener, connected, streams, earsState, sound } = setUp({ settleMs: 0, quietForMs: 1500, words: (heard) => new Promise<string>((resolve) => looks.push({ sound: heard, answer: resolve })) });
  const unjudged = listener.waiting();
  await connected(1);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  const press = () => {
    let made: Tap | null = null;
    listener.press(() => ((earsState.state = "recording"), (made = listener.tap("button")), { ok: true as const, id: 1 }));
    return made as unknown as Tap;
  };
  const first = press();
  streams[0].onSound(sound(1300, 2));
  streams[0].onSound(sound(10, 4));
  assert.equal(looks.length, 1, "0.4 seconds after the last speech");
  assert.equal(looks[0].sound.length, frameBytes * 6);
  looks[0].answer("turn the lights off");
  await pause(5);
  assert.deepEqual([listener.asking(), first.asking()], [null, null], "the only chat waiting didn't say it would judge");
  assert.equal(listener.judge(1, "done"), false);
  streams[0].onSound(sound(10, 11));
  assert.equal((await first.ended).reason, "it went quiet for 1.5 seconds after you spoke");
  earsState.state = "idle";
  const judge = listener.waiting(true);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  const second = press();
  streams[0].onSound(sound(1300, 2));
  streams[0].onSound(sound(10, 4));
  looks[1].answer("turn the lights off");
  await pause(5);
  assert.deepEqual(listener.asking(), { n: 1, text: "turn the lights off" });
  assert.equal(listener.judge(1, "done"), true);
  assert.equal(listener.asking(), null);
  streams[0].onSound(sound(10, 3));
  const stopped = await second.ended;
  assert.deepEqual([stopped.reason, stopped.text, stopped.words], ["it went quiet for 0.7 seconds after you spoke", "turn the lights off", { looks: 1, verdict: "done", by: "chat" }]);
  assert.deepEqual([listener.asking(), listener.judge(1, "more")], [null, false], "with no recording there's nothing to ask or answer");
  earsState.state = "idle";
  judge();
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  const third = press();
  streams[0].onSound(sound(1300, 2));
  streams[0].onSound(sound(10, 4));
  looks[2].answer("turn the lights off");
  await pause(5);
  assert.deepEqual(third.asking(), { n: 1, text: "turn the lights off" }, "the judging chat's wait ended a moment ago, so it's between waits");
  await third.stop("done");
  earsState.state = "idle";
  await pause(80);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  const fourth = press();
  streams[0].onSound(sound(1300, 2));
  streams[0].onSound(sound(10, 4));
  looks[3].answer("turn the lights off");
  await pause(5);
  assert.equal(fourth.asking(), null, "the judging chat has been gone longer than a chat is counted as present");
  await fourth.stop("done");
  earsState.state = "idle";
  unjudged();
  await listener.close();
});

test("without the word check, a recording never looks at the words", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, earsState, sound } = setUp({ settleMs: 0, quietForMs: 300 });
  listener.waiting(true);
  await connected(1);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  let made: Tap | null = null;
  listener.press(() => ((earsState.state = "recording"), (made = listener.tap("button")), { ok: true as const, id: 1 }));
  const tap = made as unknown as Tap;
  streams[0].onSound(sound(1300, 2));
  streams[0].onSound(sound(10, 3));
  const stopped = await tap.ended;
  assert.deepEqual([stopped.reason, stopped.words, stopped.text, tap.asking()], ["it went quiet for 0.3 seconds after you spoke", undefined, undefined, null]);
  earsState.state = "idle";
  await listener.close();
});

const chunksTo = (detector: { types(): string[] }) => detector.types().filter((type) => type === "audio-chunk").length;
const silent = (sound: Uint8Array) => sound.every((byte) => byte === 0);

test("with interrupting set to wake, a hold doesn't stop the feeding, and the wake word heard in it starts a recording with nothing from before it, silence until the hold is let go, and the room as it was before he spoke", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound, lines, started, taps } = setUp({ interrupt: "wake" });
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  assert.equal(listener.view().interrupt, "wake");
  listener.hold("aa");
  const before = chunksTo(detectors[0]);
  for (let frame = 0; frame < 30; frame++) streams[0].onSound(sound(5000));
  assert.equal(chunksTo(detectors[0]), before + 30, "the wake word is still listened for while he speaks");
  assert.equal(detectors[0].types().includes("audio-stop"), false);
  assert.deepEqual([listener.view().held, listener.view().listening], [true, true]);
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.deepEqual(started, ["wake"]);
  assert.deepEqual(lines.slice(-2), ["Heard the wake word. The room's background is 400, so speech is anything above 1200.", "It came while Jarvis was speaking, so it cuts in."]);
  streams[0].onSound(sound(5000, 3));
  listener.release("aa");
  streams[0].onSound(sound(5000));
  await pause(80);
  streams[0].onSound(sound(2000, 2));
  streams[0].onSound(sound(10, 2));
  const stopped = await taps[0].ended;
  assert.equal(stopped.reason, "it went quiet for 0.2 seconds after you spoke");
  assert.equal(stopped.sound.length, frameBytes * 8, "no sound from before the wake word, where his voice was");
  assert.equal(silent(stopped.sound.subarray(0, frameBytes * 4)), true, "what the microphone heard while he was still speaking, and in the half second after he stopped, is left out");
  assert.equal(silent(stopped.sound.subarray(frameBytes * 4, frameBytes * 5)), false);
  await listener.close();
});

test("with interrupting set to wake, a wake word heard just after he stops starts a recording with none of his voice in it: nothing from before, and silence until the gap after the hold has passed", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound, lines, started, taps } = setUp({ interrupt: "wake" });
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  listener.hold("aa");
  for (let frame = 0; frame < 20; frame++) streams[0].onSound(sound(9000));
  listener.release("aa");
  streams[0].onSound(sound(9000));
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.equal(lines.includes("It came while Jarvis was speaking, so it cuts in."), false, "he'd already stopped");
  streams[0].onSound(sound(9000));
  await pause(80);
  streams[0].onSound(sound(2000, 2));
  streams[0].onSound(sound(10, 2));
  const stopped = await taps[0].ended;
  assert.equal(stopped.sound.length, frameBytes * 5, "nothing from before the wake word");
  assert.equal(silent(stopped.sound.subarray(0, frameBytes)), true, "and silence while his last sound may still be in the room");
  assert.equal(silent(stopped.sound.subarray(frameBytes, frameBytes * 2)), false);
  await listener.close();
  const later = setUp({ interrupt: "wake" });
  later.listener.waiting();
  await later.connected(1);
  for (let frame = 0; frame < roomFrames; frame++) later.streams[0].onSound(later.sound(400));
  later.listener.hold("aa");
  later.streams[0].onSound(later.sound(9000, 5));
  later.listener.release("aa");
  await pause(80);
  later.streams[0].onSound(later.sound(700, 3));
  later.detectors[0].detect();
  await until(() => later.started.length === 1);
  later.streams[0].onSound(later.sound(2000, 2));
  later.streams[0].onSound(later.sound(10, 2));
  const kept = await later.taps[0].ended;
  assert.equal(kept.sound.length, frameBytes * 7, "once the gap has passed, the sound from before a wake word is kept again, from after the gap only");
  assert.equal(silent(kept.sound.subarray(0, frameBytes * 5)), false);
  await later.listener.close();
});

test("with interrupting on there's no gap after a hold, his voice never counts as the room, and the talk button works while he speaks but a follow-up still doesn't", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound, lines, started } = setUp({ interrupt: "wake" });
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  listener.hold("aa");
  for (let frame = 0; frame < 40; frame++) streams[0].onSound(sound(5000));
  assert.deepEqual(listener.follow(5_000, () => ({ ok: true as const, id: 1 })), { ok: false, error: stillSpeaking });
  listener.release("aa");
  const before = chunksTo(detectors[0]);
  streams[0].onSound(sound(400));
  assert.equal(chunksTo(detectors[0]), before + 1, "fed straight after the hold");
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.equal(lines.filter((line) => line.startsWith("Heard the wake word.")).at(-1), "Heard the wake word. The room's background is 400, so speech is anything above 1200.");
  assert.equal(lines.includes("It came while Jarvis was speaking, so it cuts in."), false);
  await listener.close();
  const second = setUp({ interrupt: "wake" });
  second.listener.waiting();
  await second.connected(1);
  for (let frame = 0; frame < roomFrames; frame++) second.streams[0].onSound(second.sound(400));
  second.listener.hold("aa");
  const pressed = second.listener.press(() => ((second.earsState.state = "recording"), second.listener.tap("button"), { ok: true as const, id: 1 }));
  assert.deepEqual(pressed, { ok: true, id: 1 });
  await second.listener.close();
});

test("with interrupting set to speech, 0.3 seconds of sound louder than speech in the room while he speaks starts a recording that keeps the half second before it, and nothing shorter, quieter or outside a hold does", { timeout: 5_000 }, async () => {
  assert.equal(cutInMs, 300);
  const { listener, connected, streams, sound, lines, started, taps } = setUp({ interrupt: "speech" });
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  streams[0].onSound(sound(1300, 5));
  assert.deepEqual(started, [], "nobody is speaking, so only the wake word starts a recording");
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  assert.equal(listener.view().interrupt, "speech");
  listener.hold("aa");
  streams[0].onSound(sound(1300, 2));
  streams[0].onSound(sound(400));
  streams[0].onSound(sound(1200, 5));
  streams[0].onSound(sound(1300, 2));
  assert.deepEqual(started, [], "two tenths, then a quiet one, then sound no louder than the line, then two tenths again");
  listener.release("aa");
  streams[0].onSound(sound(400));
  listener.hold("aa");
  streams[0].onSound(sound(1300, 2));
  assert.deepEqual(started, [], "loud sound from an earlier hold doesn't count towards this one");
  streams[0].onSound(sound(1300));
  assert.deepEqual(started, ["wake"]);
  assert.equal(lines.at(-1), "Heard speech while Jarvis was speaking. The room's background is 400, so speech is anything above 1200.");
  streams[0].onSound(sound(1300, 2));
  streams[0].onSound(sound(10, 2));
  const stopped = await taps[0].ended;
  assert.equal(stopped.sound.length, frameBytes * 9, "the half second from before, then what came after");
  assert.equal(silent(stopped.sound.subarray(0, frameBytes * 5)), false, "the sound is kept while he's still speaking: this needs a microphone that doesn't hear him");
  await listener.close();
  const worded = setUp({ interrupt: "speech" });
  worded.listener.waiting();
  await worded.connected(1);
  for (let frame = 0; frame < roomFrames; frame++) worded.streams[0].onSound(worded.sound(400));
  worded.listener.hold("aa");
  worded.streams[0].onSound(worded.sound(900, 2));
  worded.detectors[0].detect();
  await until(() => worded.started.length === 1);
  worded.streams[0].onSound(worded.sound(1300, 2));
  worded.streams[0].onSound(worded.sound(10, 2));
  const afterWord = await worded.taps[0].ended;
  assert.equal(afterWord.sound.length, frameBytes * 4, "the wake word in a hold keeps nothing from before it in this mode too");
  assert.equal(silent(afterWord.sound.subarray(0, frameBytes * 2)), false, "but what follows is the real sound");
  await worded.listener.close();
});

test("speech only interrupts when that's what interrupting is set to, and when ears knows the room", { timeout: 5_000 }, async () => {
  for (const interrupt of ["wake", "off", undefined] as const) {
    const { listener, connected, streams, sound, started } = setUp({ interrupt });
    listener.waiting();
    await connected(1);
    for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
    listener.hold("aa");
    streams[0].onSound(sound(1300, 6));
    assert.deepEqual(started, [], String(interrupt));
    assert.equal("interrupt" in listener.view(), interrupt === "wake");
    await listener.close();
  }
  const { listener, connected, streams, sound, started } = setUp({ interrupt: "speech" });
  listener.waiting();
  await connected(1);
  listener.hold("aa");
  streams[0].onSound(sound(1300, 6));
  assert.deepEqual(started, [], "he spoke before ears had heard the room");
  await listener.close();
});

test("with a loudness meter, the room's levels go to it only while nobody holds the wake word, and stopping listening clears it", { timeout: 5_000 }, async () => {
  const pushed: number[][] = [];
  let clears = 0;
  const { listener, connected, streams, sound } = setUp({ loudness: { push: (levels) => void pushed.push([...levels]), read: () => null, clear: () => void clears++ } });
  listener.waiting();
  await connected(1);
  const before = clears;
  streams[0].onSound(sound(1_000, 2));
  assert.deepEqual(pushed, [[1_000, 1_000]]);
  listener.hold("ab");
  streams[0].onSound(sound(2_000));
  assert.deepEqual(pushed, [[1_000, 1_000]]);
  listener.release("ab");
  await pause(80);
  assert.ok(clears > before);
  await listener.close();
});

test("with house sounds, the room's sound goes to them only while nobody holds the wake word, and stopping listening clears them", { timeout: 5_000 }, async () => {
  const pushed: number[] = [];
  let clears = 0;
  const { listener, connected, streams, sound } = setUp({ sounds: { push: (bytes) => void pushed.push(bytes.length), read: () => ({ last: 0, sounds: [] }), clear: () => void clears++, forget() {} } });
  listener.waiting();
  await connected(1);
  const before = clears;
  const first = sound(1_000, 2);
  streams[0].onSound(first);
  assert.deepEqual(pushed, [first.length]);
  listener.hold("ab");
  streams[0].onSound(sound(2_000));
  assert.deepEqual(pushed, [first.length]);
  listener.release("ab");
  await pause(80);
  assert.ok(clears > before);
  await listener.close();
});

const checkedLine = /^Checked the (wake word|cut-in): (\d+) ms of speech in the 1\.5 seconds before it, (\d+) ms in one run in its last second, so it counts as (spoken|a noise)\.$/;

function checked(lines: string[]) {
  return lines.flatMap((line) => {
    const found = checkedLine.exec(line);
    return found === null ? [] : [{ what: found[1], speechMs: Number(found[2]), runMs: Number(found[3]), verdict: found[4] }];
  });
}

test("with the noise check, every wake word it checks logs what it measured, taken or not, and every one taken logs how late it came, as numbers only", { timeout: 5_000 }, async () => {
  assert.equal(checkSpanMs, 1000);
  const checker = speechChecker();
  const { listener, connected, streams, detectors, started, sound, lines, earsState } = setUp({ check: checker.check });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 10));
  streams[0].onSound(sound(77, 6));
  streams[0].onSound(sound(20, 2));
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.deepEqual(lines.slice(-3), ["Checked the wake word: 608 ms of speech in the 1.5 seconds before it, 608 ms in one run in its last second, so it counts as spoken.", "The wake word reached ears 100 ms after its own time.", "Heard the wake word. The room's background is 20, so speech is anything above 300."]);
  earsState.state = "idle";
  await listener.close();
  const cough = setUp({ check: speechChecker().check });
  cough.listener.waiting();
  await cough.connected(1);
  cough.streams[0].onSound(cough.sound(20, 13));
  cough.streams[0].onSound(cough.sound(77, 2));
  cough.detectors[0].detect();
  await until(() => cough.listener.view().noise === 1);
  const measured = checked(cough.lines);
  assert.deepEqual([measured.length, measured[0].what, measured[0].verdict], [1, "wake word", "a noise"]);
  assert.ok(measured[0].speechMs < 300 && measured[0].runMs <= measured[0].speechMs, JSON.stringify(measured[0]));
  assert.equal(cough.lines.some((line) => line.startsWith("The wake word reached ears")), false, "one that's ignored isn't timed");
  await cough.listener.close();
  const plain = setUp();
  plain.listener.waiting();
  await plain.connected(1);
  plain.streams[0].onSound(plain.sound(20, 15));
  plain.detectors[0].detect(400);
  await until(() => plain.started.length === 1);
  assert.deepEqual(plain.lines.slice(-2), ["The wake word reached ears 500 ms after its own time.", "Heard the wake word. The room's background is 20, so speech is anything above 300."]);
  assert.equal(checked(plain.lines).length, 0, "nothing is measured without the check");
  plain.earsState.state = "idle";
  await plain.listener.close();
});

async function judged(options: Partial<ListenerDeps>, pieces: [number, number][], lateBy = 0) {
  const made = setUp({ check: speechChecker().check, ...options });
  made.listener.waiting();
  await made.connected(1);
  for (const [level, frames] of pieces) made.streams[0].onSound(made.sound(level, frames));
  made.detectors[0].detect(lateBy);
  await until(() => made.started.length === 1 || made.listener.view().noise === 1);
  const result = { taken: made.started.length === 1, lines: [...made.lines], measured: checked(made.lines)[0], view: made.listener.view() };
  made.earsState.state = "idle";
  await made.listener.close();
  return result;
}

test("with the noise check set to need one run of speech, only the wake word's own last second counts, as one unbroken run, so speech from earlier or in scattered bits no longer passes a cough", { timeout: 10_000 }, async () => {
  const earlier: [number, number][] = [[77, 5], [20, 9], [77, 1], [20, 1]];
  const scattered: [number, number][] = [[20, 6], [77, 2], [20, 2], [77, 2], [20, 2], [77, 2], [20, 1]];
  const spoken: [number, number][] = [[20, 9], [77, 6], [20, 1]];
  for (const [name, pieces] of [["speech from over a second before", earlier], ["scattered bits of speech", scattered]] as const) {
    const before = await judged({}, pieces);
    assert.equal(before.taken, true, `${name}: taken with the setting off, as before`);
    assert.equal(before.view.noiseRunMs, undefined);
    const after = await judged({ checkRunMs: 400 }, pieces);
    assert.equal(after.taken, false, `${name}: ignored`);
    assert.deepEqual([before.measured.speechMs >= 300, before.measured.runMs < 400, before.measured.verdict, after.measured.verdict], [true, true, "spoken", "a noise"], JSON.stringify(before.measured));
    assert.deepEqual([after.measured.speechMs, after.measured.runMs], [before.measured.speechMs, before.measured.runMs], "the figures are the same either way");
    assert.equal(after.lines.at(-1), `Heard the wake word, but the speech detector heard only ${after.measured.runMs} ms of speech in one run in the second before it, under the 400 ms it was set to need, so it was taken as a noise, like a cough, and ignored.`);
    assert.equal(after.view.noiseRunMs, 400);
  }
  const real = await judged({ checkRunMs: 400 }, spoken);
  assert.deepEqual([real.taken, real.measured.verdict, real.measured.runMs >= 400], [true, "spoken", true], JSON.stringify(real.measured));
  const exact = await judged({ checkRunMs: real.measured.runMs }, spoken);
  assert.equal(exact.taken, true, "a run exactly as long as it's set to need is enough");
  const short = await judged({ checkRunMs: real.measured.runMs + 32 }, spoken);
  assert.deepEqual([short.taken, short.measured.runMs], [false, real.measured.runMs], "and one piece less isn't");
  const late = await judged({ checkRunMs: 400 }, [[20, 4], [77, 6], [20, 13]], 1200);
  assert.deepEqual([late.taken, late.measured.verdict], [true, "spoken"], "a late one is judged on the second before its own time");
  const unchecked = await judged({ checkRunMs: 400, check: undefined }, [[20, 15]]);
  assert.deepEqual([unchecked.taken, unchecked.view.noiseRunMs], [true, undefined], "without the noise check the setting does nothing");
});

test("with cut-ins checked, a wake word while Jarvis speaks goes through the noise check: a noise doesn't interrupt him, and a spoken one still cuts in with nothing from before it", { timeout: 5_000 }, async () => {
  const checker = speechChecker();
  const { listener, connected, streams, detectors, started, sound, lines, taps, changes } = setUp({ check: checker.check, interrupt: "wake", interruptCheck: true });
  assert.equal(listener.view().interruptCheck, true);
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 15));
  listener.hold("aa");
  streams[0].onSound(sound(20, 13));
  streams[0].onSound(sound(77, 2));
  const before = changes();
  detectors[0].detect();
  await until(() => listener.view().noise === 1);
  assert.deepEqual(started, [], "the cough started nothing");
  assert.deepEqual([listener.view().held, listener.view().listening], [true, true]);
  assert.deepEqual(checked(lines).map((one) => [one.what, one.verdict]), [["cut-in", "a noise"]]);
  assert.equal(lines.at(-1), "It came while Jarvis was speaking, so he wasn't interrupted.");
  assert.match(lines.at(-2) ?? "", /^Heard the wake word, but the speech detector heard only \d+ ms of speech in the 1\.5 seconds before it, /);
  assert.ok(changes() > before, "a waiting chat hears of it");
  streams[0].onSound(sound(77, 8));
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.deepEqual(checked(lines).map((one) => [one.what, one.verdict]), [["cut-in", "a noise"], ["cut-in", "spoken"]]);
  assert.deepEqual(lines.slice(-2), ["Heard the wake word. The room's background is 20, so speech is anything above 300.", "It came while Jarvis was speaking, so it cuts in."]);
  assert.equal(listener.checked()?.cutIn, true, "a checked cut-in's figures are marked as a cut-in's, so a later mark says so and the wake report, which never counts a cut-in among its runs, moves no run for it");
  const stopped = await taps[0].stop("asked to stop");
  assert.equal(stopped.sound.length, 0, "none of the sound ears kept while he spoke is in the recording");
  listener.release("aa");
  await listener.close();
});

test("whether a checked wake word was a cut-in is decided once, when it came, for both its Checked line and the figures kept for a later mark, even if Jarvis stops or starts speaking while it's checked", { timeout: 5_000 }, async () => {
  const gated = () => {
    const base = speechChecker();
    let open: () => void = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const check = (): Detector => {
      const detector = base.check();
      return { frame: async (heard) => (await gate, detector.frame(heard)) };
    };
    return { check, open: () => open(), made: () => base.made() };
  };
  const stops = gated();
  const a = setUp({ check: stops.check, interrupt: "wake", interruptCheck: true, gapMs: 1 });
  a.listener.waiting();
  await a.connected(1);
  a.streams[0].onSound(a.sound(20, 15));
  a.listener.hold("aa");
  a.streams[0].onSound(a.sound(20, 13));
  a.streams[0].onSound(a.sound(77, 8));
  a.detectors[0].detect();
  await until(() => stops.made() === 1);
  a.listener.release("aa");
  stops.open();
  await until(() => a.started.length === 1);
  assert.deepEqual(checked(a.lines).map((one) => [one.what, one.verdict]), [["cut-in", "spoken"]]);
  assert.ok(!a.lines.includes("It came while Jarvis was speaking, so it cuts in."), "he had stopped by the time it was taken");
  const cut = a.listener.checked();
  assert.deepEqual([cut?.cutIn, Math.round(cut?.runMs ?? -1)], [true, checked(a.lines)[0].runMs], "its figures are kept as a cut-in's, as its line says, so marking it moves no other wake's run");
  a.earsState.state = "idle";
  await a.listener.close();
  const starts = gated();
  const b = setUp({ check: starts.check, interrupt: "wake", interruptCheck: true, gapMs: 1 });
  b.listener.waiting();
  await b.connected(1);
  b.streams[0].onSound(b.sound(20, 10));
  b.streams[0].onSound(b.sound(77, 15));
  b.detectors[0].detect();
  await until(() => starts.made() === 1);
  b.listener.hold("bb");
  starts.open();
  await until(() => b.started.length === 1);
  assert.deepEqual(checked(b.lines).map((one) => [one.what, one.verdict]), [["wake word", "spoken"]]);
  assert.ok(b.lines.includes("It came while Jarvis was speaking, so it cuts in."), "he had started by the time it was taken");
  const woke = b.listener.checked();
  assert.deepEqual([woke?.cutIn, Math.round(woke?.runMs ?? -1)], [undefined, checked(b.lines)[0].runMs], "and a wake word's figures are kept as a wake word's, so its mark still takes its run out of the real ones");
  b.earsState.state = "idle";
  b.listener.release("bb");
  await b.listener.close();
});

test("with cut-ins checked, a wake word just after Jarvis stops is checked on sound that has his voice in it, and its recording still starts after his voice", { timeout: 5_000 }, async () => {
  const judgedOn: Uint8Array[] = [];
  const check = (): Detector => ({ frame: async (heard) => (judgedOn.push(new Uint8Array(heard)), Array.from({ length: Math.floor(heard.length / 1024) }, () => 0.9)) });
  const { listener, connected, streams, detectors, earsState, kept } = keeping({ check, interrupt: "wake", interruptCheck: true, gapMs: 1 });
  listener.waiting();
  await connected(1);
  for (let piece = 0; piece < 15; piece++) streams[0].onSound(Buffer.alloc(3200, 5));
  listener.hold("aa");
  for (let piece = 0; piece < 10; piece++) streams[0].onSound(Buffer.alloc(3200, 9));
  listener.release("aa");
  await pause(30);
  for (let piece = 0; piece < 2; piece++) streams[0].onSound(Buffer.alloc(3200, 7));
  detectors[0].detect();
  await until(() => kept.length === 1);
  assert.equal(judgedOn.length, 1);
  assert.equal(judgedOn[0].length, 48_000);
  assert.ok(judgedOn[0].includes(9), "the check heard his voice, as it must to judge a cut-in");
  assert.equal(kept[0].length, 6400);
  assert.ok(kept[0].every((byte) => byte === 7), "the recording has none of it");
  earsState.state = "idle";
  await listener.close();
  const off = setUp({ check, interrupt: "wake" });
  off.listener.waiting();
  await off.connected(1);
  off.streams[0].onSound(off.sound(20, 15));
  off.listener.hold("aa");
  off.streams[0].onSound(off.sound(20, 15));
  off.detectors[0].detect();
  await until(() => off.started.length === 1);
  assert.deepEqual([judgedOn.length, off.listener.view().interruptCheck], [1, undefined], "with the setting off a cut-in is taken unchecked, as before");
  off.earsState.state = "idle";
  off.listener.release("aa");
  await off.listener.close();
  const noCheck = setUp({ interrupt: "wake", interruptCheck: true });
  noCheck.listener.waiting();
  await noCheck.connected(1);
  noCheck.listener.hold("aa");
  noCheck.streams[0].onSound(noCheck.sound(20, 15));
  noCheck.detectors[0].detect();
  await until(() => noCheck.started.length === 1);
  assert.equal(noCheck.listener.view().interruptCheck, undefined, "without the noise check there's nothing to check with");
  noCheck.earsState.state = "idle";
  noCheck.listener.release("aa");
  await noCheck.listener.close();
});

test("a wake word that's too late while Jarvis speaks is logged as a cut-in lost, and after a cut-in the log says how long he took to stop", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, detectors, sound, lines, started, earsState } = setUp({ interrupt: "wake" });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 40));
  detectors[0].detect(2500);
  await until(() => listener.view().late.count === 1);
  assert.equal(lines.at(-1), "Heard the wake word, but too late to trust (2600 ms behind), so it was ignored.");
  listener.hold("aa");
  streams[0].onSound(sound(20, 5));
  detectors[0].detect(2500);
  await until(() => listener.view().late.count === 2);
  assert.equal(lines.at(-1), "Heard the wake word, but too late to trust (2600 ms behind), so it was ignored. It came while Jarvis was speaking, so a cut-in was lost.");
  listener.release("aa");
  assert.equal(lines.some((line) => line.startsWith("Jarvis stopped speaking")), false, "nothing cut in, so there's nothing to time");
  listener.hold("aa");
  streams[0].onSound(sound(20, 5));
  detectors[0].detect();
  await until(() => started.length === 1);
  listener.release("aa");
  assert.match(lines.at(-1) ?? "", /^Jarvis stopped speaking \d+ ms after the cut-in\.$/);
  listener.hold("aa");
  listener.release("aa");
  assert.equal(lines.filter((line) => line.startsWith("Jarvis stopped speaking")).length, 1, "each cut-in is timed once");
  earsState.state = "idle";
  await listener.close();
  const lapsed = setUp({ interrupt: "wake", holdMs: 60 });
  lapsed.listener.waiting();
  await lapsed.connected(1);
  lapsed.listener.hold("aa");
  lapsed.streams[0].onSound(lapsed.sound(20, 5));
  lapsed.detectors[0].detect();
  await until(() => lapsed.started.length === 1);
  await until(() => !lapsed.listener.view().held);
  await pause(80);
  lapsed.listener.hold("aa");
  lapsed.listener.release("aa");
  assert.equal(lapsed.lines.some((line) => line.startsWith("Jarvis stopped speaking")), false, "a hold that ran out by itself after a cut-in isn't timed against a later one");
  lapsed.earsState.state = "idle";
  await lapsed.listener.close();
});

test("the sound from while Jarvis speaks is kept for the check only with cut-ins checked, and thrown away as it comes otherwise", { timeout: 5_000 }, async () => {
  for (const [interruptCheck, kept] of [[false, 0], [true, 32_000]] as const) {
    const made: ReturnType<typeof createRecent>[] = [];
    const { listener, connected, streams } = setUp({ check: speechChecker().check, interrupt: "wake", interruptCheck, recent: (bytes) => (made.push(createRecent(bytes)), made[0]) });
    listener.waiting();
    await connected(1);
    listener.hold("aa");
    for (let piece = 0; piece < 10; piece++) streams[0].onSound(Buffer.alloc(3200, 9));
    assert.equal(made[0].bytes(), kept, String(interruptCheck));
    listener.release("aa");
    await listener.close();
  }
});

const backLine = /^The microphone is sending sound again, after [0-9.]+ seconds? of none\.$/;

test("a microphone that stays open but sends no sound is a problem a waiting chat is told of, said once, and it clears when sound comes back", { timeout: 10_000 }, async () => {
  assert.deepEqual([micQuietMs, micReopens, howToRestart], [5000, 3, "bash host/ears.sh stop, then start, then unmute"]);
  assert.equal(micQuietProblem(micQuietMs), "the microphone has sent no sound for 5 seconds, so ears can't hear you. If it stays like this, run bash host/ears.sh stop, then start, then unmute");
  for (const text of [micQuietProblem(micQuietMs), micReopeningProblem(micQuietMs, 3), micGaveUpProblem]) assert.ok(text.length <= 200, `Jarvis cuts a problem at 200 characters: ${text.length}`);
  const { listener, connected, streams, sound, lines, failed, changes } = setUp({ micQuietMs: 60 });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20));
  assert.equal(listener.view().problem, null);
  const before = changes();
  await until(() => listener.view().problem !== null, 8_000);
  assert.equal(listener.view().problem, micQuietProblem(60));
  assert.ok(changes() > before, "a waiting chat hears of it");
  await pause(150);
  assert.equal(lines.filter((line) => line === "The microphone has gone quiet: no sound for 0.1 seconds while it's open.").length, 1);
  assert.deepEqual([streams.length, streams[0].stopped.length, failed.length, listener.view().micReopen], [1, 0, 0, undefined], "it's only said: the microphone is left as it is");
  const told = changes();
  streams[0].onSound(sound(20));
  assert.equal(listener.view().problem, null);
  assert.match(lines.at(-1) ?? "", backLine);
  assert.ok(changes() > told);
  await until(() => listener.view().problem !== null, 8_000);
  assert.equal(lines.filter((line) => line.startsWith("The microphone has gone quiet")).length, 2, "and a second time is said again");
  await listener.close();
});

test("a microphone that's closed because nobody is listening takes its problem with it, and one that never sent a sound is caught too", { timeout: 10_000 }, async () => {
  const { listener, connected, streams, lines } = setUp({ micQuietMs: 40, presenceMs: 150 });
  const done = listener.waiting();
  await connected(1);
  await until(() => listener.view().problem === micQuietProblem(40), 8_000);
  done();
  await until(() => streams[0].stopped.length === 1, 8_000);
  assert.equal(listener.view().problem, null);
  assert.equal(lines.some((line) => backLine.test(line)), false, "no sound came back, so it isn't said that it did");
  await listener.close();
});

test("a quiet microphone is said before a wake-word server that can't be reached, and neither clears the other", { timeout: 10_000 }, async () => {
  const { listener, streams, sound, earsState } = setUp({ failConnects: 99, micQuietMs: 60, retryMs: 5_000 });
  listener.waiting();
  await until(() => listener.view().problem !== null, 8_000);
  const serverProblem = listener.view().problem;
  assert.match(serverProblem ?? "", /^the wake-word server can't be reached/);
  earsState.state = "recording";
  listener.tap("push");
  await until(() => streams.length === 1);
  await until(() => listener.view().problem === micQuietProblem(60), 8_000);
  streams[0].onSound(sound(20));
  assert.equal(listener.view().problem, serverProblem);
  earsState.state = "idle";
  await listener.close();
});

test("with reopening on, a quiet microphone is closed and opened again, three times at most until sound comes back, saying each try", { timeout: 20_000 }, async () => {
  const { listener, connected, streams, sound, lines, failed } = setUp({ micQuietMs: 60, micReopen: true });
  assert.equal(listener.view().micReopen, true);
  listener.waiting();
  await connected(1);
  await until(() => streams.length === 2, 8_000);
  assert.equal(listener.view().problem, micReopeningProblem(60, 1));
  assert.deepEqual(streams[0].stopped, ["it sent no sound for 0.1 seconds, so ears is opening it again"]);
  await until(() => listener.view().problem === micGaveUpProblem, 15_000);
  assert.equal(streams.length, 4);
  await pause(300);
  assert.equal(streams.length, 4, "it stops at three, so it can't go round for ever");
  assert.deepEqual(lines.filter((line) => line.startsWith("Opening the microphone again")), ["Opening the microphone again (try 1 of 3).", "Opening the microphone again (try 2 of 3).", "Opening the microphone again (try 3 of 3).", "Opening the microphone again 3 times didn't bring the sound back, so ears has stopped trying."]);
  assert.equal(lines.filter((line) => line.startsWith("The microphone has gone quiet")).length, 1);
  assert.equal(failed.length, 0, "ears itself isn't failed by it");
  streams[2].onSound(sound(20));
  assert.equal(listener.view().problem, micGaveUpProblem, "sound from a microphone already closed doesn't count");
  streams[3].onSound(sound(20));
  assert.equal(listener.view().problem, null);
  assert.match(lines.at(-1) ?? "", backLine);
  await until(() => streams.length === 5, 8_000);
  assert.equal(listener.view().problem, micReopeningProblem(60, 1), "once sound has come back it has its three tries again");
  await listener.close();
});

test("a mute while a quiet microphone is still closing for another try takes its problem and its tries with it, so after it the tries start again at one", { timeout: 20_000 }, async () => {
  const { listener, connected, streams, sound, lines, earsState } = setUp({ micQuietMs: 60, micReopen: true, slowStop: true });
  listener.waiting();
  await connected(1);
  await until(() => streams[0].stopped.length === 1, 8_000);
  assert.equal(listener.view().problem, micReopeningProblem(60, 1));
  earsState.state = "muted";
  listener.update();
  assert.equal(listener.view().problem, null, "muted, it's no longer the microphone's problem");
  streams[0].finish();
  await pause(30);
  assert.equal(streams.length, 1, "nothing is opened while muted");
  earsState.state = "idle";
  listener.update();
  await connected(2);
  await until(() => streams.length === 2, 8_000);
  streams[1].onSound(sound(20));
  assert.equal(lines.filter((line) => backLine.test(line)).length, 0, "the muted time isn't counted as the microphone being quiet");
  await until(() => lines.filter((line) => line.startsWith("Opening the microphone again")).length === 2, 8_000);
  assert.deepEqual(lines.filter((line) => line.startsWith("Opening the microphone again")), ["Opening the microphone again (try 1 of 3).", "Opening the microphone again (try 1 of 3)."]);
  streams[1].finish();
  await listener.close();
});

test("once ears has stopped opening a quiet microphone again, that's said once, however often it looks again", { timeout: 20_000 }, async () => {
  const { listener, connected, streams, lines } = setUp({ micQuietMs: 60, micReopen: true });
  listener.waiting();
  await connected(1);
  await until(() => listener.view().problem === micGaveUpProblem, 15_000);
  for (let look = 0; look < 3; look++) listener.update();
  await pause(150);
  assert.equal(lines.filter((line) => line.startsWith("Opening the microphone again 3 times")).length, 1);
  assert.equal(streams.length, 4);
  await listener.close();
});

test("a quiet microphone that then ends by itself takes its problem with it, so the failure isn't hidden and sound after it isn't said to have come back", { timeout: 10_000 }, async () => {
  const { listener, connected, streams, sound, lines, failed, earsState } = setUp({ micQuietMs: 60 });
  listener.waiting();
  await connected(1);
  await until(() => listener.view().problem === micQuietProblem(60), 8_000);
  streams[0].die("arecord exited");
  await until(() => failed.length === 1, 8_000);
  assert.equal(listener.view().problem, null);
  earsState.state = "idle";
  listener.update();
  await until(() => streams.length === 2, 8_000);
  streams[1].onSound(sound(20));
  assert.equal(lines.some((line) => backLine.test(line)), false);
  await listener.close();
});

test("the listener remembers what the noise check measured for the wake word it last took, and nothing for one it took unchecked", { timeout: 5_000 }, async () => {
  const checker = speechChecker();
  const { listener, connected, streams, detectors, started, sound, earsState, lines, taps } = setUp({ check: checker.check, interrupt: "wake" });
  assert.equal(listener.checked(), null);
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 10));
  streams[0].onSound(sound(77, 15));
  detectors[0].detect();
  await until(() => started.length === 1);
  const figures = /^Checked the wake word: (\d+) ms of speech in the 1\.5 seconds before it, (\d+) ms in one run in its last second, so it counts as spoken\.$/.exec(lines.find((line) => line.startsWith("Checked the wake word")) ?? "");
  assert.ok(figures !== null);
  const checked = listener.checked();
  assert.deepEqual([Math.round(checked?.speechMs ?? -1), Math.round(checked?.runMs ?? -1)], [Number(figures[1]), Number(figures[2])]);
  assert.ok(Number(figures[2]) > 0);
  if (checked !== null) checked.runMs = 0;
  assert.equal(Math.round(listener.checked()?.runMs ?? -1), Number(figures[2]), "a copy is handed out");
  await taps[0].stop("it went quiet");
  earsState.state = "idle";
  listener.update();
  listener.hold("chat-1");
  streams[streams.length - 1].onSound(sound(20, 15));
  detectors[detectors.length - 1].detect();
  await until(() => started.length === 2);
  assert.equal(listener.checked(), null, "a cut-in isn't checked, so the earlier wake word's figures don't stay");
  earsState.state = "idle";
  listener.release("chat-1");
  await listener.close();
});

test("a recording started by speech while Jarvis speaks carries no noise-check figures, even after a checked wake word", { timeout: 5_000 }, async () => {
  const checker = speechChecker();
  const { listener, connected, streams, detectors, started, sound, earsState, lines, taps } = setUp({ check: checker.check, interrupt: "speech" });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(20, 10));
  streams[0].onSound(sound(77, 15));
  detectors[0].detect();
  await until(() => started.length === 1);
  assert.notEqual(listener.checked(), null);
  await taps[0].stop("it went quiet");
  earsState.state = "idle";
  listener.update();
  for (let frame = 0; frame < roomFrames; frame++) streams[streams.length - 1].onSound(sound(20));
  listener.hold("chat-1");
  streams[streams.length - 1].onSound(sound(1300, 4));
  await until(() => started.length === 2);
  assert.ok((lines.at(-1) ?? "").startsWith("Heard speech while Jarvis was speaking."));
  assert.equal(listener.checked(), null);
  earsState.state = "idle";
  listener.release("chat-1");
  await listener.close();
});

test("while Whisper works on the last recording, Hey Jarvis is still listened for when there's a speech detector to check it with, and a spoken one starts a new recording over it", { timeout: 5_000 }, async () => {
  const checker = speechChecker();
  for (const deps of [{ secondCheck: checker.check }, { check: checker.check }]) {
    const { listener, connected, streams, detectors, started, sound, earsState, lines } = setUp(deps);
    listener.waiting();
    await connected(1);
    earsState.state = "working";
    streams[0].onSound(sound(20, 11));
    assert.equal(listener.view().listening, true, "fed while Whisper works");
    streams[0].onSound(sound(77, 6));
    detectors[0].detect();
    await until(() => started.length === 1);
    assert.deepEqual([started, earsState.state], [["wake"], "recording"]);
    assert.equal(lines.filter((line) => line.startsWith("Couldn't record")).length, 0);
    await listener.close();
  }
});

test("while Whisper works on the last recording, a cough, a check that fails, or his own voice in the sound before it never counts as a second Hey Jarvis", { timeout: 5_000 }, async () => {
  const checker = speechChecker();
  const cough = setUp({ secondCheck: checker.check });
  cough.listener.waiting();
  await cough.connected(1);
  cough.earsState.state = "working";
  cough.streams[0].onSound(cough.sound(20, 13));
  cough.streams[0].onSound(cough.sound(77, 2));
  cough.detectors[0].detect();
  await until(() => cough.lines.some((line) => line.includes("so it was taken as a noise, like a cough, and ignored.")));
  assert.deepEqual([cough.started, cough.earsState.state], [[], "working"]);
  await cough.listener.close();
  const failing = setUp({ secondCheck: speechChecker("the model broke").check });
  failing.listener.waiting();
  await failing.connected(1);
  failing.earsState.state = "working";
  failing.streams[0].onSound(failing.sound(77, 15));
  failing.detectors[0].detect();
  await until(() => failing.lines.includes("Couldn't check the wake word for speech (the model broke), so it was ignored."));
  await pause(5);
  assert.deepEqual([failing.started, failing.earsState.state], [[], "working"]);
  await failing.listener.close();
  const his = setUp({ secondCheck: checker.check, interrupt: "wake" });
  his.listener.waiting();
  await his.connected(1);
  his.earsState.state = "working";
  his.listener.hold("aa");
  his.streams[0].onSound(his.sound(77, 15));
  his.detectors[0].detect();
  await until(() => his.lines.at(-1) === notListening);
  await pause(5);
  assert.deepEqual([his.started, his.earsState.state], [[], "working"]);
  await his.listener.close();
});

test("while Whisper works on the last recording, loud sound over Jarvis starts nothing with interrupting set to speech, since only a checked Hey Jarvis may take its place", { timeout: 5_000 }, async () => {
  const { listener, connected, streams, sound, started, earsState } = setUp({ interrupt: "speech", secondCheck: speechChecker().check });
  listener.waiting();
  await connected(1);
  for (let frame = 0; frame < roomFrames; frame++) streams[0].onSound(sound(400));
  listener.hold("aa");
  earsState.state = "working";
  streams[0].onSound(sound(5000, 6));
  assert.deepEqual(started, []);
  earsState.state = "idle";
  streams[0].onSound(sound(5000, 6));
  assert.deepEqual(started, ["wake"]);
  await listener.close();
});

test("a wake word taken unchecked never takes the place of a recording Whisper is working on, even if Whisper began while it was on its way", { timeout: 5_000 }, async () => {
  const overs: (boolean | undefined)[] = [];
  const checker = speechChecker();
  const state: { now: EarsState } = { now: "idle" };
  const { listener, connected, streams, detectors, sound } = setUp({ secondCheck: checker.check, ears: () => ({ state: () => state.now, start: (_by, over) => (overs.push(over), { ok: false, error: "x" }), fail: () => {} }) });
  listener.waiting();
  await connected(1);
  streams[0].onSound(sound(77, 15));
  detectors[0].detect();
  await until(() => overs.length === 1);
  state.now = "working";
  streams[0].onSound(sound(77, 15));
  detectors[0].detect();
  await until(() => overs.length === 2);
  assert.deepEqual(overs, [false, true]);
  await listener.close();
});

const bothWays: [string, Partial<ListenerDeps>][] = [
  ["loudness", {}],
  ["silero", { detector: () => ({ frame: async () => Promise.reject(new Error("model broke")) }) }],
];

test("a wake word that cuts in before ears has heard a second of the room since listening began again is judged against the room it last knew, however recordings end, so a TV isn't taken for speech", { timeout: 10_000 }, async () => {
  for (const [way, deps] of bothWays) {
    const { listener, connected, streams, detectors, sound, lines, started, taps, earsState } = setUp({ interrupt: "wake", startWithinMs: 300, ...deps });
    listener.waiting();
    await connected(1);
    streams[0].onSound(sound(400, roomFrames));
    earsState.state = "working";
    streams[0].onSound(sound(400));
    earsState.state = "idle";
    listener.hold("aa");
    streams[0].onSound(sound(5000, 5));
    detectors[0].detect();
    await until(() => started.length === 1);
    assert.ok(lines.includes("Heard the wake word. The room's background is 400, so speech is anything above 1200."), `${way}: ${lines.join("\n")}`);
    listener.release("aa");
    await pause(80);
    streams[0].onSound(sound(900, 3));
    const stopped = await taps[0].ended;
    assert.deepEqual([stopped.unheard, stopped.ender], [true, way], "the TV at 900 isn't speech in a room of 400");
    await listener.close();
  }
});

test("the reply window after a reminder is judged against the room just before he spoke, not the room at the last wake word, however recordings end and whether or not he can be interrupted", { timeout: 10_000 }, async () => {
  for (const [way, deps] of bothWays) {
    for (const interrupt of ["off", "wake"] as const) {
      const { listener, connected, streams, detectors, sound, started, taps, earsState } = setUp({ interrupt, startWithinMs: 300, ...deps });
      const reply = async (level: number) => {
        listener.hold("aa");
        streams[0].onSound(sound(5000, 3));
        listener.release("aa");
        await pause(80);
        const result = listener.follow(300, () => ((earsState.state = "recording"), listener.tap("follow"), { ok: true as const, id: 1 }));
        assert.equal(result.ok, true);
        const tap = taps[taps.length - 1];
        streams[0].onSound(sound(level, 3));
        streams[0].onSound(sound(0, 2));
        const stopped = await tap.ended;
        earsState.state = "idle";
        return stopped.unheard === true ? "nothing" : "a reply";
      };
      listener.waiting();
      await connected(1);
      streams[0].onSound(sound(50, roomFrames));
      detectors[0].detect();
      await until(() => started.length === 1);
      await taps[0].stop("x");
      earsState.state = "idle";
      await pause(5);
      streams[0].onSound(sound(600, 30));
      assert.equal(await reply(900), "nothing", `${way}, ${interrupt}: the TV came on since, so 900 isn't speech in a room of 600`);
      streams[0].onSound(sound(50, 30));
      assert.equal(await reply(500), "a reply", `${way}, ${interrupt}: the TV is off again, so a quiet "done" counts`);
      await listener.close();
    }
  }
});

test("a word too soft to count as speech, said after ears looked at the words, is louder than the room, so the early text isn't used, however recordings end", { timeout: 10_000 }, async () => {
  const speech = (): Detector => ({ frame: async (sound) => (new DataView(sound.buffer, sound.byteOffset, sound.length).getInt16(0, true) >= 900 ? [0.9] : [0.1]) });
  for (const [way, deps] of [["loudness", {}], ["silero", { detector: speech }]] as [string, Partial<ListenerDeps>][]) {
    for (const [room, after, used] of [[40, 250, false], [40, 60, true], [200, 250, true], [200, 450, false]] as const) {
      const { listener, connected, streams, detectors, sound, started, taps } = setUp({ quietForMs: 900, words: async () => "turn the lights off in the", ...deps });
      listener.waiting();
      await connected(1);
      streams[0].onSound(sound(room, roomFrames));
      detectors[0].detect();
      await until(() => started.length === 1);
      streams[0].onSound(sound(1000, 2));
      for (let frame = 0; frame < 5; frame++) {
        streams[0].onSound(sound(room));
        await pause(1);
      }
      for (let frame = 0; frame < 2; frame++) streams[0].onSound(sound(after));
      await pause(1);
      streams[0].onSound(sound(room, 40));
      const stopped = await taps[0].ended;
      assert.deepEqual([stopped.ender, stopped.text !== undefined], [way, used], `${way}: ${after} after a look, in a room of ${room}`);
      await listener.close();
    }
  }
});

test("with nothing to wait for, ears sets no timer, so it never spins round looking for something to do", { timeout: 5_000 }, async () => {
  const { listener, connected, earsState, changes } = setUp({ presenceMs: 10, holdMs: 10, gapMs: 10 });
  await pause(30);
  assert.equal(changes(), 0);
  const done = listener.waiting();
  await connected(1);
  done();
  listener.hold("aa");
  listener.release("aa");
  earsState.state = "muted";
  await pause(60);
  const settled = changes();
  await pause(60);
  assert.equal(changes(), settled, "once the chat has gone and nothing is held, nothing more runs");
  listener.update();
  const after = changes();
  await pause(60);
  assert.equal(changes(), after, "and looking again sets nothing going");
  await listener.close();
});

test("a second Hey Jarvis that comes through late is checked on as much sound as one that isn't, with the noise check on or only there for this", () => {
  const kept = (deps: Parameters<typeof setUp>[0]) => {
    const sizes: number[] = [];
    setUp({ ...deps, recent: (bytes) => (sizes.push(bytes), createRecent(bytes)) });
    return sizes[0];
  };
  const { check } = speechChecker();
  assert.ok(kept({}) < kept({ check }), "without any check there's less to keep");
  assert.equal(kept({ secondCheck: check }), kept({ check }));
});
