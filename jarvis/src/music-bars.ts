import { earsUrl } from "./ears-client.js";
import { hubApiUrl } from "./hub-tools.js";

export const barsEveryMs = 250;
export const barsAskEveryMs = 5_000;
export const barsOffWaitMs = 60_000;
export const barsCallMs = 2_000;

export type ReadLevel = (signal: AbortSignal) => Promise<number | null | "off">;
export type SendLevel = (level: number | null, signal: AbortSignal) => Promise<{ wanted: boolean } | "off">;
export type BarsDeps = { read: ReadLevel; send: SendLevel; pause?: (ms: number, signal: AbortSignal) => Promise<void>; everyMs?: number; askEveryMs?: number; offWaitMs?: number };
export type BarsRelay = { close(): void; done: Promise<void> };

export function levelOf(body: unknown): number | null | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return undefined;
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "level") return undefined;
  const level = (body as { level: unknown }).level;
  if (level === null) return null;
  return typeof level === "number" && Number.isInteger(level) && level >= 0 && level <= 100 ? level : undefined;
}

function waitFor(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

export function relayBars(deps: BarsDeps): BarsRelay {
  const stopping = new AbortController();
  const signal = stopping.signal;
  const pause = deps.pause ?? waitFor;
  const run = async () => {
    let wanted = false;
    while (!signal.aborted) {
      let gap = deps.askEveryMs ?? barsAskEveryMs;
      try {
        const read: number | null | "off" = wanted ? await deps.read(signal) : null;
        const level = read === "off" ? null : read;
        const told = await deps.send(level, signal);
        if (told === "off") {
          wanted = false;
          gap = deps.offWaitMs ?? barsOffWaitMs;
        } else {
          wanted = told.wanted && read !== "off";
          if (wanted) gap = deps.everyMs ?? barsEveryMs;
        }
      } catch {
        wanted = false;
      }
      await pause(gap, signal);
    }
  };
  return { close: () => stopping.abort(), done: run() };
}

export function earsLevel(token: string, url = earsUrl): ReadLevel {
  return async (signal) => {
    const response = await fetch(`${url}/loudness`, { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(barsCallMs)]) });
    if (response.status === 404) {
      await response.body?.cancel().catch(() => {});
      return "off";
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`ears answered ${response.status}`);
    }
    const level = levelOf(await response.json());
    if (level === undefined) throw new Error("ears answered without a level");
    return level;
  };
}

export function levelToHub(token: string, url = hubApiUrl): SendLevel {
  return async (level, signal) => {
    const response = await fetch(`${url}/wall/loudness`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ level }), redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(barsCallMs)]) });
    if (response.status === 404) {
      await response.body?.cancel().catch(() => {});
      return "off";
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`the hub answered ${response.status}`);
    }
    const body: unknown = await response.json();
    return { wanted: typeof body === "object" && body !== null && (body as { wanted?: unknown }).wanted === true };
  };
}
