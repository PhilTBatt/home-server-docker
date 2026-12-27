import { thatWordIn, type ThatWord } from "./that.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import { logLine, type LogContext, type Outcome } from "./answer-log.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { keepListening } from "./keep-listening.js";
import { againWhy } from "./wake.js";
import { cappedSay, fullLengthNote, unansweredSay, noiseNote, onlyAddressedNote, relistensInARow, buttonListeningNote, chatInputs, hushNotes, neverMindNote, droppedNote, lateNote, otherChatNote, turnNote, stoppedWatchingLine, followGapMs, followLimitNote, followListeningNote, followUpsInARow, heardPrefix, listeningNote, fromWebNote, lookUpFailedNote, followingOnNote, lookingUpNote, lookUpsOffReply, lookUpStoppedNote, type WebDeps, noFollowHeardNote, noFollowUpNote, notSentNote, runChat, wakeListeningNote, wakeStatusNote, type ChatDeps, type ChatInput } from "./chat.js";
import { earsStoppedWhy, hubOffNote } from "./code-words.js";
import { stoppedNote } from "./interrupt.js";
import { foundNothing, lookingUp, lookUpFailed, noNumbers, noQuestion, withEarlier, type Earlier, type Helped, type Helper, type LookedUp } from "./look-up.js";
import { followOnMs, followOnNote, type FollowOnCheck, type FollowVerdict } from "./look-up-follow.js";
import type { EarsAnswer } from "./ears-client.js";
import type { SpeechReport } from "./speech-queue.js";
import { ranFullLength, type Heard, type HeardBy, type Sent, type Talk } from "./talk.js";
import { isLogLine } from "./comparison.js";
import type { Answer } from "./timing.js";
import type { WakeEvent } from "./wake.js";
import { createWall, lookingOnWall, type WallReport } from "./wall.js";

type Script = (listener: AnswerListener) => Promise<Answer>;

const said = (text: string): Script => async (listener) => {
  listener.text?.(text);
  return { text, firstWordsMs: 400, totalMs: 900 };
};

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function settled() {
  for (let round = 0; round < 10; round++) await tick();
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

function fakeSession(scripts: Record<string, Script>, events: string[]): AgentSession {
  let stopped: string | null = null;
  return {
    ask(question: string, listener: AnswerListener = {}) {
      events.push(`ask ${question}`);
      const script = scripts[question];
      return script === undefined ? Promise.reject(new Error(`Unexpected question: ${question}`)) : script(listener);
    },
    readyMs: () => null,
    costUsd: () => 0.001,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

const typedHeard: Heard = { text: "Turn the lights on.", recordedMs: 2500, textMs: 1300 };

function fakeTalk(events: string[], sends: Sent[] = []) {
  const sent: { signal: AbortSignal | undefined; wake: HeardBy | undefined }[] = [];
  const named: string[] = [];
  const talk: Talk = {
    check: async () => "Ears: ready",
    start: async () => {
      events.push("talk start");
      return { ok: true, id: 20 };
    },
    send: async (signal, wake, id) => {
      events.push("talk send");
      sent.push({ signal, wake });
      named.push(`send ${id}`);
      return sends.shift() ?? { ok: true, heard: wake === true ? { ...typedHeard, wake: true } : wake === "follow" ? { ...typedHeard, follow: true } : wake === "button" ? { ...typedHeard, button: true } : typedHeard };
    },
    drop: async (_signal, id) => {
      events.push("talk drop");
      named.push(`drop ${id}`);
      return null;
    },
  };
  return { talk, sent, named };
}

function earsDone(text: string | null, fields: Partial<EarsAnswer> = {}): EarsAnswer {
  return { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3.4, reason: "it went quiet for 1.5 seconds after you spoke", text, textProblem: null }, ...fields };
}

function fakeSpeech(log: string[]): AnswerSpeech {
  const finished = Promise.resolve();
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  return {
    text: () => {},
    gap: () => {},
    tool: () => {},
    restart: () => {},
    end: () => {},
    stop: () => {
      log.push("speech stop");
      report.stopped = true;
    },
    finish: () => false,
    done: () => finished,
    report: () => report,
  };
}

function wakeChat(scripts: Record<string, Script>, sends: Sent[] = [], extra: Partial<ChatDeps> = {}) {
  const events: string[] = [];
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const made = fakeTalk(events, sends);
  let output = "";
  const recorded: Outcome[] = [];
  const closing = new AbortController().signal;
  const deps: ChatDeps = {
    lines: lines.items,
    session: fakeSession(scripts, events),
    write: (text) => {
      output += text;
    },
    prompt: () => {
      output += "You: ";
    },
    questionTimeoutMs: 1000,
    record: async (outcome) => void recorded.push(outcome),
    talk: made.talk,
    closing,
    wake: wake.items,
    chime: () => void events.push("chime"),
    interrupt: () => void events.push("interrupt"),
    ...extra,
  };
  const running = runChat(deps);
  return { lines, wake, events, output: () => output, recorded, sent: made.sent, named: made.named, closing, running, deps };
}

test("typed lines and wake events come in the order they arrive, and when the lines end the watcher is told to stop", { timeout: 5_000 }, async () => {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const got: ChatInput[] = [];
  const reading = (async () => {
    for await (const input of chatInputs(lines.items, wake.items)) got.push(input);
  })();
  lines.push("hello");
  await settled();
  wake.push({ kind: "status", line: "on: say Hey Jarvis" });
  await settled();
  wake.push({ kind: "wake", id: 1 });
  await settled();
  lines.push("");
  await settled();
  lines.close();
  await reading;
  assert.deepEqual(got, [{ kind: "line", text: "hello" }, { kind: "status", line: "on: say Hey Jarvis" }, { kind: "wake", id: 1 }, { kind: "line", text: "" }]);
  const asked: string[] = [];
  const stuck: AsyncIterable<WakeEvent> = {
    [Symbol.asyncIterator]: () => ({
      next: () => new Promise<IteratorResult<WakeEvent>>(() => {}),
      return: async () => {
        asked.push("return");
        return { done: true, value: undefined };
      },
    }),
  };
  for await (const input of chatInputs((async function* () {
    yield "only";
  })(), stuck)) assert.deepEqual(input, { kind: "line", text: "only" });
  assert.deepEqual(asked, ["return"]);
});

test("without wake events, only the lines come, and when the events end or fail the lines carry on, saying so unless the chat is closing", { timeout: 5_000 }, async () => {
  const got: ChatInput[] = [];
  for await (const input of chatInputs((async function* () {
    yield "a";
    yield "b";
  })())) got.push(input);
  assert.deepEqual(got, [{ kind: "line", text: "a" }, { kind: "line", text: "b" }]);
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const more: ChatInput[] = [];
  const reading = (async () => {
    for await (const input of chatInputs(lines.items, wake.items)) more.push(input);
  })();
  wake.close();
  await settled();
  lines.push("still here");
  await settled();
  lines.close();
  await reading;
  assert.deepEqual(more, [{ kind: "status", line: stoppedWatchingLine("it stopped with no reason given") }, { kind: "line", text: "still here" }]);
  const failing = (async function* (): AsyncGenerator<WakeEvent> {
    throw new Error("the watcher broke");
  })();
  const after: ChatInput[] = [];
  for await (const input of chatInputs((async function* () {
    await tick();
    yield "x";
  })(), failing)) after.push(input);
  assert.deepEqual(after, [{ kind: "status", line: stoppedWatchingLine("the watcher broke") }, { kind: "line", text: "x" }]);
  assert.equal(stoppedWatchingLine("the watcher broke"), "off: this chat stopped watching ears (the watcher broke), so start the chat again to use it");
  const closing = new AbortController();
  closing.abort();
  const quiet: ChatInput[] = [];
  for await (const input of chatInputs((async function* () {
    await tick();
    yield "y";
  })(), (async function* (): AsyncGenerator<WakeEvent> {
    throw new Error("closed");
  })(), closing.signal)) quiet.push(input);
  assert.deepEqual(quiet, [{ kind: "line", text: "y" }], "a watcher that stops because the chat is closing isn't news");
});

test("a chat that's closing doesn't say it stopped watching ears when its watcher stops with it", { timeout: 5_000 }, async () => {
  const closing = new AbortController();
  const chat = wakeChat({}, [], { closing: closing.signal });
  closing.abort();
  chat.wake.close();
  await settled();
  assert.equal(chat.output().includes("stopped watching"), false, chat.output());
  chat.lines.close();
  await chat.running;
  const open = wakeChat({});
  open.wake.close();
  await settled();
  assert.ok(open.output().includes(stoppedWatchingLine("it stopped with no reason given")), open.output());
  open.lines.close();
  await open.running;
});

test("a wake word ears ignored as a noise, like a cough, is noted on a line of its own", { timeout: 5_000 }, async () => {
  const chat = wakeChat({});
  chat.wake.push({ kind: "noise" });
  await settled();
  assert.ok(chat.output().endsWith(`You:   (${noiseNote})\nYou: `), chat.output());
  assert.equal(noiseNote, "heard Hey Jarvis, but ears heard no speech with it, only a noise like a cough, so it ignored it");
  assert.deepEqual(chat.events, ["interrupt"]);
});

test("a wake word ears ignored as too late is noted on a line of its own, with how far behind it was", { timeout: 5_000 }, async () => {
  const chat = wakeChat({});
  chat.wake.push({ kind: "late", behindMs: 2909 });
  await settled();
  assert.ok(chat.output().endsWith(`You:   (${lateNote(2909)})\nYou: `), chat.output());
  assert.equal(lateNote(2909), "heard Hey Jarvis, but 2.91 s behind the sound, so ears ignored it rather than record from the wrong moment. If this keeps happening, docker compose logs ears shows each one");
  assert.equal(lateNote(null), "heard Hey Jarvis, but ears couldn't match it to the sound, so ears ignored it rather than record from the wrong moment. If this keeps happening, docker compose logs ears shows each one");
  assert.deepEqual(chat.events, ["interrupt"]);
  chat.lines.close();
  await chat.running;
});

test("what the quick check said about whether you'd finished is noted while that recording is still on, and not for any other", { timeout: 5_000 }, async () => {
  assert.equal(turnNote("done", 430, true), "asked whether you'd finished: yes (0.4 s)");
  assert.equal(turnNote("more", 1180, true), "asked whether you'd finished: not yet (1.2 s)");
  assert.equal(turnNote("done", 960, false), "asked whether you'd finished: yes (1 s), too late for ears to use");
  assert.equal(turnNote(null, 1204, false), "asked whether you'd finished, but got no answer in time (1.2 s), so ears kept to its usual pause");
  const chat = wakeChat({});
  chat.wake.push({ kind: "turn", id: 4, verdict: "done", ms: 430, counted: true });
  await settled();
  assert.equal(chat.output().includes("finished"), false, "nothing is being recorded");
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "turn", id: 3, verdict: "done", ms: 430, counted: true });
  await settled();
  assert.equal(chat.output().includes("finished"), false, "that was about another recording");
  const before = chat.events.length;
  chat.wake.push({ kind: "turn", id: 4, verdict: "more", ms: 1180, counted: true });
  await settled();
  assert.ok(chat.output().endsWith(`  (${turnNote("more", 1180, true)})\nYou: `), chat.output());
  assert.deepEqual(chat.events.slice(before), ["interrupt"]);
  chat.lines.close();
  await chat.running;
});

test("a wake that cut in shows that he stopped talking and plays no chime, and an ordinary wake after speech that was already stopped chimes and says nothing about it", { timeout: 5_000 }, async () => {
  for (const cut of [true, false]) {
    const speech = fakeSpeech([]);
    speech.report().firstSoundMs = 100;
    const chat = wakeChat({ "First?": said("An answer.") }, [], { speak: () => speech });
    chat.lines.push("First?");
    await settled();
    speech.stop();
    chat.wake.push(cut ? { kind: "wake", id: 4, cut: true } : { kind: "wake", id: 4 });
    await settled();
    assert.equal(chat.output().endsWith(`${cut ? `  (${hushNotes.talking})\n` : ""}  (${wakeListeningNote})\nYou: `), true, chat.output());
    assert.equal(chat.output().includes(hushNotes.talking), cut);
    assert.equal(chat.events.includes("chime"), !cut);
    chat.lines.close();
    await chat.running;
  }
});

