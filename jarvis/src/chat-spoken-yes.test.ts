import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentSession, AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { confirmNotes, questionPrompt, runChat, type ChatDeps } from "./chat.js";
import type { EarsAnswer, EarsVoice } from "./ears-client.js";
import { actionQuestion } from "./hub-tools.js";
import { silentChat } from "./music-dip.js";
import type { ModeEvent } from "./modes.js";
import type { SpeechReport } from "./speech-queue.js";
import { spokenYesAsk, yesAgainNote, yesListeningNote, yesLongerSay, yesNoVoiceIdNote, yesShortNote, yesStoppedWhy, yesTalkingNote, yesUncheckedNote, yesUnquietNote, type YesListened } from "./spoken-yes.js";
import type { Talk } from "./talk.js";
import type { WakeEvent } from "./wake.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(done: () => boolean, what: string) {
  const by = Date.now() + 3000;
  while (!done()) {
    if (Date.now() > by) throw new Error(`waited too long for ${what}`);
    await pause(2);
  }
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

const phil: EarsVoice = { who: null, owner: true, score: 0.84 };
const stranger: EarsVoice = { who: null, owner: false, score: 0.31 };
const heard = (text: string | null, voice?: EarsVoice): YesListened => ({ kind: "heard", text, problem: null, ...(voice === undefined ? {} : { voice }) });
const short = (text: string): YesListened => ({ kind: "heard", text, problem: null, unscored: "too short" });
const question = actionQuestion("scan_library", {});

function earsDone(id: number, text: string, voice?: EarsVoice): EarsAnswer {
  return { status: 200, state: "idle", reason: null, error: null, seconds: null, lastId: id, last: { seconds: 2, reason: "it went quiet for 1.5 seconds after you spoke", text, textProblem: null, ...(voice === undefined ? {} : { voice }) } };
}

const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };

