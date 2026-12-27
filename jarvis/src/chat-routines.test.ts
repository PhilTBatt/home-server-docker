import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { beginLine, endLine } from "./brain-questions.js";
import { notInGuestSay, openQuestionMs, openQuestionOverNote, runChat, type ChatDeps, type NewChat } from "./chat.js";
import type { EarsAnswer, EarsVoice } from "./ears-client.js";
import { driveNotYoursSay, driveTimedSay, type DriveWord } from "./drive-words.js";
import { alarmAskSay, type MorningEvent, type MorningPhase } from "./morning.js";
import type { ModeEvent, ModeState } from "./modes.js";
import type { PageMode } from "./page-mode.js";
import { phoneWordQuestion } from "./phone-words.js";
import type { DueReminder, ReminderEvent } from "./reminders.js";
import { routineNote, type Routine } from "./routines.js";
import { createStartWords, startAskedMs, startWaitsNote, talkedWithinMs, thoughtWithinMs, type StartDue, type StartEvent } from "./routine-starts.js";
import type { SpeechReport } from "./speech-queue.js";
import type { Sent } from "./talk.js";
import type { WakeEvent } from "./wake.js";

const limit = { timeout: 5_000 };
const tick = () => new Promise((resolve) => setImmediate(resolve));
const first = new Date("2026-12-18T08:20:00.000Z");
const due: StartDue = { id: "0a1b2c3d", name: "Heading out", day: "2026-12-18", at: "08:20", held: null };
const heading: Routine = { id: "0a1b2c3d", name: "Heading out", steps: ["I'm off tomorrow", "what's the meaning of life", "I'm working from home today"], next: { day: "2026-12-18", at: "08:20", when: "today" }, skipped: [] };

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

