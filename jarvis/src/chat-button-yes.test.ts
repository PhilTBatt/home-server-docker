import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentSession, AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { buttonGateOn } from "./button-may.js";
import { createButtonYes, pressedNote } from "./button-yes.js";
import { confirmNotes, runChat, type ChatDeps } from "./chat.js";
import type { EarsAnswer, EarsVoice } from "./ears-client.js";
import { watchGadgetButtons, type ButtonReply } from "./gadget-buttons.js";
import { createPcGate } from "./pc-tools.js";
import type { PhoneDesk, PhoneEvent, PhoneRequest } from "./phone.js";
import type { SpeechReport } from "./speech-queue.js";
import { yesStoppedWhy, type YesListened } from "./spoken-yes.js";
import type { Talk } from "./talk.js";
import type { WakeEvent } from "./wake.js";
import { createWall, type WallExtra, type WallReport, type WallYes } from "./wall.js";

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
  return { items: read(), push: (item: T) => (waiting.push(item), wake()), close: () => ((over = true), wake()) };
}

const phil: EarsVoice = { who: null, owner: true, score: 0.84 };
const stranger: EarsVoice = { who: null, owner: false, score: 0.31 };
const speechReport: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
const over = Promise.resolve();
const recording: PhoneRequest = { id: "00000000000000a1", audio: new Uint8Array(32_000) };

type Ask = { read?: string[]; tool: string; input?: unknown };

function pressedChat(plan: Record<string, Ask>, options: { takes?: readonly WallExtra[]; voices?: true; phoneSays?: string } = {}) {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const phoneEvents = channel<PhoneEvent>();
  const closing = new AbortController();
  const answers: boolean[] = [];
  const listens: AbortSignal[] = [];
  const typed: { signal: AbortSignal; answer(given: string | null): void }[] = [];
  const reports: WallReport[] = [];
  const phoneAsks: unknown[] = [];
  const phoneAnswers: ("yes" | "no")[] = [];
  const told: string[] = [];
  const presses: ButtonReply[] = [];
  let wakePress = () => {};
  let output = "";
  let waiting: PhoneRequest | null = null;
  const pc = createPcGate();
  const buttonYes = createButtonYes(buttonGateOn(pc));
  const buttons = watchGadgetButtons({
    ask: async (signal) => {
      while (presses.length === 0 && !signal.aborted) await new Promise<void>((resolve) => ((wakePress = resolve), signal.addEventListener("abort", () => resolve(), { once: true })));
      if (signal.aborted) throw new Error("closing");
      return presses.shift() as ButtonReply;
    },
    tell: async (id, outcome) => (told.push(`${id.slice(-1)} ${outcome}`), 200),
    ears: null,
    yes: buttonYes,
    signal: closing.signal,
    wait: async () => {},
  });
  const session: AgentSession = {
    async ask(question: string, listener: AnswerListener = {}) {
      const [, ask] = Object.entries(plan).find(([words]) => question.includes(words)) ?? assert.fail(question);
      for (const tool of ask.read ?? []) listener.tool?.(tool, {});
      listener.tool?.(ask.tool, ask.input ?? {});
      answers.push((await listener.confirm?.(ask.tool, ask.input ?? {})) === true);
      listener.text?.("Right.");
      return { text: "Right.", firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => null,
    close() {},
  };
  const speech = (): AnswerSpeech => ({ text: () => {}, gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => {}, finish: () => false, done: () => over, report: () => speechReport, quiet: () => true });
  const talk: Talk = { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 20 }), send: async () => ({ ok: false, why: "unused" }), drop: async () => null };
  const wall = createWall({ send: async (report) => (reports.push(report), options.takes ?? ["using", "yes", "button"]), gapMs: 0, heartbeatMs: 60_000 });
  const desk: PhoneDesk = { next: async () => Promise.reject(new Error("unused")), heard: async () => {}, reply: async () => {}, failed: async () => {}, ask: async (_id, _question, _signal, button) => void phoneAsks.push(button), answer: async () => phoneAnswers.shift() ?? null, withdraw: async () => {}, voice: async () => {}, voiceDone: async () => {}, noVoice: async () => {} };
  const deps: ChatDeps = {
    lines: lines.items,
    session,
    write: (text) => void (output += text),
    prompt: () => {},
    questionTimeoutMs: 5000,
    record: async () => {},
    talk,
    closing: closing.signal,
    wake: wake.items,
    speak: speech,
    wall: wall.chat,
    followUp: { seconds: 5, ask: () => {}, gapMs: 0 },
    pc,
    buttonYes,
    gadgetButtons: buttons,
    ...(options.voices === true ? { voices: { other: "answer" as const } } : {}),
    confirm: (_prompt, signal) =>
      new Promise((resolve) => {
        typed.push({ signal, answer: resolve });
        signal.addEventListener("abort", () => resolve(null), { once: true });
      }),
    spokenYes: { gapMs: 0, checkMs: 1, quietMs: 40, busy: () => false, listen: (_ms, signal) => (listens.push(signal), new Promise<YesListened>((resolve) => signal.addEventListener("abort", () => resolve({ kind: "none", why: yesStoppedWhy }), { once: true }))) },
    phone: { news: { events: phoneEvents.items, take: () => { const taken = waiting; waiting = null; return taken; } }, desk, hear: async () => options.phoneSays ?? "", voice: null, mode: async () => "normal", askPollMs: 1, askMs: 1_000 },
  };
  const running = wall.ready().then(() => runChat(deps));
  let pressed = 0;
  const up = (): WallYes | undefined => reports.at(-1)?.yes;
  const reached = async (count: number) => {
    await until(() => typed.length === count, "the question");
    await until(() => reports.at(-1)?.activity === "needs", "the wall to hear of it");
  };
  return {
    answers, listens, typed, reports, phoneAsks, phoneAnswers, told, up, reached,
    output: () => output,
    type: (text: string) => lines.push(text),
    async say(text: string, voice: EarsVoice = phil) {
      wake.push({ kind: "wake", id: 1 });
      await pause(1);
      const last: EarsAnswer["last"] = { seconds: 2, reason: "it went quiet", text, textProblem: null, voice };
      wake.push({ kind: "done", id: 1, answer: { status: 200, state: "idle", reason: null, error: null, seconds: null, lastId: 1, last }, textMs: 3 });
    },
    fromPhone() {
      waiting = recording;
      phoneEvents.push({ kind: "phone" });
    },
    async press(what: "yes" | "no", question: string | undefined) {
      const before = told.length;
      presses.push({ status: 200, fields: { ask: { id: `000000000000000${++pressed}`, what, talk: null, question }, live: null, talkOn: false } });
      wakePress();
      await until(() => told.length > before, "Jarvis to tell the hub");
    },
    async end() {
      lines.close();
      wake.close();
      phoneEvents.close();
      closing.abort();
      wall.close();
      await running;
      await buttons.closed;
    },
  };
}

