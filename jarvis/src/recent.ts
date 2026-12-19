import { errorOf, hubAsk } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";

export const recentSaidMost = 1000;
export const recentAnswerMost = 4000;
export const recentTimeoutMs = 5_000;
export const recentWaitingMost = 10;

export type RecentWhere = "room" | "phone" | "typed";
export type RecentMissing = "outside" | "failed";
export type RecentSaid = { at: string; where: RecentWhere; said: string; answer: string | null; missing: RecentMissing | null };
export type RecentSend = (said: RecentSaid, signal: AbortSignal) => Promise<void>;
export type RecentTeller = { tell(said: RecentSaid): void; close(): void };

export function cutTo(text: string, most: number): string {
  const points = [...text.trim()];
  return points.length <= most ? points.join("") : `${points.slice(0, most - 1).join("").trimEnd()}\u2026`;
}

export function recentOf(at: Date, where: RecentWhere, said: string, answer: string | null, missing: RecentMissing | null): RecentSaid | null {
  const words = cutTo(said.replace(/\s+/g, " "), recentSaidMost);
  if (words === "") return null;
  const kept = answer === null || missing !== null ? null : cutTo(answer, recentAnswerMost);
  if (kept === "") return null;
  return { at: at.toISOString(), where, said: words, answer: kept, missing: kept === null ? (missing ?? "failed") : null };
}

export function recentToHub(token: string, url = hubApiUrl): RecentSend {
  return async (said, signal) => {
    const { status, fields } = await hubAsk("/recent", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(said) }, signal, url);
    if (status !== 201) throw new Error(`the hub said: ${errorOf(fields, status)}`);
  };
}

export function tellRecent(options: { send: RecentSend; note: (line: string) => void; timeoutMs?: number }): RecentTeller {
  const closing = new AbortController();
  const waiting: RecentSaid[] = [];
  let sending = false;
  let failing: string | null = null;
  const next = async (): Promise<void> => {
    if (sending) return;
    sending = true;
    while (waiting.length > 0 && !closing.signal.aborted) {
      const said = waiting.shift() as RecentSaid;
      try {
        await options.send(said, AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? recentTimeoutMs)]));
        failing = null;
      } catch (error) {
        const why = error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time";
        if (!closing.signal.aborted && why !== failing) options.note(`couldn't put what you said on the phone's Recent: ${why}`);
        failing = why;
      }
    }
    sending = false;
  };
  return {
    tell(said) {
      if (closing.signal.aborted) return;
      waiting.push(said);
      if (waiting.length > recentWaitingMost) waiting.shift();
      void next();
    },
    close() {
      waiting.length = 0;
      closing.abort();
    },
  };
}
