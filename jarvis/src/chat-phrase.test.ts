import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import { workAnswers, workAskSay } from "./day-off.js";
import { pagePutUp } from "./code-words.js";
import type { AnswerSpeech } from "./answer-speech.js";
import type { ToolOutcome } from "./brain-tools.js";
import { modesOffSay } from "./modes.js";
import { alarmAnswers, alarmAskSay, type MorningAnswer, type MorningEvent } from "./morning.js";
import { notInGuestSay, runChat, type ChatDeps } from "./chat.js";
import type { EarsVoice } from "./ears-client.js";
import { listWordIn } from "./lists.js";
import { pageModeStartIn, type PageMode } from "./page-mode.js";
import { phoneAwaySay, phoneFindSay } from "./phone-words.js";
import type { PhoneDesk, PhoneEvent, PhoneRequest } from "./phone.js";
import { createPhraseTool, phraseAfter, phraseDone, phraseHisOnly, phraseNotNow, phraseNoYes, phraseOwnTool, phraseRoomOnly, phraseToolName, phraseUndoYours, phraseUnknown, sdkPhraseTool, type PhraseTool } from "./phrase-tool.js";
import { changesThings, wayOf } from "./phrase-ways.js";
import { noShowSay } from "./pin-words.js";
import type { DueReminder, ReminderEvent } from "./reminders.js";
import { researchWordIn } from "./research-words.js";
import { canSeeWords, cantSeeSay } from "./screen.js";
import type { SpeechReport } from "./speech-queue.js";
import type { Mode, ModeHub } from "./modes.js";
import { startWordIn, type StartWord } from "./routine-starts.js";
import type { Sent } from "./talk.js";
import { createMarkStrip, reminderAnswers, type TapAnswers } from "./tap-answers.js";
import { thatWordIn } from "./that.js";
import { noVolumes } from "./volumes.js";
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

const now = new Date("2026-12-15T18:00:00Z");
const over = Promise.resolve();
const noPatchSay = "There's no patch to teach yet.";
const phil: EarsVoice = { owner: true, who: null, score: 0.8 };
const stranger: EarsVoice = { owner: false, who: "sam", score: 0.2 };

type Options = { tour?: true; phrases: string[]; waking?: boolean; perAnswer?: string[][]; due?: DueReminder[]; reads?: string[][]; shows?: boolean; yes?: string | null; voices?: boolean; modesOff?: boolean; tool?: boolean; claudeChanged?: boolean; phoneAnswer?: "yes" | "no"; research?: string; taps?: [string, string | undefined][]; extra?: Partial<ChatDeps> };

