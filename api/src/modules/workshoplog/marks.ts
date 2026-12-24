import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { entryPattern, mostEntries, type Worked } from "./log.js";

export type MarksFile = { v: 1; worked: Record<string, Worked>; sent: Record<string, string> };
export type KnownIds = { notebook: ReadonlySet<string> | null; log: ReadonlySet<string> | null };
export type MarkedAs = "kept" | "damaged" | "not kept";
export type LogMarks = {
  load(): Promise<void>;
  damaged(): boolean;
  worked(notebookId: string): Worked | null;
  sentAt(logId: string): string | null;
  mark(notebookId: string, worked: Worked | null, known: KnownIds): Promise<MarkedAs>;
  sent(logId: string, at: string, known: KnownIds): Promise<MarkedAs>;
  forgetLog(): Promise<void>;
};

export const marksFileName = "workshop-log-marks.json";
const workedWords: readonly string[] = ["yes", "partly", "no"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pairs(value: unknown, right: (one: unknown) => boolean): [string, string][] | null {
  if (!isObject(value)) return null;
  const all = Object.entries(value);
  return all.length <= mostEntries && all.every(([id, one]) => entryPattern.test(id) && right(one)) ? (all as [string, string][]) : null;
}

export function readMarks(text: string): MarksFile | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "sent,v,worked" || value.v !== 1) return null;
  const worked = pairs(value.worked, (one) => typeof one === "string" && workedWords.includes(one));
  const sent = pairs(value.sent, (one) => typeof one === "string" && Number.isFinite(Date.parse(one)) && new Date(one).toISOString() === one);
  return worked === null || sent === null ? null : { v: 1, worked: Object.fromEntries(worked) as Record<string, Worked>, sent: Object.fromEntries(sent) };
}

export function createLogMarks(options: { dir: string; save?: (file: string, text: string) => Promise<void>; log?: (event: string) => void }): LogMarks {
  const file = join(options.dir, marksFileName);
  const save = options.save ?? saveAtomically;
  let kept: MarksFile = { v: 1, worked: {}, sent: {} };
  let loaded = false;
  let bad = false;
  let turn: Promise<unknown> = Promise.resolve();

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  }

  async function persist(next: MarksFile): Promise<MarkedAs> {
    try {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      await save(file, `${JSON.stringify(next)}\n`);
    } catch {
      options.log?.("marks not kept");
      return "not kept";
    }
    kept = next;
    return "kept";
  }

  async function read(): Promise<void> {
    let text: string | null = null;
    let wrong = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      wrong = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const found = text === null ? null : readMarks(text);
    wrong ||= text !== null && found === null;
    if (wrong && !bad) options.log?.("marks unreadable");
    bad = wrong;
    if (found !== null) kept = found;
    loaded = true;
  }

  function still<T>(marked: Record<string, T>, ids: ReadonlySet<string> | null): Record<string, T> {
    return ids === null ? marked : Object.fromEntries(Object.entries(marked).filter(([id]) => ids.has(id)));
  }

  function change(known: KnownIds, work: (now: MarksFile) => MarksFile): Promise<MarkedAs> {
    return inTurn(async () => {
      if (!loaded || bad) await read();
      if (bad) return "damaged";
      const next = work(kept);
      return persist({ v: 1, worked: still(next.worked, known.notebook), sent: still(next.sent, known.log) });
    });
  }

  return {
    load: () => inTurn(read),
    damaged: () => bad,
    worked: (id) => (Object.hasOwn(kept.worked, id) ? kept.worked[id] : null),
    sentAt: (id) => (Object.hasOwn(kept.sent, id) ? kept.sent[id] : null),
    mark: (id, worked, known) =>
      change(known, (now) => {
        const { [id]: _was, ...rest } = now.worked;
        return { ...now, worked: worked === null ? rest : { ...rest, [id]: worked } };
      }),
    sent: (id, at, known) => change(known, (now) => ({ ...now, sent: { ...now.sent, [id]: at } })),
    forgetLog: () =>
      inTurn(async () => {
        if ((await persist({ v: 1, worked: kept.worked, sent: {} })) !== "kept") throw new Error("what went to the brain couldn't be forgotten");
        bad = false;
        loaded = true;
      }),
  };
}
