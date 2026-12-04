import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { answerLogFile, errorKind, logLine, logVersion, speechLine, startAnswerLog, type LogContext, type Outcome } from "./answer-log.js";
import type { SpeechReport } from "./speech-queue.js";
import type { Answer } from "./timing.js";

const apiKeep: LogContext = { engine: "api", thinking: "keep", model: "claude-haiku-5-5", chats: "fresh", lengthHints: "note", hubTools: "off", hubActions: "off", sessionNotes: "off", voice: "off", kokoroSpeed: 1, speechStart: "sentence", speechStop: "now", speechBundle: "off", spokenStyle: "off", persona: "off", liveFacts: "off" };
const at = new Date("2026-11-16T18:30:00.000Z");

const answered: Answer = {
  text: "Your notes cover the hub and your family.",
  firstWordsMs: 640,
  totalMs: 2100,
  stats: { rounds: 2, toolUses: 1, inputTokens: 5200, cacheWriteTokens: 1200, cacheReadTokens: 3000, outputTokens: 90, costUsd: 0.000565, earlierThinkingBlocks: 3, recovered: true, largestRequestTokens: 2900, lastRequestTokens: 2900, refusedTools: ["read_file"], spokeFirst: true, retried: true },
};

function fakeLog(context: LogContext = apiKeep, failAppends = 0) {
  const written: string[] = [];
  const warnings: string[] = [];
  let attempts = 0;
  const { record, rate, newChat } = startAnswerLog(context, {
    append: async (text) => {
      attempts++;
      if (attempts <= failAppends) throw new Error("EACCES: permission denied");
      written.push(text);
    },
    now: () => at,
    chat: "chat-1",
    warn: (message) => warnings.push(message),
    costSoFar: () => null,
  });
  return { record, rate, newChat, written, warnings, attempts: () => attempts };
}

test("the log lives in jarvis/data, next to src and dist", () => {
  assert.equal(answerLogFile, fileURLToPath(new URL("../data/answers.jsonl", import.meta.url)));
});

test("the log keeps which persona and whether live facts were on, voice on or off, but never the persona's words", () => {
  for (const voice of ["off", "kokoro"] as const) {
    const line = logLine({ ...apiKeep, voice, persona: "butler", liveFacts: "on" }, "chat-1", 1, at, { answer: answered });
    assert.equal(line.persona, "butler");
    assert.equal(line.liveFacts, "on");
  }
  assert.deepEqual([logLine(apiKeep, "chat-1", 1, at, { answer: answered })].map((line) => [line.persona, line.liveFacts]), [["off", "off"]]);
});

test("an answer becomes one line of numbers, with none of its words", () => {
  assert.deepEqual(logLine(apiKeep, "chat-1", 3, at, { answer: answered }), {
    v: logVersion,
    at: "2026-11-16T18:30:00.000Z",
    chat: "chat-1",
    question: 3,
    engine: "api",
    thinking: "keep",
    model: "claude-haiku-5-5",
    chats: "fresh",
    lengthHints: "note",
    hubTools: "off",
    hubActions: "off",
    sessionNotes: "off",
    voice: "off",
    persona: "off",
    liveFacts: "off",
    ok: true,
    error: null,
    firstWordsMs: 640,
    totalMs: 2100,
    rounds: 2,
    toolUses: 1,
    inputTokens: 5200,
    cacheWriteTokens: 1200,
    cacheReadTokens: 3000,
    outputTokens: 90,
    costUsd: 0.000565,
    earlierThinkingBlocks: 3,
    recovered: true,
    largestRequestTokens: 2900,
    refusedTools: 1,
    spokeFirst: true,
    retried: true,
  });
  assert.doesNotMatch(JSON.stringify(logLine(apiKeep, "chat-1", 3, at, { answer: answered })), /notes|family|read_file/);
});

test("a failure is logged as a kind of failure, never its message", () => {
  const line = logLine(apiKeep, "chat-1", 1, at, { error: "Your notes say the spare key is under the blue pot" });
  assert.equal(line.ok, false);
  assert.equal(line.error, "other");
  assert.equal(line.totalMs, null);
  assert.equal(line.inputTokens, null);
  assert.equal(line.cacheReadTokens, null);
  assert.equal(line.recovered, null);
  assert.equal(line.largestRequestTokens, null);
  assert.equal(line.refusedTools, null);
  assert.equal(line.spokeFirst, null);
  assert.equal(line.retried, null);
  assert.doesNotMatch(JSON.stringify(line), /spare key|blue pot/);
});

