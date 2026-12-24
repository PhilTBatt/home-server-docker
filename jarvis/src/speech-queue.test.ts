import assert from "node:assert/strict";
import { test } from "node:test";
import { endsSentence, speechAhead, speechBundleLimit, speechFailureLimit, speechSentenceLimit, startSpeechQueue, type SpeechQueueDeps } from "./speech-queue.js";

type Asked<Given, Result> = { given: Given; signal: AbortSignal; resolve: (result: Result) => void; reject: (error: unknown) => void };

function setUp(options: Partial<SpeechQueueDeps> = {}) {
  const makes: Asked<string, Uint8Array>[] = [];
  const plays: Asked<number[], void>[] = [];
  const clock = { at: 5000 };
  const queue = startSpeechQueue({
    make: (given, signal) => new Promise((resolve, reject) => makes.push({ given, signal, resolve, reject })),
    play: (sound, signal) => new Promise((resolve, reject) => plays.push({ given: [...sound], signal, resolve, reject })),
    now: () => clock.at,
    since: 5000,
    ...options,
  });
  return { queue, makes, plays, clock };
}

const turn = () => new Promise((resolve) => setImmediate(resolve));

function orStillWaiting<T>(work: Promise<T>, ms = 2000): Promise<T | "still waiting"> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<"still waiting">((resolve) => {
    timer = setTimeout(() => resolve("still waiting"), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function settled(work: Promise<unknown>): Promise<boolean> {
  return (await Promise.race([work.then(() => true), turn().then(() => false)])) as boolean;
}

const nothing = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };

test("speech is made two sentences ahead at most, an answer is spoken up to 40 sentences, and two failures in a row end it", () => {
  assert.equal(speechAhead, 2);
  assert.equal(speechSentenceLimit, 120);
  assert.equal(speechFailureLimit, 2);
});

test("sentences are made and played in the order they were added, each with its own sound", async () => {
  const { queue, makes, plays } = setUp();
  queue.add("One.");
  queue.add("Two.");
  queue.end();
  await turn();
  assert.deepEqual(makes.map((make) => make.given), ["One."]);
  makes[0].resolve(Uint8Array.of(1, 1));
  await turn();
  assert.deepEqual(plays.map((play) => play.given), [[1, 1]]);
  assert.deepEqual(makes.map((make) => make.given), ["One.", "Two."]);
  makes[1].resolve(Uint8Array.of(2, 2));
  await turn();
  assert.equal(plays.length, 1);
  plays[0].resolve();
  await turn();
  assert.deepEqual(plays.map((play) => play.given), [[1, 1], [2, 2]]);
  assert.equal(await settled(queue.done), false);
  plays[1].resolve();
  await queue.done;
  assert.deepEqual(queue.report(), { ...nothing, requests: 2, requestedSentences: 2, firstSentenceMs: 0, firstSoundMadeMs: 0, firstSoundMs: 0, longestSilenceMs: 0, spoken: 2 });
});

test("only one sentence is being made at a time, and only one sound is playing", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two.", "Three."]) queue.add(sentence);
  queue.end();
  await turn();
  assert.equal(makes.length, 1);
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.equal(makes.length, 2);
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.equal(makes.length, 3);
  assert.equal(plays.length, 1);
  makes[2].resolve(Uint8Array.of(3));
  await turn();
  assert.equal(plays.length, 1);
  plays[0].resolve();
  await turn();
  assert.equal(plays.length, 2);
});

test("making runs ahead of playing by two sounds and then waits for room", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two.", "Three.", "Four.", "Five."]) queue.add(sentence);
  queue.end();
  for (let made = 0; made < 3; made++) {
    await turn();
    makes[made].resolve(Uint8Array.of(made + 1));
  }
  await turn();
  assert.equal(plays.length, 1);
  assert.equal(makes.length, 3);
  plays[0].resolve();
  await turn();
  assert.equal(makes.length, 4);
  assert.deepEqual(makes[3].given, "Four.");
});

test("the room ahead can be set: with room for one, the third sentence isn't made until the first has been played", async () => {
  const { queue, makes, plays } = setUp({ ahead: 1 });
  for (const sentence of ["One.", "Two.", "Three."]) queue.add(sentence);
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.equal(makes.length, 2);
  plays[0].resolve();
  await turn();
  assert.equal(makes.length, 3);
});

test("a sentence added later is picked up, and the queue isn't done until it's told no more are coming", async () => {
  const { queue, makes, plays } = setUp();
  queue.add("One.");
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  plays[0].resolve();
  await turn();
  assert.equal(await settled(queue.done), false);
  queue.add("Two.");
  await turn();
  assert.equal(makes.length, 2);
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  plays[1].resolve();
  await turn();
  assert.equal(await settled(queue.done), false);
  queue.end();
  await queue.done;
  assert.equal(queue.report().spoken, 2);
});

test("with nothing to say, ending finishes at once, with nothing made or played", async () => {
  const { queue, makes, plays } = setUp();
  assert.equal(await settled(queue.done), false);
  queue.end();
  await queue.done;
  assert.deepEqual([makes.length, plays.length], [0, 0]);
  assert.deepEqual(queue.report(), nothing);
});

test("the times are counted from when the question was sent: first sentence asked for, its sound back, and that sound handed to the player", async () => {
  const { queue, makes, plays, clock } = setUp();
  clock.at += 700;
  queue.add("One.");
  await turn();
  clock.at += 900;
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.deepEqual(queue.report(), { ...nothing, requests: 1, requestedSentences: 1, firstSentenceMs: 700, firstSoundMadeMs: 1600 });
  clock.at += 400;
  queue.add("Two.");
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  plays[0].resolve();
  await turn();
  assert.deepEqual(queue.report(), { ...nothing, requests: 2, requestedSentences: 2, firstSentenceMs: 700, firstSoundMadeMs: 1600, firstSoundMs: 1600, spoken: 1 });
});

test("the first sound's time is when it reached the player, which can be later than when it was made", async () => {
  const { queue, makes, plays, clock } = setUp({ failureLimit: 5 });
  queue.add("One.");
  queue.add("Two.");
  await turn();
  makes[0].reject(new Error("Kokoro replied 500"));
  await turn();
  clock.at += 300;
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.equal(plays.length, 1);
  clock.at += 2000;
  plays[0].resolve();
  await turn();
  assert.deepEqual([queue.report().firstSentenceMs, queue.report().firstSoundMadeMs, queue.report().firstSoundMs], [0, 300, 300]);
});

