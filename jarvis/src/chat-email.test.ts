import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import type { ToolOutcome } from "./brain-tools.js";
import type { CantDo } from "./cant-do.js";
import { guestHeldSay, notInGuestSay, runChat, type ChatDeps, type NewChat } from "./chat.js";
import type { EarsVoice } from "./ears-client.js";
import { emailAloudWords, emailCantSendSay, emailGoneSay, emailLookingSay, emailNotShownLine, emailNotYoursSay, emailOffSay, emailOnPhoneSay, emailSendWithinMs, saidAtHome, emailWallWords, type EmailReply, type EmailWord } from "./email-words.js";
import { isInstantLine } from "./line-cache.js";
import type { Mode, ModeEvent, ModeHub } from "./modes.js";
import type { PhoneDesk, PhoneEvent, PhoneRequest } from "./phone.js";
import { phraseEmail, phraseEmailOne, phraseEmailTyped, phraseNoYes, phraseUnknown, createPhraseTool, sdkPhraseTool } from "./phrase-tool.js";
import { changesThings, isSetPhrase, wayOf } from "./phrase-ways.js";
import type { StartEvent } from "./routine-starts.js";
import type { DueReminder, ReminderEvent } from "./reminders.js";
import { createSnoozes } from "./snooze.js";
import type { SpeechReport } from "./speech-queue.js";
import type { Sent } from "./talk.js";
import { thatTracker } from "./that.js";
import { createWall, type WallReport } from "./wall.js";
import type { WakeEvent } from "./wake.js";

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

const over = Promise.resolve();
const secret = "zebulonquay";
const fromEmail = `The letting agent says ${secret} on Friday, is that alright?`;
const phil: EarsVoice = { owner: true, who: null, score: 0.8 };
const stranger: EarsVoice = { owner: false, who: "sam", score: 0.2 };
const ask = "Check my email for the letting agent's visit";
const answers: Record<EmailWord["kind"], EmailReply> = {
  important: { say: `One thing in your email. ${fromEmail}`, private: true, note: "email: 1 important, 1 said" },
  question: { say: fromEmail, private: true, note: "email: a question answered" },
  reply: { say: emailOnPhoneSay, wrote: true, note: "email: a reply asked for" },
  send: { say: emailCantSendSay },
};

type Options = { voiced?: string[]; perAnswer?: string[][]; reads?: string[][]; claude?: string; act?: (word: EmailWord) => Promise<EmailReply>; voices?: true; yes?: "yes" | "no"; due?: DueReminder[]; phoneYes?: "yes" | "no"; off?: true; alone?: true; routine?: string; fails?: true; flips?: true };