test("whether Jarvis spoke before his first tool is logged as the engine reported it: yes, no, or no tool used", () => {
  const spoke = (spokeFirst: boolean | null) => ({ answer: { ...answered, stats: { ...answered.stats!, spokeFirst } } });
  assert.equal(logLine(apiKeep, "chat-1", 1, at, spoke(false)).spokeFirst, false);
  assert.equal(logLine(apiKeep, "chat-1", 1, at, spoke(null)).spokeFirst, null);
  assert.equal(logLine(apiKeep, "chat-1", 1, at, { answer: { text: "Hi.", firstWordsMs: null, totalMs: 900 } }).spokeFirst, null);
});

test("an unknown largest request is logged as unknown, not zero", () => {
  assert.equal(logLine(apiKeep, "chat-1", 1, at, { answer: { ...answered, stats: { ...answered.stats!, largestRequestTokens: null } } }).largestRequestTokens, null);
});

test("a retry is logged as yes or no for the plain API call, and unknown for the Agent SDK", () => {
  assert.equal(logLine(apiKeep, "chat-1", 1, at, { answer: { ...answered, stats: { ...answered.stats!, retried: false } } }).retried, false);
  assert.equal(logLine({ engine: "sdk", thinking: null, model: "claude-haiku-5-5", chats: "fresh", lengthHints: "note", hubTools: "off", hubActions: "off", sessionNotes: "off", voice: "off", kokoroSpeed: 1, speechStart: "sentence", speechStop: "now", speechBundle: "off", spokenStyle: "off", persona: "off", liveFacts: "off" }, "chat-1", 1, at, { answer: { ...answered, stats: { ...answered.stats!, retried: null } } }).retried, null);
});

test("refused tools are counted, not named, and an answer with none counts zero", () => {
  const none = { ...answered, stats: { ...answered.stats!, refusedTools: [] } };
  assert.equal(logLine(apiKeep, "chat-1", 1, at, { answer: none }).refusedTools, 0);
  const two = { ...answered, stats: { ...answered.stats!, refusedTools: ["Read", "Grep"] } };
  assert.equal(logLine(apiKeep, "chat-1", 1, at, { answer: two }).refusedTools, 2);
});

test("an answer without numbers logs its timings and leaves the rest empty", () => {
  const line = logLine(apiKeep, "chat-1", 1, at, { answer: { text: "Hi.", firstWordsMs: null, totalMs: 900 } });
  assert.equal(line.ok, true);
  assert.equal(line.firstWordsMs, null);
  assert.equal(line.totalMs, 900);
  assert.equal(line.rounds, null);
  assert.equal(line.costUsd, null);
});

test("times are logged to the whole millisecond, and costs without floating-point noise", () => {
  const line = logLine(apiKeep, "c", 1, at, {
    answer: { ...answered, firstWordsMs: 178.83546499999989, totalMs: 180.5, stats: { ...answered.stats!, costUsd: 0.00027420000000000005 } },
  });
  assert.equal(line.firstWordsMs, 179);
  assert.equal(line.totalMs, 181);
  assert.equal(line.costUsd, 0.0002742);
  assert.equal(logLine(apiKeep, "c", 1, at, { answer: { ...answered, stats: { ...answered.stats!, costUsd: 0.000000004 } } }).costUsd, 0);
});

test("the thinking setting is only logged for the plain API engine, which is the only one it changes", () => {
  assert.equal(logLine({ engine: "sdk", thinking: "drop", model: "m", chats: "fresh", lengthHints: "note", hubTools: "off", hubActions: "off", sessionNotes: "off", voice: "off", kokoroSpeed: 1, speechStart: "sentence", speechStop: "now", speechBundle: "off", spokenStyle: "off", persona: "off", liveFacts: "off" }, "c", 1, at, { answer: answered }).thinking, null);
  assert.equal(logLine({ engine: "api", thinking: "drop", model: "m", chats: "fresh", lengthHints: "note", hubTools: "off", hubActions: "off", sessionNotes: "off", voice: "off", kokoroSpeed: 1, speechStart: "sentence", speechStop: "now", speechBundle: "off", spokenStyle: "off", persona: "off", liveFacts: "off" }, "c", 1, at, { answer: answered }).thinking, "drop");
});

test("each line says whether the chat was fresh or resumed", () => {
  assert.equal(logLine({ ...apiKeep, chats: "resume" }, "c", 1, at, { answer: answered }).chats, "resume");
  assert.equal(logLine(apiKeep, "c", 1, at, { error: "Overloaded" }).chats, "fresh");
});