test("a sound that couldn't be played isn't the first sound: the first one that plays is", async () => {
  const { queue, makes, plays, clock } = setUp({ ahead: 5, failureLimit: 5 });
  for (const sentence of ["One.", "Two.", "Three."]) queue.add(sentence);
  queue.end();
  for (let made = 0; made < 3; made++) {
    await turn();
    makes[made].resolve(Uint8Array.of(made + 1));
  }
  await turn();
  clock.at += 100;
  plays[0].reject(new Error("aplay stopped with code 1"));
  await turn();
  assert.equal(queue.report().firstSoundMs, null);
  clock.at += 100;
  plays[1].resolve();
  await turn();
  assert.equal(queue.report().firstSoundMs, 100);
  plays[2].resolve();
  await queue.done;
  assert.deepEqual([queue.report().firstSoundMs, queue.report().spoken, queue.report().failed], [100, 2, 1]);
});

test("when no sound could be played at all, there's no first sound", async () => {
  const { queue, makes, plays } = setUp({ ahead: 5 });
  for (const sentence of ["One.", "Two."]) queue.add(sentence);
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  plays[0].reject(new Error("aplay stopped with code 1"));
  await turn();
  plays[1].reject(new Error("aplay stopped with code 1"));
  await queue.done;
  assert.deepEqual([queue.report().firstSoundMs, queue.report().longestSilenceMs, queue.report().spoken, queue.report().gaveUp], [null, null, 0, true]);
});

test("a sound that was playing when the speech was stopped still counts as the first sound", async () => {
  const { queue, makes, clock } = setUp();
  queue.add("One.");
  await turn();
  clock.at += 250;
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  clock.at += 1000;
  queue.stop();
  await queue.done;
  assert.deepEqual([queue.report().firstSoundMs, queue.report().spoken, queue.report().left, queue.report().stopped], [250, 0, 1, true]);
});

test("the longest silence is the longest wait between one sound finishing and the next one reaching the player", async () => {
  const { queue, makes, plays, clock } = setUp({ ahead: 5, failureLimit: 5 });
  for (const sentence of ["One.", "Two.", "Three.", "Four.", "Five."]) queue.add(sentence);
  for (let made = 0; made < 3; made++) {
    await turn();
    makes[made].resolve(Uint8Array.of(made + 1));
  }
  await turn();
  clock.at += 500;
  plays[0].resolve();
  await turn();
  assert.equal(queue.report().longestSilenceMs, null);
  clock.at += 400;
  plays[1].resolve();
  await turn();
  assert.equal(queue.report().longestSilenceMs, 0);
  clock.at += 400;
  plays[2].reject(new Error("aplay stopped with code 1"));
  await turn();
  clock.at += 300;
  makes[3].resolve(Uint8Array.of(4));
  await turn();
  clock.at += 900;
  plays[3].resolve();
  await turn();
  assert.equal(queue.report().longestSilenceMs, 700);
  clock.at += 100;
  makes[4].resolve(Uint8Array.of(5));
  await turn();
  queue.end();
  plays[4].resolve();
  await queue.done;
  assert.deepEqual([queue.report().longestSilenceMs, queue.report().spoken, queue.report().failed], [700, 4, 1]);
});

test("with one sound, or none, there's no silence to measure", async () => {
  const { queue, makes, plays, clock } = setUp();
  queue.add("One.");
  queue.end();
  await turn();
  clock.at += 500;
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  clock.at += 500;
  plays[0].resolve();
  await queue.done;
  assert.equal(queue.report().longestSilenceMs, null);
});

test("the report handed out is a copy, so nothing outside can change the queue's own", async () => {
  const { queue } = setUp();
  queue.report().spoken = 9;
  assert.equal(queue.report().spoken, 0);
});

test("stopping calls off the sentence being made and the sound being played, drops the rest, and is done at once even if neither ever answers", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two.", "Three.", "Four.", "Five."]) queue.add(sentence);
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.deepEqual([makes.length, plays.length], [3, 1]);
  assert.deepEqual([makes[2].signal.aborted, plays[0].signal.aborted], [false, false]);
  queue.stop();
  assert.deepEqual([makes[2].signal.aborted, plays[0].signal.aborted], [true, true]);
  assert.equal(await orStillWaiting(queue.done.then(() => "done")), "done");
  assert.deepEqual(queue.report(), { ...nothing, requests: 3, requestedSentences: 3, firstSentenceMs: 0, firstSoundMadeMs: 0, firstSoundMs: 0, left: 5, stopped: true });
  await turn();
  assert.deepEqual([makes.length, plays.length], [3, 1]);
});

test("stopping before anything was made is done at once too, with no first sound", async () => {
  const { queue, makes } = setUp();
  queue.add("One.");
  await turn();
  queue.stop();
  assert.equal(await orStillWaiting(queue.done.then(() => "done")), "done");
  assert.deepEqual(queue.report(), { ...nothing, requests: 1, requestedSentences: 1, firstSentenceMs: 0, left: 1, stopped: true });
  assert.equal(makes[0].signal.aborted, true);
});

test("a sound or a failure that turns up after stopping changes nothing and isn't left unhandled", async () => {
  const { queue, makes, plays } = setUp();
  queue.add("One.");
  queue.add("Two.");
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  queue.stop();
  await queue.done;
  const before = queue.report();
  makes[1].reject(new Error("Kokoro took longer than 30 seconds over one piece of speech"));
  plays[0].reject(new Error("aplay was stopped by SIGTERM"));
  await turn();
  await turn();
  assert.deepEqual(queue.report(), before);
  assert.equal(plays.length, 1);
});

test("stopping twice, or after everything has been said, does nothing more", async () => {
  const { queue, makes, plays } = setUp();
  queue.add("One.");
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  plays[0].resolve();
  await queue.done;
  queue.stop();
  queue.stop();
  assert.deepEqual(queue.report(), { ...nothing, requests: 1, requestedSentences: 1, firstSentenceMs: 0, firstSoundMadeMs: 0, firstSoundMs: 0, spoken: 1 });
  assert.equal(plays[0].signal.aborted, false);
  const second = setUp();
  second.queue.add("One.");
  await turn();
  second.queue.stop();
  second.queue.stop();
  await second.queue.done;
  assert.equal(second.queue.report().left, 1);
});

test("nothing added after stopping, or after the end, is taken", async () => {
  const stopped = setUp();
  stopped.queue.stop();
  stopped.queue.add("Late.");
  await stopped.queue.done;
  assert.deepEqual([stopped.makes.length, stopped.queue.report().left], [0, 0]);
  const ended = setUp();
  ended.queue.end();
  ended.queue.add("Late.");
  await ended.queue.done;
  ended.queue.add("Later still.");
  await turn();
  assert.deepEqual([ended.makes.length, ended.queue.report().left], [0, 0]);
});

