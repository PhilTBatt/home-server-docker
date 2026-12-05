import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, shortSpokenLine, type ChatDeps } from "./chat.js";
import { dayDataLine, type DayGather, type DayPart } from "./day.js";
import type { ModeEvent, ModeHub } from "./modes.js";
import { phoneTag, type PhoneDesk, type PhoneEvent, type PhoneRequest } from "./phone.js";
import type { SpeechReport } from "./speech-queue.js";
import type { Talk } from "./talk.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function settled() {
  for (let round = 0; round < 60; round++) await tick();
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

function speech(): AnswerSpeech {
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  return { text: () => {}, gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => void (report.stopped = true), finish: () => false, done: () => Promise.resolve(), report: () => report };
}

const gathered: DayPart[] = [
  { part: "calendar", state: "ok", lines: ['15:30 to 16:00, later: "Dentist"'] },
  { part: "reminders", state: "failed" },
  { part: "trains", state: "off" },
  { part: "bins", state: "ok", lines: [] },
  { part: "deliveries", state: "off" },
  { part: "countdowns", state: "off" },
];

function dayChat(options: { day?: DayGather | "off"; shortSpoken?: boolean; missed?: boolean; modes?: boolean } = {}) {
  const lines = channel<string>();
  const phoneEvents = channel<PhoneEvent>();
  const modeEvents = channel<ModeEvent>();
  const asked: string[] = [];
  const calls: unknown[][] = [];
  const gathers: string[] = [];
  let heard = "";
  let waiting: PhoneRequest | null = null;
  let output = "";
  const session: AgentSession = {
    async ask(question, listener = {}) {
      asked.push(question);
      listener.text?.("Here's your day.");
      return { text: "Here's your day.", firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => null,
    close() {},
  };
  const talk: Talk = { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 20 }), send: async () => ({ ok: true, heard: { text: heard, recordedMs: 1500, textMs: 500 } }), drop: async () => null };
  const desk: PhoneDesk = {
    next: async () => Promise.reject(new Error("unused")),
    heard: async (id, text) => void calls.push(["heard", id, text]),
    reply: async (id, text) => void calls.push(["reply", id, text]),
    failed: async (id, text) => void calls.push(["failed", id, text]),
    ask: async (id, question) => void calls.push(["ask", id, question]),
    answer: async () => null,
    voice: async () => {},
    voiceDone: async () => {},
    noVoice: async () => {},
  };
  const hub: ModeHub = { get: async () => ({ mode: "normal", until: null, by: "start" }), set: async (mode, until, by) => ({ mode, until: until?.toISOString() ?? null, by }), schedule: async () => {} };
  const gather: DayGather = options.day === undefined ? async (now) => (gathers.push(now.toISOString()), gathered) : options.day === "off" ? async () => [] : options.day;
  const deps: ChatDeps = {
    lines: lines.items,
    session,
    write: (text) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 1000,
    speak: () => speech(),
    talk,
    clock: () => new Date("2026-12-05T12:00:00Z"),
    closing: new AbortController().signal,
    ...(options.day === "off" ? {} : { day: { gather } }),
    ...(options.shortSpoken === true ? { shortSpoken: true as const } : {}),
    ...(options.missed === true ? { missed: { hubTools: true } } : {}),
    ...(options.modes === true ? { modes: { hub, events: modeEvents.items } } : {}),
    phone: {
      news: {
        events: phoneEvents.items,
        take() {
          const taken = waiting;
          waiting = null;
          return taken;
        },
      },
      desk,
      hear: async () => "unused",
      voice: null,
      mode: async () => "normal",
      askPollMs: 1,
      askMs: 300,
      wait: () => new Promise((resolve) => setImmediate(resolve)),
    },
  };
  const running = runChat(deps);
  return {
    asked,
    calls,
    gathers,
    output: () => output,
    async say(text: string) {
      heard = text;
      lines.push("/talk");
      await settled();
      lines.push("");
      await settled();
    },
    async type(text: string) {
      lines.push(text);
      await settled();
    },
    async phone(text: string) {
      waiting = { id: "00000000000000c7", audio: new Uint8Array(0), typed: text };
      phoneEvents.push({ kind: "phone" });
      await settled();
    },
    async mode(event: ModeEvent) {
      modeEvents.push(event);
      await settled();
    },
    async end() {
      lines.close();
      phoneEvents.close();
      modeEvents.close();
      await running;
    },
  };
}