test("failures are sorted into kinds", () => {
  const kinds: [string, string][] = [
    ["The API replied 400: messages: text content blocks must contain non-whitespace text", "api 400"],
    ["The API replied 529: Overloaded", "api 529"],
    ["The API didn't answer in time", "api timeout"],
    ["Couldn't reach the API", "api unreachable"],
    ["The API stopped with an error: overloaded_error", "api stream error"],
    ["The API sent no answer", "api empty"],
    ["No answer within 120 seconds", "timeout"],
    ["The answer was cut off", "cut off"],
    ["The answer was cut off part-way through using a tool", "cut off"],
    ["Gave up after 10 rounds of tool use", "too many tool rounds"],
    ["Refused: Read", "other"],
    ["error_max_turns", "engine error"],
    ["The agent stopped", "engine stopped"],
    ["Something new", "other"],
    ["", "other"],
  ];
  for (const [message, kind] of kinds) assert.equal(errorKind(message), kind, message);
});

test("messages that only start like a known failure aren't trusted to be one", () => {
  assert.equal(errorKind("The API replied 4000: nope"), "other");
  assert.equal(errorKind("Say: The API replied 400: x"), "other");
  assert.equal(errorKind("No answer within 120 seconds, said your notes"), "other");
  assert.equal(errorKind("error_Your notes"), "other");
  assert.equal(errorKind("The agent stopped talking about the spare key"), "other");
});

test("each line is JSON on its own line, numbered by question within the chat", async () => {
  const { record, written } = fakeLog();
  await record({ answer: answered });
  await record({ error: "No answer within 120 seconds" });
  await record({ answer: answered });
  assert.equal(written.length, 3);
  assert.ok(written.every((text) => text.endsWith("\n") && !text.slice(0, -1).includes("\n")));
  const lines = written.map((text) => JSON.parse(text));
  assert.deepEqual(
    lines.map((line) => [line.question, line.ok, line.error, line.chat]),
    [
      [1, true, null, "chat-1"],
      [2, false, "timeout", "chat-1"],
      [3, true, null, "chat-1"],
    ],
  );
});

test("if the log can't be written, it says so once, stops trying, and the chat carries on", async () => {
  const { record, written, warnings, attempts } = fakeLog(apiKeep, 1);
  const outcomes: Outcome[] = [{ answer: answered }, { answer: answered }, { error: "Refused: Read" }];
  for (const outcome of outcomes) await assert.doesNotReject(record(outcome));
  assert.deepEqual(warnings, ["Couldn't write to the answer log, so the rest of this chat won't be logged: EACCES: permission denied"]);
  assert.equal(attempts(), 1);
  assert.deepEqual(written, []);
});

test("a write failure that isn't an Error is still reported", async () => {
  const warnings: string[] = [];
  const { record } = startAnswerLog(apiKeep, {
    append: () => Promise.reject("disk full"),
    now: () => at,
    chat: "c",
    warn: (message) => warnings.push(message),
    costSoFar: () => null,
  });
  await record({ answer: answered });
  assert.deepEqual(warnings, ["Couldn't write to the answer log, so the rest of this chat won't be logged: disk full"]);
});

test("a failed question's cost is what the chat's running total grew by, so the totals include failures", async () => {
  const written: string[] = [];
  const totals: (number | null)[] = [null, 0.001, 0.0025, 0.0025, 0.004];
  let reads = 0;
  const { record } = startAnswerLog(apiKeep, {
    append: async (text) => {
      written.push(text);
    },
    now: () => at,
    chat: "c",
    warn: () => {},
    costSoFar: () => totals[Math.min(reads++, totals.length - 1)],
  });
  await record({ answer: { ...answered, stats: { ...answered.stats!, costUsd: 0.001 } } });
  await record({ error: "Gave up after 10 rounds of tool use" });
  await record({ error: "The API replied 400: bad" });
  await record({ answer: { ...answered, stats: { ...answered.stats!, costUsd: 0.0015 } } });
  assert.deepEqual(
    written.map((text) => JSON.parse(text).costUsd),
    [0.001, 0.0015, 0, 0.0015],
  );
});

test("a failed question's cost is unknown when the chat's cost is", async () => {
  const written: string[] = [];
  const { record } = startAnswerLog(apiKeep, {
    append: async (text) => {
      written.push(text);
    },
    now: () => at,
    chat: "c",
    warn: () => {},
    costSoFar: () => null,
  });
  await record({ error: "No answer within 120 seconds" });
  assert.equal(JSON.parse(written[0]).costUsd, null);
});


