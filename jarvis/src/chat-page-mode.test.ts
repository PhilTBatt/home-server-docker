import { misheardMineSay, misheardUnjudgedSay } from "./hearing.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import { neverMindNote, noFollowUpNote, runChat, type ChatDeps } from "./chat.js";
import { pageModeEndIn, pageModeStartIn, type PageMode, type PageModeReply, type PageModeStop } from "./page-mode.js";
import type { EarsAnswer, EarsVoice } from "./ears-client.js";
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

type Options = { voices?: boolean; modes?: boolean; stopWords?: boolean; scripts?: Record<string, Script>; extra?: Partial<ChatDeps> };

function fakePageMode(calls: string[]): PageMode {
  let on = false;
  const reply = (say: string | null, listen: boolean): PageModeReply => ({ say, listen });
  return {
    listenSeconds: 20,
    active: () => on,
    startIn: pageModeStartIn,
    endIn: pageModeEndIn,
    start: async (topic) => (calls.push(`start ${topic}`), (on = true), reply("Making it now.", true)),
    heard: async (text, owner) => (calls.push(`heard ${owner ? "owner" : "other"}: ${text}`), reply(null, true)),
    silence: () => (calls.push("silence"), reply(null, true)),
    listen: () => void calls.push("listen"),
    stop: (why: PageModeStop) => (calls.push(`stop ${why}`), (on = false), reply(null, false)),
    close: () => {},
  };
}

function talkChat(options: Options = {}) {
  const events: string[] = [];
  const pageCalls: string[] = [];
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
    pageMode: fakePageMode(pageCalls),
    ...(options.voices === false ? {} : { voices: { other: "answer" as const } }),
    ...(options.modes === true ? { modes: { hub, events: modeEvents.items } } : {}),
    ...(options.stopWords === true ? { stopWords: true as const } : {}),
    ...options.extra,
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
    lines.close();
    await running;
    shown.close();
  };
  return { deps, events, pageCalls, asks, holds, held: () => held, output: () => output, say, wake, modeEvents, finish, asked: () => events.filter((event) => event.startsWith("ask ")) };
}

test("in page-making mode, another voice saying keep this page or a mode word changes nothing and doesn't end it; your voice does", { timeout: 5_000 }, async () => {
  const chat = talkChat({ modes: true });
  await chat.say("Let's make a page about volcanoes.", phil, "wake");
  assert.deepEqual(chat.pageCalls.slice(0, 1), ["start volcanoes"]);
  await chat.say("Keep this page.", stranger, "follow");
  await chat.say("Gaming mode.", stranger, "follow");
  assert.equal(chat.deps.pageMode?.active(), true, "still making the page");
  assert.ok(chat.pageCalls.includes("heard other: Keep this page."), chat.pageCalls.join(" | "));
  assert.ok(chat.pageCalls.includes("heard other: Gaming mode."), chat.pageCalls.join(" | "));
  assert.equal(chat.pageCalls.some((call) => call.startsWith("stop")), false);
  await chat.say("Keep this page.", phil, "follow");
  assert.ok(chat.pageCalls.includes("stop word"), chat.pageCalls.join(" | "));
  assert.equal(chat.deps.pageMode?.active(), false);
  await chat.finish();
});

test("in page-making mode without voice ID, keep this page ends it whoever says it, as before", { timeout: 5_000 }, async () => {
  const chat = talkChat({ voices: false });
  await chat.say("Let's make a page about volcanoes.", undefined, "wake");
  await chat.say("Keep this page.", undefined, "follow");
  assert.ok(chat.pageCalls.includes("stop word"), chat.pageCalls.join(" | "));
  await chat.finish();
});

test("in page-making mode with careful hearing on, a thinking sound or a yes-noise is a noise, not a change to the page, and a quiet gap doesn't start a fresh chat under it", { timeout: 5_000 }, async () => {
  let at = Date.parse("2026-12-08T20:00:00Z");
  const opened: string[] = [];
  const chat = talkChat({
    extra: {
      carefulHearing: true,
      clock: () => new Date(at),
      freshChat: { afterMs: 3 * 3_600_000, longAt: 80_000 },
      newChat: async () => {
        opened.push("new");
        throw new Error("no new chat in the middle of a page");
      },
    },
  });
  await chat.say("What's the weather like?", phil, "wake");
  await chat.say("Let's make a page about volcanoes.", phil, "wake");
  for (const noise of ["Hmm.", "Uh.", "Uh-huh.", "Mm-hmm."]) await chat.say(noise, phil, "follow");
  assert.deepEqual(chat.pageCalls.filter((call) => call.startsWith("heard")), [], chat.pageCalls.join(" | "));
  at += 11 * 3_600_000;
  await chat.say("Make the title bigger.", phil, "follow");
  assert.deepEqual(chat.pageCalls.filter((call) => call.startsWith("heard")), ["heard owner: Make the title bigger."]);
  assert.deepEqual(opened, []);
  assert.equal(chat.deps.pageMode?.active(), true);
  await chat.finish();
});

test("in page-making mode with careful hearing on, you misheard me gets its answer and he goes on listening for the page, whether or not the voice could be checked", { timeout: 5_000 }, async () => {
  const chat = talkChat({ extra: { carefulHearing: true } });
  await chat.say("Let's make a page about volcanoes.", phil, "wake");
  await chat.say("Make the tile digger.", phil, "follow");
  const listens = () => chat.pageCalls.filter((call) => call === "listen").length;
  const before = listens();
  await chat.say("You misheard me.", phil, "follow");
  assert.ok(chat.output().includes(`Jarvis: ${misheardMineSay}`), chat.output());
  assert.equal(listens(), before + 1, `he listens again for what to put right: ${chat.pageCalls.join(" | ")}`);
  assert.deepEqual(chat.pageCalls.filter((call) => call.startsWith("heard")), ["heard owner: Make the tile digger."], "and the words aren't a change to the page");
  await chat.say("You misheard me.", undefined, "follow");
  assert.ok(chat.output().includes(`Jarvis: ${misheardUnjudgedSay}`), chat.output());
  assert.equal(listens(), before + 2, chat.pageCalls.join(" | "));
  assert.equal(chat.asks.length, 0, "the page's own listen, not an ordinary follow-up window");
  assert.equal(chat.deps.pageMode?.active(), true);
  await chat.finish();
});
