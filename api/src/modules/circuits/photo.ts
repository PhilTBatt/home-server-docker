import { randomBytes } from "node:crypto";
import { londonDayOf } from "../rtt/clock.js";
import { columnsOf, isHole, type Circuit, type Part, type Wire } from "./model.js";

export const photoWaitMs = 90_000;
export const photoWorkMs = 150_000;
export const answerKeptMs = 10 * 60_000;
export const mostChecksADay = 20;
export const mostFindings = 20;
export const checkIdPattern = /^[0-9a-f]{16}$/;

export const sureWords = ["high", "medium", "low"] as const;
export const boardWords = ["seen", "partly", "not-seen"] as const;
export const findingKinds = ["missing-part", "extra-part", "wrong-hole", "wrong-way-round", "missing-wire", "extra-wire", "wrong-value", "cant-see"] as const;
export const jarvisFailures = ["claude-failed", "bad-answer", "too-slow", "guest", "locked"] as const;
export const failureWords = [...jarvisFailures, "no-jarvis"] as const;

export type Sure = (typeof sureWords)[number];
export type BoardSeen = (typeof boardWords)[number];
export type FindingKind = (typeof findingKinds)[number];
export type Failure = (typeof failureWords)[number];
export type Finding = { kind: FindingKind; part?: string; wire?: string; hole?: string; row?: string; sure: Sure };
export type PhotoAnswer = { sure: Sure; board: BoardSeen; findings: Finding[] };
export type Compared = { board: Circuit["board"]; parts: Part[]; wires: Wire[] };
export type PhotoView = { state: "waiting" } | { state: "answered"; answer: PhotoAnswer } | { state: "failed"; why: Failure };
export type Taken = { id: string; bytes: Buffer; width: number; height: number; circuit: Compared };
export type Added = { check: string } | { refused: "busy" | "day" };
export type Changed = "done" | "unknown" | "wrong state";

const fields: Record<FindingKind, { needs: readonly ("part" | "wire" | "hole" | "row")[]; may: readonly ("part" | "wire" | "hole" | "row")[] }> = {
  "missing-part": { needs: ["part"], may: [] },
  "extra-part": { needs: ["hole"], may: [] },
  "wrong-hole": { needs: ["part"], may: ["hole"] },
  "wrong-way-round": { needs: ["part"], may: [] },
  "missing-wire": { needs: ["wire"], may: [] },
  "extra-wire": { needs: ["hole"], may: [] },
  "wrong-value": { needs: ["part"], may: [] },
  "cant-see": { needs: ["row"], may: [] },
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(words: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (words as readonly string[]).includes(value);
}

export function isRow(board: Circuit["board"], value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (/^[a-j]$/.test(value) || ["tp", "tn", "bp", "bn"].includes(value)) return true;
  return /^[1-9][0-9]?$/.test(value) && Number(value) <= columnsOf(board);
}

export function comparedOf(circuit: Circuit): Compared {
  return { board: circuit.board, parts: circuit.parts.map((part) => ({ ...part, at: [...part.at] })), wires: circuit.wires.map((wire) => ({ ...wire })) };
}

function readFinding(value: unknown, circuit: Compared): Finding | null {
  if (!isObject(value) || !oneOf(findingKinds, value.kind) || !oneOf(sureWords, value.sure)) return null;
  const rule = fields[value.kind];
  const allowed = ["kind", "sure", ...rule.needs, ...rule.may];
  if (Object.keys(value).some((key) => !allowed.includes(key)) || rule.needs.some((key) => value[key] === undefined)) return null;
  const finding: Finding = { kind: value.kind, sure: value.sure };
  if (value.part !== undefined) {
    if (typeof value.part !== "string" || !circuit.parts.some((part) => part.id === value.part)) return null;
    finding.part = value.part;
  }
  if (value.wire !== undefined) {
    if (typeof value.wire !== "string" || !circuit.wires.some((wire) => wire.id === value.wire)) return null;
    finding.wire = value.wire;
  }
  if (value.hole !== undefined) {
    if (typeof value.hole !== "string" || !isHole(circuit.board, value.hole)) return null;
    finding.hole = value.hole;
  }
  if (value.row !== undefined) {
    if (!isRow(circuit.board, value.row)) return null;
    finding.row = value.row;
  }
  return finding;
}

export function readPhotoAnswer(value: unknown, circuit: Compared): PhotoAnswer | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "board,findings,sure") return null;
  if (!oneOf(sureWords, value.sure) || !oneOf(boardWords, value.board) || !Array.isArray(value.findings) || value.findings.length > mostFindings) return null;
  const findings: Finding[] = [];
  for (const one of value.findings as unknown[]) {
    const finding = readFinding(one, circuit);
    if (finding === null) return null;
    findings.push(finding);
  }
  return { sure: value.sure, board: value.board, findings };
}

