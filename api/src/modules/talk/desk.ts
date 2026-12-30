import { randomBytes } from "node:crypto";
import type { LessonAsk } from "../guides/lessons.js";
import type { Pointing } from "./pointing.js";
import { cutWhole } from "../../unseen.js";

export const talkRate = 16_000;
export const mostTalkSeconds = 30;
export const mostTalkBytes = talkRate * 2 * mostTalkSeconds;
export const leastTalkBytes = talkRate / 2;
export const mostVoiceBytes = 16 * 1024 * 1024;
export const mostVoicePieces = 240;
export const mostTextChars = 16_000;
export const mostQuestionChars = 1500;
export const mostWaiting = 3;
export const mostKept = 20;
export const seenMs = 45_000;
export const pickUpMs = 60_000;
export const askMs = 60_000;
export const workMs = 6 * 60_000;
export const keptMs = 10 * 60_000;
export const idPattern = /^[0-9a-f]{16}$/;
export const mostAnswers = 3;
export const mostAnswerChars = 40;
export const mostAskedChars = 300;
export const mostTypedChars = 200;
export const mostWrittenChars = 1000;
export const answersKeptMs = 3 * 60_000;
export const answerPattern = /^[\p{L}\p{N} ',.!?&-]+$/u;

export type TalkState = "waiting" | "taken" | "heard" | "asking" | "answered" | "failed";

export type TalkView = { id: string; state: TalkState; heard: string | null; text: string | null; question: string | null; asks: number; button?: true; voiceComing: boolean; voice: boolean; voices: number; opens?: LessonAsk };

export type Added = { id: string } | { refused: string; status: 400 | 409 | 503 };

export type Changed = "done" | "unknown" | "wrong state" | "too big" | "too long" | "moved on";

export type Answers = { taps: boolean; key: string | null; answers: string[]; question?: string };

export type Taken = { id: string; audio: Buffer; pointing: Pointing | null; photo?: string } | { id: string; typed: string; pointing: null; photo?: string } | { id: string; mark: true; pointing: null } | { id: string; back: string; pointing: null } | { id: string; think: string; pointing: null };

type Entry = {
  id: string;
  state: TalkState;
  audio: Buffer | null;
  typed: string | null;
  pointing: Pointing | null;
  heard: string | null;
  text: string | null;
  question: string | null;
  askedAt: number | null;
  asks: number;
  answer: "yes" | "no" | null;
  voiceComing: boolean;
  voices: Buffer[];
  voiceBytes: number;
  voiceDone: boolean;
  addedAt: number;
  mark?: true;
  back?: string;
  think?: string;
  photo?: string;
  button?: boolean;
  opens?: LessonAsk;
};

export type TalkDesk = {
  jarvisSeen(at: number): boolean;
  add(audio: Buffer, at: number, pointing?: Pointing | null, photo?: string | null): Added;
  typed(text: string, photo: string | null, at: number): Added;
  knows(able: { thinks: boolean; photos: boolean; types: boolean }, at: number): void;
  photosNow(at: number): boolean;
  typesNow(at: number): boolean;
  take(at: number, taps?: boolean, marks?: boolean, backs?: boolean, thinks?: boolean, photos?: boolean): Taken | null;
  notMe(at: number): Added;
  putBack(change: string, at: number): Added;
  think(thought: string, at: number): Added;
  thinksNow(at: number): boolean;
  sorting(thought: string, at: number): boolean;
  wake(): void;
  marksNow(at: number): boolean;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  sweep(at: number): void;
  view(id: string, at: number): TalkView | null;
  heard(id: string, text: string, at: number): Changed;
  reply(id: string, text: string, voiceComing: boolean, at: number, opens?: LessonAsk): Changed;
  fail(id: string, text: string, at: number): Changed;
  ask(id: string, question: string, at: number, button?: boolean): Changed;
  answer(id: string, yes: boolean, asks: number, at: number): Changed;
  withdraw(id: string, at: number): Changed;
  answerFor(id: string, at: number): { answer: "yes" | "no" | null } | null;
  addVoice(id: string, wav: Buffer, at: number, part?: number): Changed;
  voiceDone(id: string, at: number): Changed;
  noVoice(id: string, at: number): Changed;
  voiceOf(id: string, at: number, part?: number): Buffer | null;
  offerAnswers(answers: string[], at: number, question?: string | null): string;
  clearAnswers(): void;
  answersNow(at: number): Answers;
  tap(key: string, answer: string, at: number): Added;
};

export function readAnswers(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > mostAnswers) return null;
  const answers: string[] = [];
  for (const one of value) {
    if (typeof one !== "string") return null;
    const plain = one.replace(/\s+/g, " ").trim();
    if (plain === "" || plain.length > mostAnswerChars || !answerPattern.test(plain)) return null;
    if (answers.some((had) => had.toLowerCase() === plain.toLowerCase())) return null;
    answers.push(plain);
  }
  return answers;
}

