import { createHmac, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { googleAccountIds, type GoogleAccountId } from "../google/settings.js";
import { removeSaving, removeWith } from "./leftovers.js";
import { emailKeyPattern, emailKinds, emailVerdicts, gmailIdPattern, mostLine, type EmailKind, type Judged } from "./types.js";

export type Tell = "buzz" | "morning" | null;
export type KeptMail = Judged & { read: boolean; inbox: boolean; list: boolean; remindAt: number | null; tell: Tell };
export type SiftOf = "look" | "day";
export type SiftNext = "sort" | "full";
export type WaitingMail = { key: string; score: number; at: number; since: number; next: SiftNext; of: SiftOf; alone: boolean; deep: boolean; known: boolean; grave: boolean; tries: number; able: number };
export type SenderCount = { sender: string; total: number; unopened: number; blocks: [number, number][]; first: number; last: number; sample: string };
export type Lesson = { sender: string; kind: EmailKind; from: { key: string; list: boolean }[]; at: number };
export type LookState = "never" | "counting" | "counted" | "running" | "stopped" | "done" | "failed";
export type AccountThrough = { sent: number | null; group: number; scan: number | null; before: number | null; edge: string[]; lost: boolean };
export type SkippedWhy = "most" | "cost";
export type LookRecord = { state: LookState; why: string | null; counted: number | null; heads: number | null; costMostUsd: number | null; minutesAbout: number | null; done: number; total: number | null; asked: number; sorted: number; full: number; spentUsd: number; skipped: number; skippedWhy: SkippedWhy | null; startedAt: number | null; finishedAt: number | null; through: Record<GoogleAccountId, AccountThrough> };
export type DayCount = { day: string; sorted: number; strangers: number; full: number };
export type Behind = { to: string; ids: string[] };
export type Failing = { ms: number; at: number; told: boolean };
export type Missed = { from: number; until: number };
export type Stuck = { id: string; at: number };
export type EmailData = {
  judged: Map<string, KeptMail>;
  waiting: Map<string, WaitingMail>;
  senders: Map<string, SenderCount>;
  wrote: Map<string, number>;
  answered: Map<string, number>;
  lessons: Lesson[];
  opened: [string, number][];
  reminders: [string, string][];
  history: Record<GoogleAccountId, string | null>;
  behind: Record<GoogleAccountId, Behind | null>;
  sentSince: Record<GoogleAccountId, number | null>;
  readAt: Record<GoogleAccountId, number | null>;
  failing: Record<GoogleAccountId, Failing | null>;
  missed: Record<GoogleAccountId, Missed | null>;
  stuck: Record<GoogleAccountId, Stuck[]>;
  aside: Record<EmailFile, number | null>;
  look: LookRecord;
  day: DayCount;
  buzzedAt: number | null;
};
export const emailFiles = ["judged", "key", "undo", "stopped"] as const;
export type EmailFile = (typeof emailFiles)[number];
export type EmailStoreNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type EmailStore = {
  load(): Promise<EmailData>;
  data(): EmailData;
  senderOf(address: string, proved?: boolean): string;
  changed(): void;
  save(): Promise<void>;
  forget(): Promise<void>;
  close(): Promise<void>;
  files(): string[];
};

export const emailFolder = "/data/email";
export const judgedName = "judged.json";
export const judgedFile = join(emailFolder, judgedName);
export const senderKeyName = "key";
export const mostJudged = 4000;
export const mostWaiting = 3000;
export const mostSenders = 3000;
export const mostWrote = 3000;
export const mostAnswered = 3000;
export const mostLessons = 500;
export const mostBehind = 20_000;
export const mostStuck = 300;
export const mostLessonMail = 10;
export const mostOpened = 20;
export const mostReminders = 60;
export const emailKeptMs = 2 * 366 * 86_400_000;
export const saveEveryMs = 5_000;
export const blockMs = 15 * 86_400_000;
export const mostBlocks = 7;
export const emailFileMostBytes = 8 * 1024 * 1024;

const states = ["open", "done", "not-important", "reminded"] as const;
const lookStates = ["never", "counting", "counted", "running", "stopped", "done", "failed"] as const;
const senderPattern = /^[0-9a-f]{16}$/;
const keyFilePattern = /^[0-9a-f]{64}\n?$/;
const dayPattern = /^\d{4}-\d\d-\d\d$/;
const historyPattern = /^\d{1,20}$/;
const reminderPattern = /^[0-9a-f]{8}$/;
const mostWhy = 300;

const newThrough = (): AccountThrough => ({ sent: 0, group: 0, scan: 0, before: null, edge: [], lost: false });

export function newLook(): LookRecord {
  return { state: "never", why: null, counted: null, heads: null, costMostUsd: null, minutesAbout: null, done: 0, total: null, asked: 0, sorted: 0, full: 0, spentUsd: 0, skipped: 0, skippedWhy: null, startedAt: null, finishedAt: null, through: { a: newThrough(), b: newThrough() } };
}

export function newData(): EmailData {
  return { judged: new Map(), waiting: new Map(), senders: new Map(), wrote: new Map(), answered: new Map(), lessons: [], opened: [], reminders: [], history: { a: null, b: null }, behind: { a: null, b: null }, sentSince: { a: null, b: null }, readAt: { a: null, b: null }, failing: { a: null, b: null }, missed: { a: null, b: null }, stuck: { a: [], b: [] }, aside: { judged: null, key: null, undo: null, stopped: null }, look: newLook(), day: { day: "", sorted: 0, strangers: 0, full: 0 }, buzzedAt: null };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactly(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const orNull = <T>(value: unknown, is: (value: unknown) => value is T): value is T | null => value === null || is(value);
const amount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const words = (value: unknown): value is string => typeof value === "string" && value.length <= mostWhy;
const isKey = (value: unknown): value is string => typeof value === "string" && emailKeyPattern.test(value);
const isSender = (value: unknown): value is string => typeof value === "string" && senderPattern.test(value);
const isDay = (value: unknown): value is string => typeof value === "string" && dayPattern.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
const isKind = (value: unknown): value is EmailKind => (emailKinds as readonly unknown[]).includes(value);
const isHistory = (value: unknown): value is string => typeof value === "string" && historyPattern.test(value);

const mailKeys = ["key", "threadId", "at", "judgedAt", "by", "verdict", "kind", "line", "doBy", "waiting", "secret", "warn", "sender", "state", "read", "inbox", "list", "remindAt", "tell", "grave"] as const;
const waitingKeys = ["key", "score", "at", "since", "next", "of", "alone", "deep", "known", "grave", "tries", "able"] as const;
const senderKeys = ["sender", "total", "unopened", "blocks", "first", "last", "sample"] as const;
const lookKeys = ["state", "why", "counted", "heads", "costMostUsd", "minutesAbout", "done", "total", "asked", "sorted", "full", "spentUsd", "skipped", "skippedWhy", "startedAt", "finishedAt", "through"] as const;
const throughKeys = ["sent", "group", "scan", "before", "edge", "lost"] as const;
const fileKeys = ["v", "judged", "waiting", "senders", "wrote", "answered", "lessons", "opened", "reminders", "history", "behind", "sentSince", "readAt", "failing", "missed", "stuck", "aside", "look", "day", "buzzedAt"] as const;

export function readKeptMail(value: unknown): KeptMail | null {
  if (!exactly(value, mailKeys)) return null;
  if (!isKey(value.key) || typeof value.threadId !== "string" || !gmailIdPattern.test(value.threadId) || !count(value.at) || !count(value.judgedAt)) return null;
  if ((value.by !== "rules" && value.by !== "claude") || !(emailVerdicts as readonly unknown[]).includes(value.verdict) || !isKind(value.kind)) return null;
  if (value.line !== null && (typeof value.line !== "string" || [...value.line].length > mostLine)) return null;
  if (!orNull(value.doBy, isDay) || !orNull(value.warn, words) || !isSender(value.sender) || !(states as readonly unknown[]).includes(value.state) || !orNull(value.remindAt, count)) return null;
  for (const flag of [value.waiting, value.secret, value.read, value.inbox, value.list, value.grave]) if (typeof flag !== "boolean") return null;
  if (value.tell !== null && value.tell !== "buzz" && value.tell !== "morning") return null;
  return value as KeptMail;
}

function readWaiting(value: unknown): WaitingMail | null {
  if (!exactly(value, waitingKeys) || !isKey(value.key) || typeof value.score !== "number" || !Number.isFinite(value.score) || !count(value.at) || !count(value.since) || !count(value.tries) || !count(value.able)) return null;
  if ((value.next !== "sort" && value.next !== "full") || (value.of !== "look" && value.of !== "day") || typeof value.alone !== "boolean" || typeof value.deep !== "boolean" || typeof value.known !== "boolean" || typeof value.grave !== "boolean") return null;
  return value as WaitingMail;
}

function readSender(value: unknown): SenderCount | null {
  if (!exactly(value, senderKeys) || !isSender(value.sender) || !count(value.total) || !count(value.unopened) || value.unopened > value.total || !count(value.first) || !count(value.last) || !isKey(value.sample)) return null;
  if (!Array.isArray(value.blocks) || value.blocks.length > mostBlocks || !value.blocks.every((one) => Array.isArray(one) && one.length === 2 && count(one[0]) && count(one[1]))) return null;
  return value as SenderCount;
}

function readLesson(value: unknown): Lesson | null {
  if (!exactly(value, ["sender", "kind", "from", "at"]) || !isSender(value.sender) || !isKind(value.kind) || !count(value.at)) return null;
  if (!Array.isArray(value.from) || value.from.length < 1 || value.from.length > mostLessonMail || !value.from.every((one) => exactly(one, ["key", "list"]) && isKey(one.key) && typeof one.list === "boolean")) return null;
  return value as Lesson;
}

function readThrough(value: unknown): AccountThrough | null {
  if (!exactly(value, throughKeys) || !orNull(value.sent, count) || !count(value.group) || !orNull(value.scan, count) || !orNull(value.before, count) || typeof value.lost !== "boolean") return null;
  return Array.isArray(value.edge) && value.edge.length <= 100 && value.edge.every((one) => typeof one === "string" && gmailIdPattern.test(one)) ? (value as AccountThrough) : null;
}

function readLook(value: unknown): LookRecord | null {
  if (!exactly(value, lookKeys) || !(lookStates as readonly unknown[]).includes(value.state) || !orNull(value.why, words)) return null;
  for (const one of [value.counted, value.heads, value.minutesAbout, value.total, value.startedAt, value.finishedAt]) if (!orNull(one, count)) return null;
  for (const one of [value.done, value.asked, value.sorted, value.full, value.skipped]) if (!count(one)) return null;
  if (value.skippedWhy !== null && value.skippedWhy !== "most" && value.skippedWhy !== "cost") return null;
  if (!orNull(value.costMostUsd, amount) || !amount(value.spentUsd) || !exactly(value.through, googleAccountIds)) return null;
  return readThrough(value.through.a) !== null && readThrough(value.through.b) !== null ? (value as LookRecord) : null;
}

const isBehind = (value: unknown): value is Behind => exactly(value, ["to", "ids"]) && isHistory(value.to) && Array.isArray(value.ids) && value.ids.length <= mostBehind && value.ids.every((one) => typeof one === "string" && gmailIdPattern.test(one));
const isFailing = (value: unknown): value is Failing => exactly(value, ["ms", "at", "told"]) && count(value.ms) && count(value.at) && typeof value.told === "boolean";
const isStuck = (value: unknown): value is Stuck => exactly(value, ["id", "at"]) && typeof value.id === "string" && gmailIdPattern.test(value.id) && count(value.at);
const areStuck = (value: unknown): value is Stuck[] => Array.isArray(value) && value.length <= mostStuck && value.every(isStuck);
const isMissed = (value: unknown): value is Missed => exactly(value, ["from", "until"]) && count(value.from) && count(value.until);

function readEach<K extends string, T>(value: unknown, keys: readonly K[], is: (value: unknown) => value is T): Record<K, T | null> | null {
  return exactly(value, keys) && keys.every((key) => orNull(value[key], is)) ? (value as Record<K, T | null>) : null;
}

function readRows<T>(value: unknown, most: number, read: (one: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > most) return null;
  const rows: T[] = [];
  for (const one of value) {
    const row = read(one);
    if (row === null) return null;
    rows.push(row);
  }
  return rows;
}

const pairOf = (is: (value: unknown) => value is string) => (value: unknown): [string, number] | null => (Array.isArray(value) && value.length === 2 && is(value[0]) && count(value[1]) ? [value[0], value[1]] : null);

function readReminded(value: unknown): [string, string] | null {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === "string" && reminderPattern.test(value[0]) && isKey(value[1]) ? [value[0], value[1]] : null;
}

export function readEmailFile(text: string): EmailData | null {
  if (text.length > emailFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!exactly(value, fileKeys) || value.v !== 1) return null;
  const judged = readRows(value.judged, mostJudged, readKeptMail);
  const waiting = readRows(value.waiting, mostWaiting, readWaiting);
  const senders = readRows(value.senders, mostSenders, readSender);
  const wrote = readRows(value.wrote, mostWrote, pairOf(isSender));
  const answered = readRows(value.answered, mostAnswered, pairOf(isKey));
  const lessons = readRows(value.lessons, mostLessons, readLesson);
  const opened = readRows(value.opened, mostOpened, pairOf(isKey));
  const reminders = readRows(value.reminders, mostReminders, readReminded);
  const look = readLook(value.look);
  if (opened === null || reminders === null) return null;
  if (judged === null || waiting === null || senders === null || wrote === null || answered === null || lessons === null || look === null) return null;
  const history = readEach(value.history, googleAccountIds, isHistory);
  const behind = readEach(value.behind, googleAccountIds, isBehind);
  const sentSince = readEach(value.sentSince, googleAccountIds, count);
  const readAt = readEach(value.readAt, googleAccountIds, count);
  const failing = readEach(value.failing, googleAccountIds, isFailing);
  const missed = readEach(value.missed, googleAccountIds, isMissed);
  const aside = readEach(value.aside, emailFiles, count);
  if (!exactly(value.stuck, googleAccountIds) || !areStuck(value.stuck.a) || !areStuck(value.stuck.b)) return null;
  if (history === null || behind === null || sentSince === null || readAt === null || failing === null || missed === null || aside === null) return null;
  if (!exactly(value.day, ["day", "sorted", "strangers", "full"]) || (value.day.day !== "" && !isDay(value.day.day)) || !count(value.day.sorted) || !count(value.day.strangers) || !count(value.day.full) || !orNull(value.buzzedAt, count)) return null;
  return {
    judged: new Map(judged.map((one) => [one.key, one])),
    waiting: new Map(waiting.map((one) => [one.key, one])),
    senders: new Map(senders.map((one) => [one.sender, one])),
    wrote: new Map(wrote),
    answered: new Map(answered),
    lessons,
    opened,
    reminders,
    history,
    behind,
    sentSince,
    readAt,
    failing,
    missed,
    stuck: { a: value.stuck.a, b: value.stuck.b },
    aside,
    look,
    day: value.day as DayCount,
    buzzedAt: value.buzzedAt as number | null,
  };
}

export function emailFileText(data: EmailData): string {
  const { judged, waiting, senders, wrote, answered, ...rest } = data;
  return `${JSON.stringify({ v: 1, ...rest, judged: [...judged.values()], waiting: [...waiting.values()], senders: [...senders.values()], wrote: [...wrote], answered: [...answered] })}\n`;
}

function newestKept(map: Map<string, number>, most: number): void {
  if (map.size <= most) return;
  const kept = [...map].sort((a, b) => b[1] - a[1]).slice(0, most);
  map.clear();
  for (const [key, at] of kept) map.set(key, at);
}

const worthKeeping = (mail: KeptMail): number => (mail.verdict !== "matters" && mail.warn === null ? 0 : mail.state === "open" || mail.state === "reminded" ? 2 : 1);

export function tidyData(data: EmailData, now: number): void {
  for (const mail of data.judged.values()) if (mail.at < now - emailKeptMs) data.judged.delete(mail.key);
  if (data.judged.size > mostJudged) {
    const worth = (mail: KeptMail) => worthKeeping(mail) || (data.waiting.has(mail.key) ? 1 : 0);
    const going = [...data.judged.values()].sort((a, b) => worth(a) - worth(b) || a.at - b.at).slice(0, data.judged.size - mostJudged);
    for (const mail of going) data.judged.delete(mail.key);
  }
  if (data.waiting.size > mostWaiting) {
    const going = [...data.waiting.values()].sort((a, b) => Number(a.of === "day") - Number(b.of === "day") || a.score - b.score || a.at - b.at).slice(0, data.waiting.size - mostWaiting);
    for (const row of going) {
      data.waiting.delete(row.key);
      if (row.of !== "look" || row.next !== "sort") continue;
      data.look.skipped += 1;
      data.look.skippedWhy = "most";
    }
  }
  if (data.senders.size > mostSenders) {
    const going = [...data.senders.values()].sort((a, b) => a.total - b.total || a.last - b.last).slice(0, data.senders.size - mostSenders);
    for (const one of going) data.senders.delete(one.sender);
  }
  newestKept(data.wrote, mostWrote);
  newestKept(data.answered, mostAnswered);
  if (data.lessons.length > mostLessons) data.lessons = [...data.lessons].sort((a, b) => b.at - a.at).slice(0, mostLessons);
}

export function countSender(data: EmailData, sender: string, mail: { key: string; at: number; unopened: boolean }): SenderCount {
  const block = Math.floor(mail.at / blockMs);
  const before = data.senders.get(sender);
  const blocks = new Map(before?.blocks ?? []);
  blocks.set(block, (blocks.get(block) ?? 0) + 1);
  const next: SenderCount = {
    sender,
    total: (before?.total ?? 0) + 1,
    unopened: (before?.unopened ?? 0) + (mail.unopened ? 1 : 0),
    blocks: [...blocks].sort((a, b) => b[0] - a[0]).slice(0, mostBlocks),
    first: Math.min(before?.first ?? mail.at, mail.at),
    last: Math.max(before?.last ?? mail.at, mail.at),
    sample: before === undefined || mail.at >= before.last ? mail.key : before.sample,
  };
  data.senders.set(sender, next);
  return next;
}

export function aMonthOf(one: SenderCount, now: number): number {
  const from = Math.floor(now / blockMs) - mostBlocks + 2;
  const recent = one.blocks.reduce((sum, [block, held]) => sum + (block >= from ? held : 0), 0);
  const days = Math.min(90, Math.max(30, (now - one.first) / 86_400_000));
  return Math.round((recent * 30) / days);
}

export function createEmailStore(options: { file?: string; now?: () => number; note?: EmailStoreNote; save?: (file: string, text: string) => Promise<void>; everyMs?: number } = {}): EmailStore {
  const file = options.file ?? judgedFile;
  const keyFile = join(dirname(file), senderKeyName);
  const now = options.now ?? (() => Date.now());
  const save = options.save ?? saveAtomically;
  const everyMs = options.everyMs ?? saveEveryMs;
  let data: EmailData | null = null;
  let senderKey: string | null = null;
  let loading: Promise<EmailData> | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let timer: NodeJS.Timeout | null = null;
  let dirty = false;

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const folder = async () => {
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    await chmod(dirname(file), 0o700).catch(() => undefined);
  };
  const brokenAt: Partial<Record<EmailFile, number>> = {};
  const setAside = (path: string) => rename(path, `${path}.bad`).catch(() => undefined);
  const textOf = async (path: string, event: string): Promise<string | null> => {
    try {
      return await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      options.note?.({ event }, "an email file couldn't be read, so it's kept as .bad and starts again");
      await setAside(path);
      brokenAt[path === file ? "judged" : "key"] = now();
      return null;
    }
  };
  const makeKey = async (): Promise<string> => {
    const made = randomBytes(32).toString("hex");
    await folder();
    await saveAtomically(keyFile, `${made}\n`);
    return made;
  };

  async function readAll(): Promise<EmailData> {
    await removeSaving(dirname(file));
    const text = await textOf(file, "unreadable");
    let read = text === null ? newData() : readEmailFile(text);
    if (read === null) {
      options.note?.({ event: "bad file" }, "the email file wasn't the right shape, so it's kept as .bad and starts again");
      await setAside(file);
      brokenAt.judged = now();
      read = newData();
    }
    const kept = await textOf(keyFile, "key unreadable");
    if (kept !== null && keyFilePattern.test(kept)) senderKey = kept.trim();
    else {
      const knew = read.senders.size > 0 || read.wrote.size > 0 || read.lessons.length > 0;
      if (kept !== null) await rm(keyFile, { force: true });
      if (kept !== null || knew) brokenAt.key ??= now();
      if (knew) options.note?.({ event: "new key", senders: read.senders.size }, "the email folder's key was gone, so what it knew about senders starts again");
      read.senders.clear();
      read.wrote.clear();
      read.lessons = [];
      senderKey = await makeKey();
    }
    Object.assign(read.aside, brokenAt);
    tidyData(read, now());
    data = read;
    if (Object.keys(brokenAt).length > 0) {
      dirty = true;
      soon();
    }
    options.note?.({ event: "loaded", judged: read.judged.size, waiting: read.waiting.size, senders: read.senders.size }, "the email file was read");
    return read;
  }

  const held = (): EmailData => {
    if (data === null) throw new Error("the email file hasn't been read yet");
    return data;
  };
  const write = () =>
    inTurn(async () => {
      if (data === null) return;
      dirty = false;
      tidyData(data, now());
      try {
        await folder();
        await save(file, emailFileText(data));
      } catch (error) {
        dirty = true;
        throw error;
      }
    });
  const stopTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const soon = () => {
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      if (!dirty) return;
      write().catch(() => {
        options.note?.({ event: "not saved" }, "the email file couldn't be saved, so it's tried again");
        soon();
      });
    }, everyMs);
    timer.unref();
  };

  return {
    load() {
      loading ??= readAll().catch((error: unknown) => {
        loading = null;
        throw error;
      });
      return loading;
    },
    data: held,
    senderOf(address, proved = true) {
      if (senderKey === null) throw new Error("the email file hasn't been read yet");
      return createHmac("sha256", Buffer.from(senderKey, "hex")).update(`${proved ? "" : "unproved "}${address.trim().toLowerCase()}`).digest("hex").slice(0, 16);
    },
    changed() {
      dirty = true;
      soon();
    },
    save() {
      stopTimer();
      return write();
    },
    async forget() {
      await (loading ?? this.load());
      stopTimer();
      await inTurn(async () => {
        Object.assign(held(), newData());
        dirty = false;
        for (const path of [file, keyFile]) await removeWith(path);
        senderKey = await makeKey();
      });
      options.note?.({ event: "forgotten" }, "everything kept about the email was forgotten");
    },
    async close() {
      stopTimer();
      if (dirty) await write().catch(() => undefined);
      await queue.catch(() => undefined);
    },
    files: () => [file, keyFile],
  };
}
