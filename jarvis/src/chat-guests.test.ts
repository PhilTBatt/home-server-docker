import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { beginLine, endLine } from "./brain-questions.js";
import { guestHeldSay, runChat, type ChatDeps, type NewChat } from "./chat.js";
import type { EarsAnswer } from "./ears-client.js";
import { modeSays, type Mode, type ModeEvent, type ModeHub } from "./modes.js";
import type { SpeechReport } from "./speech-queue.js";
import { answersMarker, createTapAnswers } from "./tap-answers.js";
import type { WakeEvent } from "./wake.js";

const limit = { timeout: 5_000 };
const tick = () => new Promise((resolve) => setImmediate(resolve));

async function settled() {
  for (let round = 0; round < 40; round++) await tick();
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
  return { items: read(), push: (item: T) => (waiting.push(item), wake()), close: () => ((over = true), wake()) };
}

const earsDone = (text: string): EarsAnswer => ({ status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3.4, reason: "it went quiet for 1.5 seconds after you spoke", text, textProblem: null } });

type Reply = (listener: AnswerListener) => Promise<string>;

function guestsChat(reply: Reply, options: { held?: true; yes?: string } = {}) {
  const lines = channel<string>();
  const modeEvents = channel<ModeEvent>();
  const wake = channel<WakeEvent>();
  const hints: (string | null)[] = [];
  const tapAnswers = createTapAnswers({ hub: { offer: async () => {}, clear: async () => {} }, wall: (list) => void hints.push(list === null ? null : list.join(" | ")) });
  const aloud: string[] = [];
  const onWall: string[] = [];
  const barred: boolean[] = [];
  let answering = () => {};
  const started = new Promise<void>((resolve) => (answering = resolve));
  const sessionOf = (ask: Reply): AgentSession => {
    let stopped: string | null = null;
    return {
      async ask(_question, listener: AnswerListener = {}) {
        answering();
        const text = await ask(listener);
        barred.push(listener.readsOnly?.() === true);
        return { text, firstWordsMs: 1, totalMs: 2 };
      },
      readyMs: () => null,
      costUsd: () => 0,
      stoppedReason: () => stopped,
      close: () => void (stopped ??= closedMessage),
    };
  };
  const speak = (): AnswerSpeech => {
    let stopped = false;
    const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
    return { text: (text) => void (stopped || aloud.push(text)), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => void (stopped = true), finish: () => false, done: () => Promise.resolve(), report: () => report };
  };
  const answer = () => {
    let ended = false;
    return { text: (text: string) => void (ended || onWall.push(text)), restart: () => {}, asking: <T,>(waiting: Promise<T>) => waiting, end: () => void (ended = true), caption: () => () => {} };
  };
  const quiet = { answer, listening: () => {}, woke: () => {}, heard: () => {}, forgetWords: () => void onWall.push("<words gone>"), lookUp: () => ({}) as never };
  const hub: ModeHub = { get: async () => Promise.reject(new Error("unused")), set: async (mode: Mode, until, by) => ({ mode, until: until?.toISOString() ?? null, by }), schedule: async () => {} };
  const guest = (): NewChat => ({ session: sessionOf(async () => ""), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [] });
  const deps: ChatDeps = {
    lines: lines.items,
    session: sessionOf(reply),
    write: () => {},
    prompt: () => {},
    questionTimeoutMs: 2000,
    speak,
    wall: { ...quiet, quiet } as unknown as ChatDeps["wall"],
    modes: { hub, events: modeEvents.items },
    wake: wake.items,
    tapAnswers,
    confirm: async (_prompt, signal) => (options.yes !== undefined ? options.yes : await new Promise<null>((resolve) => signal?.addEventListener("abort", () => resolve(null), { once: true }))),
    questions: { exists: async () => true, file: async () => ({ say: "Filed.", note: "", saved: true }) },
    ...(options.held === true ? {} : { guest: { open: async () => guest() }, newChat: async () => ({ ...guest(), session: sessionOf(reply) }) }),
  };
  const running = runChat(deps);
  const mode = async (to: Mode) => {
    modeEvents.push({ kind: "mode", state: { mode: to, until: null, by: "phone" } });
    await settled();
  };
  const say = async (text: string) => {
    wake.push({ kind: "wake", id: 1 });
    await settled();
    wake.push({ kind: "done", id: 1, answer: earsDone(text), textMs: 900 });
    await settled();
  };
  const end = async () => {
    lines.close();
    modeEvents.close();
    wake.close();
    await running;
  };
  return { lines, aloud, onWall, hints, barred, started, say, mode, end };
}