function yesChat(options: { yeses?: YesListened[]; switchedOn?: boolean; typed?: "yes" | "hold"; quietAfter?: number; busy?: boolean; tool?: string; says?: string; silent?: boolean; gapMs?: number; modes?: ReturnType<typeof channel<ModeEvent>> } = {}) {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const spoken: string[] = [];
  const listens: { withinMs: number; signal: AbortSignal }[] = [];
  const prompts: string[] = [];
  const typedSignals: AbortSignal[] = [];
  const answers: boolean[] = [];
  const rings: string[] = [];
  const onWall: string[] = [];
  const yeses = [...(options.yeses ?? [])];
  let typeIt: ((answer: string | null) => void) | null = null;
  let output = "";
  const over = Promise.resolve();
  let checks = 0;
  const quiet = () => {
    checks++;
    return checks > (options.quietAfter ?? 0);
  };
  const speech = (caption?: (piece: { text: string; ms: number }) => unknown): AnswerSpeech => ({ text: (text) => (spoken.push(text), options.silent === true ? undefined : void caption?.({ text, ms: 1 })), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => {}, finish: () => false, done: () => over, report: () => report, quiet });
  const talk: Talk = { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 20 }), send: async () => ({ ok: false, why: "unused" }), drop: async () => null };
  const session: AgentSession = {
    async ask(_question: string, listener: AnswerListener = {}) {
      const yes = (await listener.confirm?.(options.tool ?? "scan_library", {})) === true;
      answers.push(yes);
      const text = options.says ?? (yes ? "Scanning." : "I haven't scanned it.");
      listener.text?.(text);
      return { text, firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0.001,
    stoppedReason: () => null,
    close() {},
  };
  const deps: ChatDeps = {
    lines: lines.items,
    session,
    write: (text) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 5000,
    record: async () => {},
    talk,
    closing: new AbortController().signal,
    wake: wake.items,
    interrupt: () => {},
    speak: (_after, caption) => speech(caption),
    wall: {
      ...silentChat,
      asked: (said) => void onWall.push(`after: ${said}`),
      answer: () => ({
        ...silentChat.answer(),
        asking: (waiting, how) => (rings.push(`${how?.counts} ${how?.from} ${how?.ms}`), waiting),
        yesListening: (ms) => void rings.push(`${ms}`),
        asks: (asked) => void onWall.push(asked),
      }),
    },
    followUp: { seconds: 5, ask: () => {}, gapMs: options.gapMs ?? 0 },
    ...(options.modes === undefined
      ? {}
      : {
          modes: { hub: { get: async () => ({ mode: "normal", until: null, by: null }), set: async (mode: string) => ({ mode, until: null, by: null }), schedule: async () => {} } as unknown as NonNullable<ChatDeps["modes"]>["hub"], events: options.modes.items },
          guest: { open: async () => ({ session, notes: [] }) } as unknown as ChatDeps["guest"],
          newChat: (async () => ({ session, notes: [] })) as unknown as ChatDeps["newChat"],
        }),
    confirm: (prompt, signal) => {
      prompts.push(prompt);
      typedSignals.push(signal);
      return new Promise((resolve) => {
        if (options.typed === "yes") return void setTimeout(() => resolve("yes"), 5);
        typeIt = resolve;
        signal.addEventListener("abort", () => resolve(null), { once: true });
      });
    },
    ...(options.tool === undefined ? {} : { voices: { other: "answer" as const } }),
    ...(options.switchedOn === false
      ? {}
      : {
          spokenYes: {
            gapMs: 0,
            checkMs: 1,
            quietMs: 40,
            busy: () => options.busy === true,
            listen: (withinMs: number, signal: AbortSignal) => {
              listens.push({ withinMs, signal });
              const next = yeses.shift();
              if (next !== undefined) return Promise.resolve(next);
              return new Promise<YesListened>((resolve) => signal.addEventListener("abort", () => resolve({ kind: "none", why: yesStoppedWhy }), { once: true }));
            },
          },
        }),
  };
  const running = runChat(deps);
  const say = async (text: string, voice?: EarsVoice) => {
    wake.push({ kind: "wake", id: 1 });
    await tick();
    wake.push({ kind: "done", id: 1, answer: earsDone(1, text, voice), textMs: 300 });
  };
  const finish = async () => {
    lines.close();
    wake.close();
    await running;
  };
  return { rings, onWall, say, type: (text: string) => lines.push(text), answers, spoken, listens, prompts, typedSignals, output: () => output, typeIt: (answer: string | null) => typeIt?.(answer), checks: () => checks, finish };
}

test("asked by voice, the yes question is also said out loud and a yes in your voice lets the action run, with what was heard on screen", { timeout: 5_000 }, async () => {
  const chat = yesChat({ yeses: [heard("Yes, go ahead.", phil)] });
  await chat.say("Scan the library.", phil);
  await until(() => chat.answers.length === 1, "the answer");
  assert.deepEqual(chat.answers, [true]);
  assert.ok(chat.spoken.includes(spokenYesAsk(question)), chat.spoken.join(" | "));
  assert.deepEqual(chat.listens.map((one) => one.withinMs), [10_000]);
  assert.deepEqual(chat.prompts, [questionPrompt(question, yesListeningNote(10))], "the window shows the question with how to answer it out loud");
  assert.equal(chat.typedSignals[0].aborted, true, "the typed question is taken down");
  assert.ok(chat.output().includes(`You said: Yes, go ahead.\n  (a spoken yes in your voice, 0.84)\n  (${confirmNotes.yes})\n`), chat.output());
  await chat.finish();
});

test("too short to check the voice is asked once more, and a longer yes then counts", { timeout: 5_000 }, async () => {
  const chat = yesChat({ yeses: [short("Yes."), heard("Yes, go ahead.", phil)] });
  await chat.say("Scan the library.", phil);
  await until(() => chat.answers.length === 1, "the answer");
  assert.deepEqual(chat.answers, [true]);
  assert.equal(chat.listens.length, 2);
  assert.ok(chat.spoken.indexOf(yesLongerSay) > chat.spoken.indexOf(spokenYesAsk(question)), chat.spoken.join(" | "));
  assert.ok(chat.output().includes(`You said: Yes.\n  (${yesAgainNote})\nYou said: Yes, go ahead.\n  (a spoken yes in your voice, 0.84)\n`), chat.output());
  await chat.finish();
});

test("too short twice, another voice, voice ID off and a no are each not done, with why", { timeout: 5_000 }, async () => {
  const cases: [YesListened[], string][] = [
    [[short("Yes."), short("Yes.")], `  (${yesShortNote})\n  (${confirmNotes.no})\n`],
    [[{ kind: "heard", text: "Yes, go ahead.", problem: null, unscored: "unchecked" }], `  (${yesUncheckedNote})\n  (${confirmNotes.no})\n`],
    [[heard("Yes, go ahead.", stranger)], `  (that didn't sound like your voice, 0.31, so it doesn't count)\n  (${confirmNotes.no})\n`],
    [[heard("Yes, go ahead.")], `  (${yesNoVoiceIdNote})\n  (${confirmNotes.no})\n`],
    [[heard("No, leave it.", phil)], `You said: No, leave it.\n  (${confirmNotes.no})\n`],
  ];
  for (const [yeses, shown] of cases) {
    const chat = yesChat({ yeses });
    await chat.say("Scan the library.", phil);
    await until(() => chat.answers.length === 1, "the answer");
    assert.deepEqual(chat.answers, [false]);
    assert.ok(chat.output().includes(shown), chat.output());
    await chat.finish();
  }
});

test("a close of the door asked in a voice that isn't his is refused before any question is put; opening it, or his own voice, still asks", { timeout: 5_000 }, async () => {
  for (const [tool, voice, asked, done] of [["close_door", stranger, 0, false], ["close_door", phil, 1, true], ["open_door", stranger, 1, true]] as const) {
    const chat = yesChat({ yeses: [heard("Yes, go ahead.", phil)], tool });
    await chat.say("Close the door.", voice);
    await until(() => chat.answers.length === 1, "the answer");
    assert.deepEqual([chat.answers, chat.prompts.length], [[done], asked], `${tool} ${String(voice.owner)}`);
    await chat.finish();
  }
});

test("hearing nothing is no answer straight away, not a minute's wait for typing", { timeout: 2_000 }, async () => {
  const chat = yesChat({ yeses: [heard(null)] });
  await chat.say("Scan the library.", phil);
  await until(() => chat.answers.length === 1, "the answer");
  assert.deepEqual(chat.answers, [false]);
  assert.ok(chat.output().includes(`  (no spoken answer heard)\n  (${confirmNotes.none})\n`), chat.output());
  await chat.finish();
});

test("typing yes while he listens wins: the listening is stopped and nothing heard is shown", { timeout: 5_000 }, async () => {
  const chat = yesChat({ typed: "yes" });
  await chat.say("Scan the library.", phil);
  await until(() => chat.answers.length === 1, "the answer");
  assert.deepEqual(chat.answers, [true]);
  assert.equal(chat.listens.length, 1);
  assert.equal(chat.listens[0].signal.aborted, true);
  assert.ok(chat.output().includes(`  (${confirmNotes.yes})\n`), chat.output());
  assert.equal(chat.output().split("You said: ").length, 2, "only the question itself");
  await chat.finish();
});

test("a typed question, or the switch off, asks only for a typed yes, as before", { timeout: 5_000 }, async () => {
  const typed = yesChat({ yeses: [heard("Yes, go ahead.", phil)] });
  typed.type("Scan the library.");
  await until(() => typed.prompts.length === 1, "the question");
  assert.deepEqual(typed.prompts, [questionPrompt(question)]);
  typed.typeIt("yes");
  await until(() => typed.answers.length === 1, "the answer");
  assert.deepEqual([typed.answers, typed.listens.length, typed.spoken.includes(spokenYesAsk(question))], [[true], 0, false]);
  await typed.finish();
  const off = yesChat({ switchedOn: false });
  await off.say("Scan the library.", phil);
  await until(() => off.prompts.length === 1, "the question");
  assert.deepEqual(off.prompts, [questionPrompt(question)]);
  off.typeIt(null);
  await until(() => off.answers.length === 1, "the answer");
  assert.deepEqual(off.answers, [false]);
  await off.finish();
});

test("he waits for his own speech to go quiet before asking out loud, and if it doesn't in time he doesn't ask or listen, and it's no", { timeout: 5_000 }, async () => {
  const waits = yesChat({ yeses: [heard("Yes, go ahead.", phil)], quietAfter: 5 });
  await waits.say("Scan the library.", phil);
  await until(() => waits.answers.length === 1, "the answer");
  assert.deepEqual(waits.answers, [true]);
  assert.ok(waits.checks() > 5, "it asked until the speech was quiet");
  await waits.finish();
  const never = yesChat({ yeses: [heard("Yes, go ahead.", phil)], quietAfter: 1_000_000 });
  await never.say("Scan the library.", phil);
  await until(() => never.answers.length === 1, "the answer");
  assert.deepEqual([never.answers, never.listens.length, never.spoken.includes(spokenYesAsk(question))], [[false], 0, false]);
  assert.ok(never.output().includes(`  (${yesUnquietNote})\n  (${confirmNotes.none})\n`), never.output());
  await never.finish();
});

test("if you've already started talking to him, he doesn't ask out loud into your recording or listen, and it's no", { timeout: 5_000 }, async () => {
  const chat = yesChat({ yeses: [heard("Yes, go ahead.", phil)], busy: true });
  await chat.say("Scan the library.", phil);
  await until(() => chat.answers.length === 1, "the answer");
  assert.deepEqual([chat.answers, chat.listens.length, chat.spoken.includes(spokenYesAsk(question))], [[false], 0, false]);
  assert.ok(chat.output().includes(`  (${yesTalkingNote})\n  (${confirmNotes.none})\n`), chat.output());
  await chat.finish();
});

test("the wall is told a yes counts only in your voice, and the ring runs only while he's really listening; with voice ID off it's typed and no ring runs", { timeout: 5_000 }, async () => {
  const voiced = yesChat({ yeses: [short("Yes."), heard("Yes, go ahead.", phil)] });
  await voiced.say("Scan the library.", phil);
  await until(() => voiced.answers.length === 1, "the answer");
  assert.deepEqual(voiced.rings, ["voice room null", "10000", "null", "10000", "null"]);
  await voiced.finish();
  const off = yesChat({ yeses: [heard("Yes, go ahead.")] });
  await off.say("Scan the library.");
  await until(() => off.answers.length === 1, "the answer");
  assert.deepEqual([off.answers, off.rings], [[false], ["typed room null"]]);
  await off.finish();
});

test("the wall gets the question as he starts saying it out loud, and never one that's only typed or that made no sound", { timeout: 5_000 }, async () => {
  const chat = yesChat({ yeses: [short("Yes."), heard("Yes, go ahead.", phil)] });
  await chat.say("Scan the library.", phil);
  await until(() => chat.answers.length === 1, "the answer");
  assert.deepEqual(chat.onWall.filter((one) => !one.startsWith("after")), ["I want to scan the library."], "once, with neither how to answer nor the longer ask");
  await chat.finish();
  const quiet = yesChat({ yeses: [heard("Yes, go ahead.", phil)], silent: true });
  await quiet.say("Scan the library.", phil);
  await until(() => quiet.answers.length === 1, "the answer");
  assert.deepEqual(quiet.onWall.filter((one) => !one.startsWith("after")), []);
  await quiet.finish();
  const typed = yesChat({ yeses: [heard("Yes, go ahead.", phil)], says: "Shall I scan it again tomorrow?" });
  typed.type("Scan the library.");
  await until(() => typed.prompts.length === 1, "the question");
  typed.typeIt("yes");
  await until(() => typed.answers.length === 1, "the answer");
  await typed.finish();
  assert.deepEqual(typed.onWall, [], "a typed question's words never reach the wall");
});

test("when he listens for an answer to what he's just said, the wall is told what that was", { timeout: 5_000 }, async () => {
  const chat = yesChat({ yeses: [heard("No.", phil)], says: "I haven't. Shall I do it tonight?" });
  await chat.say("Scan the library.", phil);
  await until(() => chat.onWall.some((one) => one.startsWith("after")), "the question on the wall");
  assert.deepEqual(chat.onWall, ["I want to scan the library.", "after: I haven't. Shall I do it tonight?"]);
  await chat.finish();
});

test("a question he'd just asked never comes back onto the wall once guests are here", { timeout: 5_000 }, async () => {
  const modes = channel<ModeEvent>();
  const chat = yesChat({ yeses: [heard("No.", phil)], says: "I haven't. Shall I ring the clinic back?", gapMs: 150, modes });
  await chat.say("Scan the library.", phil);
  await until(() => chat.answers.length === 1, "the answer");
  modes.push({ kind: "mode", state: { mode: "guest", until: null, by: "phone" } });
  await pause(400);
  assert.deepEqual(chat.onWall.filter((one) => one.startsWith("after")), []);
  modes.close();
  await chat.finish();
});
