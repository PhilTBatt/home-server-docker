import { randomBytes } from "node:crypto";
import type { Vec } from "./shells.js";
import { readWritten, type WrittenSteps } from "./steps.js";

export const stepsWaitMs = 90_000;
export const stepsWorkMs = 260_000;
export const stepsFailureKeptMs = 10 * 60_000;
export const stepsWorkIdPattern = /^[0-9a-f]{16}$/;
export const stepsJarvisFailures = ["claude-failed", "bad-answer", "too-slow", "guest", "locked"] as const;
export type StepsFailure = (typeof stepsJarvisFailures)[number] | "no-jarvis" | "guest-late" | "locked-late";
export const stepsFailureSays: Readonly<Record<StepsFailure, string>> = {
  "no-jarvis": "Jarvis isn't running, so nobody could ask Claude. Start him and try again, or write the steps yourself",
  "claude-failed": "Claude couldn't be reached. Try again shortly",
  "bad-answer": "Claude's answer wasn't steps the hub could use. Try again, or write them yourself",
  "too-slow": "That took too long, so it was stopped. Try again",
  guest: "The hub went into guest mode, so nothing was sent to Claude",
  locked: "The hub was locked down, so nothing was sent to Claude",
  "guest-late": "The hub went into guest mode while the steps were being written, so they were thrown away. The picture may already have gone to Claude",
  "locked-late": "The hub was locked down while the steps were being written, so they were thrown away. The picture may already have gone to Claude",
};

export type AskedPiece = { id: string; name: string; size: Vec; plate: number | null };
export type StepsAsk = { model: string; title: string; places: "real" | "rough"; pieces: AskedPiece[]; words: string | null; picture: Buffer };
export type TakenAsk = StepsAsk & { work: string };
export type StepsAnswered = { changed: "done"; model: string; written: WrittenSteps } | { changed: "bad answer" | "unknown" | "wrong state" };
export type StepsDesk = {
  busy(at: number): boolean;
  ask(asked: StepsAsk, at: number): string | null;
  take(at: number): TakenAsk | null;
  answer(work: string, answer: unknown, at: number): StepsAnswered;
  fail(work: string, why: StepsFailure, at: number): "done" | "unknown" | "wrong state";
  drop(why: "guest" | "locked", at: number): boolean;
  view(model: string, at: number): { working: boolean; failed: string | null };
  gone(model: string | null): void;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  sweep(at: number): void;
  held(): { asks: number; bytes: number };
};

type Work = { id: string; model: string; pieces: string[]; ask: StepsAsk | null; at: number; state: "waiting" | "taken" };

export function createStepsDesk(): StepsDesk {
  let work: Work | null = null;
  let failed: { model: string; why: StepsFailure; at: number } | null = null;
  const waiters = new Set<() => void>();

  function end(one: Work, why: StepsFailure, at: number): void {
    work = null;
    failed = { model: one.model, why, at };
  }

  function sweep(at: number): void {
    if (failed !== null && (at - failed.at >= stepsFailureKeptMs || at < failed.at)) failed = null;
    if (work === null) return;
    const age = at - work.at;
    if (age < 0) work = null;
    else if (work.state === "waiting" && age >= stepsWaitMs) end(work, "no-jarvis", at);
    else if (work.state === "taken" && age >= stepsWorkMs) end(work, "too-slow", at);
  }

  return {
    busy(at) {
      sweep(at);
      return work !== null;
    },
    ask(asked, at) {
      sweep(at);
      if (work !== null) return null;
      failed = null;
      work = { id: randomBytes(8).toString("hex"), model: asked.model, pieces: asked.pieces.map((piece) => piece.id), ask: asked, at, state: "waiting" };
      for (const wake of [...waiters]) wake();
      return work.id;
    },
    take(at) {
      sweep(at);
      if (work === null || work.state !== "waiting" || work.ask === null) return null;
      const ask = work.ask;
      work.ask = null;
      work.state = "taken";
      work.at = at;
      return { ...ask, work: work.id };
    },
    answer(id, answer, at) {
      sweep(at);
      if (work === null || work.id !== id) return { changed: "unknown" };
      if (work.state !== "taken") return { changed: "wrong state" };
      const written = readWritten(answer, work.pieces);
      if (written === null) {
        end(work, "bad-answer", at);
        return { changed: "bad answer" };
      }
      const model = work.model;
      work = null;
      return { changed: "done", model, written };
    },
    fail(id, why, at) {
      sweep(at);
      if (work === null || work.id !== id) return "unknown";
      if (work.state !== "taken") return "wrong state";
      end(work, why, at);
      return "done";
    },
    drop(why, at) {
      sweep(at);
      if (work === null) return false;
      end(work, work.state === "taken" ? `${why}-late` : why, at);
      return true;
    },
    view(model, at) {
      sweep(at);
      return { working: work !== null && work.model === model, failed: failed !== null && failed.model === model ? stepsFailureSays[failed.why] : null };
    },
    gone(model) {
      if (model === null || work?.model === model) work = null;
      if (model === null || failed?.model === model) failed = null;
    },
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
    sweep,
    held: () => ({ asks: work === null ? 0 : 1, bytes: work?.ask?.picture.length ?? 0 }),
  };
}