test("told to hush because another chat took what was said, the chat stops its speech and says why, and says nothing when it wasn't speaking", { timeout: 5_000 }, async () => {
  const log: string[] = [];
  const speech = fakeSpeech(log);
  speech.report().firstSoundMs = 100;
  const chat = wakeChat({ "First?": said("An answer.") }, [], { speak: () => speech });
  chat.lines.push("First?");
  await settled();
  chat.wake.push({ kind: "hush", id: 9 });
  await settled();
  assert.equal(chat.output().endsWith(`  (${hushNotes.talking})\n  (${otherChatNote})\nYou: `), true, chat.output());
  assert.deepEqual(log, ["speech stop"]);
  assert.equal(otherChatNote, "ears heard you cut in, and another chat took what you said");
  const before = chat.output();
  chat.wake.push({ kind: "hush", id: 10 });
  await settled();
  assert.equal(chat.output(), `${before}You: `);
  chat.lines.close();
  await chat.running;
});

test("with JARVIS_INTERRUPT on, Hey Jarvis, stop after a cut-in stops him and asks nothing, opening no follow-up; with it off the cut-in still stops his speech and stop goes to Claude as before", { timeout: 5_000 }, async () => {
  for (const on of [true, false]) {
    const log: string[] = [];
    const speech = fakeSpeech(log);
    speech.report().firstSoundMs = 100;
    const chat = followChat({ "First?": said("A long answer that goes on."), "Hey Jarvis, stop.": said("Stopping.") }, 0, { speak: () => speech, ...(on ? { stopWords: true as const } : {}) });
    chat.lines.push("First?");
    await settled();
    chat.wake.push({ kind: "wake", id: 4, cut: true });
    await settled();
    assert.deepEqual(log, ["speech stop"], "the cut-in stops his speech either way");
    chat.wake.push({ kind: "done", id: 4, answer: earsDone("Hey Jarvis, stop."), textMs: 500 });
    await pause(20);
    assert.equal(chat.events.includes("ask Hey Jarvis, stop."), !on, chat.output());
    assert.equal(chat.output().includes(`${heardPrefix}Hey Jarvis, stop.\n  (${stoppedNote})\n`), on, chat.output());
    assert.deepEqual(chat.asks, on ? [] : ["ask"], "no follow-up after stop");
    chat.lines.close();
    await chat.running;
  }
});

test("with JARVIS_INTERRUPT on, a stop said as part of a longer question isn't taken as stop", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "Stop. What's the weather?": said("Sunny.") }, [], { stopWords: true });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Stop. What's the weather?"), textMs: 500 });
  await pause(20);
  assert.ok(chat.events.includes("ask Stop. What's the weather?"), chat.output());
  assert.ok(!chat.output().includes(stoppedNote));
  chat.lines.close();
  await chat.running;
});

test("a wake-word status is shown on a line of its own, clearing what was half typed, and the prompt comes back", { timeout: 5_000 }, async () => {
  const chat = wakeChat({});
  chat.wake.push({ kind: "status", line: "off while ears is muted, so unmute it on the server with bash host/ears.sh unmute" });
  await settled();
  assert.deepEqual(chat.events, ["interrupt"]);
  assert.ok(chat.output().endsWith(`You:   (${wakeStatusNote("off while ears is muted, so unmute it on the server with bash host/ears.sh unmute")})\nYou: `), chat.output());
  assert.equal(wakeStatusNote("on: say Hey Jarvis"), "wake word on: say Hey Jarvis");
  chat.lines.close();
  await chat.running;
});

test("a wake starts listening with a note and a chime, and when ears has the text it's shown as said and asked, logged as the wake word's", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "What's the time?": said("Ten past nine.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  assert.deepEqual(chat.events, ["interrupt", "chime"]);
  assert.ok(chat.output().endsWith(`You:   (${wakeListeningNote})\nYou: `), chat.output());
  assert.equal(wakeListeningNote, "heard Hey Jarvis, so listening: it sends when you stop talking, or press Enter on an empty line to send it now, or type anything else to drop it");
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("  What's the time?  "), textMs: 950 });
  await settled();
  assert.deepEqual(chat.events, ["interrupt", "chime", "interrupt", "ask What's the time?"]);
  assert.ok(chat.output().includes(`(${wakeListeningNote})\nYou: ${heardPrefix}What's the time?\nJarvis: Ten past nine.`), chat.output());
  assert.ok(chat.output().endsWith("You: "));
  assert.deepEqual(chat.recorded.map((outcome) => outcome.heard), [{ text: "What's the time?", recordedMs: 3400, textMs: 950, wake: true }]);
  chat.lines.close();
  await chat.running;
});

test("a talk-button recording is taken like a wake, with its own note and the chime, and what's heard is asked and logged as the button's", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "What's the time?": said("Ten past nine.") });
  chat.wake.push({ kind: "wake", id: 6, button: true });
  await settled();
  assert.deepEqual(chat.events, ["interrupt", "chime"]);
  assert.ok(chat.output().endsWith(`You:   (${buttonListeningNote})\nYou: `), chat.output());
  assert.equal(buttonListeningNote, "the talk button was pressed, so listening: it sends when you stop talking, or press Enter on an empty line, or the button again once you've spoken, to send it now, or type anything else to drop it");
  chat.wake.push({ kind: "done", id: 6, answer: earsDone("What's the time?", { last: { seconds: 2.1, reason: "it went quiet for 2.5 seconds after you spoke", text: "What's the time?", textProblem: null, ender: "loudness", pauseMs: 2500 } }), textMs: 800 });
  await settled();
  assert.deepEqual(chat.events, ["interrupt", "chime", "interrupt", "ask What's the time?"]);
  assert.deepEqual(chat.recorded.map((outcome) => outcome.heard), [{ text: "What's the time?", recordedMs: 2100, textMs: 800, button: true, ender: "loudness", pauseMs: 2500 }]);
  chat.wake.push({ kind: "wake", id: 7 });
  await settled();
  assert.ok(chat.output().endsWith(`You:   (${wakeListeningNote})\nYou: `), "a wake after a press is a wake again");
  chat.lines.push("");
  await settled();
  chat.wake.push({ kind: "wake", id: 8, button: true });
  await settled();
  chat.lines.push("");
  await settled();
  assert.deepEqual(chat.sent.map((sent) => sent.wake), [true, "button"], "Enter sends each as what started it");
  chat.lines.close();
  await chat.running;
});

test("a wake's recording that comes back without text says why, and nothing is asked", { timeout: 5_000 }, async () => {
  const chat = wakeChat({});
  chat.wake.push({ kind: "wake", id: 1 });
  await settled();
  chat.wake.push({ kind: "done", id: 1, answer: earsDone("   "), textMs: 1 });
  await settled();
  assert.ok(chat.output().includes(`(${notSentNote("Whisper heard no words")})\nYou: `), chat.output());
  chat.wake.push({ kind: "wake", id: 2 });
  await settled();
  chat.wake.push({ kind: "done", id: 2, answer: { status: 503, state: null, reason: null, error: "Couldn't reach ears at http://ears:8090", seconds: null, last: null }, textMs: 1 });
  await settled();
  assert.ok(chat.output().includes(`(${notSentNote("Couldn't reach ears at http://ears:8090")})`), chat.output());
  assert.equal(chat.events.filter((event) => event.startsWith("ask")).length, 0);
  chat.lines.close();
  await chat.running;
});

test("a done for another recording, or when nothing is listening, is passed over", { timeout: 5_000 }, async () => {
  const chat = wakeChat({});
  chat.wake.push({ kind: "done", id: 9, answer: earsDone("Stray."), textMs: 1 });
  await settled();
  chat.wake.push({ kind: "wake", id: 3 });
  await settled();
  chat.wake.push({ kind: "done", id: 2, answer: earsDone("Old."), textMs: 1 });
  await settled();
  assert.deepEqual(chat.events, ["interrupt", "chime"]);
  assert.equal(chat.output().includes("Stray") || chat.output().includes("Old"), false);
  chat.lines.close();
  await chat.running;
});

test("Enter on an empty line sends a wake's recording at once, marked as the wake word's, and the later done is passed over", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "Turn the lights on.": said("Done.") });
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.lines.push("");
  await settled();
  assert.deepEqual(chat.sent, [{ signal: chat.closing, wake: true }]);
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("Turn the lights on."), textMs: 1 });
  await settled();
  assert.deepEqual(chat.events.filter((event) => event.startsWith("ask")), ["ask Turn the lights on."]);
  assert.deepEqual(chat.recorded.map((outcome) => outcome.heard?.wake), [true]);
  chat.lines.close();
  await chat.running;
});

test("typing while a wake's recording goes on drops it, then the typed line is taken", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "What's the weather?": said("Sunny.") });
  chat.wake.push({ kind: "wake", id: 6 });
  await settled();
  chat.lines.push("What's the weather?");
  await settled();
  assert.deepEqual(chat.events, ["interrupt", "chime", "talk drop", "ask What's the weather?"]);
  assert.ok(chat.output().includes(`(${droppedNote})`));
  chat.wake.push({ kind: "done", id: 6, answer: earsDone(null, { last: { seconds: 1, reason: "asked to cancel", text: null, textProblem: null } }), textMs: 1 });
  await settled();
  assert.equal(chat.output().includes("nothing was sent"), false);
  chat.lines.close();
  await chat.running;
});

test("a wake while /talk is still listening takes over, since ears only ever holds the latest recording, and its Enter is the wake's", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "Turn the lights on.": said("Done.") });
  chat.lines.push("/talk");
  await settled();
  chat.wake.push({ kind: "wake", id: 8 });
  await settled();
  assert.deepEqual(chat.events, ["talk start", "interrupt", "chime"]);
  assert.ok(chat.output().includes(`(${listeningNote})`));
  assert.ok(chat.output().endsWith(`(${wakeListeningNote})\nYou: `), chat.output());
  chat.lines.push("");
  await settled();
  assert.deepEqual(chat.sent, [{ signal: chat.closing, wake: true }]);
  chat.lines.close();
  await chat.running;
});

test("/talk's Enter is a push one", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "Turn the lights on.": said("Done.") });
  chat.lines.push("/talk");
  await settled();
  chat.lines.push("");
  await settled();
  assert.deepEqual(chat.sent, [{ signal: chat.closing, wake: false }]);
  assert.deepEqual(chat.recorded.map((outcome) => outcome.heard), [typedHeard]);
  chat.lines.close();
  await chat.running;
});

test("a wake stops him talking first", { timeout: 5_000 }, async () => {
  const log: string[] = [];
  const chat = wakeChat({ "First?": said("A long answer.") });
  chat.deps.speak = () => fakeSpeech(log);
  chat.lines.push("First?");
  await settled();
  chat.wake.push({ kind: "wake", id: 1 });
  await settled();
  assert.deepEqual(log, ["speech stop"]);
  assert.ok(chat.events.indexOf("chime") > chat.events.indexOf("ask First?"));
  chat.lines.close();
  await chat.running;
});

test("a chat that ends while a wake's recording goes on drops it", { timeout: 5_000 }, async () => {
  const chat = wakeChat({});
  chat.wake.push({ kind: "wake", id: 2 });
  await settled();
  chat.lines.close();
  await chat.running;
  assert.equal(chat.events.at(-1), "talk drop");
});