function phraseChat(options: Options) {
  const did: string[] = [];
  const asked: string[] = [];
  const outcomes: ToolOutcome[] = [];
  const spoken: string[] = [];
  const atHome: string[] = [];
  const questions: string[] = [];
  const outside: string[] = [];
  const follows: string[] = [];
  const stops: string[] = [];
  let output = "";
  const told = new Set<string>();
  const news = Array.from({ length: 4 }, (_, n) => ({ day: "2026-12-16", needs: null, text: `I can do ${n + 1}.` }));
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const phoneEvents = channel<PhoneEvent>();
  const reminderEvents = channel<ReminderEvent>();
  const morningEvents = channel<MorningEvent>();
  const calls: unknown[][] = [];
  let waiting: PhoneRequest | null = null;
  const tool: PhraseTool = createPhraseTool("", wayOf, changesThings);
  let stopped: string | null = null;
  const session: AgentSession = {
    async ask(question: string, listener: AnswerListener = {}) {
      asked.push(question);
      listener.text?.("Right. ");
      if (options.claudeChanged === true && asked.length === 1) listener.tool?.("mcp__hub__set_reminder", { text: "Bins" });
      else {
        for (const name of options.reads?.[asked.length - 1] ?? []) listener.tool?.(name, {});
        for (const phrase of options.perAnswer?.[asked.length - 1] ?? options.phrases) {
          listener.tool?.(sdkPhraseTool, { phrase });
          const outcome = await tool.run({ phrase });
          outcomes.push(outcome);
          listener.toolDone?.(sdkPhraseTool, !outcome.isError);
        }
      }
      listener.text?.("There you are.");
      return { text: "Right. There you are.", firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close: () => void (stopped ??= closedMessage),
  };
  const speak = (_after?: Promise<void>, _caption?: unknown, as?: "answer" | "home"): AnswerSpeech => {
    const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
    return { text: (text: string) => { spoken.push(text); if (as === "home") atHome.push(text); }, gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => void ((report.stopped = true), stops.push("stop")), finish: () => false, done: () => over, report: () => report };
  };
  const hub: ModeHub = { get: async () => Promise.reject(new Error("unused")), set: async (mode: Mode, until: Date | null, by: string) => (did.push(`mode ${mode} ${until?.toISOString() ?? "open"} ${by}`), { mode, until: until?.toISOString() ?? null, by }), schedule: async () => {} };
  const desk: PhoneDesk = { next: async () => Promise.reject(new Error("unused")), heard: async () => {}, reply: async (id, text) => void calls.push(["reply", id, text]), failed: async (id, text) => void calls.push(["failed", id, text]), ask: async (_id, question) => void calls.push(["ask", question]), answer: async () => options.phoneAnswer ?? "yes", withdraw: async () => {}, voice: async () => {}, voiceDone: async () => {}, noVoice: async () => {} };
  const pageMode = { active: () => false, startIn: pageModeStartIn, start: async (topic: string | null) => (did.push(`page mode ${topic ?? "open"}`), { say: "Page-making mode.", listen: false }), close: () => {} } as unknown as PageMode;
  const deps: ChatDeps = {
    lines: lines.items,
    session,
    write: (text) => void (output += text),
    prompt: () => {},
    questionTimeoutMs: 5000,
    speak,
    wake: wake.items,
    clock: () => now,
    talk: { check: async () => "", start: async () => ({ ok: true, id: 1 }), send: async (): Promise<Sent> => ({ ok: false, why: "unused" }), drop: async () => null },
    followUp: { seconds: 5, ask: () => void follows.push("follow"), gapMs: 0 },
    confirm: async (question) => (questions.push(question), options.yes === undefined ? "yes" : options.yes),
    outside: { allow: () => {}, block: () => {}, saw: () => void outside.push("saw"), askPageWith: () => {} },
    codeWords: { note: async (text: string) => (did.push(`note ${text}`), { say: "Noted." }), phone: async () => (did.push("rang"), { say: "Your phone's ringing for 30 seconds.", rang: true as const, ringSeconds: 30 }), found: async () => (did.push("found"), { say: "Stopped.", stopped: true }), trains: async () => (did.push("trains"), { say: "The 18:12 is on time." }), server: async () => (did.push("server"), { say: "All well.", note: "a note for the window" }), explain: async () => ({ say: "unused" }) } as unknown as ChatDeps["codeWords"],
    pageWords: () => [...(options.tour === true ? [{ id: "showoff", title: "Show off", say: ["show off"], private: false }] : []), { id: "weather", title: "The weather", say: ["show me the weather"], private: false }, { id: "built", title: "The page Jarvis made", say: ["show me the page you made"], private: false }, { id: "kepta", title: "Tomorrow", say: ["show me the tomorrow page"], private: false }],
    wallWords: { page: async (id) => (did.push(`page ${id}`), { say: "It's on the wall.", ...(options.tour === true ? { did: pagePutUp(id) } : {}) }), back: async () => (did.push("back"), { say: "Back." }), forget: async (id) => (did.push(`forget ${id}`), { say: "Forgotten." }), ...(options.shows === true ? { show: async () => ({ say: "Going." }), control: async () => "no show" as const } : {}) },
    that: { wordIn: thatWordIn, keep: () => {}, forget: () => {}, act: async (word: string) => (did.push(`that ${word}`), { say: "Saved." }) } as unknown as ChatDeps["that"],
    officeDays: async (word) => (did.push(`office ${word.office} ${word.when}`), { say: "Got it." }),
    dayOff: async (word) => (did.push(`day off ${word.off} ${word.when}`), { say: "Enjoy it." }),
    tvs: async (word) => (did.push(`tv ${word.kind}`), { say: "Done." }),
    volumes: { usual: 50, store: { load: async () => noVolumes, save: async () => void did.push("volumes saved") }, set: async (level) => void (level !== 50 && did.push(`level ${level}`)) },
    lists: { wordIn: listWordIn, act: async (word) => (did.push(`list ${word.kind}`), { say: "On the shopping list: milk." }) },
    lockdown: async (word) => (did.push(`lockdown ${word}`), { say: "Locked down." }),
    routines: { list: () => [{ id: "a1", name: "film night", steps: ["projector on"] }] } as unknown as ChatDeps["routines"],
    starts: { words: { wordIn: (said: string) => startWordIn(said, [{ id: "a1", name: "film night", steps: ["projector on"] }]), fits: () => true, act: async (word: StartWord) => (did.push(`start ${word.kind}`), { say: "Okay, film night won't start today." }) }, news: { events: channel<never>().items, due: () => null, waits: () => false, begin: async () => assert.fail("a routine started") } },
    guest: { open: async () => assert.fail("guest mode started") },
    ...(options.modesOff === true ? {} : { modes: { hub, events: channel<never>().items }, when: async () => new Date("2026-12-16T18:00:00Z") }),
    voiceMore: { options: () => ({ pages: deps.pageWords?.() ?? null, music: true }), actions: { page: async (id, seconds) => (did.push(`page ${id} for ${seconds}`), { say: "It's up." }), music: async (what) => (did.push(`music ${what}`), { say: "Paused." }) } },
    whatsNew: { things: news, unseen: () => news.filter((one) => !told.has(one.text)), markSeen: async (said) => said.forEach((one) => told.add(one.text)) },
    ...(options.tour === true ? { tour: { events: channel<never>().items, start: () => void did.push("tour on"), stop: () => {}, running: () => false, take: () => null } } : {}),
    journal: true,
    why: true,
    sayAgain: true,
    ...(options.due === undefined ? {} : { aloud: true as const, reminders: { news: { events: reminderEvents.items, take: () => options.due?.splice(0) ?? [] }, hub: { answer: async () => {} } } }),
    ...(options.research === undefined ? {} : { research: { wordIn: researchWordIn, act: async () => (did.push("findings"), { say: options.research ?? "" }) } }),
    pageMode,
    ...(options.taps === undefined ? {} : { tapAnswers: { strip: createMarkStrip, offer: (list, _from, _onWall, said) => void options.taps?.push([list.join(" | "), said]), clear: () => {}, own: () => true, close: () => {} } satisfies TapAnswers }),
    ...(options.waking === undefined ? {} : { morning: { news: { events: morningEvents.items }, hub: { answer: async (kind: MorningAnswer) => (did.push(`morning ${kind}`), { phase: kind === "up" ? ("up" as const) : ("snoozed" as const), day: "2026-12-16", at: "06:45", speakSlot: null }) }, loud: async () => {}, sound: async () => {}, train: async () => null, volume: 80 } }),
    teach: { latest: async () => (did.push("latest patch"), { say: noPatchSay }), file: async () => ({ ok: true }) } as unknown as ChatDeps["teach"],
    ...(options.voices === true ? { voices: { other: "name" as const } } : {}),
    ...(options.tool === false ? {} : { phraseTool: tool }),
    phoneWords: true,
    phone: { mode: async () => "normal", news: { events: phoneEvents.items, take: () => { const taken = waiting; waiting = null; return taken; } }, desk, hear: async () => "", voice: null, askPollMs: 0, wait: async () => {} },
    ...options.extra,
  };
  const running = runChat(deps);
  let id = 0;
  return {
    did, asked, outcomes, spoken, atHome, questions, outside, follows, stops, calls, tool,
    output: () => output,
    content: () => outcomes.map((one) => one.content),
    async say(text: string, voice?: EarsVoice) {
      id++;
      wake.push({ kind: "wake", id });
      await settled();
      wake.push({ kind: "done", id, answer: { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3, reason: "quiet", text, textProblem: null, ...(voice === undefined ? {} : { voice }) } }, textMs: 1 });
      await settled();
    },
    async wakeUp() {
      morningEvents.push({ kind: "morning", view: { phase: "speaking", day: "2026-12-16", at: "06:45", speakSlot: 0 } });
      await settled();
    },
    async remind() {
      reminderEvents.push({ kind: "reminders" });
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
    async end() {
      reminderEvents.close();
      lines.close();
      phoneEvents.close();
      await running;
    },
  };
}

const limit = { timeout: 5_000 };

test("asked in words his code doesn't know, the phrase Claude picks runs through his own code, and Claude says what it did", limit, async () => {
  const chat = phraseChat({ phrases: ["gaming mode for the next hour"] });
  await chat.say("I'm playing games for an hour so leave me be.");
  assert.equal(chat.asked.length, 1);
  assert.deepEqual(chat.did, ["mode gaming 2026-12-15T19:00:00.000Z voice"]);
  assert.match(chat.content()[0], /^His own code answered: "Gaming mode\. I'll only speak when you ask\. Back to normal today at 19:00\."/);
  assert.deepEqual(chat.spoken, ["Right. ", "There you are."], "only Claude's words are said");
  assert.deepEqual(chat.stops, [], "running it never cuts off Claude's own answer");
  assert.ok(chat.output().includes("(doing: gaming mode for the next hour)"), chat.output());
  assert.ok(!chat.output().includes("Jarvis: Gaming mode"), chat.output());
  assert.deepEqual(chat.questions, []);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(chat.follows, ["follow"], "and the follow-up still opens");
  await chat.end();
});

test("the things that just happen: the phone, notes in his words, pages, TVs, volumes, trains, office days, music, the server and the screen", limit, async () => {
  for (const [phrase, did] of [
    ["find my phone", ["rang"]],
    ["note this the boiler code is on the fridge", ["note the boiler code is on the fridge"]],
    ["show me the weather", ["page weather"]],
    ["show me the weather for 30 seconds", ["page weather for 30"]],
    ["back", ["back"]],
    ["train times", ["trains"]],
    ["I'm working from home tomorrow", ["office false tomorrow"]],
    ["cancel my day off tomorrow", ["day off false tomorrow"]],
    ["pause the music", ["music pause"]],
    ["server check", ["server"]],
    ["what's on the shopping list?", ["list read"]],
    ["quieter", ["volumes saved", "level 40"]],
  ] as const) {
    const chat = phraseChat({ phrases: [phrase] });
    await chat.say("Jot down that the boiler code's on the fridge, or something like it.");
    assert.deepEqual(chat.did, did, phrase);
    assert.equal(chat.outcomes[0].isError, false, `${phrase}: ${chat.content()[0]}`);
    assert.deepEqual(chat.questions, [], phrase);
    await chat.end();
  }
});

test("the screen setting changed through it counts from the next answer", limit, async () => {
  const chat = phraseChat({ phrases: [canSeeWords[0]] });
  await chat.say("I'm sat in front of the telly now.");
  await chat.say("And what's on tonight?");
  assert.ok(!chat.asked[0].includes("he can see the screen") && chat.asked[1].includes("he can see the screen"), chat.asked.join("\n---\n"));
  await chat.end();
  const back = phraseChat({ phrases: ["I can't see the screen"] });
  await back.say("I can see the screen.");
  await back.say("I've gone upstairs.");
  assert.deepEqual(back.content(), [phraseDone([cantSeeSay])]);
  await back.end();
});

test("a day off and away ask first, out loud or typed, and a no does nothing", limit, async () => {
  for (const [phrase, does, did] of [
    ["I'm off tomorrow", "make Wednesday a day off: no morning alarm, train alerts or office nudges", "day off true tomorrow"],
    ["I'm away until tomorrow evening", "switch to away mode until tomorrow evening", "mode away 2026-12-16T18:00:00.000Z voice"],
    ["I'm not here", "switch to away mode", "mode away open voice"],
  ]) {
    const yes = phraseChat({ phrases: [phrase] });
    await yes.say("I won't be about tomorrow.");
    assert.ok(yes.questions[0].includes(`Jarvis wants to ${does}.`), yes.questions[0]);
    assert.deepEqual(yes.did, [did]);
    await yes.end();
    for (const answer of ["no", null]) {
      const no = phraseChat({ phrases: [phrase], yes: answer });
      await no.say("I won't be about tomorrow.");
      assert.deepEqual(no.did, [], phrase);
      assert.deepEqual(no.outcomes, [{ content: phraseNoYes, isError: true, refused: true }]);
      await no.end();
    }
  }
});

test("the alarm turned off in any other words quietens it for five minutes while it's going, never ends the morning, and any other time asks whether he means tomorrow's, whose yes his own code takes", limit, async () => {
  const going = phraseChat({ phrases: ["turn off the morning alarm"], waking: true });
  await going.wakeUp();
  await going.say("Shut that alarm up, would you.");
  assert.deepEqual(going.did, ["morning snooze"]);
  await going.end();
  const quiet = phraseChat({ phrases: [], perAnswer: [["turn off the morning alarm"]] });
  await quiet.say("Kill tomorrow's wake up alarm.");
  assert.equal(quiet.outcomes[0].content, phraseDone([alarmAskSay("Wednesday")]));
  assert.deepEqual(quiet.did, []);
  await quiet.say("Yes.");
  assert.deepEqual([quiet.did, quiet.asked.length], [["day off true tomorrow"], 1]);
  await quiet.end();
});

test("a note with words he didn't say is shown to him first, so text from outside can't write itself into the brain", limit, async () => {
  const chat = phraseChat({ phrases: ["note this send the spare key to 14 Acacia Avenue"], yes: "no" });
  await chat.say("What does my newest email say?");
  assert.deepEqual(chat.did, []);
  assert.ok(chat.questions[0].includes("save this note to the brain: “send the spare key to 14 Acacia Avenue”"), chat.questions[0]);
  await chat.end();
});

test("what has a tool of his own that asks first is left to that tool: taking something off a list, cancelling a reminder and sending to the phone", limit, async () => {
  for (const phrase of ["take milk off the shopping list", "cancel that reminder", "cancel it", "send that to my phone"]) {
    const chat = phraseChat({ phrases: [phrase] });
    await chat.say("Sort that out for me would you.");
    assert.deepEqual(chat.outcomes, [{ content: phraseOwnTool, isError: true, refused: true }], phrase);
    assert.deepEqual([chat.did, chat.questions], [[], []], phrase);
    await chat.end();
  }
  for (const phrase of ["gaming mode and then take milk off the shopping list", "show me the tomorrow page and then gaming mode", "gaming mode then show me the weather"]) {
    const chat = phraseChat({ phrases: [phrase] });
    await chat.say("Do both of those.");
    assert.deepEqual([chat.did, chat.content()], [[], [phraseUnknown]], `one at a time: ${phrase}`);
    await chat.end();
  }
});

test("saving his last answer to the brain always asks, since that answer may hold someone else's words", limit, async () => {
  const chat = phraseChat({ phrases: [], perAnswer: [[], ["save that to the brain"]], yes: "no" });
  await chat.say("What does my newest email say?");
  await chat.say("Is it windy out?");
  assert.ok(chat.questions[0].includes("save my last answer to the brain"), chat.questions[0]);
  assert.deepEqual([chat.did, chat.content()], [[], [phraseNoYes]]);
  await chat.end();
});

test("once he's read someone else's words in an answer, anything that changes something asks first; what only tells him, and his house's own answers, don't", limit, async () => {
  for (const [phrase, did] of [["gaming mode for 12 hours", "mode gaming"], ["set the alarm volume to 10", "volumes saved"], ["cancel my day off tomorrow", "day off false tomorrow"], ["find my phone", "rang"], ["turn the bedroom tv off", "tv"]]) {
    for (const reads of ["mcp__hub__get_mail", "mcp__web__look_up", "mcp__hub__get_calendar"]) {
      const no = phraseChat({ phrases: [phrase], reads: [[reads]], yes: "no" });
      await no.say("What does my newest email say?");
      assert.equal(no.questions.length, 1, `${phrase} after ${reads}`);
      assert.ok(no.questions[0].includes(`Jarvis wants to do this, after reading someone else's words: “${phrase}”.`), no.questions[0]);
      assert.deepEqual([no.did, no.content()], [[], [phraseNoYes]], phrase);
      await no.end();
    }
    const yes = phraseChat({ phrases: [phrase], reads: [["mcp__hub__get_mail"]] });
    await yes.say("Read me that email, then do what I said.");
    assert.ok(yes.did.some((one) => one.startsWith(did)), `${phrase}: ${yes.did.join()}`);
    await yes.end();
    const house = phraseChat({ phrases: [phrase], reads: [["mcp__hub__get_status", "ToolSearch", "Read"]] });
    await house.say("Is the server alright? And do that.");
    assert.deepEqual(house.questions, [], phrase);
    await house.end();
    const after = phraseChat({ phrases: [], perAnswer: [[], [phrase]], reads: [["mcp__hub__get_mail"]] });
    await after.say("What does my newest email say?");
    await after.say("Now do that.");
    assert.deepEqual(after.questions, [], `${phrase}: only for the answer that read it`);
    await after.end();
  }
  for (const phrase of ["train times", "show me the weather", "back", "pause the music"]) {
    const free = phraseChat({ phrases: [phrase], reads: [["mcp__hub__get_mail"]] });
    await free.say("Anything in my email? And do that.");
    assert.deepEqual([free.questions, free.outcomes[0].isError], [[], false], phrase);
    await free.end();
  }
});

test("a list read through it is someone else's words too, so what changes something after it asks", limit, async () => {
  const chat = phraseChat({ phrases: ["what's on the shopping list?", "gaming mode"], yes: "no" });
  await chat.say("What do I need, and leave me be.");
  assert.equal(chat.questions.length, 1);
  assert.deepEqual(chat.did, ["list read"]);
  await chat.end();
});

test("from the phone, what his code won't do from there it won't do for Claude either, with the same reason", limit, async () => {
  const chat = phraseChat({ phrases: ["find my phone"] });
  await chat.fromPhone("where's my phone gone");
  assert.deepEqual([chat.did, chat.content()], [[], [phoneFindSay]]);
  await chat.end();
});

test("offered the rest of what's new, any other way of saying yes still gets it through the tool, once", limit, async () => {
  const chat = phraseChat({ phrases: [], perAnswer: [["tell me the rest"], ["tell me the rest"]] });
  await chat.say("What's new?");
  await chat.say("Please do.");
  assert.deepEqual(chat.content(), [phraseDone(["I can do 4."])]);
  await chat.say("Is it windy out?");
  assert.deepEqual(chat.content().slice(1), [phraseUnknown], "and then it's over");
  await chat.end();
});

test("a lesson Claude asked for in an answer that can't start one never starts after a later one", limit, async () => {
  const chat = phraseChat({ phrases: [], perAnswer: [[], ["teach me the last patch"], []], claudeChanged: true });
  await chat.say("Remind me about the bins.");
  await chat.say("Undo that.");
  assert.deepEqual(chat.content(), [phraseAfter]);
  await chat.say("How warm is it?");
  assert.equal(chat.asked.length, 3);
  assert.ok(!chat.did.includes("latest patch"), chat.did.join());
  await chat.end();
});

test("what starts once the answer's over, like a lesson, asks first too after someone else's words", limit, async () => {
  for (const [yes, did] of [["no", []], ["yes", ["latest patch"]]] as const) {
    const chat = phraseChat({ phrases: ["teach me the last patch"], reads: [["mcp__hub__get_mail"]], yes });
    await chat.say("What does my newest email say?");
    assert.deepEqual([chat.questions.length, chat.did], [1, did], yes);
    await chat.end();
  }
});

test("a reminder he's just read out isn't a reason to ask: the next thing Phil wants just happens", limit, async () => {
  const chat = phraseChat({ phrases: ["turn the bedroom tv off"], due: [{ id: "a1", text: "Bins out", at: now.toISOString(), late: false, urgent: false }] });
  await chat.remind();
  await chat.type("Cheers. Knock the bedroom telly off for me.");
  assert.ok(chat.asked[0].includes("you read out words from outside"), chat.asked[0]);
  assert.deepEqual([chat.questions, chat.did], [[], ["tv power"]]);
  await chat.end();
});

test("his own code's questions go to the phone with their answers to tap: which day's alarm, a day off or working from home, and a reminder", limit, async () => {
  const taps: [string, string | undefined][] = [];
  const chat = phraseChat({ phrases: [], taps });
  await chat.say("Turn off the morning alarm.");
  await chat.say("No.");
  await chat.say("I'm not going into work tomorrow.");
  await chat.end();
  const reminding = phraseChat({ phrases: [], taps, due: [{ id: "a1", text: "Bins out", at: now.toISOString(), late: false, urgent: false }] });
  await reminding.remind();
  await reminding.end();
  assert.deepEqual(taps, [[alarmAnswers.join(" | "), alarmAskSay("Wednesday")], [workAnswers.join(" | "), workAskSay("Wednesday")], [reminderAnswers.join(" | "), "Reminder: Bins out."]]);
});

test("a page going on the wall never asks, whatever it's called, but keeping any page up does", limit, async () => {
  const shown = phraseChat({ phrases: ["show me the tomorrow page", "show me the tomorrow page for 30 seconds"], reads: [["mcp__hub__get_mail"]] });
  await shown.say("Read me my email and put tomorrow up.");
  assert.deepEqual([shown.questions, shown.did], [[], ["page kepta", "page kepta for 30"]]);
  await shown.end();
});

test("stop with no slideshow up says so to the phone and to Claude, never that it's done", limit, async () => {
  const tool = phraseChat({ phrases: ["stop"], shows: true });
  await tool.say("Pack that in on the wall.");
  assert.deepEqual(tool.content(), [phraseDone([noShowSay])]);
  await tool.end();
});

test("what his code adds to a question never counts as his own words: typed, or in an undo", limit, async () => {
  const typed = phraseChat({ phrases: ["note this bins"], claudeChanged: true, yes: "no" });
  await typed.type("Remind me about the rubbish.");
  await typed.type("No, I meant the recycling");
  assert.ok(typed.asked[1].includes("Bins"), typed.asked[1]);
  assert.ok(typed.questions[0].includes("save this note to the brain: “bins”"), typed.questions.join());
  assert.deepEqual(typed.did, []);
  await typed.end();
  const undo = phraseChat({ phrases: ["note this bins"], claudeChanged: true, yes: "no" });
  await undo.say("Remind me about the rubbish.");
  await undo.say("Undo that.");
  assert.ok(undo.asked[1].includes("Bins"), undo.asked[1]);
  assert.equal(undo.questions.length, 1);
  assert.deepEqual(undo.did, []);
  await undo.end();
});

test("lockdown, guest mode, stop listening, a routine, clearing, keeping or forgetting a page, and anything that keeps the microphone open never run through it, and he's told the words", limit, async () => {
  for (const phrase of ["lockdown", "undo lockdown", "guest mode", "guest mode off", "stop listening", "film night", "don't skip film night", "run film night after all", "do run it", "clear the shopping list", "forget the tomorrow page", "clear the can't do list", "bin this page", "keep this page", "let's chat", "let's make a page about trains"]) {
    const chat = phraseChat({ phrases: [phrase] });
    await chat.say("Sort that out for me would you.");
    assert.deepEqual(chat.did, [], phrase);
    assert.deepEqual(chat.outcomes, [{ content: phraseHisOnly(phrase), isError: true, refused: true }], phrase);
    await chat.end();
  }
});

test("Claude can say which routine starts next and skip one, and after someone else's words a skip asks Phil first", limit, async () => {
  const chat = phraseChat({ phrases: ["what's my next routine", "skip film night today"] });
  await chat.say("What's coming up by itself, and leave film night out today.");
  assert.deepEqual([chat.did, chat.questions], [["start next", "start skip"], []]);
  await chat.end();
  const read = phraseChat({ phrases: ["what's my next routine", "skip film night today"], reads: [["mcp__hub__get_mail"]], yes: "no" });
  await read.say("Read me that email, then sort film night out.");
  assert.deepEqual(read.did, ["start next"]);
  await read.end();
});

test("said by Phil word for word, every one of those still works as it did", limit, async () => {
  const chat = phraseChat({ phrases: [] });
  for (const said of ["Lockdown.", "Clear the shopping list.", "Forget the tomorrow page.", "I'm off tomorrow."]) await chat.say(said);
  assert.deepEqual(chat.did, ["lockdown lock", "list clear", "forget kepta", "day off true tomorrow"]);
  assert.deepEqual(chat.asked, []);
  await chat.end();
});

test("a lesson starts once the answer's over, only for the room", limit, async () => {
  const chat = phraseChat({ phrases: ["teach me the last patch"] });
  await chat.say("Go on then, what went into the hub last? Walk me through it.");
  assert.deepEqual(chat.content(), [phraseAfter]);
  assert.deepEqual(chat.did, ["latest patch"]);
  assert.ok(chat.output().indexOf("There you are.") < chat.output().indexOf(noPatchSay), chat.output());
  await chat.end();
  for (const how of ["type", "fromPhone"] as const) {
    const other = phraseChat({ phrases: ["teach me the last patch"] });
    await other[how]("Go on then, what went into the hub last? Walk me through it.");
    assert.deepEqual(other.content(), [phraseRoomOnly], how);
    assert.deepEqual(other.did, [], how);
    await other.end();
  }
});

test("what his research found is read out by his own code once the answer's over, and never reaches Claude", limit, async () => {
  const found = "Fairly sure: The Lumora Q50.";
  const chat = phraseChat({ phrases: ["what did you find"], research: found });
  await chat.say("Any joy with that telly stuff?");
  assert.deepEqual([chat.content(), chat.did], [[phraseAfter], ["findings"]]);
  assert.equal(chat.spoken.at(-1), found);
  await chat.say("Cheers.");
  for (const seen of [...chat.asked, ...chat.content()]) assert.ok(!seen.includes("Lumora"), seen);
  await chat.end();
  const typed = phraseChat({ phrases: ["what did you find"], research: found });
  await typed.type("Any joy with that telly stuff?");
  assert.deepEqual([typed.content(), typed.did], [[phraseHisOnly("what did you find")], []], "typed, he's told the words that work");
  await typed.end();
  const mail = phraseChat({ phrases: ["what did you find"], research: found, reads: [["mcp__hub__get_mail"]] });
  await mail.say("Anything in my email? And any joy with that telly stuff?");
  assert.deepEqual([mail.questions, mail.did], [[], ["findings"]], "it changes nothing, so an email first doesn't make him ask");
  await mail.end();
  const off = phraseChat({ phrases: ["what did you find"] });
  await off.say("Any joy with that telly stuff?");
  assert.deepEqual([off.content(), off.did], [[phraseUnknown], []]);
  await off.end();
});

test("asked to say something again, what came from the web or a list is repeated by his own code and kept from Claude", limit, async () => {
  for (const [first, line] of [["What did you find?", "Fairly sure: The Lumora Q50."], ["What's on the shopping list?", "On the shopping list: milk."]]) {
    const chat = phraseChat({ phrases: ["say that again"], research: "Fairly sure: The Lumora Q50." });
    await chat.say(first);
    assert.equal(chat.spoken.at(-1), line);
    await chat.say("Didn't catch a word of that.");
    assert.deepEqual(chat.content(), [phraseAfter], first);
    assert.equal(chat.spoken.filter((one) => one === line).length, 2, "said twice");
    assert.equal(chat.spoken.at(-1), line);
    await chat.say("And once more?");
    assert.equal(chat.spoken.filter((one) => one === line).length, 3, "and it's still the thing to repeat");
    await chat.end();
  }
  const own = phraseChat({ phrases: ["say that again"] });
  await own.say("Train times.");
  await own.say("Didn't catch a word of that.");
  assert.match(own.content()[0], /^His own code answered: /, "his own lines go through Claude as before");
  await own.end();
});

test("typed and from the phone it works too, with any yes asked where he is", limit, async () => {
  const typed = phraseChat({ phrases: ["find my phone"] });
  await typed.type("where did I leave my phone");
  assert.deepEqual(typed.did, ["rang"]);
  await typed.end();
  const phone = phraseChat({ phrases: ["I'm off tomorrow"] });
  await phone.fromPhone("I'm not working tomorrow, sort it");
  assert.deepEqual(phone.did, ["day off true tomorrow"]);
  assert.deepEqual(phone.calls.filter((call) => call[0] === "ask").length, 1);
  assert.deepEqual(phone.questions, [], "never asked in the room");
  await phone.end();
  const away = phraseChat({ phrases: ["I'm not here"] });
  await away.fromPhone("I've popped out");
  assert.deepEqual(away.content(), [phoneAwaySay], "it would ask when he's back, which only works in the room");
  assert.deepEqual(away.did, []);
  await away.end();
});

test("a phrase that isn't one, doesn't apply now, or belongs to a tool of his own does nothing and says so", limit, async () => {
  for (const phrase of ["make me a sandwich", "done", "look up the weather", "what time is it", "how's my day", "I'm off next Tuesday"]) {
    const chat = phraseChat({ phrases: [phrase] });
    await chat.say("Do the thing.");
    assert.equal(chat.asked.length, 1, `${phrase} never asks Claude from inside its own answer`);
    if (phrase !== "what time is it") assert.deepEqual(chat.content(), [phraseUnknown], phrase);
    assert.deepEqual(chat.did, [], phrase);
    await chat.end();
  }
  const off = phraseChat({ phrases: ["gaming mode"], modesOff: true });
  await off.say("Games time, leave me be.");
  assert.ok([phraseUnknown, phraseDone([modesOffSay])].includes(off.content()[0]), off.content()[0]);
  await off.end();
});

test("undoing a change Claude made with its own tool is Claude's to do, and never asks Claude from inside its own answer", limit, async () => {
  const chat = phraseChat({ phrases: ["undo that"], claudeChanged: true });
  await chat.say("Remind me about the bins.");
  await chat.say("Nah scrap what you just did.");
  assert.deepEqual(chat.content(), [phraseUndoYours]);
  assert.equal(chat.asked.length, 2);
  await chat.end();
});

test("someone else's voice can't use it", limit, async () => {
  const chat = phraseChat({ phrases: ["find my phone"], voices: true });
  await chat.say("Where's Phil's phone gone?", stranger);
  assert.deepEqual(chat.outcomes, [{ content: phraseNotNow, isError: true, refused: true }]);
  assert.deepEqual(chat.did, []);
  await chat.say("Where's my phone gone then?", phil);
  assert.deepEqual(chat.did, ["rang"]);
  assert.equal((await chat.tool.run({ phrase: "find my phone" })).content, phraseNotNow, "nor once the answer is over");
  await chat.end();
});

test("a list read out counts as text from outside, and a mode doesn't", limit, async () => {
  const list = phraseChat({ phrases: ["what's on the shopping list?"] });
  await list.say("What was it I needed from the shop?");
  assert.deepEqual(list.outside, ["saw"]);
  await list.end();
  const mode = phraseChat({ phrases: ["gaming mode"] });
  await mode.say("Leave me be, I'm playing.");
  assert.deepEqual(mode.outside, []);
  await mode.end();
});

test("a note for the window is shown there and kept from Claude, and the tool's name is never shown", limit, async () => {
  const chat = phraseChat({ phrases: ["server check"] });
  await chat.say("Is the box alright?");
  assert.ok(chat.output().includes("(a note for the window)"), chat.output());
  assert.ok(!chat.content()[0].includes("a note for the window"));
  assert.ok(!chat.output().includes(phraseToolName), chat.output());
  assert.ok(!chat.output().includes(notInGuestSay));
  await chat.end();
});

test("what's new asked in other words goes through it, and the rest is still there for a go on", limit, async () => {
  const chat = phraseChat({ phrases: ["what's new"] });
  await chat.say("Have they taught you any tricks lately?");
  assert.deepEqual(chat.content(), [phraseDone(["4 new things since you last asked. The first 3: I can do 1. I can do 2. I can do 3. There is one more. Want it?"])]);
  await chat.say("Go on then.");
  assert.equal(chat.asked.length, 1);
  assert.equal(chat.spoken.at(-1), "I can do 4.");
  await chat.end();
});

test("offered the rest, he listens for the answer without Hey Jarvis", limit, async () => {
  const chat = phraseChat({ phrases: [] });
  await chat.say("What's new?");
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(chat.follows, ["follow"]);
  await chat.say("Go on.");
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(chat.follows, ["follow"], "not once there's nothing left");
  await chat.end();
});

test("asked to show off in other words, the spoken tour starts in the room; from the phone it's only on the wall", limit, async () => {
  const room = phraseChat({ phrases: ["show off"], tour: true });
  await room.say("Go on, impress my mates.");
  assert.deepEqual(room.did, ["page showoff", "tour on"]);
  await room.end();
  const asked = phraseChat({ phrases: ["show off"], tour: true });
  await asked.fromPhone("go on, impress my mates");
  assert.deepEqual(asked.did, ["page showoff"]);
  await asked.end();
  const said = phraseChat({ phrases: [], tour: true });
  await said.fromPhone("show off");
  assert.deepEqual(said.did, ["page showoff"], "nor in its own words from the phone");
  await said.end();
});

test("a line said at home is said at home again when Claude is the one who picks 'say that again'", limit, async () => {
  const chat = phraseChat({ phrases: ["say that again"] });
  await chat.say("Read me the shopping list.");
  assert.deepEqual(chat.atHome, ["On the shopping list: milk."]);
  await chat.say("Pardon, once more for me.");
  assert.equal(chat.asked.length, 1);
  await chat.end();
  assert.deepEqual(chat.atHome, ["On the shopping list: milk.", "On the shopping list: milk."]);
});

test("a last sentence that ends while a phrase runs is over, so what waits for quiet isn't held up", limit, async () => {
  let first: (() => void) | null = null;
  let made = 0;
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: 1, longestSilenceMs: null, spoken: 1, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 1, requestedSentences: 1, problem: null, gaveUp: false, tooLong: false, stopped: false };
  const speak = (): AnswerSpeech => {
    const done = made++ === 0 ? new Promise<void>((resolve) => (first = resolve)) : over;
    return { text: () => {}, gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => first?.(), finish: () => true, done: () => done, report: () => report };
  };
  const trains = async () => {
    first?.();
    await settled();
    return { say: "The 18:12 is on time." };
  };
  const chat = phraseChat({ phrases: [], perAnswer: [[], ["train times"], []], extra: { speak, speechStop: "sentence", codeWords: { trains } as unknown as ChatDeps["codeWords"] } });
  await chat.type("Tell me about otters");
  await chat.type("When's my next one home?");
  await settled();
  assert.deepEqual(chat.outcomes.map((one) => one.isError), [false], chat.content().join(" | "));
  await chat.fromPhone("Tell me about badgers");
  await settled();
  assert.equal(chat.asked.length, 3, "his phone's question is taken");
  await chat.end();
});
