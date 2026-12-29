import { randomBytes } from "node:crypto";
import { londonDayOf } from "../rtt/clock.js";
import { readDesign, withValues, type DesignDraft } from "./scad.js";
import type { Rendered } from "./render.js";

export const designWaitMs = 90_000;
export const designWorkMs = 240_000;
export const failureKeptMs = 10 * 60_000;
export const jarvisSeenMs = 45_000;
export const defaultDesignsADay = 20;
export const mostDesignsADay = 200;
export const workIdPattern = /^[0-9a-f]{16}$/;
export const jarvisFailures = ["claude-failed", "bad-answer", "too-slow", "guest", "locked"] as const;
export const failureWords = [...jarvisFailures, "no-jarvis"] as const;

export type DesignFailure = (typeof failureWords)[number];
export type RemixCredit = { id: string; title: string; author: string | null; licence: string; source: string | null };
export type WorkKind = "new" | "change";
export type OpenDesign = { design: DesignDraft; request: string; remix: RemixCredit | null; stl: Buffer | null; triangles: number; error: string | null; rendering: boolean; saved: string | null; changed: boolean; rev: number };
export type TakenWork = { id: string; kind: WorkKind; request: string; design: DesignDraft | null; remix: RemixCredit | null };
export type Asked = { work: string } | { refused: "busy" | "day" | "nothing open" };
export type Answered = { changed: "done"; show: boolean } | { changed: "bad answer"; why: string } | { changed: "unknown" } | { changed: "wrong state" };
export type DeskView = { jarvis: boolean; today: number; most: number; work: { id: string; kind: WorkKind; state: "waiting" | "working"; request: string } | null; failed: { why: DesignFailure; says: string } | null; open: OpenDesign | null };

export const failureSays: Readonly<Record<DesignFailure, string>> = {
  "no-jarvis": "Jarvis isn't running, so nobody could ask Claude. Start him and ask again",
  "claude-failed": "Claude couldn't be reached for the design. Try again shortly",
  "bad-answer": "Claude's answer wasn't a design the hub could use. Ask again, perhaps with other words",
  "too-slow": "The design took too long, so it was stopped. Try again, or ask for something simpler",
  guest: "The hub went into guest mode, so the request was dropped unsent",
  locked: "The hub was locked down, so the request was dropped unsent",
};

type Base = { line: number; request: string; saved: string | null };
type Work = { id: string; kind: WorkKind; request: string; remix: RemixCredit | null; show: boolean; at: number; state: "waiting" | "taken"; base: Base | null };

export type DesignDesk = {
  ask(asked: { kind: WorkKind; request: string; remix?: RemixCredit | null; show?: boolean }, at: number): Asked;
  take(at: number): TakenWork | null;
  polled(at: number): void;
  drop(why: "guest" | "locked", at: number): boolean;
  answer(id: string, answer: unknown, at: number): Answered;
  fail(id: string, why: DesignFailure, at: number): "done" | "unknown" | "wrong state";
  open(design: DesignDraft, about: { request: string; remix: RemixCredit | null; saved?: string | null; changed?: boolean }): OpenDesign;
  setValues(values: unknown): OpenDesign | null;
  rendering(rev: number): void;
  rendered(rev: number, made: Rendered): boolean;
  saved(rev: number, id: string): void;
  current(): OpenDesign | null;
  close(): void;
  view(at: number): DeskView;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  sweep(at: number): void;
  forget(): void;
};