test("an answer to a spoken question that stops the session ends the chat", { timeout: 5_000 }, async () => {
  const events: string[] = [];
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  let stopped: string | null = null;
  let output = "";
  const session: AgentSession = {
    ask: async (question) => {
      events.push(`ask ${question}`);
      stopped = "The agent stopped";
      return { text: "Bye.", firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
  const running = runChat({ lines: lines.items, session, write: (text) => void (output += text), prompt: () => void (output += "You: "), questionTimeoutMs: 1000, talk: fakeTalk(events).talk, wake: wake.items });
  wake.push({ kind: "wake", id: 1 });
  await settled();
  wake.push({ kind: "done", id: 1, answer: earsDone("Goodbye."), textMs: 1 });
  await running;
  assert.deepEqual(events, ["ask Goodbye."]);
  assert.ok(output.includes("Jarvis has stopped."), output);
});

test("a question asked through the wake word is logged with wake true and the times, never the words", () => {
  const context: LogContext = { engine: "sdk", thinking: null, model: "m", chats: "fresh", lengthHints: "note", hubTools: "off", hubActions: "off", sessionNotes: "off", voice: "off", kokoroSpeed: 1, speechStart: "sentence", speechStop: "now", speechBundle: "off", spokenStyle: "off", persona: "off", liveFacts: "off" };
  const at = new Date("2026-11-20T22:00:00Z");
  const answer = { text: "Ten past nine.", firstWordsMs: 400, totalMs: 900 };
  const spoken: Heard = { text: "What's the time?", recordedMs: 3400.4, textMs: 949.6, wake: true };
  const line = logLine(context, "c", 1, at, { answer, heard: spoken });
  assert.deepEqual(line.heard, { recordedMs: 3400, textMs: 950, wake: true });
  assert.equal(JSON.stringify(line).includes("time?"), false);
  assert.deepEqual(logLine(context, "c", 2, at, { answer, heard: typedHeard }).heard, { recordedMs: 2500, textMs: 1300 });
});

test("a question asked with the talk button is logged with button true and the times, never the words", () => {
  const context: LogContext = { engine: "sdk", thinking: null, model: "m", chats: "fresh", lengthHints: "note", hubTools: "off", hubActions: "off", sessionNotes: "off", voice: "off", kokoroSpeed: 1, speechStart: "sentence", speechStop: "now", speechBundle: "off", spokenStyle: "off", persona: "off", liveFacts: "off" };
  const at = new Date("2026-11-22T22:00:00Z");
  const answer = { text: "Ten past nine.", firstWordsMs: 400, totalMs: 900 };
  const pressed: Heard = { text: "What's the time?", recordedMs: 2100.4, textMs: 799.6, button: true, ender: "silero", pauseMs: 2500 };
  const line = logLine(context, "c", 1, at, { answer, heard: pressed });
  assert.deepEqual(line.heard, { recordedMs: 2100, textMs: 800, button: true, ender: "silero", pauseMs: 2500 });
  assert.equal(JSON.stringify(line).includes("time?"), false);
});

test("a wake recording is sent or dropped by its own number, and one that takes over a /talk recording uses the wake's", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "Turn the lights on.": said("Done."), "stop that": said("OK.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.lines.push("");
  await settled();
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.lines.push("stop that");
  await settled();
  chat.lines.push("/talk");
  await settled();
  chat.wake.push({ kind: "wake", id: 6 });
  await settled();
  chat.lines.push("");
  await settled();
  chat.lines.push("/talk");
  await settled();
  chat.lines.close();
  await chat.running;
  assert.deepEqual(chat.named, ["send 4", "drop 5", "send 6", "drop 20"]);
});

test("a wake that takes over a /talk recording is the one dropped when something's typed", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "never mind": said("OK.") });
  chat.lines.push("/talk");
  await settled();
  chat.wake.push({ kind: "wake", id: 7 });
  await settled();
  chat.lines.push("never mind");
  await settled();
  chat.lines.close();
  await chat.running;
  assert.deepEqual(chat.named, ["drop 7"]);
});

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
  for (let round = 0; round < 3; round++) {
    await new Promise((resolve) => setTimeout(resolve, 1));
    await settled();
  }
}

async function until(done: () => boolean, ms = 2_000): Promise<void> {
  const began = performance.now();
  while (!done() && performance.now() - began < ms) await pause(1);
}

function heldSpeech() {
  let over = false;
  let finish = () => {};
  const done = new Promise<void>((resolve) => (finish = () => ((over = true), resolve())));
  const plain = fakeSpeech([]);
  const speech: AnswerSpeech = { ...plain, stop: () => void (over || plain.stop()), done: () => done };
  return { speech, finish };
}

function followChat(scripts: Record<string, Script>, gapMs = 0, extra: Partial<ChatDeps> = {}) {
  const chat = wakeChat(scripts, [], extra);
  const asks: string[] = [];
  chat.deps.followUp = { seconds: 5, ask: () => void asks.push("ask"), gapMs };
  return { ...chat, asks };
}

const unheardDone = (id: number) => earsDone(null, { lastId: id, last: { seconds: 5, reason: "nothing loud enough to be speech came within 5 seconds, so it wasn't sent to Whisper", text: null, textProblem: null } });

test("once the answer to a wake question has been spoken and a short gap has passed, a follow-up is asked for, and ears starting one shows its note with no chime", { timeout: 5_000 }, async () => {
  assert.equal(followGapMs, 500);
  const chat = followChat({ "What's the time?": said("Ten past nine.") }, 80);
  const held = heldSpeech();
  chat.deps.speak = () => held.speech;
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(120);
  assert.deepEqual(chat.asks, [], "not while he's still speaking");
  held.finish();
  await pause(20);
  assert.deepEqual(chat.asks, [], "nor straight after");
  await pause(120);
  assert.deepEqual(chat.asks, ["ask"]);
  chat.wake.push({ kind: "wake", id: 5, follow: true });
  await settled();
  assert.ok(chat.output().endsWith(`You:   (${followListeningNote(5)})\nYou: `), chat.output());
  assert.equal(followListeningNote(5), "listening for a follow-up, no Hey Jarvis needed: start within 5 seconds and it sends when you stop, or press Enter on an empty line to send it now, or type anything else to drop it");
  assert.deepEqual(chat.events.filter((event) => event === "chime"), ["chime"], "only the wake word chimes");
  chat.lines.close();
  await chat.running;
});

