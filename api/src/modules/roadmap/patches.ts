import { constants } from "node:fs";
import { mkdir, open, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { tidyText } from "../network/network.js";
import { londonNow } from "../trains/alerts.js";

export const patchesDir = "/data/patches";
export const patchesCaps = { tail: 64 * 1024, small: 16 * 1024, waiting: 20, inShown: 8, asked: 30, askedWords: 140, subjects: 40 } as const;
export const waitingWhys = ["ready", "builds on", "needs another", "clashes", "fails a test", "damaged", "part in"] as const;
export const runResults = ["ok", "jarvis", "put back", "rebuild failed", "tests failed", "download failed", "bad setting", "adds an ignored file", "nothing fitted"] as const;

export type WaitingWhy = (typeof waitingWhys)[number];
export type RunResult = (typeof runResults)[number];
export type WaitingBatch = { name: string; patches: number; why: WaitingWhy };
export type BatchIn = { name: string | null; others: number; first: number; last: number; at: string };
export type Asked = { on: string; words: string };
export type PatchesView = { seenAt: string | null; next: number | null; waiting: WaitingBatch[]; went: BatchIn[]; trouble: { result: RunResult; at: string } | null; asked: Asked[] };
export type AskedResult = { added: true; asked: Asked } | { added: false; why: "already" | "full" };
export type Subjects = Readonly<Record<string, string[]>>;
export type Patches = { view(): Promise<PatchesView>; subjects?(): Promise<Subjects>; ask(words: string, now: Date): Promise<AskedResult>; unask(): Promise<Asked | null> };

const namePattern = /^[a-z0-9][a-z0-9-]{0,59}$/;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const tipPattern = /^[0-9a-f]{40}$/;
const subjectPattern = /^[ -~]{3,300}$/;
const askedLine = /^(\d{4}-\d\d-\d\d) (.+)$/;

export const noPatches: PatchesView = { seenAt: null, next: null, waiting: [], went: [], trouble: null, asked: [] };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value < 1_000_000;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function readWaiting(text: string): Pick<PatchesView, "seenAt" | "next" | "waiting"> {
  const value = parsed(text);
  if (!isObject(value) || typeof value.at !== "string" || !atPattern.test(value.at) || !Array.isArray(value.waiting)) return { seenAt: null, next: null, waiting: [] };
  const waiting = value.waiting.slice(0, patchesCaps.waiting).flatMap((one): WaitingBatch[] => (isObject(one) && typeof one.name === "string" && namePattern.test(one.name) && isNumber(one.patches) && (waitingWhys as readonly unknown[]).includes(one.why) ? [{ name: one.name, patches: one.patches, why: one.why as WaitingWhy }] : []));
  return { seenAt: value.at, next: isNumber(value.next) ? value.next : null, waiting };
}

export function readSubjects(text: string): Subjects {
  const found = new Map<string, string[]>();
  for (const line of text.split("\n")) {
    const at = line.indexOf("\t");
    const name = line.slice(0, Math.max(0, at));
    const subject = line.slice(at + 1);
    if (!namePattern.test(name) || !subjectPattern.test(subject)) continue;
    const list = found.get(name) ?? [];
    if (list.length < patchesCaps.subjects) found.set(name, [...list, subject]);
  }
  return Object.fromEntries(found);
}

const othersIn = (names: Map<number, string>, first: number, last: number) => [...names.keys()].filter((number) => number > first && number <= last).length;

export function readRuns(log: string, numbers: string): Pick<PatchesView, "went" | "trouble"> {
  const names = new Map<number, string>();
  for (const line of numbers.split("\n")) {
    const [name, kind, number] = line.split("\t");
    if (kind === "batch" && namePattern.test(name) && /^\d{1,6}$/.test(number ?? "")) names.set(Number(number), name);
  }
  const undone = new Set<string>();
  let went: (BatchIn & { tip: string })[] = [];
  let trouble: PatchesView["trouble"] = null;
  for (const line of log.split("\n")) {
    const one = parsed(line);
    if (!isObject(one) || typeof one.at !== "string" || !atPattern.test(one.at) || !(runResults as readonly unknown[]).includes(one.result)) continue;
    const result = one.result as RunResult;
    if (one.did === "undo" && result === "ok" && typeof one.tip === "string") undone.add(one.tip);
    if (one.did !== "apply") continue;
    trouble = result === "ok" || result === "jarvis" ? null : { result, at: one.at };
    if (trouble === null && isNumber(one.first) && isNumber(one.last) && typeof one.tip === "string" && tipPattern.test(one.tip)) went.push({ name: names.get(one.first) ?? null, others: othersIn(names, one.first, one.last), first: one.first, last: one.last, at: one.at, tip: one.tip });
  }
  went = went.filter((one) => !undone.has(one.tip));
  return { went: went.slice(-patchesCaps.inShown).reverse().map(({ name, others, first, last, at }) => ({ name, others, first, last, at })), trouble };
}

export function readAsked(text: string): Asked[] {
  return text.split("\n").flatMap((line): Asked[] => {
    const match = askedLine.exec(line);
    const words = match === null ? "" : tidyText(match[2], patchesCaps.askedWords);
    return match === null || words === "" ? [] : [{ on: match[1], words }];
  }).slice(-patchesCaps.asked);
}

export function askedWords(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 1000) return null;
  const words = tidyText(value, value.length);
  return words === "" || words.length > patchesCaps.askedWords ? null : words;
}

