import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, type ChatDeps } from "./chat.js";
import { morningUpSay, type MorningAnswer, type MorningEvent } from "./morning.js";
import { phoneTag, type PhoneDesk, type PhoneEvent, type PhoneRequest } from "./phone.js";
import type { SpeechReport } from "./speech-queue.js";
import { answersMarker, createTapAnswers, morningAnswers, tappedAnswerNote, type AnswersHub } from "./tap-answers.js";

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

type Answering = (question: string, listener: AnswerListener) => Promise<string[]>;

function session(asked: string[], answering: Answering, whole = false): AgentSession {
  let stopped: string | null = null;
  return {
    async ask(question, listener = {}) {
      asked.push(question);
      const parts = await answering(question, listener);
      if (!whole) for (const part of parts) listener.text?.(part);
      return { text: parts.join(""), firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0.01,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

function speech(spoken: string[]): AnswerSpeech {
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  return { text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => void (report.stopped = true), finish: () => false, done: () => Promise.resolve(), report: () => report };
}

const asking = `Shall I put the heating on?\n${answersMarker} yes | not yet | <b>no</b>]]`;
const askingPieces = ["Shall I put the heating on?\n[", "[ans", "wers: yes | not", " yet | <b>no</b>]", "]"];
const tapId = "00000000000000b2";

function tapChat(options: { answering?: Answering; whole?: boolean; words?: boolean; morning?: MorningAnswer[]; answers?: Array<"yes" | "no" | null> } = {}) {
  const lines = channel<string>();
  const phoneEvents = channel<PhoneEvent>();
  const morningNews = channel<MorningEvent>();
  const asked: string[] = [];
  const spoken: string[] = [];
  const hubCalls: string[] = [];
  const questions: string[] = [];
  const wallSeen: (readonly string[] | null)[] = [];
  const calls: unknown[][] = [];
  const hears: number[] = [];
  const phoneAnswers = [...(options.answers ?? [])];
  let waiting: PhoneRequest | null = null;
  let output = "";
  const hub: AnswersHub = { offer: async (list, _signal, question) => void (questions.push(question ?? ""), hubCalls.push(`offer ${list.join(" | ")}`)), clear: async () => void hubCalls.push("clear") };
  const taps = createTapAnswers({ hub, wall: (list) => void wallSeen.push(list) });
  const desk: PhoneDesk = {
    next: async () => Promise.reject(new Error("unused")),
    heard: async (id, text) => void calls.push(["heard", id, text]),
    reply: async (id, text, voice) => void calls.push(["reply", id, text, voice]),
    failed: async (id, text) => void calls.push(["failed", id, text]),
    ask: async (id, question) => void calls.push(["ask", id, question]),
    answer: async (id) => (calls.push(["answer", id]), phoneAnswers.length === 0 ? null : (phoneAnswers.shift() ?? null)),
    withdraw: async () => {},
    voice: async () => {},
    voiceDone: async () => {},
    noVoice: async () => {},
  };
  const deps: ChatDeps = {
    lines: lines.items,
    session: session(asked, options.answering ?? (async () => asking.split(/(?<=\n)/)), options.whole === true),
    write: (text) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 1000,
    speak: () => speech(spoken),
    confirm: async () => "yes",
    tapAnswers: taps,
    ...(options.words === true ? { phoneWords: true as const } : {}),
    ...(options.morning === undefined ? {} : { morning: { news: { events: morningNews.items }, hub: { answer: async (kind: MorningAnswer) => (options.morning?.push(kind), { phase: kind === "up" ? ("up" as const) : ("snoozed" as const), day: "2026-12-05", at: "06:45", speakSlot: null }) }, loud: async () => {}, sound: async () => {}, train: async () => null, volume: 80 } }),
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
      hear: async (audio) => (hears.push(audio.length), "unused"),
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
    spoken,
    hubCalls,
    questions,
    wallSeen,
    calls,
    hears,
    output: () => output,
    async type(text: string) {
      lines.push(text);
      await settled();
    },
    async tap(text: string) {
      waiting = { id: tapId, audio: new Uint8Array(0), typed: text };
      phoneEvents.push({ kind: "phone" });
      await settled();
    },
    async wake() {
      morningNews.push({ kind: "morning", view: { phase: "speaking", day: "2026-12-05", at: "06:45", speakSlot: 0 } });
      await settled();
    },
    async end() {
      lines.close();
      phoneEvents.close();
      morningNews.close();
      taps.close();
      await running;
    },
  };
}

test("Claude's marked line is never spoken and never shown, however it streams, and becomes buttons and wall hints", { timeout: 5_000 }, async () => {
  for (const parts of [asking.split(/(?<=\n)/), askingPieces, [...asking]]) {
    const chat = tapChat({ answering: async () => parts });
    await chat.type("Is it cold?");
    assert.doesNotMatch(chat.spoken.join(""), /answers|\[\[|not yet/i, "the marked line is never spoken");
    assert.doesNotMatch(chat.output(), /answers:|\[\[|not yet/i, "the marked line is never shown");
    assert.match(chat.spoken.join(""), /Shall I put the heating on\?/);
    assert.deepEqual(chat.hubCalls, ["offer yes | not yet | b no b"]);
    assert.deepEqual(chat.questions, ["Shall I put the heating on?"], "the phone is told what he asked");
    assert.deepEqual(chat.wallSeen, [], "a typed question's answers don't go on the wall, as its words don't");
    await chat.end();
  }
});

test("an answer that comes all at once, not streamed, is stripped the same way", { timeout: 5_000 }, async () => {
  const chat = tapChat({ whole: true });
  await chat.type("Is it cold?");
  assert.doesNotMatch(chat.spoken.join(""), /answers|\[\[|not yet/i);
  assert.doesNotMatch(chat.output(), /answers:|\[\[|not yet/i);
  assert.deepEqual(chat.hubCalls, ["offer yes | not yet | b no b"]);
  assert.deepEqual(chat.questions, ["Shall I put the heating on?"], "with what he asked, as when it's streamed");
  await chat.end();
});

test("a question from the phone gets its answer back without the marked line, and its answers as buttons, not on the wall", { timeout: 5_000 }, async () => {
  const chat = tapChat();
  await chat.tap("yes");
  const reply = chat.calls.find((call) => call[0] === "reply");
  assert.deepEqual(reply, ["reply", tapId, "Shall I put the heating on?\n", false]);
  assert.deepEqual(chat.hubCalls.at(-1), "offer yes | not yet | b no b");
  assert.deepEqual(chat.wallSeen, []);
  await chat.end();
});

test("a tap is taken as typed words without Whisper, clears the question, and goes to Claude marked as from the phone", { timeout: 5_000 }, async () => {
  const chat = tapChat({ answering: async () => ["Righto."] });
  await chat.type("Is it cold?");
  await chat.tap("not yet");
  assert.deepEqual(chat.hears, [], "nothing is sent to Whisper");
  assert.deepEqual(chat.calls[0], ["heard", tapId, "not yet"]);
  assert.equal(chat.asked.at(-1), `not yet\n\n${phoneTag}`);
  await chat.end();
});

test("the morning offers his own code's answers, on the phone and the wall, and tapping I'm up ends it with no second question", { timeout: 5_000 }, async () => {
  const morning: MorningAnswer[] = [];
  const chat = tapChat({ morning });
  await chat.wake();
  assert.deepEqual(chat.hubCalls, [`offer ${morningAnswers.join(" | ")}`]);
  assert.deepEqual(chat.wallSeen, [[...morningAnswers]]);
  assert.match(chat.questions[0], /^Good morning\. /, "with what he said, as he said it");
  await chat.tap("I'm up");
  assert.deepEqual(morning, ["up"]);
  assert.deepEqual(chat.calls.filter((call) => call[0] === "ask"), [], "his own code wrote the words, so there's nothing misheard to check");
  assert.ok(chat.output().includes(tappedAnswerNote("end the morning")));
  assert.deepEqual(chat.calls.find((call) => call[0] === "reply"), ["reply", tapId, morningUpSay, false]);
  assert.deepEqual(chat.wallSeen.at(-1), null, "the tap takes the hints off the wall");
  await chat.end();
});

test("a code word Claude offered as an answer still needs the phone's yes, and a no runs nothing", { timeout: 5_000 }, async () => {
  const morning: MorningAnswer[] = [];
  const chat = tapChat({ words: true, morning, answers: ["no"], answering: async () => ["Morning! Up yet?\n", `${answersMarker} I'm up | 5 more minutes]]`] });
  await chat.wake();
  await chat.type("Morning");
  assert.deepEqual(chat.hubCalls.at(-1), "offer I'm up | 5 more minutes");
  await chat.tap("I'm up");
  assert.deepEqual(chat.calls.filter((call) => call[0] === "ask").map((call) => call[2]), ['Heard "I\'m up": end the morning?']);
  assert.deepEqual(morning, []);
  await chat.end();
});

test("a tap never skips the yes Claude's tools need: it's asked on the phone as for any phone question", { timeout: 5_000 }, async () => {
  const needsYes: Answering = async (_question, listener) => [(await listener.confirm?.("mcp__hub__set_mode", { mode: "bedtime" })) === true ? "Done, it's bedtime." : "Left it as it is."];
  const chat = tapChat({ answering: needsYes, answers: ["no"] });
  await chat.tap("yes");
  assert.deepEqual(chat.calls.find((call) => call[0] === "ask"), ["ask", tapId, "Jarvis wants to use mcp__hub__set_mode."]);
  assert.deepEqual(chat.calls.find((call) => call[0] === "reply"), ["reply", tapId, "Left it as it is.", false]);
  await chat.end();
});

test("anything Phil says or types takes the answers away", { timeout: 5_000 }, async () => {
  const chat = tapChat({ answering: async (question) => (question.includes("cold") ? asking.split(/(?<=\n)/) : ["Fine."]) });
  await chat.type("Is it cold?");
  await chat.type("never mind, what time is it");
  assert.deepEqual(chat.hubCalls, ["offer yes | not yet | b no b", "clear"]);
  await chat.end();
});
