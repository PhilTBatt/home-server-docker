import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { pause } from "./wake.js";

export type PrintEnded = { seq: number; kind: "finished" | "failed"; name: string | null; minutes: number | null };
export type PrintEvent = { kind: "prints" } | { kind: "prints note"; line: string };
export type PrintTake = { got: PrintEnded[]; quiet: boolean };
export type PrintNews = { events: AsyncIterable<PrintEvent>; take(): PrintTake };
export type PrintReply = { status: number; fields: Record<string, unknown> };
export type PrintWatchDeps = { ask: (after: number, signal: AbortSignal) => Promise<PrintReply>; signal: AbortSignal; pollMs?: number; nudgeMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> };

export const printPollMs = 30_000;
export const printNudgeMs = 2_000;
export const printsKept = 5;
export const printNameChars = 60;
export const whyPrint = "the printer finished or failed a print";
export const printsBackNote = "the printer's news: the hub is answering again";
export const guestPrintNote = "a print ended; it isn't said in guest mode";

export function printsUnreachableNote(why: string): string {
  return `the printer's news: couldn't ask the hub (${why}), so trying again every 30 seconds`;
}

export function tidyPrintName(text: string): string {
  const flat = text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\.gcode\.3mf$/i, "").replace(/[_-]+/g, " ").replace(/[^\p{L}\p{N} .,'()&+]/gu, " ").replace(/\s+/g, " ").trim();
  return [...flat].slice(0, printNameChars).join("").trim();
}

export function printsOf(fields: Record<string, unknown>): { seq: number; quiet: boolean; news: PrintEnded[] } | null {
  const { seq, quiet, news } = fields;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0 || typeof quiet !== "boolean" || !Array.isArray(news)) return null;
  const read: PrintEnded[] = [];
  for (const one of news) {
    if (typeof one !== "object" || one === null) return null;
    const { seq: id, kind, name, minutes } = one as Record<string, unknown>;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1 || (kind !== "finished" && kind !== "failed") || !(name === null || typeof name === "string") || !(minutes === null || (typeof minutes === "number" && Number.isSafeInteger(minutes) && minutes >= 0 && minutes <= 100_000))) return null;
    const said = name === null ? "" : tidyPrintName(name);
    read.push({ seq: id, kind, name: said === "" ? null : said, minutes });
  }
  return { seq, quiet, news: read };
}

export function askHubForPrints(token: string, url = hubApiUrl): PrintWatchDeps["ask"] {
  return (after, signal) => hubAsk(`/printer/news?after=${after}`, { headers: { Authorization: `Bearer ${token}` } }, signal, url);
}

export function watchPrints(deps: PrintWatchDeps): PrintNews {
  const wait = deps.wait ?? pause;
  let waiting: PrintEnded[] = [];
  let quietNow = false;
  async function* events(): AsyncGenerator<PrintEvent> {
    let after: number | null = null;
    let failing: string | null = null;
    let off = false;
    while (!deps.signal.aborted) {
      let reply: PrintReply | null = null;
      let why: string | null = null;
      try {
        reply = await deps.ask(after ?? 0, deps.signal);
      } catch (error) {
        if (deps.signal.aborted) return;
        why = printsUnreachableNote(reasonOf(error));
      }
      if (reply !== null) {
        const read = reply.status === 200 ? printsOf(reply.fields) : null;
        off = reply.status === 404 || reply.status === 423;
        if (off) {
          if (failing !== null) yield { kind: "prints note", line: printsBackNote };
          failing = null;
          after = null;
          waiting = [];
        } else if (read === null) why = printsUnreachableNote(reply.status === 200 ? "its answer couldn't be read" : errorOf(reply.fields, reply.status));
        else {
          if (failing !== null) yield { kind: "prints note", line: printsBackNote };
          failing = null;
          const fresh = after === null ? [] : read.news.filter((one) => one.seq > (after as number));
          after = Math.max(after ?? 0, read.seq);
          quietNow = read.quiet;
          if (fresh.length > 0) {
            waiting = [...waiting, ...fresh].slice(-printsKept);
            yield { kind: "prints" };
          }
        }
      }
      if (why !== null && why !== failing && !off) yield { kind: "prints note", line: why };
      if (why !== null && !off) failing = why;
      const nudgeMs = deps.nudgeMs ?? printNudgeMs;
      for (let waited = 0; waited < (deps.pollMs ?? printPollMs) && !deps.signal.aborted; waited += nudgeMs) {
        await wait(nudgeMs, deps.signal).catch(() => {});
        if (waiting.length > 0 && !deps.signal.aborted) yield { kind: "prints" };
      }
    }
  }
  return {
    events: events(),
    take() {
      const got = waiting;
      waiting = [];
      return { got, quiet: quietNow };
    },
  };
}

export function tookSay(minutes: number): string {
  if (minutes < 1) return "under a minute";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourWords = hours === 0 ? "" : hours === 1 ? "an hour" : `${hours} hours`;
  const minuteWords = rest === 0 ? "" : rest === 1 ? "a minute" : `${rest} minutes`;
  return hourWords === "" ? minuteWords : minuteWords === "" ? hourWords : `${hourWords} and ${minuteWords}`;
}

export function printSay(got: PrintEnded[]): string {
  return got
    .map((one) => {
      const what = one.name === null ? "The print" : `The print of ${one.name}`;
      if (one.kind === "failed") return `${what} has failed.`;
      return one.minutes === null ? `${what} has finished.` : `${what} has finished, after ${tookSay(one.minutes)}.`;
    })
    .join(" ");
}
