import { errorOf, hubAsk, lastSentenceOf, pagePrivateSay, reasonOf, requestIn, type CodeWordReply, type WallPageWords } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";
import { gapSaid, slideshowIn, stayWords } from "./show-words.js";
import { untilIn, type ClockTime } from "./time-words.js";
import { londonClock, nextAt } from "./modes.js";
import { everyBoundsSay, everyLongestSeconds, everyShortestSeconds, pageAsked, spanIn, wholeNumbersIn } from "./voice-more.js";

export const pinLongestMinutes = 720;

export type PinWord =
  | { kind: "keep"; page: string | null }
  | { kind: "for"; page: string | null; minutes: number; until?: string }
  | { kind: "until"; page: string | null; at: ClockTime }
  | { kind: "leave" }
  | { kind: "let go" }
  | { kind: "loop"; sets: string[] | null; gapSeconds: number | null; shuffled: boolean }
  | { kind: "speed"; gapSeconds: number }
  | { kind: "speed"; change: "faster" | "slower" };

export type PinWords = { wordIn(said: string): PinWord | null; act(word: PinWord, signal: AbortSignal): Promise<CodeWordReply> };

const thisThing = "(?:this|that|it)(?: page)?";
const keepThis = new RegExp(`^(?:keep|leave) ${thisThing} (?:up|on|on the wall|up on the wall|on screen|up on screen)$|^pin ${thisThing}(?: up| on the wall)?$|^don't go back(?: to the main page)?$|^don't take (?:it|this|that) down$`);
const keepNamed = /^(?:keep|leave|pin) (?:the |my )?([a-z][a-z' -]{1,40}?) (?:up|on the wall|up on the wall|on screen)$/;
const leaveTrains = /^(?:keep|leave|put|show me|show|pin) (?:the |my )?(?:trains?|train times|next trains?|journey)(?: up| on| on the wall| up on the wall)? (?:till|until|'til|til) i(?: have to)? (?:leave|go|head off|head out|go out|set off)$/;
export const letGoWords = ["let it go", "let this go", "let that go", "let go", "let go of it", "let go of this", "let go of that page", "you can let it go", "stop keeping it up", "stop keeping this up", "stop keeping that up", "unpin it", "unpin this", "unpin that", "unpin the page", "stop pinning it"];
export const loopWords = ["loop it", "loop this", "loop them", "loop the show", "loop the slideshow", "loop the slides", "loop the pages", "keep looping", "keep it looping", "put it on a loop", "put it on loop", "put the show on a loop", "on a loop", "on loop", "go round again"];
export const fasterWords = ["faster", "go faster", "speed it up", "speed up", "speed the show up", "speed up the show", "quicker", "go quicker", "a bit faster"];
export const slowerWords = ["slower", "go slower", "slow it down", "slow down", "slow the show down", "slow down the show", "a bit slower"];
const loopSuffix = /^(.+?)(?: on a loop| on loop| and loop (?:it|them)| looping| round and round| over and over)$/;
const loopStart = /^loop (?:the |my |your |some )?(.+)$/;
const counts: Readonly<Record<string, number>> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty five": 45, fifty: 50, sixty: 60, ninety: 90 };
const amount = `(\\d{1,4}|${Object.keys(counts)
  .sort((one, other) => other.length - one.length)
  .join("|")})`;
const speedPattern = new RegExp(`^(?:(?:auto advance|auto-advance|advance|speed auto|change(?: it| (?:the )?(?:pages?|slides?))?|move on|next page|go to the next page|switch (?:pages?|slides?)) )?every ${amount} (second|sec|minute|min)s?$`);
const notNamed = ["this", "that", "it", "this page", "that page", "it page", "this one", "that one", "it one", "the page", "page"];

function countOf(text: string): number {
  return /^\d+$/.test(text) ? Number(text) : (counts[text] ?? Number.NaN);
}

function wordAlone(said: string, pages: readonly WallPageWords[] | null, sets: boolean): PinWord | null {
  const request = requestIn(wholeNumbersIn(said));
  if (stayWords.includes(request)) return null;
  if (leaveTrains.test(request)) return { kind: "leave" };
  if (letGoWords.includes(request)) return { kind: "let go" };
  const span = spanIn(request);
  const until = span === null ? untilIn(request) : null;
  const rest = span?.rest ?? until?.rest ?? request;
  const minutes = span === null ? null : Math.round(span.seconds / 60);
  const page = keepThis.test(rest) ? null : namedPage(rest, pages);
  if (page !== undefined && until !== null) return { kind: "until", page, at: until.at };
  if (page !== undefined) return minutes === null ? { kind: "keep", page } : { kind: "for", page, minutes };
  if (!sets) return null;
  if (loopWords.includes(request)) return { kind: "loop", sets: null, gapSeconds: null, shuffled: false };
  if (fasterWords.includes(request)) return { kind: "speed", change: "faster" };
  if (slowerWords.includes(request)) return { kind: "speed", change: "slower" };
  const speed = speedPattern.exec(request);
  if (speed !== null) return { kind: "speed", gapSeconds: countOf(speed[1]) * (speed[2].startsWith("m") ? 60 : 1) };
  const looped = loopSuffix.exec(request)?.[1] ?? null;
  const started = looped ?? loopStart.exec(request)?.[1] ?? null;
  if (started === null) return null;
  const asShow = slideshowIn(looped !== null ? looped : `show me ${started}`);
  return asShow === null || asShow.kind !== "slideshow" ? null : { kind: "loop", sets: asShow.sets, gapSeconds: asShow.gapSeconds, shuffled: asShow.shuffled };
}

function namedPage(rest: string, pages: readonly WallPageWords[] | null): string | null | undefined {
  if (keepThis.test(rest)) return null;
  const named = keepNamed.exec(rest);
  if (named === null || pages === null || notNamed.includes(named[1])) return undefined;
  const id = pageAsked(`show me ${named[1].replace(/ page$/, "")}`, pages);
  return id === null || id === undefined ? undefined : id;
}

export function pinWordIn(said: string, pages: readonly WallPageWords[] | null, sets: boolean): PinWord | null {
  if (/\?\s*$/.test(said)) return null;
  const whole = wordAlone(said, pages, sets);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null || /\?\s*$/.test(last) ? null : wordAlone(last, pages, sets);
}

export const pinsOffNote = "keeping pages up is off in the hub, so set WALL_PINS=on in api/.env and rebuild the hub";
export const pinBoundsSay = `I can keep a page up for a minute to ${pinLongestMinutes / 60} hours.`;
export const nothingOpenSay = "There's nothing open on the wall to keep up.";
export const noPinSay = "Nothing's being kept up.";
export const noShowSay = "No slideshow's running.";
const pinFailed = "I couldn't keep that up.";
const letGoFailed = "I couldn't reach the wall.";
const showFailed = "I couldn't change the slideshow.";
const setsOffNote = "slideshows need the wall, which is off in the hub until it has WALL_TOKEN in api/.env, so set that and restart the hub";

function minutesSaid(minutes: number): string {
  if (minutes === 1) return "a minute";
  if (minutes % 60 === 0) return minutes === 60 ? "an hour" : `${minutes / 60} hours`;
  if (minutes > 60) return `${Math.floor(minutes / 60)} hours and ${minutes % 60} minutes`;
  return `${minutes} minutes`;
}

function isWhole(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

async function post(path: string, body: unknown, token: string, signal: AbortSignal, url: string) {
  return hubAsk(path, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }, signal, url);
}

async function pin(token: string, word: Extract<PinWord, { kind: "keep" | "for" | "leave" }>, signal: AbortSignal, url: string): Promise<CodeWordReply> {
  const body = word.kind === "leave" ? { how: "leave", by: "words" } : { how: word.kind, ...(word.page === null ? {} : { page: word.page }), ...(word.kind === "for" ? { minutes: word.minutes } : {}), by: "words" };
  const { status, fields } = await post("/wall/pin", body, token, signal, url);
  if (status === 200) {
    const kept = typeof fields.pin === "object" && fields.pin !== null ? (fields.pin as Record<string, unknown>) : {};
    if (word.kind === "leave") return { say: kept.leave === "nudge" ? "I'll keep the trains up till you leave." : "There's no leave nudge to follow today, so I'll keep the trains up for half an hour." };
    if (word.kind === "for") return { say: word.until === undefined ? `Keeping it up for ${minutesSaid(word.minutes)}.` : `Keeping it up until ${word.until}.` };
    return { say: "Keeping it up till you say back." };
  }
  if (status === 409) return { say: nothingOpenSay };
  if (status === 403) return { say: pagePrivateSay };
  if (status === 404 && typeof fields.error === "string" && fields.error.includes("WALL_PINS")) return { say: failed(pinFailed, offInHubWhy), note: pinsOffNote };
  return { say: failed(pinFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
}

async function letGo(token: string, signal: AbortSignal, url: string): Promise<CodeWordReply> {
  const { status, fields } = await post("/wall/pin/off", { by: "words" }, token, signal, url);
  if (status === 200) return { say: "Letting it go. Back to the main page in two minutes." };
  if (status === 409) return { say: noPinSay };
  if (status === 404) return { say: failed(letGoFailed, offInHubWhy), note: pinsOffNote };
  return { say: failed(letGoFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
}

async function pace(token: string, body: { gapSeconds?: number; loop?: boolean }, signal: AbortSignal, url: string): Promise<{ say: string; note?: string; show?: Record<string, unknown> }> {
  const { status, fields } = await post("/wall/pin/pace", { ...body, by: "words" }, token, signal, url);
  if (status === 200) return { say: "", show: typeof fields.show === "object" && fields.show !== null ? (fields.show as Record<string, unknown>) : {} };
  if (status === 409) return { say: noShowSay };
  if (status === 404) return { say: failed(showFailed, offInHubWhy), note: typeof fields.error === "string" && fields.error.includes("WALL_PINS") ? pinsOffNote : setsOffNote };
  return { say: failed(showFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
}

async function speed(token: string, word: Extract<PinWord, { kind: "speed" }>, signal: AbortSignal, url: string): Promise<CodeWordReply> {
  let gapSeconds: number;
  if ("change" in word) {
    const { status, fields } = await hubAsk("/wall/sets", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    const show = typeof fields.show === "object" && fields.show !== null ? (fields.show as Record<string, unknown>) : null;
    if (status === 404) return { say: failed(showFailed, offInHubWhy), note: setsOffNote };
    if (status !== 200 || show === null || !isWhole(show.gapSeconds)) return { say: noShowSay };
    gapSeconds = Math.min(everyLongestSeconds, Math.max(everyShortestSeconds, word.change === "faster" ? Math.round(show.gapSeconds / 2) : show.gapSeconds * 2));
  } else gapSeconds = word.gapSeconds;
  if (!Number.isInteger(gapSeconds) || gapSeconds < everyShortestSeconds || gapSeconds > everyLongestSeconds) return { say: everyBoundsSay };
  const done = await pace(token, { gapSeconds }, signal, url);
  if (done.show === undefined) return { say: done.say, ...(done.note === undefined ? {} : { note: done.note }) };
  return { say: `Every ${gapSaid(isWhole(done.show.gapSeconds) ? done.show.gapSeconds : gapSeconds)} now.` };
}

async function loop(token: string, word: Extract<PinWord, { kind: "loop" }>, signal: AbortSignal, url: string): Promise<CodeWordReply> {
  if (word.gapSeconds !== null && (word.gapSeconds < everyShortestSeconds || word.gapSeconds > everyLongestSeconds)) return { say: everyBoundsSay };
  if (word.sets !== null) {
    const { status, fields } = await post("/wall/show", { sets: word.sets, ...(word.gapSeconds === null ? {} : { gapSeconds: word.gapSeconds }), ...(word.shuffled ? { order: "shuffled" } : {}), by: "words" }, token, signal, url);
    if (status === 409) return { say: "None of those pages can go on the wall right now." };
    if (status === 404) return { say: failed(showFailed, offInHubWhy), note: setsOffNote };
    if (status !== 200) return { say: failed(showFailed, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  }
  const done = await pace(token, { loop: true }, signal, url);
  if (done.show === undefined) return { say: done.say, ...(done.note === undefined ? {} : { note: done.note }) };
  const name = typeof done.show.name === "string" && /^[A-Za-z&,' ]{1,60}$/.test(done.show.name) ? done.show.name : null;
  const gap = isWhole(done.show.gapSeconds) ? `, ${gapSaid(done.show.gapSeconds)} apart` : "";
  return { say: word.sets === null || name === null ? `Looping it${gap}.` : `Looping the ${name} set${gap}.` };
}

export async function pinAction(token: string | null, word: PinWord, signal: AbortSignal, url = hubApiUrl, now = new Date()): Promise<CodeWordReply> {
  if (token === null) return { say: failed(pinFailed, hubToolsOffWhy), note: "keeping pages up goes through the hub, so set JARVIS_HUB_TOOLS=on in jarvis/.env" };
  if (word.kind === "until") {
    const at = nextAt(word.at, now);
    return pinAction(token, { kind: "for", page: word.page, minutes: Math.ceil((at.getTime() - now.getTime()) / 60_000), until: londonClock(at).time }, signal, url, now);
  }
  if (word.kind === "for" && (word.minutes < 1 || word.minutes > pinLongestMinutes)) return { say: pinBoundsSay };
  try {
    if (word.kind === "let go") return await letGo(token, signal, url);
    if (word.kind === "speed") return await speed(token, word, signal, url);
    if (word.kind === "loop") return await loop(token, word, signal, url);
    return await pin(token, word, signal, url);
  } catch (error) {
    return { say: failed(word.kind === "let go" ? letGoFailed : word.kind === "speed" || word.kind === "loop" ? showFailed : pinFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error).slice(0, 120)}` };
  }
}

export function pinWords(token: string | null, pages: () => readonly WallPageWords[] | null, sets: boolean, url = hubApiUrl): PinWords {
  return { wordIn: (said) => pinWordIn(said, pages(), sets), act: (word, signal) => pinAction(token, word, signal, url) };
}