function session(asked: string[], answer: () => string): AgentSession {
  let stopped: string | null = null;
  return {
    async ask(question: string, listener: AnswerListener = {}) {
      asked.push(question.replace(/\n\n\[Time now: [^\]]*\]$/, ""));
      listener.text?.(answer());
      return { text: answer(), firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close: () => void (stopped ??= closedMessage),
  };
}

function speech(order: string[], done: Promise<void>): AnswerSpeech {
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  let said = false;
  void done.then(() => (said = true));
  return { text: (text: string) => void order.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => void (said || order.push("(cut off)")), finish: () => false, done: () => done, report: () => report };
}

function routineChat(options: { routine?: Routine; held?: string | null; refuse?: string; voices?: boolean; pageMode?: boolean; morning?: boolean; answer?: string; speaking?: Promise<void>; follow?: boolean; phone?: string; questions?: ChatDeps["questions"]; more?: Partial<ChatDeps> } = {}) {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const modeEvents = channel<ModeEvent>();
  const starts = channel<StartEvent>();
  const reminders = channel<ReminderEvent>();
  const phone = channel<{ kind: "phone" }>();
  const mornings = channel<MorningEvent>();
  let remind: DueReminder[] = [];
  let routine = options.routine ?? heading;
  let waiting: StartDue | null = null;
  let now = first;
  let output = "";
  let questions = true;
  const asked: string[] = [];
  const order: string[] = [];
  const posts: string[] = [];
  const begun: string[] = [];
  const phoned: string[][] = [];
  const held: string[] = [];
  const fresh = (): NewChat => ({ session: session(asked, () => options.answer ?? "An answer."), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [] });
  const state = { answer: options.answer ?? "An answer." };
  const list = { list: () => [routine], refresh: async () => {} };
  const words = createStartWords("token-1", list, {
    now: () => now,
    ask: async (path, init) => {
      if (init.method === "POST") posts.push(`${path} ${String(init.body)}`);
      return { status: 200, fields: { routines: [routine] } };
    },
  });
  const modes: Partial<ChatDeps> = { modes: { hub: { get: async () => Promise.reject(new Error("unused")), set: async (mode, until, by) => ({ mode, until: until?.toISOString() ?? null, by }), schedule: async () => {} }, events: modeEvents.items } };
  const deps: ChatDeps = {
    lines: lines.items,
    session: session(asked, () => state.answer),
    write: (text) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 1000,
    speak: () => speech(order, options.speaking ?? Promise.resolve()),
    talk: { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 20 }), send: async (): Promise<Sent> => ({ ok: true, heard: { text: "unused", recordedMs: 1, textMs: 1 } }), drop: async () => null },
    wake: wake.items,
    clock: () => now,
    why: true,
    routines: list,
    starts: {
      words,
      news: {
        events: starts.items,
        due: () => waiting,
        waits(one, why) {
          const said = held.at(-1) !== why;
          held.push(why);
          return said && one === waiting;
        },
        async begin(one) {
          begun.push(`${one.id} ${one.day} ${one.at}`);
          if (options.refuse !== undefined) return { refused: options.refuse };
          waiting = null;
          return { routine };
        },
      },
    },
    reminders: { news: { events: reminders.items, take: () => remind.splice(0) }, hub: { answer: async () => {} } },
    officeDays: async (word) => (order.push(`[${word.office ? "in" : "home"} ${word.when}]`), { say: "Got it, a home day." }),
    dayOff: async (word) => (order.push(`[off ${word.when ?? "next"}]`), { say: "Got it, a day off." }),
    newChat: async () => fresh(),
    guest: { open: async () => fresh() },
    ...modes,
    ...(options.questions === undefined ? {} : { questions: options.questions }),
    ...options.more,
    ...(options.follow === true ? { followUp: { seconds: 5, ask: () => void order.push("(listening)"), gapMs: 0 } } : {}),
    ...(options.voices === true ? { voices: { other: "answer" as const } } : {}),
    ...(options.pageMode === true ? { pageMode: { active: () => questions, startIn: () => null, endIn: () => null, stop: () => ({ say: null, listen: false }), close: () => {} } as unknown as PageMode } : {}),
    ...(options.phone === undefined ? {} : { phoneWords: true as const, phone: { askPollMs: 1, news: { events: phone.items, take: () => ({ id: "ph1", typed: options.phone, audio: new Uint8Array() }) }, mode: async () => "normal", voice: null, hear: async () => "", desk: { heard: async () => {}, reply: async (...call: unknown[]) => void phoned.push(["reply", String(call[1])]), failed: async (...call: unknown[]) => void phoned.push(["failed", String(call[1])]), ask: async (_id: string, question: string) => (phoned.push(["ask", question]), 1), answer: async () => "yes", withdraw: async () => {}, voice: async () => {}, voiceDone: async () => {}, noVoice: async () => {} } } as unknown as ChatDeps["phone"] }),
  };
  if (options.morning === true) deps.morning = { news: { events: mornings.items }, hub: { answer: async () => Promise.reject(new Error("unused")) }, loud: async () => {}, sound: async () => {}, train: async () => null, volume: 50 } as unknown as ChatDeps["morning"];
  const running = runChat(deps);
  let id = 0;
  const done = (text: string, voice?: EarsVoice): EarsAnswer => ({ status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 2, reason: "it went quiet", text, textProblem: null, ...(voice === undefined ? {} : { voice }) } });
  return {
    asked, order, posts, begun, held, phoned, state,
    output: () => output,
    later: (ms: number) => void (now = new Date(now.getTime() + ms)),
    set: (next: Routine) => void (routine = next),
    quieten: () => void (questions = false),
    async due(one: Partial<StartDue> = {}) {
      waiting = { ...due, held: options.held ?? null, ...one };
      starts.push({ kind: "routine due" });
      await settled();
    },
    async note(line: string) {
      starts.push({ kind: "routine note", line });
      await settled();
    },
    async say(text: string, by: EarsVoice | boolean = false) {
      const follow = by === true;
      if (follow) await new Promise((resolve) => setTimeout(resolve, 20));
      await settled();
      id++;
      wake.push({ kind: "wake", id, ...(follow ? { follow: true as const } : {}) });
      await settled();
      wake.push({ kind: "done", id, answer: done(text, typeof by === "boolean" ? undefined : by), textMs: 10 });
      await settled();
    },
    async mode(mode: ModeState["mode"]) {
      modeEvents.push({ kind: "mode", state: { mode, until: null } as ModeState });
      await settled();
    },
    async morning(phase: MorningPhase) {
      mornings.push({ kind: "morning", view: { phase, day: "2026-12-18", at: "08:15", speakSlot: null } });
      await settled();
    },
    async remind(text: string) {
      remind.push({ id: "r1", text, at: now.toISOString(), late: false, urgent: false } as unknown as DueReminder);
      reminders.push({ kind: "reminders" });
      await settled();
    },
    async fromPhone() {
      phone.push({ kind: "phone" });
      for (let round = 0; round < 200 && !phoned.some((one) => one[0] === "reply"); round++) await new Promise((resolve) => setTimeout(resolve, 10));
    },
    async end() {
      lines.close();
      await running;
    },
  };
}

