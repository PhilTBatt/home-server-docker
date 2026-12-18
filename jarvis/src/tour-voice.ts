import { hubAsk } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { pause } from "./wake.js";

export type TourEvent = { kind: "tour" };
export type TourStop = { id: string; from: number; to: number; line: string };
export type TourPage = { stops: TourStop[]; seconds: number };
export type TourVoice = { events: AsyncIterable<TourEvent>; start(): void; stop(): void; running(): boolean; take(): string | null };
export type TourDeps = { ask: (signal: AbortSignal) => Promise<TourPage | null>; signal: AbortSignal; now?: () => number; wait?: (ms: number, signal: AbortSignal) => Promise<void> };

export const tourPageId = "showoff";
export const tourOver = "Over to you. Ask me anything, or say one of these.";
export const tourShownMs = 160_000;
export const tourSettleMs = 700;
export const tourLeastMs = 5_000;
export const mostTourStops = 12;
export const tourLineChars = 160;
export const whyTour = "you asked me to show off";

export function readTour(fields: Record<string, unknown>): TourPage | null {
  const details = fields.details;
  if (typeof details !== "object" || details === null || Array.isArray(details)) return null;
  const { kind, stops, seconds } = details as Record<string, unknown>;
  if (kind !== "showoff" || typeof seconds !== "number" || !Number.isInteger(seconds) || seconds < 1 || seconds > 600 || !Array.isArray(stops) || stops.length > mostTourStops) return null;
  const read: TourStop[] = [];
  for (const stop of stops as unknown[]) {
    if (typeof stop !== "object" || stop === null) return null;
    const { id, from, to, line } = stop as Record<string, unknown>;
    if (typeof id !== "string" || typeof from !== "number" || typeof to !== "number" || !(from >= 0) || !(to > from) || to > seconds || typeof line !== "string" || line === "" || line.length > tourLineChars || /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/.test(line)) return null;
    read.push({ id, from, to, line });
  }
  return { stops: read, seconds };
}

export function askHubForTour(token: string, url = hubApiUrl): TourDeps["ask"] {
  return async (signal) => {
    const { status, fields } = await hubAsk(`/wall/pages/${tourPageId}`, { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    return status === 200 ? readTour(fields) : null;
  };
}

export function createTourVoice(deps: TourDeps): TourVoice {
  const now = deps.now ?? Date.now;
  const wait = deps.wait ?? pause;
  let run: AbortController | null = null;
  let until = 0;
  let line: { text: string; by: number } | null = null;
  let ring = () => {};

  const stop = () => {
    run?.abort();
    run = null;
    line = null;
  };
  const tell = async (mine: AbortController, opened: number): Promise<void> => {
    const signal = AbortSignal.any([mine.signal, deps.signal]);
    const asked = () => deps.ask(signal).catch(() => null);
    let page = await asked();
    let next = 0;
    while (!signal.aborted) {
      if (page === null) return stop();
      const one: TourStop | undefined = page.stops.filter((stopUp) => stopUp.id !== "hello")[next];
      const { from, to, line: text } = one ?? { from: page.seconds, to: tourShownMs / 1000, line: tourOver };
      const due = opened + from * 1000 + tourSettleMs;
      if (due > now()) await wait(due - now(), signal);
      if (signal.aborted) return;
      const seconds = page.seconds;
      page = await asked();
      if (signal.aborted || page === null) continue;
      if (one === undefined && page.seconds > seconds) continue;
      line = { text, by: opened + to * 1000 - tourLeastMs };
      ring();
      if (one === undefined) return;
      next++;
    }
  };
  async function* events(): AsyncGenerator<TourEvent> {
    const closed = new Promise<void>((resolve) => {
      if (deps.signal.aborted) return resolve();
      deps.signal.addEventListener("abort", () => resolve(), { once: true });
    });
    let last: typeof line = null;
    while (!deps.signal.aborted) {
      if (line === null || line === last) await Promise.race([closed, new Promise<void>((resolve) => (ring = resolve))]);
      if (deps.signal.aborted) return;
      if (line === null || line === last) continue;
      last = line;
      yield { kind: "tour" };
    }
  }
  return {
    events: events(),
    start() {
      stop();
      const mine = new AbortController();
      run = mine;
      const opened = now();
      until = opened + tourShownMs;
      void tell(mine, opened);
    },
    stop,
    running: () => run !== null && now() < until,
    take() {
      const told = line;
      line = null;
      return told === null || now() > told.by ? null : told.text;
    },
  };
}