export function createDesignDesk(options: { most?: number } = {}): DesignDesk {
  const most = options.most ?? defaultDesignsADay;
  let work: Work | null = null;
  let failed: { why: DesignFailure; says: string; at: number } | null = null;
  let open: OpenDesign | null = null;
  let day = { date: "", count: 0 };
  let seen = Number.NEGATIVE_INFINITY;
  let rev = 0;
  let line = 0;
  let lines = 0;
  const waiters = new Set<() => void>();

  function end(why: DesignFailure, at: number, says = failureSays[why]): void {
    work = null;
    failed = { why, says, at };
  }

  function sweep(at: number): void {
    if (failed !== null && (at - failed.at >= failureKeptMs || at < failed.at)) failed = null;
    if (work === null) return;
    const age = at - work.at;
    if (age < 0) work = null;
    else if (work.state === "waiting" && age >= designWaitMs) end("no-jarvis", at);
    else if (work.state === "taken" && age >= designWorkMs) end("too-slow", at);
  }

  return {
    ask(asked, at) {
      sweep(at);
      if (work !== null) return { refused: "busy" };
      if (asked.kind === "change" && open === null) return { refused: "nothing open" };
      if (day.date !== londonDayOf(at)) day = { date: londonDayOf(at), count: 0 };
      if (day.count >= most) return { refused: "day" };
      day.count += 1;
      failed = null;
      work = { id: randomBytes(8).toString("hex"), kind: asked.kind, request: asked.request, remix: asked.kind === "change" ? (open?.remix ?? null) : (asked.remix ?? null), show: asked.show === true, at, state: "waiting", base: null };
      for (const wake of [...waiters]) wake();
      return { work: work.id };
    },
    take(at) {
      sweep(at);
      seen = at;
      if (work === null || work.state !== "waiting") return null;
      work.state = "taken";
      work.at = at;
      if (work.kind === "change" && open !== null) work.base = { line, request: open.request, saved: open.saved };
      return { id: work.id, kind: work.kind, request: work.request, design: work.kind === "change" ? (open?.design ?? null) : null, remix: work.remix };
    },
    polled(at) {
      seen = at;
    },
    drop(why, at) {
      sweep(at);
      if (work === null || work.state !== "waiting") return false;
      end(why, at);
      return true;
    },
    answer(id, answer, at) {
      sweep(at);
      if (work === null || work.id !== id) return { changed: "unknown" };
      if (work.state !== "taken") return { changed: "wrong state" };
      const read = readDesign(answer);
      if ("refused" in read) {
        end("bad-answer", at, `Claude's answer wasn't a design the hub could use: ${read.refused}`);
        return { changed: "bad answer", why: read.refused };
      }
      const done = work;
      work = null;
      rev += 1;
      line = done.base?.line ?? ++lines;
      open = { design: read.design, request: done.base?.request ?? done.request, remix: done.remix, stl: null, triangles: 0, error: null, rendering: false, saved: done.base?.saved ?? null, changed: true, rev };
      return { changed: "done", show: done.show };
    },
    fail(id, why, at) {
      sweep(at);
      if (work === null || work.id !== id) return "unknown";
      if (work.state !== "taken") return "wrong state";
      end(why, at);
      return "done";
    },
    open(design, about) {
      rev += 1;
      lines += 1;
      line = lines;
      open = { design, request: about.request, remix: about.remix, stl: null, triangles: 0, error: null, rendering: false, saved: about.saved ?? null, changed: about.changed === true, rev };
      return open;
    },
    setValues(values) {
      if (open === null) return null;
      const next = withValues(open.design, values);
      if (next === null) return null;
      rev += 1;
      open = { ...open, design: next, changed: true, rev };
      return open;
    },
    rendering(at) {
      if (open !== null && open.rev === at) open = { ...open, rendering: true };
    },
    rendered(at, made) {
      if (open === null || open.rev !== at) return false;
      open = "stl" in made ? { ...open, stl: made.stl, triangles: made.triangles, error: null, rendering: false } : { ...open, stl: null, triangles: 0, error: made.says, rendering: false };
      return true;
    },
    saved(at, id) {
      if (open !== null && open.rev === at) open = { ...open, saved: id, changed: false };
      if (open !== null && open.rev === at && work?.base?.line === line) work.base.saved = id;
    },
    current: () => open,
    close() {
      open = null;
    },
    view(at) {
      sweep(at);
      return { jarvis: at - seen < jarvisSeenMs, today: day.date === londonDayOf(at) ? day.count : 0, most, work: work === null ? null : { id: work.id, kind: work.kind, state: work.state === "waiting" ? "waiting" : "working", request: work.request }, failed: failed === null ? null : { why: failed.why, says: failed.says }, open };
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
    forget() {
      work = null;
      failed = null;
      open = null;
    },
  };
}
