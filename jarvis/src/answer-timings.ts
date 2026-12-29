import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { hubApiUrl } from "./hub-tools.js";

export const timingStages = ["wake", "recording", "whisper", "claude", "sentence", "kokoro", "playback"] as const;
export type TimingStage = (typeof timingStages)[number];
export type TimedAnswer = { at: string } & Record<TimingStage, number | null>;
export type TimingsSend = (answers: TimedAnswer[], signal: AbortSignal) => Promise<void>;

export const timedAnswersKept = 20;
export const mostStageMs = 600_000;
export const timingsEveryMs = 5 * 60_000;
export const timingsTimeoutMs = 10_000;
export const timingsOffWhy = "the hub has his timings switched off, so it may be older than Jarvis";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function ms(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= mostStageMs ? Math.round(value) : null;
}

function between(from: number | null, to: number | null): number | null {
  return from === null || to === null ? null : ms(Math.max(0, to - from));
}

function keyOf(line: Record<string, unknown>): string | null {
  return typeof line.chat === "string" && typeof line.question === "number" && Number.isSafeInteger(line.question) ? `${line.chat}:${line.question}` : null;
}

export type TimingsBook = { add(text: string): boolean; list(): TimedAnswer[] };

export function createTimingsBook(kept = timedAnswersKept): TimingsBook {
  const answers = new Map<string, TimedAnswer>();
  const one = (line: unknown): boolean => {
    if (!isObject(line)) return false;
    const key = keyOf(line);
    if (key === null) return false;
    if (!("kind" in line)) {
      if (line.ok !== true || line.phone === true || typeof line.at !== "string" || Number.isNaN(new Date(line.at).getTime())) return false;
      const heard = isObject(line.heard) ? line.heard : null;
      answers.delete(key);
      answers.set(key, { at: new Date(line.at).toISOString(), wake: ms(heard?.wakeMs), recording: ms(heard?.recordedMs), whisper: ms(heard?.textMs), claude: ms(line.firstWordsMs), sentence: null, kokoro: null, playback: null });
      while (answers.size > kept) answers.delete(answers.keys().next().value as string);
      return true;
    }
    if (line.kind !== "speech") return false;
    const answer = answers.get(key);
    if (answer === undefined) return false;
    const sentenceAt = ms(line.firstSentenceMs);
    const madeAt = ms(line.firstSoundMadeMs);
    const playedAt = ms(line.firstSoundMs);
    answer.sentence = between(answer.claude, sentenceAt);
    answer.kokoro = between(sentenceAt, madeAt);
    answer.playback = between(madeAt, playedAt);
    return true;
  };
  return {
    add(text) {
      let changed = false;
      for (const piece of text.split("\n")) {
        if (piece.trim() === "") continue;
        try {
          changed = one(JSON.parse(piece)) || changed;
        } catch {}
      }
      return changed;
    },
    list: () => [...answers.values()].map((answer) => ({ ...answer })),
  };
}

export async function rebuildTimings(file: string, book: TimingsBook): Promise<number> {
  const stream = createReadStream(file, { encoding: "utf8" });
  const opened = new Promise<boolean>((resolve) => {
    stream.once("open", () => resolve(true));
    stream.once("error", () => resolve(false));
  });
  if (!(await opened)) return 0;
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) book.add(line);
  return book.list().length;
}

export function timingsToHub(token: string, url = hubApiUrl): TimingsSend {
  return async (answers, signal) => {
    const response = await fetch(`${url}/timings`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ answers }), redirect: "error", signal });
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) throw new Error(timingsOffWhy);
    if (response.status === 401) throw new Error("the hub refused his token");
    if (response.status === 400) throw new Error("the hub didn't take the timings, so the API may be older than Jarvis");
    if (response.status !== 200) throw new Error(`the hub answered ${response.status}`);
  };
}

export type TimingsWatch = { saw(text: string): void; told(): Promise<void>; close(): void };

export function watchTimings(options: { book: TimingsBook; send: TimingsSend; note: (line: string) => void; everyMs?: number; timeoutMs?: number }): TimingsWatch {
  const closing = new AbortController();
  const everyMs = options.everyMs ?? timingsEveryMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failing: string | null = null;
  let running: Promise<void> | null = null;
  let again = false;

  const once = async (): Promise<void> => {
    try {
      await options.send(options.book.list(), AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? timingsTimeoutMs)]));
    } catch (error) {
      if (closing.signal.aborted) return;
      const why = error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time";
      if (failing === timingsOffWhy && !(error instanceof Error && error.name === "Error")) return;
      if (why !== failing && why !== timingsOffWhy) options.note(`couldn't tell the hub his answer timings: ${why}; trying again every ${Math.max(1, Math.round(everyMs / 60_000))} minutes`);
      failing = why;
      return;
    }
    if (failing !== null && failing !== timingsOffWhy) options.note("told the hub his answer timings again");
    failing = null;
  };

  const tell = (): Promise<void> => {
    if (running !== null) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await once();
      } while (again && !closing.signal.aborted);
    })().finally(() => {
      running = null;
    });
    return running;
  };

  const tick = () => {
    if (closing.signal.aborted) return;
    void tell().finally(() => {
      if (!closing.signal.aborted) timer = setTimeout(tick, everyMs);
    });
  };
  tick();

  return {
    saw(text) {
      if (options.book.add(text)) void tell();
    },
    told: () => running ?? Promise.resolve(),
    close() {
      closing.abort();
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}
