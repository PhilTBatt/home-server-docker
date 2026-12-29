import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { isGoogleAccountId, type GoogleAccountId } from "../google/settings.js";
import { removeWith } from "./leftovers.js";
import { emailKeyPattern, emailKinds, gmailIdPattern, keyOf, type EmailBox, type EmailKind, type LabelChange } from "./types.js";

export const undoFile = "/data/email/undo.json";
export const undoKeptDays = 30;
export const undoMost = 20_000;
export const undoSmallMost = 1_000;
export const undoIdsMost = 20_000;
export const undoIdsTotal = 100_000;
export const undoShown = 10;
export const undoBatch = 500;
export const undoIdPattern = /^[0-9a-f]{16}$/;
export const senderPattern = /^[0-9a-f]{16}$/;

export const undoWhats = ["stopped", "archived", "not-important", "done"] as const;
export const undoWas = ["open", "reminded"] as const;
export type UndoWhat = (typeof undoWhats)[number];
export type UndoWas = (typeof undoWas)[number];
export type UndoAbout = { sender: string | null; key?: string | null; kind?: EmailKind | null; was?: UndoWas | null };
export type UndoTaken = { account: GoogleAccountId; label: "INBOX"; ids: string[]; back: number };
export type UndoEntry = { id: string; what: UndoWhat; at: number; last: number; state: "begun" | "done"; sender: string | null; key: string | null; kind: EmailKind | null; was: UndoWas | null; taken: UndoTaken[] };
export type UndoShown = { id: string; what: UndoWhat; sender: string | null; first: string | null; count: number; at: string; until: string };
export type UndoListener = (entry: Readonly<UndoEntry>) => Promise<void> | void;
export type EmailLog = (facts: Record<string, string | number | boolean>, line: string) => void;

export class UndoNotSaved extends Error {}
export class UndoClosed extends Error {}

export type Undo = {
  begin(what: UndoWhat, about: UndoAbout): Promise<string>;
  archive(id: string, account: GoogleAccountId, ids: readonly string[], signal: AbortSignal): Promise<number>;
  room(id: string): number;
  open(id: string): boolean;
  latest(what: UndoWhat, sender: string): Promise<string | null>;
  list(): Promise<UndoShown[]>;
  run(id: string, signal: AbortSignal): Promise<{ count: number } | "none" | "failed">;
  when(what: UndoWhat, listener: UndoListener): void;
  renamed(senders: ReadonlyMap<string, string>): Promise<void>;
  damagedAt(): Promise<number | null>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  forget(): Promise<void>;
};

const keptMs = undoKeptDays * 86_400_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function statusIn(error: unknown): number | null {
  const status = isObject(error) || error instanceof Error ? (error as { status?: unknown }).status : null;
  return typeof status === "number" ? status : null;
}

export async function labelEach(box: Pick<EmailBox, "label">, account: GoogleAccountId, ids: readonly string[], change: LabelChange, signal: AbortSignal, did?: (id: string) => void): Promise<void> {
  try {
    await box.label(account, ids, change, signal);
  } catch (error) {
    if (ids.length < 2 || signal.aborted || (error as { retry?: unknown }).retry !== false || ![404, 502].includes(statusIn(error) ?? 0)) throw error;
    for (const id of ids) {
      try {
        await box.label(account, [id], change, signal);
      } catch (alone) {
        if (signal.aborted || statusIn(alone) !== 404) throw alone;
      }
      did?.(id);
    }
  }
}

function readTaken(value: unknown): UndoTaken | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "account,back,ids,label") return null;
  const { account, back, ids, label } = value;
  if (!isGoogleAccountId(account) || label !== "INBOX" || !Array.isArray(ids) || ids.length > undoIdsMost || !ids.every((id): id is string => typeof id === "string" && gmailIdPattern.test(id))) return null;
  return typeof back === "number" && Number.isInteger(back) && back >= 0 && back <= ids.length ? { account, label, ids, back } : null;
}

function readEntry(value: unknown): UndoEntry | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,id,key,kind,last,sender,state,taken,was,what") return null;
  const { id, at, last, state, sender, key } = value;
  const what = undoWhats.find((one) => one === value.what);
  const kind = value.kind === null ? null : emailKinds.find((one) => one === value.kind);
  const was = value.was === null ? null : undoWas.find((one) => one === value.was);
  if (typeof id !== "string" || !undoIdPattern.test(id) || what === undefined || kind === undefined || was === undefined || (state !== "begun" && state !== "done")) return null;
  if (typeof at !== "number" || !Number.isFinite(at) || typeof last !== "number" || !Number.isFinite(last)) return null;
  if ((sender !== null && (typeof sender !== "string" || !senderPattern.test(sender))) || (key !== null && (typeof key !== "string" || !emailKeyPattern.test(key)))) return null;
  const taken = Array.isArray(value.taken) && value.taken.length <= 2 ? value.taken.map(readTaken) : [null];
  return taken.includes(null) ? null : { id, what, at, last, state, sender, key, kind, was, taken: taken as UndoTaken[] };
}

