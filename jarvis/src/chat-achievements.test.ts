import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, type ChatDeps, type NewChat } from "./chat.js";
import type { ModeEvent, ModeHub, ModeState } from "./modes.js";
import type { SpeechReport } from "./speech-queue.js";
import { guestAchievementsNote, type Achievement, type AchievementEvent } from "./achievement-news.js";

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

function achievementChat() {
  const lines = channel<string>();
  const news = channel<AchievementEvent>();
  const modeEvents = channel<ModeEvent>();
  let waiting: Achievement[] = [];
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
    achievements: {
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
    async unlock(quiet: boolean, ...more: Achievement[]) {
      hubQuiet = quiet;
      waiting.push(...more);
      news.push({ kind: "achievements" });
      await settled();
    },
    async note(line: string) {
      news.push({ kind: "achievements note", line });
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

const won: Achievement = { seq: 1, platform: "steam", game: "Test Fortress", name: "Won one" };

test("an achievement is said once in normal and gaming mode, and only shown in bedtime, away, or when the hub says it's quiet", { timeout: 5_000 }, async () => {
  const chat = achievementChat();
  await chat.unlock(false, won);
  assert.deepEqual(chat.spoken, ["Achievement unlocked in Test Fortress: Won one."]);
  await chat.unlock(false);
  assert.equal(chat.spoken.length, 1, "a nudge with nothing new says nothing again");
  await chat.mode({ mode: "gaming", until: null, by: "phone" });
  await chat.unlock(false, { ...won, seq: 2, name: "Won two" });
  assert.equal(chat.spoken.at(-1), "Achievement unlocked in Test Fortress: Won two.");
  for (const mode of ["bedtime", "away"] as const) {
    await chat.mode({ mode, until: null, by: "phone" });
    await chat.unlock(false, { ...won, seq: 3, name: `In ${mode}` });
    assert.ok(chat.output().includes(`(Achievement unlocked in Test Fortress: In ${mode}. (not said in ${mode} mode))`), chat.output());
  }
  await chat.mode({ mode: "normal", until: null, by: "phone" });
  await chat.unlock(true, { ...won, seq: 4, name: "Hub quiet" });
  assert.ok(chat.output().includes("(Achievement unlocked in Test Fortress: Hub quiet. (not said: the hub is in bedtime, away or guest mode))"));
  assert.equal(chat.spoken.length, 2, "only the two in normal and gaming were spoken");
  await chat.end();
});

test("in guest mode an achievement isn't said or named, and the watcher's notes aren't shown", { timeout: 5_000 }, async () => {
  const chat = achievementChat();
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  const before = chat.output().length;
  await chat.unlock(false, won);
  await chat.note("achievements: the hub is answering again");
  assert.ok(!chat.spoken.some((words) => words.includes("Won one")), chat.spoken.join(" | "));
  const after = chat.output().slice(before);
  assert.ok(after.includes(guestAchievementsNote) && !after.includes("Won one") && !after.includes("answering again"), after);
  await chat.end();
});
