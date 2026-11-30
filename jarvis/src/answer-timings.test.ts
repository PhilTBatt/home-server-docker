import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createTimingsBook, rebuildTimings, timedAnswersKept, timingStages, timingsOffWhy, timingsToHub, watchTimings, type TimedAnswer } from "./answer-timings.js";
import { readConfig } from "./config.js";
import type { EarsAnswer, EarsCall } from "./ears-client.js";
import { switchesOf } from "./switches.js";
import { watchWake } from "./wake.js";

const key = "sk-ant-test-key";
const base = { ANTHROPIC_API_KEY: key, JARVIS_LOG: "on", JARVIS_HUB_TOOLS: "on", API_TOKEN: "hub-token" };
const at = "2026-11-29T12:00:00.000Z";
const answerLine = (question: number, more: Record<string, unknown> = {}) => JSON.stringify({ v: 1, at, chat: "c", question, ok: true, error: null, firstWordsMs: 1500, totalMs: 4000, costUsd: 0.01, heard: { recordedMs: 2400, textMs: 600, wake: true, wakeMs: 120 }, ...more });
const speechLine = (question: number, more: Record<string, unknown> = {}) => JSON.stringify({ v: 1, kind: "speech", at, chat: "c", question, firstSentenceMs: 1800, firstSoundMadeMs: 2200, firstSoundMs: 2250, longestSilenceMs: 100, spoken: 3, failed: 0, left: 0, stopped: false, gaveUp: false, tooLong: false, ...more });
const full: TimedAnswer = { at, wake: 120, recording: 2400, whisper: 600, claude: 1500, sentence: 300, kokoro: 400, playback: 50 };

test("JARVIS_TIMINGS is left out unless set to on, needs the answer log and the hub's tools, and is told to the hub as a switch", () => {
  assert.equal("timings" in readConfig({ ANTHROPIC_API_KEY: key, JARVIS_LOG: "off" }), false);
  assert.equal("timings" in readConfig({ ...base, JARVIS_TIMINGS: " off " }), false);
  assert.equal(readConfig({ ...base, JARVIS_TIMINGS: "on" }).timings, true);
  assert.throws(() => readConfig({ ...base, JARVIS_TIMINGS: "yes" }), { message: 'JARVIS_TIMINGS must be on or off, not "yes"' });
  assert.throws(() => readConfig({ ...base, JARVIS_LOG: "off", JARVIS_TIMINGS: "on" }), /needs JARVIS_LOG=on too/);
  assert.throws(() => readConfig({ ...base, JARVIS_HUB_TOOLS: "off", JARVIS_TIMINGS: "on" }), /needs JARVIS_HUB_TOOLS=on too/);
  assert.equal(switchesOf(readConfig(base)).JARVIS_TIMINGS, "off");
  assert.equal(switchesOf(readConfig({ ...base, JARVIS_TIMINGS: "on" })).JARVIS_TIMINGS, "on");
});

test("the stages, in order, are the wake word, the recording, Whisper, Claude's first words, the first whole sentence, Kokoro and playback", () => {
  assert.deepEqual(timingStages, ["wake", "recording", "whisper", "claude", "sentence", "kokoro", "playback"]);
});

test("an answer line gives the heard times and Claude's first words, and its speech line fills in the sentence, Kokoro and playback as differences", () => {
  const book = createTimingsBook();
  assert.equal(book.add(`${answerLine(1)}\n`), true);
  assert.deepEqual(book.list(), [{ ...full, sentence: null, kokoro: null, playback: null }]);
  assert.equal(book.add(speechLine(1)), true);
  assert.deepEqual(book.list(), [full]);
});

test("a typed question has no wake, recording or Whisper; silence has no speech stages; a wake without its time has no wake stage", () => {
  const book = createTimingsBook();
  book.add([answerLine(1, { heard: undefined }), answerLine(2, { heard: { recordedMs: 2000, textMs: 500, wake: true } }), speechLine(2, { firstSoundMs: null, firstSoundMadeMs: null })].join("\n"));
  assert.deepEqual(book.list(), [
    { at, wake: null, recording: null, whisper: null, claude: 1500, sentence: null, kokoro: null, playback: null },
    { at, wake: null, recording: 2000, whisper: 500, claude: 1500, sentence: 300, kokoro: null, playback: null },
  ]);
});

test("failed answers, phone questions, ratings, look-ups, new-chat lines, speech for an unknown answer and broken lines change nothing", () => {
  const book = createTimingsBook();
  const ignored = [answerLine(1, { ok: false }), answerLine(2, { phone: true }), JSON.stringify({ v: 1, kind: "rating", at, chat: "c", question: 3, rating: "good" }), JSON.stringify({ v: 1, kind: "look-up", at, chat: "c" }), JSON.stringify({ v: 1, kind: "new chat", at, chat: "c", questions: 2 }), speechLine(9), "{broken", "", "null", answerLine(4, { at: "yesterday" }), answerLine(5, { chat: 7 })];
  for (const line of ignored) assert.equal(book.add(line), false, line);
  assert.deepEqual(book.list(), []);
});

test("odd numbers are dropped rather than sent: negative, words or over ten minutes become null, and the order of arrival never gives a negative stage", () => {
  const book = createTimingsBook();
  book.add(answerLine(1, { firstWordsMs: -5, heard: { recordedMs: "long", textMs: 700_000, wakeMs: 99.6 } }));
  book.add(speechLine(1, { firstSentenceMs: 1000, firstSoundMadeMs: 900, firstSoundMs: 950 }));
  assert.deepEqual(book.list(), [{ at, wake: 100, recording: null, whisper: null, claude: null, sentence: null, kokoro: 0, playback: 50 }]);
});

