import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, unansweredSay, type ChatDeps, type NewChat } from "./chat.js";
import type { EarsAnswer } from "./ears-client.js";
import { createSirStrip, failed, hasSir, heardSir, hubSilentWhy, personaForGuest, sirFor, sirGapMs, withoutSir, withoutSirs } from "./manner.js";
import type { SpeechReport } from "./speech-queue.js";
import type { Sent, Talk } from "./talk.js";
import type { WakeEvent } from "./wake.js";

test("sir comes off as a whole word, at the start or the end, and nothing else in the line changes", () => {
  assert.equal(withoutSir("Sir, I couldn't reach Claude. Ask me again in a minute."), "I couldn't reach Claude. Ask me again in a minute.");
  assert.equal(withoutSir("Marked as done, sir."), "Marked as done.");
  assert.equal(withoutSir("Is that all, sir?"), "Is that all?");
  assert.equal(withoutSir("Sir Isaac Newton was born in 1643."), "Sir Isaac Newton was born in 1643.");
  assert.equal(withoutSir("Reminder: email the sirloin supplier."), "Reminder: email the sirloin supplier.");
  assert.equal(hasSir("Sir Isaac Newton"), false);
  assert.equal(hasSir("Done, sir."), true);
});

test("in guest mode sir is always taken out, and once he's said it he doesn't say it again for two minutes, though others' words are left alone", () => {
  const chat = {};
  assert.equal(sirFor(chat, "Marked as done, sir.", true, true, 0), "Marked as done.");
  assert.equal(sirFor(chat, "Marked as done, sir.", false, true, 0), "Marked as done, sir.");
  heardSir(chat, "Marked as done, sir.", 1_000);
  assert.equal(sirFor(chat, "Sir, the hub didn't answer.", false, true, 1_000 + sirGapMs - 1), "The hub didn't answer.");
  assert.equal(sirFor(chat, "Train change: the 08:02, sir.", false, false, 2_000), "Train change: the 08:02, sir.", "an outside line is never reworded for spacing");
  assert.equal(sirFor(chat, "Train change: the 08:02, sir.", true, false, 2_000), "Train change: the 08:02.", "but nothing with sir reaches a guest");
  assert.equal(sirFor(chat, "Sir, the hub didn't answer.", false, true, 1_000 + sirGapMs), "Sir, the hub didn't answer.");
  assert.equal(failed("I couldn't save that note.", hubSilentWhy), "I couldn't save that note. The hub didn't answer.");
});

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function settled(): Promise<void> {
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

function answeringSession(pieces: string[]): AgentSession {
  let stopped: string | null = null;
  return {
    async ask(_question, listener = {}) {
      for (const piece of pieces) listener.text?.(piece);
      return { text: pieces.join(""), firstWordsMs: 100, totalMs: 200 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

function downSession(): AgentSession {
  let stopped: string | null = null;
  return {
    ask: async () => Promise.reject(new Error("the line went down")),
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

function heardDone(text: string): EarsAnswer {
  return { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 2, reason: "it went quiet", text, textProblem: null } };
}

function roomChat(clock: { ms: number }, session: () => AgentSession = downSession) {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const spoken: string[] = [];
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  const speech = (): AnswerSpeech => ({ text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => {}, finish: () => false, done: () => Promise.resolve(), report: () => report });
  const talk: Talk = { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 1 }), send: async (): Promise<Sent> => ({ ok: true, heard: { text: "unused", recordedMs: 1, textMs: 1 } }), drop: async () => null };
  const guestChat = (): NewChat => ({ session: session(), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [], web: undefined });
  let output = "";
  const deps: ChatDeps = { lines: lines.items, session: session(), write: (text) => void (output += text), prompt: () => {}, questionTimeoutMs: 1000, speak: speech, talk, wake: wake.items, clock: () => new Date(clock.ms), guest: { open: async () => guestChat() } };
  const running = runChat(deps);
  let id = 0;
  return {
    spoken,
    output: () => output,
    async type(text: string) {
      lines.push(text);
      await settled();
    },
    async say(text: string) {
      id++;
      wake.push({ kind: "wake", id });
      await settled();
      wake.push({ kind: "done", id, answer: heardDone(text), textMs: 500 });
      await settled();
    },
    async end() {
      lines.close();
      await running;
    },
  };
}

test("a guest in the room never hears sir, even from a line that has it, and Phil doesn't hear it twice in a row", { timeout: 5_000 }, async () => {
  assert.ok(unansweredSay.startsWith("Sir, "), "the line used here has sir");
  const clock = { ms: Date.parse("2026-12-19T10:00:00Z") };
  const phil = roomChat(clock);
  await phil.say("What's the weather like?");
  assert.equal(phil.spoken.at(-1), unansweredSay);
  await phil.say("What's the weather like now?");
  assert.equal(phil.spoken.at(-1), withoutSir(unansweredSay), "not twice close together");
  clock.ms += sirGapMs;
  await phil.say("And now?");
  assert.equal(phil.spoken.at(-1), unansweredSay);
  await phil.end();
  const guest = roomChat({ ms: Date.parse("2026-12-19T10:00:00Z") });
  await guest.type("/guest");
  await guest.say("What's the weather like?");
  assert.equal(guest.spoken.at(-1), "I couldn't reach Claude. Ask me again in a minute.");
  assert.equal(guest.spoken.some((line) => /\bsir\b/i.test(line)), false, guest.spoken.join(" | "));
  await guest.end();
});

test("Claude's own sir is taken out of everything said to a guest, even split across the pieces he streams, while sir in other words stays", () => {
  assert.equal(withoutSirs("Thirty-one running, sir."), "Thirty-one running.");
  assert.equal(withoutSirs("Sir, the disk is full. Shall I clear it, sir?"), "The disk is full. Shall I clear it?");
  assert.equal(withoutSirs("Sir Isaac Newton liked sirloin, said Sirius."), "Sir Isaac Newton liked sirloin, said Sirius.");
  for (const whole of ["Thirty-one running, sir.", "Sir, the disk is full.\n\nYes, sir, it is. Sir Isaac, sir", "Done, said the sir, sirloin and all."]) {
    const strip = createSirStrip();
    let out = "";
    for (const char of whole) out += strip.push(char);
    out += strip.end();
    assert.equal(out, withoutSirs(whole), whole);
  }
  const butler = readFileSync(new URL("../persona/butler.md", import.meta.url), "utf8");
  const guest = personaForGuest(butler) ?? "";
  assert.ok(/\bsir\b/i.test(butler));
  assert.equal(/\bsir\b/i.test(guest), false, "a guest chat's persona never tells Claude to say sir");
  assert.ok(guest.includes("Never mention films."), "the rest of the manner stays");
  assert.equal(personaForGuest(null), null);
  assert.match(readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8"), /systemFor\(guest \? guestChatSystem : base, \{ persona: guest \? personaForGuest\(persona\) : persona,/, "and the guest chat is given that one");
});

test("an answer from Claude that slips in sir is said to a guest without it, and to Phil as it came", { timeout: 5_000 }, async () => {
  const pieces = () => answeringSession(["Thirty-one running, s", "ir."]);
  const phil = roomChat({ ms: Date.parse("2026-12-19T10:00:00Z") }, pieces);
  await phil.say("How many are running?");
  assert.equal(phil.spoken.join(""), "Thirty-one running, sir.");
  await phil.end();
  const guest = roomChat({ ms: Date.parse("2026-12-19T10:00:00Z") }, pieces);
  await guest.type("/guest");
  const before = guest.spoken.length;
  await guest.say("How many are running?");
  assert.equal(guest.spoken.slice(before).join(""), "Thirty-one running.");
  assert.equal(/\bsir\b/i.test(guest.output()), false, guest.output());
  await guest.end();
});