export function readUndo(text: string): UndoEntry[] | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "done,v" || value.v !== 1 || !Array.isArray(value.done) || value.done.length > undoMost) return null;
  const entries = value.done.map(readEntry);
  return entries.includes(null) || new Set(entries.map((one) => one?.id)).size !== entries.length ? null : (entries as UndoEntry[]);
}

function idsIn(entry: UndoEntry): number {
  return entry.taken.reduce((sum, one) => sum + one.ids.length, 0);
}

export function stillKept(entries: readonly UndoEntry[], now: number): UndoEntry[] {
  let small = 0;
  return [...entries].sort((a, b) => b.last - a.last).filter((entry) => {
    if (entry.last + keptMs <= now) return false;
    if (entry.what === "archived" || entry.what === "stopped") return true;
    small += 1;
    return small <= undoSmallMost;
  });
}

export function createUndo(options: { box: Pick<EmailBox, "label">; file?: string; now?: () => number; log?: EmailLog; save?: (file: string, text: string) => Promise<void>; makeId?: () => string }): Undo {
  const file = options.file ?? undoFile;
  const now = options.now ?? (() => Date.now());
  const makeId = options.makeId ?? (() => randomBytes(8).toString("hex"));
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const listeners = new Map<UndoWhat, UndoListener>();
  const running = new Map<string, Promise<{ count: number } | "none" | "failed">>();
  const busy = new Map<string, Promise<unknown>>();
  let entries: UndoEntry[] = [];
  let damaged: number | null = null;
  let loading: Promise<void> | null = null;
  let writing: Promise<unknown> = Promise.resolve();
  let generation = 0;

  async function load(): Promise<void> {
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      options.log?.({ email: "undo unreadable" }, "the list of what can be undone in the email couldn't be read, so it's kept as .bad");
      damaged = now();
      await rename(file, `${file}.bad`).catch(() => undefined);
      return;
    }
    const read = readUndo(text);
    if (read === null) {
      options.log?.({ email: "undo damaged" }, "the list of what can be undone in the email was damaged, so it's kept as .bad");
      damaged = now();
      await rename(file, `${file}.bad`).catch(() => undefined);
    }
    entries = read ?? [];
  }

  const loaded = () => (loading ??= load());

  function write(): Promise<void> {
    const turn = writing.then(async () => {
      entries = stillKept(entries, now());
      try {
        await save(file, `${JSON.stringify({ v: 1, done: entries })}\n`);
      } catch {
        throw new UndoNotSaved("what can be undone couldn't be saved");
      }
    });
    writing = turn.catch(() => undefined);
    return turn;
  }

  const find = (id: string) => entries.find((one) => one.id === id);

  const roomIn = (entry: UndoEntry) => Math.max(0, Math.min(undoIdsMost - idsIn(entry), undoIdsTotal - entries.reduce((sum, one) => sum + idsIn(one), 0)));

  async function put(entry: UndoEntry, taken: UndoTaken, signal: AbortSignal): Promise<void> {
    while (taken.back < taken.ids.length) {
      const batch = taken.ids.slice(taken.back, taken.back + undoBatch);
      try {
        await labelEach(options.box, taken.account, batch, { add: ["INBOX"], remove: [] }, signal);
      } catch (error) {
        if (batch.length > 1 || signal.aborted || statusIn(error) !== 404) throw error;
      }
      taken.back += batch.length;
      entry.state = "begun";
      await write();
    }
  }

  async function undone(id: string, signal: AbortSignal): Promise<{ count: number } | "none" | "failed"> {
    await busy.get(id)?.catch(() => undefined);
    const entry = find(id);
    if (entry === undefined || entry.last + keptMs <= now()) return "none";
    const count = idsIn(entry);
    const began = generation;
    try {
      await listeners.get(entry.what)?.(entry);
      for (const taken of entry.taken) await put(entry, taken, signal);
      entries = entries.filter((one) => one !== entry);
      await write();
    } catch (error) {
      if (find(id) === undefined && began === generation) entries = [...entries, entry];
      options.log?.({ email: "undo stopped", back: entry.taken.reduce((sum, one) => sum + one.back, 0), count, status: statusIn(error) ?? 0 }, "an undo in the email stopped part way, and carries on when it's asked for again");
      return "failed";
    }
    options.log?.({ email: "undone", what: entry.what, count }, "something in the email was undone");
    return { count };
  }

  return {
    async begin(what, about) {
      await loaded();
      const at = now();
      const entry: UndoEntry = { id: makeId(), what, at, last: at, state: "done", sender: about.sender, key: about.key ?? null, kind: about.kind ?? null, was: about.was ?? null, taken: [] };
      if (stillKept(entries, at).length >= undoMost) throw new UndoNotSaved("there are too many things to undo already");
      entries = [...entries, entry];
      try {
        await write();
      } catch (error) {
        entries = entries.filter((one) => one !== entry);
        throw error;
      }
      return entry.id;
    },
    async archive(id, account, ids, signal) {
      await loaded();
      const before = busy.get(id) ?? Promise.resolve();
      const turn = before.catch(() => undefined).then(async () => {
        const entry = find(id);
        if (entry === undefined || running.has(id)) throw new UndoClosed("that's been undone");
        const held = entry.taken.find((one) => one.account === account) ?? { account, label: "INBOX" as const, ids: [], back: 0 };
        const known = new Set(held.ids);
        const asked = [...new Set(ids)].filter((one) => gmailIdPattern.test(one)).slice(0, undoBatch);
        const fresh = asked.filter((one) => !known.has(one)).slice(0, roomIn(entry));
        const taking = [...asked.filter((one) => known.has(one)), ...fresh];
        if (taking.length === 0) return 0;
        const was = { state: entry.state, last: entry.last };
        if (!entry.taken.includes(held)) entry.taken.push(held);
        const listed = [...held.ids];
        const backWas = held.back;
        const again = new Set(asked.filter((one) => known.has(one)));
        const stillBack = listed.slice(0, backWas).filter((one) => !again.has(one));
        held.ids = [...stillBack, ...listed.slice(backWas), ...listed.slice(0, backWas).filter((one) => again.has(one)), ...fresh];
        held.back = stillBack.length;
        entry.state = "begun";
        entry.last = now();
        const moved = new Set<string>();
        const takeBack = () => {
          if (moved.size > 0) {
            held.ids = held.ids.filter((one) => known.has(one) || moved.has(one));
            return;
          }
          held.ids = listed;
          held.back = backWas;
          entry.state = was.state;
          entry.last = was.last;
        };
        try {
          await write();
        } catch (error) {
          takeBack();
          throw error;
        }
        try {
          await labelEach(options.box, account, taking, { add: [], remove: ["INBOX"] }, signal, (one) => moved.add(one));
        } catch (error) {
          const status = statusIn(error);
          if (status !== null && [400, 401, 403, 409, 429].includes(status)) {
            takeBack();
            await write().catch(() => undefined);
          }
          throw error;
        }
        entry.state = "done";
        await write().catch(() => undefined);
        return taking.length;
      });
      busy.set(id, turn);
      try {
        return await turn;
      } finally {
        if (busy.get(id) === turn) busy.delete(id);
      }
    },
    open: (id) => find(id) !== undefined && !running.has(id),
    room(id) {
      const entry = find(id);
      return entry === undefined || running.has(id) ? 0 : roomIn(entry);
    },
    async latest(what, sender) {
      await loaded();
      return entries.filter((one) => one.what === what && one.sender === sender && one.last + keptMs > now() && !running.has(one.id)).sort((a, b) => b.last - a.last)[0]?.id ?? null;
    },
    async list() {
      await loaded();
      return stillKept(entries, now())
        .filter((one) => one.what !== "archived" || idsIn(one) > 0)
        .sort((a, b) => b.at - a.at)
        .map((one) => {
          const taken = one.taken.find(({ ids }) => ids.length > 0);
          return { id: one.id, what: one.what, sender: one.sender, first: one.key ?? (taken === undefined ? null : keyOf(taken.account, taken.ids[0])), count: idsIn(one), at: new Date(one.at).toISOString(), until: new Date(one.last + keptMs).toISOString() };
        });
    },
    async run(id, signal) {
      await loaded();
      const going = running.get(id);
      if (going !== undefined) return going;
      if (find(id) === undefined) return "none";
      const run = undone(id, signal).finally(() => running.delete(id));
      running.set(id, run);
      return run;
    },
    when(what, listener) {
      listeners.set(what, listener);
    },
    async renamed(senders) {
      await loaded();
      const theirs = entries.filter((one) => one.sender !== null && senders.has(one.sender));
      for (const one of theirs) one.sender = senders.get(one.sender ?? "") ?? one.sender;
      if (theirs.length > 0) await write().catch(() => undefined);
    },
    async damagedAt() {
      await loaded();
      return damaged;
    },
    async kept() {
      await loaded();
      const kept = stillKept(entries, now());
      return { items: kept.length, oldest: kept.length === 0 ? null : new Date(Math.min(...kept.map((one) => one.at))).toISOString() };
    },
    async forget() {
      await loaded();
      generation += 1;
      entries = [];
      await writing.catch(() => undefined);
      await removeWith(file);
    },
  };
}
