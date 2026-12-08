import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import { neverMindNote, noFollowUpNote, runChat, type ChatDeps } from "./chat.js";
import { conversation, conversationAlreadySay, conversationBedtimeSay, conversationEndNote, conversationEndSay, conversationGuestSay, conversationNotYoursNote, conversationNotYoursSay, conversationNoVoiceIdSay, conversationStartNote, conversationStartSay, conversationUncheckedSay } from "./conversation.js";
import type { EarsAnswer, EarsVoice } from "./ears-client.js";
import { stoppedNote } from "./interrupt.js";
import type { Mode, ModeEvent, ModeHub } from "./modes.js";
import type { Talk } from "./talk.js";
import type { Answer } from "./timing.js";
import type { WakeEvent } from "./wake.js";
import { createWall, type HeldState, type WallChat } from "./wall.js";

type Script = (listener: AnswerListener) => Promise<Answer>;

const said = (text: string): Script => async (listener) => {
  listener.text?.(text);
  return { text, firstWordsMs: 400, totalMs: 900 };
};

const tick = () => new Promise((resolve) => setImmediate(resolve));
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function settled() {
  for (let round = 0; round < 10; round++) await tick();
}

async function quiet(progress: () => number) {
  let seen = -1;
  for (let round = 0; round < 200 && seen !== progress(); round++) {
    seen = progress();
    await pause(5);
    await settled();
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

const phil: EarsVoice = { who: null, owner: true, score: 0.81 };
const stranger: EarsVoice = { who: null, owner: false, score: 0.12 };

function earsDone(id: number, text: string | null, voice?: EarsVoice, seconds = 3): EarsAnswer {
  return { status: 200, state: "idle", reason: null, error: null, seconds: null, lastId: id, last: { seconds, reason: text === null ? "nothing loud enough to be speech came within 20 seconds, so it wasn't sent to Whisper" : "it went quiet for 1.5 seconds after you spoke", text, textProblem: null, ...(voice === undefined ? {} : { voice }) } };
}

type Options = { voices?: boolean; modes?: boolean; stopWords?: boolean; scripts?: Record<string, Script> };

function talkChat(options: Options = {}) {
  const events: string[] = [];
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const modeEvents = channel<ModeEvent>();
  const asks: number[] = [];
  const holds: [HeldState, number | null][] = [];
  let held = 0;
  let output = "";
  const shown = createWall({ send: async () => {}, now: () => 0, gapMs: 0, heartbeatMs: 60_000 });
  const plain = shown.chat;
  const wall: WallChat = {
    ...plain,
    hold(state, ms) {
      holds.push([state, ms]);
      held++;
      const release = plain.hold?.(state, ms) ?? (() => {});
      let done = false;
      return () => {
        if (done) return;
        done = true;
        held--;
        release();
      };
    },
  };
  const hub: ModeHub = {
    get: async () => ({ mode: "normal", until: null, by: "test" }),
    set: async (mode: Mode) => ({ mode, until: null, by: "voice" }),
    schedule: async () => {},
  };
  const talk: Talk = {
    check: async () => "Ears: ready",
    start: async () => ({ ok: true, id: 20 }),
    send: async () => ({ ok: false, why: "unused" }),
    drop: async (_signal, id) => {
      events.push(`drop ${id}`);
      return null;
    },
  };
  const session: AgentSession = {
    ask(question: string, listener: AnswerListener = {}) {
      events.push(`ask ${question}`);
      const script = options.scripts?.[question] ?? said("Sure.");
      return script(listener);
    },
    readyMs: () => null,
    costUsd: () => 0.001,
    stoppedReason: () => null,
    close() {
      void closedMessage;
    },
  };
  const deps: ChatDeps = {
    lines: lines.items,
    session,
    write: (text) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 1000,
    record: async () => {},
    talk,
    closing: new AbortController().signal,
    wake: wake.items,
    interrupt: () => {},
    wall,
    followUp: { seconds: 5, ask: (seconds?: number) => void asks.push(seconds ?? 5), gapMs: 0 },
    conversation: conversation(),
    ...(options.voices === false ? {} : { voices: { other: "answer" as const } }),
    ...(options.modes === true ? { modes: { hub, events: modeEvents.items } } : {}),
    ...(options.stopWords === true ? { stopWords: true as const } : {}),
  };
  const running = runChat(deps);
  let id = 0;
  const say = async (text: string | null, voice: EarsVoice | undefined, how: "wake" | "follow", seconds?: number) => {
    id++;
    wake.push({ kind: "wake", id, ...(how === "follow" ? { follow: true as const } : {}) });
    await settled();
    wake.push({ kind: "done", id, answer: earsDone(id, text, voice, seconds), textMs: 500 });
    await pause(20);
    await quiet(() => events.length + asks.length + holds.length + output.length);
  };
  const finish = async () => {
    deps.conversation?.end("words");
    lines.close();
    await running;
    shown.close();
  };
  return { deps, events, asks, holds, held: () => held, output: () => output, say, wake, modeEvents, finish, asked: () => events.filter((event) => event.startsWith("ask ")) };
}

test("let's chat in your voice starts conversation mode: the glow is held as listening, and each window is 20 seconds with no Hey Jarvis", { timeout: 5_000 }, async () => {
  const chat = talkChat();
  await chat.say("Jarvis, let's chat.", phil, "wake");
  assert.ok(chat.output().includes(`Jarvis: ${conversationStartSay}\n`), chat.output());
  assert.ok(chat.output().includes(`(${conversationStartNote(chat.deps.conversation!)})`));
  assert.deepEqual(chat.asked(), [], "the start words never go to Claude");
  assert.deepEqual(chat.asks, [20]);
  assert.deepEqual(chat.holds[0], ["listening", null], "held, not the brief glow");
  assert.equal(chat.held(), 1);
  await chat.finish();
});

test("he keeps listening for as long as you keep talking, past the five follow-ups in a row, each turn routed as usual, until a quiet window ends it", { timeout: 5_000 }, async () => {
  const chat = talkChat();
  await chat.say("Let's chat.", phil, "wake");
  for (let turn = 1; turn <= 8; turn++) await chat.say(`Question ${turn}?`, phil, "follow");
  assert.deepEqual(chat.asked(), [1, 2, 3, 4, 5, 6, 7, 8].map((turn) => `ask Question ${turn}?`));
  assert.equal(chat.asks.length, 9);
  assert.ok(chat.asks.every((seconds) => seconds === 20));
  assert.equal(chat.held(), 1, "still listening");
  await chat.say(null, undefined, "follow", 20);
  assert.ok(chat.output().includes(`(${conversationEndNote("silence")})`), chat.output());
  assert.equal(chat.asks.length, 9, "no window after the quiet one");
  assert.equal(chat.held(), 0, "the glow is let go");
  assert.equal(chat.deps.conversation?.active(), false);
  await chat.finish();
});

test("in conversation mode another voice isn't taken: nothing goes to Claude, he says nothing, and listens again; your voice still is", { timeout: 5_000 }, async () => {
  const chat = talkChat();
  await chat.say("Let's chat.", phil, "wake");
  await chat.say("Turn it up, Jarvis.", stranger, "follow", 4);
  assert.deepEqual(chat.asked(), []);
  assert.ok(chat.output().includes(`(${conversationNotYoursNote})`), chat.output());
  assert.deepEqual(chat.asks, [20, 16], "their 4 seconds count as your quiet");
  await chat.say("And what about tomorrow?", undefined, "follow", 3);
  assert.deepEqual(chat.asked(), [], "a voice that wasn't checked isn't taken either");
  await chat.say("And what about tomorrow?", phil, "follow");
  assert.deepEqual(chat.asked(), ["ask And what about tomorrow?"]);
  assert.deepEqual(chat.asks, [20, 16, 13, 20]);
  await chat.finish();
});

test("conversation mode won't start without voice ID, without a voice result, or for another voice, each with its own spoken line", { timeout: 5_000 }, async () => {
  const off = talkChat({ voices: false });
  await off.say("Let's chat.", phil, "wake");
  assert.ok(off.output().includes(`Jarvis: ${conversationNoVoiceIdSay}\n`), off.output());
  assert.deepEqual([off.asks, off.holds, off.deps.conversation?.active()], [[], [], false]);
  await off.finish();
  const unchecked = talkChat();
  await unchecked.say("Let's chat.", undefined, "wake");
  assert.ok(unchecked.output().includes(`Jarvis: ${conversationUncheckedSay}\n`), unchecked.output());
  assert.deepEqual([unchecked.asks, unchecked.holds], [[], []]);
  await unchecked.finish();
  const other = talkChat();
  await other.say("Let's chat.", stranger, "wake");
  assert.ok(other.output().includes(`Jarvis: ${conversationNotYoursSay}\n`), other.output());
  assert.deepEqual([other.asks, other.holds], [[], []]);
  await other.finish();
});

test("that's all ends it out loud and lets the glow go; saying let's chat again while it's on just says so; outside it, that's all is never mind", { timeout: 5_000 }, async () => {
  const chat = talkChat();
  await chat.say("That's all.", phil, "wake");
  assert.ok(chat.output().includes(`(${neverMindNote})`), chat.output());
  await chat.say("Let's chat.", phil, "wake");
  await chat.say("Let's chat.", phil, "follow");
  assert.ok(chat.output().includes(`Jarvis: ${conversationAlreadySay}\n`));
  assert.equal(chat.deps.conversation?.active(), true);
  const before = chat.asks.length;
  await chat.say("That's all, Jarvis.", phil, "follow");
  assert.ok(chat.output().includes(`(${conversationEndNote("words")})\nJarvis: ${conversationEndSay}\n`), chat.output());
  assert.equal(chat.asks.length, before, "no window after it");
  assert.equal(chat.held(), 0);
  assert.deepEqual(chat.asked(), []);
  await chat.finish();
});

test("guest mode coming on ends it at once, drops the window already open, and it won't start again while guests are here", { timeout: 5_000 }, async () => {
  const chat = talkChat({ modes: true });
  await chat.say("Let's chat.", phil, "wake");
  chat.modeEvents.push({ kind: "mode", state: { mode: "guest", until: null, by: "phone" } });
  await pause(20);
  assert.ok(chat.output().includes(`(${conversationEndNote("guest")})`), chat.output());
  assert.equal(chat.held(), 0);
  chat.wake.push({ kind: "wake", id: 50, follow: true });
  await pause(20);
  assert.ok(chat.events.includes("drop 50"), "the window asked for before guest mode is dropped");
  await chat.say("Let's chat.", phil, "wake");
  assert.ok(chat.output().includes(`Jarvis: ${conversationGuestSay}\n`), chat.output());
  assert.equal(chat.deps.conversation?.active(), false);
  await chat.finish();
});

test("saying bedtime in conversation mode ends it, and it won't start at bedtime", { timeout: 5_000 }, async () => {
  const chat = talkChat({ modes: true });
  await chat.say("Let's chat.", phil, "wake");
  const before = chat.asks.length;
  await chat.say("Bedtime.", phil, "follow");
  assert.ok(chat.output().includes(`(${conversationEndNote("bedtime")})`), chat.output());
  assert.equal(chat.asks.length, before);
  assert.equal(chat.held(), 0);
  await chat.say("Let's chat.", phil, "wake");
  assert.ok(chat.output().includes(`Jarvis: ${conversationBedtimeSay}\n`), chat.output());
  await chat.finish();
});

test("Jarvis, stop still cuts him off in conversation mode, asking nothing, and he goes on listening", { timeout: 5_000 }, async () => {
  const chat = talkChat({ stopWords: true });
  await chat.say("Let's chat.", phil, "wake");
  await chat.say("Stop.", phil, "wake");
  assert.ok(chat.output().includes(`(${stoppedNote})`), chat.output());
  assert.deepEqual(chat.asked(), []);
  assert.deepEqual(chat.asks, [20, 20]);
  assert.equal(chat.deps.conversation?.active(), true);
  await chat.finish();
});

test("when ears won't open the window, conversation mode ends and says why", { timeout: 5_000 }, async () => {
  const chat = talkChat();
  await chat.say("Let's chat.", phil, "wake");
  chat.wake.push({ kind: "no follow-up", why: "ears is muted" });
  await pause(20);
  assert.ok(chat.output().includes(`(${noFollowUpNote("ears is muted")})\n  (${conversationEndNote("ears")})`), chat.output());
  assert.equal(chat.held(), 0);
  await chat.finish();
});

test("with conversation mode off, let's chat is an ordinary question for Claude", { timeout: 5_000 }, async () => {
  const chat = talkChat();
  chat.deps.conversation = undefined;
  await chat.say("Let's chat.", phil, "wake");
  assert.deepEqual(chat.asked(), ["ask Let's chat."]);
  await chat.finish();
});