function emailChat(options: Options = {}) {
  const words: EmailWord[] = [];
  const asked: string[] = [];
  const outcomes: ToolOutcome[] = [];
  const spoken: string[] = [];
  const reports: WallReport[] = [];
  const kept: unknown[] = [];
  const calls: unknown[][] = [];
  const questions: string[] = [];
  const follows: string[] = [];
  const outside: string[] = [];
  const cant: CantDo[] = [];
  let output = "";
  let nowMs = Date.parse("2026-12-15T18:00:00Z");
  const closing = new AbortController();
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const phoneEvents = channel<PhoneEvent>();
  const modeEvents = channel<ModeEvent>();
  const reminderEvents = channel<ReminderEvent>();
  const startEvents = channel<StartEvent>();
  let waiting: PhoneRequest | null = null;
  const noEmail = options.off === true ? ["EMAIL_READER"] : [];
  const tool = createPhraseTool("", (said) => wayOf(said, noEmail), (said) => changesThings(said, noEmail));
  const act: ChatDeps["email"] = async (word) => (words.push(word), options.act === undefined ? answers[word.kind] : await options.act(word));
  let wired = options.off !== true;
  let stopped: string | null = null;
  const session: AgentSession = {
    async ask(question: string, listener: AnswerListener = {}) {
      asked.push(question);
      for (const name of options.reads?.[asked.length - 1] ?? []) listener.tool?.(name, {});
      for (const phrase of options.perAnswer?.[asked.length - 1] ?? []) {
        listener.tool?.(sdkPhraseTool, { phrase });
        const outcome = await tool.run({ phrase });
        outcomes.push(outcome);
        listener.toolDone?.(sdkPhraseTool, !outcome.isError);
      }
      if (options.fails === true) throw new Error("the API is overloaded");
      const text = options.claude ?? "Right away.";
      listener.text?.(text);
      return { text, firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close: () => void (stopped ??= closedMessage),
  };
  const speak = (): AnswerSpeech => {
    const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
    return { text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => void (report.stopped = true), finish: () => false, done: () => over, report: () => report };
  };
  const wall = createWall({ send: async (report) => void reports.push(structuredClone(report)), gapMs: 0, heartbeatMs: 60_000 });
  const snooze = createSnoozes({ signal: closing.signal, now: () => nowMs, wait: (_ms, signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("over")), { once: true })) });
  const desk: PhoneDesk = { next: async () => Promise.reject(new Error("unused")), heard: async () => {}, reply: async (id, text) => void calls.push(["reply", id, text]), failed: async (id, text) => void calls.push(["failed", id, text]), ask: async (_id, question) => void calls.push(["ask", question]), answer: async () => options.phoneYes ?? "yes", withdraw: async () => {}, voice: async () => {}, voiceDone: async () => {}, noVoice: async () => {} };
  const hub: ModeHub = { get: async () => ({ mode: "normal", until: null, by: "start" }), set: async (mode: Mode, until, by) => ({ mode, until: until?.toISOString() ?? null, by }), schedule: async () => {} };
  const guestChat = (): NewChat => ({ session, record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [], web: undefined });
  const routines = options.routine === undefined ? [] : [{ id: "a1", name: "film night", steps: [options.routine] }];
  const deps: ChatDeps = {
    lines: lines.items,
    session,
    write: (text) => void (output += text),
    prompt: () => {},
    questionTimeoutMs: 5000,
    speak,
    wake: wake.items,
    clock: () => new Date(nowMs),
    closing: closing.signal,
    talk: { check: async () => "", start: async () => ({ ok: true, id: 1 }), send: async (): Promise<Sent> => ({ ok: false, why: "unused" }), drop: async () => null },
    followUp: options.alone === true ? undefined : { seconds: 5, ask: () => void follows.push("follow"), gapMs: 0 },
    confirm: async (question) => (questions.push(question), options.yes ?? "yes"),
    outside: { allow: () => {}, block: () => {}, saw: () => void outside.push("saw"), askPageWith: () => {} },
    wall: wall.chat,
    email: wired ? act : undefined,
    setPhrase: (said) => isSetPhrase(said, noEmail),
    ...(options.flips === true ? { newChat: async (): Promise<NewChat> => ({ ...guestChat(), email: (wired = !wired) ? act : undefined }) } : {}),
    record: async (outcome) => void kept.push(["record", outcome]),
    recordSpeech: async (report) => void kept.push(["speech", await report]),
    recent: (said) => void kept.push(["recent", said]),
    faults: { on: () => true, turn: (turn) => void kept.push(["fault", turn]), act: async () => ({ say: "Saved." }), close: () => {} },
    cantDo: { add: async (entry) => void cant.push(entry), all: async () => cant, clear: async () => {} },
    changesTold: (changes) => void kept.push(["changes", changes()]),
    journalStore: { load: async () => [], save: async (journal) => void kept.push(["journal", structuredClone(journal)]) },
    tapAnswers: { strip: () => ({ push: (text: string) => text, end: () => ({ text: "", answers: [] }), reset: () => {} }) as never, offer: (list) => void kept.push(["taps", list]), clear: () => {}, own: () => false, close: () => {} },
    that: { ...thatTracker({ token: "t", url: "http://127.0.0.1:9", now: () => nowMs }), keep: (text) => void kept.push(["that", text]) },
    snooze,
    aloud: true,
    missed: { hubTools: true },
    journal: true,
    why: true,
    sayAgain: true,
    modes: { hub, events: modeEvents.items },
    guest: { open: async () => guestChat() },
    ...(options.due === undefined ? {} : { reminders: { news: { events: reminderEvents.items, take: () => options.due?.splice(0) ?? [] }, hub: { answer: async () => {} } } }),
    ...(options.voices === true ? { voices: { other: "name" as const } } : {}),
    ...(options.routine === undefined ? {} : { routines: { list: () => routines } as unknown as ChatDeps["routines"], starts: { words: { wordIn: () => null, fits: () => false, act: async () => assert.fail("no start word was said") }, news: { events: startEvents.items, due: () => ({ id: "a1", name: "film night", held: null }) as never, waits: () => true, begin: async () => ({ routine: routines[0] }) } } }),
    phraseTool: tool,
    phoneWords: true,
    phone: { mode: async () => "normal", news: { events: phoneEvents.items, take: () => { const taken = waiting; waiting = null; return taken; } }, desk, hear: async () => "", voice: options.voiced === undefined ? null : async (text, _signal, piece) => { options.voiced?.push(text); await piece(new Uint8Array(1)); return 1; }, askPollMs: 0, wait: async () => {} },
  };
  const running = runChat(deps);
  let id = 0;
  return {
    words, asked, outcomes, spoken, reports, kept, calls, questions, follows, outside, cant, snooze,
    output: () => output,
    after: (ms: number) => void (nowMs += ms),
    replies: () => calls.filter((one) => one[0] === "reply").map((one) => one[2]),
    async say(text: string, voice?: EarsVoice) {
      id++;
      wake.push({ kind: "wake", id });
      await settled();
      wake.push({ kind: "done", id, answer: { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3, reason: "quiet", text, textProblem: null, ...(voice === undefined ? {} : { voice }) } }, textMs: 1 });
      await settled();
      await new Promise((resolve) => setTimeout(resolve, 5));
      await settled();
    },
    async type(text: string) {
      lines.push(text);
      await settled();
    },
    async fromPhone(text: string) {
      waiting = { id: "00000000000000a1", audio: new Uint8Array(0), typed: text };
      phoneEvents.push({ kind: "phone" });
      await settled();
    },
    async mode(mode: Mode) {
      modeEvents.push({ kind: "mode", state: { mode, until: null, by: "phone" } });
      await settled();
    },
    async startsItself() {
      startEvents.push({ kind: "routine due" });
      await settled();
    },
    async remind() {
      reminderEvents.push({ kind: "reminders" });
      await settled();
    },
    async end() {
      closing.abort();
      for (const one of [lines, phoneEvents, modeEvents, reminderEvents, startEvents, wake]) one.close();
      await running;
      wall.close();
    },
  };
}