test("a sentence that can't be made is skipped, its reason kept, and the next one is still spoken", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two.", "Three."]) queue.add(sentence);
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].reject(new Error("Kokoro took longer than 30 seconds over one piece of speech"));
  await turn();
  makes[2].resolve(Uint8Array.of(3));
  await turn();
  plays[0].resolve();
  await turn();
  assert.deepEqual(plays.map((play) => play.given), [[1], [3]]);
  plays[1].resolve();
  await queue.done;
  assert.deepEqual(queue.report(), { ...nothing, requests: 3, requestedSentences: 3, firstSentenceMs: 0, firstSoundMadeMs: 0, firstSoundMs: 0, longestSilenceMs: 0, spoken: 2, failed: 1, failedMaking: 1, problem: "Kokoro took longer than 30 seconds over one piece of speech" });
});

test("the first reason is the one kept, and something thrown that isn't an error still gives one", async () => {
  const { queue, makes } = setUp({ failureLimit: 5 });
  for (const sentence of ["One.", "Two.", "Three."]) queue.add(sentence);
  queue.end();
  await turn();
  makes[0].reject("no answer");
  await turn();
  makes[1].reject(new Error("a later reason"));
  await turn();
  makes[2].reject(new Error("the last reason"));
  await queue.done;
  assert.deepEqual([queue.report().failed, queue.report().problem, queue.report().gaveUp], [3, "no answer", false]);
});

test("two sentences in a row that can't be made end the speech: the rest is left, but a sound already made is still played", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two.", "Three.", "Four.", "Five."]) queue.add(sentence);
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].reject(new Error("Couldn't reach Kokoro at http://kokoro:8880 (ECONNREFUSED)"));
  await turn();
  makes[2].reject(new Error("Couldn't reach Kokoro at http://kokoro:8880 (ECONNREFUSED)"));
  await turn();
  assert.equal(makes.length, 3);
  assert.equal(plays[0].signal.aborted, false);
  queue.add("Six.");
  await turn();
  assert.equal(makes.length, 3);
  assert.equal(await settled(queue.done), false);
  plays[0].resolve();
  await queue.done;
  assert.deepEqual(queue.report(), { ...nothing, requests: 3, requestedSentences: 3, firstSentenceMs: 0, firstSoundMadeMs: 0, firstSoundMs: 0, spoken: 1, failed: 2, failedMaking: 2, left: 3, problem: "Couldn't reach Kokoro at http://kokoro:8880 (ECONNREFUSED)", gaveUp: true });
});

test("a sound that was made and is waiting its turn is still played after the speech is given up on", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two.", "Three.", "Four.", "Five."]) queue.add(sentence);
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  makes[2].reject(new Error("Kokoro replied 500"));
  await turn();
  makes[3].reject(new Error("Kokoro replied 500"));
  await turn();
  assert.deepEqual([makes.length, plays.length, queue.report().gaveUp], [4, 1, true]);
  plays[0].resolve();
  await turn();
  assert.deepEqual(plays.map((play) => play.given), [[1], [2]]);
  plays[1].resolve();
  await queue.done;
  assert.deepEqual(queue.report(), { ...nothing, requests: 4, requestedSentences: 4, firstSentenceMs: 0, firstSoundMadeMs: 0, firstSoundMs: 0, longestSilenceMs: 0, spoken: 2, failed: 2, failedMaking: 2, left: 1, problem: "Kokoro replied 500", gaveUp: true });
});

test("a sentence that arrives after the speech was given up on is counted as left, even once the queue has finished", async () => {
  const { queue, makes } = setUp();
  queue.add("One.");
  queue.add("Two.");
  await turn();
  makes[0].reject(new Error("Kokoro replied 500"));
  await turn();
  makes[1].reject(new Error("Kokoro replied 500"));
  await queue.done;
  queue.add("Three.");
  queue.add("Four.");
  queue.end();
  await turn();
  assert.deepEqual([queue.report().left, queue.report().failed, makes.length], [2, 2, 2]);
  queue.stop();
  assert.equal(queue.report().stopped, false);
});

test("a failure, a success, then a failure aren't two in a row", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two.", "Three.", "Four."]) queue.add(sentence);
  queue.end();
  await turn();
  makes[0].reject(new Error("first"));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  makes[2].reject(new Error("second"));
  await turn();
  makes[3].resolve(Uint8Array.of(4));
  await turn();
  plays[0].resolve();
  await turn();
  plays[1].resolve();
  await queue.done;
  assert.deepEqual([queue.report().spoken, queue.report().failed, queue.report().failedMaking, queue.report().gaveUp, queue.report().left], [2, 2, 2, false, 0]);
});

test("the number of failures in a row that ends the speech can be set", async () => {
  const { queue, makes } = setUp({ failureLimit: 1 });
  queue.add("One.");
  queue.add("Two.");
  await turn();
  makes[0].reject(new Error("no"));
  await queue.done;
  assert.deepEqual([queue.report().gaveUp, queue.report().failed, queue.report().left, makes.length], [true, 1, 1, 1]);
});

test("a sound that can't be played is skipped and the next is tried", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two."]) queue.add(sentence);
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  plays[0].reject(new Error("aplay stopped with code 1: audio open error: Device or resource busy"));
  await turn();
  assert.deepEqual(plays.map((play) => play.given), [[1], [2]]);
  plays[1].resolve();
  await queue.done;
  assert.deepEqual(queue.report(), { ...nothing, requests: 2, requestedSentences: 2, firstSentenceMs: 0, firstSoundMadeMs: 0, firstSoundMs: 0, spoken: 1, failed: 1, failedPlaying: 1, problem: "aplay stopped with code 1: audio open error: Device or resource busy" });
});

test("two sounds in a row that can't be played end the speech, drop everything and call off the sentence being made", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two.", "Three.", "Four.", "Five."]) queue.add(sentence);
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  makes[2].resolve(Uint8Array.of(3));
  await turn();
  plays[0].reject(new Error("aplay stopped with code 1"));
  await turn();
  assert.equal(makes.length, 4);
  assert.equal(makes[3].signal.aborted, false);
  plays[1].reject(new Error("aplay stopped with code 1"));
  await turn();
  assert.equal(makes[3].signal.aborted, true);
  assert.equal(await orStillWaiting(queue.done.then(() => "done")), "done");
  assert.equal(plays.length, 2);
  assert.deepEqual(queue.report(), { ...nothing, requests: 4, requestedSentences: 4, firstSentenceMs: 0, firstSoundMadeMs: 0, failed: 2, failedPlaying: 2, left: 3, problem: "aplay stopped with code 1", gaveUp: true });
});

