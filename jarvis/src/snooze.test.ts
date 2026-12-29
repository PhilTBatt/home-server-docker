import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import type { ChatDeps } from "./chat.js";
import { runChat } from "./chat.js";
import type { EarsAnswer } from "./ears-client.js";
import type { ReminderAnswer, ReminderEvent, DueReminder } from "./reminders.js";
import { createSnoozes, notNowMinutes, snoozeMostWaiting, snoozeWindowMs, snoozeWordIn, whySnoozed, type Snoozes } from "./snooze.js";
import type { SpeechReport } from "./speech-queue.js";
import type { Talk, Sent } from "./talk.js";
import type { TrainEvent } from "./train-news.js";
import { noVolumes } from "./volumes.js";
import type { WakeEvent } from "./wake.js";

test("not now and again in some minutes are snooze words; anything else isn't", () => {
  assert.deepEqual(snoozeWordIn("Not now."), { minutes: null });
  assert.deepEqual(snoozeWordIn("Hey Jarvis, tell me later please"), { minutes: null });
  for (const said of ["Not now, Jarvis.", "Not now, cheers.", "Not now then.", "Not now, thanks Jarvis.", "Tell me later then, cheers Jarvis."]) assert.deepEqual(snoozeWordIn(said), { minutes: null }, said);
  assert.deepEqual(snoozeWordIn("Again in an hour, Jarvis."), { minutes: 60 });
  assert.deepEqual(snoozeWordIn("again in an hour"), { minutes: 60 });
  assert.deepEqual(snoozeWordIn("Say that again in 20 minutes."), { minutes: 20 });
  assert.deepEqual(snoozeWordIn("tell me in half an hour"), { minutes: 30 });
  assert.deepEqual(snoozeWordIn("ok, remind me again in ten minutes"), { minutes: 10 });
  for (const said of ["again", "in 20 minutes", "not now, I said the bins", "say that again", "again in five years", "again in 300 minutes", "what's on again in 5 minutes"]) assert.equal(snoozeWordIn(said), null, said);
  assert.equal(notNowMinutes, 30);
});

test("the snoozes are held in memory only: the last line for five minutes, at most ten waiting, each given back once when due", () => {
  const snoozes = createSnoozes({ signal: AbortSignal.abort() });
  const alert = { say: "Your train is 5 minutes late.", outside: true, why: "trains", ms: 1_000 };
  snoozes.remember(alert);
  assert.deepEqual(snoozes.last(1_000 + snoozeWindowMs), alert);
  assert.equal(snoozes.last(1_001 + snoozeWindowMs), null);
  assert.equal(snoozes.later(alert, 20, 2_000), 2_000 + 20 * 60_000);
  assert.deepEqual(snoozes.take(2_000 + 20 * 60_000 - 1), []);
  assert.deepEqual(snoozes.take(2_000 + 20 * 60_000), [alert]);
  assert.deepEqual(snoozes.take(10_000_000), []);
  for (let i = 0; i < snoozeMostWaiting; i++) assert.notEqual(snoozes.later(alert, 1, 0), null);
  assert.equal(snoozes.later(alert, 1, 0), null);
});

const tick = () => new Promise((resolve) => setImmediate(resolve));
async function settled() {
  for (let round = 0; round < 30; round++) await tick();
}

function channel<T>() {
  const waiting: T[] = [];
  let over = false;
  let wake = () => {};
  async function* read(): AsyncGenerator<T> {
    for (;;) {
      while (waiting.length === 0 && !over) await new Promise<void>((resolve) => (wake = resolve));
      const next = waiting.shift();
      if (next === undefined) return;
      yield next;
    }
  }
  return { items: read(), push: (item: T) => (waiting.push(item), wake()), close: () => ((over = true), wake()) };
}

function earsDone(text: string): EarsAnswer {
  return { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3.4, reason: "it went quiet", text, textProblem: null } };
}

