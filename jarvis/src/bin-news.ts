import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { pause } from "./wake.js";

export type BinsEvening = { key: string; line: string };
export type BinsEvent = { kind: "bins" } | { kind: "bins note"; line: string };
export type BinsTake = { evening: BinsEvening; first: boolean };
export type BinsReply = { status: number; fields: Record<string, unknown> };
export type BinsNews = { events: AsyncIterable<BinsEvent>; take(): BinsTake | null; said(key: string): Promise<void> };
export type BinsWatchDeps = { ask: (signal: AbortSignal) => Promise<BinsReply>; tell: (key: string, signal: AbortSignal) => Promise<BinsReply>; signal: AbortSignal; pollMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> };

export const binsPollMs = 60_000;
export const binsLineChars = 200;

export const binsBackNote = "bin days: the hub is answering again";
export const binsOldHubNote = "bin days: this hub doesn't have them yet, so rebuild it with docker compose up --build --wait api, then start Jarvis again";
export const guestBinsNote = "the bins line is waiting; it isn't said in guest mode";

export function binsUnreachableNote(why: string): string {
  return `bin days: couldn't ask the hub (${why}), so trying again every minute`;
}

export function binsSaidFailedNote(why: string): string {
  return `bin days: said, but the hub wasn't told (${why}), so it may come again`;
}

export function binsUnsaidNote(mode: string): string {
  return `the bins line waits until it can be said (not said in ${mode} mode)`;
}

function tidy(text: string): string {
  return [...text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim()].slice(0, binsLineChars).join("").trim();
}

export function binsEveningOf(fields: Record<string, unknown>): BinsEvening | null | "unreadable" {
  if (!("due" in fields)) return "unreadable";
  const { due } = fields;
  if (due === null) return null;
  if (typeof due !== "object" || Array.isArray(due)) return "unreadable";
  const { key, line } = due as Record<string, unknown>;
  if (typeof key !== "string" || !/^\d{4}-\d\d-\d\d$/.test(key) || typeof line !== "string") return "unreadable";
  const said = tidy(line);
  return said === "" ? "unreadable" : { key, line: said };
}

export function askHubForBins(token: string, url = hubApiUrl): BinsWatchDeps["ask"] {
  return (signal) => hubAsk("/bins/evening", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
}

export function tellHubBinsSaid(token: string, url = hubApiUrl): BinsWatchDeps["tell"] {
  return (key, signal) => hubAsk("/bins/evening/said", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ key }) }, signal, url);
}

export function watchBins(deps: BinsWatchDeps): BinsNews {
  const wait = deps.wait ?? pause;
  let waiting: BinsEvening | null = null;
  let offered: string | null = null;
  const said = new Set<string>();
  async function* events(): AsyncGenerator<BinsEvent> {
    let failing: string | null = null;
    let off = false;
    while (!deps.signal.aborted) {
      let why: string | null = null;
      let reply: BinsReply | null = null;
      try {
        reply = await deps.ask(deps.signal);
      } catch (error) {
        if (deps.signal.aborted) return;
        why = binsUnreachableNote(reasonOf(error));
      }
      if (reply !== null) {
        const read = reply.status === 200 ? binsEveningOf(reply.fields) : "unreadable";
        off = reply.status === 404 && typeof reply.fields.error === "string" && /switched off/i.test(reply.fields.error);
        if (off) {
          if (failing !== null) yield { kind: "bins note", line: binsBackNote };
          failing = null;
        } else if (reply.status === 404) why = binsOldHubNote;
        else if (read === "unreadable") why = binsUnreachableNote(reply.status === 200 ? "its answer couldn't be read" : errorOf(reply.fields, reply.status));
        else {
          if (failing !== null) yield { kind: "bins note", line: binsBackNote };
          failing = null;
          waiting = read === null || said.has(read.key) ? null : read;
          if (waiting !== null) yield { kind: "bins" };
        }
      }
      if (why !== null && why !== failing && !off) yield { kind: "bins note", line: why };
      if (why !== null && !off) failing = why;
      await wait(deps.pollMs ?? binsPollMs, deps.signal).catch(() => {});
    }
  }
  return {
    events: events(),
    take() {
      if (waiting === null || said.has(waiting.key)) return null;
      const first = offered !== waiting.key;
      offered = waiting.key;
      return { evening: waiting, first };
    },
    async said(key) {
      said.add(key);
      if (waiting?.key === key) waiting = null;
      const reply = await deps.tell(key, deps.signal);
      if (reply.status !== 200 && reply.status !== 409) throw new Error(errorOf(reply.fields, reply.status));
    },
  };
}