test("a sound that comes back in the same moment the speech is given up on is counted as left, not lost", async () => {
  const { queue, makes, plays } = setUp({ ahead: 5, failureLimit: 1 });
  for (const sentence of ["One.", "Two.", "Three."]) queue.add(sentence);
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.deepEqual([makes.length, plays.length], [3, 1]);
  plays[0].reject(new Error("aplay stopped with code 1"));
  makes[2].resolve(Uint8Array.of(3));
  await queue.done;
  assert.deepEqual([queue.report().spoken, queue.report().failed, queue.report().left, queue.report().gaveUp, plays.length], [0, 1, 2, true, 1]);
});

test("giving up on playing also ends a maker that was waiting for room, with nobody stopping or ending the queue", async () => {
  const { queue, makes, plays } = setUp({ ahead: 1 });
  for (const sentence of ["One.", "Two.", "Three.", "Four."]) queue.add(sentence);
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  plays[0].reject(new Error("aplay stopped with code 1"));
  await turn();
  makes[2].resolve(Uint8Array.of(3));
  await turn();
  assert.deepEqual([makes.length, plays.length], [3, 2]);
  plays[1].reject(new Error("aplay stopped with code 1"));
  assert.equal(await orStillWaiting(queue.done.then(() => "done"), 500), "done");
  assert.deepEqual([queue.report().gaveUp, queue.report().failed, queue.report().left, makes.length], [true, 2, 2, 3]);
});

test("a failed sound between two that play isn't two in a row either", async () => {
  const { queue, makes, plays } = setUp({ ahead: 5 });
  for (const sentence of ["One.", "Two.", "Three.", "Four."]) queue.add(sentence);
  queue.end();
  for (let made = 0; made < 4; made++) {
    await turn();
    makes[made].resolve(Uint8Array.of(made + 1));
  }
  await turn();
  plays[0].reject(new Error("first"));
  await turn();
  plays[1].resolve();
  await turn();
  plays[2].reject(new Error("second"));
  await turn();
  plays[3].resolve();
  await queue.done;
  assert.deepEqual([queue.report().spoken, queue.report().failed, queue.report().failedPlaying, queue.report().gaveUp], [2, 2, 2, false]);
});

test("failures are counted by what went wrong: a sentence that couldn't be made, or a sound that couldn't be played", async () => {
  const { queue, makes, plays } = setUp({ ahead: 5 });
  for (const sentence of ["One.", "Two.", "Three."]) queue.add(sentence);
  queue.end();
  await turn();
  makes[0].reject(new Error("Kokoro replied 500"));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  makes[2].resolve(Uint8Array.of(3));
  await turn();
  plays[0].reject(new Error("aplay stopped with code 1"));
  await turn();
  plays[1].resolve();
  await queue.done;
  const report = queue.report();
  assert.deepEqual([report.spoken, report.failed, report.failedMaking, report.failedPlaying, report.gaveUp, report.problem], [1, 2, 1, 1, false, "Kokoro replied 500"]);
});

test("stopping after the speech was given up on isn't counted as stopped by you", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two.", "Three."]) queue.add(sentence);
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  plays[0].reject(new Error("aplay stopped with code 1"));
  await turn();
  plays[1].reject(new Error("aplay stopped with code 1"));
  await turn();
  queue.stop();
  assert.equal(await orStillWaiting(queue.done.then(() => "done")), "done");
  queue.stop();
  assert.deepEqual([queue.report().gaveUp, queue.report().stopped, queue.report().left], [true, false, 1]);
});

test("stopping after making was given up on, while a made sound is still playing, calls that sound off without calling it stopped by you", async () => {
  const { queue, makes, plays } = setUp();
  for (const sentence of ["One.", "Two.", "Three."]) queue.add(sentence);
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].reject(new Error("Kokoro replied 500"));
  await turn();
  makes[2].reject(new Error("Kokoro replied 500"));
  await turn();
  assert.equal(plays[0].signal.aborted, false);
  queue.stop();
  assert.equal(plays[0].signal.aborted, true);
  assert.equal(await orStillWaiting(queue.done.then(() => "done")), "done");
  assert.deepEqual([queue.report().gaveUp, queue.report().stopped, queue.report().spoken], [true, true, 0]);
});

test("an answer longer than the limit is spoken up to the limit, and the rest is left and noted as too long", async () => {
  const { queue, makes, plays } = setUp({ limit: 2, ahead: 5 });
  for (const sentence of ["One.", "Two.", "Three.", "Four."]) queue.add(sentence);
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.equal(makes.length, 2);
  plays[0].resolve();
  await turn();
  plays[1].resolve();
  await queue.done;
  assert.deepEqual(queue.report(), { ...nothing, requests: 2, requestedSentences: 2, firstSentenceMs: 0, firstSoundMadeMs: 0, firstSoundMs: 0, longestSilenceMs: 0, spoken: 2, left: 2, tooLong: true });
});

test("left to its defaults, the first sentence past the limit is the first one left out", async () => {
  const { queue } = setUp();
  for (let sentence = 1; sentence <= speechSentenceLimit; sentence++) queue.add(`Sentence ${sentence}.`);
  assert.equal(queue.report().tooLong, false);
  queue.add("One more.");
  assert.deepEqual([queue.report().tooLong, queue.report().left], [true, 1]);
  queue.stop();
  await queue.done;
});

test("each sentence is handed a signal that stopping or finishing fires, and each sound one that only stopping fires", async () => {
  const { queue, makes, plays } = setUp();
  queue.add("One.");
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.notEqual(makes[0].signal, plays[0].signal);
  plays[0].resolve();
  await queue.done;
  assert.deepEqual([makes[0].signal.aborted, plays[0].signal.aborted], [false, false]);
  for (const how of ["stop", "finish"] as const) {
    const next = setUp();
    next.queue.add("One.");
    next.queue.add("Two.");
    await turn();
    next.makes[0].resolve(Uint8Array.of(1));
    await turn();
    if (how === "stop") next.queue.stop();
    else next.queue.finish();
    assert.deepEqual([next.makes[1].signal.aborted, next.plays[0].signal.aborted], [true, how === "stop"], how);
    next.plays[0].resolve();
    await next.queue.done;
  }
});

