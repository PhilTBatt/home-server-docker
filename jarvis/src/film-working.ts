import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { constants, setPriority } from "node:os";
import { join } from "node:path";

export type Worked = { ok: false; problem: string } | { ok: true; seconds: number; moments: number; say: string[]; wrong: { moment: string; words: string }[]; notes: string[]; stills: { png: string; moments: string[] }[] };
export type Working = { ready(): Promise<boolean>; work(film: unknown, signal: AbortSignal): Promise<Worked | "busy" | "cut off">; pace(go: boolean): void; stop(): void };
export type WorkingLimits = { memoryMb: number; runMs: number; allMs: number; pausedMs: number; goMs: number; watchMs: number; answerBytes: number };

export const workingFolder = "/hub/dist";
export const workingFile = "film-apart.js";
export const workingHeapMb = 384;
export const workingLimits: Readonly<WorkingLimits> = { memoryMb: 700, runMs: 180_000, allMs: 20 * 60_000, pausedMs: 10 * 60_000, goMs: 5_000, watchMs: 100, answerBytes: 8 * 1024 * 1024 };
export const mostSaid = { problem: 2_000, line: 600, name: 300, lines: 400, stills: 40, pngBytes: 2 * 1024 * 1024, pngSide: 4_096, seconds: 1_000, moments: 40 } as const;

export const problems = {
  unread: "The checker's answer couldn't be read.",
  memory: "It took too much memory to work out: fewer parts, simpler outlines, fewer steps.",
  slow: "It took too long to work out: fewer parts, fewer runs, simpler outlines.",
  broke: "The checker stopped half way through this one: fewer parts, simpler outlines, fewer steps.",
  start: "The checker couldn't be started.",
} as const;

const breaks = /[\p{Cc}\p{Zl}\p{Zp}]+/gu;
const hidden = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]+/gu;

class Unread extends Error {}

const unread = (): never => {
  throw new Unread();
};

function exact(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return unread();
  const given = Object.keys(value);
  return given.length === keys.length && keys.every((key) => Object.hasOwn(value, key)) ? (value as Record<string, unknown>) : unread();
}

function text(value: unknown, limit: number, least = 1): string {
  if (typeof value !== "string") return unread();
  const clean = [...value.replace(breaks, " ").replace(hidden, "").replace(/\s+/gu, " ").trim()].slice(0, limit).join("");
  return clean.length < least ? unread() : clean;
}

function each<T>(value: unknown, read: (one: unknown) => T): T[] {
  return Array.isArray(value) ? value.slice(0, mostSaid.lines).map(read) : unread();
}

function amount(value: unknown, low: number, high: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= low && value <= high ? value : unread();
}

const pngStart = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const pngParts: readonly string[] = ["IHDR", "PLTE", "tRNS", "sRGB", "gAMA", "pHYs", "IDAT", "IEND"];

export function plainPng(bytes: Buffer): boolean {
  if (bytes.length > mostSaid.pngBytes || !bytes.subarray(0, 8).equals(pngStart)) return false;
  let at = 8;
  let drawn = false;
  while (at + 12 <= bytes.length) {
    const size = bytes.readUInt32BE(at);
    const kind = bytes.toString("latin1", at + 4, at + 8);
    const next = at + 12 + size;
    if (!pngParts.includes(kind) || next > bytes.length || (at === 8) !== (kind === "IHDR")) return false;
    if (kind === "IHDR") {
      if (size !== 13) return false;
      const sides = [bytes.readUInt32BE(at + 8), bytes.readUInt32BE(at + 12)];
      if (sides.some((side) => side < 1 || side > mostSaid.pngSide)) return false;
    }
    if (kind === "IDAT") drawn = true;
    if (kind === "IEND") return drawn && size === 0 && next === bytes.length;
    at = next;
  }
  return false;
}

function picture(value: unknown): string {
  if (typeof value !== "string" || value.length > Math.ceil(mostSaid.pngBytes / 3) * 4) return unread();
  const bytes = Buffer.from(value, "base64");
  return bytes.toString("base64") === value && plainPng(bytes) ? value : unread();
}

export function readWorked(bytes: Uint8Array): Worked {
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
    if (typeof value === "object" && value !== null && "ok" in value && value.ok === false) return { ok: false, problem: text(exact(value, ["ok", "problem"]).problem, mostSaid.problem) };
    const given = exact(value, ["ok", "seconds", "moments", "say", "wrong", "notes", "stills"]);
    if (given.ok !== true) return unread();
    const moments = amount(given.moments, 1, mostSaid.moments);
    if (!Number.isInteger(moments)) return unread();
    if (!Array.isArray(given.stills) || given.stills.length > mostSaid.stills) return unread();
    return {
      ok: true,
      seconds: amount(given.seconds, 0, mostSaid.seconds),
      moments,
      say: each(given.say, (one) => text(one, mostSaid.line)),
      wrong: each(given.wrong, (one) => {
        const said = exact(one, ["moment", "words"]);
        return { moment: text(said.moment, mostSaid.name, 0), words: text(said.words, mostSaid.line) };
      }),
      notes: each(given.notes, (one) => text(one, mostSaid.line)),
      stills: given.stills.map((one) => {
        const still = exact(one, ["png", "moments"]);
        if (!Array.isArray(still.moments) || still.moments.length > mostSaid.moments) return unread();
        return { png: picture(still.png), moments: still.moments.map((name) => text(name, mostSaid.name)) };
      }),
    };
  } catch {
    return { ok: false, problem: problems.unread };
  }
}