test("a rating marks the latest question, as its own line with no words in it", async () => {
  const { record, rate, written } = fakeLog();
  await record({ answer: answered });
  await record({ answer: answered });
  assert.equal(await rate("good"), "saved");
  assert.deepEqual(JSON.parse(written[2]), { v: logVersion, kind: "rating", at: "2026-11-16T18:30:00.000Z", chat: "chat-1", question: 2, rating: "good" });
});

test("rating again adds another line, so the last one counts", async () => {
  const { record, rate, written } = fakeLog();
  await record({ answer: answered });
  await rate("good");
  await rate("bad");
  assert.deepEqual(
    written.slice(1).map((text) => [JSON.parse(text).question, JSON.parse(text).rating]),
    [
      [1, "good"],
      [1, "bad"],
    ],
  );
});

test("there's nothing to rate before the first answer, or when the latest question failed, and the two are told apart", async () => {
  const { record, rate, written } = fakeLog();
  assert.equal(await rate("good"), "nothing to rate");
  await record({ answer: answered });
  await record({ error: "No answer within 120 seconds" });
  assert.equal(await rate("bad"), "last failed");
  assert.equal(written.length, 2);
});

test("a rating isn't saved once the log is broken, and a rating that can't be written breaks it", async () => {
  const broken = fakeLog(apiKeep, 1);
  await broken.record({ answer: answered });
  assert.equal(await broken.rate("good"), "log broken");
  assert.equal(broken.attempts(), 1);
  const warnings: string[] = [];
  const { record, rate } = startAnswerLog(apiKeep, {
    append: async (text) => {
      if (text.includes('"kind":"rating"')) throw new Error("disk full");
    },
    now: () => at,
    chat: "c",
    warn: (message) => warnings.push(message),
    costSoFar: () => null,
  });
  await record({ answer: answered });
  assert.equal(await rate("good"), "log broken");
  assert.equal(await rate("bad"), "log broken");
  assert.equal(warnings.length, 1);
});

test("starting a new chat logs how many questions the old one had and how big its last request was, never its words", async () => {
  const log = fakeLog();
  await log.newChat(5000);
  assert.deepEqual(log.written, []);
  await log.record({ answer: answered });
  await log.record({ error: "api 529" });
  await log.newChat(2900);
  assert.deepEqual(JSON.parse(log.written.at(-1) ?? ""), { v: logVersion, kind: "new chat", at: at.toISOString(), chat: "chat-1", questions: 2, lastRequestTokens: 2900 });
  await log.newChat(null);
  assert.equal(JSON.parse(log.written.at(-1) ?? "").lastRequestTokens, null);
});

test("a broken log doesn't try to log a new chat", async () => {
  const log = fakeLog(apiKeep, 1);
  await log.record({ answer: answered });
  await log.newChat(2900);
  assert.equal(log.attempts(), 1);
});

test("each line says whether the hub's actions were offered", () => {
  assert.equal(logLine({ ...apiKeep, hubTools: "on", hubActions: "on" }, "chat-1", 1, at, { answer: answered }).hubActions, "on");
  assert.equal(logLine(apiKeep, "chat-1", 1, at, { error: "Overloaded" }).hubActions, "off");
});

test("each line says whether the sessions' notes were loaded", () => {
  assert.equal(logLine({ ...apiKeep, sessionNotes: "on" }, "chat-1", 1, at, { answer: answered }).sessionNotes, "on");
  assert.equal(logLine(apiKeep, "chat-1", 1, at, { error: "Overloaded" }).sessionNotes, "off");
});

test("each line says whether Jarvis had a voice, and which engine spoke", () => {
  assert.equal(logLine({ ...apiKeep, voice: "kokoro" }, "chat-1", 1, at, { answer: answered }).voice, "kokoro");
  assert.equal(logLine({ ...apiKeep, voice: "kokoro" }, "chat-1", 1, at, { error: "Overloaded" }).voice, "kokoro");
  assert.equal(logLine(apiKeep, "chat-1", 1, at, { answer: answered }).voice, "off");
  assert.equal(logLine({ ...apiKeep, engine: "sdk", thinking: null, voice: "kokoro" }, "chat-1", 1, at, { answer: answered }).voice, "kokoro");
});