function snoozeChat(options: { snooze?: boolean; extra?: Partial<ChatDeps> } = {}) {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const trainEvents = channel<TrainEvent>();
  const reminderEvents = channel<ReminderEvent>();
  let trainsWaiting: string[] = [];
  let remindersWaiting: DueReminder[] = [];
  const answers: Array<[string, ReminderAnswer]> = [];
  const asked: string[] = [];
  let output = "";
  let nowMs = Date.parse("2026-12-05T18:00:00.000Z");
  let stopped: string | null = null;
  const stop = new AbortController();
  const snoozes: Snoozes | undefined = options.snooze === false ? undefined : createSnoozes({ signal: stop.signal, wait: () => new Promise((resolve) => setTimeout(resolve, 2).unref()), now: () => nowMs });
  const session: AgentSession = {
    async ask(question: string, listener: AnswerListener = {}) {
      asked.push(question.replace(/\n\n\[Time now: [^\]]*\]$/, ""));
      listener.text?.("Claude answer.");
      return { text: "Claude answer.", firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
  const talk: Talk = { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 20 }), send: async (): Promise<Sent> => ({ ok: true, heard: { text: "unused", recordedMs: 1, textMs: 1 } }), drop: async () => null };
  const deps = {
    lines: lines.items,
    session,
    write: (text: string) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 1000,
    talk,
    wake: wake.items,
    clock: () => new Date(nowMs),
    trains: { events: trainEvents.items, take: () => trainsWaiting.splice(0) },
    reminders: { news: { events: reminderEvents.items, take: () => remindersWaiting.splice(0) }, hub: { answer: async (id: string, answer: ReminderAnswer) => void answers.push([id, answer]) } },
    snooze: snoozes,
    ...options.extra,
  } as unknown as ChatDeps;
  const running = runChat(deps);
  let id = 0;
  return {
    asked,
    answers,
    snoozes,
    output: () => output,
    later(minutes: number) {
      nowMs += minutes * 60_000;
    },
    async train(line: string) {
      trainsWaiting = [...trainsWaiting, line];
      trainEvents.push({ kind: "trains" });
      await settled();
    },
    async remind(one: DueReminder) {
      remindersWaiting = [...remindersWaiting, one];
      reminderEvents.push({ kind: "reminders" });
      await settled();
    },
    async say(text: string) {
      id++;
      wake.push({ kind: "wake", id });
      await settled();
      wake.push({ kind: "done", id, answer: earsDone(text), textMs: 900 });
      await settled();
    },
    async type(text: string) {
      lines.push(text);
      await settled();
    },
    async wait(ms: number) {
      await new Promise((resolve) => setTimeout(resolve, ms));
      await settled();
    },
    async end() {
      stop.abort();
      lines.close();
      await running;
    },
  };
}

test("not now after a train change says it again 30 minutes later, still marked as outside text, and Claude never sees it", async () => {
  const chat = snoozeChat();
  await chat.train("The 17:42 is 8 minutes late.");
  assert.equal(chat.snoozes?.last(Date.parse("2026-12-05T18:00:00.000Z"))?.outside, true);
  await chat.say("not now");
  assert.match(chat.output(), /I'll say it again at 18:30/);
  assert.deepEqual(chat.asked, []);
  chat.later(29);
  await chat.wait(20);
  assert.doesNotMatch(chat.output(), /Again, as you asked/);
  chat.later(1);
  await chat.wait(20);
  assert.match(chat.output(), /Again, as you asked: .*8 minutes late/);
  const again = chat.snoozes?.last(Date.parse("2026-12-05T18:30:00.000Z"));
  assert.equal(again?.outside, true, "the re-said line keeps its outside marking");
  assert.equal(again?.why, whySnoozed);
  await chat.end();
});

test("again in an hour after a hub reminder snoozes it at the hub, so it survives a restart", async () => {
  const chat = snoozeChat();
  await chat.remind({ id: "0000000a", text: "Bins", at: "2026-12-05T18:00:00.000Z", late: false, urgent: false });
  await chat.say("again in an hour");
  assert.deepEqual(chat.answers, [["0000000a", { kind: "snooze", minutes: 60 }]]);
  await chat.end();
});

test("typed, after five minutes, or in a chat without snoozes, the words go to Claude as usual", async () => {
  const typed = snoozeChat();
  await typed.train("The 17:42 is cancelled.");
  await typed.type("not now");
  assert.deepEqual(typed.asked, ["not now"]);
  await typed.end();
  const stale = snoozeChat();
  await stale.train("The 17:42 is cancelled.");
  stale.later(6);
  await stale.say("not now");
  assert.deepEqual(stale.asked, ["not now"]);
  await stale.end();
  const off = snoozeChat({ snooze: false });
  await off.train("The 17:42 is cancelled.");
  await off.say("not now");
  assert.deepEqual(off.asked, ["not now"]);
  await off.end();
});

test("two lines snoozed to the same time are said one after the other, both at the alerts volume, and only then is it turned back", async () => {
  const levels: number[] = [];
  const said: { text: string; after: boolean; over: () => void }[] = [];
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: 1, longestSilenceMs: null, spoken: 1, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 1, requestedSentences: 1, problem: null, gaveUp: false, tooLong: false, stopped: false };
  const speak = (after?: Promise<void>): AnswerSpeech => {
    let over = () => {};
    const done = new Promise<void>((resolve) => (over = resolve));
    const one = { text: "", after: after !== undefined, over };
    said.push(one);
    return { text: (text: string) => void (one.text += text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => over(), finish: () => false, done: () => done, report: () => report };
  };
  const chat = snoozeChat({ extra: { speak, volumes: { usual: 40, store: { load: async () => ({ ...noVolumes, alerts: 90 }), save: async () => {} }, set: async (level) => void levels.push(level) } } });
  const at = Date.parse("2026-12-05T18:00:00.000Z");
  chat.snoozes?.later({ say: "First.", outside: true, why: "trains", ms: at }, 10, at);
  chat.snoozes?.later({ say: "Second.", outside: true, why: "trains", ms: at }, 10, at);
  await settled();
  levels.length = 0;
  chat.later(10);
  await chat.wait(20);
  assert.deepEqual(said.map((one) => [one.text, one.after]), [["Again, as you asked: First.", false], ["Again, as you asked: Second.", true]], "the second waits for the first");
  said[0]?.over();
  await settled();
  assert.deepEqual(levels, [90, 90], "still loud for the second");
  said[1]?.over();
  await settled();
  assert.deepEqual(levels, [90, 90, 40]);
  await chat.end();
});
