import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { notInGuestSay, openQuestionMs, runChat, type ChatDeps, type NewChat } from "./chat.js";
import type { EarsAnswer } from "./ears-client.js";
import type { Mode } from "./modes.js";
import { phoneGuestSay, type PhoneDesk, type PhoneEvent, type PhoneRequest } from "./phone.js";
import type { DueReminder, ReminderEvent } from "./reminders.js";
import { createMarkStrip } from "./tap-answers.js";
import { quizQuestions, type QuizPart, type QuizQuestion } from "./quiz-questions.js";
import { quizAskSay, quizMarkingNote, quizNoneSay, quizPhoneHint, quizScoreSay, quizSkippedSay, quizStillSay, quizUnreachableSay, type Quiz, type QuizMarked } from "./quiz.js";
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

function fakeSession(label: string, asked: string[]): AgentSession {
  let stopped: string | null = null;
  return {
    async ask(question: string, listener = {}) {
      asked.push(`${label}: ${question}`);
      const text = `${label} answer.`;
      (listener as { text?: (text: string) => void }).text?.(text);
      return { text, firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0.01,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

const over = Promise.resolve();

function fakeSpeech(spoken: string[]): AnswerSpeech {
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  return { text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => void (report.stopped = true), finish: () => false, done: () => over, report: () => report };
}

function earsDone(text: string): EarsAnswer {
  return { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3.4, reason: "it went quiet for 1.5 seconds after you spoke", text, textProblem: null } };
}

const trains = quizQuestions.filter((one) => one.part === "trains").slice(0, 5);

function fakeQuiz(marking: (question: QuizQuestion, answer: string) => QuizMarked = () => ({ mark: "right", say: "Correct. All of it." })) {
  const marked: string[] = [];
  const picked: (QuizPart | null)[] = [];
  const quiz: Quiz = {
    pick: (part) => (picked.push(part), trains),
    mark: async (question, answer, by) => (marked.push(`${by}: ${answer} | ${question.ask}`), marking(question, answer)),
  };
  return { quiz, marked, picked };
}

function quizChat(options: { marking?: (question: QuizQuestion, answer: string) => QuizMarked; hubMode?: Mode; clock?: () => Date; extra?: Partial<ChatDeps> } = {}) {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const phoneEvents = channel<PhoneEvent>();
  const asked: string[] = [];
  const spoken: string[] = [];
  const follows: string[] = [];
  const calls: unknown[][] = [];
  let waiting: PhoneRequest | null = null;
  let output = "";
  let woke = 0;
  const { quiz, marked, picked } = fakeQuiz(options.marking);
  const desk: PhoneDesk = {
    next: async () => Promise.reject(new Error("unused")),
    heard: async (id, text) => void calls.push(["heard", id, text]),
    reply: async (id, text, voice) => void calls.push(["reply", id, text, voice]),
    failed: async (id, text) => void calls.push(["failed", id, text]),
    ask: async (id, question) => void calls.push(["ask", id, question]),
    answer: async (id) => (calls.push(["answer", id]), "yes"),
    withdraw: async () => {},
    voice: async () => {},
    voiceDone: async () => {},
    noVoice: async () => {},
  };
  const guestChat = (): NewChat => ({ session: fakeSession("guest", asked), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [], web: undefined });
  const deps: ChatDeps = {
    lines: lines.items,
    session: fakeSession("normal", asked),
    write: (text) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 1000,
    speak: () => fakeSpeech(spoken),
    talk: { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 20 }), send: async (): Promise<Sent> => ({ ok: true, heard: { text: "unused", recordedMs: 1, textMs: 1 } }), drop: async () => null } satisfies Talk,
    wake: wake.items,
    followUp: { seconds: 5, ask: () => void follows.push("follow"), gapMs: 0 },
    guest: { open: async () => guestChat() },
    quiz,
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    phone: {
      news: {
        events: phoneEvents.items,
        take() {
          const taken = waiting;
          waiting = null;
          return taken;
        },
        peek: () => waiting,
      },
      desk,
      hear: async () => "unused",
      voice: null,
      mode: async () => options.hubMode ?? "normal",
      askPollMs: 1,
      askMs: 300,
      wait: () => new Promise((resolve) => setImmediate(resolve)),
    },
    ...options.extra,
  };
  const running = runChat(deps);
  return {
    lines,
    asked,
    spoken,
    follows,
    calls,
    marked,
    picked,
    running,
    output: () => output,
    replies: () => calls.filter((call) => call[0] === "reply").map((call) => call[2]),
    async say(text: string, follow = false) {
      woke++;
      wake.push({ kind: "wake", id: woke, ...(follow ? { follow: true as const } : {}) });
      await settled();
      wake.push({ kind: "done", id: woke, answer: earsDone(text), textMs: 900 });
      await settled();
      await new Promise((resolve) => setTimeout(resolve, 5));
      await settled();
    },
    async phone(typed: string) {
      waiting = { id: `00000000000000${String(calls.length).padStart(2, "0")}`, audio: new Uint8Array(0), typed };
      phoneEvents.push({ kind: "phone" });
      await settled();
    },
    async end() {
      lines.close();
      wake.close();
      phoneEvents.close();
      await running;
    },
  };
}

const run = { part: "trains" as const, questions: trains, marks: [], where: "room" as const };

test("in the room, quiz me on trains asks the first question and opens the microphone the way a follow-up does; each answer is marked by the quiz, never his usual chat, then the next is asked", { timeout: 10_000 }, async () => {
  const chat = quizChat();
  await chat.say("Quiz me on trains.");
  assert.deepEqual(chat.picked, ["trains"]);
  assert.deepEqual(chat.spoken, [quizAskSay(run, 0, false)]);
  assert.equal(chat.follows.length, 1, "the follow-up listens for his answer, as after any spoken answer");
  await chat.say("The live departure board, through the hub.", true);
  assert.deepEqual(chat.marked, [`spoken: The live departure board, through the hub. | ${trains[0].ask}`]);
  assert.ok(chat.output().includes(`  (${quizMarkingNote})\n`), chat.output());
  assert.deepEqual(chat.spoken.slice(1), ["Correct. All of it.", quizAskSay(run, 1, false)]);
  assert.equal(chat.follows.length, 2);
  await chat.say("skip", true);
  assert.deepEqual(chat.spoken.slice(3), [quizSkippedSay(trains[1]), quizAskSay(run, 2, false)]);
  assert.equal(chat.marked.length, 1, "a skip isn't sent to be marked");
  await chat.say("Quiz me on patches.", true);
  assert.deepEqual(chat.spoken.at(-1), quizStillSay(run, 2), "a second start mid-quiz carries on with the one asked");
  await chat.say("Stop the quiz.", true);
  assert.equal(chat.spoken.at(-1), quizScoreSay(["right", "skipped"]));
  assert.equal(chat.follows.length, 4, "nothing listens after the score");
  assert.deepEqual(chat.asked, [], "nothing went to his usual chat");
  await chat.say("What time is it, roughly?");
  assert.deepEqual(chat.asked, ["normal: What time is it, roughly?"], "and afterwards questions go to Claude as before");
  await chat.end();
});

test("when Claude can't mark an answer he says so, gives the written answer, and carries on", { timeout: 10_000 }, async () => {
  const chat = quizChat({ marking: (question) => ({ mark: "unmarked", say: quizUnreachableSay(question), why: "Couldn't reach the API" }) });
  await chat.say("Quiz me on trains.");
  await chat.say("No idea.", true);
  assert.deepEqual(chat.spoken.slice(1), [quizUnreachableSay(trains[0]), quizAskSay(run, 1, false)]);
  assert.ok(chat.output().includes("  (not marked: Couldn't reach the API)\n"), chat.output());
  await chat.say("never mind", true);
  assert.equal(chat.spoken.at(-1), quizScoreSay(["unmarked"]));
  await chat.end();
});

test("in a guest chat there's no quiz about his server, and stop the quiz with none going says so", { timeout: 10_000 }, async () => {
  const chat = quizChat();
  await chat.say("Stop the quiz.");
  assert.deepEqual(chat.spoken, [quizNoneSay]);
  chat.lines.push("/guest");
  await settled();
  await chat.say("Quiz me on my server.");
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  assert.deepEqual(chat.picked, []);
  assert.deepEqual(chat.asked, []);
  await chat.end();
});

test("typed, the words go to Claude, since only his voice or the phone starts a quiz", { timeout: 10_000 }, async () => {
  const chat = quizChat();
  chat.lines.push("quiz me on trains");
  await settled();
  assert.deepEqual(chat.picked, []);
  assert.deepEqual(chat.asked, ["normal: quiz me on trains"]);
  await chat.end();
});

test("on the phone the quiz runs on the talk sheet: each question is the reply, his next words are the answer, and the room hears nothing", { timeout: 10_000 }, async () => {
  const chat = quizChat();
  await chat.phone("Quiz me on trains");
  assert.deepEqual(chat.replies(), [quizAskSay(run, 0, true)]);
  assert.ok(String(chat.replies()[0]).endsWith(quizPhoneHint));
  assert.deepEqual(chat.spoken, [], "nothing is said in the room");
  assert.deepEqual(chat.follows, [], "and nothing opens the room's microphone");
  await chat.phone("The departure board");
  assert.deepEqual(chat.marked, [`typed: The departure board | ${trains[0].ask}`]);
  assert.equal(chat.replies()[1], `Correct. All of it. ${quizAskSay(run, 1, true)}`);
  await chat.phone("stop the quiz");
  assert.equal(chat.replies()[2], quizScoreSay(["right"]));
  await chat.phone("what's on today?");
  assert.deepEqual(chat.asked.length, 1, "after the quiz, the phone's questions go to Claude again");
  assert.deepEqual(chat.spoken, []);
  await chat.end();
});

test("on the phone in guest mode there's no quiz", { timeout: 10_000 }, async () => {
  const chat = quizChat({ hubMode: "guest" });
  await chat.phone("Quiz me on my server");
  assert.deepEqual(chat.replies(), [phoneGuestSay]);
  assert.deepEqual(chat.picked, []);
  await chat.end();
});

test("a quiz left unanswered for five minutes ends without a word", { timeout: 10_000 }, async () => {
  let now = new Date("2026-12-19T20:00:00Z").getTime();
  const chat = quizChat({ clock: () => new Date(now) });
  await chat.phone("Quiz me on trains");
  now += openQuestionMs + 1;
  await chat.phone("Caddy");
  assert.deepEqual(chat.marked, [], "the late words aren't marked");
  assert.ok(chat.output().includes(`(${quizScoreSay([])})`), chat.output());
  await chat.end();
});

test("while a phone quiz is open, a tapped answer and a reminder answer go where they always went, and the quiz carries on with his next words", { timeout: 10_000 }, async () => {
  const answered: string[] = [];
  const due: DueReminder = { id: "r1", text: "Take the bins out", at: "2026-12-19T20:00:00.000Z", late: false, urgent: false };
  let waiting: DueReminder[] = [];
  const events = channel<ReminderEvent>();
  const chat = quizChat({
    clock: () => new Date("2026-12-19T20:00:30Z"),
    extra: {
      followUp: undefined,
      phoneWords: true,
      tapAnswers: { strip: createMarkStrip, offer: () => {}, clear: () => {}, own: (text) => text === "Yes please", close: () => {} },
      reminders: { news: { events: events.items, take: () => waiting.splice(0) }, hub: { answer: async (id, answer) => void answered.push(`${answer.kind} ${id}`) } },
    },
  });
  await chat.phone("Quiz me on trains");
  waiting = [due];
  events.push({ kind: "reminders" });
  await settled();
  await chat.phone("done");
  assert.deepEqual(answered, ["done r1"], "the reminder's done went to the hub");
  await chat.phone("Yes please");
  assert.deepEqual(chat.marked, [], "neither was marked as a quiz answer");
  assert.ok(chat.asked.some((one) => one.includes("Yes please")), "the tap went to Claude, as a tap does");
  await chat.phone("The departure board");
  assert.deepEqual(chat.marked, [`typed: The departure board | ${trains[0].ask}`], "the quiz is still open for his own words");
  assert.equal(chat.replies().at(-1), `Correct. All of it. ${quizAskSay(run, 1, true)}`);
  events.close();
  await chat.end();
});