function quietly<T>(act: () => T): T | null {
  try {
    return act();
  } catch {
    return null;
  }
}

function lowest(pid: number): void {
  quietly(() => writeFileSync(`/proc/${pid}/oom_score_adj`, "1000"));
  for (const thread of quietly(() => readdirSync(`/proc/${pid}/task`)) ?? [String(pid)]) quietly(() => setPriority(Number(thread), constants.priority.PRIORITY_LOW));
}

export function usedMb(pid: number): number {
  const status = quietly(() => readFileSync(`/proc/${pid}/status`, "utf8")) ?? "";
  const kb = (name: string): number => Number(new RegExp(`^${name}:\\s+(\\d+) kB$`, "m").exec(status)?.[1] ?? 0);
  return Math.max(kb("VmHWM"), kb("VmRSS") + kb("VmSwap")) / 1024;
}

type Ending = "memory" | "slow" | "unread" | "cut off";

export function createWorking(options: { folder?: string; limits?: Partial<WorkingLimits>; now?: () => number } = {}): Working {
  const folder = options.folder ?? workingFolder;
  const limits = { ...workingLimits, ...options.limits };
  const now = options.now ?? (() => performance.now());
  let wentAt = Number.NEGATIVE_INFINITY;
  let current: { turn(): void; end(why: Ending): void } | null = null;

  const going = (): boolean => now() - wentAt < limits.goMs;

  function start(film: unknown, signal: AbortSignal): Promise<Worked | "cut off"> {
    const { promise, resolve } = Promise.withResolvers<Worked | "cut off">();
    const answer: Buffer[] = [];
    const began = now();
    let child: ChildProcess | null = null;
    let running = false;
    let turnedAt = began;
    let ran = 0;
    let bytes = 0;
    let looks = 0;
    let ending: Ending | null = null;
    let settled = false;

    const settle = (worked: Worked | "cut off"): void => {
      if (settled) return;
      settled = true;
      clearInterval(watch);
      clearTimeout(lapse);
      signal.removeEventListener("abort", aborted);
      process.removeListener("exit", kill);
      current = null;
      resolve(worked);
    };
    const kill = (): void => void child?.kill("SIGKILL");
    const end = (why: Ending): void => {
      if (ending !== null) return;
      ending = why;
      if (child === null) return settle("cut off");
      kill();
      child.stdin?.destroy();
      child.stdout?.destroy();
    };
    const aborted = (): void => end("cut off");

    function begin(): void {
      let made: ChildProcess;
      try {
        made = spawn(process.execPath, ["--permission", `--allow-fs-read=${folder}/`, `--max-old-space-size=${workingHeapMb}`, join(folder, workingFile)], { cwd: folder, env: {}, shell: false, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
      } catch {
        return settle({ ok: false, problem: problems.start });
      }
      child = made;
      if (made.pid !== undefined) lowest(made.pid);
      made.on("error", () => {
        if (made.pid === undefined) settle(ending === "cut off" ? "cut off" : { ok: false, problem: problems.start });
      });
      made.stdin?.on("error", () => undefined);
      made.stdout?.on("error", () => undefined);
      made.stdout?.on("data", (chunk: Buffer) => {
        if (ending !== null) return;
        bytes += chunk.length;
        if (bytes > limits.answerBytes) return end("unread");
        answer.push(chunk);
      });
      made.on("close", (code, killedBy) => {
        if (ending === "cut off") return settle("cut off");
        if (ending !== null) return settle({ ok: false, problem: problems[ending] });
        if (killedBy === "SIGINT" || killedBy === "SIGTERM" || killedBy === "SIGHUP") return settle("cut off");
        if (killedBy === "SIGABRT" || killedBy === "SIGKILL") return settle({ ok: false, problem: problems.memory });
        if (code !== 0) return settle({ ok: false, problem: problems.broke });
        settle(readWorked(Buffer.concat(answer)));
      });
      made.stdin?.end(JSON.stringify({ film }));
    }

    function turn(): void {
      if (ending !== null) return;
      const go = going();
      clearTimeout(lapse);
      if (go) lapse = setTimeout(turn, Math.max(1, wentAt + limits.goMs - now()));
      if (go === running) return;
      const at = now();
      if (running) ran += at - turnedAt;
      running = go;
      turnedAt = at;
      if (child === null) return begin();
      child.kill(go ? "SIGCONT" : "SIGSTOP");
    }

    function look(): void {
      turn();
      const at = now();
      if (at - began > limits.allMs || (!running && at - turnedAt > limits.pausedMs)) return end("cut off");
      if (!running || child?.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
      if (looks++ < 5) lowest(child.pid);
      if (ran + at - turnedAt > limits.runMs) return end("slow");
      if (usedMb(child.pid) > limits.memoryMb) end("memory");
    }

    let lapse: NodeJS.Timeout | undefined;
    const watch = setInterval(look, limits.watchMs);
    signal.addEventListener("abort", aborted, { once: true });
    process.on("exit", kill);
    current = { turn, end };
    turn();
    return promise;
  }

  return {
    ready: () => stat(join(folder, workingFile)).then((found) => found.isFile(), () => false),
    async work(film, signal) {
      if (current !== null) return "busy";
      return signal.aborted ? "cut off" : start(film, signal);
    },
    pace(go) {
      wentAt = go ? now() : Number.NEGATIVE_INFINITY;
      current?.turn();
    },
    stop() {
      current?.end("cut off");
    },
  };
}