test("guest mode coming on from the phone stops an answer he's in the middle of at once, out loud and on the wall, and bedtime doesn't", limit, async () => {
  for (const [to, rest] of [["guest", []], ["bedtime", ["And the solicitor on Wednesday."]]] as [Mode, string[]][]) {
    let go = () => {};
    const waiting = new Promise<void>((resolve) => (go = resolve));
    const chat = guestsChat(async (listener) => {
      listener.text?.("The doctor's on Tuesday. ");
      await waiting;
      listener.text?.("And the solicitor on Wednesday.");
      return "";
    });
    chat.lines.push("what's my week like");
    await chat.started;
    await settled();
    await chat.mode(to);
    go();
    await settled();
    assert.deepEqual([...new Set(chat.onWall)], ["The doctor's on Tuesday. ", ...(to === "guest" ? ["<words gone>"] : rest)], to);
    const said = chat.aloud.filter((text) => text !== modeSays.guest);
    assert.deepEqual(said, ["The doctor's on Tuesday. ", ...rest], to);
    assert.equal(chat.aloud.includes(modeSays.guest), to === "guest", "and then he says guest mode's on");
    assert.deepEqual(chat.barred, [to === "guest"], "and nothing more in that answer may change or show anything");
    await chat.end();
  }
});

test("guest mode coming on calls off a yes he's waiting for, as a no, and asks for no other in that answer", limit, async () => {
  const yeses: boolean[] = [];
  const chat = guestsChat(async (listener) => {
    for (const id of ["0000000a", "0000000b"]) yeses.push((await listener.confirm?.("cancel_reminder", { id })) === true);
    return "Left them.";
  });
  chat.lines.push("cancel both reminders");
  await chat.started;
  await settled();
  assert.deepEqual(yeses, [], "he's waiting for the first");
  await chat.mode("guest");
  assert.deepEqual(yeses, [false, false]);
  await chat.end();
});

test("a brain question he was still finding when guest mode came on is never said, whether or not he has a guest chat to open", limit, async () => {
  for (const held of [undefined, true] as const) {
    let go = () => {};
    const waiting = new Promise<void>((resolve) => (go = resolve));
    const chat = guestsChat(async () => {
      await waiting;
      return [beginLine, "question: Is Alpha still ill?", "files: people/alpha.md", "kind: gap", "wrong: It's never said.", endLine].join("\n");
    }, held === undefined ? {} : { held });
    chat.lines.push("/questions");
    await chat.started;
    await settled();
    await chat.mode("guest");
    go();
    await settled();
    assert.deepEqual(chat.aloud.filter((text) => text.includes("Alpha")), []);
    assert.ok(chat.aloud.includes(held === true ? guestHeldSay : modeSays.guest), JSON.stringify(chat.aloud));
    await chat.end();
  }
});

test("asked from the room for guest mode, what he says about it isn't cut off by the hub saying so too", limit, async () => {
  const chat = guestsChat(async () => "Hello.");
  chat.lines.push("/guest");
  await settled();
  await chat.mode("guest");
  assert.deepEqual(chat.aloud, [modeSays.guest]);
  await chat.mode("normal");
  chat.lines.push("hello");
  await settled();
  assert.ok(chat.aloud.some((text) => text.includes("Hello")), "and he speaks again once it's over");
  await chat.end();
});

test("the answers he'd offered you leave the wall when guest mode comes on, and an answer it cuts off puts none there", limit, async () => {
  const offered = `Which one shall I move?\n${answersMarker} the doctor | the solicitor]]`;
  for (const held of [undefined, true] as const) {
    const done = guestsChat(async (listener) => (listener.text?.(offered), ""), held === undefined ? {} : { held });
    await done.say("move my appointment");
    assert.deepEqual(done.hints, ["the doctor | the solicitor"]);
    await done.mode("guest");
    assert.equal(done.hints.at(-1), null);
    await done.end();
    let go = () => {};
    const waiting = new Promise<void>((resolve) => (go = resolve));
    const cut = guestsChat(async (listener) => {
      await waiting;
      listener.text?.(offered);
      return "";
    }, held === undefined ? {} : { held });
    await cut.say("move my appointment");
    await cut.mode("guest");
    go();
    await settled();
    assert.deepEqual(cut.hints.filter((hint) => hint !== null), []);
    await cut.end();
  }
});