test("said aloud, how's my day gathers the hub's parts and asks Claude with them marked as data, and the terminal shows only the parts' states", { timeout: 5_000 }, async () => {
  const chat = dayChat();
  await chat.say("Jarvis, how's my day?");
  assert.deepEqual(chat.gathers, ["2026-12-05T12:00:00.000Z"]);
  const question = chat.asked[0];
  assert.ok(question.startsWith(`Phil asks: "Jarvis, how's my day?". It's 12:00, London time. ${dayDataLine}`), question);
  assert.ok(question.includes('- calendar today:\n  - 15:30 to 16:00, later: "Dentist"\n- reminders and do-it-laters: couldn\'t be read just now\n- bins: nothing today'), question);
  assert.ok(!question.includes("trains"), "a part switched off isn't there");
  assert.ok(chat.output().includes("(your day: calendar ok, reminders failed, trains off, bins ok, deliveries off, countdowns off)"), chat.output());
  assert.ok(!chat.output().includes("Dentist"), "no outside words in the terminal note");
  await chat.end();
});

test("typed, how's my day goes to Claude as it is, so Claude uses its own tools", { timeout: 5_000 }, async () => {
  const chat = dayChat();
  await chat.type("how's my day?");
  assert.deepEqual(chat.gathers, []);
  assert.equal(chat.asked[0].split("\n")[0], "how's my day?");
  await chat.end();
});

test("with JARVIS_DAY_SUMMARY off, how's my day still gets an answer, from Claude as an ordinary question", { timeout: 5_000 }, async () => {
  const chat = dayChat({ day: "off" });
  await chat.say("how's my day");
  assert.equal(chat.asked.length, 1);
  assert.equal(chat.asked[0].split("\n")[0], "how's my day");
  assert.ok(!chat.asked[0].includes(dayDataLine));
  assert.ok(chat.output().includes("Here's your day."));
  await chat.end();
});

test("from the phone it's a question like any other, with the day gathered, and with say short, show long the detail goes to the screen", { timeout: 5_000 }, async () => {
  const chat = dayChat({ shortSpoken: true });
  await chat.phone("how's my day looking");
  const question = chat.asked[0];
  assert.ok(question.startsWith(`Phil asks: "how's my day looking".`), question);
  assert.ok(question.includes(phoneTag) && question.includes(shortSpokenLine), question);
  assert.deepEqual(chat.calls.filter((call) => call[0] === "ask"), [], "no yes: it only reads");
  assert.deepEqual(chat.calls.find((call) => call[0] === "reply"), ["reply", "00000000000000c7", "Here's your day."]);
  await chat.end();
});

test("gathering that throws still asks, with every part saying it couldn't be read", { timeout: 5_000 }, async () => {
  const chat = dayChat({ day: async () => Promise.reject(new Error("boom")) });
  await chat.say("how's my day");
  assert.ok(chat.asked[0].includes("- calendar today: couldn't be read just now"), chat.asked[0]);
  assert.ok(chat.asked[0].includes("- countdowns: couldn't be read just now"), chat.asked[0]);
  assert.ok(chat.output().includes("Here's your day."));
  await chat.end();
});

test("with JARVIS_MISSED on, only what his code said since Phil last spoke comes too, so his own question's answer isn't", { timeout: 5_000 }, async () => {
  const chat = dayChat({ missed: true });
  await chat.say("what time is it");
  assert.ok(chat.output().includes("Jarvis: It's 12:00."), chat.output());
  await chat.say("how's my day");
  const question = chat.asked.at(-1) ?? "";
  assert.ok(question.includes(dayDataLine) && !question.includes("said out loud"), question);
  await chat.end();
});

test("in guest mode nothing is gathered and the words go to Claude as they are", { timeout: 5_000 }, async () => {
  const chat = dayChat({ modes: true });
  await chat.mode({ kind: "mode", state: { mode: "guest", until: null, by: "phone" } });
  await chat.say("how's my day");
  assert.deepEqual(chat.gathers, []);
  assert.ok(chat.asked.every((one) => !one.includes(dayDataLine)), chat.asked.join("\n"));
  await chat.end();
});
