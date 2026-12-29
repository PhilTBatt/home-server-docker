import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy } from "./manner.js";

export type BuildWord = { kind: "waiting" } | { kind: "went" } | { kind: "next" } | { kind: "off" } | { kind: "add"; words: string };

export const waitingWords = ["any patches waiting", "are there any patches waiting", "are any patches waiting", "is anything waiting to go in", "what patches are waiting", "what's waiting to go in", "what is waiting to go in", "any batches waiting", "are there any batches waiting", "have i got any patches waiting", "have i got patches waiting"];
export const wentWords = ["what went in last", "what patches went in last", "what was the last batch", "what was the last batch that went in", "what went in most recently", "which patches went in last", "what patch are we on", "what patch are we up to"];
export const buildNextWords = ["what's next on the build list", "what is next on the build list", "what's on the build list", "what is on the build list", "what's next to build", "what is next to build", "what am i building next", "read me the build list", "read the build list"];
export const offWords = ["take that off the build list", "take the last one off the build list", "take the last thing off the build list", "take it off the build list", "remove that from the build list", "remove the last one from the build list"];
export const mostWords = 140;

const adding = /^(?:add|put|stick|pop) (.+?) (?:to|on|onto) (?:the|my) build list$/;
const addingAsSaid = /\b(?:add|put|stick|pop)\s+(.+?)[\s,]+(?:to|on|onto)\s+(?:the|my)\s+build list\b/i;

function alone(said: string): BuildWord | null {
  const request = requestIn(said);
  if (waitingWords.includes(request)) return { kind: "waiting" };
  if (wentWords.includes(request)) return { kind: "went" };
  if (buildNextWords.includes(request)) return { kind: "next" };
  if (offWords.includes(request)) return { kind: "off" };
  if (!adding.test(request)) return null;
  const words = (addingAsSaid.exec(said)?.[1] ?? "").replace(/\s+/g, " ").trim();
  return words === "" || /^(?:it|that|this|something)$/i.test(words) ? null : { kind: "add", words };
}

export function buildWordIn(said: string): BuildWord | null {
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last);
}

export const buildFailedSay = "I couldn't get to the build list.";
export const notSeenSay = "I don't know yet. I'm told each time you run the patch script, and it hasn't told me anything so far.";

type Waiting = { name: string; patches: number; why: string };
type Went = { name: string | null; first: number; last: number; at: string };
type Seen = { seenAt: string | null; waiting: Waiting[]; went: Went[]; trouble: { result: string } | null; asked: { words: string }[]; next: { title: string } | null; planFailed: boolean };

const whys: Readonly<Record<string, string>> = { ready: "ready", "builds on": "ready", "needs another": "waiting for another one first", clashes: "clashing, so it needs a chat", "fails a test": "failing a test, so it needs a chat", damaged: "damaged, so it needs sending again", "part in": "only part in, so it needs a chat" };
const troubles: Readonly<Record<string, string>> = { "put back": "it put itself back", "rebuild failed": "the rebuild failed", "tests failed": "a test failed", "download failed": "a download failed", "bad setting": "a setting was wrong", "adds an ignored file": "it would have written over a file of yours", "nothing fitted": "nothing fitted" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function list<T>(value: unknown, good: (one: Record<string, unknown>) => boolean): T[] {
  return Array.isArray(value) ? value.filter((one) => isObject(one) && good(one)).map((one) => one as T) : [];
}

export function readBuildList(fields: Record<string, unknown>): Seen | null {
  const patches = fields.patches;
  if (!isObject(patches)) return null;
  const trouble = isObject(patches.trouble) && typeof patches.trouble.result === "string" ? { result: patches.trouble.result } : null;
  return {
    seenAt: typeof patches.seenAt === "string" ? patches.seenAt : null,
    waiting: list<Waiting>(patches.waiting, (one) => typeof one.name === "string" && typeof one.patches === "number" && typeof one.why === "string"),
    went: list<Went>(patches.went, (one) => (one.name === null || typeof one.name === "string") && typeof one.first === "number" && typeof one.last === "number" && typeof one.at === "string"),
    trouble,
    asked: list<{ words: string }>(patches.asked, (one) => typeof one.words === "string"),
    next: isObject(fields.next) && typeof fields.next.title === "string" ? { title: fields.next.title } : null,
    planFailed: fields.state === "failed",
  };
}

const dayName = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });
const dayDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });

