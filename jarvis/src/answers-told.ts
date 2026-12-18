import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { hubApiUrl } from "./hub-tools.js";

export const answersDays = 30;
export const answersEveryMs = 60 * 60_000;
export const answersTimeoutMs = 5_000;

export type AnswersSend = (answered: number, signal: AbortSignal) => Promise<void>;
export type AnswersTeller = { close(): void };

export function answeredIn(line: string, from: number): boolean {
  if (line.trim() === "") return false;
  try {
    const fields = JSON.parse(line) as Record<string, unknown> | null;
    return fields !== null && !("kind" in fields) && fields.ok === true && typeof fields.at === "string" && Date.parse(fields.at) >= from;
  } catch {
    return false;
  }
}

export async function countAnswers(file: string, now: Date): Promise<number | null> {
  const from = now.getTime() - answersDays * 86_400_000;
  const stream = createReadStream(file, { encoding: "utf8" });
  const opened = await new Promise<boolean>((resolve) => {
    stream.once("open", () => resolve(true));
    stream.once("error", () => resolve(false));
  });
  if (!opened) return null;
  let answered = 0;
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) if (answeredIn(line, from)) answered++;
  return answered;
}

export function answersToHub(token: string, url = hubApiUrl): AnswersSend {
  return async (answered, signal) => {
    const response = await fetch(`${url}/wall/jarvis/answered`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ answered }), redirect: "error", signal });
    await response.body?.cancel().catch(() => {});
  };
}

export function tellHubAnswers(options: { count: () => Promise<number | null>; send: AnswersSend; everyMs?: number; timeoutMs?: number }): AnswersTeller {
  const closing = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const once = async (): Promise<void> => {
    const answered = await options.count().catch(() => null);
    if (closing.signal.aborted) return;
    if (answered !== null) await options.send(answered, AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? answersTimeoutMs)])).catch(() => {});
    if (closing.signal.aborted) return;
    timer = setTimeout(() => void once(), options.everyMs ?? answersEveryMs);
    timer.unref?.();
  };
  void once();
  return {
    close() {
      closing.abort();
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}
