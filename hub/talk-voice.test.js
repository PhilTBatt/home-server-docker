// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { onArrival, playWords, slotFor, toPcm16, voicePieces, voiceUrl } from "./talk-voice.js";

test("an answer's voice is as many pieces as the hub says, or one whole voice from an older hub, or none", () => {
  assert.equal(voicePieces({ voices: 3, voice: true }), 3);
  assert.equal(voicePieces({ voices: 0, voice: false }), 0);
  assert.equal(voicePieces({ voice: true }), 1);
  assert.equal(voicePieces({ voice: false }), 0);
});

test("each piece is asked for by its place, which an older hub ignores and answers with the whole voice", () => {
  assert.equal(voiceUrl("00000000000000a1", 0), "/api/talk/00000000000000a1/voice?part=0");
  assert.equal(voiceUrl("00000000000000a1", 7), "/api/talk/00000000000000a1/voice?part=7");
});

test("a piece plays straight away when nothing is playing, and straight after the one before when it is", () => {
  assert.deepEqual(slotFor(10, 0, 2), { at: 10, next: 12 });
  assert.deepEqual(slotFor(10, 12, 3), { at: 12, next: 15 });
  assert.deepEqual(slotFor(16, 15, 1), { at: 16, next: 17 }, "a piece that came after the last one ended starts now, not in the past");
});

test("the button says Stop while he's speaking or has more to come, and Play again once he's done or been stopped", () => {
  assert.deepEqual(
    [[true, 1, false], [true, 0, true], [true, 0, false], [false, 0, true], [false, 1, false]].map(([live, playing, coming]) => playWords({ live: Boolean(live), playing: Number(playing), coming: Boolean(coming) })),
    ["Stop", "Stop", "Play again", "Play again", "Play again"],
  );
});

test("playing it all again from now, as Play again does, starts each piece after the one before, with no gaps and no overlaps", () => {
  let playAt = 5;
  const starts = [2, 1.5, 3].map((duration) => {
    const slot = slotFor(5, playAt, duration);
    playAt = slot.next;
    return slot.at;
  });
  assert.deepEqual(starts, [5, 7, 8.5]);
});

test("the first piece to come starts his voice; later ones play on while it's playing, and are kept otherwise", () => {
  assert.equal(onArrival(false, false), "start");
  assert.equal(onArrival(false, true), "start");
  assert.equal(onArrival(true, true), "play");
  assert.equal(onArrival(true, false), "keep");
});

test("a recording becomes 16-bit sound at the rate asked for, averaged down and kept within range", () => {
  assert.deepEqual([...toPcm16([new Float32Array([0, 1, -1, 0.5]), new Float32Array([2, -2])], 16_000, 16_000)], [0, 32767, -32767, 16384, 32767, -32767]);
  assert.deepEqual([...toPcm16([new Float32Array([0.3, 0.3, 0.3, -0.6]), new Float32Array([-0.6, -0.6])], 48_000, 16_000)], [9830, -19660]);
  assert.equal(toPcm16([new Float32Array(48_000)], 48_000, 16_000).length, 16_000);
  assert.equal(toPcm16([], 48_000, 16_000).length, 0);
});

test("the phone page, the bench camera's page and the cast wall make their recordings with the same code", () => {
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const castTalk = readFileSync(new URL("./wall-cast-talk.js", import.meta.url), "utf8");
  const hold = readFileSync(new URL("./talk-hold.js", import.meta.url), "utf8");
  const bench = readFileSync(new URL("./src/benchcam/talk.ts", import.meta.url), "utf8");
  assert.match(hold, /const pcm = toPcm16\(sound, rate, talkRate\);/);
  for (const text of [app, bench]) {
    assert.match(text, /createHoldTalk\(\{/);
    assert.doesNotMatch(text, /function toPcm16|new AudioWorkletNode|getUserMedia\(|audioWorklet/, "neither opens the microphone for itself");
  }
  assert.match(castTalk, /toPcm16\(chunks, sound\.sampleRate, talkRate\)/);
});