test("finishing lets the sentence that's playing end, plays nothing after it, and calls off what's being made", async () => {
  const { queue, makes, plays, clock } = setUp();
  queue.add("One.");
  queue.add("Two.");
  queue.add("Three.");
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.deepEqual([plays.length, makes.length], [1, 2]);
  assert.equal(queue.finish(), true);
  assert.equal(makes[1].signal.aborted, true);
  queue.add("Four.");
  queue.end();
  await turn();
  assert.equal(await settled(queue.done), false);
  clock.at += 1500;
  plays[0].resolve();
  await queue.done;
  assert.deepEqual([plays.length, makes.length], [1, 2]);
  assert.deepEqual(queue.report(), { ...nothing, requests: 2, requestedSentences: 2, firstSentenceMs: 0, firstSoundMadeMs: 0, firstSoundMs: 0, spoken: 1, left: 2, stopped: true });
});

test("finishing with nothing playing says so and ends the speech at once", async () => {
  const { queue, makes, plays } = setUp();
  queue.add("One.");
  await turn();
  assert.equal(queue.finish(), false);
  await queue.done;
  assert.equal(makes[0].signal.aborted, true);
  assert.equal(plays.length, 0);
  assert.deepEqual(queue.report(), { ...nothing, requests: 1, requestedSentences: 1, firstSentenceMs: 0, left: 1, stopped: true });
  const between = setUp();
  between.queue.add("One.");
  between.queue.add("Two.");
  await turn();
  between.makes[0].resolve(Uint8Array.of(1));
  await turn();
  between.plays[0].resolve();
  await turn();
  assert.equal(between.plays.length, 1);
  assert.equal(between.queue.finish(), false);
  await between.queue.done;
  assert.deepEqual([between.queue.report().spoken, between.queue.report().left, between.queue.report().stopped], [1, 1, true]);
});

test("finishing after everything has been said does nothing and isn't counted as a stop", async () => {
  const { queue, makes, plays } = setUp();
  queue.add("One.");
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  plays[0].resolve();
  await queue.done;
  assert.equal(queue.finish(), false);
  assert.equal(queue.report().stopped, false);
});

test("stopping after finishing cuts the sentence short, and finishing twice still says a sentence is playing", async () => {
  const { queue, makes, plays, clock } = setUp();
  queue.add("One.");
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  clock.at += 700;
  assert.equal(queue.finish(), true);
  assert.equal(queue.finish(), true);
  assert.equal(plays[0].signal.aborted, false);
  queue.stop();
  assert.equal(plays[0].signal.aborted, true);
  assert.equal(await orStillWaiting(queue.done), undefined);
  assert.deepEqual([queue.report().spoken, queue.report().left, queue.report().firstSoundMs, queue.report().stopped], [0, 1, 0, true]);
});

test("a sentence that fails to play after a finish counts as a failure, with its reason, and nothing more is played", async () => {
  const { queue, makes, plays } = setUp();
  queue.add("One.");
  queue.add("Two.");
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.equal(queue.finish(), true);
  plays[0].reject(new Error("aplay stopped with code 1"));
  await queue.done;
  assert.equal(plays.length, 1);
  assert.deepEqual([queue.report().failed, queue.report().failedPlaying, queue.report().left, queue.report().problem, queue.report().spoken], [1, 1, 1, "aplay stopped with code 1", 0]);
});

test("finishing during the last sentence, with nothing after it, isn't a stop", async () => {
  const { queue, makes, plays } = setUp();
  queue.add("One.");
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.equal(queue.finish(), true);
  assert.equal(queue.report().stopped, false);
  plays[0].resolve();
  await queue.done;
  assert.deepEqual([queue.report().stopped, queue.report().spoken, queue.report().left], [false, 1, 0]);
  const making = setUp();
  making.queue.add("One.");
  making.queue.end();
  await turn();
  assert.equal(making.queue.finish(), false);
  assert.equal(making.queue.report().stopped, true);
  await making.queue.done;
});

test("the first sound waits for the last answer's speech to be over, while sentences are made ahead, and is timed from when it plays", async () => {
  let over = () => {};
  const after = new Promise<void>((resolve) => (over = resolve));
  const { queue, makes, plays, clock } = setUp({ after });
  queue.add("One.");
  queue.add("Two.");
  queue.add("Three.");
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.deepEqual([plays.length, makes.length], [0, 2]);
  clock.at += 3000;
  over();
  await turn();
  assert.deepEqual(plays.map((play) => play.given), [[1]]);
  assert.equal(makes.length, 3);
  plays[0].resolve();
  await turn();
  assert.deepEqual(plays.map((play) => play.given), [[1], [2]]);
  assert.equal(queue.report().firstSoundMs, 3000);
  queue.stop();
  await queue.done;
});

test("waiting for the last answer can be stopped or finished, and ends without playing anything", async () => {
  for (const how of ["stop", "finish"] as const) {
    const { queue, makes, plays } = setUp({ after: new Promise<void>(() => {}) });
    queue.add("One.");
    await turn();
    makes[0].resolve(Uint8Array.of(1));
    await turn();
    if (how === "stop") queue.stop();
    else assert.equal(queue.finish(), false);
    assert.equal(await orStillWaiting(queue.done), undefined, how);
    assert.deepEqual([plays.length, queue.report().left, queue.report().firstSoundMs], [0, 1, null], how);
  }
});

test("a last answer whose speech failed doesn't hold the next one up, and nothing to say ends without waiting", async () => {
  const failed = setUp({ after: Promise.reject(new Error("broke")) });
  failed.queue.add("One.");
  failed.queue.end();
  await turn();
  failed.makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.equal(failed.plays.length, 1);
  failed.plays[0].resolve();
  await failed.queue.done;
  const empty = setUp({ after: new Promise<void>(() => {}) });
  empty.queue.end();
  assert.equal(await orStillWaiting(empty.queue.done), undefined);
});

async function madeAndPlayed(queue: ReturnType<typeof setUp>["queue"], makes: ReturnType<typeof setUp>["makes"], plays: ReturnType<typeof setUp>["plays"]) {
  for (let step = 0; step < 50 && (await settled(queue.done)) === false; step++) {
    for (const make of makes) make.resolve(Uint8Array.of(make.given.length));
    for (const play of plays) play.resolve();
    await turn();
  }
  return makes.map((make) => make.given);
}

test("bundled pieces are at most 250 characters, and a sentence ends with a full stop, question or exclamation mark or ellipsis, before any closing quote or bracket", () => {
  assert.equal(speechBundleLimit, 250);
  for (const text of ["Yes.", "Really?", "Wow!", "Wait…", 'He said "hi."', "(It's fine.)", "It's ‘done.’", "Done.  "]) assert.equal(endsSentence(text), true, text);
  for (const text of ["First item", "a, b,", "3.5 kg", "e.g", "Done.x", "Run this:", "So;", ""]) assert.equal(endsSentence(text), false, text);
});

