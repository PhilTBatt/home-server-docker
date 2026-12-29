import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

export const showControls = ["next", "back", "pause", "stay", "go on", "stop"] as const;
export type ShowControl = (typeof showControls)[number];
export type ShowWord = { kind: "slideshow"; sets: string[]; gapSeconds: number | null; shuffled: boolean } | { kind: "show control"; what: ShowControl; page?: true };
export type ShowReply = { say: string; note?: string };

export const setWords: Readonly<Record<string, string>> = { "cool visual": "visual", "cool": "visual", "visual": "visual", "pretty": "visual", "data": "data", "numbers": "data", "stats": "data", "network": "network", "networking": "network", "project": "projects", "projects": "projects", "people and plans": "plans", "people and plan": "plans", "plans": "plans", "people": "plans" };
export const numberWords: Readonly<Record<string, number>> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, "twenty five": 25, thirty: 30, forty: 40, "forty five": 45, fifty: 50, sixty: 60, ninety: 90 };

export const nextWords = ["next", "next page", "next one", "skip", "skip it", "skip this one", "skip this page", "show me the next one", "show me the next page", "go to the next one", "go to the next page"];
export const previousWords = ["previous", "previous page", "previous one", "the one before", "go back one", "last page", "show me the last one", "show me the previous one", "show me the previous page", "go to the previous one"];
export const pauseWords = ["pause", "pause it", "pause the show", "pause the slideshow", "pause the slide show", "pause the slides", "pause the pages", "hold on"];
export const stayWords = ["stay on this one", "stay on this page", "stay on that one", "stay on that page", "stay here", "stay there", "keep this one up", "hold this one", "hold this page", "leave this one up", "leave this page up"];
export const goOnWords = ["go on", "carry on", "keep going", "resume", "resume the show", "resume the slideshow", "continue", "unpause", "carry on with the show"];
export const stopWords = ["stop", "stop it", "stop the show", "stop the slideshow", "stop the slide show", "stop the slides", "stop the pages", "end the show", "end the slideshow", "that's enough", "that's enough pages"];

const names = Object.keys(setWords).sort((a, b) => b.length - a.length).join("|");
const counts = ["\\d{1,4}", ...Object.keys(numberWords).sort((a, b) => b.length - a.length)].join("|");
const unit = "seconds?|secs?|minutes?|mins?";
const gapWords = `(?:(?:with |at |leaving )?(?:about |around |roughly |like )?(${counts}) (${unit})(?: (?:in )?between(?: each(?: one| page)?| them| pages| each of them)?| each| apiece| a page| per page)?|every (?:about |around )?(?:(${counts}) )?(${unit}))`;
const shuffleWords = "(?:shuffled|on shuffle|in (?:a )?random order|at random|in any order|mixed up|randomly)";
const setPattern = new RegExp(`^(?:show me|show|display|put up|bring up)(?: me)? (?:some |a few |a couple of |all )?(?:of )?(?:the |my |your )?(${names})(?:(?: and| or)? (?:the )?(${names}))?(?: (?:stuff|pages|things|ones|set|slideshow|slides))?(?: on the wall)?(?: for me)?(?: ${gapWords})?(?: ${shuffleWords})?(?: for me)?$`);

function countOf(text: string): number {
  return /^\d+$/.test(text) ? Number(text) : (numberWords[text] ?? 1);
}

export function slideshowIn(request: string): ShowWord | null {
  if (request === "show me what's on" || request === "show me what's on the wall") return { kind: "slideshow", sets: ["plans"], gapSeconds: null, shuffled: false };
  const found = setPattern.exec(request);
  if (found === null) return null;
  const sets = [...new Set([setWords[found[1]], ...(found[2] === undefined ? [] : [setWords[found[2]]])])];
  const count = found[3] ?? found[5];
  const unitWord = found[4] ?? found[6];
  const gapSeconds = unitWord === undefined ? null : (count === undefined ? 1 : countOf(count)) * (unitWord.startsWith("m") ? 60 : 1);
  return { kind: "slideshow", sets, gapSeconds, shuffled: new RegExp(`${shuffleWords}(?: for me)?$`).test(request) };
}

export function showControlIn(request: string, question: boolean): ShowWord | null {
  if (question) return null;
  if (nextWords.includes(request)) return { kind: "show control", what: "next" };
  if (previousWords.includes(request)) return { kind: "show control", what: "back" };
  if (pauseWords.includes(request)) return { kind: "show control", what: "pause" };
  if (stayWords.includes(request)) return { kind: "show control", what: "stay" };
  if (goOnWords.includes(request)) return { kind: "show control", what: "go on" };
  if (stopWords.includes(request)) return { kind: "show control", what: "stop" };
  return null;
}

