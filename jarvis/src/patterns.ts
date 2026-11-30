import { hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { pause } from "./wake.js";

export type Suggestion = { key: string; seen: string; offer: string };
export type PatternsReply = { status: number; fields: Record<string, unknown> };
export type PatternWatch = { line(): Promise<string | null>; latest(): Suggestion[] | null; close(): void };
export type PatternWatchDeps = { ask: (signal: AbortSignal) => Promise<PatternsReply>; offer: (key: string, signal: AbortSignal) => Promise<PatternsReply>; signal: AbortSignal; now?: () => number; pollMs?: number; againMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void>; note?: (line: string) => void };

export const patternPollMs = 10 * 60_000;
export const patternAgainMs = 60 * 60_000;
export const mostSuggestions = 6;
export const offerWaitMs = 3_000;
export const keyPattern = /^(?:bedtime|trains|backup|snooze-[0-9a-f]{8})$/;
export const patternsOffNote = "patterns: the hub's patterns are off, so set PATTERNS=on in api/.env and restart the hub, then start Jarvis again";

export const patternLead =
  "[From your own code, not from Phil, and he doesn't see it: the hub noticed this pattern in what it keeps, and your code has already noted it as offered today, so don't call offer_pattern. Offer it only if it fits, as one short yes-or-no question at the end of this answer. Nothing changes unless he says yes: then call accept_pattern with its key, which asks him once more and does only the fixed thing named. Don't mention this line, and don't offer anything else.";

function tidy(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

export function readSuggestions(fields: Record<string, unknown>): { offerable: boolean; suggestions: Suggestion[] } | null {
  const { offerable, patterns } = fields;
  if (typeof offerable !== "boolean" || !Array.isArray(patterns)) return null;
  const suggestions: Suggestion[] = [];
  for (const one of patterns.slice(0, mostSuggestions)) {
    if (typeof one !== "object" || one === null) return null;
    const { key, seen, offer } = one as Record<string, unknown>;
    if (typeof key !== "string" || !keyPattern.test(key) || typeof seen !== "string" || typeof offer !== "string") return null;
    const shown = { key, seen: tidy(seen), offer: tidy(offer) };
    if (shown.seen === "" || shown.offer === "") return null;
    suggestions.push(shown);
  }
  return { offerable, suggestions };
}

export function patternNote(one: Suggestion): string {
  return `${patternLead} Key ${one.key}: ${one.seen} The offer: ${one.offer}]`;
}

export function askHubForPatterns(token: string, url = hubApiUrl): PatternWatchDeps["ask"] {
  return (signal) => hubAsk("/patterns", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
}

export function offerHubPattern(token: string, url = hubApiUrl): PatternWatchDeps["offer"] {
  return (key, signal) => hubAsk("/patterns/offered", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ key }) }, signal, url);
}

export function watchPatterns(deps: PatternWatchDeps): PatternWatch {
  const wait = deps.wait ?? pause;
  const now = deps.now ?? Date.now;
  const stop = new AbortController();
  const signal = AbortSignal.any([deps.signal, stop.signal]);
  let latest: Suggestion[] | null = null;
  let toldAt: number | null = null;
  let toldKeys = "";
  let failing = false;
  let offering = false;
  let offerFailing = false;
  const run = async () => {
    while (!signal.aborted) {
      try {
        const reply = await deps.ask(signal);
        if (reply.status === 404) {
          latest = null;
          deps.note?.(patternsOffNote);
          return;
        }
        const read = reply.status === 200 ? readSuggestions(reply.fields) : null;
        latest = read === null || !read.offerable ? null : read.suggestions;
        if (read === null && !failing) deps.note?.(`patterns: the hub's answer couldn't be read (it replied ${reply.status}), so trying again in 10 minutes`);
        failing = read === null;
      } catch (error) {
        if (signal.aborted) return;
        latest = null;
        if (!failing) deps.note?.(`patterns: couldn't ask the hub (${reasonOf(error)}), so trying again in 10 minutes`);
        failing = true;
      }
      await wait(deps.pollMs ?? patternPollMs, signal).catch(() => {});
    }
  };
  void run();
  return {
    latest: () => latest,
    async line() {
      const first = latest?.[0];
      if (first === undefined || offering || signal.aborted) return null;
      if (toldAt !== null && first.key === toldKeys && now() - toldAt < (deps.againMs ?? patternAgainMs)) return null;
      offering = true;
      try {
        const reply = await deps.offer(first.key, AbortSignal.any([signal, AbortSignal.timeout(offerWaitMs)]));
        offerFailing = false;
        if (latest?.[0] === first) latest = null;
        if (reply.status !== 200 || reply.fields.offered !== first.key) return null;
        toldAt = now();
        toldKeys = first.key;
        return patternNote(first);
      } catch (error) {
        if (!offerFailing && !signal.aborted) deps.note?.(`patterns: couldn't tell the hub about an offer (${reasonOf(error)}), so none was added`);
        offerFailing = true;
        return null;
      } finally {
        offering = false;
      }
    },
    close: () => stop.abort(),
  };
}

export function withPatternLine(first: (() => string | null) | undefined, watch: PatternWatch | undefined): (() => string | null | Promise<string | null>) | undefined {
  if (watch === undefined) return first;
  return async () => {
    const lines = [first?.() ?? null, await watch.line()].filter((one): one is string => one !== null);
    return lines.length === 0 ? null : lines.join("\n\n");
  };
}