test("each line says whether the hub's tools were switched on", () => {
  assert.equal(logLine({ ...apiKeep, hubTools: "on" }, "chat-1", 1, at, { answer: answered }).hubTools, "on");
  assert.equal(logLine(apiKeep, "chat-1", 1, at, { error: "Overloaded" }).hubTools, "off");
});

test("each line says who was set to say a chat was getting long", () => {
  assert.equal(logLine({ ...apiKeep, lengthHints: "jarvis" }, "chat-1", 1, at, { answer: answered }).lengthHints, "jarvis");
  assert.equal(logLine(apiKeep, "chat-1", 1, at, { error: "Overloaded" }).lengthHints, "note");
});

const spokenWell = { firstSentenceMs: 900.4, firstSoundMadeMs: 1700.6, firstSoundMs: 1750.2, longestSilenceMs: 320.6, spoken: 2, failed: 1, failedMaking: 1, failedPlaying: 0, left: 3, requests: 4, requestedSentences: 6, problem: "Kokoro replied 500", gaveUp: false, tooLong: true, stopped: true };

test("with a voice, each answer's line says how his speech was set to start, and without one it doesn't", () => {
  assert.equal(logLine({ ...apiKeep, voice: "kokoro", speechStart: "clause" }, "chat-1", 1, at, { answer: answered }).speechStart, "clause");
  assert.equal(logLine({ ...apiKeep, voice: "kokoro" }, "chat-1", 1, at, { error: "Overloaded" }).speechStart, "sentence");
  assert.equal("speechStart" in logLine({ ...apiKeep, speechStart: "clause" }, "chat-1", 1, at, { answer: answered }), false);
  assert.equal("speechStart" in logLine(apiKeep, "chat-1", 1, at, { error: "Overloaded" }), false);
});

test("with a voice, each answer's line says how he was set to stop when interrupted, and without one it doesn't", () => {
  assert.equal(logLine({ ...apiKeep, voice: "kokoro", speechStop: "sentence" }, "chat-1", 1, at, { answer: answered }).speechStop, "sentence");
  assert.equal(logLine({ ...apiKeep, voice: "kokoro" }, "chat-1", 1, at, { error: "Overloaded" }).speechStop, "now");
  assert.equal("speechStop" in logLine({ ...apiKeep, speechStop: "sentence" }, "chat-1", 1, at, { answer: answered }), false);
  assert.equal("speechStop" in logLine(apiKeep, "chat-1", 1, at, { error: "Overloaded" }), false);
  const keys = Object.keys(logLine({ ...apiKeep, voice: "kokoro" }, "chat-1", 1, at, { answer: answered }));
  assert.equal(keys.indexOf("speechStop"), keys.indexOf("speechStart") + 1);
});

test("a speech line has the answer it belongs to, its three times in whole milliseconds and its counts, with failures split into couldn't be made and couldn't be played and how many requests Kokoro got for how many sentences, and never the error a sentence failed with", () => {
  assert.deepEqual(speechLine("chat-1", 3, at, spokenWell), {
    v: logVersion,
    kind: "speech",
    at: "2026-11-16T18:30:00.000Z",
    chat: "chat-1",
    question: 3,
    firstSentenceMs: 900,
    firstSoundMadeMs: 1701,
    firstSoundMs: 1750,
    longestSilenceMs: 321,
    spoken: 2,
    failed: 1,
    failedMaking: 1,
    failedPlaying: 0,
    left: 3,
    requests: 4,
    requestedSentences: 6,
    stopped: true,
    gaveUp: false,
    tooLong: true,
  });
  assert.deepEqual(speechLine("chat-1", 1, at, { ...spokenWell, firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, spoken: 0, gaveUp: true }).firstSoundMs, null);
  assert.equal(speechLine("chat-1", 1, at, { ...spokenWell, gaveUp: true }).gaveUp, true);
  const flags = (report: Partial<typeof spokenWell>) => {
    const line = speechLine("chat-1", 1, at, { ...spokenWell, stopped: false, gaveUp: false, tooLong: false, ...report });
    return [line.stopped, line.gaveUp, line.tooLong];
  };
  assert.deepEqual(flags({ stopped: true }), [true, false, false]);
  assert.deepEqual(flags({ gaveUp: true }), [false, true, false]);
  assert.deepEqual(flags({ tooLong: true }), [false, false, true]);
  const counts = speechLine("chat-1", 1, at, { ...spokenWell, spoken: 7, failed: 8, failedMaking: 3, failedPlaying: 5, left: 9, requests: 10, requestedSentences: 11 });
  assert.deepEqual([counts.spoken, counts.failed, counts.failedMaking, counts.failedPlaying, counts.left, counts.requests, counts.requestedSentences], [7, 8, 3, 5, 9, 10, 11]);
});

