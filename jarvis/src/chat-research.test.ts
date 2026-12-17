import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { notInGuestSay, runChat, type ChatDeps, type NewChat } from "./chat.js";
import type { EarsAnswer } from "./ears-client.js";
import { researchWordIn, type ResearchWord } from "./research-words.js";
import type { SpeechReport } from "./speech-queue.js";
import type { Sent, Talk } from "./talk.js";
import type { WakeEvent } from "./wake.js";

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

function fakeSession(label: string, asked: string[], tools: string[] = []): AgentSession {
  let stopped: string | null = null;
  return {
    async ask(question: string, listener: AnswerListener = {}) {
      asked.push(`${label}: ${question.replace(/\n\n\[Time now: [^\]]*\]$/, "")}`);
      for (const name of tools) listener.tool?.(name, { question: "Which TV for the living room?" });
      listener.text?.(`${label} answer.`);
      return { text: `${label} answer.`, firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0.01,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

function fakeSpeech(spoken: string[]): AnswerSpeech {
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  return { text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => void (report.stopped = true), finish: () => false, done: () => Promise.resolve(), report: () => report };
}

function fakeTalk(): Talk {
  return { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 20 }), send: async (): Promise<Sent> => ({ ok: true, heard: { text: "unused", recordedMs: 1, textMs: 1 } }), drop: async () => null };
}

function earsDone(text: string): EarsAnswer {
  return { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3.4, reason: "it went quiet for 1.5 seconds after you spoke", text, textProblem: null } };
}

function researchChat(on: boolean, tools: string[] = [], saw?: () => void) {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const asked: string[] = [];
  const spoken: string[] = [];
  const acted: ResearchWord[] = [];
  const philSaid: [string | null, true | undefined][] = [];
  const chatFor = (label: string): NewChat => ({ session: fakeSession(label, asked), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [], web: undefined });
  const deps: ChatDeps = {
    lines: lines.items,
    session: fakeSession("normal", asked, tools),
    ...(saw === undefined ? {} : { outside: { allow: () => {}, block: () => {}, saw, askPageWith: () => {} } }),
    write: () => {},
    prompt: () => {},
    questionTimeoutMs: 1000,
    speak: () => fakeSpeech(spoken),
    talk: fakeTalk(),
    wake: wake.items,
    clock: () => new Date("2026-12-16T21:00:00Z"),
    newChat: async () => chatFor("normal"),
    aloud: true,
    philSaid: (text, ended) => void philSaid.push([text, ended]),
    guest: { open: async () => chatFor("guest") },
    ...(on ? { research: { wordIn: researchWordIn, act: async (word: ResearchWord) => (acted.push(word), { say: "Fairly sure: The Lumora Q50. The full report's on your phone." }) } } : {}),
  };
  const running = runChat(deps);
  let id = 0;
  return {
    asked,
    spoken,
    acted,
    philSaid,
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
    async end() {
      lines.close();
      await running;
    },
  };
}

test("with research on, what did you find is answered by his code, out loud, and never goes to Claude; typed, or with it off, it goes to Claude as before", { timeout: 5_000 }, async () => {
  const chat = researchChat(true);
  await chat.say("Jarvis, what did you find?");
  await chat.say("How's the research going?");
  assert.deepEqual(chat.acted, [{ kind: "findings" }, { kind: "findings" }]);
  assert.equal(chat.spoken.at(-1), "Fairly sure: The Lumora Q50. The full report's on your phone.");
  assert.deepEqual(chat.asked, [], "the report's words never reach Claude");
  await chat.say("What's the weather doing?");
  assert.equal(chat.asked.length, 1);
  assert.doesNotMatch(chat.asked[0], /Lumora|Fairly sure|full report/, "not even as something he said aloud before");
  await chat.type("what did you find");
  assert.equal(chat.acted.length, 2);
  assert.ok(String(chat.asked.at(-1)).endsWith("what did you find"));
  await chat.end();
  const off = researchChat(false);
  await off.say("What did you find?");
  assert.ok(off.asked.at(-1)?.endsWith("What did you find?"));
  await off.end();
});

test("in a guest chat what did you find says it isn't for guests and reads nothing", { timeout: 5_000 }, async () => {
  const chat = researchChat(true);
  await chat.type("/guest");
  await chat.say("What did you find?");
  assert.deepEqual(chat.acted, []);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
});

test("Jarvis counts a resumed chat that already has anything in it as holding outside text, whatever the look-ups' own setting", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.match(source, /const resumedWithHistory = setup\.chats === "resume" && \(setup\.history\.length > 0 \|\| setup\.earlierQuestions !== 0\);/);
  assert.match(source, /researchOutsideNow = \(\) => resumedWithHistory \|\| \(\(lookUpTool \?\? pagesOutside \?\? researchOutside\)\?\.seen\(\) \?\? true\);/);
});

test("his words go to the research at the start of each turn, and its end is marked as an end, not as a message that isn't his", { timeout: 5_000 }, async () => {
  const chat = researchChat(true);
  await chat.say("Research the best TV for my room");
  assert.deepEqual(chat.philSaid, [["Research the best TV for my room", undefined], [null, true]]);
  await chat.end();
});


test("starting a research doesn't count as outside text coming into the chat, through either engine, so it isn't blocked by its own call", { timeout: 5_000 }, async () => {
  let seen = 0;
  const chat = researchChat(true, ["start_research", "mcp__research__start_research"], () => void seen++);
  await chat.say("Research the best TV for my room");
  assert.equal(seen, 0);
  await chat.end();
  const mail = researchChat(true, ["start_research", "get_mail"], () => void seen++);
  await mail.say("Research the best TV for my room");
  assert.equal(seen, 1, "a tool that reads outside text still counts");
  await mail.end();
});

test("a turn his own code starts (brain questions, a lesson) is marked as not his words before it asks, so it can't start a research on words he said earlier", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/chat.ts", import.meta.url), "utf8");
  const started = source.split("(deps.web?.tool ?? deps.outside)?.block();\n  deps.philSaid?.(null);\n");
  assert.equal(started.length, 3, "both code-started turns mark it");
  for (const after of started.slice(1)) assert.match(after.slice(0, 400), /deps\.session\.ask\(/);
});