test("a routine that's due says which is starting, is marked as started first, then runs each step as if Phil had said its name, and Claude is never asked", limit, async () => {
  const chat = routineChat();
  await chat.due();
  assert.deepEqual(chat.begun, ["0a1b2c3d 2026-12-18 08:20"]);
  assert.deepEqual(chat.order, ["Starting Heading out.", "[off tomorrow]", "Got it, a day off.", "[home today]", "Got it, a home day."]);
  assert.ok(chat.output().includes(`(${routineNote(heading, 2, [2])})`), chat.output());
  assert.deepEqual(chat.asked, []);
  await chat.due();
  assert.equal(chat.begun.length, 1, "said a moment ago, so another that's due waits its turn");
  chat.later(talkedWithinMs + 1);
  await chat.due();
  assert.equal(chat.begun.length, 2);
  await chat.end();
});

test("its steps wait for the starting line to be said", limit, async () => {
  let finish = () => {};
  const chat = routineChat({ speaking: new Promise<void>((resolve) => (finish = resolve)) });
  await chat.due();
  assert.deepEqual(chat.order, ["Starting Heading out."]);
  finish();
  await settled();
  assert.equal(chat.order.length, 5);
  await chat.end();
});

test("it runs without a voice to check, since Phil set it with a login, and a step that asks first still asks", limit, async () => {
  const chat = routineChat({ voices: true, routine: { ...heading, steps: ["turn off the morning alarm"] } });
  await chat.due();
  assert.deepEqual(chat.order, ["Starting Heading out.", alarmAskSay("Saturday")]);
  await chat.end();
});

test("why he spoke is answered, and a routine's start is never something to be said again later", limit, async () => {
  const chat = routineChat({ routine: { ...heading, steps: ["tell me a joke"] } });
  await chat.due();
  await chat.say("why did you say that");
  assert.match(chat.order.at(-1) ?? "", /^I said "Starting Heading out\." because that routine starts itself at 08:20, as you set on your phone\.$/);
  await chat.end();
});

test("bedtime, away and guest mode hold it, so does anything the hub says holds it, and each reason is written once", limit, async () => {
  for (const [mode, why] of [["bedtime", "bedtime"], ["away", "away mode"], ["guest", "guest mode"]] as const) {
    const chat = routineChat();
    await chat.mode(mode);
    chat.order.length = 0;
    await chat.due();
    await chat.due();
    assert.deepEqual([chat.begun, chat.order], [[], []], mode);
    assert.equal(chat.output().split(startWaitsNote(due, why)).length, 2, mode);
    await chat.end();
  }
  for (const mode of ["gaming", "coding"] as const) {
    const chat = routineChat();
    await chat.mode(mode);
    chat.later(talkedWithinMs + 1);
    await chat.due();
    assert.equal(chat.begun.length, 1, mode);
    await chat.end();
  }
  const chat = routineChat({ held: "the morning wake-up" });
  await chat.due();
  assert.deepEqual([chat.begun, chat.held], [[], ["the morning wake-up"]]);
  await chat.due({ held: null });
  assert.equal(chat.begun.length, 1);
  await chat.end();
});

test("it never cuts across a conversation, an open question or page-making mode: it waits, then starts", limit, async () => {
  const talking = routineChat();
  await talking.say("what's the capital of France");
  await talking.due();
  assert.deepEqual([talking.begun, talking.held], [[], ["a conversation"]]);
  talking.later(talkedWithinMs + 1);
  await talking.due();
  assert.equal(talking.begun.length, 1);
  await talking.end();

  const open = routineChat({ answer: "I can add it. Shall I?" });
  await open.say("what about the milk");
  open.later(talkedWithinMs + 1);
  await open.due();
  assert.deepEqual([open.begun, open.held], [[], ["a question that's still open"]]);
  open.later(startAskedMs);
  await open.due();
  assert.equal(open.begun.length, 1);
  await open.end();

  const listening = routineChat({ speaking: new Promise(() => {}) });
  await listening.say("what's the capital of France");
  listening.later(talkedWithinMs + startAskedMs);
  await listening.due();
  assert.deepEqual([listening.begun, listening.held], [[], ["a conversation"]], "still talking");
  void listening.end();

  const making = routineChat({ pageMode: true });
  await making.due();
  assert.deepEqual([making.begun, making.held], [[], ["a question that's still open"]]);
  making.quieten();
  await making.due();
  assert.equal(making.begun.length, 1);
  await making.end();
});