function speechLog() {
  const written: Record<string, unknown>[] = [];
  const log = startAnswerLog({ ...apiKeep, voice: "kokoro" }, { append: async (text) => void written.push(JSON.parse(text)), now: () => at, chat: "chat-1", warn: () => {}, costSoFar: () => null });
  return { log, written };
}

test("an answer's speech is logged against that answer's question number", async () => {
  const { log, written } = speechLog();
  await log.record({ answer: answered });
  await log.speech(Promise.resolve(spokenWell));
  await log.record({ answer: answered });
  await log.speech(Promise.resolve({ ...spokenWell, firstSoundMs: 2222 }));
  assert.deepEqual(
    written.map((line) => [line.kind ?? "answer", line.question, line.firstSoundMs]),
    [
      ["answer", 1, undefined],
      ["speech", 1, 1750],
      ["answer", 2, undefined],
      ["speech", 2, 2222],
    ],
  );
  assert.equal(JSON.stringify(written).includes("Kokoro replied 500"), false);
});

test("a speech is logged against the answer that was last logged when its speech was handed over, however late the speech ends", async () => {
  const { log, written } = speechLog();
  await log.record({ answer: answered });
  let ended = (_report: typeof spokenWell) => {};
  const first = log.speech(new Promise((resolve) => (ended = resolve)));
  await log.record({ answer: answered });
  await log.speech(Promise.resolve({ ...spokenWell, firstSoundMs: 2222 }));
  ended({ ...spokenWell, firstSoundMs: 1111 });
  await first;
  assert.deepEqual(
    written.map((line) => [line.kind ?? "answer", line.question, line.firstSoundMs]),
    [
      ["answer", 1, undefined],
      ["answer", 2, undefined],
      ["speech", 2, 2222],
      ["speech", 1, 1111],
    ],
  );
  await log.record({ error: "Overloaded" });
  let late = (_report: typeof spokenWell) => {};
  const afterFailure = log.speech(new Promise((resolve) => (late = resolve)));
  await log.record({ answer: answered });
  late(spokenWell);
  await afterFailure;
  assert.deepEqual(written.slice(4).map((line) => [line.kind ?? "answer", line.question]), [["answer", 3], ["answer", 4]]);
});

test("no speech is logged before any answer, or after a question that failed", async () => {
  const { log, written } = speechLog();
  await log.speech(Promise.resolve(spokenWell));
  assert.equal(written.length, 0);
  await log.record({ answer: answered });
  await log.record({ error: "Overloaded" });
  await log.speech(Promise.resolve(spokenWell));
  assert.deepEqual(
    written.map((line) => line.kind ?? "answer"),
    ["answer", "answer"],
  );
});

test("once the log is broken, speech isn't logged either", async () => {
  const warned: string[] = [];
  let fail = false;
  const log = startAnswerLog({ ...apiKeep, voice: "kokoro" }, { append: async () => (fail ? Promise.reject(new Error("disk full")) : undefined), now: () => at, chat: "chat-1", warn: (message) => warned.push(message), costSoFar: () => null });
  await log.record({ answer: answered });
  fail = true;
  await log.speech(Promise.resolve(spokenWell));
  await log.speech(Promise.resolve(spokenWell));
  assert.equal(warned.length, 1);
});

test("a speech that was still being spoken when the log broke isn't written", async () => {
  const warned: string[] = [];
  let tries = 0;
  let fail = false;
  const log = startAnswerLog({ ...apiKeep, voice: "kokoro" }, { append: async () => {
      tries++;
      if (fail) throw new Error("disk full");
    }, now: () => at, chat: "chat-1", warn: (message) => warned.push(message), costSoFar: () => null });
  await log.record({ answer: answered });
  let end = (_report: SpeechReport) => {};
  const spoken = log.speech(new Promise<SpeechReport>((resolve) => (end = resolve)));
  fail = true;
  await log.record({ answer: answered });
  end(spokenWell);
  await spoken;
  assert.deepEqual([tries, warned.length], [2, 1]);
});

