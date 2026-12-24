import { randomBytes } from "node:crypto";
import { voiceTroubles } from "./told.js";

export const voiceSeenMs = 45_000;
export const voiceWorkMs = 12_000;
export const clipKeptMs = 2 * 60_000;
export const mostClips = 4;
export const voiceWorkIdPattern = /^[0-9a-f]{16}$/;
export const jarvisVoiceFailures = [...voiceTroubles, "not-online", "no-speech", "failed", "too-slow", "words-full", "word-refused", "no-word", "guest", "locked"] as const;
export const voiceFailures = [...jarvisVoiceFailures, "no-jarvis", "busy"] as const;

export type JarvisVoiceFailure = (typeof jarvisVoiceFailures)[number];
export type VoiceFailure = (typeof voiceFailures)[number];
export type VoiceWork = { do: "sample"; voice: string; steady: number } | { do: "use"; voice: string; steady: number } | { do: "say"; text: string } | { do: "add"; word: string; said: string } | { do: "remove"; word: string } | { do: "list" };
export type TakenVoiceWork = VoiceWork & { id: string };
export type VoiceEnded = { sound: Buffer } | { done: true } | { failed: VoiceFailure; code?: string };
export type VoiceFinish = "done" | "unknown" | "wrong kind";

export type VoiceDesk = {
  ask(work: VoiceWork, signal: AbortSignal): Promise<VoiceEnded>;
  take(): TakenVoiceWork | null;
  finish(id: string, ended: VoiceEnded): VoiceFinish;
  drop(why: "guest" | "locked"): boolean;
  seen(at: number): void;
  polling(open: boolean): void;
  here(at: number): boolean;
  looking(): boolean;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  keep(wav: Buffer, at: number): string;
  clip(id: string, at: number): Buffer | null;
  clips(at: number): number;
  empty(): void;
};

type Open = { id: string; work: VoiceWork; taken: boolean; end: (ended: VoiceEnded) => void };

export function givesSound(work: VoiceWork): boolean {
  return work.do === "sample" || work.do === "say";
}

export function createVoiceDesk(options: { workMs?: number } = {}): VoiceDesk {
  const workMs = options.workMs ?? voiceWorkMs;
  const open: { tap: Open | null; list: Open | null } = { tap: null, list: null };
  let kept: { id: string; wav: Buffer; at: number }[] = [];
  let lastSeen = Number.NEGATIVE_INFINITY;
  let polls = 0;
  const waiters = new Set<() => void>();
  const tidy = (at: number) => {
    kept = kept.filter((one) => at - one.at < clipKeptMs && at >= one.at);
  };
  return {
    ask(work, signal) {
      const place = work.do === "list" ? "list" : "tap";
      if (open[place] !== null) return Promise.resolve({ failed: "busy" });
      if (signal.aborted) return Promise.resolve({ failed: "failed" });
      return new Promise((resolve) => {
        const mine: Open = {
          id: randomBytes(8).toString("hex"),
          work,
          taken: false,
          end: (ended: VoiceEnded) => {
            clearTimeout(timer);
            signal.removeEventListener("abort", gone);
            if (open[place] === mine) open[place] = null;
            resolve(ended);
          },
        };
        const gone = () => mine.end({ failed: "failed" });
        const timer = setTimeout(() => mine.end({ failed: mine.taken ? "too-slow" : "no-jarvis" }), workMs);
        signal.addEventListener("abort", gone, { once: true });
        open[place] = mine;
        for (const wake of [...waiters]) wake();
      });
    },
    take() {
      const next = [open.tap, open.list].find((one) => one !== null && !one.taken) ?? null;
      if (next === null) return null;
      next.taken = true;
      return { id: next.id, ...next.work };
    },
    finish(id, ended) {
      const mine = [open.tap, open.list].find((one) => one !== null && one.id === id && one.taken) ?? null;
      if (mine === null) return "unknown";
      if (!("failed" in ended) && "sound" in ended !== givesSound(mine.work)) return "wrong kind";
      mine.end(ended);
      return "done";
    },
    drop(why) {
      const dropped = [open.tap, open.list].filter((one) => one !== null);
      for (const one of dropped) one.end({ failed: why });
      return dropped.length > 0;
    },
    seen(at) {
      lastSeen = at;
    },
    polling(open) {
      polls += open ? 1 : -1;
    },
    here: (at) => polls > 0 || at - lastSeen < voiceSeenMs,
    looking: () => open.list !== null,
    waitForWork(ms, signal) {
      return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const done = () => {
          clearTimeout(timer);
          waiters.delete(done);
          signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
    keep(wav, at) {
      tidy(at);
      const id = randomBytes(8).toString("hex");
      kept = [...kept, { id, wav, at }].slice(-mostClips);
      return id;
    },
    clip(id, at) {
      tidy(at);
      return kept.find((one) => one.id === id)?.wav ?? null;
    },
    clips(at) {
      tidy(at);
      return kept.length;
    },
    empty() {
      kept = [];
    },
  };
}