test("asked out loud, a press on a controller is his yes: the listening and the typed prompt both end, the hub is told, and the wall had the question's id and nothing about what it is", { timeout: 10_000 }, async () => {
  const chat = pressedChat({ "Scan the library": { tool: "scan_library" } });
  await chat.say("Scan the library.");
  await chat.reached(1);
  await until(() => chat.listens.length === 1, "the listening");
  await until(() => chat.up()?.ms === 10_000, "the ring");
  const { id, ...rest } = chat.up() as WallYes;
  assert.match(String(id), /^[0-9a-f]{16}$/);
  assert.deepEqual(rest, { counts: "voice", from: "room", ms: 10_000, button: true });
  assert.doesNotMatch(JSON.stringify(chat.reports), /scan_library|Jarvis wants/, "never the tool's name or the question");
  await chat.press("yes", id);
  await until(() => chat.answers.length === 1, "the answer");
  assert.deepEqual([chat.answers, chat.told, chat.listens[0].aborted, chat.typed[0].signal.aborted], [[true], ["1 done"], true, true]);
  assert.ok(chat.output().includes(`  (${pressedNote})\n  (${confirmNotes.yes})\n`), chat.output());
  await chat.press("no", id);
  assert.deepEqual([chat.told, chat.answers], [["1 done", "2 late"], [true]], "one answer for each question");
  await chat.end();
});