test("only the last 20 answers are kept, oldest first, and the book hands out copies", () => {
  const book = createTimingsBook();
  book.add(Array.from({ length: 25 }, (_, i) => answerLine(i + 1, { firstWordsMs: i })).join("\n"));
  const list = book.list();
  assert.equal(timedAnswersKept, 20);
  assert.deepEqual(list.map((one) => one.claude), Array.from({ length: 20 }, (_, i) => i + 5));
  list[0].claude = 99;
  assert.equal(book.list()[0].claude, 5);
});

test("on start the book is rebuilt from the answer log, and a missing log is no answers", async () => {
  const dir = await mkdtemp(join(tmpdir(), "jarvis-b78-timings-"));
  const file = join(dir, "answers.jsonl");
  await writeFile(file, `${[answerLine(1), speechLine(1), answerLine(2, { heard: undefined })].join("\n")}\n{broken\n`);
  const book = createTimingsBook();
  assert.equal(await rebuildTimings(file, book), 2);
  assert.deepEqual(book.list()[0], full);
  assert.equal(await rebuildTimings(join(dir, "missing.jsonl"), createTimingsBook()), 0);
});

test("the hub is told with his token, the answers alone as JSON, never following a redirect, and its refusals are plain words", async () => {
  const seen: { auth: string | undefined; body: string }[] = [];
  let status = 200;
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      seen.push({ auth: request.headers.authorization, body });
      response.writeHead(status, { "content-type": "application/json" }).end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const send = timingsToHub("hub-token", url);
    await send([full], AbortSignal.timeout(2_000));
    assert.deepEqual(seen, [{ auth: "Bearer hub-token", body: JSON.stringify({ answers: [full] }) }]);
    status = 404;
    await assert.rejects(send([], AbortSignal.timeout(2_000)), { message: timingsOffWhy });
    status = 401;
    await assert.rejects(send([], AbortSignal.timeout(2_000)), { message: "the hub refused his token" });
    status = 400;
    await assert.rejects(send([], AbortSignal.timeout(2_000)), /older than Jarvis/);
  } finally {
    server.close();
  }
});

test("the watch tells the hub on start, after each line that changes the book, notes a failure once and its recovery, and stops when closed", async () => {
  const sent: TimedAnswer[][] = [];
  const notes: string[] = [];
  let failing = false;
  const book = createTimingsBook();
  const watch = watchTimings({ book, send: async (answers) => {
    if (failing) throw new Error(timingsOffWhy);
    sent.push(answers);
  }, note: (line) => notes.push(line), everyMs: 60_000 });
  await watch.told();
  assert.deepEqual(sent, [[]]);
  watch.saw(`${answerLine(1)}\n`);
  await watch.told();
  assert.equal(sent.length, 2);
  watch.saw(JSON.stringify({ v: 1, kind: "rating", at, chat: "c", question: 1, rating: "good" }));
  await watch.told();
  assert.equal(sent.length, 2, "a rating changes no timing");
  failing = true;
  watch.saw(speechLine(1));
  await watch.told();
  watch.saw(answerLine(2));
  await watch.told();
  assert.deepEqual(notes, [`couldn't tell the hub his answer timings: ${timingsOffWhy}; trying again every 1 minutes`]);
  failing = false;
  watch.saw(answerLine(3));
  await watch.told();
  assert.deepEqual(notes.slice(1), ["told the hub his answer timings again"]);
  assert.deepEqual((sent as TimedAnswer[][])[(sent as TimedAnswer[][]).length - 1].map((one) => one.claude), [1500, 1500, 1500]);
  assert.ok(!JSON.stringify(sent).includes("chat"), "no chat id or question number goes to the hub");
  watch.close();
});

test("with timed on, a wake carries how long Jarvis took to take the recording after ears showed it; without, the wake is as before", { timeout: 5_000 }, async () => {
  for (const timed of [true, false]) {
    const clock = { at: 1000 };
    const view = (fields: Partial<EarsAnswer>): EarsAnswer => ({ status: 200, state: "idle", reason: null, error: null, seconds: null, last: null, version: 1, run: "aa", lastId: null, current: null, wake: { on: true, listening: true, held: false, problem: null }, ...fields });
    const waits = [view({ version: 1 }), view({ version: 2, state: "recording", current: { id: 7, by: "wake", claimed: false }, lastId: 6 })];
    const call: EarsCall = async (_method, path, _ms, signal) => {
      if (path.startsWith("/wake/claim")) {
        clock.at += 240;
        return view({ version: 3, state: "recording", current: { id: 7, by: "wake", claimed: true }, lastId: 6 });
      }
      if (path.startsWith("/recording/cancel")) return view({});
      const next = waits.shift();
      if (next !== undefined) return next;
      return new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(signal.reason), { once: true }));
    };
    const stop = new AbortController();
    const events = watchWake({ call, signal: stop.signal, wait: async () => {}, now: () => clock.at, ...(timed ? { timed: true } : {}) });
    const got = [];
    for (let i = 0; i < 2; i++) {
      got.push((await events.next()).value);
    }
    assert.deepEqual(got[1], timed ? { kind: "wake", id: 7, wakeMs: 240 } : { kind: "wake", id: 7 });
    stop.abort();
    await events.return(undefined);
  }
});