async function tailOf(path: string, most: number): Promise<string> {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch {
    return "";
  }
  try {
    const facts = await handle.stat();
    if (!facts.isFile()) return "";
    const from = Math.max(0, facts.size - most);
    const buffer = Buffer.alloc(Math.min(facts.size, most));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, from);
    const text = new TextDecoder().decode(buffer.subarray(0, bytesRead));
    return from === 0 ? text : text.slice(text.indexOf("\n") + 1);
  } catch {
    return "";
  } finally {
    await handle.close();
  }
}

export function createPatches(options: { dir?: string; save?: (path: string, text: string) => Promise<void> } = {}): Patches {
  const dir = options.dir ?? patchesDir;
  const file = join(dir, "asked.txt");
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o755 });
      await saveAtomically(path, text);
    });
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const going = queue.then(work, work);
    queue = going.catch(() => undefined);
    return going;
  };
  const asked = async (): Promise<Asked[]> => {
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    return readAsked(text.slice(0, patchesCaps.small));
  };
  const write = (list: readonly Asked[]) => save(file, list.map((one) => `${one.on} ${one.words}\n`).join(""));
  return {
    async view() {
      const [waiting, log, numbers, wanted] = await Promise.all([tailOf(join(dir, "waiting.json"), patchesCaps.small), tailOf(join(dir, "log.jsonl"), patchesCaps.tail), tailOf(join(dir, "numbers.tsv"), patchesCaps.tail), asked().catch(() => [])]);
      return { ...readWaiting(waiting), ...readRuns(log, numbers), asked: wanted };
    },
    subjects: async () => readSubjects(await tailOf(join(dir, "subjects.tsv"), patchesCaps.tail)),
    ask: (words, now) =>
      inTurn(async () => {
        const list = await asked();
        if (list.some((one) => one.words.toLowerCase() === words.toLowerCase())) return { added: false, why: "already" };
        if (list.length >= patchesCaps.asked) return { added: false, why: "full" };
        const one = { on: londonNow(now).day, words };
        await write([...list, one]);
        return { added: true, asked: one };
      }),
    unask: () =>
      inTurn(async () => {
        const list = await asked();
        const last = list.at(-1);
        if (last === undefined) return null;
        await write(list.slice(0, -1));
        return last;
      }),
  };
}