test("without bundling, every sentence is its own piece, however many are waiting", async () => {
  for (const options of [{}, { bundle: false }]) {
    const { queue, makes, plays } = setUp({ ahead: 5, ...options });
    for (const sentence of ["Hello there.", "Yes.", "Now.", "Then more."]) queue.add(sentence);
    queue.end();
    assert.deepEqual(await madeAndPlayed(queue, makes, plays), ["Hello there.", "Yes.", "Now.", "Then more."]);
    assert.deepEqual([queue.report().spoken, queue.report().requests, queue.report().requestedSentences], [4, 4, 4]);
  }
});

test("with bundling, the first piece is one sentence however many are waiting, and each later one joins waiting sentences up to twice the last piece's length", async () => {
  const { queue, makes, plays } = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Hello there.", "Yes.", "Now.", "Then more.", "Later on, again.", "End."]) queue.add(sentence);
  queue.end();
  assert.deepEqual(await madeAndPlayed(queue, makes, plays), ["Hello there.", "Yes. Now. Then more.", "Later on, again. End."]);
  assert.deepEqual(plays.map((play) => play.given), [[12], [20], [21]]);
  assert.deepEqual([queue.report().spoken, queue.report().left, queue.report().failed, queue.report().requests, queue.report().requestedSentences], [6, 0, 0, 3, 6]);
});

test("a piece can be exactly twice the last one, no longer, and never longer than the limit, which can be set", async () => {
  const exact = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Abc.", "B.", "Cdef.", "G."]) exact.queue.add(sentence);
  exact.queue.end();
  assert.deepEqual(await madeAndPlayed(exact.queue, exact.makes, exact.plays), ["Abc.", "B. Cdef.", "G."]);
  const spaced = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Abc.", "B.", "Cdefg."]) spaced.queue.add(sentence);
  spaced.queue.end();
  assert.deepEqual(await madeAndPlayed(spaced.queue, spaced.makes, spaced.plays), ["Abc.", "B.", "Cdefg."]);
  const long = (letter: string, length: number) => `${letter.repeat(length - 1)}.`;
  const capped = setUp({ bundle: true, ahead: 5 });
  for (const sentence of [long("a", 200), long("b", 120), long("c", 129), long("d", 10)]) capped.queue.add(sentence);
  capped.queue.end();
  assert.deepEqual((await madeAndPlayed(capped.queue, capped.makes, capped.plays)).map((given) => given.length), [200, 250, 10]);
  const over = setUp({ bundle: true, ahead: 5 });
  for (const sentence of [long("a", 200), long("b", 120), long("c", 130)]) over.queue.add(sentence);
  over.queue.end();
  assert.deepEqual((await madeAndPlayed(over.queue, over.makes, over.plays)).map((given) => given.length), [200, 120, 130]);
  const set = setUp({ bundle: true, bundleLimit: 30, ahead: 5 });
  for (const sentence of [long("a", 40), long("b", 15), long("c", 14), long("d", 10)]) set.queue.add(sentence);
  set.queue.end();
  assert.deepEqual((await madeAndPlayed(set.queue, set.makes, set.plays)).map((given) => given.length), [40, 30, 10]);
});

test("a sentence longer than the room still goes, on its own", async () => {
  const { queue, makes, plays } = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Hi.", "This one is longer.", "Ok."]) queue.add(sentence);
  queue.end();
  assert.deepEqual(await madeAndPlayed(queue, makes, plays), ["Hi.", "This one is longer.", "Ok."]);
});

test("a piece that doesn't end like a sentence, such as a list item or a line ending in a colon, ends its bundle, so it isn't run into what follows", async () => {
  const { queue, makes, plays } = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Here's the list.", "First item", "Second item", "Done.", "Bye."]) queue.add(sentence);
  queue.end();
  assert.deepEqual(await madeAndPlayed(queue, makes, plays), ["Here's the list.", "First item", "Second item", "Done. Bye."]);
  const mixed = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Here's the full list.", "Yes.", "First item", "More."]) mixed.queue.add(sentence);
  mixed.queue.end();
  assert.deepEqual(await madeAndPlayed(mixed.queue, mixed.makes, mixed.plays), ["Here's the full list.", "Yes. First item", "More."]);
  const colon = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Here's what to do.", "Run this:", "Then restart."]) colon.queue.add(sentence);
  colon.queue.end();
  assert.deepEqual(await madeAndPlayed(colon.queue, colon.makes, colon.plays), ["Here's what to do.", "Run this:", "Then restart."]);
});

test("if the first piece couldn't be made, the next is still one sentence, and the room grows from the first piece that was made", async () => {
  const { queue, makes, plays } = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Hello there.", "Yes, that is right.", "Now.", "Then more.", "Fine."]) queue.add(sentence);
  queue.end();
  await turn();
  makes[0].reject(new Error("Kokoro replied 500"));
  await turn();
  assert.deepEqual(makes.map((make) => make.given), ["Hello there.", "Yes, that is right."]);
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.deepEqual(makes.map((make) => make.given), ["Hello there.", "Yes, that is right.", "Now. Then more. Fine."]);
  for (let step = 0; step < 10; step++) {
    for (const make of makes) make.resolve(Uint8Array.of(3));
    for (const play of plays) play.resolve();
    await turn();
  }
  await queue.done;
  assert.deepEqual([queue.report().spoken, queue.report().failedMaking], [4, 1]);
});

test("only sentences already waiting are bundled: nothing is held back for more to arrive", async () => {
  const { queue, makes, plays } = setUp({ bundle: true, ahead: 5 });
  queue.add("Hello there.");
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  queue.add("Yes, that is right.");
  await turn();
  assert.deepEqual(makes.map((make) => make.given), ["Hello there.", "Yes, that is right."]);
  queue.add("Now.");
  queue.add("Then.");
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.deepEqual(makes.map((make) => make.given), ["Hello there.", "Yes, that is right.", "Now. Then."]);
  queue.end();
  assert.equal(plays.length, 1);
});