export function readAsked(value: unknown): string | null | undefined {
  if (value === undefined) return null;
  if (typeof value !== "string") return undefined;
  const plain = tidyText(value, value.length).replace(/\s+/g, " ");
  return plain === "" ? null : plain.length > mostAskedChars ? undefined : plain;
}

export function tidyText(text: string, most: number): string {
  return cutWhole(
    text
      .replace(/\r\n?/g, "\n")
      .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    most,
  );
}

export const notMeOff = "Jarvis isn't taking that just now: it's for the wake word, so it needs JARVIS_EARS=wake in jarvis/.env, and Jarvis running";
export const notRunning = "Jarvis isn't running on the server";
export const backsOff = "This Jarvis is older than the hub and can't put things back from the phone: restart him with home-hub-jarvis restart";
export const thinksOff = "This Jarvis is older than the hub and can't hear you think out loud: restart him with home-hub-jarvis restart";
export const photosOld = "This Jarvis is older than the hub and can't look at a photo: restart him with home-hub-jarvis restart";
export const typesOld = "This Jarvis is older than the hub and can't read what you type: restart him with home-hub-jarvis restart";
export const thinkWaiting = "Jarvis is already sorting that";
export const backWaiting = "That's already waiting for Jarvis";
export const notMeWaiting = "That's already waiting for Jarvis";

export function isWav(sound: Buffer): boolean {
  return sound.length > 44 && sound.toString("latin1", 0, 4) === "RIFF" && sound.toString("latin1", 8, 12) === "WAVE";
}