test("an answer and a speech line that fail to be written at the same moment give one warning", async () => {
  const warned: string[] = [];
  let tries = 0;
  let fail = false;
  const log = startAnswerLog({ ...apiKeep, voice: "kokoro" }, { append: async () => {
      tries++;
      if (fail) throw new Error("disk full");
    }, now: () => at, chat: "chat-1", warn: (message) => warned.push(message), costSoFar: () => null });
  await log.record({ answer: answered });
  let end = (_report: SpeechReport) => {};
  const spoken = log.speech(new Promise<SpeechReport>((resolve) => (end = resolve)));
  fail = true;
  end(spokenWell);
  await Promise.all([log.record({ answer: answered }), spoken]);
  assert.deepEqual([tries, warned.length], [3, 1]);
});

test("an answer's line records Kokoro's speed, only when the voice is Kokoro, right after the voice", () => {
  assert.equal(logLine({ ...apiKeep, voice: "kokoro", kokoroSpeed: 0.85 }, "chat-1", 1, at, { answer: answered }).kokoroSpeed, 0.85);
  assert.equal(logLine({ ...apiKeep, voice: "kokoro" }, "chat-1", 1, at, { error: "Overloaded" }).kokoroSpeed, 1);
  assert.equal("kokoroSpeed" in logLine({ ...apiKeep, voice: "piper", kokoroSpeed: 0.85 }, "chat-1", 1, at, { answer: answered }), false);
  assert.equal("kokoroSpeed" in logLine({ ...apiKeep, kokoroSpeed: 0.85 }, "chat-1", 1, at, { answer: answered }), false);
  const keys = Object.keys(logLine({ ...apiKeep, voice: "kokoro" }, "chat-1", 1, at, { answer: answered }));
  assert.equal(keys.indexOf("kokoroSpeed"), keys.indexOf("voice") + 1);
});

test("an answer's line records whether his answers were written for the ear, only with the voice on, after how he stops", () => {
  assert.equal(logLine({ ...apiKeep, voice: "kokoro", spokenStyle: "on" }, "chat-1", 1, at, { answer: answered }).spokenStyle, "on");
  assert.equal(logLine({ ...apiKeep, voice: "kokoro" }, "chat-1", 1, at, { error: "Overloaded" }).spokenStyle, "off");
  assert.equal("spokenStyle" in logLine({ ...apiKeep, spokenStyle: "on" }, "chat-1", 1, at, { answer: answered }), false);
  assert.equal("spokenStyle" in logLine(apiKeep, "chat-1", 1, at, { error: "Overloaded" }), false);
  const keys = Object.keys(logLine({ ...apiKeep, voice: "kokoro", spokenStyle: "on" }, "chat-1", 1, at, { answer: answered }));
  assert.equal(keys.indexOf("spokenStyle"), keys.indexOf("speechBundle") + 1);
});

test("an answer's line records whether his sentences were bundled, only with the voice on, after how he stops", () => {
  assert.equal(logLine({ ...apiKeep, voice: "kokoro", speechBundle: "on" }, "chat-1", 1, at, { answer: answered }).speechBundle, "on");
  assert.equal(logLine({ ...apiKeep, voice: "kokoro" }, "chat-1", 1, at, { error: "Overloaded" }).speechBundle, "off");
  assert.equal("speechBundle" in logLine({ ...apiKeep, speechBundle: "on" }, "chat-1", 1, at, { answer: answered }), false);
  assert.equal("speechBundle" in logLine(apiKeep, "chat-1", 1, at, { error: "Overloaded" }), false);
  const keys = Object.keys(logLine({ ...apiKeep, voice: "kokoro", speechBundle: "on" }, "chat-1", 1, at, { answer: answered }));
  assert.equal(keys.indexOf("speechBundle"), keys.indexOf("speechStop") + 1);
});

test("a spoken question's voice goes in the log only as owner, known or unknown, never the name", async () => {
  const { logLine } = await import("./answer-log.js");
  const context = { engine: "api" as const, thinking: "keep" as const, model: "m", chats: "fresh" as const, lengthHints: "note" as const, hubTools: "off" as const, hubActions: "off" as const, sessionNotes: "off" as const, voice: "off" as const, kokoroSpeed: 1, speechStart: "sentence" as const, speechStop: "now" as const, speechBundle: "off" as const, spokenStyle: "off" as const, persona: "off", liveFacts: "off" as const };
  const answer = { text: "Hi.", firstWordsMs: 1, totalMs: 2 };
  const heard = (voice?: { who: string | null; owner: boolean }) => logLine(context, "c", 1, new Date(0), { answer, heard: { recordedMs: 1, textMs: 1, ...(voice === undefined ? {} : { voice }) } }).heard;
  assert.equal(heard({ who: "me", owner: true })?.voice, "owner");
  assert.equal(heard({ who: "guest", owner: false })?.voice, "known");
  assert.equal(heard({ who: null, owner: false })?.voice, "unknown");
  assert.equal(heard()?.voice, undefined);
  assert.ok(!JSON.stringify(heard({ who: "guest", owner: false })).includes("guest"));
});