test("what's heard in a follow-up is shown as said, asked, logged as a follow-up, and opens the next one", { timeout: 5_000 }, async () => {
  const chat = followChat({ "What's the time?": said("Ten past nine."), "And tomorrow?": said("Nine again.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  chat.wake.push({ kind: "wake", id: 5, follow: true });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("And tomorrow?", { last: { seconds: 2, reason: "the speech detector heard no speech for 1.5 seconds after you spoke", text: "And tomorrow?", textProblem: null, ender: "silero" } }), textMs: 700 });
  await pause(20);
  assert.ok(chat.output().includes(`${heardPrefix}And tomorrow?\nJarvis: Nine again.`), chat.output());
  assert.deepEqual(chat.recorded.map((outcome) => outcome.heard), [{ text: "What's the time?", recordedMs: 3400, textMs: 900, wake: true }, { text: "And tomorrow?", recordedMs: 2000, textMs: 700, follow: true, ender: "silero" }]);
  assert.deepEqual(chat.asks, ["ask", "ask"]);
  chat.lines.close();
  await chat.running;
});

test("an answer to a talk-button question opens a follow-up too, and a press starts the count of follow-ups in a row again", { timeout: 5_000 }, async () => {
  const chat = followChat({ "What's the time?": said("Ten past nine."), "And tomorrow?": said("Nine again.") });
  chat.wake.push({ kind: "wake", id: 4, button: true });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  assert.deepEqual(chat.asks, ["ask"]);
  for (let id = 5; id < 5 + followUpsInARow; id++) {
    chat.wake.push({ kind: "wake", id, follow: true });
    await settled();
    chat.wake.push({ kind: "done", id, answer: earsDone("And tomorrow?"), textMs: 700 });
    await pause(20);
  }
  assert.equal(chat.asks.length, followUpsInARow, "the follow-up after the fifth isn't asked for");
  chat.wake.push({ kind: "wake", id: 20, button: true });
  await settled();
  chat.wake.push({ kind: "done", id: 20, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  assert.equal(chat.asks.length, followUpsInARow + 1, "a press counts from nought again, as the wake word does");
  chat.lines.close();
  await chat.running;
});

test("a follow-up that hears no speech in time says so quietly, sends nothing and opens no other, while one that fails says why", { timeout: 5_000 }, async () => {
  const chat = followChat({ "What's the time?": said("Ten past nine.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  chat.wake.push({ kind: "wake", id: 5, follow: true });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: unheardDone(5), textMs: 1 });
  await pause(20);
  assert.ok(chat.output().endsWith(`You:   (${noFollowHeardNote})\nYou: `), chat.output());
  assert.equal(noFollowHeardNote, "no follow-up heard, so say Hey Jarvis to ask again");
  assert.deepEqual([chat.asks, chat.events.filter((event) => event.startsWith("ask"))], [["ask"], ["ask What's the time?"]]);
  chat.wake.push({ kind: "wake", id: 6 });
  await settled();
  chat.wake.push({ kind: "done", id: 6, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  chat.wake.push({ kind: "wake", id: 7, follow: true });
  await settled();
  chat.wake.push({ kind: "done", id: 7, answer: earsDone(null, { state: "muted", lastId: 7, last: { seconds: 1, reason: "muted", text: null, textProblem: null } }), textMs: 1 });
  await settled();
  assert.ok(chat.output().includes(`(${notSentNote("ears was muted, so the recording was dropped")})`), chat.output());
  chat.lines.close();
  await chat.running;
});

test("anything typed before the follow-up is asked for calls it off, and a follow-up ears starts after he typed is dropped by its number, with no note", { timeout: 5_000 }, async () => {
  const chat = followChat({ "What's the time?": said("Ten past nine."), thanks: said("Any time.") }, 60);
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await settled();
  chat.lines.push("thanks");
  await pause(120);
  assert.deepEqual(chat.asks, [], "the typed question came first, and it wasn't spoken, so no follow-up");
  const late = followChat({ "What's the time?": said("Ten past nine."), thanks: said("Any time.") });
  late.wake.push({ kind: "wake", id: 4 });
  await settled();
  late.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  assert.deepEqual(late.asks, ["ask"]);
  late.lines.push("thanks");
  await settled();
  late.wake.push({ kind: "wake", id: 5, follow: true });
  await settled();
  assert.deepEqual(late.named, ["drop 5"]);
  assert.equal(late.output().includes(followListeningNote(5)), false);
  chat.lines.close();
  late.lines.close();
  await Promise.all([chat.running, late.running]);
});

test("a follow-up ears refused is said while it still matters, and not once something else has happened", { timeout: 5_000 }, async () => {
  const chat = followChat({ "What's the time?": said("Ten past nine."), thanks: said("Any time.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  chat.wake.push({ kind: "no follow-up", why: "a Jarvis chat is still speaking, so ears can't listen for a follow-up yet" });
  await settled();
  assert.ok(chat.output().endsWith(`You:   (${noFollowUpNote("a Jarvis chat is still speaking, so ears can't listen for a follow-up yet")})\nYou: `), chat.output());
  chat.wake.push({ kind: "no follow-up", why: "once more" });
  await settled();
  assert.equal(chat.output().includes("once more"), false, "said once for each ask");
  chat.wake.push({ kind: "wake", id: 6 });
  await settled();
  chat.wake.push({ kind: "done", id: 6, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  chat.lines.push("thanks");
  await settled();
  chat.wake.push({ kind: "no follow-up", why: "too late" });
  await settled();
  assert.equal(chat.output().includes("too late"), false);
  chat.lines.close();
  await chat.running;
});

test("typed questions and /talk ones open no follow-up, and Enter on a follow-up sends it as one", { timeout: 5_000 }, async () => {
  const chat = followChat({ "What's the time?": said("Ten past nine."), "Turn the lights on.": said("Done.") });
  chat.lines.push("What's the time?");
  await settled();
  chat.lines.push("/talk");
  await settled();
  chat.lines.push("");
  await pause(20);
  assert.deepEqual(chat.asks, []);
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  chat.wake.push({ kind: "wake", id: 5, follow: true });
  await settled();
  chat.lines.push("");
  await pause(20);
  assert.deepEqual(chat.sent.at(-1), { signal: chat.closing, wake: "follow" });
  assert.deepEqual(chat.recorded.at(-1)?.heard, { ...typedHeard, follow: true });
  assert.deepEqual(chat.named.at(-1), "send 5");
  assert.deepEqual(chat.asks, ["ask", "ask"]);
  chat.lines.close();
  await chat.running;
});

test("without follow-ups, a follow-up's events from ears are passed over safely, and one ears started is dropped", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "What's the time?": said("Ten past nine.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  chat.wake.push({ kind: "no follow-up", why: "stray" });
  chat.wake.push({ kind: "wake", id: 9, follow: true });
  await settled();
  assert.equal(chat.output().includes("stray") || chat.output().includes("follow-up, no Hey"), false, chat.output());
  assert.deepEqual(chat.named, ["drop 9"]);
  chat.lines.close();
  await chat.running;
});

const fullDone = (text: string, seconds = 30) => earsDone(text, { last: { seconds, reason: `it reached the ${seconds}-second limit`, text, textProblem: null } });
const quietDone = (text: string, seconds: number) => earsDone(text, { last: { seconds, reason: "it went quiet for 1.5 seconds after you spoke", text, textProblem: null } });

function fullChat(on: boolean, extra: Partial<ChatDeps> = {}) {
  const chat = followChat({ "A long one.": said("Right."), "A shorter one.": said("Sure."), "And then?": said("Then this.") }, 0, extra);
  if (on) chat.deps.followUp = { ...chat.deps.followUp!, notAfterFull: true };
  return chat;
}

test("an answer to a recording that ran to ears's length limit opens no follow-up and says why, and one a second shorter that ended on quiet still does", { timeout: 5_000 }, async () => {
  const chat = fullChat(true);
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: fullDone("A long one."), textMs: 900 });
  await pause(40);
  assert.ok(chat.output().includes(`${heardPrefix}A long one.\nJarvis: Right.`), "the answer itself is as it was");
  assert.deepEqual(chat.asks, [], "no follow-up after the full-length one");
  assert.ok(chat.output().includes(`  (${fullLengthNote})\n`), chat.output());
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: quietDone("A shorter one.", 29), textMs: 900 });
  await pause(40);
  assert.deepEqual(chat.asks, ["ask"], "29 seconds that ended on quiet still opens one");
  assert.equal(chat.output().split(fullLengthNote).length, 2, "and the note is said once");
  assert.deepEqual(chat.recorded.map((outcome) => outcome.heard), [{ text: "A long one.", recordedMs: 30000, textMs: 900, wake: true, full: true }, { text: "A shorter one.", recordedMs: 29000, textMs: 900, wake: true }]);
  chat.lines.close();
  await chat.running;
});

test("with it on, a follow-up recording that itself ran full length is answered and ends the chain, and the next Hey Jarvis starts it again", { timeout: 5_000 }, async () => {
  const chat = fullChat(true);
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: quietDone("A shorter one.", 3), textMs: 900 });
  await pause(40);
  assert.deepEqual(chat.asks, ["ask"]);
  chat.wake.push({ kind: "wake", id: 5, follow: true });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: fullDone("A long one."), textMs: 700 });
  await pause(40);
  assert.ok(chat.output().includes(`${heardPrefix}A long one.\nJarvis: Right.`), chat.output());
  assert.deepEqual(chat.asks, ["ask"], "the chain ends there");
  assert.ok(chat.output().includes(`  (${fullLengthNote})\n`));
  chat.wake.push({ kind: "wake", id: 6 });
  await settled();
  chat.wake.push({ kind: "done", id: 6, answer: quietDone("And then?", 2), textMs: 900 });
  await pause(40);
  assert.deepEqual(chat.asks, ["ask", "ask"]);
  chat.lines.close();
  await chat.running;
});

test("with following on after a full recording, a full-length recording opens its follow-up as before, with no note, and only ears's own limit reason counts as full length", { timeout: 5_000 }, async () => {
  const chat = fullChat(false);
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: fullDone("A long one."), textMs: 900 });
  await pause(40);
  assert.deepEqual(chat.asks, ["ask"]);
  assert.ok(!chat.output().includes(fullLengthNote), chat.output());
  chat.lines.close();
  await chat.running;
  const on = fullChat(true);
  on.wake.push({ kind: "wake", id: 4 });
  await settled();
  on.wake.push({ kind: "done", id: 4, answer: quietDone("A long one.", 30), textMs: 900 });
  await pause(40);
  assert.deepEqual(on.asks, ["ask"], "30 seconds that ended on quiet is not the limit");
  on.lines.close();
  await on.running;
  for (const reason of ["it reached the 30-second limit", "it reached the 0.4-second limit", "it reached the 45-second limit"]) assert.equal(ranFullLength(reason), true, reason);
  for (const reason of ["it went quiet for 1.5 seconds after you spoke", "the speech detector heard no speech for 1.5 seconds after you spoke", "you pressed Enter", "it reached the 30-second limit, and more", "before it reached the 30-second limit", "", null, undefined]) assert.equal(ranFullLength(reason), false, String(reason));
});

test("the length-limit reason Jarvis counts as full length is the one ears writes, in the recorder and in the tap, for any limit ears can be given", () => {
  for (const file of ["recorder.ts", "tap.ts"]) {
    const source = readFileSync(new URL(`../../ears/src/${file}`, import.meta.url), "utf8");
    const written = [...source.matchAll(/`([^`]*\$\{limitMs \/ 1000\}[^`]*)`/g)].map((found) => found[1]);
    assert.deepEqual(written, ["it reached the ${limitMs / 1000}-second limit"], `${file} writes the limit reason once, in these words`);
    for (const limitMs of [30_000, 45_000, 400, 1_500, 120_000]) assert.equal(ranFullLength(written[0].replace("${limitMs / 1000}", String(limitMs / 1000))), true, `${file} ${limitMs}`);
    assert.equal([...source.matchAll(/-second limit/g)].length, 1, `${file} has no second wording for the limit`);
  }
});

test("with it on, a look-up asked in a full-length recording opens no follow-up after its answer, and one in a short recording still does", { timeout: 5_000 }, async () => {
  for (const full of [true, false]) {
    const looking = fakeWeb();
    const chat = followChat({}, 0, { web: { ...looking.web, followOn: undefined } });
    chat.deps.followUp = { ...chat.deps.followUp!, notAfterFull: true };
    chat.wake.push({ kind: "wake", id: 4 });
    await settled();
    chat.wake.push({ kind: "done", id: 4, answer: full ? fullDone("Hey Jarvis, look up the latest Node version.") : quietDone("Hey Jarvis, look up the latest Node version.", 4), textMs: 900 });
    await pause(20);
    looking.answerLast(looking.found("Node 26 is the latest."));
    await pause(40);
    assert.deepEqual(chat.asks, full ? [] : ["ask"], String(full));
    chat.lines.close();
    await chat.running;
  }
});

test("a full-length recording is logged with full true, a number-free flag, and the comparison counts them and takes the line", () => {
  const context: LogContext = { engine: "sdk", thinking: null, model: "m", chats: "fresh", lengthHints: "note", hubTools: "off", hubActions: "off", sessionNotes: "off", voice: "off", kokoroSpeed: 1, speechStart: "sentence", speechStop: "now", speechBundle: "off", spokenStyle: "off", persona: "off", liveFacts: "off" };
  const answer = { text: "Right.", firstWordsMs: 400, totalMs: 900 };
  const long: Heard = { text: "A long one.", recordedMs: 30000, textMs: 900, wake: true, full: true };
  const short: Heard = { text: "Short.", recordedMs: 2000, textMs: 700, wake: true };
  const line = logLine(context, "c", 2, new Date("2026-11-21T20:00:00Z"), { answer, heard: long });
  assert.deepEqual(line.heard, { recordedMs: 30000, textMs: 900, wake: true, full: true });
  assert.equal(JSON.stringify(line).includes("long one"), false);
  const plain = logLine(context, "c", 3, new Date("2026-11-21T20:01:00Z"), { answer, heard: short });
  assert.deepEqual(plain.heard, { recordedMs: 2000, textMs: 700, wake: true });
  assert.equal(isLogLine(JSON.parse(JSON.stringify(line))), true);
  assert.equal(isLogLine({ ...JSON.parse(JSON.stringify(line)), heard: { recordedMs: 30000, textMs: 900, full: "yes" } }), false);
});

test("a question asked as a follow-up is logged with follow true, how it was set to end and its pause, never the words", () => {
  const context: LogContext = { engine: "sdk", thinking: null, model: "m", chats: "fresh", lengthHints: "note", hubTools: "off", hubActions: "off", sessionNotes: "off", voice: "off", kokoroSpeed: 1, speechStart: "sentence", speechStop: "now", speechBundle: "off", spokenStyle: "off", persona: "off", liveFacts: "off" };
  const answer = { text: "Nine again.", firstWordsMs: 400, totalMs: 900 };
  const spoken: Heard = { text: "And tomorrow?", recordedMs: 2000.2, textMs: 700.4, follow: true, ender: "silero", pauseMs: 2500 };
  const line = logLine(context, "c", 2, new Date("2026-11-21T20:00:00Z"), { answer, heard: spoken });
  assert.deepEqual(line.heard, { recordedMs: 2000, textMs: 700, follow: true, ender: "silero", pauseMs: 2500 });
  assert.equal(JSON.stringify(line).includes("tomorrow"), false);
});

test("after 5 follow-ups in a row no other is asked for, saying so, until the wake word starts again", { timeout: 5_000 }, async () => {
  assert.equal(followUpsInARow, 5);
  assert.equal(followLimitNote, "that's 5 follow-ups in a row, so say Hey Jarvis to ask again");
  const chat = followChat({ "What's the time?": said("Ten past nine."), "And?": said("Yes.") });
  chat.wake.push({ kind: "wake", id: 1 });
  await settled();
  chat.wake.push({ kind: "done", id: 1, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  for (let id = 2; id <= 6; id++) {
    chat.wake.push({ kind: "wake", id, follow: true });
    await settled();
    chat.wake.push({ kind: "done", id, answer: earsDone("And?"), textMs: 900 });
    await pause(20);
  }
  assert.equal(chat.asks.length, 5, "one after the wake question and one after each of the first four follow-ups");
  assert.ok(chat.output().endsWith(`  (${followLimitNote})\nYou: `), chat.output());
  chat.wake.push({ kind: "wake", id: 7 });
  await settled();
  chat.wake.push({ kind: "done", id: 7, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  assert.equal(chat.asks.length, 6);
  chat.lines.close();
  await chat.running;
});

test("a wake word before the follow-up is asked for calls it off, and an answer that stops the session asks for none", { timeout: 5_000 }, async () => {
  const chat = followChat({ "What's the time?": said("Ten past nine.") }, 60);
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await settled();
  chat.wake.push({ kind: "wake", id: 5 });
  await pause(120);
  assert.deepEqual(chat.asks, []);
  chat.lines.close();
  await chat.running;
  const events: string[] = [];
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  let stopped: string | null = null;
  const asks: string[] = [];
  const session: AgentSession = {
    ask: async () => {
      stopped = "The agent stopped";
      return { text: "Bye.", firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
  const running = runChat({ lines: lines.items, session, write: () => {}, prompt: () => {}, questionTimeoutMs: 1000, talk: fakeTalk(events).talk, wake: wake.items, followUp: { seconds: 5, ask: () => void asks.push("ask"), gapMs: 0 } });
  wake.push({ kind: "wake", id: 1 });
  await settled();
  wake.push({ kind: "done", id: 1, answer: earsDone("Goodbye."), textMs: 1 });
  await running;
  await pause(20);
  assert.deepEqual(asks, []);
});

test("an answer that failed, or a question over the length cap, opens no follow-up", { timeout: 5_000 }, async () => {
  const chat = followChat({});
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the weather?"), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes("What's the weather?"), chat.output());
  assert.deepEqual(chat.asks, []);
  const told = speakers();
  const capped = followChat({ "What's the time?": said("Ten past nine.") }, 0, { lengthCap: 1, knownSize: 5, speak: told.speak });
  capped.wake.push({ kind: "wake", id: 4 });
  await settled();
  capped.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  assert.deepEqual(capped.events.filter((event) => event.startsWith("ask")), []);
  assert.deepEqual(capped.asks, []);
  assert.deepEqual(told.lines, [cappedSay], "he says why, rather than nothing");
  capped.lines.push("What's the time?");
  await settled();
  assert.equal(told.lines.length, 1, "typed, the window says it");
  chat.lines.close();
  capped.lines.close();
  await Promise.all([chat.running, capped.running]);
});

test("an Enter left over from while he was answering doesn't call a follow-up off, since the chat ignores it", { timeout: 5_000 }, async () => {
  const chat = followChat({ "What's the time?": said("Ten past nine.") }, 60);
  chat.deps.early = () => true;
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await settled();
  chat.lines.push("");
  await pause(120);
  assert.deepEqual(chat.asks, ["ask"]);
  chat.lines.close();
  await chat.running;
});

test("a spoken code word is handled without asking Claude: a note is saved and Jarvis says so, out loud too, and nothing is logged or followed up", { timeout: 5_000 }, async () => {
  const spoken: string[] = [];
  const notes: string[] = [];
  const chat = followChat({}, 0, {
    speak: () => ({ ...fakeSpeech([]), text: (text: string) => void spoken.push(text) }),
    codeWords: { note: async (text) => (notes.push(text), { say: "Noted.", note: "saved in the brain's inbox as 2026-11-22-voice-note.md" }), phone: async () => ({ say: "unused" }), trains: async () => ({ say: "unused" }) },
  });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Note this: buy more coffee."), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes(`${heardPrefix}Note this: buy more coffee.\nJarvis: Noted.\n  (saved in the brain's inbox as 2026-11-22-voice-note.md)\n`), chat.output());
  assert.deepEqual([notes, spoken, chat.events.filter((event) => event.startsWith("ask")), chat.recorded, chat.asks], [["buy more coffee."], ["Noted."], [], [], []]);
  chat.lines.close();
  await chat.running;
});

test("find my phone asks the hub through its action, and never mind just leaves it there, ending the follow-ups", { timeout: 5_000 }, async () => {
  let found = 0;
  const chat = followChat({ "What's the time?": said("Ten past nine.") }, 0, { codeWords: { note: async () => ({ say: "unused" }), phone: async () => (found++, { say: "I've sent your phone a notification." }), trains: async () => ({ say: "unused" }) } });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Hey Jarvis, find my phone."), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes(`${heardPrefix}Hey Jarvis, find my phone.\nJarvis: I've sent your phone a notification.\n`), chat.output());
  assert.equal(found, 1);
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  assert.deepEqual(chat.asks, ["ask"]);
  chat.wake.push({ kind: "wake", id: 6, follow: true });
  await settled();
  chat.wake.push({ kind: "done", id: 6, answer: earsDone("That's all, thanks."), textMs: 700 });
  await pause(20);
  assert.ok(chat.output().includes(`${heardPrefix}That's all, thanks.\n  (${neverMindNote})\n`), chat.output());
  assert.equal(neverMindNote, "left there, so nothing was asked");
  assert.deepEqual([chat.asks, chat.events.filter((event) => event.startsWith("ask"))], [["ask"], ["ask What's the time?"]], "no follow-up after never mind, and only the real question was asked");
  chat.lines.close();
  await chat.running;
});

test("a code word in a chat with no way to the hub says how to get one, and typed words are never code words", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "Find my phone.": said("I can't do that.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Note this: buy more coffee."), textMs: 900 });
  await settled();
  assert.ok(chat.output().includes(`Jarvis: I couldn't save that note. My hub tools are off.\n  (${hubOffNote})\n`), chat.output());
  chat.lines.push("Find my phone.");
  await settled();
  assert.deepEqual(chat.events.filter((event) => event.startsWith("ask")), ["ask Find my phone."]);
  chat.lines.close();
  await chat.running;
});

test("train times are asked of the hub through their action and said like any code word, with the reasons as a note", { timeout: 5_000 }, async () => {
  const spoken: string[] = [];
  const chat = wakeChat({}, [], {
    speak: () => ({ ...fakeSpeech([]), text: (text: string) => void spoken.push(text) }),
    codeWords: { note: async () => ({ say: "unused" }), phone: async () => ({ say: "unused" }), trains: async () => ({ say: "Trains from Alpha to Beta: the 08:14 is on time, platform 16.", note: "08:44: a fault" }) },
  });
  chat.wake.push({ kind: "wake", id: 4, button: true });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Train times."), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes(`${heardPrefix}Train times.\nJarvis: Trains from Alpha to Beta: the 08:14 is on time, platform 16.\n  (08:44: a fault)\n`), chat.output());
  assert.deepEqual([spoken, chat.events.filter((event) => event.startsWith("ask"))], [["Trains from Alpha to Beta: the 08:14 is on time, platform 16."], []]);
  chat.lines.close();
  await chat.running;
});

test("a server check is asked of the hub through its action and said like any code word, with what to try as a note", { timeout: 5_000 }, async () => {
  const spoken: string[] = [];
  let checks = 0;
  const chat = wakeChat({}, [], {
    speak: () => ({ ...fakeSpeech([]), text: (text: string) => void spoken.push(text) }),
    codeWords: { note: async () => ({ say: "unused" }), phone: async () => ({ say: "unused" }), trains: async () => ({ say: "unused" }), server: async () => (checks++, { say: "1 problem: Heartbeat. Heartbeat: The last ping failed.", note: "Heartbeat: check the API's log" }) },
  });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Hey Jarvis, how's the server?"), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes(`${heardPrefix}Hey Jarvis, how's the server?\nJarvis: 1 problem: Heartbeat. Heartbeat: The last ping failed.\n  (Heartbeat: check the API's log)\n`), chat.output());
  assert.deepEqual([checks, spoken, chat.events.filter((event) => event.startsWith("ask"))], [1, ["1 problem: Heartbeat. Heartbeat: The last ping failed."], []]);
  chat.lines.close();
  await chat.running;
});

test("a server check with no way to ask the hub for it says how to get one, and is never asked of Claude", { timeout: 5_000 }, async () => {
  const chat = wakeChat({}, [], { codeWords: { note: async () => ({ say: "unused" }), phone: async () => ({ say: "unused" }), trains: async () => ({ say: "unused" }) } });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Server check."), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes(`Jarvis: I couldn't check the server. My hub tools are off.\n  (${hubOffNote})\n`), chat.output());
  assert.deepEqual(chat.events.filter((event) => event.startsWith("ask")), []);
  chat.lines.close();
  await chat.running;
});

test("when ears mutes itself on stop listening, Jarvis says so out loud, and a near miss is told how instead of being asked", { timeout: 5_000 }, async () => {
  const spoken: string[] = [];
  const chat = followChat({}, 0, { speak: () => ({ ...fakeSpeech([]), text: (text: string) => void spoken.push(text) }) });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone(null, { last: { seconds: 2, reason: "it went quiet for 1.5 seconds after you spoke", text: null, textProblem: "you said stop listening, so ears muted itself. Unmute it on the server with bash host/ears.sh unmute" } }), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes("Jarvis: I've stopped listening, sir.\n  (ears muted itself, so unmute it on the server with bash host/ears.sh unmute)\n"), chat.output());
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("You can stop listening now."), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes(`${heardPrefix}You can stop listening now.\nJarvis: Say just stop listening, and ears will stop.\n`), chat.output());
  assert.deepEqual([spoken, chat.events.filter((event) => event.startsWith("ask")), chat.asks], [["I've stopped listening, sir.", "Say just stop listening, and ears will stop."], [], []]);
  chat.lines.close();
  await chat.running;
});

test("That's all? as a follow-up is a question, not never mind", { timeout: 5_000 }, async () => {
  const chat = followChat({ "That's all?": said("Yes, two downloads.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("That's all?"), textMs: 900 });
  await pause(20);
  assert.deepEqual(chat.events.filter((event) => event.startsWith("ask")), ["ask That's all?"]);
  chat.lines.close();
  await chat.running;
});

test("a /talk recording ears muted itself on gets the same spoken reply when Enter sends it", { timeout: 5_000 }, async () => {
  const spoken: string[] = [];
  const chat = wakeChat({}, [{ ok: false, why: earsStoppedWhy }], { speak: () => ({ ...fakeSpeech([]), text: (text: string) => void spoken.push(text) }) });
  chat.lines.push("/talk");
  await settled();
  chat.lines.push("");
  await settled();
  assert.ok(chat.output().includes("Jarvis: I've stopped listening, sir.\n"), chat.output());
  assert.deepEqual([spoken, chat.events.filter((event) => event.startsWith("ask"))], [["I've stopped listening, sir."], []]);
  chat.lines.close();
  await chat.running;
});

test("train times in a chat with no way to the hub say how to get one", { timeout: 5_000 }, async () => {
  const chat = wakeChat({});
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Train times."), textMs: 900 });
  await settled();
  assert.ok(chat.output().includes(`Jarvis: I couldn't get the train times. My hub tools are off.\n  (${hubOffNote})\n`), chat.output());
  chat.lines.close();
  await chat.running;
});

test("with the clock on, every question goes to Claude with the time line after it, before the size line when there is one, and without the clock it goes as before", { timeout: 5_000 }, async () => {
  const at = new Date("2026-11-26T13:52:40Z");
  const line = "[Time now: 13:52 on Thursday 26 November 2026, in London.]";
  const on = wakeChat({ [`Is it too late to ring?\n\n${line}`]: said("Not at all.") }, [], { clock: () => at });
  on.lines.push("Is it too late to ring?");
  await pause(20);
  on.lines.close();
  await on.running;
  assert.deepEqual(on.events.filter((event) => event.startsWith("ask")), [`ask Is it too late to ring?\n\n${line}`]);
  assert.ok(on.output().includes("Not at all."), on.output());
  assert.ok(!on.output().includes("Time now"), "the line is for Claude, never shown");
  const sized = wakeChat({ [`Is it too late to ring?\n\n${line}\n\n[Chat size: big]`]: said("Not at all.") }, [], { clock: () => at, sizeLine: () => "[Chat size: big]" });
  sized.lines.push("Is it too late to ring?");
  await pause(20);
  sized.lines.close();
  await sized.running;
  assert.deepEqual(sized.events.filter((event) => event.startsWith("ask")), [`ask Is it too late to ring?\n\n${line}\n\n[Chat size: big]`]);
  const off = wakeChat({ "Is it too late to ring?": said("Not at all.") });
  off.lines.push("Is it too late to ring?");
  await pause(20);
  off.lines.close();
  await off.running;
  assert.deepEqual(off.events.filter((event) => event.startsWith("ask")), ["ask Is it too late to ring?"]);
});

test("with the clock on, asking the time or the date out loud is answered by his own code from the clock, with no hub, and never asked of Claude", { timeout: 5_000 }, async () => {
  const spoken: string[] = [];
  const chat = wakeChat({}, [], { clock: () => new Date("2026-11-26T13:52:40Z"), speak: () => ({ ...fakeSpeech([]), text: (text: string) => void spoken.push(text) }) });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Hey Jarvis, what time is it?"), textMs: 900 });
  await pause(20);
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("What's the date today?"), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes(`${heardPrefix}Hey Jarvis, what time is it?\nJarvis: It's 13:52.\n`), chat.output());
  assert.ok(chat.output().includes(`${heardPrefix}What's the date today?\nJarvis: It's Thursday the 26th of November.\n`), chat.output());
  assert.deepEqual(spoken, ["It's 13:52.", "It's Thursday the 26th of November."]);
  assert.deepEqual(chat.events.filter((event) => event.startsWith("ask")), []);
  chat.lines.close();
  await chat.running;
});

test("without the clock, asking the time or the date out loud goes to Claude exactly as it always did", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "Hey Jarvis, what time is it?": said("I have no clock."), "What's the date today?": said("I can't say.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Hey Jarvis, what time is it?"), textMs: 900 });
  await pause(20);
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("What's the date today?"), textMs: 900 });
  await pause(20);
  assert.deepEqual(chat.events.filter((event) => event.startsWith("ask")), ["ask Hey Jarvis, what time is it?", "ask What's the date today?"]);
  assert.ok(chat.output().includes("I have no clock.") && chat.output().includes("I can't say."), chat.output());
  assert.ok(!chat.output().includes("It's "), chat.output());
  chat.lines.close();
  await chat.running;
});

function fakeWeb(verdicts: Array<FollowVerdict | null | "throw"> = []) {
  const judged: Array<[string, Earlier]> = [];
  const seen: string[] = [];
  const stopped: string[] = [];
  const recorded: Array<[string, LookedUp]> = [];
  const waiting = new Map<string, (helped: Helped) => void>();
  let at = 0;
  const found = (answer: string | null, error: string | null = null): Helped => ({ answer, error, numbers: { ...noNumbers, searches: 1 }, found: ["example.org", "example.com"], opened: [], refused: [] });
  const helper: Helper = (question, signal) =>
    new Promise((resolve) => {
      seen.push(question);
      waiting.set(question, resolve);
      signal.addEventListener("abort", () => {
        stopped.push(question);
        resolve(found(null, "stopped"));
      });
    });
  const followOn: FollowOnCheck = async (said, earlier) => {
    judged.push([said, earlier]);
    at += 250;
    const verdict = verdicts.shift() ?? null;
    if (verdict === "throw") throw new Error("no answer");
    return verdict;
  };
  const web: WebDeps = { helper, now: () => at, record: async (mode, looked) => void recorded.push([mode, looked]), followOn };
  return { web, seen, stopped, recorded, found, judged, tick: (ms: number) => (at += ms), answer: (question: string, helped: Helped, tookMs = 2_300) => ((at += tookMs), waiting.get(question)?.(helped)), answerLast: (helped: Helped, tookMs = 2_300) => ((at += tookMs), waiting.get(seen[seen.length - 1])?.(helped)) };
}

test("a spoken look up is handed to the helper without asking Claude: he says he's looking, then the answer with where it came from, it's recorded once, and a follow-up is listened for", { timeout: 5_000 }, async () => {
  const spoken: string[] = [];
  const looking = fakeWeb();
  const chat = followChat({}, 0, { speak: () => ({ ...fakeSpeech([]), text: (text: string) => void spoken.push(text) }), web: looking.web });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Hey Jarvis, look up the latest Node version."), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes(`${heardPrefix}Hey Jarvis, look up the latest Node version.\n  (${lookingUpNote("the latest Node version.")})\nJarvis: ${lookingUp}\n`), chat.output());
  assert.deepEqual([looking.seen, spoken, looking.recorded], [["the latest Node version."], [lookingUp], []]);
  looking.answer("the latest Node version.", looking.found("It is **26**, per [the Node site](https://nodejs.org)."));
  await pause(20);
  assert.ok(chat.output().includes("Jarvis: It is 26, per the Node site.\n  (from the web in 2.30 s: example.org, example.com)\n"), chat.output());
  assert.deepEqual(spoken, [lookingUp, "It is 26, per the Node site."]);
  assert.deepEqual(looking.recorded.map(([mode, looked]) => [mode, looked.ended, looked.question, looked.ms]), [["ask", "answered", "the latest Node version.", 2_300]]);
  assert.deepEqual([chat.events.filter((event) => event.startsWith("ask")), chat.recorded, chat.asks, looking.stopped], [[], [], ["ask"], []]);
  chat.lines.close();
  await chat.running;
});

test("the chat stays free while a look-up runs: a typed question stops the look-up, is answered, and the late result is recorded but never said", { timeout: 5_000 }, async () => {
  const looking = fakeWeb();
  const chat = wakeChat({ "What's two plus two?": said("Four.") }, [], { web: looking.web });
  chat.lines.push("/lookup the weather in Paris");
  await pause(20);
  assert.ok(chat.output().includes(`  (${lookingUpNote("the weather in Paris")})\nJarvis: ${lookingUp}\n`), chat.output());
  chat.lines.push("What's two plus two?");
  await pause(20);
  assert.ok(chat.output().includes(`  (${lookUpStoppedNote})\nJarvis: Four.`), chat.output());
  assert.deepEqual(looking.stopped, ["the weather in Paris"]);
  await pause(20);
  assert.deepEqual(looking.recorded.map(([mode, looked]) => [mode, looked.ended, looked.say]), [["ask", "stopped", null]]);
  assert.ok(!chat.output().includes("from the web"), chat.output());
  chat.lines.close();
  await chat.running;
});

test("saying Hey Jarvis during a look-up stops it, and a rating or an empty line typed during one doesn't", { timeout: 5_000 }, async () => {
  const looking = fakeWeb();
  const chat = wakeChat({ "First question": said("First answer.") }, [], { web: looking.web });
  chat.lines.push("First question");
  await pause(20);
  chat.lines.push("/lookup something slow");
  await pause(20);
  chat.lines.push("+");
  await pause(20);
  chat.lines.push("");
  await pause(20);
  chat.lines.push("   ");
  await pause(20);
  assert.deepEqual(looking.stopped, []);
  assert.ok(!chat.output().includes(lookUpStoppedNote), chat.output());
  chat.wake.push({ kind: "wake", id: 9 });
  await pause(20);
  assert.deepEqual(looking.stopped, ["something slow"]);
  assert.ok(chat.output().includes(`  (${lookUpStoppedNote})\n`), chat.output());
  chat.lines.close();
  await chat.running;
});

test("a second look-up takes the place of the first, and only the second's answer is said", { timeout: 5_000 }, async () => {
  const looking = fakeWeb();
  const chat = wakeChat({}, [], { web: looking.web });
  chat.lines.push("/lookup first thing");
  await pause(20);
  chat.lines.push("/LOOKUP   second thing  ");
  await pause(20);
  assert.deepEqual([looking.seen, looking.stopped], [["first thing", "second thing"], ["first thing"]]);
  looking.answer("first thing", looking.found("The first answer."));
  looking.answer("second thing", looking.found("The second answer."));
  await pause(20);
  assert.ok(chat.output().includes("Jarvis: The second answer.\n"), chat.output());
  assert.ok(!chat.output().includes("The first answer."), chat.output());
  assert.deepEqual(looking.recorded.map(([, looked]) => looked.ended).sort(), ["answered", "stopped"]);
  chat.lines.close();
  await chat.running;
});

test("the first look-up's late ending doesn't lose track of the second: typing still stops it, and its answer is never said", { timeout: 5_000 }, async () => {
  const looking = fakeWeb();
  const chat = wakeChat({ "What's two plus two?": said("Four.") }, [], { web: looking.web });
  chat.lines.push("/lookup first thing");
  await pause(20);
  chat.lines.push("/lookup second thing");
  await pause(20);
  assert.deepEqual(looking.stopped, ["first thing"]);
  chat.lines.push("What's two plus two?");
  await pause(20);
  assert.deepEqual(looking.stopped, ["first thing", "second thing"]);
  looking.answer("second thing", looking.found("The second answer."));
  await pause(20);
  assert.ok(chat.output().includes("Jarvis: Four."), chat.output());
  assert.ok(!chat.output().includes("The second answer."), chat.output());
  assert.deepEqual(looking.recorded.map(([, looked]) => looked.ended), ["stopped", "stopped"]);
  chat.lines.close();
  await chat.running;
});

test("a look-up that fails gets a plain line with why underneath, one that finds nothing gets a plain line, neither gets a source note, and one with no question asks for one without starting", { timeout: 5_000 }, async () => {
  const looking = fakeWeb();
  const chat = wakeChat({}, [], { web: looking.web });
  chat.lines.push("/lookup a thing");
  await pause(20);
  looking.answer("a thing", looking.found(null, "Claude Code ended without a result."));
  await pause(20);
  assert.ok(chat.output().includes(`Jarvis: ${lookUpFailed}\n  (look-up failed: Claude Code ended without a result.)\nYou: `), chat.output());
  chat.lines.push("/lookup another thing");
  await pause(20);
  looking.answer("another thing", looking.found(""));
  await pause(20);
  assert.ok(chat.output().includes(`Jarvis: ${foundNothing}\nYou: `), chat.output());
  chat.lines.push("/lookup");
  await pause(20);
  chat.lines.push("/lookup    ");
  await pause(20);
  assert.equal(chat.output().split(`Jarvis: ${noQuestion}\n`).length - 1, 2, chat.output());
  assert.deepEqual(looking.seen, ["a thing", "another thing"]);
  assert.ok(!chat.output().includes("from the web"), chat.output());
  chat.lines.close();
  await chat.running;
});

test("with look-ups off, look up said out loud goes to Claude like anything else and the typed command isn't one", { timeout: 5_000 }, async () => {
  const chat = followChat({ "Look up the latest Node version.": said("I can't look things up.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Look up the latest Node version."), textMs: 900 });
  await pause(20);
  assert.ok(chat.output().includes("Jarvis: I can't look things up."), chat.output());
  assert.deepEqual(chat.events.filter((event) => event.startsWith("ask")), ["ask Look up the latest Node version."]);
  chat.lines.push("/lookup the weather");
  await pause(20);
  assert.ok(!chat.output().includes(lookingUp), chat.output());
  assert.ok(!chat.output().includes(lookUpsOffReply.say), chat.output());
  chat.lines.close();
  await chat.running;
});

test("ending the chat during a look-up stops the helper and the chat closes cleanly", { timeout: 5_000 }, async () => {
  const looking = fakeWeb();
  const chat = wakeChat({}, [], { web: looking.web });
  chat.lines.push("/lookup something slow");
  await pause(20);
  chat.lines.push("exit");
  await chat.running;
  assert.deepEqual(looking.stopped, ["something slow"]);
  assert.ok(!chat.output().includes("from the web"), chat.output());
  await pause(20);
  assert.deepEqual(looking.recorded.map(([mode, looked]) => [mode, looked.ended, looked.question]), [["ask", "stopped", "something slow"]], "a look-up stopped by exit is still logged");
});

test("a look-up stopped by new is logged in the chat that started it, not the new one", { timeout: 5_000 }, async () => {
  const looking = fakeWeb();
  const fresh = fakeWeb();
  const chat = wakeChat({}, [], { web: looking.web, newChat: async () => ({ session: fakeSession({}, []), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [], web: fresh.web }) });
  chat.lines.push("/lookup something slow");
  await pause(20);
  chat.lines.push("new");
  await pause(20);
  assert.deepEqual(looking.stopped, ["something slow"]);
  assert.deepEqual([looking.recorded.map(([, looked]) => looked.ended), fresh.recorded.length], [["stopped"], 0]);
  chat.lines.close();
  await chat.running;
});

test("the note under a web answer names up to four sites, opened pages first, and just the time when there are none", () => {
  const looked = (helped: Partial<Helped>): LookedUp => ({ ended: "answered", say: "x", question: "q", ms: 12_668, helped: { answer: "x", error: null, numbers: noNumbers, found: [], opened: [], refused: [], ...helped } });
  assert.equal(fromWebNote(looked({ found: ["a.example", "b.example"], opened: ["b.example", "c.example"] })), "from the web in 12.67 s: b.example, c.example, a.example");
  assert.equal(fromWebNote(looked({ found: ["1.example", "2.example", "3.example", "4.example", "5.example"] })), "from the web in 12.67 s: 1.example, 2.example, 3.example, 4.example");
  assert.equal(fromWebNote(looked({})), "from the web in 12.67 s");
  assert.equal(fromWebNote({ ended: "answered", say: "x", question: "q", ms: 900, helped: null }), "from the web in 0.90 s");
});

test("a failed look-up's note says why in the helper's own words, and no other ending gets one", () => {
  const ended = (how: LookedUp["ended"], error: string | null): LookedUp => ({ ended: how, say: "x", question: "q", ms: 900, helped: { answer: null, error, numbers: noNumbers, found: [], opened: [], refused: [] } });
  assert.equal(lookUpFailedNote(ended("failed", "Claude Code ended without a result. It exited with 1. Not logged in")), "look-up failed: Claude Code ended without a result. It exited with 1. Not logged in");
  assert.equal(lookUpFailedNote(ended("failed", null)), undefined);
  assert.equal(lookUpFailedNote({ ended: "failed", say: "x", question: "q", ms: 1, helped: null }), undefined);
  for (const how of ["answered", "nothing", "timed out", "stopped"] as const) assert.equal(lookUpFailedNote(ended(how, "stopped")), undefined, how);
});

test("when Jarvis uses his look-up tool, the question he sent is shown and he says he's looking it up, on either engine's name for the tool", { timeout: 5_000 }, async () => {
  for (const name of ["look_up", "mcp__web__look_up"]) {
    const spoken: string[] = [];
    const script: Script = async (listener) => {
      listener.text?.("Let me check.");
      listener.tool?.(name, { question: "latest Node.js version" });
      listener.text?.("It's 26.");
      return { text: "It's 26.", firstWordsMs: 300, totalMs: 2000 };
    };
    const chat = wakeChat({ "What's the latest Node?": script }, [], { speak: () => ({ ...fakeSpeech([]), text: (text: string) => void spoken.push(text), tool: () => void spoken.push("<tool>") }) });
    chat.lines.push("What's the latest Node?");
    await pause(20);
    assert.ok(chat.output().includes("Jarvis: Let me check.\n  (looking up: latest Node.js version)\nIt's 26.\n"), chat.output());
    assert.deepEqual(spoken, ["Let me check.", ` ${lookingUp} `, "<tool>", "It's 26."], name);
    chat.lines.close();
    await chat.running;
  }
});

test("any other tool is noted as before and brings no spoken notice", { timeout: 5_000 }, async () => {
  const spoken: string[] = [];
  const script: Script = async (listener) => {
    listener.tool?.("Read", { file_path: "/brain/index.md" });
    listener.text?.("Done.");
    return { text: "Done.", firstWordsMs: 300, totalMs: 2000 };
  };
  const chat = wakeChat({ "Read it": script }, [], { speak: () => ({ ...fakeSpeech([]), text: (text: string) => void spoken.push(text), tool: () => void spoken.push("<tool>") }) });
  chat.lines.push("Read it");
  await pause(20);
  assert.ok(chat.output().includes("  (reading index.md)\n"), chat.output());
  assert.deepEqual(spoken, ["<tool>", "Done."]);
  chat.lines.close();
  await chat.running;
});

test("a look-up within five minutes of an answered one carries that one's question and answer to the helper and says so, but not after five minutes, after one that wasn't answered, or after new", { timeout: 5_000 }, async () => {
  let fresh = fakeWeb();
  const looking = fakeWeb();
  const chat = followChat({}, 0, {
    web: looking.web,
    newChat: async () => ((fresh = fakeWeb()), fresh.tick(looking.web.now() + 1_000), { session: fakeSession({}, []), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [], web: fresh.web }),
  });
  chat.lines.push("/lookup the latest Node version");
  await pause(20);
  looking.answerLast(looking.found("Node 26 is the latest."));
  await pause(20);
  chat.lines.push("/lookup who released it");
  await pause(20);
  const earlier = { question: "the latest Node version", answer: "Node 26 is the latest.", at: 2_300 };
  assert.deepEqual(looking.seen, ["the latest Node version", withEarlier("who released it", earlier)]);
  assert.ok(chat.output().includes(`  (looking up: who released it)\n  (${followingOnNote(earlier)})\nJarvis: ${lookingUp}\n`), chat.output());
  assert.equal(followingOnNote(earlier), "following on from the last look-up: the latest Node version");
  looking.answerLast(looking.found("Its maintainers did."));
  await pause(20);
  const second = { question: "who released it", answer: "Its maintainers did.", at: 4_600 };
  chat.lines.push("/lookup something new");
  await pause(20);
  assert.equal(looking.seen[2], withEarlier("something new", second));
  looking.answerLast(looking.found(null, "Claude Code ended without a result."));
  await pause(20);
  chat.lines.push("/lookup and again");
  await pause(20);
  assert.equal(looking.seen[3], withEarlier("and again", second), "a failed look-up isn't one to follow on from, so the last answered one is used while it's recent");
  looking.answerLast(looking.found("Again."));
  await pause(20);
  looking.tick(followOnMs + 1);
  chat.lines.push("/lookup much later");
  await pause(20);
  assert.equal(looking.seen[4], "much later");
  assert.ok(!chat.output().split("(looking up: much later)")[1].startsWith("\n  (following on"), chat.output());
  looking.answerLast(looking.found("Later."));
  await pause(20);
  chat.lines.push("new");
  await pause(20);
  chat.lines.push("/lookup after new");
  await pause(20);
  assert.deepEqual([fresh.seen, looking.seen.length], [["after new"], 5], "a new chat starts with nothing to follow on from, and its look-ups go to its own helper");
  assert.deepEqual(looking.recorded.map(([, looked]) => looked.followsOn === true), [false, true, true, true, false]);
  assert.deepEqual(chat.asks, [], "typed look-ups open no follow-up");
  chat.lines.close();
  await chat.running;
});

async function spokenLookUp(chat: ReturnType<typeof followChat>, looking: ReturnType<typeof fakeWeb>, id: number, said: string, answer: string) {
  chat.wake.push({ kind: "wake", id });
  await settled();
  chat.wake.push({ kind: "done", id, answer: earsDone(said), textMs: 900 });
  await pause(20);
  looking.answerLast(looking.found(answer));
  await pause(20);
}

async function followSaid(chat: ReturnType<typeof followChat>, id: number, said: string) {
  chat.wake.push({ kind: "wake", id, follow: true });
  await settled();
  chat.wake.push({ kind: "done", id, answer: earsDone(said), textMs: 700 });
  await pause(20);
}

test("what's said in the follow-up after a spoken look-up is checked: look sends it to the helper following on, chat sends it to Jarvis, and the next window after his answer isn't checked", { timeout: 5_000 }, async () => {
  const looking = fakeWeb(["look", "chat"]);
  const chat = followChat({ "Thanks, that's great.": said("You're welcome."), "What else is new?": said("Not much.") }, 0, { web: looking.web });
  await spokenLookUp(chat, looking, 4, "Hey Jarvis, look up the latest Node version.", "Node 26 is the latest.");
  assert.deepEqual(chat.asks, ["ask"], "a spoken look-up's answer opens a follow-up");
  await followSaid(chat, 5, "Who released it?");
  const earlier = { question: "the latest Node version.", answer: "Node 26 is the latest.", at: 2_300 };
  assert.deepEqual(looking.judged, [["Who released it?", earlier]]);
  assert.ok(chat.output().includes(`${heardPrefix}Who released it?\n  (${followOnNote("look", 250)})\n  (looking up: Who released it?)\n  (${followingOnNote(earlier)})\nJarvis: ${lookingUp}\n`), chat.output());
  assert.equal(looking.seen[1], withEarlier("Who released it?", earlier));
  looking.answerLast(looking.found("Its maintainers did."));
  await pause(20);
  assert.deepEqual([looking.recorded[1][1].followsOn, looking.recorded[1][1].judgedMs], [true, 250]);
  assert.deepEqual(chat.asks, ["ask", "ask"]);
  await followSaid(chat, 6, "Thanks, that's great.");
  assert.equal(looking.judged.length, 2);
  assert.ok(chat.output().includes(`${heardPrefix}Thanks, that's great.\n  (${followOnNote("chat", 250)})\nJarvis: You're welcome.`), chat.output());
  assert.equal(looking.seen.length, 2);
  await followSaid(chat, 7, "What else is new?");
  assert.equal(looking.judged.length, 2, "a window after one of his own answers goes to him without a check");
  assert.ok(chat.output().includes(`${heardPrefix}What else is new?\nJarvis: Not much.`), chat.output());
  assert.deepEqual(chat.events.filter((event) => event.startsWith("ask")).length, 2);
  chat.lines.close();
  await chat.running;
});

test("a check that gives no verdict, or fails, sends what was said to Jarvis, and saying look up in the window looks it up following on without a check", { timeout: 5_000 }, async () => {
  const looking = fakeWeb([null, "throw"]);
  const chat = followChat({ "Hmm, interesting.": said("Isn't it."), "Right then.": said("Indeed.") }, 0, { web: looking.web });
  await spokenLookUp(chat, looking, 4, "Hey Jarvis, look up the latest Node version.", "Node 26 is the latest.");
  await followSaid(chat, 5, "Hmm, interesting.");
  assert.ok(chat.output().includes(`  (${followOnNote(null, 250)})\nJarvis: Isn't it.`), chat.output());
  await spokenLookUp(chat, looking, 6, "Hey Jarvis, look up the latest Deno version.", "Deno 3 is the latest.");
  await followSaid(chat, 7, "Right then.");
  assert.ok(chat.output().includes(`${heardPrefix}Right then.\n  (${followOnNote(null, 250)})\nJarvis: Indeed.`), chat.output());
  await spokenLookUp(chat, looking, 8, "Hey Jarvis, look up the latest Bun version.", "Bun 2 is the latest.");
  await followSaid(chat, 9, "Look up who makes it.");
  assert.equal(looking.judged.length, 2, "look up said out loud is a look-up already, so it isn't checked");
  assert.equal(looking.seen[looking.seen.length - 1], withEarlier("who makes it.", { question: "the latest Bun version.", answer: "Bun 2 is the latest.", at: looking.web.now() }));
  chat.lines.close();
  await chat.running;
});

test("without a check to ask, what's said after a look-up goes to Jarvis, and a look-up that isn't answered opens no follow-up", { timeout: 5_000 }, async () => {
  const looking = fakeWeb();
  const web = { ...looking.web, followOn: undefined };
  const chat = followChat({ "Who released it?": said("I don't know.") }, 0, { web });
  await spokenLookUp(chat, looking, 4, "Hey Jarvis, look up the latest Node version.", "Node 26 is the latest.");
  await followSaid(chat, 5, "Who released it?");
  assert.ok(chat.output().includes(`  (${followOnNote(null, 0)})\nJarvis: I don't know.`), chat.output());
  const asked = chat.asks.length;
  chat.wake.push({ kind: "wake", id: 6 });
  await settled();
  chat.wake.push({ kind: "done", id: 6, answer: earsDone("Hey Jarvis, look up nothing at all."), textMs: 900 });
  await pause(20);
  looking.answerLast(looking.found(""));
  await pause(20);
  assert.equal(chat.asks.length, asked, "a look-up that found nothing opens no follow-up");
  chat.lines.close();
  await chat.running;
});

test("only what's heard in the follow-up straight after a look-up is checked: a Hey Jarvis question after that window has gone goes to Jarvis unchecked", { timeout: 5_000 }, async () => {
  const looking = fakeWeb(["look"]);
  const chat = followChat({ "What's the time?": said("Ten past nine.") }, 0, { web: looking.web });
  await spokenLookUp(chat, looking, 4, "Hey Jarvis, look up the latest Node version.", "Node 26 is the latest.");
  chat.wake.push({ kind: "no follow-up", why: "nothing was said" });
  await pause(20);
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  assert.deepEqual(looking.judged, []);
  assert.ok(chat.output().includes(`${heardPrefix}What's the time?\nJarvis: Ten past nine.`), chat.output());
  chat.lines.close();
  await chat.running;
});

test("look-ups said in follow-ups count towards the follow-ups in a row, like any other question", { timeout: 5_000 }, async () => {
  const looking = fakeWeb();
  const chat = followChat({}, 0, { web: looking.web });
  await spokenLookUp(chat, looking, 4, "Hey Jarvis, look up the latest Node version.", "Node 26 is the latest.");
  for (let id = 5; id < 5 + followUpsInARow; id++) {
    await followSaid(chat, id, `Look up thing ${id}.`);
    looking.answerLast(looking.found(`Answer ${id}.`));
    await pause(20);
  }
  assert.equal(chat.asks.length, followUpsInARow);
  assert.ok(chat.output().includes(`  (${followLimitNote})`), chat.output());
  chat.lines.close();
  await chat.running;
});

test("a spoken look up shows its sites on the wall as they come, and a typed /lookup shows none", { timeout: 5_000 }, async () => {
  const sent: WallReport[] = [];
  const wall = createWall({ send: async (report) => void sent.push(report), gapMs: 0, heartbeatMs: 60_000 });
  let finish: () => void = () => {};
  const helper: Helper = (_question, _signal, progress) =>
    new Promise((resolve) => {
      progress?.({ searches: 1, sites: [{ site: "example.org", state: "found" }] });
      finish = () => resolve({ answer: "It is 26.", error: null, numbers: { ...noNumbers, searches: 1 }, found: ["example.org"], opened: [], refused: [] });
    });
  const chat = followChat({}, 0, { speak: () => fakeSpeech([]), web: { helper: lookingOnWall(helper, wall), now: () => 0 }, wall: wall.chat });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Hey Jarvis, look up the latest Node version."), textMs: 900 });
  await pause(20);
  assert.deepEqual(sent[sent.length - 1].lookUp, { step: "reading", searches: 1, cards: [{ site: "example.org", state: "found" }] });
  finish();
  await pause(20);
  assert.ok(sent.some((report) => report.lookUp?.step === "answering"), "once it's answered the cards say so until he speaks");
  const typedFrom = sent.length;
  chat.lines.push("/lookup the weather");
  await pause(20);
  finish();
  await pause(20);
  assert.ok(sent.length > typedFrom, "the typed look-up still shows him looking");
  assert.ok(sent.slice(typedFrom).every((report) => report.lookUp?.step !== "reading" && report.lookUp?.step !== "asking"), "a typed look-up starts no cards of its own");
  chat.lines.close();
  await chat.running;
  wall.close();
});

test("a look-up Claude asks for while answering a spoken question may show on the wall, and one for a typed question may not", { timeout: 5_000 }, async () => {
  const calls: string[] = [];
  const wall = createWall({ send: async () => {}, gapMs: 0, heartbeatMs: 60_000 });
  const tool = { allow: (watch?: () => unknown) => void calls.push(watch === undefined ? "allow" : "allow on the wall"), block: () => void calls.push("block"), stop: () => {} };
  const chat = followChat({ "What's the time?": said("Ten past nine."), "And the date?": said("The 28th.") }, 0, { web: { helper: async () => Promise.reject(new Error("unused")), now: () => 0, tool }, wall: wall.chat });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  chat.lines.push("And the date?");
  await pause(20);
  assert.deepEqual(calls, ["allow on the wall", "block", "allow", "block"]);
  chat.lines.close();
  await chat.running;
  wall.close();
});

test("what's wrong with the server asks the hub for an explanation, says it'll take a minute, then says it, and is never asked of Claude", { timeout: 5_000 }, async () => {
  const spoken: string[] = [];
  const asked: string[] = [];
  const chat = wakeChat({}, [], {
    speak: () => ({ ...fakeSpeech([]), text: (text: string) => void spoken.push(text) }),
    codeWords: { note: async () => ({ say: "unused" }), phone: async () => ({ say: "unused" }), trains: async () => ({ say: "unused" }), explain: { start: async () => (asked.push("start"), { id: "0123456789abcdef" }), wait: async (id) => (asked.push(id), { say: "Caddy keeps restarting.", note: "a note" }) } },
  });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("Jarvis, what's wrong with the server?"), textMs: 900 });
  await pause(20);
  assert.deepEqual(asked, ["start", "0123456789abcdef"]);
  assert.deepEqual(spoken, ["I'll ask Claude to look at the server's numbers. It takes a minute or two.", "Caddy keeps restarting."]);
  assert.ok(chat.output().includes("Jarvis: Caddy keeps restarting.\n  (a note)\n"), chat.output());
  assert.deepEqual(chat.events.filter((event) => event.startsWith("ask")), []);
  chat.lines.close();
  await chat.running;
});

test("with JARVIS_EXPLAIN off, what's wrong with the server goes to Claude as before", { timeout: 5_000 }, async () => {
  const chat = wakeChat({}, [], { codeWords: { note: async () => ({ say: "unused" }), phone: async () => ({ say: "unused" }), trains: async () => ({ say: "unused" }) } });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's wrong with the server?"), textMs: 900 });
  await pause(20);
  assert.ok(!chat.output().includes("I couldn't work out"), chat.output());
  assert.equal(chat.events.filter((event) => event.startsWith("ask")).length, 1, chat.events.join("|"));
  chat.lines.close();
  await chat.running;
});

test("with the timings on, a wake's time to take the recording is logged with what was heard, and a wake that came without one logs none", { timeout: 5_000 }, async () => {
  const chat = wakeChat({ "What's the time?": said("Ten past nine."), "And the date?": said("The 29th.") });
  chat.wake.push({ kind: "wake", id: 4, wakeMs: 180 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 950 });
  await settled();
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("And the date?"), textMs: 700 });
  await settled();
  assert.deepEqual(chat.recorded.map((outcome) => outcome.heard), [{ text: "What's the time?", recordedMs: 3400, textMs: 950, wake: true, wakeMs: 180 }, { text: "And the date?", recordedMs: 3400, textMs: 700, wake: true }]);
  const context: LogContext = { engine: "sdk", thinking: null, model: "m", chats: "fresh", lengthHints: "note", hubTools: "off", hubActions: "off", sessionNotes: "off", voice: "off", kokoroSpeed: 1, speechStart: "sentence", speechStop: "now", speechBundle: "off", spokenStyle: "off", persona: "off", liveFacts: "off" };
  const line = logLine(context, "c", 1, new Date("2026-11-29T12:00:00Z"), { answer: { text: "Ten past nine.", firstWordsMs: 400, totalMs: 900 }, heard: { recordedMs: 3400, textMs: 950, wake: true, wakeMs: 180.4 } });
  assert.deepEqual(line.heard, { recordedMs: 3400, textMs: 950, wake: true, wakeMs: 180 });
  chat.lines.close();
  await chat.running;
});

test("a follow-up that hears only Hey Jarvis keeps listening for the rest instead of asking Claude, at most twice in a row, without counting as a follow-up", { timeout: 5_000 }, async () => {
  assert.equal(relistensInARow, 2);
  const chat = followChat({ "What's the time?": said("Ten past nine."), "What's the weather?": said("Dry."), "Hey Jarvis.": said("Yes?") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await until(() => chat.asks.length === 1);
  assert.deepEqual(chat.asks, ["ask"]);
  chat.wake.push({ kind: "wake", id: 5, follow: true });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("Hey, Jarvis."), textMs: 400 });
  await until(() => chat.asks.length === 2);
  assert.ok(chat.output().includes(`(${onlyAddressedNote})`), chat.output());
  assert.deepEqual(chat.asks, ["ask", "ask"], "listening again straight away");
  assert.equal(chat.recorded.length, 1, "nothing went to Claude");
  chat.wake.push({ kind: "wake", id: 6, follow: true });
  await settled();
  chat.wake.push({ kind: "done", id: 6, answer: earsDone("What's the weather?"), textMs: 700 });
  await until(() => chat.asks.length === 3);
  assert.ok(chat.output().includes("Jarvis: Dry."), chat.output());
  assert.equal(chat.recorded.length, 2);
  for (const id of [7, 8, 9]) {
    const asked = chat.asks.length;
    chat.wake.push({ kind: "wake", id, follow: true });
    await settled();
    chat.wake.push({ kind: "done", id, answer: earsDone("Hey Jarvis."), textMs: 400 });
    await until(() => chat.asks.length > asked);
  }
  assert.equal(chat.output().split(onlyAddressedNote).length - 1, 3, "once, then twice in a row, and no more");
  assert.ok(chat.output().includes("Jarvis: Yes?"), "the third in a row goes to Claude as before");
  chat.lines.close();
  await chat.running;
});

test("the count of bare Hey Jarvises starts again with each new follow-up, even after one that heard nothing", { timeout: 5_000 }, async () => {
  const chat = followChat({ "What's the time?": said("Ten past nine."), "And the date?": said("The third.") });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  for (const id of [5, 6]) {
    chat.wake.push({ kind: "wake", id, follow: true });
    await settled();
    chat.wake.push({ kind: "done", id, answer: earsDone("Hey Jarvis."), textMs: 400 });
    await pause(20);
  }
  chat.wake.push({ kind: "wake", id: 7, follow: true });
  await settled();
  chat.wake.push({ kind: "done", id: 7, answer: unheardDone(7), textMs: 0 });
  await pause(20);
  chat.wake.push({ kind: "wake", id: 8 });
  await settled();
  chat.wake.push({ kind: "done", id: 8, answer: earsDone("And the date?"), textMs: 700 });
  await pause(20);
  chat.wake.push({ kind: "wake", id: 9, follow: true });
  await settled();
  chat.wake.push({ kind: "done", id: 9, answer: earsDone("Hey Jarvis."), textMs: 400 });
  await pause(20);
  assert.equal(chat.output().split(onlyAddressedNote).length - 1, 3, chat.output());
  chat.lines.close();
  await chat.running;
});

test("send that to my phone after a look-up sends the look-up's words, not an older answer", { timeout: 5_000 }, async () => {
  const looking = fakeWeb([]);
  const kept: string[] = [];
  const sent: string[] = [];
  let last: string | null = null;
  const that = { keep: (text: string) => void ((last = text), kept.push(text)), forget: () => void (last = null), wordIn: thatWordIn, act: async (word: ThatWord) => (sent.push(`${word}: ${last ?? "nothing"}`), { say: "Sent to your phone." }) };
  const chat = followChat({ "What's two and two?": said("Four.") }, 0, { web: looking.web, that });
  chat.wake.push({ kind: "wake", id: 3 });
  await settled();
  chat.wake.push({ kind: "done", id: 3, answer: earsDone("What's two and two?"), textMs: 900 });
  await pause(20);
  assert.equal(last, "Four.");
  await spokenLookUp(chat, looking, 4, "Hey Jarvis, look up the latest Node version.", "Node 26 is the latest.");
  assert.equal(last, "Node 26 is the latest.", "the look-up's answer is that now");
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("Send that to my phone."), textMs: 900 });
  await pause(20);
  assert.deepEqual(sent, ["phone: Node 26 is the latest."]);
  chat.lines.close();
  await chat.running;
});