test("a brain question nobody answered the night before doesn't stop the morning's routine, but one asked in the last five minutes holds it", limit, async () => {
  const filed: string[] = [];
  const chat = routineChat({ answer: [beginLine, "question: Which garden centre is Alpha?", "files: people/alpha.md", "kind: gap", "wrong: Alpha is never explained.", endLine].join("\n"), questions: { exists: async () => true, file: async (text) => (filed.push(text), { say: "Filed.", saved: true }), now: () => first } });
  await chat.say("Brain questions.");
  assert.equal(chat.order.at(-1), "Which garden centre is Alpha?");
  chat.later(openQuestionMs - 1);
  await chat.due();
  assert.deepEqual([chat.begun, chat.held], [[], ["a question that's still open"]]);
  chat.later(1);
  await chat.due();
  assert.ok(chat.output().includes(`(${openQuestionOverNote})`), chat.output());
  assert.equal(chat.begun.length, 1, "closing it without a word isn't him talking, so it starts at once");
  assert.deepEqual(filed, []);
  await chat.end();
});

test("nothing starts over the show-off tour, or while he's thinking out loud on his phone until 45 seconds after the last of it", limit, async () => {
  let showing = true;
  const tour = routineChat({ more: { tour: { events: channel<never>().items, start: () => {}, stop: () => {}, running: () => showing, take: () => null } } });
  await tour.due();
  assert.deepEqual([tour.begun, tour.held, tour.order], [[], ["the show-off tour"], []]);
  showing = false;
  await tour.due();
  assert.equal(tour.begun.length, 1);
  await tour.end();

  const pieces = channel<{ kind: "phone" }>();
  const heard: string[] = [];
  const phone = { news: { events: pieces.items, take: () => ({ id: "00000000000000e2", audio: new Uint8Array(4), think: { kind: "piece" } }) }, mode: async () => "normal", voice: null, hear: async () => "I keep thinking about the shed", desk: {} } as unknown as ChatDeps["phone"];
  const thinking = routineChat({ more: { phone, thinking: { desk: { heard: async (_piece, text) => void heard.push(text), unheard: async () => {}, sorted: async () => {} }, sort: async () => ({ problem: "unused", why: "unused" }) } } });
  for (const gap of [0, 25_000]) {
    thinking.later(gap);
    pieces.push({ kind: "phone" });
    await settled();
    await thinking.due();
  }
  thinking.later(thoughtWithinMs);
  await thinking.due();
  assert.deepEqual([heard.length, thinking.begun, thinking.held, thinking.order], [2, [], Array(3).fill("thinking out loud"), []]);
  thinking.later(1);
  await thinking.due();
  assert.equal(thinking.begun.length, 1);
  await thinking.end();
});

test("a routine that starts itself isn't Phil talking: what he missed goes back to when he last spoke, and Claude never hears he said its steps", limit, async () => {
  const more = { missed: { hubTools: true }, aloud: true as const };
  const started = async (itself: boolean) => {
    const chat = routineChat({ more });
    await chat.say("what's the capital of France");
    chat.later(60_000);
    await chat.remind("ring the dentist");
    chat.later(60_000);
    await (itself ? chat.due() : chat.say("Heading out"));
    assert.ok(chat.order.includes("Got it, a day off."));
    chat.later(60_000);
    return chat;
  };
  const missed = await started(true);
  await missed.say("what did I miss?");
  const told = missed.asked.at(-1) ?? "";
  assert.match(told, /He last spoke to you at 08:20, London time\./);
  for (const line of [/ring the dentist/, /08:22: you said "Starting Heading out\."/, /08:22: you said "Got it, a day off\."/]) assert.match(told, line);
  await missed.end();

  const other = await started(true);
  await other.say("how far away is Paris");
  assert.match(other.asked.at(-1) ?? "", /08:22: you said "Got it, a day off\."/);
  assert.doesNotMatch(other.asked.at(-1) ?? "", /Phil said/);
  await other.end();

  const named = await started(false);
  await named.say("what did I miss?");
  assert.match(named.asked.at(-1) ?? "", /He last spoke to you at 08:22, London time\./, "one he starts by its name is him talking");
  await named.end();
});

