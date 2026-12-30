import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, type ChatDeps, type NewChat } from "./chat.js";
import { buttonsBackNote, lookingAsk, type GadgetEvent } from "./gadget-buttons.js";
import { lookingIn, lookingQuestion, type LookingView } from "./looking.js";
import type { ModeEvent, ModeHub, ModeState } from "./modes.js";
import type { SpeechReport } from "./speech-queue.js";
import { noVolumes, type Volumes } from "./volumes.js";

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

function quietSession(): AgentSession {
  let stopped: string | null = null;
  return {
    async ask() {
      throw new Error("he isn't asked anything here");
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

function heard(spoken: string[]): AnswerSpeech {
  const report = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, stopped: false } as unknown as SpeechReport;
  return { text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => {}, finish: () => false, done: () => Promise.resolve(), report: () => report };
}

function buttonChat(more: { looking?: LookingView; refuse?: true | (() => boolean); gate?: Promise<void>; clock?: () => Date } = {}) {
  const asked: string[] = [];
  let follows = 0;
  const answering: AgentSession = {
    async ask(question, listener = {}) {
      asked.push(question);
      await more.gate;
      listener.text?.("It's the weather page.");
      return { text: "It's the weather page.", firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => null,
    close() {},
  };
  const lines = channel<string>();
  const news = channel<GadgetEvent>();
  const modeEvents = channel<ModeEvent>();
  const spoken: string[] = [];
  const done: string[] = [];
  const levels: number[] = [];
  let saved: Volumes = noVolumes;
  let output = "";
  let n = 0;
  const hub: ModeHub = { get: async () => Promise.reject(new Error("unused")), set: async (mode, until, by) => ({ mode, until: until?.toISOString() ?? null, by }), schedule: async () => {} };
  const fresh = (): NewChat => ({ session: more.looking === undefined ? quietSession() : answering, record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [] });
  const deps: ChatDeps = {
    lines: lines.items,
    session: more.looking === undefined ? quietSession() : answering,
    ...(more.looking === undefined ? {} : { looking: { gather: async () => more.looking ?? null }, followUp: { seconds: 5, gapMs: 1, ask: () => void follows++ } }),
    ...(more.clock === undefined ? {} : { clock: more.clock }),
    write: (text) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 1000,
    speak: () => heard(spoken),
    volumes: { usual: 60, store: { load: async () => saved, save: async (volumes) => void (saved = volumes) }, set: async (level) => void levels.push(level) },
    gadgetButtons: { events: news.items, done: async (id, outcome, level = null) => (done.push(`${id} ${outcome}${level === null ? "" : ` ${level}`}`), more.refuse === undefined ? true : more.refuse === true ? false : !more.refuse()), holding: () => null, closed: Promise.resolve() },
    modes: { hub, events: modeEvents.items },
    newChat: async () => fresh(),
    guest: { open: async () => fresh() },
  };
  const running = runChat(deps);
  return {
    spoken,
    done,
    asked,
    follows: () => follows,
    levels,
    saved: () => saved,
    output: () => output,
    async press(what: "stop-talking" | "louder" | "quieter" | "looking" | "say", at = Date.now(), words?: string) {
      const id = (++n).toString(16).padStart(16, "0");
      news.push({ kind: "gadget button", id, what, at, ...(words === undefined ? {} : { words }) });
      await settled();
      return id;
    },
    async note(line: string) {
      news.push({ kind: "gadget note", line });
      await settled();
    },
    async mode(state: ModeState) {
      modeEvents.push({ kind: "mode", state });
      await settled();
    },
    line(text: string) {
      lines.push(text);
    },
    async end() {
      lines.close();
      await running;
    },
  };
}

test("a gadget's louder and quieter change his volume through the chat's own volume code, say the line it says by voice and tell the hub the level", { timeout: 5_000 }, async () => {
  const chat = buttonChat();
  await settled();
  const first = await chat.press("louder");
  assert.deepEqual([chat.done, chat.saved().answers, chat.levels.at(-1), chat.spoken.at(-1)], [[`${first} done 70`], 70, 70, "Louder: 70."]);
  const second = await chat.press("quieter");
  assert.deepEqual([chat.done.at(-1), chat.saved().answers, chat.spoken.at(-1)], [`${second} done 60`, 60, "Quieter: 60."]);
  const stop = await chat.press("stop-talking");
  assert.match(chat.done.at(-1) ?? "", new RegExp(`^${stop} (done|nothing)$`));
  const late = await chat.press("louder", Date.now() - 60_000);
  assert.deepEqual([chat.done.some((line) => line.startsWith(late)), chat.saved().answers], [false, 60], "a press from a minute ago is dropped");
  await chat.note(buttonsBackNote);
  assert.ok(chat.output().includes(`(${buttonsBackNote})`));
  await chat.end();
});

test("in guest mode a gadget can't change his volume, and the poller's notes aren't shown", { timeout: 5_000 }, async () => {
  const chat = buttonChat();
  await settled();
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  const before = chat.output().length;
  const id = await chat.press("louder");
  await chat.note(buttonsBackNote);
  assert.deepEqual([chat.done, chat.saved().answers], [[`${id} guest`], null]);
  assert.equal(chat.output().slice(before).includes(buttonsBackNote), false);
  await chat.end();
});

test("a gadget's Tell me more is answered exactly as what am I looking at is when it's heard in the room, with no microphone opened before or after", { timeout: 5_000 }, async () => {
  const view: LookingView = { page: { id: "weather", title: "The weather", folder: "Your day", about: "The forecast for today.", private: false }, guest: false };
  assert.equal(lookingIn(lookingAsk), true, "the button's words are words he already listens for");
  const chat = buttonChat({ looking: view });
  await settled();
  const id = await chat.press("looking");
  assert.deepEqual(chat.done, [`${id} done`]);
  assert.equal(chat.asked.length, 1);
  assert.ok(chat.asked[0].startsWith(lookingQuestion(lookingAsk, view)), chat.asked[0]);
  assert.ok(chat.output().includes("(what's on the wall: weather)"), chat.output());
  assert.equal(chat.spoken.join(" "), "It's the weather page.");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(chat.follows(), 0, "a button's question never opens the microphone for a follow-up");
  const late = await chat.press("looking", Date.now() - 60_000);
  assert.deepEqual([chat.done.some((line) => line.startsWith(late)), chat.asked.length], [false, 1], "a press from a minute ago is dropped, never asked late");
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  await chat.press("looking");
  assert.equal(chat.asked.length, 2);
  assert.ok(chat.asked[1].startsWith(lookingQuestion(lookingAsk, { guest: true, page: { ...view.page, private: true } as LookingView["page"] })), chat.asked[1]);
  await chat.end();

  const dropped = buttonChat({ looking: view, refuse: true });
  await settled();
  await dropped.press("looking");
  assert.deepEqual([dropped.done.length, dropped.asked.length], [1, 0], "a press the hub has already dropped is never answered late");
  await dropped.end();

  const none = buttonChat();
  await settled();
  const lost = await none.press("looking");
  assert.deepEqual(none.done, [`${lost} failed`], "a chat that can't ask the hub what's on the wall says so");
  await none.end();
});

test("a press that arrives while he is working out an answer waits for him, and by then the hub has dropped it: he is told so, and neither hushes himself nor changes his volume late", { timeout: 5_000 }, async () => {
  const view: LookingView = { page: { id: "weather", title: "The weather", folder: "Your day", about: "The forecast for today.", private: false }, guest: false };
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let dropped = false;
  const chat = buttonChat({ looking: view, gate, refuse: () => dropped });
  await settled();
  chat.line("What's the weather doing?");
  await settled();
  assert.equal(chat.asked.length, 1, "he is in the middle of a turn");
  const levels = chat.levels.length;
  const stop = await chat.press("stop-talking");
  const louder = await chat.press("louder");
  assert.equal(chat.done.length, 0, "nothing is done, and the hub is told nothing, while the turn has him");
  dropped = true;
  open();
  await settled();
  await settled();
  assert.deepEqual(chat.done.map((line) => line.split(" ")[0]), [stop, louder], "once he's free he offers each to the hub, which had dropped them");
  assert.deepEqual([chat.saved().answers, chat.levels.length], [null, levels], "so his volume is where it was");
  dropped = false;
  const again = await chat.press("louder");
  assert.deepEqual([chat.done.at(-1), chat.saved().answers], [`${again} done 70`, 70], "and a press he is free for is done at once");
  await chat.end();
});

test("an example picked on Ask Jarvis is done just as if he'd heard it, one of his own phrases or a question, with no microphone opened after", { timeout: 5_000 }, async () => {
  const chat = buttonChat({ looking: { page: null, guest: false } as unknown as LookingView, clock: () => new Date("2026-05-12T17:24:00Z") });
  await settled();
  const time = await chat.press("say", Date.now(), "What's the time?");
  assert.deepEqual([chat.done, chat.asked], [[`${time} done`], []], "a phrase he knows never goes to Claude");
  assert.match(chat.spoken.at(-1) ?? "", /18:24|6:24/);
  const pump = await chat.press("say", Date.now(), "How does a heat pump work?");
  assert.deepEqual([chat.done.at(-1), chat.asked.length], [`${pump} done`, 1]);
  assert.match(chat.asked[0], /How does a heat pump work\?/);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(chat.follows(), 0);
  const late = await chat.press("say", Date.now() - 60_000, "How does a heat pump work?");
  assert.deepEqual([chat.done.some((line) => line.startsWith(late)), chat.asked.length], [false, 1]);
  const none = await chat.press("say");
  assert.deepEqual([chat.done.at(-1), chat.asked.length], [`${none} failed`, 1]);
  await chat.end();

  const dropped = buttonChat({ looking: { page: null, guest: false } as unknown as LookingView, refuse: true });
  await settled();
  await dropped.press("say", Date.now(), "How does a heat pump work?");
  assert.equal(dropped.asked.length, 0, "one the hub has given up on isn't done late");
  await dropped.end();
});

test("an example that starts guest mode starts it, as saying it would", { timeout: 5_000 }, async () => {
  const chat = buttonChat({ looking: { page: null, guest: false } as unknown as LookingView });
  await settled();
  await chat.press("say", Date.now(), "Guest mode");
  await chat.press("louder");
  assert.match(chat.done.at(-1) ?? "", / guest$/);
  await chat.end();
});
