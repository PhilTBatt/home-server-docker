import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, unansweredSay, type ChatDeps, type NewChat } from "./chat.js";
import { pageHellos } from "./code-words.js";
import type { EarsAnswer } from "./ears-client.js";
import { instantLineList } from "./line-cache.js";
import { createSirStrip, failed, hasSir, heardSir, hubSilentWhy, personaForGuest, sirFor, sirGapMs, withoutSir, withoutSirs } from "./manner.js";
import type { SpeechReport } from "./speech-queue.js";
import type { Sent, Talk } from "./talk.js";
import type { WakeEvent } from "./wake.js";

type Literal = { text: string; start: number; end: number };

const sourceDir = new URL("../src/", import.meta.url);
const sourceFiles = readdirSync(sourceDir).filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"));
const spokenName = /(?:Say|Says|Hellos|Sentence|Failed|Does)$/;
const spokenAlso = new Set(["phoneRestLine", "phoneCutLine", "tourOver", "morningHint", "whenBackAsk", "whenNotCaught", "keepOffer", "recapOpening", "lookingUp", "lookingUpBetter", "noQuestion", "foundNothing", "lookUpFailed", "lookUpLate", "noVoiceText", "problem", "problems", "pageFailed", "backFailed", "moveFailed", "musicSaid", "hubToolsOffWhy", "offInHubWhy", "hubErrorWhy", "hubSilentWhy", "hubOddWhy", "hubRefusedWhy"]);
const guestName = /guest|notyours|unjudged|stranger|private|tour/i;
const sideEffects = /^(?:await |void |try\b|if \(|[A-Za-z_$][\w$]*\()/m;

function literalsOf(source: string): Literal[] {
  const found: Literal[] = [];
  let at = 0;
  const beforeRegex = /(?:[(,=:[!&|?{};>+\-*%<~^]|\breturn|\btypeof|\bcase)$/;
  const quoted = (quote: string): void => {
    const start = at++;
    let text = "";
    while (at < source.length && source[at] !== quote) {
      if (source[at] === "\\") {
        text += source.slice(at, at + 2);
        at += 2;
      } else text += source[at++];
    }
    at++;
    found.push({ text, start, end: at });
  };
  const template = (): void => {
    const start = at++;
    let text = "";
    while (at < source.length && source[at] !== "`") {
      if (source[at] === "\\") {
        text += source.slice(at, at + 2);
        at += 2;
      } else if (source.startsWith("${", at)) {
        at += 2;
        code("}");
        at++;
        text += "X";
      } else text += source[at++];
    }
    at++;
    found.push({ text, start, end: at });
  };
  const regex = (): void => {
    at++;
    let inClass = false;
    while (at < source.length && source[at] !== "\n") {
      const char = source[at];
      if (char === "\\") at += 2;
      else {
        at++;
        if (char === "[") inClass = true;
        else if (char === "]") inClass = false;
        else if (char === "/" && !inClass) break;
      }
    }
    while (/[a-z]/i.test(source[at] ?? "")) at++;
  };
  const code = (until: string | null): void => {
    let depth = 0;
    while (at < source.length) {
      const char = source[at];
      if (until !== null && depth === 0 && char === until) return;
      if (char === '"' || char === "'") quoted(char);
      else if (char === "`") template();
      else if (char === "/" && beforeRegex.test(source.slice(Math.max(0, at - 12), at).trimEnd())) regex();
      else {
        if ("([{".includes(char)) depth++;
        if (")]}".includes(char)) depth--;
        at++;
      }
    }
  };
  code(null);
  return found;
}

function extentFrom(source: string, literals: Literal[], from: number): number {
  let depth = 0;
  let at = from;
  while (at < source.length) {
    const literal = literals.find((one) => one.start === at);
    if (literal !== undefined) {
      at = literal.end;
      continue;
    }
    const char = source[at];
    if ("([{".includes(char)) depth++;
    else if (")]}".includes(char)) {
      if (depth === 0) return at;
      depth--;
    } else if ((char === "," || char === ";") && depth === 0) return at;
    at++;
  }
  return at;
}

function declarationSpans(source: string): { name: string; from: number; to: number }[] {
  const spans: { name: string; from: number; to: number }[] = [];
  for (const match of source.matchAll(/^(?:export )?(?:const|let|function|async function) ([\w$]+)/gm)) {
    const name = match[1];
    if (!spokenName.test(name) && !spokenAlso.has(name)) continue;
    const next = /\n(?![\s}\])])/g;
    next.lastIndex = match.index + match[0].length;
    const ends = next.exec(source);
    spans.push({ name, from: match.index, to: ends === null ? source.length : ends.index });
  }
  for (const match of source.matchAll(/^ +const ([\w$]+(?:Failed|Say)|problem|problems) = /gm)) {
    const ends = source.indexOf(";\n", match.index);
    spans.push({ name: match[1], from: match.index, to: ends === -1 ? source.length : ends });
  }
  return spans;
}

type Spoken = { file: string; name: string; text: string };

function spokenIn(file: string, source: string): Spoken[] {
  const literals = literalsOf(source);
  const inside = (at: number) => literals.some((one) => at > one.start && at < one.end);
  const said: Spoken[] = [];
  const take = (name: string, from: number, to: number) => {
    for (const literal of literals) if (literal.start >= from && literal.end <= to) said.push({ file, name, text: literal.text });
  };
  for (const span of declarationSpans(source)) take(span.name, span.from, span.to);
  for (const match of source.matchAll(/\bsay: /g)) if (!inside(match.index)) take("say:", match.index, extentFrom(source, literals, match.index + match[0].length));
  for (const match of source.matchAll(/\bfailed\(/g)) if (!inside(match.index)) take("failed(", match.index, extentFrom(source, literals, match.index + match[0].length));
  return said;
}

const allSpoken: Spoken[] = sourceFiles.flatMap((file) => spokenIn(file, readFileSync(new URL(file, sourceDir), "utf8")));

const banned: [RegExp, string][] = [
  [/sorry|apolog/i, "an apology"],
  [/!/, "an exclamation mark"],
  [/\p{Extended_Pictographic}/u, "an emoji"],
  [/\bcertainly\b/i, "certainly"],
  [/\bof course\b/i, "of course"],
  [/\bunderstood\b/i, "understood"],
  [/\bvery good\b/i, "very good"],
  [/^\s*(?:okay|ok|got it|all right|alright)\b/i, "a casual opener"],
  [/\b(?:films?|movies?|cinema|iron man|tony stark|stark|marvel|avengers?|ultron)\b/i, "a film"],
];

function faults(text: string): string[] {
  const found = banned.filter(([pattern]) => pattern.test(text)).map(([, what]) => what);
  const sirs = text.match(/\bsir\b/gi) ?? [];
  if (sirs.length > 1) found.push("sir twice");
  if (sirs.length === 1 && !/^\s*Sir, /.test(text) && !/, sir[.?]?$/.test(text.trimEnd())) found.push("sir that isn't the first or last word");
  return found;
}

function exportedLines(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.filter((one): one is string => typeof one === "string");
  if (typeof value === "object" && value !== null) return Object.values(value).filter((one): one is string => typeof one === "string");
  return [];
}

test("the source scan finds the lines he says, wherever they're written, and not only a list kept by hand", () => {
  const texts = allSpoken.map((one) => one.text);
  for (const line of ["I've stopped listening, sir.", "Ready when you are.", "Five more minutes, then.", "Lock everything down?", "It wasn't ringing.", "I couldn't save that note.", "Marked as done, sir."]) assert.ok(texts.includes(line), `the scan missed: ${line}`);
  assert.ok(allSpoken.some((one) => one.name === "say:" && one.file === "lists.ts"), "say: fields in any file count");
  assert.ok(allSpoken.length > 400, `only ${allSpoken.length} lines found`);
  assert.deepEqual(faults("Sorry, I misheard!"), ["an apology", "an exclamation mark"]);
  assert.deepEqual(faults("Done, sir, and done, sir."), ["sir twice"]);
  assert.deepEqual(faults("It's done, sir, now."), ["sir that isn't the first or last word"]);
  assert.deepEqual(faults("Okay, that's the film."), ["a casual opener", "a film"]);
  assert.deepEqual(faults("Sir, the hub didn't answer."), []);
});

test("no fixed line apologises, exclaims, uses an emoji, says certainly or of course, mentions a film, or misplaces sir", () => {
  const wrong = allSpoken.flatMap((one) => faults(one.text).map((fault) => `${one.file} ${one.name}: ${fault} in "${one.text}"`));
  assert.deepEqual(wrong, []);
});

test("a line meant for a guest, a stranger or a voice that may not be Phil's never says sir", () => {
  const wrong = allSpoken.filter((one) => guestName.test(one.name) && /\bsir\b/i.test(one.text)).map((one) => `${one.file} ${one.name}: "${one.text}"`);
  assert.deepEqual(wrong, []);
  for (const page of ["ask", "showoff"]) assert.equal(/\bsir\b/i.test(pageHellos[page]), false, `the ${page} page's hello is for visitors`);
});

test("every exported line, as it comes out once built from its parts, and every line kept ready to say, passes the same checks", async () => {
  const wrong: string[] = [];
  const guestWrong: string[] = [];
  for (const file of sourceFiles) {
    const source = readFileSync(new URL(file, sourceDir), "utf8");
    if (sideEffects.test(source) || !/^export const [\w$]+(?:Say|Says|Hellos|Sentence)\b/m.test(source)) continue;
    const module = (await import(new URL(file.replace(/\.ts$/, ".js"), import.meta.url).href)) as Record<string, unknown>;
    for (const [name, value] of Object.entries(module)) {
      if (!spokenName.test(name) && !spokenAlso.has(name)) continue;
      for (const line of exportedLines(value)) {
        wrong.push(...faults(line).map((fault) => `${file} ${name}: ${fault} in "${line}"`));
        if (guestName.test(name) && /\bsir\b/i.test(line)) guestWrong.push(`${file} ${name}: "${line}"`);
      }
    }
  }
  for (const line of instantLineList()) wrong.push(...faults(line).map((fault) => `ready line: ${fault} in "${line}"`));
  assert.deepEqual(wrong, []);
  assert.deepEqual(guestWrong, []);
});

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
  assert.ok(guest.includes("Never quote a film or bring one up yourself."), "the rest of the manner stays");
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

test("sir comes off before a second sentence too", () => {
  assert.equal(withoutSir("Marked as done, sir. The next one's at six, sir?"), "Marked as done. The next one's at six?");
  assert.equal(sirFor({}, "I couldn't do that, sir. The hub didn't answer.", true, true, 0), "I couldn't do that. The hub didn't answer.");
  assert.equal(withoutSir("Dear Tom, sir Isaac's here."), "Dear Tom, sir Isaac's here.");
});

test("sir then a space at the end of a piece waits for what follows, so the next line is never cut", () => {
  for (const [pieces, out] of [
    [["Fine, sir ", "\nNext line"], "Fine \nNext line"],
    [["Fine, sir  ", " ", "\nNext line"], "Fine   \nNext line"],
    [["Fine, sir ", "Isaac is here"], "Fine, sir Isaac is here"],
    [["Fine, sir "], "Fine "],
  ] as const) {
    const strip = createSirStrip();
    assert.equal(pieces.map((piece) => strip.push(piece)).join("") + strip.end(), out, JSON.stringify(pieces));
  }
});