test("a page a routine puts up is Phil's when he started it by name, and Jarvis's when it started itself, so only the first is counted as him opening it", limit, async () => {
  const showing: Routine = { ...heading, steps: ["show me the server", "show me the server for 5 minutes"] };
  const run = async (itself: boolean) => {
    const pages: string[] = [];
    const chat = routineChat({ routine: showing, more: { pageWords: () => [{ id: "server", title: "The server", say: ["show me the server"], private: false }], wallWords: { page: async (id, _signal, by) => (pages.push(`${id} ${by ?? "words"}`), { say: "It's on the wall." }), back: async () => ({ say: "Back." }) }, voiceMore: { options: () => ({ pages: [{ id: "server", title: "The server", say: ["show me the server"], private: false }], music: false }), actions: { page: async (id, seconds, _signal, by) => (pages.push(`${id} ${seconds} ${by ?? "words"}`), { say: "It's on the wall for 5 minutes." }) } } } });
    await (itself ? chat.due() : chat.say("Heading out"));
    await chat.end();
    return pages;
  };
  assert.deepEqual(await run(false), ["server words", "server 300 words"]);
  assert.deepEqual(await run(true), ["server jarvis", "server 300 jarvis"]);
});

test("while the morning is waking Phil nothing starts and not today isn't about a routine, whatever the hub says, and once he's up both work again", limit, async () => {
  for (const phase of ["early", "brightening", "sound", "speaking", "snoozed"] as const) {
    const chat = routineChat({ morning: true });
    await chat.morning(phase);
    await chat.due();
    assert.deepEqual([chat.begun, chat.held], [[], ["the morning wake-up"]], phase);
    await chat.say("Not today.");
    assert.deepEqual(chat.posts, [], phase);
    await chat.morning("up");
    chat.later(talkedWithinMs + 1);
    await chat.due();
    assert.equal(chat.begun.length, 1, phase);
    await chat.end();
  }
});

test("when the hub says no, nothing starts and the reason is written; the watcher's own notes are written too", limit, async () => {
  const chat = routineChat({ refuse: "It isn't due now" });
  await chat.due();
  assert.equal(chat.begun.length, 1);
  assert.deepEqual(chat.order, []);
  assert.ok(chat.output().includes(`(${startWaitsNote(due, "It isn't due now")})`));
  await chat.note("routines: the hub is answering again");
  assert.ok(chat.output().includes("(routines: the hub is answering again)"));
  await chat.end();
});

const skips = (chat: { posts: string[] }) => chat.posts.filter((post) => post.includes('"skip":true')).length;

test("not today skips the routine that's due today, and do run it puts it back", limit, async () => {
  const chat = routineChat({ follow: true });
  await chat.say("Not today.");
  assert.deepEqual(chat.posts, ['/routines/0a1b2c3d/skip {"day":"2026-12-18","skip":true}']);
  assert.equal(chat.order.at(-1), "Heading out won't start today. Say do run it to put it back.");
  chat.set({ ...heading, next: { day: "2026-12-21", at: "08:20", when: "Monday" }, skipped: [{ day: "2026-12-18", at: "08:20", when: "today" }] });
  await chat.say("Never mind, do run it.");
  assert.equal(chat.posts.at(-1), '/routines/0a1b2c3d/skip {"day":"2026-12-18","skip":false}');
  assert.deepEqual(chat.asked, []);
  await chat.end();
});

test("not today isn't taken when nothing's due today, when he just asked or told Phil something else, or as the answer to anything but the routines", limit, async () => {
  const none = routineChat({ routine: { ...heading, next: { day: "2026-12-21", at: "08:20", when: "Monday" } } });
  await none.say("Not today.");
  assert.deepEqual([skips(none), none.asked.length], [0, 1], "nothing due today");
  await none.end();

  const question = routineChat({ answer: "Shall I add milk to the list?" });
  await question.say("we're out of milk");
  await question.say("Not today.");
  assert.deepEqual([skips(question), question.asked.length], [0, 2], "Claude asked something");
  question.state.answer = "All right.";
  question.later(startAskedMs + 1);
  await question.say("Not today.");
  assert.equal(skips(question), 1, "a question from a while ago isn't open");
  await question.end();

  const answer = routineChat({ follow: true });
  await answer.say("what's the weather like");
  await answer.say("Not today.", true);
  assert.deepEqual([skips(answer), answer.asked.length], [0, 2], "straight after an answer, without his name");
  await answer.end();

  const reminder = routineChat();
  await reminder.remind("ring the dentist");
  reminder.later(startAskedMs + 1);
  await reminder.say("Not today.");
  assert.equal(skips(reminder), 0, "a reminder can still be answered");
  reminder.later(startAskedMs + 1);
  await reminder.say("Not today.");
  assert.equal(skips(reminder), 1, "and once something else has been said, it's the routine's again");
  await reminder.end();

  const asked = routineChat({ follow: true });
  await asked.say("what's my next routine");
  assert.equal(asked.order.filter((one) => one !== "(listening)").at(-1), "Next is Heading out, today at 08:20.");
  await asked.say("Not today.", true);
  assert.deepEqual([skips(asked), asked.asked.length], [1, 0], "an answer to what's next is about the routine");
  await asked.end();
});