type Entry = { id: string; bytes: Buffer | null; width: number; height: number; circuit: Compared; at: number; state: "waiting" | "taken" | "answered" | "failed"; answer: PhotoAnswer | null; why: Failure | null };

export type PhotoDesk = {
  add(photo: { bytes: Buffer; width: number; height: number }, circuit: Circuit, at: number): Added;
  take(at: number): Taken | null;
  drop(why: "guest" | "locked", at: number): boolean;
  answer(id: string, answer: unknown, at: number): Changed | "bad answer";
  fail(id: string, why: Failure, at: number): Changed;
  view(id: string, at: number): PhotoView | null;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  sweep(at: number): void;
  held(): { checks: number; bytes: number; today: number };
};

export function createPhotoDesk(): PhotoDesk {
  let entry: Entry | null = null;
  let day = { date: "", count: 0 };
  const waiters = new Set<() => void>();

  function end(one: Entry, why: Failure, at: number): void {
    one.bytes = null;
    one.state = "failed";
    one.why = why;
    one.at = at;
  }

  function sweep(at: number): void {
    if (entry === null) return;
    const age = at - entry.at;
    if (age < 0) {
      entry.bytes = null;
      entry = null;
      return;
    }
    if (entry.state === "waiting" && age >= photoWaitMs) end(entry, "no-jarvis", at);
    else if (entry.state === "taken" && age >= photoWorkMs) end(entry, "too-slow", at);
    else if ((entry.state === "answered" || entry.state === "failed") && age >= answerKeptMs) entry = null;
  }

  return {
    add(photo, circuit, at) {
      sweep(at);
      if (entry !== null && (entry.state === "waiting" || entry.state === "taken")) return { refused: "busy" };
      if (day.date !== londonDayOf(at)) day = { date: londonDayOf(at), count: 0 };
      if (day.count >= mostChecksADay) return { refused: "day" };
      day.count += 1;
      entry = { id: randomBytes(8).toString("hex"), bytes: photo.bytes, width: photo.width, height: photo.height, circuit: comparedOf(circuit), at, state: "waiting", answer: null, why: null };
      for (const wake of [...waiters]) wake();
      return { check: entry.id };
    },
    take(at) {
      sweep(at);
      if (entry === null || entry.state !== "waiting" || entry.bytes === null) return null;
      const bytes = entry.bytes;
      entry.bytes = null;
      entry.state = "taken";
      entry.at = at;
      return { id: entry.id, bytes, width: entry.width, height: entry.height, circuit: entry.circuit };
    },
    drop(why, at) {
      sweep(at);
      if (entry === null || entry.state !== "waiting") return false;
      end(entry, why, at);
      return true;
    },
    answer(id, answer, at) {
      sweep(at);
      if (entry === null || entry.id !== id) return "unknown";
      if (entry.state !== "taken") return "wrong state";
      const read = readPhotoAnswer(answer, entry.circuit);
      if (read === null) {
        end(entry, "bad-answer", at);
        return "bad answer";
      }
      entry.state = "answered";
      entry.answer = read;
      entry.at = at;
      return "done";
    },
    fail(id, why, at) {
      sweep(at);
      if (entry === null || entry.id !== id) return "unknown";
      if (entry.state !== "taken") return "wrong state";
      end(entry, why, at);
      return "done";
    },
    view(id, at) {
      sweep(at);
      if (entry === null || entry.id !== id) return null;
      if (entry.state === "answered" && entry.answer !== null) {
        const answer = entry.answer;
        entry = null;
        return { state: "answered", answer };
      }
      if (entry.state === "failed" && entry.why !== null) {
        const why = entry.why;
        entry = null;
        return { state: "failed", why };
      }
      return { state: "waiting" };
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
    held: () => ({ checks: entry === null ? 0 : 1, bytes: entry?.bytes?.length ?? 0, today: day.date === "" ? 0 : day.count }),
  };
}