export function whenSaid(at: string, now: Date): string {
  const then = new Date(at);
  if (!Number.isFinite(then.getTime())) return "";
  if (dayKey.format(then) === dayKey.format(now)) return "today";
  if (dayKey.format(then) === new Date(Date.parse(`${dayKey.format(now)}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)) return "yesterday";
  return now.getTime() - then.getTime() < 6 * 86_400_000 ? `on ${dayName.format(then)}` : `on ${dayDate.format(then)}`;
}

function spokenName(name: string): string {
  return name.replace(/-/g, " ");
}

function patchesSaid(one: Went): string {
  return one.first === one.last ? `patch ${one.first}` : `patches ${one.first} to ${one.last}`;
}

export function lastSaid(seen: Seen, now: Date): string {
  const last = seen.went[0];
  if (last === undefined) return "Nothing's gone in through the patch script yet.";
  const name = last.name === null ? "" : `, ${spokenName(last.name)},`;
  return `The last in was ${patchesSaid(last)}${name} ${whenSaid(last.at, now)}.`.replace(/ \./, ".");
}

export function waitingSaid(seen: Seen, now: Date): string {
  if (seen.seenAt === null) return notSeenSay;
  const stopped = seen.trouble === null ? "" : ` The last run stopped because ${troubles[seen.trouble.result] ?? "something went wrong"}.`;
  if (seen.waiting.length === 0) return `Nothing was waiting when you last ran the script, ${whenSaid(seen.seenAt, now)}. ${lastSaid(seen, now)}${stopped}`;
  const shown = seen.waiting.slice(0, 3).map((one) => `${spokenName(one.name)}, ${one.patches === 1 ? "one patch" : `${one.patches} patches`}, ${whys[one.why] ?? "waiting"}`);
  const more = seen.waiting.length - shown.length;
  return `${seen.waiting.length === 1 ? "One batch is" : `${seen.waiting.length} batches are`} waiting: ${shown.join("; ")}${more > 0 ? `; and ${more} more` : ""}.${stopped}`;
}

export function nextSaid(seen: Seen, now: Date): string {
  const asked = seen.asked.slice(0, 3).map((one) => one.words);
  const more = seen.asked.length - asked.length;
  const parts = [
    ...(seen.planFailed ? ["I couldn't read the plan in your notes."] : []),
    ...(seen.next === null ? [] : [`Next on the plan is ${seen.next.title}.`]),
    ...(seen.waiting.length === 0 ? [] : [waitingSaid({ ...seen, trouble: null }, now)]),
    ...(asked.length === 0 ? [] : [`You've asked for ${asked.join("; ")}${more > 0 ? `; and ${more} more` : ""}.`]),
  ];
  return parts.length === 0 ? "There's nothing on the build list." : parts.join(" ");
}

export async function onBuildWord(token: string | null, word: BuildWord, signal: AbortSignal, now = new Date(), url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(buildFailedSay, hubToolsOffWhy), note: "the build list is the hub's, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  const headers = { Authorization: `Bearer ${token}` };
  try {
    if (word.kind === "add") {
      if ([...word.words].length > mostWords) return { say: "That's too long for the build list. Give me the short version." };
      const { status, fields } = await hubAsk("/roadmap/asked", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ words: word.words }) }, signal, url);
      if (status === 200 && fields.added === false) return { say: "That's on the build list already." };
      if (status === 201) return { say: `On the build list: ${word.words}.` };
      if (status === 409) return { say: "The build list is full. Give what's on it to a chat first." };
      return { say: failed(buildFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    }
    if (word.kind === "off") {
      const { status, fields } = await hubAsk("/roadmap/asked/last", { method: "DELETE", headers }, signal, url);
      if (status === 404 && fields.error === "Nothing has been asked for, so there's nothing to take off") return { say: "There's nothing on it that you've asked for." };
      const gone = isObject(fields.removed) && typeof fields.removed.words === "string" ? fields.removed.words : null;
      return status === 200 && gone !== null ? { say: `Off the build list: ${gone}.` } : { say: failed(buildFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    }
    const { status, fields } = await hubAsk("/roadmap", { headers }, signal, url);
    const seen = status === 200 ? readBuildList(fields) : null;
    if (seen === null) return { say: failed(buildFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    return { say: word.kind === "waiting" ? waitingSaid(seen, now) : word.kind === "went" ? lastSaid(seen, now) : nextSaid(seen, now) };
  } catch (error) {
    return { say: failed(buildFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function buildDoes(word: BuildWord): string {
  if (word.kind === "add") return `put "${word.words}" on the build list`;
  return { waiting: "tell you which patches are waiting", went: "tell you which patches went in last", next: "tell you what's next on the build list", off: "take the last thing you asked for off the build list" }[word.kind];
}
