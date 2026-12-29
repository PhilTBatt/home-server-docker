import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { saveAtomically } from "../auth/sessions.js";
import type { Circuit } from "../circuits/model.js";
import { londonDayOf } from "../rtt/clock.js";
import { readLookAnswer, type LookedWith } from "./read.js";
import type { LookAnswer, LookFailure, LookFlat, LookPiece, LookPost, LookSince, StepNow } from "./types.js";

export const lookHeldMs = 90_000;
export const lookWorkMs = 90_000;
export const mostLooksADay = 60;
export const looksFile = "/data/bench-looks.json";

export type LookCount = { spend(at: number): boolean; today(at: number): number; most: number };
export type LookAsked = { ask: LookPost["ask"]; request: string | null; itself: boolean; guide: string | null; place: string | null; step: StepNow | null; flat: LookFlat | null; since: LookSince | null; piece: LookPiece | null };
export type LookIn = LookAsked & { circuit: Circuit | null; bytes: Buffer; width: number; height: number };
export type LookOut = { id: string; bytes: Buffer; width: number; height: number; asked: LookAsked; seen: LookedWith };
export type LookEnded = { id: string; asked: LookAsked; seen: LookedWith } & ({ answer: LookAnswer } | { why: LookFailure });
export type Looks = {
  add(look: LookIn, at: number): { id: string } | { refused: "busy" | "day" };
  take(at: number): LookOut | null;
  answer(id: string, answer: unknown, at: number): LookEnded | "unknown" | "wrong state";
  fail(id: string, why: LookFailure, at: number): LookEnded | "unknown" | "wrong state";
  late(at: number): LookEnded | null;
  drop(): void;
  busy(): boolean;
  held(): number;
};

type Entry = { id: string; bytes: Buffer | null; width: number; height: number; asked: LookAsked; seen: LookedWith; at: number; taken: boolean };

type Day = { date: string; count: number };

export function readLooksDay(text: string): Day {
  const [, date, count] = /^\{"date":"(\d{4}-\d{2}-\d{2})","count":(\d{1,4})\}\n?$/.exec(text) ?? [];
  return date === undefined ? { date: "", count: 0 } : { date, count: Number(count) };
}

function keptDay(file: string, note?: (line: string) => void): Day {
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { date: "", count: 0 };
  }
  const day = readLooksDay(text);
  if (day.date === "") note?.("how many closer looks went to Claude today couldn't be read, so the count starts again from nothing");
  return day;
}

export function createLookCount(most = mostLooksADay, file?: string, note?: (line: string) => void): LookCount {
  let day: Day = file === undefined ? { date: "", count: 0 } : keptDay(file, note);
  let saving: Promise<unknown> = Promise.resolve();
  return {
    most,
    today: (at) => (day.date === londonDayOf(at) ? day.count : 0),
    spend(at) {
      if (day.date !== londonDayOf(at)) day = { date: londonDayOf(at), count: 0 };
      if (day.count >= most) return false;
      day.count += 1;
      const text = `${JSON.stringify(day)}\n`;
      if (file !== undefined) saving = saving.then(() => saveAtomically(file, text)).catch(() => note?.("how many closer looks went to Claude today couldn't be saved, so a restart would start the count again"));
      return true;
    },
  };
}

export function createLooks(count: LookCount): Looks {
  let entry: Entry | null = null;

  function finish(one: Entry): { id: string; asked: LookAsked; seen: LookedWith } {
    one.bytes = null;
    entry = null;
    return { id: one.id, asked: one.asked, seen: one.seen };
  }

  function takenNow(id: string): Entry | "unknown" | "wrong state" {
    if (entry === null || entry.id !== id) return "unknown";
    return entry.taken ? entry : "wrong state";
  }

  return {
    add(look, at) {
      if (entry !== null) return { refused: "busy" };
      if (!count.spend(at)) return { refused: "day" };
      const { circuit, bytes, width, height, ...asked } = look;
      entry = { id: randomBytes(8).toString("hex"), bytes, width, height, asked, seen: { circuit, pieces: asked.piece?.pieces.map((piece) => piece.id) ?? [] }, at, taken: false };
      return { id: entry.id };
    },
    take(at) {
      if (entry === null || entry.taken || entry.bytes === null) return null;
      const bytes = entry.bytes;
      entry.bytes = null;
      entry.taken = true;
      entry.at = at;
      return { id: entry.id, bytes, width: entry.width, height: entry.height, asked: entry.asked, seen: entry.seen };
    },
    answer(id, answer) {
      const one = takenNow(id);
      if (typeof one === "string") return one;
      const read = readLookAnswer(answer, one.seen);
      return read === null ? { ...finish(one), why: "bad-answer" } : { ...finish(one), answer: read };
    },
    fail(id, why) {
      const one = takenNow(id);
      return typeof one === "string" ? one : { ...finish(one), why };
    },
    late(at) {
      if (entry === null) return null;
      const { taken } = entry;
      if (Math.abs(at - entry.at) < (taken ? lookWorkMs : lookHeldMs)) return null;
      return { ...finish(entry), why: taken ? "too-slow" : "no-jarvis" };
    },
    drop() {
      if (entry !== null) finish(entry);
    },
    busy: () => entry !== null,
    held: () => entry?.bytes?.length ?? 0,
  };
}