export const setsOffNote = "slideshows need the wall, which is off in the hub until it has WALL_TOKEN in api/.env, so set that and restart the hub";
const showFailed = "I couldn't start the slideshow.";
const controlFailed = "I couldn't reach the slideshow.";
export const nothingToShowSay = "None of those pages can go on the wall right now.";

async function post(path: string, body: unknown, token: string, signal: AbortSignal, url: string): Promise<{ status: number; fields: Record<string, unknown> }> {
  const response = await fetch(`${url}${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]) });
  const parsed: unknown = await response.json().catch(() => null);
  return { status: response.status, fields: typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {} };
}

function errorText(fields: Record<string, unknown>, status: number): string {
  return typeof fields.error === "string" ? fields.error.slice(0, 200) : `status ${status}`;
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 120) : "no reason given";
}

export function gapSaid(seconds: number): string {
  if (seconds % 60 === 0) return seconds === 60 ? "a minute" : `${seconds / 60} minutes`;
  return `${seconds} seconds`;
}

function plainTitle(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= 60 ? value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ") : null;
}

function showOf(fields: Record<string, unknown>): { name: string | null; count: number | null; gapSeconds: number | null; title: string | null } {
  const show = typeof fields.show === "object" && fields.show !== null ? (fields.show as Record<string, unknown>) : {};
  const page = typeof show.page === "object" && show.page !== null ? (show.page as Record<string, unknown>) : {};
  return { name: plainTitle(show.name), count: typeof show.count === "number" && Number.isInteger(show.count) ? show.count : null, gapSeconds: typeof show.gapSeconds === "number" && Number.isInteger(show.gapSeconds) ? show.gapSeconds : null, title: plainTitle(page.title) };
}

export async function startSlideshow(token: string | null, word: Extract<ShowWord, { kind: "slideshow" }>, signal: AbortSignal, url = hubApiUrl): Promise<ShowReply> {
  if (token === null) return { say: failed(showFailed, hubToolsOffWhy), note: "slideshows go through the hub, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  try {
    const body = { sets: word.sets, ...(word.gapSeconds === null ? {} : { gapSeconds: word.gapSeconds }), ...(word.shuffled ? { order: "shuffled" } : {}), by: "words" };
    const { status, fields } = await post("/wall/show", body, token, signal, url);
    if (status === 200) {
      const show = showOf(fields);
      const pages = show.count === null ? "" : show.count === 1 ? ", one page" : `, ${show.count} pages`;
      const gap = show.gapSeconds === null ? "" : `, ${gapSaid(show.gapSeconds)} apart`;
      return { say: `Here's the ${show.name ?? "slideshow"}${show.name === null ? "" : " set"}${pages}${gap}.` };
    }
    if (status === 409) return { say: nothingToShowSay };
    if (status === 404) return { say: failed(showFailed, offInHubWhy), note: setsOffNote };
    return { say: failed(showFailed, hubErrorWhy), note: `the hub said: ${errorText(fields, status)}` };
  } catch (error) {
    return { say: failed(showFailed, hubSilentWhy), note: `couldn't reach the hub: ${reason(error)}` };
  }
}

export async function controlSlideshow(token: string | null, what: ShowControl, signal: AbortSignal, url = hubApiUrl): Promise<ShowReply | "no show"> {
  if (token === null) return "no show";
  try {
    const { status, fields } = await post("/wall/show/control", { do: what, by: "words" }, token, signal, url);
    if (status === 409 || status === 404) return "no show";
    if (status !== 200) return what === "stop" ? { say: failed(controlFailed, hubErrorWhy), note: `the hub said: ${errorText(fields, status)}` } : "no show";
    if (fields.ended === true) return { say: what === "stop" ? "Show over, back to the main page." : "That was the last one, back to the main page." };
    const show = showOf(fields);
    if (what === "pause") return { say: "Paused." };
    if (what === "stay") return { say: "I'll stay on this one." };
    if (what === "go on") return { say: "Carrying on." };
    return { say: show.title === null ? "Done." : `${show.title}${/[.?!]$/.test(show.title) ? "" : "."}` };
  } catch (error) {
    return what === "stop" ? { say: failed(controlFailed, hubSilentWhy), note: `couldn't reach the hub: ${reason(error)}` } : "no show";
  }
}
