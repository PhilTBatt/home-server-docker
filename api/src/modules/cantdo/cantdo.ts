import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { cutWhole } from "../../unseen.js";
import { saveAtomically } from "../auth/sessions.js";
import { tidyText } from "../network/network.js";
import { askedWords, patchesCaps } from "../roadmap/patches.js";
import { londonNow } from "../trains/alerts.js";

export const cantDoKinds = ["cant", "misheard", "failed"] as const;
export type CantDoKind = (typeof cantDoKinds)[number];
export type SentLine = { asked: string; kind: CantDoKind; times: number; last: string; said: string | null };
export type CantDoLine = SentLine & { built: string | null };
export type CantDoView = { sentAt: string | null; keptDays: number; most: number; lines: CantDoLine[] };
export type CantDoNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type CantDoCopy = {
  view(at: Date): Promise<CantDoView>;
  replace(lines: readonly SentLine[], at: Date): Promise<number>;
  mark(asked: string, at: Date): Promise<CantDoLine | null>;
  clear(): Promise<number>;
  kept(at: Date): Promise<{ items: number; oldest: string | null }>;
};

export const cantDoFile = "/data/cant-do.json";
export const cantDoMost = 30;
export const cantDoSentMost = 200;
export const cantDoTextMost = 300;
export const cantDoKeptDays = 30;
export const cantDoTimesMost = 100_000;
export const cantDoFileMostBytes = 128 * 1024;

const dayMs = 86_400_000;
const dayPattern = /^\d{4}-\d\d-\d\d$/;
const lineKeys = "asked,kind,last,said,times";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function instant(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function words(value: unknown): string | null {
  return typeof value === "string" && value.length <= cantDoTextMost * 4 ? tidyText(value, cantDoTextMost) : null;
}

export function keyOf(asked: string): string {
  return asked.toLowerCase();
}

export function readSentLine(value: unknown): SentLine | "empty" | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== lineKeys) return null;
  const asked = words(value.asked);
  const said = value.said === null ? null : words(value.said);
  const last = instant(value.last);
  const { kind, times } = value;
  if (asked === null || (value.said !== null && said === null) || last === null || !(cantDoKinds as readonly unknown[]).includes(kind)) return null;
  if (typeof times !== "number" || !Number.isSafeInteger(times) || times < 1 || times > cantDoTimesMost) return null;
  if (asked === "") return "empty";
  return { asked, kind: kind as CantDoKind, times, last, said: said === "" ? null : said };
}

export function readSent(body: unknown): SentLine[] | null {
  if (!isObject(body) || Object.keys(body).join(",") !== "lines" || !Array.isArray(body.lines) || body.lines.length > cantDoSentMost) return null;
  const lines: SentLine[] = [];
  for (const one of body.lines) {
    const line = readSentLine(one);
    if (line === null) return null;
    if (line === "empty" || lines.some((other) => keyOf(other.asked) === keyOf(line.asked))) continue;
    lines.push(line);
  }
  return lines.slice(0, cantDoMost);
}

export function readCantDoFile(text: string): { sentAt: string | null; lines: CantDoLine[] } | null {
  if (text.length > cantDoFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "lines,sentAt" || !Array.isArray(value.lines) || value.lines.length > cantDoMost) return null;
  const sentAt = value.sentAt === null ? null : instant(value.sentAt);
  if (value.sentAt !== null && sentAt === null) return null;
  const lines: CantDoLine[] = [];
  for (const one of value.lines) {
    if (!isObject(one) || !(one.built === null || (typeof one.built === "string" && dayPattern.test(one.built)))) return null;
    const { built, ...sent } = one;
    const line = readSentLine(sent);
    if (line === null || line === "empty" || lines.some((other) => keyOf(other.asked) === keyOf(line.asked))) return null;
    lines.push({ ...line, built: built as string | null });
  }
  return { sentAt, lines };
}

export function stillFresh(lines: readonly CantDoLine[], at: Date): CantDoLine[] {
  const since = at.getTime() - cantDoKeptDays * dayMs;
  return lines.filter((line) => Date.parse(line.last) >= since);
}