test("a bundled piece counts as all its sentences: played, failed while being made or played, or left when he's stopped or gives up", async () => {
  const stopped = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Hello there.", "Yes.", "Now.", "Then more.", "Later on, again.", "End."]) stopped.queue.add(sentence);
  await turn();
  stopped.makes[0].resolve(Uint8Array.of(1));
  await turn();
  stopped.plays[0].resolve();
  stopped.makes[1].resolve(Uint8Array.of(2));
  await turn();
  await turn();
  assert.deepEqual([stopped.plays.length, stopped.makes.length], [2, 3]);
  stopped.queue.stop();
  await stopped.queue.done;
  assert.deepEqual([stopped.queue.report().spoken, stopped.queue.report().left, stopped.queue.report().stopped, stopped.queue.report().requests, stopped.queue.report().requestedSentences], [1, 5, true, 3, 6]);

  const unmade = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Hello there.", "Yes.", "Now.", "Then more.", "Later on, again.", "End."]) unmade.queue.add(sentence);
  unmade.queue.end();
  await turn();
  unmade.makes[0].resolve(Uint8Array.of(1));
  await turn();
  unmade.makes[1].reject(new Error("Kokoro replied 500"));
  await turn();
  unmade.makes[2].resolve(Uint8Array.of(3));
  for (let step = 0; step < 10; step++) {
    for (const play of unmade.plays) play.resolve();
    await turn();
  }
  await unmade.queue.done;
  const notMade = unmade.queue.report();
  assert.deepEqual([notMade.spoken, notMade.failed, notMade.failedMaking, notMade.failedPlaying, notMade.left, notMade.gaveUp, notMade.requests, notMade.requestedSentences], [3, 3, 3, 0, 0, false, 3, 6]);

  const unplayed = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Hello there.", "Yes.", "Now.", "Then more.", "Later on, again.", "End."]) unplayed.queue.add(sentence);
  unplayed.queue.end();
  for (let step = 0; step < 3; step++) {
    await turn();
    for (const make of unplayed.makes) make.resolve(Uint8Array.of(make.given.length));
  }
  await turn();
  unplayed.plays[0].reject(new Error("aplay stopped with code 1"));
  await turn();
  unplayed.plays[1].reject(new Error("aplay stopped with code 1"));
  await unplayed.queue.done;
  const notPlayed = unplayed.queue.report();
  assert.deepEqual([notPlayed.spoken, notPlayed.failed, notPlayed.failedPlaying, notPlayed.left, notPlayed.gaveUp], [0, 4, 4, 2, true]);
});

test("a bundled piece whose sound arrives just as he's stopped counts all its sentences as left", async () => {
  const { queue, makes } = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Hello there.", "Yes.", "Now.", "Then more.", "Later on, again.", "End."]) queue.add(sentence);
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.deepEqual(makes.map((make) => make.given), ["Hello there.", "Yes. Now. Then more."]);
  makes[1].resolve(Uint8Array.of(2));
  await Promise.resolve();
  queue.stop();
  await queue.done;
  assert.deepEqual([queue.report().spoken, queue.report().left, makes.length], [0, 6, 2]);
});

test("finishing during a bundled piece lets the whole piece play, and leaves the rest", async () => {
  const { queue, makes, plays } = setUp({ bundle: true, ahead: 5 });
  for (const sentence of ["Hello there.", "Yes.", "Now.", "Then more.", "Later on, again.", "End."]) queue.add(sentence);
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  plays[0].resolve();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  await turn();
  assert.equal(plays.length, 2);
  assert.equal(queue.finish(), true);
  plays[1].resolve();
  await queue.done;
  assert.deepEqual([queue.report().spoken, queue.report().left, queue.report().stopped], [4, 2, true]);
});

test("the 40-sentence limit counts sentences, not pieces", async () => {
  const { queue, makes, plays } = setUp({ bundle: true, ahead: 5, limit: 3 });
  for (const sentence of ["Hello there.", "Yes.", "Now.", "Then.", "End."]) queue.add(sentence);
  queue.end();
  assert.deepEqual(await madeAndPlayed(queue, makes, plays), ["Hello there.", "Yes. Now."]);
  assert.deepEqual([queue.report().spoken, queue.report().left, queue.report().tooLong], [3, 2, true]);
});

