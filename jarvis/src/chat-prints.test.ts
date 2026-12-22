import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, type ChatDeps, type NewChat } from "./chat.js";
import type { ModeEvent, ModeHub, ModeState } from "./modes.js";
import type { SpeechReport } from "./speech-queue.js";
import { guestPrintNote, type PrintEnded, type PrintEvent } from "./print-news.js";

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
  return {
    items: read(),
    push(item: T) {
      waiting.push(item);
      wake();
    },
    close() {
      over = true;
      wake();
    },
  };
}

function quietSession(): AgentSession {
  let stopped: string | null = null;
  return {
    async ask() {
      throw new Error("he isn't asked anything here");
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

function heard(spoken: string[]): AnswerSpeech {
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  return { text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => {}, finish: () => false, done: () => Promise.resolve(), report: () => report };
}

function printChat() {
  const lines = channel<string>();
  const news = channel<PrintEvent>();
  const modeEvents = channel<ModeEvent>();
  let waiting: PrintEnded[] = [];
  let hubQuiet = false;
  const spoken: string[] = [];
  let output = "";
  const hub: ModeHub = { get: async () => Promise.reject(new Error("unused")), set: async (mode, until, by) => ({ mode, until: until?.toISOString() ?? null, by }), schedule: async () => {} };
  const fresh = (): NewChat => ({ session: quietSession(), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [] });
  const deps: ChatDeps = {
    lines: lines.items,
    session: quietSession(),
    write: (text) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 1000,
    speak: () => heard(spoken),
    printNews: {
      events: news.items,
      take() {
        const got = waiting;
        waiting = [];
        return { got, quiet: hubQuiet };
      },
    },
    modes: { hub, events: modeEvents.items },
    newChat: async () => fresh(),
    guest: { open: async () => fresh() },
  };
  const running = runChat(deps);
  return {
    spoken,
    output: () => output,
    async ended(quiet: boolean, ...more: PrintEnded[]) {
      hubQuiet = quiet;
      waiting.push(...more);
      news.push({ kind: "prints" });
      await settled();
    },
    async note(line: string) {
      news.push({ kind: "prints note", line });
      await settled();
    },
    async mode(state: ModeState) {
      modeEvents.push({ kind: "mode", state });
      await settled();
    },
    async end() {
      lines.close();
      await running;
    },
  };
}

const done: PrintEnded = { seq: 1, kind: "finished", name: "hallway hook", minutes: 95 };

test("a finished or failed print is said once in normal mode, as outside words, and only shown in gaming, bedtime, away, or when the hub says it's quiet", { timeout: 5_000 }, async () => {
  const chat = printChat();
  await chat.ended(false, done);
  assert.deepEqual(chat.spoken, ["The print of hallway hook has finished, after an hour and 35 minutes."]);
  await chat.ended(false);
  assert.equal(chat.spoken.length, 1, "a nudge with nothing new says nothing again");
  await chat.ended(false, { seq: 2, kind: "failed", name: null, minutes: 12 });
  assert.equal(chat.spoken.at(-1), "The print has failed.");
  for (const mode of ["gaming", "bedtime", "away"] as const) {
    await chat.mode({ mode, until: null, by: "phone" });
    await chat.ended(false, { ...done, seq: 3, name: `in ${mode}` });
    assert.ok(chat.output().includes(`(The print of in ${mode} has finished, after an hour and 35 minutes. (not said in ${mode} mode))`), chat.output());
  }
  await chat.mode({ mode: "normal", until: null, by: "phone" });
  await chat.ended(true, { ...done, seq: 4, name: "hub quiet" });
  assert.ok(chat.output().includes("(The print of hub quiet has finished, after an hour and 35 minutes. (not said: the hub is in bedtime, away or guest mode))"));
  assert.equal(chat.spoken.length, 2);
  await chat.end();
});

test("in guest mode a print's end isn't said or named, and the watcher's notes aren't shown", { timeout: 5_000 }, async () => {
  const chat = printChat();
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  const before = chat.output().length;
  await chat.ended(false, done);
  await chat.note("the printer's news: the hub is answering again");
  assert.ok(!chat.spoken.some((words) => words.includes("hallway")), chat.spoken.join(" | "));
  const after = chat.output().slice(before);
  assert.ok(after.includes(guestPrintNote) && !after.includes("hallway") && !after.includes("answering again"), after);
  await chat.end();
});