test("a question from the phone is marked phone: true in its line, and any other question has no phone field", () => {
  const phone = logLine(apiKeep, "c", 1, at, { answer: answered, phone: true });
  assert.equal(phone.phone, true);
  const failed = logLine(apiKeep, "c", 2, at, { error: "The API sent no answer", phone: true });
  assert.equal(failed.phone, true);
  const typed = logLine(apiKeep, "c", 3, at, { answer: answered });
  assert.equal("phone" in typed, false);
  assert.ok(!JSON.stringify(phone).includes(answered.text), "still no words");
});

test("each answer notes the look-up rule after outside text only when it's ask or block, so a log line is unchanged with it off", () => {
  const at = new Date("2026-12-02T01:00:00Z");
  const failed: Outcome = { error: "no" };
  assert.equal("webAfterOutside" in logLine(apiKeep, "c", 1, at, failed), false);
  assert.equal(logLine({ ...apiKeep, webAfterOutside: "ask" }, "c", 1, at, failed).webAfterOutside, "ask");
  assert.equal(logLine({ ...apiKeep, webAfterOutside: "block" }, "c", 1, at, failed).webAfterOutside, "block");
  assert.equal("webAfterOutside" in logLine({ ...apiKeep, webAfterOutside: "off" }, "c", 1, at, failed), false);
});

test("with JARVIS_WEB_AFTER_OUTSIDE on, each answer carries that message's look-ups asked, yes and refused; off, none of them", () => {
  const counts = { asked: 2, yes: 1, refused: 3 };
  for (const mode of ["ask", "block"] as const) {
    const line = logLine({ ...apiKeep, webAfterOutside: mode }, "chat-1", 1, at, { answer: answered }, null, counts);
    assert.deepEqual([line.outsideAsked, line.outsideYes, line.outsideRefused], [2, 1, 3], mode);
  }
  for (const context of [apiKeep, { ...apiKeep, webAfterOutside: "off" as const }]) {
    const line = logLine(context, "chat-1", 1, at, { answer: answered }, null, counts);
    for (const field of ["outsideAsked", "outsideYes", "outsideRefused"]) assert.equal(field in line, false, field);
  }
  const unset = logLine({ ...apiKeep, webAfterOutside: "ask" }, "chat-1", 1, at, { answer: answered });
  assert.equal("outsideAsked" in unset, false, "and none without a look-up tool to count them");
});

test("the log asks for the counts as each answer is written, so they're that message's", async () => {
  const lines: string[] = [];
  let counts = { asked: 1, yes: 1, refused: 0 };
  const log = startAnswerLog({ ...apiKeep, webAfterOutside: "ask" }, { append: async (text) => void lines.push(text), now: () => at, chat: "c", warn: () => {}, costSoFar: () => null, outside: () => counts });
  await log.record({ answer: answered });
  counts = { asked: 0, yes: 0, refused: 2 };
  await log.record({ answer: answered });
  assert.deepEqual(lines.map((text) => JSON.parse(text)).map((line) => [line.outsideAsked, line.outsideYes, line.outsideRefused]), [[1, 1, 0], [0, 0, 2]]);
});

test("Jarvis gives the answer log the look-up tool's counts, or with look-ups off his pages' own outside-text watch's, only when he has one", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.match(source, /costSoFar: \(\) => chat\.costUsd\(\),\n\s+\.\.\.\(outsideText === undefined \? \{\} : \{ outside: \(\) => outsideText\.outsideCounts\(\) \}\),/);
  assert.match(source, /const outsideText = lookUpTool \?\? pagesOutside;/);
});

test("each answer notes the effort and skipped thinking only when they're set, so the summariser can split by them", () => {
  const at = new Date("2026-12-02T01:00:00Z");
  const failed: Outcome = { error: "no" };
  const plain = logLine(apiKeep, "c", 1, at, failed);
  assert.equal("effort" in plain, false);
  assert.equal("skipThinking" in plain, false);
  const set = logLine({ ...apiKeep, effort: "low", skipThinking: true }, "c", 1, at, failed);
  assert.deepEqual([set.effort, set.skipThinking], ["low", true]);
  assert.equal("skipThinking" in logLine({ ...apiKeep, skipThinking: false }, "c", 1, at, failed), false);
});
