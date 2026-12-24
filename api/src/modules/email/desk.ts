import { randomBytes } from "node:crypto";
import { londonDay } from "../google/calendar.js";
import { readAnswer, tidyWork, type AnyWork } from "./shapes.js";
import type { AskClaude, EmailAnswers, EmailFailure, EmailWork, EmailWorkKind } from "./types.js";

export const emailLanes = ["quick", "slow"] as const;
export type EmailLane = (typeof emailLanes)[number];
export const laneOf: Readonly<Record<EmailWorkKind, EmailLane>> = { search: "quick", answer: "quick", reply: "quick", pull: "quick", sort: "slow", detail: "slow" };

export const emailWaitMs = 60_000;
export const emailLongestWaitMs = 10 * 60_000;
export const emailWorkMs = 90_000;
export const emailSeenMs = 45_000;
export const mostWaiting = 40;
export const keptForQuick = 10;
export const quickADay = 100;
export const slowADay = { sort: 1_900, detail: 400 } as const;
export const jarvisFailures = ["claude-failed", "bad-answer", "too-slow", "guest", "locked"] as const;
export type JarvisFailure = (typeof jarvisFailures)[number];
export type DeskShut = "guest" | "locked";
export type SlowCaps = { sort: number; detail: number };
export type Asked = { answer: EmailAnswers[EmailWorkKind]; costEstimateUsd: number | null } | { failed: EmailFailure; costEstimateUsd: number | null };
export type Ended = "done" | "bad answer" | "unknown";
export type EmailDeskSettings = { now?: () => number; guest?: () => boolean; locked?: () => boolean; caps?: () => SlowCaps };

type Work = { id: string | null; lane: EmailLane; asked: AnyWork; count: number; at: number; end: (asked: Asked) => void };

export type EmailDesk = {
  ask: AskClaude;
  jarvis(at: number): boolean;
  clear(why: DeskShut): number;
  shut(): DeskShut | null;
  polled(at: number): void;
  take(lane: EmailLane, at: number): EmailWork | null;
  waitForWork(lane: EmailLane, ms: number, signal: AbortSignal): Promise<void>;
  answer(id: string, answer: unknown, costEstimateUsd: number | null, at: number): Ended;
  fail(id: string, why: JarvisFailure, costEstimateUsd: number | null, at: number): Ended;
  waiting(): number;
  sweep(at: number): void;
};

export function mailIn(work: AnyWork): number {
  return work.kind === "search" ? 0 : Array.isArray(work.mail) ? work.mail.length : 1;
}

export function createEmailDesk(settings: EmailDeskSettings = {}): EmailDesk {
  const now = settings.now ?? (() => Date.now());
  const works = new Set<Work>();
  const waiters: Record<EmailLane, Set<() => void>> = { quick: new Set(), slow: new Set() };
  let today = { day: "", quick: 0, sort: 0, detail: 0 };
  let seen = Number.NEGATIVE_INFINITY;

  const shut = (): DeskShut | null => (settings.locked?.() === true ? "locked" : settings.guest?.() === true ? "guest" : null);
  const countOf = (work: AnyWork) => (work.kind === "sort" || work.kind === "detail" ? work.kind : "quick");

  function end(work: Work, asked: Asked): void {
    works.delete(work);
    if (work.id === null && londonDay(new Date(work.at)) === today.day) today[countOf(work.asked)] -= work.count;
    work.end(asked);
  }

  function clear(why: DeskShut): number {
    const all = [...works];
    for (const work of all) end(work, { failed: why, costEstimateUsd: null });
    return all.length;
  }

  function sweep(at: number): void {
    const why = shut();
    if (why !== null) return void clear(why);
    for (const work of [...works]) {
      if (at < work.at) work.at = at;
      const age = at - work.at;
      if (work.id !== null) {
        if (age >= emailWorkMs) end(work, { failed: "too-slow", costEstimateUsd: null });
      } else if (at - Math.max(seen, work.at) >= emailWaitMs) end(work, { failed: "no-jarvis", costEstimateUsd: null });
      else if (age >= (work.lane === "quick" ? emailWaitMs : emailLongestWaitMs)) end(work, { failed: "too-slow", costEstimateUsd: null });
    }
  }

  function taken(id: string, at: number): Work | undefined {
    sweep(at);
    return [...works].find((work) => work.id === id);
  }

  const ask = (given: AnyWork, signal: AbortSignal): Promise<Asked> =>
    new Promise((resolve) => {
      const refused = (failed: EmailFailure) => resolve({ failed, costEstimateUsd: null });
      const at = now();
      sweep(at);
      const why = shut();
      if (why !== null) return refused(why);
      if (signal.aborted) return refused("too-slow");
      const day = londonDay(new Date(at));
      const asked = tidyWork(given, day);
      if (asked === null) return refused("bad-answer");
      if (today.day !== day) today = { day, quick: 0, sort: 0, detail: 0 };
      const which = countOf(asked);
      const lane = laneOf[asked.kind];
      const count = which === "quick" ? 1 : mailIn(asked);
      const most = which === "quick" ? quickADay : (settings.caps?.() ?? slowADay)[which];
      if (today[which] + count > most) return refused("day");
      if (waiting() >= (lane === "quick" ? mostWaiting : mostWaiting - keptForQuick)) return refused("too-slow");
      today[which] += count;
      const gaveUp = () => end(work, { failed: "too-slow", costEstimateUsd: null });
      const work: Work = {
        id: null,
        lane,
        asked,
        count,
        at,
        end(ended) {
          signal.removeEventListener("abort", gaveUp);
          resolve(ended);
        },
      };
      signal.addEventListener("abort", gaveUp, { once: true });
      works.add(work);
      for (const wake of [...waiters[lane]]) wake();
    });

  const waiting = () => [...works].filter((work) => work.id === null).length;

  return {
    ask: ask as AskClaude,
    jarvis: (at) => at - seen < emailSeenMs,
    clear,
    shut,
    polled(at) {
      seen = at;
    },
    take(lane, at) {
      seen = at;
      sweep(at);
      const work = [...works].find((one) => one.lane === lane && one.id === null);
      if (work === undefined) return null;
      const id = randomBytes(8).toString("hex");
      work.id = id;
      work.at = at;
      return { work: id, ...work.asked };
    },
    waitForWork(lane, ms, signal) {
      return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const done = () => {
          clearTimeout(timer);
          waiters[lane].delete(done);
          signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters[lane].add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
    answer(id, answer, costEstimateUsd, at) {
      const work = taken(id, at);
      if (work === undefined) return "unknown";
      const read = readAnswer(work.asked.kind, answer, work.asked);
      end(work, read === null ? { failed: "bad-answer", costEstimateUsd } : { answer: read, costEstimateUsd });
      return read === null ? "bad answer" : "done";
    },
    fail(id, why, costEstimateUsd, at) {
      const work = taken(id, at);
      if (work === undefined) return "unknown";
      end(work, { failed: why, costEstimateUsd });
      return "done";
    },
    waiting,
    sweep,
  };
}
