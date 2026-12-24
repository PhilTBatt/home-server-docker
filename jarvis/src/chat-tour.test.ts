import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, type ChatDeps, type NewChat } from "./chat.js";
import { pageHellos, pagePutUp, type WallPageWords } from "./code-words.js";
import { stoppedNote } from "./interrupt.js";
import type { ModeEvent, ModeHub } from "./modes.js";
import { pinWordIn } from "./pin-words.js";
import type { SpeechReport } from "./speech-queue.js";
import type { TourEvent } from "./tour-voice.js";
import type { WakeEvent } from "./wake.js";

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

function heard(spoken: string[], over: Promise<void> = Promise.resolve()): AnswerSpeech {
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false } as SpeechReport;
  return { text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => {}, finish: () => false, done: () => over, report: () => report };
}

const pages: WallPageWords[] = [{ id: "showoff", title: "Show off", say: ["show off", "show them what you can do"], private: false }, { id: "ask", title: "Ask Jarvis", say: ["show mum"], private: false }, { id: "weather", title: "The weather", say: ["show me the weather"], private: false }];

function tourChat(options: { fails?: true; sets?: true; replaced?: true } = {}) {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const tourEvents = channel<TourEvent>();
  const modeEvents = channel<ModeEvent>();
  const did: string[] = [];
  const spoken: string[] = [];
  const written: string[] = [];
  let line: string | null = null;
  let going = false;
  let id = 0;
  let over: Promise<void> | undefined;
  const hub: ModeHub = { get: async () => Promise.reject(new Error("unused")), set: async (mode, until, by) => ({ mode, until: until?.toISOString() ?? null, by }), schedule: async () => {} };
  const fresh = (): NewChat => ({ session: quietSession(), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [] });
  const deps: ChatDeps = {
    lines: lines.items,
    session: quietSession(),
    write: (text) => void written.push(text),
    prompt: () => {},
    questionTimeoutMs: 1000,
    speak: () => heard(spoken, over),
    wake: wake.items,
    talk: { check: async () => "", start: async () => ({ ok: true, id: 1 }), send: async () => ({ ok: false, why: "unused" }), drop: async () => null },
    stopWords: true,
    pageWords: () => pages,
    wallWords: {
      page: async (page) => (did.push(`page ${page}`), options.fails === true ? { say: "I couldn't put that on the wall." } : { say: pageHellos[page] ?? "It's on the wall.", did: pagePutUp(page) }),
      back: async () => (did.push("back"), { say: "Back to the main page." }),
      close: async (page) => (did.push(`close ${page}`), options.replaced === true ? "another page" : { say: "Back to the main page." }),
      ...(options.sets === undefined ? {} : { show: async () => ({ say: "unused" }), control: async () => "no show" as const }),
    },
    tour: {
      events: tourEvents.items,
      start: () => {
        going = true;
        did.push("tour on");
      },
      stop: () => {
        if (going) did.push("tour off");
        going = false;
      },
      running: () => going,
      take() {
        const told = line;
        line = null;
        return told;
      },
    },
    pins: { wordIn: (said) => pinWordIn(said, pages, false), act: async (word) => (did.push(`pin ${word.kind}`), { say: "Done." }) },
    modes: { hub, events: modeEvents.items },
    newChat: async () => fresh(),
    guest: { open: async () => fresh() },
  };
  const running = runChat(deps);
  return {
    did,
    spoken,
    written,
    async hear(text: string) {
      id++;
      wake.push({ kind: "wake", id });
      await settled();
      wake.push({ kind: "done", id, answer: { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3.4, reason: "it went quiet for 1.5 seconds after you spoke", text, textProblem: null } }, textMs: 900 });
      await settled();
    },
    speaking(until: Promise<void> | undefined) {
      over = until;
    },
    async listen() {
      wake.push({ kind: "wake", id: ++id });
      await settled();
    },
    async stopUp(words: string) {
      line = words;
      tourEvents.push({ kind: "tour" });
      await settled();
    },
    async guest() {
      modeEvents.push({ kind: "mode", state: { mode: "guest", until: null, by: "phone" } });
      await settled();
    },
    async end() {
      lines.close();
      wake.close();
      await running;
    },
  };
}

test("show off puts the tour up, says hello, then says each stop's line as it comes", { timeout: 5_000 }, async () => {
  const chat = tourChat();
  await chat.hear("Show them what you can do.");
  assert.deepEqual(chat.did, ["page showoff", "tour on"]);
  assert.deepEqual(chat.spoken, [pageHellos.showoff]);
  await chat.stopUp("This is my memory.");
  await chat.stopUp("This is my city.");
  assert.deepEqual(chat.spoken.slice(1), ["This is my memory.", "This is my city."]);
  await chat.end();
});