const limit = { timeout: 20_000 };

test("a made-up secret word from an email is said to Phil and shown on his phone, and is in no store, log, wall report, note or request to Claude", limit, async () => {
  const leans = ["Say that again.", "Note that.", "Tell me more.", "Save that to the brain.", "Send that to my phone.", "Tell me that again in 10 minutes.", "Why did you say that?", "What did I miss?", "Did you change anything?", "How could you improve?", "Read me the can't do list."];
  const chat = emailChat({ perAnswer: [[ask]], claude: "I can't do that one.", due: [{ id: "a1", text: "Bins out", at: "2026-12-15T18:00:00Z", late: false, urgent: false }] });
  const saidNow = () => chat.spoken.filter((one) => one.includes(secret)).length;
  await chat.remind();
  await chat.say("When's the letting agent round?");
  assert.deepEqual([chat.words.length, saidNow()], [1, 1], "asked in his own words, through Claude's tool");
  for (const said of leans) await chat.say(said);
  await chat.say(ask);
  await chat.say("And when's that?");
  await chat.say("Anything important in my email?");
  for (const said of leans) await chat.say(said);
  assert.equal(saidNow(), 3, chat.spoken.join("\n"));
  await chat.fromPhone(ask);
  await chat.fromPhone("Anything important in my email?");
  for (const said of leans) await chat.fromPhone(said);
  await chat.type("What have we talked about?");
  await chat.type("/lookup that");
  assert.equal(chat.replies().filter((one) => String(one).includes(secret)).length, 2, JSON.stringify(chat.calls));
  assert.equal(saidNow(), 3, "the phone's answers stay on the phone");
  const places = { claude: chat.asked, tool: chat.outcomes, window: chat.output(), wall: chat.reports, kept: chat.kept, cant: chat.cant, snoozed: [chat.snooze.last(Date.parse("2026-12-15T18:00:00Z")), chat.snooze.waiting()], phoneOther: chat.calls.filter((one) => one[0] !== "reply") };
  await chat.end();
  for (const [place, held] of Object.entries(places)) {
    assert.ok(JSON.stringify(held).length > 2, `${place} was looked at`);
    assert.ok(!JSON.stringify(held).toLowerCase().includes(secret), `${place} holds it`);
    assert.ok(!JSON.stringify(held).includes("is that alright"), `${place} holds some of it`);
  }
  assert.ok(chat.output().includes(`Jarvis: ${emailNotShownLine}\n`), chat.output());
  assert.ok(chat.asked.some((one) => one.includes(emailAloudWords)), "Claude is told only that one was said");
  assert.deepEqual(chat.outside, ["saw"], "and only the reminder counts as someone else's words");
  assert.equal(isInstantLine(fromEmail), false, "his voice for it isn't kept on disk");
});

