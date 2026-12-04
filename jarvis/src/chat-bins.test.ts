import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, type ChatDeps, type NewChat } from "./chat.js";
import type { ModeEvent, ModeHub, ModeState } from "./modes.js";
import type { SpeechReport } from "./speech-queue.js";
import { guestBinsNote, type BinsEvent, type BinsTake } from "./bin-news.js";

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

function binsChat(tell: (key: string) => Promise<void> = async () => {}) {
  const lines = channel<string>();
  const news = channel<BinsEvent>();
  const modeEvents = channel<ModeEvent>();
  let waiting: BinsTake["evening"] | null = null;
  let offered: string | null = null;
  const told: string[] = [];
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
    bins: {
      events: news.items,
      take() {
        if (waiting === null) return null;
        const first = offered !== waiting.key;
        offered = waiting.key;
        return { evening: waiting, first };
      },
      async said(key) {
        told.push(key);
        waiting = null;
        await tell(key);
      },
    },
    modes: { hub, events: modeEvents.items },
    newChat: async () => fresh(),
    guest: { open: async () => fresh() },
  };
  const running = runChat(deps);
  return {
    spoken,
    told,
    output: () => output,
    async due(key = "2026-12-08") {
      waiting = { key, line: "The black and green bins go out tonight for tomorrow's collection." };
      news.push({ kind: "bins" });
      await settled();
    },
    async poll() {
      news.push({ kind: "bins" });
      await settled();
    },
    async note(line: string) {
      news.push({ kind: "bins note", line });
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

const line = "The black and green bins go out tonight for tomorrow's collection.";

test("in normal mode the evening bins line is said once by itself, straight from the hub's words, then the hub is told", { timeout: 5_000 }, async () => {
  const chat = binsChat();
  await chat.due();
  assert.deepEqual(chat.spoken, [line]);
  assert.deepEqual(chat.told, ["2026-12-08"]);
  await chat.poll();
  assert.equal(chat.spoken.length, 1, "a poll with nothing due says nothing");
  await chat.end();
});

test("it's said in gaming and coding too; in bedtime and away it waits with one note and is said once the mode allows", { timeout: 5_000 }, async () => {
  const chat = binsChat();
  await chat.mode({ mode: "bedtime", until: null, by: "phone" });
  await chat.due();
  await chat.poll();
  assert.equal(chat.output().split("not said in bedtime mode").length - 1, 1, chat.output());
  await chat.mode({ mode: "away", until: null, by: "phone" });
  await chat.poll();
  assert.deepEqual([chat.spoken, chat.told], [[], []]);
  await chat.mode({ mode: "gaming", until: null, by: "phone" });
  await chat.poll();
  assert.deepEqual([chat.spoken, chat.told], [[line], ["2026-12-08"]]);
  await chat.mode({ mode: "coding", until: null, by: "phone" });
  await chat.due("2026-12-15");
  assert.deepEqual(chat.told, ["2026-12-08", "2026-12-15"]);
  await chat.end();
});

test("in guest mode the bins line isn't said, its notes aren't shown, and the hub isn't told it was said", { timeout: 5_000 }, async () => {
  const chat = binsChat();
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  const before = chat.output().length;
  await chat.due();
  await chat.poll();
  await chat.note("bin days: the hub is answering again");
  const after = chat.output().slice(before);
  assert.ok(!chat.spoken.some((words) => words.includes("bin")), chat.spoken.join(" | "));
  assert.deepEqual(chat.told, []);
  assert.equal(after.split(guestBinsNote).length - 1, 1, after);
  assert.ok(!after.includes("answering again") && !after.includes("bins go out"), after);
  await chat.end();
});

test("when the hub can't be told the bins line was said, that's shown, and it isn't said again here", { timeout: 5_000 }, async () => {
  const chat = binsChat(async () => Promise.reject(new Error("the hub replied 500")));
  await chat.due();
  await chat.poll();
  assert.deepEqual(chat.spoken, [line]);
  assert.ok(chat.output().includes("said, but the hub wasn't told (the hub replied 500)"), chat.output());
  await chat.end();
});