function holdBeforePlay() {
  const waits: Asked<null, void>[] = [];
  const beforePlay = (signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      waits.push({ given: null, signal, resolve, reject });
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  return { waits, beforePlay };
}

test("each sound waits for beforePlay first, and its time is from when it reaches the player after that wait", async () => {
  const hold = holdBeforePlay();
  const { queue, makes, plays, clock } = setUp({ beforePlay: hold.beforePlay });
  queue.add("One.");
  queue.add("Two.");
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.deepEqual([hold.waits.length, plays.length], [1, 0]);
  clock.at += 2500;
  hold.waits[0].resolve();
  await turn();
  assert.equal(plays.length, 1);
  clock.at += 1000;
  plays[0].resolve();
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  clock.at += 400;
  hold.waits[1].resolve();
  await turn();
  plays[1].resolve();
  await queue.done;
  assert.deepEqual([queue.report().firstSoundMs, queue.report().longestSilenceMs, queue.report().spoken], [2500, 400, 2]);
});

test("a stop while waiting before a sound plays nothing, counts no sound as begun, and leaves the sentence", async () => {
  const hold = holdBeforePlay();
  const { queue, makes, plays } = setUp({ beforePlay: hold.beforePlay });
  queue.add("One.");
  queue.add("Two.");
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.equal(hold.waits.length, 1);
  queue.stop();
  await queue.done;
  assert.deepEqual([plays.length, hold.waits[0].signal.aborted], [0, true]);
  assert.deepEqual(queue.report(), { ...nothing, requests: 2, requestedSentences: 2, firstSentenceMs: 0, firstSoundMadeMs: 0, left: 2, stopped: true });
});

test("finishing while waiting before a sound counts that sound as the one playing, so it's still played and nothing after it", async () => {
  const hold = holdBeforePlay();
  const { queue, makes, plays } = setUp({ beforePlay: hold.beforePlay });
  queue.add("One.");
  queue.add("Two.");
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.equal(queue.finish(), true);
  hold.waits[0].resolve();
  await turn();
  assert.deepEqual(plays.map((play) => play.given), [[1]]);
  plays[0].resolve();
  await queue.done;
  assert.deepEqual([queue.report().spoken, queue.report().left, queue.report().stopped], [1, 1, true]);
});

test("a beforePlay that fails for its own reasons doesn't stop the sound being played", async () => {
  const { queue, makes, plays } = setUp({ beforePlay: () => Promise.reject(new Error("odd")) });
  queue.add("One.");
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  await turn();
  assert.equal(plays.length, 1);
  plays[0].resolve();
  await queue.done;
  assert.equal(queue.report().spoken, 1);
});

test("the queue is quiet only when nothing is waiting, being made, made and held back, or playing", async () => {
  const { queue, makes, plays } = setUp();
  assert.equal(queue.quiet(), true, "with nothing added");
  queue.add("One.");
  assert.equal(queue.quiet(), false, "with a sentence waiting");
  await turn();
  assert.equal(makes.length, 1);
  assert.equal(queue.quiet(), false, "while it's being made");
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.equal(plays.length, 1);
  assert.equal(queue.quiet(), false, "while it plays");
  plays[0].resolve();
  await turn();
  assert.equal(queue.quiet(), true, "once it has played");
  queue.add("Two.");
  await turn();
  assert.equal(queue.quiet(), false);
  makes[1].reject(new Error("Kokoro failed"));
  await turn();
  assert.equal(queue.quiet(), true, "and once a sentence has failed to be made");
  let clear = () => {};
  const held = setUp({ after: new Promise<void>((resolve) => (clear = resolve)) });
  held.queue.add("Three.");
  await turn();
  held.makes[0].resolve(Uint8Array.of(3));
  await turn();
  assert.equal(held.plays.length, 0);
  assert.equal(held.queue.quiet(), false, "a sound that's made but held back behind the last answer isn't quiet");
  clear();
  await turn();
  await turn();
  assert.equal(held.plays.length, 1);
  held.plays[0].resolve();
  await turn();
  assert.equal(held.queue.quiet(), true);
});

test("one last line can follow an answer: asked for once when everything else is made, played after it, and left out of the counts and the captions", async () => {
  let asked = 0;
  const texts: (string | undefined)[] = [];
  const { queue, makes, plays } = setUp({ last: () => (asked++, "By the way."), lastUnsaid: () => assert.fail("it was said") });
  queue.add("One.");
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  assert.equal(asked, 0, "the answer hasn't ended");
  queue.end();
  await turn();
  assert.deepEqual([asked, makes.map((make) => make.given)], [1, ["One.", "By the way."]]);
  assert.equal(queue.quiet(), false);
  makes[1].resolve(Uint8Array.of(2));
  await turn();
  assert.equal(plays.length, 1);
  plays[0].resolve();
  await turn();
  await turn();
  assert.deepEqual(plays.map((play) => play.given), [[1], [2]]);
  assert.equal(queue.quiet(), false);
  plays[1].resolve();
  await queue.done;
  assert.deepEqual(queue.report(), { ...nothing, requests: 1, requestedSentences: 1, firstSentenceMs: 0, firstSoundMadeMs: 0, firstSoundMs: 0, spoken: 1 });
  const captions = startSpeechQueue({ make: async () => Uint8Array.of(1), play: async (_sound, _signal, text) => void texts.push(text), now: () => 0, since: 0, last: () => "By the way." });
  captions.add("One.");
  captions.end();
  await captions.done;
  assert.deepEqual(texts, ["One.", undefined]);
});

test("no last line follows an answer that was stopped, given up on or never spoken, and nothing to add changes nothing", async () => {
  const never = () => assert.fail("it shouldn't be asked");
  const silent = setUp({ last: never });
  silent.queue.end();
  await silent.queue.done;
  const stopped = setUp({ last: never });
  stopped.queue.add("One.");
  await turn();
  stopped.queue.stop();
  await stopped.queue.done;
  const lost = setUp({ last: never });
  lost.queue.add("One.");
  lost.queue.add("Two.");
  lost.queue.end();
  await turn();
  lost.makes[0].reject(new Error("no"));
  await turn();
  lost.makes[1].reject(new Error("no"));
  await lost.queue.done;
  assert.equal(lost.queue.report().gaveUp, true);
  const nothingToAdd = startSpeechQueue({ make: async () => Uint8Array.of(1), play: async () => {}, now: () => 0, since: 0, last: () => null, lastUnsaid: never });
  nothingToAdd.add("One.");
  nothingToAdd.end();
  await nothingToAdd.done;
  assert.equal(nothingToAdd.report().spoken, 1);
});

test("a last line that's cut off before it's played is owed again, and cutting it off isn't cutting off the answer", async () => {
  for (const how of ["stop", "finish"] as const) {
    let owed = 0;
    const { queue, makes, plays } = setUp({ last: () => "By the way.", lastUnsaid: () => void owed++ });
    queue.add("One.");
    queue.end();
    await turn();
    makes[0].resolve(Uint8Array.of(1));
    await turn();
    if (how === "finish") {
      assert.equal(queue.finish(), true);
      await turn();
      plays[0].resolve();
    } else {
      plays[0].resolve();
      await turn();
      queue.stop();
    }
    await queue.done;
    assert.equal(makes[1].signal.aborted, true, how);
    assert.deepEqual([owed, plays.length, queue.report().stopped, queue.report().spoken, queue.report().left], [1, 1, false, 1, 0], how);
  }
  let owed = 0;
  const playing = setUp({ last: () => "By the way.", lastUnsaid: () => void owed++ });
  playing.queue.add("One.");
  playing.queue.end();
  await turn();
  playing.makes[0].resolve(Uint8Array.of(1));
  await turn();
  playing.makes[1].resolve(Uint8Array.of(2));
  playing.plays[0].resolve();
  await turn();
  await turn();
  assert.equal(playing.queue.finish(), true, "it's let finish like any sentence");
  playing.plays[1].resolve();
  await playing.queue.done;
  assert.deepEqual([owed, playing.queue.report().stopped], [0, false]);
});

test("a last line that can't be made or played is no failure of the answer's", async () => {
  let owed = 0;
  const { queue, makes, plays } = setUp({ last: () => "By the way.", lastUnsaid: () => void owed++ });
  queue.add("One.");
  queue.end();
  await turn();
  makes[0].resolve(Uint8Array.of(1));
  await turn();
  makes[1].reject(new Error("no"));
  plays[0].resolve();
  await queue.done;
  assert.deepEqual([owed, queue.report().failed, queue.report().problem], [1, 0, null]);
  const played = setUp({ last: () => "By the way." });
  played.queue.add("One.");
  played.queue.end();
  await turn();
  played.makes[0].resolve(Uint8Array.of(1));
  await turn();
  played.makes[1].resolve(Uint8Array.of(2));
  played.plays[0].resolve();
  await turn();
  await turn();
  played.plays[1].reject(new Error("no speaker"));
  await played.queue.done;
  assert.deepEqual([played.queue.report().failed, played.queue.report().gaveUp], [0, false]);
});

test("each piece is played with the words it was made from, bundled ones joined, for the wall's captions", async () => {
  const texts: Array<string | undefined> = [];
  const queue = startSpeechQueue({
    make: async (sentence) => new Uint8Array(sentence.length * 2),
    play: async (_sound, _signal, text) => void texts.push(text),
    now: () => 0,
    since: 0,
    bundle: true,
  });
  queue.add("First one.");
  queue.add("Second one.");
  queue.add("Third.");
  queue.end();
  await queue.done;
  assert.equal(texts[0], "First one.");
  assert.equal(texts.join(" "), "First one. Second one. Third.");
});