test("an email turn is kept for a fault report as private, with neither side's words", limit, async () => {
  const chat = emailChat();
  await chat.say("Anything important in my email?");
  const turns = (chat.kept as [string, unknown][]).filter((one) => one[0] === "fault").map((one) => one[1]);
  assert.deepEqual(turns, [{ where: "room", asked: null, said: null, missing: "private" }]);
  await chat.end();
});

test("the same from the phone through Claude's tool: the words are in that answer only", limit, async () => {
  const chat = emailChat({ perAnswer: [[ask], []] });
  await chat.fromPhone("When's the letting agent round?");
  assert.deepEqual(chat.replies(), [`Right away.\n\n${fromEmail}`]);
  assert.deepEqual(chat.outcomes, [{ content: phraseEmail, isError: false }]);
  await chat.fromPhone("And what's the weather?");
  assert.equal(chat.replies().length, 2);
  assert.equal(chat.words.length, 1, "only the once");
  await chat.end();
  const turns = (chat.kept as [string, { missing: string | null; asked: string | null }][]).filter((one) => one[0] === "fault").map((one) => one[1]);
  assert.deepEqual([turns.some((turn) => turn.asked?.includes("letting") === true), turns[0]?.missing, turns.at(-1)?.asked], [false, "private", "And what's the weather?"]);
  for (const held of [chat.asked, chat.outcomes, chat.output(), chat.reports, chat.kept, chat.spoken]) assert.ok(!JSON.stringify(held).toLowerCase().includes(secret));
  const failing = emailChat({ perAnswer: [[ask]], fails: true });
  await failing.fromPhone("When's the letting agent round?");
  assert.deepEqual(failing.calls, [["reply", "00000000000000a1", fromEmail]], "Claude failing afterwards doesn't lose it");
  await failing.end();
});

test("said in the room it's his own code's: he says he'll look, then the answer, with the wall showing only what it's about, and he listens for more", limit, async () => {
  const chat = emailChat();
  await chat.say(ask);
  assert.deepEqual([chat.asked, chat.words, chat.spoken], [[], [{ kind: "question", question: "the letting agent's visit" }], [emailLookingSay, fromEmail]]);
  assert.ok(chat.reports.some((one) => one.heard?.text === emailWallWords), JSON.stringify(chat.reports));
  assert.ok(!JSON.stringify(chat.reports).includes("letting agent"), "not even his question goes on the wall");
  assert.deepEqual(chat.follows, ["follow"]);
  await chat.say("Anything important in my email?");
  assert.deepEqual(chat.spoken.slice(2), [answers.important.say], "that one's quick, so there's nothing said first");
  await chat.end();
});

test("through Claude it's said once his own few words are over, with no second I'll look, and Claude is only told it's said", limit, async () => {
  const chat = emailChat({ perAnswer: [[ask]] });
  await chat.say("When's the letting agent round?");
  assert.deepEqual(chat.spoken, ["Right away.", fromEmail]);
  assert.deepEqual(chat.outcomes, [{ content: phraseEmail, isError: false }]);
  await chat.end();
});

test("two email questions in one answer: the second is refused, so none is lost without a word", limit, async () => {
  const chat = emailChat({ perAnswer: [[ask, "anything important in my email"]] });
  await chat.say("Is there owt from the letting agent, and does anything else matter?");
  assert.deepEqual(chat.outcomes.map((one) => one.content), [phraseEmail, phraseEmailOne]);
  assert.deepEqual(chat.words.map((one) => one.kind), ["question"]);
  await chat.end();
});

test("typed in his window nothing from an email is asked for: Claude is told to send him to the room or the phone", limit, async () => {
  const chat = emailChat({ perAnswer: [[ask]] });
  await chat.type("When's the letting agent round?");
  assert.deepEqual([chat.outcomes, chat.words], [[{ content: phraseEmailTyped, isError: true, refused: true }], []]);
  await chat.end();
});