test("in guest mode asking about routines is refused and not today goes by, and skipping one by name works whatever was just said", limit, async () => {
  const guest = routineChat();
  await guest.mode("guest");
  await guest.say("what's my next routine");
  assert.equal(guest.order.at(-1), notInGuestSay);
  await guest.say("Not today.");
  assert.deepEqual([guest.posts, guest.asked.at(-1)], [[], "Not today."]);
  await guest.end();
  const named = routineChat({ answer: "Shall I?" });
  await named.say("what about the milk");
  await named.say("Skip heading out today");
  assert.equal(skips(named), 1);
  await named.end();
});

test("from the phone, skipping asks first and then goes to the hub, like his other words there", limit, async () => {
  const chat = routineChat({ phone: "skip heading out today" });
  await chat.fromPhone();
  assert.deepEqual(chat.phoned[0], ["ask", phoneWordQuestion("skip heading out today", "skip a routine that was due to start itself today")]);
  assert.deepEqual([skips(chat), chat.phoned.at(-1)], [1, ["reply", "Heading out won't start today. Say do run it to put it back."]]);
  await chat.end();
});

function driving() {
  const words: string[] = [];
  return { words, more: { drive: async (word: DriveWord) => (words.push(word.kind), { say: `Drive: ${word.kind}.` }) } };
}

test("drive mode's words are his code's in the room, and a routine Phil names can start it, but one that starts itself can only stop it", limit, async () => {
  const steps: Routine = { ...heading, steps: ["drive mode", "stop drive mode"] };
  const { words, more } = driving();
  const chat = routineChat({ routine: steps, more });
  await chat.say("Enter drive mode.");
  await chat.say("Turn the camera off.");
  assert.deepEqual([words.splice(0), chat.order.splice(0), chat.asked], [["on", "camera off"], ["Drive: on.", "Drive: camera off."], []]);
  await chat.say("Heading out");
  assert.deepEqual(words.splice(0), ["on", "off"]);
  chat.later(talkedWithinMs + 1);
  await chat.due();
  assert.deepEqual([words, chat.order.includes(driveTimedSay)], [["off"], true]);
  await chat.end();
});

test("with guests here drive mode isn't started and still stops", limit, async () => {
  const { words, more } = driving();
  const chat = routineChat({ more });
  await chat.mode("guest");
  await chat.say("Drive mode.");
  assert.deepEqual([words, chat.order.at(-1)], [[], notInGuestSay]);
  await chat.say("Stop drive mode.");
  assert.deepEqual([words, chat.order.at(-1), chat.asked], [["off"], "Drive: off.", []]);
  await chat.end();
});

test("a voice that isn't his can stop drive mode and never start it", limit, async () => {
  const { words, more } = driving();
  const chat = routineChat({ voices: true, more });
  await chat.say("Drive mode.", { who: null, owner: false, score: 0.2 });
  await chat.say("Drive mode.");
  assert.deepEqual([words, chat.order.splice(0), chat.asked], [[], [driveNotYoursSay, driveNotYoursSay], []]);
  await chat.say("Stop drive mode.", { who: null, owner: false, score: 0.2 });
  await chat.say("Drive mode.", { who: "Phil", owner: true, score: 0.9 });
  assert.deepEqual([words, chat.order], [["off", "on"], ["Drive: off.", "Drive: on."]]);
  await chat.end();
});

test("from the phone, starting drive mode asks first, and stopping it or the camera happens at once", limit, async () => {
  for (const [said, kind, asks] of [["enter drive mode", "on", true], ["stop drive mode", "off", false], ["turn the camera off", "camera off", false]] as const) {
    const { words, more } = driving();
    const chat = routineChat({ phone: said, more });
    await chat.fromPhone();
    assert.deepEqual([words, chat.phoned.some((one) => one[0] === "ask"), chat.phoned.at(-1), chat.asked], [[kind], asks, ["reply", `Drive: ${kind}.`], []], said);
    if (asks) assert.deepEqual(chat.phoned[0], ["ask", phoneWordQuestion(said, "turn drive mode on and put it on the wall")]);
    await chat.end();
  }
});