test("it's the same in guest mode, since the tour holds nothing private", { timeout: 5_000 }, async () => {
  const chat = tourChat();
  await chat.guest();
  const before = chat.spoken.length;
  await chat.hear("Show off.");
  await chat.stopUp("This is my memory.");
  assert.deepEqual(chat.spoken.slice(before), [pageHellos.showoff, "This is my memory."]);
  await chat.end();
});

test("stop, back and another page each end it, and stop with no tour is as it was", { timeout: 5_000 }, async () => {
  for (const sets of [undefined, true as const]) {
    const chat = tourChat({ sets });
    await chat.hear("Show off.");
    await chat.hear("Stop.");
    assert.deepEqual(chat.did, ["page showoff", "tour on", "tour off", "close showoff"], `stop, with page sets ${sets === true ? "on" : "off"}`);
    assert.equal(chat.spoken.at(-1), "Back to the main page.");
    const said = chat.spoken.length;
    await chat.hear("Stop.");
    assert.deepEqual([chat.did.length, chat.spoken.length], [4, said], "nothing to stop");
    await chat.end();
  }
  const chat = tourChat();
  await chat.hear("Show off.");
  await chat.hear("Stop the tour.");
  assert.deepEqual(chat.did.splice(0), ["page showoff", "tour on", "back", "tour off"]);
  await chat.hear("Show off.");
  await chat.hear("Show me the weather.");
  assert.deepEqual(chat.did, ["page showoff", "tour on", "page weather", "tour off"]);
  await chat.end();
});

test("show mum doesn't start the spoken tour, and neither does a page that couldn't be opened", { timeout: 5_000 }, async () => {
  const chat = tourChat();
  await chat.hear("Show mum.");
  assert.deepEqual(chat.did, ["page ask"]);
  assert.deepEqual(chat.spoken, [pageHellos.ask]);
  await chat.end();
  const failing = tourChat({ fails: true });
  await failing.hear("Show off.");
  assert.deepEqual(failing.did, ["page showoff"]);
  await failing.end();
});

test("a stop's line isn't said over someone who's talking to him", { timeout: 5_000 }, async () => {
  const chat = tourChat();
  await chat.hear("Show off.");
  await chat.listen();
  await chat.stopUp("This is my memory.");
  assert.deepEqual(chat.spoken, [pageHellos.showoff]);
  await chat.end();
});

test("a stop's line never cuts off what he's still saying: it's dropped, and the next one is said", { timeout: 5_000 }, async () => {
  const chat = tourChat();
  let finished = () => {};
  chat.speaking(new Promise((resolve) => (finished = resolve)));
  await chat.hear("Show off.");
  await chat.stopUp("This is my memory.");
  assert.deepEqual(chat.spoken, [pageHellos.showoff]);
  finished();
  await settled();
  await chat.stopUp("This is my city.");
  assert.deepEqual(chat.spoken, [pageHellos.showoff, "This is my city."]);
  await chat.end();
});

test("stop with another page up in the tour's place leaves that page alone and only stops him talking", { timeout: 5_000 }, async () => {
  for (const sets of [undefined, true as const]) {
    const chat = tourChat({ sets, replaced: true });
    await chat.hear("Show off.");
    await chat.hear("Stop.");
    assert.deepEqual(chat.did, ["page showoff", "tour on", "tour off", "close showoff"], `with page sets ${sets === true ? "on" : "off"}`);
    assert.deepEqual(chat.spoken, [pageHellos.showoff]);
    assert.ok(chat.written.includes(`  (${stoppedNote})\n`));
    await chat.end();
  }
});

test("keeping a page up starts it again on the wall, so it ends the spoken tour; letting go and a word a guest is refused don't", { timeout: 5_000 }, async () => {
  for (const [said, kind] of [["Keep this up.", "keep"], ["Keep this up for 20 minutes.", "for"], ["Keep the weather up until 11 tonight.", "until"], ["Keep the trains up till I leave.", "leave"]]) {
    const chat = tourChat();
    await chat.hear("Show off.");
    await chat.hear("Let it go.");
    assert.deepEqual(chat.did, ["page showoff", "tour on", "pin let go"], "nothing was kept, so the tour carries on");
    await chat.hear(said);
    assert.deepEqual(chat.did.slice(3), [`pin ${kind}`, "tour off"], said);
    await chat.end();
  }
  const guests = tourChat();
  await guests.guest();
  await guests.hear("Show off.");
  await guests.hear("Keep this up.");
  assert.deepEqual(guests.did, ["page showoff", "tour on"]);
  await guests.end();
});