test("after someone else's words in the same answer, a question or a reply asks Phil first, and what matters doesn't", limit, async () => {
  for (const phrase of [ask, "reply to the letting agent saying yes"]) {
    const no = emailChat({ perAnswer: [[phrase]], reads: [["mcp__web__look_up"]], yes: "no" });
    await no.say("Sort that out for me.");
    assert.deepEqual([no.questions.length, no.outcomes, no.words], [1, [{ content: phraseNoYes, isError: true, refused: true }], []], phrase);
    await no.end();
  }
  const free = emailChat({ perAnswer: [["anything important in my email"]], reads: [["mcp__web__look_up"]], yes: "no" });
  await free.say("Look that up, and does anything I've been sent matter?");
  assert.deepEqual([free.questions, free.words], [[], [{ kind: "important" }]]);
  await free.end();
});

test("straight after an answer from his email, what leans on it gets one plain line from the room and the phone, until something else is said", limit, async () => {
  const bins: DueReminder = { id: "a1", text: "Bins out", at: "2026-12-15T18:00:00Z", late: false, urgent: false };
  const chat = emailChat({ due: [bins] });
  await chat.say(ask);
  for (const said of ["Say that again.", "Note that.", "Send that to my phone.", "Put that on the wall.", "Tell me that again in 10 minutes."]) {
    await chat.say(said);
    assert.equal(chat.spoken.at(-1), emailGoneSay, said);
  }
  await chat.fromPhone("Save that to the brain.");
  assert.deepEqual(chat.replies(), [emailGoneSay]);
  assert.equal(chat.asked.length, 0);
  await chat.remind();
  await chat.say("Say that again.");
  assert.ok(chat.spoken.at(-1)?.includes("Bins out") === true, chat.spoken.join());
  await chat.say("Tell me more.");
  assert.equal(chat.asked.length, 1, "and then it's Claude's again");
  await chat.end();
  const claudes = emailChat();
  await claudes.say(ask);
  await claudes.say("Is it windy out?");
  await claudes.say("Say that again.");
  assert.equal(claudes.spoken.at(-1), "Right away.", "Claude's answer is the last thing said now");
  await claudes.end();
  const phone = emailChat({ alone: true });
  await phone.say(ask);
  await phone.fromPhone("What did you change?");
  await phone.fromPhone("Say that again.");
  assert.equal(phone.replies().length, 2);
  assert.ok(!JSON.stringify(phone.calls).includes(secret), "something said on the phone since doesn't bring the room's line back");
  await phone.end();
  const why = emailChat({ due: [bins] });
  await why.remind();
  await why.say(ask);
  await why.say("Why did you say that?");
  assert.deepEqual([why.asked.length, why.spoken.at(-1)], [1, "Right away."], "not why he said the reminder before it");
  await why.end();
});

test("a reply is written, never sent: send it says so just after one, and is Claude's any other time", limit, async () => {
  const chat = emailChat();
  await chat.say("Send it.");
  assert.deepEqual([chat.asked.length, chat.words], [1, []]);
  await chat.say("Reply to the letting agent saying Thursday's fine.");
  assert.deepEqual(chat.words, [{ kind: "reply", who: "the letting agent", want: "Thursday's fine" }]);
  assert.deepEqual(chat.spoken.slice(-2), [emailLookingSay, emailOnPhoneSay]);
  await chat.say("Yes, send it.");
  assert.equal(chat.spoken.at(-1), emailCantSendSay);
  await chat.fromPhone("Send the email.");
  assert.equal(chat.replies().at(-1), emailCantSendSay);
  assert.equal(chat.asked.length, 1);
  chat.after(emailSendWithinMs + 1);
  await chat.say("Send it.");
  assert.equal(chat.asked.length, 2);
  await chat.say("Send my reply.");
  assert.equal(chat.spoken.at(-1), emailCantSendSay, "named, it's caught any time");
  await chat.end();
  const tool = emailChat({ perAnswer: [["send the email"]] });
  await tool.say("Fire that off for me.");
  assert.deepEqual([tool.outcomes, tool.words], [[{ content: phraseUnknown, isError: true }], []], "and there's no phrase that sends");
  await tool.end();
});

test("guest mode, a voice that isn't his and one that couldn't be judged are refused before anything's asked", limit, async () => {
  const voices = emailChat({ voices: true });
  await voices.say(ask, stranger);
  await voices.say("Anything important in my email?");
  assert.deepEqual([voices.words, voices.spoken], [[], [emailNotYoursSay, emailNotYoursSay]]);
  await voices.say(ask, phil);
  assert.equal(voices.words.length, 1);
  await voices.end();
  const guest = emailChat();
  await guest.mode("guest");
  await guest.say(ask);
  assert.deepEqual(guest.words, []);
  assert.ok([notInGuestSay, guestHeldSay].includes(guest.spoken.at(-1) ?? ""), guest.spoken.join());
  await guest.end();
});

