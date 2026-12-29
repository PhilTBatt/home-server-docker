import { createHash, randomBytes } from "node:crypto";
import type { Caller } from "../../caller.js";
import { cutWhole, unseenCharacters } from "../../unseen.js";
import { limits } from "../circuits/model.js";
import { fromOwnPage } from "../settings/flip.js";
import { createSeries, keptMs, readingsOf, type TestReading } from "./printed.js";

export const codeMost = limits.codeChars;
export const pickMs = 45_000;
export const quietMs = 40_000;
export const awakeMs = 12_000;
export const linesMost = 400;
export const lineMost = 200;
export const batchMost = 2048;
export const errorMost = 600;
export const runPattern = /^[0-9a-f]{8}$/;
export const filePrefix = "code-";

export type RunState = "waiting" | "running" | "ended" | "crashed" | "stopped" | "cut" | "missed";
export type RunLine = { n: number; text: string };
export type RunView = { id: string; state: RunState; askedAt: string; endedAt: string | null; stopping: boolean; error: string | null; lines: RunLine[]; last: number; dropped: number };
export type Told = { run: string | null; state: "idle" | "running" | "ended" | "crashed" | "stopped" | "cut"; seq: number; text: string; dropped: number; error: string | null };
export type Offer = { id: string; size: number; sha256: string };
export type Answer = { run: Offer | null; stop: boolean };
export type TestReadings = { board: string | null; minutes: number; running: boolean; dropped: number; readings: TestReading[] };
export type Runs = {
  start(gadget: string, code: string, now: number): string;
  stop(now: number): "stopping" | "cleared" | "nothing";
  heard(gadget: string, told: Told, now: number, shut: boolean, wait?: boolean): Answer;
  file(gadget: string, name: string, now: number): { text: string; sha256: string } | null;
  view(after: number, now: number): RunView | null;
  heardAt(gadget: string): number | null;
  holder(): { gadget: string; live: boolean } | null;
  readings(now: number, minutes: number): TestReadings;
  forget(gadget: string): void;
  clear(): void;
};

type Kept = { id: string; gadget: string; code: string; sha256: string; size: number; state: RunState; askedAt: number; heardAt: number; endedAt: number | null; stop: boolean; seq: number; lines: RunLine[]; n: number; tail: string; dropped: number; error: string | null };

export function mayPutCode(who: { caller: Caller; headers: Readonly<Record<string, string | string[] | undefined>>; origins: readonly string[] }): boolean {
  return who.caller === "login" && fromOwnPage(who.headers, who.origins, true);
}

export function readCode(body: unknown): string | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const ask = body as Record<string, unknown>;
  if (Object.keys(ask).join(",") !== "code" || typeof ask.code !== "string") return null;
  const code = ask.code.replace(/\r\n?/g, "\n");
  if (code.trim() === "" || code.length > codeMost || code.includes("\u0000")) return null;
  return code;
}

export function readTold(body: unknown): Told | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const told = body as Record<string, unknown>;
  if (Object.keys(told).some((key) => !["run", "state", "seq", "text", "dropped", "error"].includes(key))) return null;
  if (told.run !== null && (typeof told.run !== "string" || !runPattern.test(told.run))) return null;
  if (typeof told.state !== "string" || !["idle", "running", "ended", "crashed", "stopped", "cut"].includes(told.state)) return null;
  if (typeof told.seq !== "number" || !Number.isSafeInteger(told.seq) || told.seq < 0 || typeof told.text !== "string" || told.text.length > batchMost) return null;
  const dropped = told.dropped === undefined ? 0 : told.dropped;
  if (typeof dropped !== "number" || !Number.isSafeInteger(dropped) || dropped < 0) return null;
  if (told.error !== undefined && told.error !== null && typeof told.error !== "string") return null;
  return { run: told.run as string | null, state: told.state as Told["state"], seq: told.seq, text: told.text, dropped: Math.min(dropped, 1_000_000), error: typeof told.error === "string" ? cleanError(told.error) : null };
}

export function cleanLine(text: string): string {
  return cutWhole(text.replace(/\t/g, "    ").replace(unseenCharacters, ""), lineMost);
}

export function cleanError(text: string): string {
  return text.split(/\r?\n/).map((line) => cleanLine(line)).filter((line) => line.trim() !== "").slice(-8).join("\n").slice(-errorMost);
}