export function buildWordsOf(asked: string): string | null {
  const plain = tidyText(asked, cantDoTextMost * 2);
  if ([...plain].length <= patchesCaps.askedWords) return askedWords(plain);
  const cut = cutWhole(plain, patchesCaps.askedWords - 1);
  const atSpace = cut.replace(/\s+\S*$/, "");
  return askedWords(`${atSpace.length >= patchesCaps.askedWords / 2 ? atSpace : cut.trimEnd()}…`);
}

export function createCantDoCopy(options: { file?: string; note?: CantDoNote; save?: (file: string, text: string) => Promise<void>; forgetting?: () => boolean } = {}): CantDoCopy {
  const file = options.file ?? cantDoFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let held: { sentAt: string | null; lines: CantDoLine[] } | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const write = async (next: { sentAt: string | null; lines: CantDoLine[] }) => {
    await save(file, `${JSON.stringify(next)}\n`);
    held = next;
  };
  const wipe = async (): Promise<number> => {
    const gone = held?.lines.length ?? 0;
    await write({ sentAt: held?.sentAt ?? null, lines: [] });
    await rm(`${file}.bad`, { force: true }).catch(() => undefined);
    return gone;
  };
  const loaded = async (): Promise<{ sentAt: string | null; lines: CantDoLine[] }> => {
    if (held === null) {
      let text: string | null = null;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          options.note?.({ event: "unreadable" }, "the can't-do list's copy couldn't be read, so its file is kept as .bad and it starts empty");
          await rename(file, `${file}.bad`).catch(() => undefined);
        }
      }
      const read = text === null ? { sentAt: null, lines: [] } : readCantDoFile(text);
      if (read === null) {
        options.note?.({ event: "bad file" }, "the can't-do list's copy wasn't the right shape, so it's kept as .bad and it starts empty");
        await rename(file, `${file}.bad`).catch(() => undefined);
      }
      held = read ?? { sentAt: null, lines: [] };
    }
    if (options.forgetting?.() === true && held.lines.length > 0) {
      const gone = await wipe();
      options.note?.({ event: "forgotten", gone }, "the can't-do list's copy was cleared, since Jarvis is forgetting his");
    }
    return held;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    view(at) {
      return inTurn(async () => {
        const now = await loaded();
        return { sentAt: now.sentAt, keptDays: cantDoKeptDays, most: cantDoMost, lines: stillFresh(now.lines, at) };
      });
    },
    replace(lines, at) {
      return inTurn(async () => {
        const before = await loaded();
        const built = new Map(before.lines.filter((line) => line.built !== null).map((line) => [keyOf(line.asked), line.built]));
        const next = lines.slice(0, cantDoMost).map((line) => ({ ...line, built: built.get(keyOf(line.asked)) ?? null }));
        await write({ sentAt: at.toISOString(), lines: next });
        options.note?.({ event: "sent", lines: next.length, built: next.filter((line) => line.built !== null).length }, "Jarvis sent his can't-do list");
        return next.length;
      });
    },
    mark(asked, at) {
      return inTurn(async () => {
        const now = await loaded();
        const found = now.lines.find((line) => keyOf(line.asked) === keyOf(asked));
        if (found === undefined) return null;
        const marked = { ...found, built: found.built ?? londonNow(at).day };
        await write({ sentAt: now.sentAt, lines: now.lines.map((line) => (line === found ? marked : line)) });
        return marked;
      });
    },
    clear() {
      return inTurn(async () => {
        await loaded();
        const gone = await wipe();
        options.note?.({ event: "cleared", gone }, "the can't-do list's copy was cleared");
        return gone;
      });
    },
    kept(at) {
      return inTurn(async () => {
        const lines = stillFresh((await loaded()).lines, at);
        return { items: lines.length, oldest: lines.length === 0 ? null : (lines.map((line) => line.last).sort()[0] ?? null) };
      });
    },
  };
}
