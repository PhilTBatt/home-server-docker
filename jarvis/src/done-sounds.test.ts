import assert from "node:assert/strict";
import { test } from "node:test";
import type { Speaker } from "./answer-speech.js";
import { chimeSound } from "./chime.js";
import { doneSound, doneSoundMs, doneSoundPeak, doneSoundsAllowed, doneSoundsFor, doneSoundWaitMs, failedSound, playDoneSound } from "./done-sounds.js";
import { fillerSound } from "./filler.js";
import type { Player } from "./player.js";
import type { SpeechEngine } from "./speech.js";
import { modes } from "./modes.js";

function peakOf(sound: Uint8Array): number {
  const view = new DataView(sound.buffer, sound.byteOffset, sound.byteLength);
  let peak = 0;
  for (let i = 0; i < sound.length / 2; i++) peak = Math.max(peak, Math.abs(view.getInt16(i * 2, true)));
  return peak;
}

function msOf(sound: Uint8Array, rate: number): number {
  return (sound.length / 2 / rate) * 1000;
}

function fakeSpeaker(rate: number) {
  const played: { device: string; rate: number; bytes: number; finished: boolean }[] = [];
  let ended: () => void = () => {};
  const engine: SpeechEngine = { name: "Fake", sampleRate: rate, splitsSentences: false, speak: async function* () {}, check: async () => {} };
  const speaker: Speaker = {
    engine,
    device: "plughw:1,0",
    startPlayer(options) {
      const record = { ...options, bytes: 0, finished: false };
      played.push(record);
      const player: Player = {
        write: async (sound) => void (record.bytes += sound.length),
        finish: async () => void (record.finished = true),
        stop: () => {},
        ended: new Promise<void>((resolve) => (ended = resolve)),
      };
      return player;
    },
    lastPlayer: { ended: Promise.resolve() },
  };
  return { speaker, played, end: () => ended() };
}

test("the done and failed sounds differ from each other and from the filler and chime, and are short", () => {
  for (const rate of [16_000, 22_050, 24_000]) {
    const done = doneSound(rate);
    const failed = failedSound(rate);
    assert.notDeepEqual(done, failed);
    assert.notDeepEqual(done, fillerSound(rate));
    assert.notDeepEqual(failed, fillerSound(rate));
    assert.notDeepEqual(done, chimeSound(rate));
    assert.ok(msOf(done, rate) <= 250, `done lasts ${msOf(done, rate)} ms`);
    assert.ok(msOf(failed, rate) <= 250, `failed lasts ${msOf(failed, rate)} ms`);
    assert.ok(msOf(failed, rate) > msOf(done, rate), "the failed sound is the longer, lower one");
  }
});

test("both are softer than the filler: their loudest sample is below the filler's", () => {
  const filler = peakOf(fillerSound(24_000));
  for (const sound of [doneSound(24_000), failedSound(24_000)]) {
    const peak = peakOf(sound);
    assert.ok(peak > 0);
    assert.ok(peak < filler, `${peak} is below ${filler}`);
    assert.ok(peak <= Math.ceil(doneSoundPeak * 32767));
  }
});

test("they're never made in guest or bedtime mode, nor in a guest chat; every other mode has them", () => {
  for (const mode of modes) assert.equal(doneSoundsAllowed(mode, false), mode !== "guest" && mode !== "bedtime", mode);
  for (const mode of modes) assert.equal(doneSoundsAllowed(mode, true), false, mode);
});

test("a sound plays on the voice's card at its rate once the last player has ended, and the next sound waits for it", async () => {
  const { speaker, played, end } = fakeSpeaker(22_050);
  let finishSpeech: () => void = () => {};
  speaker.lastPlayer.ended = new Promise<void>((resolve) => (finishSpeech = resolve));
  const playing = playDoneSound(speaker, true, new AbortController().signal);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(played.length, 0, "waits for what's playing");
  finishSpeech();
  await playing;
  assert.deepEqual(played.map((one) => [one.device, one.rate, one.bytes, one.finished]), [["plughw:1,0", 22_050, doneSound(22_050).length, true]]);
  const before = speaker.lastPlayer.ended;
  await playDoneSound(speaker, false, new AbortController().signal, 1);
  assert.equal(played[1].bytes, failedSound(22_050).length);
  assert.notEqual(speaker.lastPlayer.ended, before);
  end();
});

test("doneSoundsFor never throws, even when the card fails, and gives up after its limit", async () => {
  assert.deepEqual([doneSoundMs, doneSoundWaitMs], [3000, 1500]);
  const { speaker } = fakeSpeaker(16_000);
  speaker.startPlayer = () => {
    throw new Error("aplay: device busy");
  };
  doneSoundsFor(speaker, 50)(true);
  doneSoundsFor(speaker, 50)(false);
  await new Promise((resolve) => setTimeout(resolve, 80));
});
