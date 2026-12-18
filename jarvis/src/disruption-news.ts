import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { pause } from "./wake.js";

export type DisruptionHeadsUp = { key: string; sentences: string[] };
export type DisruptionEvent = { kind: "disruption" } | { kind: "disruption note"; line: string };
export type DisruptionTake = { headsUp: DisruptionHeadsUp; first: boolean };
export type DisruptionReply = { status: number; fields: Record<string, unknown> };
export type DisruptionNews = { events: AsyncIterable<DisruptionEvent>; take(): DisruptionTake | null; said(key: string): Promise<void> };
export type DisruptionWatchDeps = { ask: (signal: AbortSignal) => Promise<DisruptionReply>; tell: (key: string, signal: AbortSignal) => Promise<DisruptionReply>; signal: AbortSignal; pollMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> };

export const disruptionPollMs = 60_000;
export const disruptionSentenceChars = 200;
export const mostDisruptionSentences = 3;

export const disruptionBackNote = "disruption heads-up: the hub is answering again";
export const disruptionOldHubNote = "disruption heads-up: this hub doesn't have it yet, so rebuild it with docker compose up --build --wait api, then start Jarvis again";
export const guestDisruptionNote = "a disruption heads-up is waiting; it isn't said in guest mode";
export const disruptionFact = "The hub checks Phil's commute for disruption (strikes, engineering works, planned closures, the tram timetable) the evening before an office day and on the morning, and warns his phone; get_disruptions reads it for today or tomorrow, with the way round it found. When it warns, your own code may say a short heads-up out loud once, without Claude: if he asks about it, read get_disruptions rather than guessing.";

export function disruptionUnreachableNote(why: string): string {
  return `disruption heads-up: couldn't ask the hub (${why}), so trying again every minute`;
}

export function disruptionSaidFailedNote(why: string): string {
  return `disruption heads-up: said, but the hub wasn't told (${why}), so it may come again`;
}

function tidy(text: string): string {
  return [...text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim()].slice(0, disruptionSentenceChars).join("").trim();
}

export function headsUpOf(fields: Record<string, unknown>): DisruptionHeadsUp | null | "unreadable" {
  if (!("due" in fields)) return "unreadable";
  const { due } = fields;
  if (due === null) return null;
  if (typeof due !== "object" || Array.isArray(due)) return "unreadable";
  const { key, sentences } = due as Record<string, unknown>;
  if (typeof key !== "string" || !/^\d{4}-\d\d-\d\d-(evening|morning)$/.test(key) || !Array.isArray(sentences) || sentences.length === 0 || sentences.length > mostDisruptionSentences || !sentences.every((one) => typeof one === "string")) return "unreadable";
  const said = (sentences as string[]).map(tidy).filter((one) => one !== "");
  return said.length === 0 ? "unreadable" : { key, sentences: said };
}

export function askHubForDisruption(token: string, url = hubApiUrl): DisruptionWatchDeps["ask"] {
  return (signal) => hubAsk("/disruptions/heads-up", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
}

export function tellHubDisruptionSaid(token: string, url = hubApiUrl): DisruptionWatchDeps["tell"] {
  return (key, signal) => hubAsk("/disruptions/heads-up/said", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ key }) }, signal, url);
}

export function disruptionSay(headsUp: DisruptionHeadsUp): string {
  return headsUp.sentences.join(" ");
}

export function watchDisruptions(deps: DisruptionWatchDeps): DisruptionNews {
  const wait = deps.wait ?? pause;
  let waiting: DisruptionHeadsUp | null = null;
  let offered: string | null = null;
  const said = new Set<string>();
  async function* events(): AsyncGenerator<DisruptionEvent> {
    let failing: string | null = null;
    let off = false;
    while (!deps.signal.aborted) {
      let why: string | null = null;
      let reply: DisruptionReply | null = null;
      try {
        reply = await deps.ask(deps.signal);
      } catch (error) {
        if (deps.signal.aborted) return;
        why = disruptionUnreachableNote(reasonOf(error));
      }
      if (reply !== null) {
        const read = reply.status === 200 ? headsUpOf(reply.fields) : "unreadable";
        off = reply.status === 404 && typeof reply.fields.error === "string" && /switched off/i.test(reply.fields.error);
        if (off) {
          if (failing !== null) yield { kind: "disruption note", line: disruptionBackNote };
          failing = null;
          waiting = null;
        } else if (reply.status === 404) why = disruptionOldHubNote;
        else if (read === "unreadable") why = disruptionUnreachableNote(reply.status === 200 ? "its answer couldn't be read" : errorOf(reply.fields, reply.status));
        else {
          if (failing !== null) yield { kind: "disruption note", line: disruptionBackNote };
          failing = null;
          waiting = read === null || said.has(read.key) ? null : read;
          if (waiting !== null) yield { kind: "disruption" };
        }
      }
      if (why !== null && why !== failing && !off) yield { kind: "disruption note", line: why };
      if (why !== null && !off) failing = why;
      await wait(deps.pollMs ?? disruptionPollMs, deps.signal).catch(() => {});
    }
  }
  return {
    events: events(),
    take() {
      if (waiting === null || said.has(waiting.key)) return null;
      const first = offered !== waiting.key;
      offered = waiting.key;
      return { headsUp: waiting, first };
    },
    async said(key) {
      said.add(key);
      if (waiting?.key === key) waiting = null;
      const reply = await deps.tell(key, deps.signal);
      if (reply.status !== 200 && reply.status !== 409) throw new Error(errorOf(reply.fields, reply.status));
    },
  };
}