export function createTalkDesk(makeId: () => string = () => randomBytes(8).toString("hex")): TalkDesk {
  const entries = new Map<string, Entry>();
  const waiters = new Set<() => void>();
  let lastSeen = -Infinity;
  let tapsSeen = -Infinity;
  let marksSeen = -Infinity;
  let backsSeen = -Infinity;
  let thinksSeen = -Infinity;
  let photosSeen = -Infinity;
  let typesSeen = -Infinity;
  let offered: { key: string; answers: string[]; at: number; question: string | null } | null = null;

  function sweep(at: number): void {
    for (const entry of entries.values()) {
      if (at - entry.addedAt > keptMs) entries.delete(entry.id);
      else if (entry.state === "waiting" && at - entry.addedAt > pickUpMs) {
        entry.state = "failed";
        entry.audio = null;
        entry.typed = null;
        entry.pointing = null;
        entry.text = "Jarvis didn't pick it up within a minute.";
      } else if ((entry.state === "taken" || entry.state === "heard" || entry.state === "asking") && at - entry.addedAt > workMs) {
        entry.state = "failed";
        entry.text = "Jarvis stopped before he answered.";
        entry.question = null;
        entry.askedAt = null;
      } else if (entry.state === "asking" && entry.askedAt !== null && at - entry.askedAt > askMs) {
        entry.state = "heard";
        entry.question = null;
        entry.askedAt = null;
      }
    }
  }

  function answersNow(at: number): Answers {
    if (offered !== null && at - offered.at > answersKeptMs) offered = null;
    const taps = at - tapsSeen <= seenMs;
    return taps && offered !== null ? { taps, key: offered.key, answers: [...offered.answers], ...(offered.question === null ? {} : { question: offered.question }) } : { taps, key: null, answers: [] };
  }

  function room(at: number): Added | null {
    if (at - lastSeen > seenMs) return { refused: notRunning, status: 503 };
    const waiting = [...entries.values()].filter((entry) => entry.state === "waiting").length;
    if (waiting >= mostWaiting) return { refused: `${mostWaiting} recordings are already waiting for Jarvis`, status: 409 };
    while (entries.size >= mostKept) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
    return null;
  }

  function found(id: string, at: number): Entry | null {
    sweep(at);
    return entries.get(id) ?? null;
  }

  function sortingNow(thought: string): boolean {
    return [...entries.values()].some((entry) => entry.think === thought && !["answered", "failed"].includes(entry.state));
  }

  function change(id: string, at: number, from: TalkState[], apply: (entry: Entry) => void): Changed {
    const entry = found(id, at);
    if (entry === null) return "unknown";
    if (!from.includes(entry.state)) return "wrong state";
    apply(entry);
    return "done";
  }

  return {
    jarvisSeen(at) {
      return at - lastSeen <= seenMs;
    },
    add(audio, at, pointing = null, photo = null) {
      sweep(at);
      if (audio.length < leastTalkBytes) return { refused: "That recording was too short to hear anything", status: 400 };
      if (audio.length > mostTalkBytes) return { refused: `Recordings can be at most ${mostTalkSeconds} seconds`, status: 400 };
      if (audio.length % 2 !== 0) return { refused: "That recording isn't 16-bit sound", status: 400 };
      const full = room(at);
      if (full !== null) return full;
      const id = makeId();
      entries.set(id, { id, state: "waiting", audio, typed: null, pointing, heard: null, text: null, question: null, askedAt: null, asks: 0, answer: null, voiceComing: false, voices: [], voiceBytes: 0, voiceDone: false, addedAt: at, ...(photo === null ? {} : { photo }) });
      for (const wake of [...waiters]) wake();
      return { id };
    },
    typed(text, photo, at) {
      sweep(at);
      const full = room(at);
      if (full !== null) return full;
      const id = makeId();
      entries.set(id, { id, state: "waiting", audio: null, typed: text, pointing: null, heard: null, text: null, question: null, askedAt: null, asks: 0, answer: null, voiceComing: false, voices: [], voiceBytes: 0, voiceDone: false, addedAt: at, ...(photo === null ? {} : { photo }) });
      for (const wake of [...waiters]) wake();
      return { id };
    },
    knows(able, at) {
      if (able.thinks) thinksSeen = at;
      if (able.photos) photosSeen = at;
      if (able.types) typesSeen = at;
    },
    photosNow(at) {
      return at - photosSeen <= seenMs;
    },
    typesNow(at) {
      return at - typesSeen <= seenMs;
    },
    take(at, taps = false, marks = false, backs = false, thinks = false, photos = false) {
      sweep(at);
      lastSeen = at;
      if (taps) tapsSeen = at;
      if (marks) marksSeen = at;
      if (backs) backsSeen = at;
      for (const entry of entries.values()) {
        if (entry.state !== "waiting") continue;
        if (entry.photo !== undefined && !photos) continue;
        const photo = entry.photo === undefined ? {} : { photo: entry.photo };
        if (entry.mark === true) {
          if (!marks) continue;
          entry.state = "taken";
          return { id: entry.id, mark: true, pointing: null };
        }
        if (entry.back !== undefined) {
          if (!backs) continue;
          entry.state = "taken";
          return { id: entry.id, back: entry.back, pointing: null };
        }
        if (entry.think !== undefined) {
          if (!thinks) continue;
          entry.state = "taken";
          return { id: entry.id, think: entry.think, pointing: null };
        }
        if (entry.typed !== null && taps) {
          const typed = entry.typed;
          entry.typed = null;
          entry.state = "taken";
          return { id: entry.id, typed, pointing: null, ...photo };
        }
        if (entry.audio === null) continue;
        const audio = entry.audio;
        const pointing = entry.pointing;
        entry.audio = null;
        entry.pointing = null;
        entry.state = "taken";
        return { id: entry.id, audio, pointing, ...photo };
      }
      return null;
    },
    waitForWork(ms, signal) {
      return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const done = () => {
          clearTimeout(timer);
          waiters.delete(done);
          signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
    sweep,
    view(id, at) {
      const entry = found(id, at);
      if (entry === null) return null;
      return { id: entry.id, state: entry.state, heard: entry.heard, text: entry.text, question: entry.state === "asking" ? entry.question : null, asks: entry.asks, ...(entry.state === "asking" && entry.button === true ? { button: true as const } : {}), voiceComing: entry.voiceComing && !entry.voiceDone, voice: entry.voices.length > 0, voices: entry.voices.length, ...(entry.opens === undefined ? {} : { opens: entry.opens }) };
    },
    heard(id, text, at) {
      return change(id, at, ["taken"], (entry) => {
        entry.state = "heard";
        entry.heard = tidyText(text, mostTextChars);
      });
    },
    reply(id, text, voiceComing, at, opens) {
      return change(id, at, ["taken", "heard", "asking"], (entry) => {
        entry.state = "answered";
        entry.voiceComing = voiceComing;
        if (opens !== undefined) entry.opens = opens;
        entry.text = tidyText(text, mostTextChars);
        entry.question = null;
        entry.askedAt = null;
      });
    },
    fail(id, text, at) {
      return change(id, at, ["taken", "heard", "asking"], (entry) => {
        entry.state = "failed";
        entry.text = tidyText(text, mostTextChars);
        entry.question = null;
        entry.askedAt = null;
      });
    },
    ask(id, question, at, button = false) {
      const tidied = tidyText(question, question.length);
      const entry = found(id, at);
      if (entry === null) return "unknown";
      if (entry.state !== "taken" && entry.state !== "heard") return "wrong state";
      if (tidied.length > mostQuestionChars) return "too long";
      entry.state = "asking";
      entry.question = tidied;
      entry.button = button;
      entry.askedAt = at;
      entry.asks += 1;
      entry.answer = null;
      return "done";
    },
    answer(id, yes, asks, at) {
      const entry = found(id, at);
      if (entry === null) return "unknown";
      if (entry.state !== "asking") return "wrong state";
      if (asks !== entry.asks) return "moved on";
      entry.state = "heard";
      entry.answer = yes ? "yes" : "no";
      entry.question = null;
      entry.askedAt = null;
      return "done";
    },
    withdraw(id, at) {
      return change(id, at, ["asking"], (entry) => {
        entry.state = "heard";
        entry.question = null;
        entry.askedAt = null;
      });
    },
    answerFor(id, at) {
      const entry = found(id, at);
      if (entry === null) return null;
      const answer = entry.answer;
      entry.answer = null;
      return { answer };
    },
    addVoice(id, wav, at, part) {
      const entry = found(id, at);
      if (entry === null) return "unknown";
      if (entry.state !== "answered" || entry.voiceDone) return "wrong state";
      if (part === undefined ? entry.voices.length > 0 : part !== entry.voices.length) return "wrong state";
      if (entry.voices.length >= mostVoicePieces || entry.voiceBytes + wav.length > mostVoiceBytes) return "too big";
      entry.voices.push(wav);
      entry.voiceBytes += wav.length;
      if (part === undefined) entry.voiceDone = true;
      return "done";
    },
    voiceDone(id, at) {
      const entry = found(id, at);
      if (entry === null) return "unknown";
      if (entry.state !== "answered" || entry.voiceDone || entry.voices.length === 0) return "wrong state";
      entry.voiceDone = true;
      return "done";
    },
    noVoice(id, at) {
      const entry = found(id, at);
      if (entry === null) return "unknown";
      if (entry.state !== "answered" || entry.voiceDone) return "wrong state";
      entry.voiceComing = false;
      entry.voiceDone = true;
      return "done";
    },
    voiceOf(id, at, part = 0) {
      return found(id, at)?.voices[part] ?? null;
    },
    offerAnswers(answers, at, question = null) {
      offered = { key: makeId(), answers: [...answers], at, question };
      return offered.key;
    },
    clearAnswers() {
      offered = null;
    },
    marksNow(at) {
      return at - marksSeen <= seenMs;
    },
    notMe(at) {
      sweep(at);
      if (at - marksSeen > seenMs) return { refused: notMeOff, status: 409 };
      if ([...entries.values()].some((entry) => entry.mark === true && entry.state === "waiting")) return { refused: notMeWaiting, status: 409 };
      const full = room(at);
      if (full !== null) return full;
      const id = makeId();
      entries.set(id, { id, state: "waiting", audio: null, typed: null, pointing: null, heard: null, text: null, question: null, askedAt: null, asks: 0, answer: null, voiceComing: false, voices: [], voiceBytes: 0, voiceDone: false, addedAt: at, mark: true });
      for (const wake of [...waiters]) wake();
      return { id };
    },
    putBack(change, at) {
      sweep(at);
      if (at - backsSeen > seenMs) return { refused: at - lastSeen > seenMs ? notRunning : backsOff, status: at - lastSeen > seenMs ? 503 : 409 };
      if ([...entries.values()].some((entry) => entry.back === change && entry.state === "waiting")) return { refused: backWaiting, status: 409 };
      const full = room(at);
      if (full !== null) return full;
      const id = makeId();
      entries.set(id, { id, state: "waiting", audio: null, typed: null, pointing: null, heard: null, text: null, question: null, askedAt: null, asks: 0, answer: null, voiceComing: false, voices: [], voiceBytes: 0, voiceDone: false, addedAt: at, back: change });
      for (const wake of [...waiters]) wake();
      return { id };
    },
    thinksNow(at) {
      return at - thinksSeen <= seenMs;
    },
    sorting(thought, at) {
      sweep(at);
      return sortingNow(thought);
    },
    wake() {
      for (const wake of [...waiters]) wake();
    },
    think(thought, at) {
      sweep(at);
      if (at - thinksSeen > seenMs) return { refused: at - lastSeen > seenMs ? notRunning : thinksOff, status: at - lastSeen > seenMs ? 503 : 409 };
      if (sortingNow(thought)) return { refused: thinkWaiting, status: 409 };
      const full = room(at);
      if (full !== null) return full;
      const id = makeId();
      entries.set(id, { id, state: "waiting", audio: null, typed: null, pointing: null, heard: null, text: null, question: null, askedAt: null, asks: 0, answer: null, voiceComing: false, voices: [], voiceBytes: 0, voiceDone: false, addedAt: at, think: thought });
      for (const wake of [...waiters]) wake();
      return { id };
    },
    answersNow,
    tap(key, answer, at) {
      sweep(at);
      const now = answersNow(at);
      if (!now.taps || now.key === null) return { refused: "Jarvis isn't asking anything you can tap just now", status: 409 };
      if (now.key !== key) return { refused: "That question has moved on: look again at what Jarvis is asking", status: 409 };
      const chosen = now.answers.find((one) => one === answer);
      if (chosen === undefined) return { refused: "That isn't one of the answers Jarvis offered", status: 400 };
      const full = room(at);
      if (full !== null) return full;
      offered = null;
      const id = makeId();
      entries.set(id, { id, state: "waiting", audio: null, typed: chosen, pointing: null, heard: null, text: null, question: null, askedAt: null, asks: 0, answer: null, voiceComing: false, voices: [], voiceBytes: 0, voiceDone: false, addedAt: at });
      for (const wake of [...waiters]) wake();
      return { id };
    },
  };
}
