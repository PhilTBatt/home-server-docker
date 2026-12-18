import { requestIn } from "./code-words.js";

export type WokeBy = "wake" | "follow" | "button" | "push";
export type Woke = { at: number; by: WokeBy; id: number | null; score: number | null; text: string | null; ours?: true };
export type WakeNumbers = { runMs: number | null; speechMs: number | null; score: number | null };
export type Marked = "marked" | "already" | "gone" | { error: string };
export type WakeWhy = { facts(id: number, signal?: AbortSignal): Promise<WakeNumbers | null>; mark(id: number, signal?: AbortSignal): Promise<Marked> };
export type WakeWord = "what" | "heard" | "not me";

export const wakesKept = 6;
export const notMeWithinMs = 3 * 60_000;
export const mostHeardChars = 300;

export const wakeWhatWords = ["what set you off", "what woke you", "what woke you up", "what made you wake up", "why did you wake up", "why did you wake", "what triggered you", "why did you start listening"];
export const wakeHeardWords = ["what did you hear", "what did you hear then", "what did whisper hear", "what did you think you heard"];
export const notMeWords = ["that wasn't me", "that was not me", "that wasn't me that was the tv", "that was the tv", "that was the telly", "that was the television", "that was just the tv", "it wasn't me", "i didn't call you", "i didn't say your name"];
export const notMeOnlyOnWakeWords = ["it wasn't me"];

export const wakeNothingSay = "I haven't woken before this since the chat started, so there's nothing to tell.";
export const wakeUnjudgedSay = "I couldn't tell it was you, so I've done nothing. Say it again, a bit longer.";
export const notMeNothingSay = "There's no wake word in the last 3 minutes to mark, so I've marked nothing.";
export const notMeMarkedSay = "I've marked that as a false wake.";
export const notMeDroppedSay = "Sorry. I've dropped that, and marked it as a false wake.";
export const notMeFollowSay = "Sorry. I've dropped that. It came after my answer, not after a wake word, so there's nothing to mark.";
export const notMeFollowNothingSay = "That came after my answer, not after a wake word, so I've marked nothing.";
export const notMeAlreadySay = "That one's already marked as a false wake.";
export const notMeGoneSay = "Ears no longer has that wake, so I couldn't mark it.";
export const notMeNote = "you said that wasn't you, so the last thing I heard and my answer to it are to be left out from now on";
export const phoneNotMeNote = "the phone's button said the last wake wasn't you";
export const heardNothingSay = "Nothing came out as words that time.";

export function wakeWordIn(said: string, heard: { onWake: boolean; asked: boolean } = { onWake: true, asked: false }): WakeWord | null {
  const words = requestIn(said);
  if (wakeWhatWords.includes(words)) return "what";
  if (wakeHeardWords.includes(words)) return "heard";
  if (/\?\s*$/.test(said) || !notMeWords.includes(words)) return null;
  if (heard.onWake) return "not me";
  return heard.asked || notMeOnlyOnWakeWords.includes(words) ? null : "not me";
}

export function notMeFailedSay(why: string): string {
  return `I couldn't mark it as a false wake: ${why}`;
}

export function sawWake(wakes: Woke[], woke: Woke): Woke[] {
  return [...wakes, woke].slice(-wakesKept);
}

export function wakeBefore(wakes: Woke[], spoken: boolean): Woke | null {
  return (spoken ? wakes.slice(0, -1) : wakes).findLast((one) => one.ours !== true) ?? null;
}

export function wakeWordBefore(wakes: Woke[], spoken: boolean): Woke | null {
  return (spoken ? wakes.slice(0, -1) : wakes).findLast((one) => one.ours !== true && one.by === "wake") ?? null;
}

export function ownWake(wakes: Woke[]): Woke[] {
  const last = wakes.at(-1);
  return last === undefined ? wakes : [...wakes.slice(0, -1), { ...last, ours: true }];
}

function clockOf(at: number): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at)).map((part) => [part.type, part.value]));
  return `${parts.hour}:${parts.minute}`;
}

function agoOf(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 90) return seconds < 5 ? "just now" : `${seconds} seconds ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"} ago`;
}

const byWords: Record<WokeBy, string> = { wake: "on the wake word", follow: "to hear a follow-up, with no wake word", button: "from the talk button", push: "when you typed /talk" };

export function wakeWhatSay(woke: Woke, numbers: WakeNumbers | null, now: number): string {
  const lead = `I last ${woke.by === "wake" ? "woke" : "listened"} at ${clockOf(woke.at)}, ${agoOf(now - woke.at)}, ${byWords[woke.by]}.`;
  const run = numbers === null || numbers.runMs === null ? null : `The noise check heard ${Math.round(numbers.runMs)} milliseconds of speech in one run before it.`;
  const score = numbers?.score ?? woke.score;
  const voice = score === null ? null : `The voice score was ${score.toFixed(2)}.`;
  const figures = [run, voice].filter((one): one is string => one !== null);
  return [lead, ...(figures.length === 0 ? ["I've no noise-check figure or voice score for it."] : figures)].join(" ");
}

export function wakeHeardSay(woke: Woke): string {
  if (woke.text === null) return heardNothingSay;
  const flat = woke.text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().replace(/"/g, "'");
  if (flat === "") return heardNothingSay;
  return `What I heard then was: "${flat.length > mostHeardChars ? `${flat.slice(0, mostHeardChars - 1)}\u2026` : flat}"`;
}