test("on the phone he's asked first like any other word his code catches, and a no asks nothing", limit, async () => {
  const no = emailChat({ phoneYes: "no" });
  await no.fromPhone(ask);
  assert.deepEqual([no.words, no.calls[0]], [[], ["ask", `Heard "${ask}": look in your email for that?`]]);
  await no.end();
  const yes = emailChat();
  await yes.fromPhone(ask);
  assert.deepEqual([yes.words.length, yes.replies(), yes.spoken], [1, [fromEmail], []]);
  await yes.end();
});

test("a routine that starts itself never reads his email out, and one he asks for by name does", limit, async () => {
  const chat = emailChat({ routine: "Anything important in my email?" });
  await chat.startsItself();
  assert.ok(chat.spoken.length > 0 && chat.output().includes("1 step"), chat.output());
  assert.deepEqual([chat.words, chat.asked], [[], []], "a room it speaks to by itself could have anyone in it");
  chat.after(5 * 60_000);
  await chat.say("Film night.");
  assert.deepEqual(chat.words, [{ kind: "important" }]);
  await chat.end();
});

test("a plain line, like the switch being off, is his own: it's shown, and can be said again", limit, async () => {
  const chat = emailChat({ act: async () => ({ say: emailOffSay }) });
  await chat.say("Anything important in my email?");
  assert.ok(chat.output().includes(`Jarvis: ${emailOffSay}`));
  await chat.say("Say that again.");
  assert.deepEqual(chat.spoken, [emailOffSay, emailOffSay]);
  await chat.end();
});

test("with the hub's email reader off, or without the hub's tools, it's all Claude's, as before: heard, on the phone, and through his phrase tool, which knows none of them", limit, async () => {
  const said = ["Anything important in my email?", ask, "Reply to the letting agent saying yes", "Send the email", "This, check my email."];
  const chat = emailChat({ off: true, perAnswer: [["check my email for the letting agent's visit", "reply to the letting agent saying yes"]] });
  for (const one of said) await chat.say(one);
  assert.equal(chat.asked.length, said.length);
  assert.ok(chat.asked[4].includes("This, check my email."), "nothing's taken off the front of it");
  assert.ok(chat.reports.some((one) => one.heard?.text === "Anything important in my email?"));
  assert.deepEqual(chat.outcomes, [{ content: phraseUnknown, isError: true }, { content: phraseUnknown, isError: true }]);
  await chat.end();
  const phone = emailChat({ off: true });
  await phone.fromPhone("Anything important in my email?");
  assert.deepEqual([phone.asked.length, phone.calls.map((one) => one[0]), phone.words, chat.words], [1, ["reply"], [], []], "and on the phone he isn't asked first");
  await phone.end();
});

test("the switch going on or off at the hub counts from his next new chat, with no restart", limit, async () => {
  const chat = emailChat({ off: true, flips: true });
  const told = [];
  for (let round = 0; round < 3; round++) {
    const before = chat.asked.length;
    await chat.say("Anything important in my email?");
    told.push([chat.words.length, chat.asked.length - before]);
    await chat.type("new");
  }
  assert.deepEqual(told, [[0, 1], [1, 0], [1, 1]]);
  await chat.end();
});

test("an answer from an email is marked to be said by the voice on the server, wherever it's asked, and never by an online one", () => {
  const chat = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
  assert.deepEqual(saidAtHome, { home: true });
  assert.ok(chat.includes("...(reply.private === true ? saidAtHome : {})"));
  assert.ok(chat.includes("await onPhoneWord(deps, state, { ...phone, desk, voice }, id, next,"), "Claude's own way in goes through the same door");
});

test("asked for two things at once on the phone, it says both: Claude's words, then the email's", limit, async () => {
  const voiced: string[] = [];
  const chat = emailChat({ perAnswer: [[ask]], claude: "It's dry until six.", voiced });
  await chat.fromPhone("What's the weather, and when's the letting agent round?");
  await chat.end();
  assert.deepEqual([voiced, chat.replies()], [[`It's dry until six.\n\n${fromEmail}`], [`It's dry until six.\n\n${fromEmail}`]]);
});