test("typed, a press answers too, and a no is a no; one that comes after he typed is late, and so is one for another question", { timeout: 10_000 }, async () => {
  const chat = pressedChat({ "Scan the library": { tool: "scan_library" }, "Film scene": { tool: "set_scene", input: { scene: "film" } } });
  chat.type("Scan the library");
  await chat.reached(1);
  const first = chat.up()?.id;
  assert.deepEqual([chat.up()?.counts, chat.up()?.button, chat.listens.length], ["typed", true, 0]);
  await chat.press("yes", "ffffffffffffffff");
  assert.deepEqual([chat.told, chat.answers], [["1 late"], []]);
  await chat.press("no", first);
  await until(() => chat.answers.length === 1, "the no");
  assert.ok(chat.output().includes(`  (${pressedNote})\n  (${confirmNotes.no})\n`), chat.output());
  chat.type("Film scene");
  await chat.reached(2);
  const second = chat.up()?.id;
  assert.notEqual(second, first);
  chat.typed[1].answer("yes");
  await until(() => chat.answers.length === 2, "the typed yes");
  await chat.press("no", second);
  assert.deepEqual([chat.answers, chat.told], [[false, true], ["1 late", "2 done", "3 late"]]);
  await chat.end();
});

test("a door takes a press's no and never its yes, and Jarvis says so himself even when the hub passes one on", { timeout: 10_000 }, async () => {
  const chat = pressedChat({ "Open the door": { tool: "open_door" } });
  await chat.say("Open the door.");
  await chat.reached(1);
  assert.equal(chat.up()?.button, false);
  await chat.press("yes", chat.up()?.id);
  await pause(20);
  assert.deepEqual([chat.told, chat.answers, chat.listens[0]?.aborted ?? false], [["1 refused"], [], false], "he's still waiting for his voice");
  await chat.press("no", chat.up()?.id);
  await until(() => chat.answers.length === 1, "the no");
  assert.deepEqual([chat.told, chat.answers], [["1 refused", "2 done"], [false]]);
  await chat.end();
});

test("once words from outside the house have been read, no button says yes for the rest of that chat, and nor does one to a question in somebody else's voice", { timeout: 10_000 }, async () => {
  const chat = pressedChat({ "what's on today": { read: ["mcp__hub__get_calendar"], tool: "set_scene" }, "Film scene": { read: ["mcp__hub__get_scenes"], tool: "set_scene" } });
  for (const [at, words, may] of [[1, "Film scene", true], [2, "what's on today", false], [3, "Film scene", false]] as const) {
    chat.type(words);
    await chat.reached(at);
    assert.equal(chat.up()?.button, may, `${at}: ${words}`);
    await chat.press("yes", chat.up()?.id);
    if (!may) chat.typed[at - 1].answer("yes");
    await until(() => chat.answers.length === at, "the answer");
  }
  assert.deepEqual(chat.told, ["1 done", "2 refused", "3 refused"]);
  await chat.end();
  const other = pressedChat({ "Film scene": { tool: "set_scene" } }, { voices: true });
  await other.say("Film scene", stranger);
  await other.reached(1);
  assert.equal(other.up()?.button, false);
  await other.press("no", other.up()?.id);
  await until(() => other.answers.length === 1, "the answer");
  await other.end();
});

test("a question from the phone carries whether a button may answer it to the phone, by the same list, and gives the TV nothing to press", { timeout: 10_000 }, async () => {
  for (const [tool, button] of [["scan_library", true], ["restart_apps", false]] as const) {
    const chat = pressedChat({ "do it": { tool } }, { phoneSays: "do it" });
    chat.fromPhone();
    await until(() => chat.phoneAsks.length === 1, "the phone to be asked");
    assert.deepEqual(chat.phoneAsks, [button], tool);
    await until(() => chat.up() !== undefined, "the wall");
    assert.deepEqual(chat.up(), { counts: "phone", from: "phone", ms: 60_000 }, tool);
    chat.phoneAnswers.push("yes");
    await until(() => chat.answers.length === 1, "the answer");
    assert.deepEqual(chat.answers, [true], `${tool}: his own tap on the phone still answers either`);
    await chat.end();
  }
});

test("a hub that hasn't said it takes a button's yes is told of the question as before, with no id", { timeout: 10_000 }, async () => {
  const chat = pressedChat({ "Scan the library": { tool: "scan_library" } }, { takes: ["using", "yes"] });
  chat.type("Scan the library");
  await chat.reached(1);
  await until(() => chat.up() !== undefined, "the yes");
  assert.deepEqual(chat.up(), { counts: "typed", from: "room", ms: null });
  chat.typed[0].answer("yes");
  await until(() => chat.answers.length === 1, "the answer");
  await chat.end();
});
