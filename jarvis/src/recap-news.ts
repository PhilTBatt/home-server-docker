import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { pause } from "./wake.js";

export type SundayRecap = { key: string; sentences: string[] };
export type RecapEvent = { kind: "recap" } | { kind: "recap note"; line: string };
export type RecapTake = { recap: SundayRecap; first: boolean };
export type RecapReply = { status: number; fields: Record<string, unknown> };
export type RecapNews = { events: AsyncIterable<RecapEvent>; take(): RecapTake | null; said(key: string): Promise<void> };
export type RecapWatchDeps = { ask: (signal: AbortSignal) => Promise<RecapReply>; tell: (key: string, signal: AbortSignal) => Promise<RecapReply>; signal: AbortSignal; pollMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> };

export const recapPollMs = 60_000;
export const recapSentenceChars = 400;
export const recapOpening = "Here's your week.";

export const recapBackNote = "sunday recap: the hub is answering again";
export const recapOldHubNote = "sunday recap: this hub doesn't have it yet, so rebuild it with docker compose up --build --wait api, then start Jarvis again";
export const guestRecapNote = "the Sunday recap is waiting; it isn't said in guest mode";

export function recapUnreachableNote(why: string): string {
  return `sunday recap: couldn't ask the hub (${why}), so trying again every minute`;
}

export function recapSaidFailedNote(why: string): string {
  return `sunday recap: said, but the hub wasn't told (${why}), so it may come again`;
}

function tidy(text: string): string {
  return [...text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim()].slice(0, recapSentenceChars).join("").trim();
}

export function sundayRecapOf(fields: Record<string, unknown>): SundayRecap | null | "unreadable" {
  if (!("due" in fields)) return "unreadable";
  const { due } = fields;
  if (due === null) return null;
  if (typeof due !== "object" || Array.isArray(due)) return "unreadable";
  const { key, sentences, used } = due as Record<string, unknown>;
  if (typeof key !== "string" || !/^\d{4}-\d\d-\d\d$/.test(key) || !Array.isArray(sentences) || sentences.length !== 3 || !sentences.every((one) => typeof one === "string")) return "unreadable";
  const said = (sentences as string[]).map(tidy).filter((one) => one !== "");
  const extra = typeof used === "string" ? tidy(used) : "";
  return said.length === 0 ? "unreadable" : { key, sentences: extra === "" ? said : [...said, extra] };
}

export function askHubForSundayRecap(token: string, places: boolean, url = hubApiUrl): RecapWatchDeps["ask"] {
  return (signal) => hubAsk(`/recap/sunday?places=${places ? "on" : "off"}`, { headers: { Authorization: `Bearer ${token}` } }, signal, url);
}

export function tellHubRecapSaid(token: string, url = hubApiUrl): RecapWatchDeps["tell"] {
  return (key, signal) => hubAsk("/recap/sunday/said", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ key }) }, signal, url);
}

export function recapSay(recap: SundayRecap): string {
  return [recapOpening, ...recap.sentences].join(" ");
}

export function watchSundayRecap(deps: RecapWatchDeps): RecapNews {
  const wait = deps.wait ?? pause;
  let waiting: SundayRecap | null = null;
  let offered: string | null = null;
  const said = new Set<string>();
  async function* events(): AsyncGenerator<RecapEvent> {
    let failing: string | null = null;
    let off = false;
    while (!deps.signal.aborted) {
      let why: string | null = null;
      let reply: RecapReply | null = null;
      try {
        reply = await deps.ask(deps.signal);
      } catch (error) {
        if (deps.signal.aborted) return;
        why = recapUnreachableNote(reasonOf(error));
      }
      if (reply !== null) {
        const read = reply.status === 200 ? sundayRecapOf(reply.fields) : "unreadable";
        off = reply.status === 404 && typeof reply.fields.error === "string" && /switched off/i.test(reply.fields.error);
        if (off) {
          if (failing !== null) yield { kind: "recap note", line: recapBackNote };
          failing = null;
          waiting = null;
        } else if (reply.status === 404) why = recapOldHubNote;
        else if (read === "unreadable") why = recapUnreachableNote(reply.status === 200 ? "its answer couldn't be read" : errorOf(reply.fields, reply.status));
        else {
          if (failing !== null) yield { kind: "recap note", line: recapBackNote };
          failing = null;
          waiting = read === null || said.has(read.key) ? null : read;
          if (waiting !== null) yield { kind: "recap" };
        }
      }
      if (why !== null && why !== failing && !off) yield { kind: "recap note", line: why };
      if (why !== null && !off) failing = why;
      await wait(deps.pollMs ?? recapPollMs, deps.signal).catch(() => {});
    }
  }
  return {
    events: events(),
    take() {
      if (waiting === null || said.has(waiting.key)) return null;
      const first = offered !== waiting.key;
      offered = waiting.key;
      return { recap: waiting, first };
    },
    async said(key) {
      said.add(key);
      if (waiting?.key === key) waiting = null;
      const reply = await deps.tell(key, deps.signal);
      if (reply.status !== 200 && reply.status !== 409) throw new Error(errorOf(reply.fields, reply.status));
    },
  };
}
