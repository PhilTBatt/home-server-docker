import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, type ChatDeps, type NewChat } from "./chat.js";
import type { ModeEvent, ModeHub, ModeState } from "./modes.js";
import type { SpeechReport } from "./speech-queue.js";
import { guestDisruptionNote, type DisruptionEvent, type DisruptionTake } from "./disruption-news.js";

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

function disruptionChat(tell: (key: string) => Promise<void> = async () => {}) {
  const lines = channel<string>();
  const news = channel<DisruptionEvent>();
  const modeEvents = channel<ModeEvent>();
  let waiting: DisruptionTake["headsUp"] | null = null;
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
    disruptions: {
      events: news.items,
      take() {
        if (waiting === null) return null;
        const first = offered !== waiting.key;
        offered = waiting.key;
        return { headsUp: waiting, first };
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
    async due(key = "2026-12-08-evening") {
      waiting = { key, sentences: ["Heads up: there's planned engineering work on your journey tomorrow.", "Way round: the 08:04, changing at Example Bridge, in at 08:51.", "The details are on your phone."] };
      news.push({ kind: "disruption" });
      await settled();
    },
    async poll() {
      news.push({ kind: "disruption" });
      await settled();
    },
    async note(line: string) {
      news.push({ kind: "disruption note", line });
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

const week = "Heads up: there's planned engineering work on your journey tomorrow. Way round: the 08:04, changing at Example Bridge, in at 08:51. The details are on your phone.";

test("in normal mode a disruption heads-up is said once by itself, then the hub is told", { timeout: 5_000 }, async () => {
  const chat = disruptionChat();
  await chat.due();
  assert.deepEqual(chat.spoken, [week]);
  assert.deepEqual(chat.told, ["2026-12-08-evening"]);
  await chat.poll();
  assert.equal(chat.spoken.length, 1, "a poll with nothing due says nothing");
  await chat.end();
});

test("in gaming, bedtime and away it waits with one note, and is said once the mode allows, inside the hub's window", { timeout: 5_000 }, async () => {
  const chat = disruptionChat();
  await chat.mode({ mode: "gaming", until: null, by: "phone" });
  await chat.due();
  await chat.poll();
  assert.equal(chat.output().split("not said in gaming mode").length - 1, 1, chat.output());
  for (const mode of ["bedtime", "away"] as const) {
    await chat.mode({ mode, until: null, by: "phone" });
    await chat.poll();
  }
  assert.deepEqual([chat.spoken, chat.told], [[], []]);
  await chat.mode({ mode: "coding", until: null, by: "phone" });
  await chat.poll();
  assert.deepEqual([chat.spoken, chat.told], [[week], ["2026-12-08-evening"]]);
  await chat.end();
});

test("in guest mode it isn't said or named, its notes aren't shown, and the hub isn't told it was said", { timeout: 5_000 }, async () => {
  const chat = disruptionChat();
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  const before = chat.output().length;
  await chat.due();
  await chat.poll();
  await chat.note("disruption heads-up: the hub is answering again");
  const after = chat.output().slice(before);
  assert.ok(!chat.spoken.some((words) => words.includes("Heads up")), chat.spoken.join(" | "));
  assert.deepEqual(chat.told, []);
  assert.equal(after.split(guestDisruptionNote).length - 1, 1, after);
  assert.ok(!after.includes("Example") && !after.includes("engineering") && !after.includes("answering again"), after);
  assert.ok(!after.includes("not said in guest mode"), after);
  await chat.end();
});

test("when the hub can't be told it was said, that's shown, and it isn't said again here", { timeout: 5_000 }, async () => {
  const chat = disruptionChat(async () => Promise.reject(new Error("the hub replied 500")));
  await chat.due();
  await chat.poll();
  assert.deepEqual(chat.spoken, [week]);
  assert.ok(chat.output().includes("said, but the hub wasn't told (the hub replied 500)"), chat.output());
  await chat.end();
});