test("a first recording dropped by a second Hey Jarvis is noted and never asked, opens no follow-up even while he's kept listening, and the second is taken and asked", { timeout: 5_000 }, async () => {
  const missed: string[] = [];
  const kept = keepListening({ silenceMs: 20_000, capMs: 60_000, ownerOnly: false });
  kept.start();
  const chat = followChat({ "What's the time?": said("Ten past nine.") }, 0, { conversation: { ...kept, missed: () => void missed.push("missed"), quiet: () => void missed.push("quiet") } });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone(null), textMs: 0, again: true });
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  assert.ok(chat.output().includes(`(${againWhy})\nYou:   (${wakeListeningNote})\nYou: `), chat.output());
  assert.deepEqual(chat.events, ["interrupt", "chime", "interrupt", "interrupt", "chime"]);
  assert.deepEqual([chat.asks, missed], [[], []]);
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("What's the time?"), textMs: 950 });
  await settled();
  assert.equal(chat.events.filter((event) => event.startsWith("ask")).length, 1);
  assert.ok(chat.output().includes("Jarvis: Ten past nine."), chat.output());
  chat.lines.close();
  await chat.running;
});

const couldnt: Script = async () => {
  throw new Error("The API stopped with an error: overloaded");
};

function speakers(...speeches: AnswerSpeech[]) {
  const lines: string[] = [];
  return { lines, speak: () => {
    const speech = speeches.shift() ?? fakeSpeech([]);
    return { ...speech, text: (text: string) => void lines.push(text) };
  } };
}