export function createRuns(options: { newId?: () => string } = {}): Runs {
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const heardBy = new Map<string, number>();
  const series = createSeries();
  let run: Kept | null = null;
  let reset: string | null = null;
  let source: string | null = null;

  const tidy = (now: number) => {
    if (run !== null) {
      if (run.state === "waiting" && now - run.askedAt >= pickMs) end("missed", now);
      else if (run.state === "running" && now - run.heardAt >= quietMs) end(run.stop ? "stopped" : "cut", now);
      else if (run.endedAt !== null && now - run.endedAt >= keptMs) run = null;
    }
    series.drop(now);
    if (series.names() === 0) source = null;
  };
  const end = (state: RunState, now: number) => {
    if (run === null || run.endedAt !== null) return;
    if (run.tail !== "") take(`${run.tail}\n`, now);
    run.state = state;
    run.endedAt = now;
    run.code = "";
  };
  const take = (text: string, now: number) => {
    if (run === null) return;
    const pieces = `${run.tail}${text}`.split(/\r\n|\n|\r/);
    run.tail = cutWhole(pieces.pop() ?? "", lineMost * 2);
    for (const piece of pieces) {
      const line = cleanLine(piece);
      run.n += 1;
      run.lines.push({ n: run.n, text: line });
      for (const reading of readingsOf(line)) {
        series.add(reading, now);
        source = run.gadget;
      }
    }
    if (run.lines.length > linesMost) run.lines.splice(0, run.lines.length - linesMost);
  };

  return {
    start(gadget, code, now) {
      tidy(now);
      if (source !== null && source !== gadget) {
        series.clear();
        source = null;
      }
      const bytes = Buffer.from(code, "utf8");
      run = { id: newId(), gadget, code, sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length, state: "waiting", askedAt: now, heardAt: now, endedAt: null, stop: false, seq: 0, lines: [], n: 0, tail: "", dropped: 0, error: null };
      reset = null;
      return run.id;
    },
    stop(now) {
      tidy(now);
      if (run === null) return "nothing";
      if (run.state === "waiting") {
        end("stopped", now);
        return "cleared";
      }
      if (run.state === "running") {
        run.stop = true;
        return "stopping";
      }
      if (run.state === "missed") run.stop = true;
      reset = run.gadget;
      return "cleared";
    },
    heard(gadget, told, now, shut, wait = shut) {
      heardBy.set(gadget, now);
      tidy(now);
      const mine = run !== null && run.gadget === gadget ? run : null;
      if (told.state === "idle" || told.run === null) {
        if (mine !== null && mine.state === "running") end(mine.stop ? "stopped" : "cut", now);
        if (mine !== null && mine.state === "waiting" && !wait) return { run: { id: mine.id, size: mine.size, sha256: mine.sha256 }, stop: false };
        const clear = reset === gadget;
        if (clear) reset = null;
        return { run: null, stop: clear };
      }
      if (mine === null || mine.id !== told.run) return { run: null, stop: told.state === "running" };
      mine.heardAt = now;
      if (mine.endedAt === null || mine.state === "missed") {
        if (mine.state === "missed") {
          mine.endedAt = null;
          mine.state = "running";
        }
        if (told.seq > mine.seq) {
          mine.seq = told.seq;
          mine.dropped += told.dropped;
          if (told.text !== "") take(told.text, now);
        }
        if (told.state === "running") {
          if (mine.state === "waiting") mine.state = "running";
          if (shut) mine.stop = true;
          return { run: null, stop: mine.stop };
        }
        mine.error = told.state === "crashed" ? told.error : null;
        end(told.state === "cut" && mine.stop ? "stopped" : told.state, now);
        return { run: null, stop: false };
      }
      return { run: null, stop: told.state === "running" };
    },
    file(gadget, name, now) {
      tidy(now);
      if (run === null || run.gadget !== gadget || run.state !== "waiting" || name !== `${filePrefix}${run.id}`) return null;
      return { text: run.code, sha256: run.sha256 };
    },
    view(after, now) {
      tidy(now);
      if (run === null) return null;
      return { id: run.id, state: run.state, askedAt: new Date(run.askedAt).toISOString(), endedAt: run.endedAt === null ? null : new Date(run.endedAt).toISOString(), stopping: run.stop && run.endedAt === null, error: run.error, lines: run.lines.filter((line) => line.n > after), last: run.n, dropped: run.dropped };
    },
    heardAt: (gadget) => heardBy.get(gadget) ?? null,
    holder: () => (run === null ? null : { gadget: run.gadget, live: run.endedAt === null }),
    readings(now, minutes) {
      tidy(now);
      const theirs = run !== null && run.gadget === source ? run : null;
      const back = Math.min(minutes, keptMs / 60_000);
      return { board: source, minutes: back, running: theirs?.state === "running", dropped: theirs?.dropped ?? 0, readings: series.read(now, back) };
    },
    forget(gadget) {
      heardBy.delete(gadget);
      if (run !== null && run.gadget === gadget) run = null;
      if (source === gadget) {
        series.clear();
        source = null;
      }
    },
    clear() {
      if (run !== null && run.endedAt !== null) run = null;
      if (run !== null) {
        run.lines = [];
        run.tail = "";
      }
      series.clear();
      source = null;
    },
  };
}
