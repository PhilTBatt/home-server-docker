import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, type ChatDeps, type NewChat } from "./chat.js";
import type { ModeEvent, ModeHub, ModeState } from "./modes.js";
import type { SpeechReport } from "./speech-queue.js";
import { guestSoundsNote, type HouseSoundEvent, type SoundLabel } from "./house-sounds.js";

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

function soundChat() {
  const lines = channel<string>();
  const news = channel<HouseSoundEvent>();
  const modeEvents = channel<ModeEvent>();
  let waiting: SoundLabel[] = [];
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
    houseSounds: {
      events: news.items,
      take() {
        const got = waiting;
        waiting = [];
        return got;
      },
      add: () => {},
      note: () => {},
    },
    modes: { hub, events: modeEvents.items },
    newChat: async () => fresh(),
    guest: { open: async () => fresh() },
  };
  const running = runChat(deps);
  return {
    spoken,
    output: () => output,
    async hear(...labels: SoundLabel[]) {
      waiting.push(...labels);
      news.push({ kind: "house sounds" });
      await settled();
    },
    async note(line: string) {
      news.push({ kind: "house sounds note", line });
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

test("a house sound is said once in normal, coding and gaming mode, and only shown in bedtime and away", { timeout: 5_000 }, async () => {
  const chat = soundChat();
  await chat.hear("beeping");
  assert.deepEqual(chat.spoken, ["Something's beeping."]);
  await chat.hear();
  assert.equal(chat.spoken.length, 1, "a nudge with nothing new says nothing again");
  for (const mode of ["coding", "gaming"] as const) {
    await chat.mode({ mode, until: null, by: "phone" });
    await chat.hear("doorbell", "doorbell", "beeping");
    assert.equal(chat.spoken.at(-1), "I think that was the doorbell. Something's beeping.", mode);
  }
  for (const mode of ["bedtime", "away"] as const) {
    await chat.mode({ mode, until: null, by: "phone" });
    await chat.hear("beeping");
    assert.ok(chat.output().includes(`(Something's beeping. (not said in ${mode} mode))`), chat.output());
  }
  assert.equal(chat.spoken.length, 3);
  await chat.end();
});

test("in guest mode a house sound isn't said or named, and the relay's notes aren't shown", { timeout: 5_000 }, async () => {
  const chat = soundChat();
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  const before = chat.output().length;
  const saidBefore = chat.spoken.length;
  await chat.hear("doorbell");
  await chat.note("house sounds: the hub's are off");
  assert.deepEqual(chat.spoken.slice(saidBefore), []);
  const after = chat.output().slice(before);
  assert.ok(after.includes(guestSoundsNote) && !after.includes("doorbell") && !after.includes("hub's are off"), after);
  await chat.end();
});

test("outside guest mode, the relay's notes are shown", { timeout: 5_000 }, async () => {
  const chat = soundChat();
  await chat.note("house sounds: the hub's are off");
  assert.ok(chat.output().includes("(house sounds: the hub's are off)"));
  await chat.end();
});