test("a question said out loud that Claude can't answer gets a line said, and the next one is still asked", { timeout: 5_000 }, async () => {
  const told = speakers();
  const chat = followChat({ "What's the time?": couldnt, "And now?": said("Ten past nine.") }, 0, { speak: told.speak, aloud: true });
  chat.wake.push({ kind: "wake", id: 4 });
  await settled();
  chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
  await pause(20);
  assert.equal(unansweredSay, "Sir, I couldn't reach Claude. Ask me again in a minute.");
  assert.deepEqual(told.lines, [unansweredSay]);
  assert.ok(chat.output().includes(`Jarvis couldn't answer: The API stopped with an error: overloaded\n`), chat.output());
  assert.deepEqual(chat.asks, [], "nothing was answered, so there's nothing to follow up");
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("And now?"), textMs: 900 });
  await pause(20);
  assert.ok(chat.events.includes("ask And now?"), "the line isn't passed on with the next question");
  assert.deepEqual(told.lines, [unansweredSay, "Ten past nine."]);
  chat.lines.close();
  await chat.running;
});

test("a typed question Claude can't answer is only shown, and so is one stopped with the chat", { timeout: 5_000 }, async () => {
  const told = speakers();
  const chat = wakeChat({ "What's the time?": couldnt, Stop: async () => Promise.reject(new Error(closedMessage)) }, [], { speak: told.speak });
  chat.lines.push("What's the time?");
  await settled();
  chat.wake.push({ kind: "wake", id: 5 });
  await settled();
  chat.wake.push({ kind: "done", id: 5, answer: earsDone("Stop"), textMs: 900 });
  await pause(20);
  assert.deepEqual(told.lines, []);
  chat.lines.close();
  await chat.running;
});

test("when a spoken question runs out of time and the chat has to end, the line is heard out first, but never for longer than the limit", { timeout: 5_000 }, async () => {
  for (const ends of [true, false]) {
    let finish = () => {};
    const done = new Promise<void>((resolve) => (finish = resolve));
    const cuts: string[] = [];
    const held: AnswerSpeech = { ...fakeSpeech([]), stop: () => (cuts.push("cut"), finish()), done: () => done };
    const told = speakers(fakeSpeech([]), held);
    const chat = wakeChat({ "What's the time?": () => new Promise<Answer>(() => {}) }, [], { speak: told.speak, questionTimeoutMs: 20, lastWordsMs: ends ? 60_000 : 150 });
    chat.wake.push({ kind: "wake", id: 4 });
    await settled();
    chat.wake.push({ kind: "done", id: 4, answer: earsDone("What's the time?"), textMs: 900 });
    await until(() => told.lines.length > 0);
    await pause(50);
    assert.deepEqual([told.lines, cuts], [[unansweredSay], []], "still talking, and nothing cuts it off");
    if (ends) finish();
    await until(() => chat.output().includes("Jarvis has stopped"));
    assert.ok(chat.output().includes("Jarvis has stopped. Start him again"), chat.output());
    await chat.running;
  }
});
