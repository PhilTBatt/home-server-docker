import { mkdir, readFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { cleanText } from "../google/calendar.js";
import type { GoogleAccountId } from "../google/settings.js";
import { removeWith } from "./leftovers.js";
import { oneAddress } from "./message.js";
import { isProved, safeOneClick, type OpenedMail, type Readers } from "./opened.js";
import { keyOf, type EmailBox, type Head, type OneClick } from "./types.js";
import { senderPattern, undoBatch, undoIdsMost, UndoClosed, UndoNotSaved, type EmailLog, type Undo } from "./undo.js";
import type { Unsubscribed } from "./unsubscribe.js";

export const stoppedFile = "/data/email/stopped.json";
export const sendersUnread = "Gmail couldn't be read for some of them just now, so they aren't shown";
export const sendersShown = 30;
export const sendersAsked = 45;
export const sendersFrom = 3;
export const stoppedMost = 500;
export const nameMost = 80;
export const readsAtOnce = 5;
export const archiveBatch = 100;
export const archiveAnswerMs = 60_000;
export const askedAgainMs = 10 * 60_000;

const onlyUnproved = "What comes from this address that Gmail can't prove is theirs is archived as it comes in. What it can prove still reaches you";
export const stopWhys = {
  none: "They haven't given a safe way to ask them to stop, so anything they send is archived as it comes in",
  suspicious: "They may not be who they say, so the hub hasn't contacted them. Anything they send is archived as it comes in",
  unsafe: "Their way of asking them to stop isn't safe to use, so anything they send is archived as it comes in",
  refused: "They were asked to stop but didn't take it, so anything they send is archived as it comes in",
  failed: "They couldn't be asked to stop just now, so anything they send is archived as it comes in",
  unproved: onlyUnproved,
  faked: `They may not be who they say, so the hub hasn't contacted them. ${onlyUnproved}`,
} as const;
export const wroteWhy = "You've written to them yourself, so they may be someone you want to hear from. Press it again to stop them anyway";

export type SenderTally = { sender: string; total: number; unopened: number; aMonth: number; sample: string };
export type SenderSource = {
  why(): Promise<string | null> | string | null;
  tallies(): Promise<readonly SenderTally[]> | readonly SenderTally[];
  senderOf(address: string, proved?: boolean): string;
  wroteTo(sender: string): boolean;
  known?(key: string): string | null;
};
export type StoppedSender = { id: string; name: string | null; address: string; proved: boolean; how: "asked" | "archive-only"; at: number; archivedSince: number };
export type SenderRow = { id: string; name: string | null; address: string; aMonth: number; unopened: number; total: number; stop: "one-press" | "archive-only"; suspicious: boolean; proved: boolean; archiving?: Archiving };
export type SendersView = { ready: boolean; why: string | null; senders: SenderRow[]; stopped: { id: string; name: string | null; address: string; proved: boolean; how: StoppedSender["how"]; at: string; archivedSince: number }[] };
export type StopResult = { confirm: true; why: string } | { how: StoppedSender["how"]; why: string | null; undo: string | null } | "unknown";
export type Archived = { count: number; undo: string | null; left?: number; more?: "going" | "stopped" };
export type Archiving = { count: number; left: number; going: boolean };
type Progress = Archiving & { undo: string | null; moved: Promise<void> };
export type Senders = {
  load(): Promise<void>;
  damagedAt(): number | null;
  view(signal: AbortSignal): Promise<SendersView>;
  stop(id: string, sure: boolean, signal: AbortSignal): Promise<StopResult>;
  start(id: string): Promise<boolean>;
  archive(id: string, signal: AbortSignal): Promise<Archived | "unknown">;
  stopped(head: Pick<Head, "address" | "checks">): boolean;
  nameOf(id: string): string | null;
  arrived(account: GoogleAccountId, heads: readonly Head[], signal: AbortSignal): Promise<string[]>;
  clear(): void;
  kept(): Promise<{ items: number; oldest: string | null }>;
  forget(): Promise<void>;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStoppedSender(value: unknown): StoppedSender | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "address,archivedSince,at,how,id,name,proved") return null;
  const { id, name, address, proved, how, at, archivedSince } = value;
  if (typeof id !== "string" || !senderPattern.test(id) || typeof address !== "string" || oneAddress(address) === null || typeof proved !== "boolean") return null;
  if ((name !== null && (typeof name !== "string" || cleanText(name, nameMost) !== name)) || (how !== "asked" && how !== "archive-only")) return null;
  if (typeof at !== "number" || !Number.isFinite(at) || typeof archivedSince !== "number" || !Number.isInteger(archivedSince) || archivedSince < 0) return null;
  return { id, name, address, proved, how, at, archivedSince };
}

export function readStopped(text: string): StoppedSender[] | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "stopped,v" || value.v !== 1 || !Array.isArray(value.stopped) || value.stopped.length > stoppedMost) return null;
  const read = value.stopped.map(readStoppedSender);
  return read.includes(null) || new Set(read.map((one) => one?.id)).size !== read.length ? null : (read as StoppedSender[]);
}

async function eachOf<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const done = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(readsAtOnce, items.length) }, async () => {
      while (next < items.length) {
        const at = next;
        next += 1;
        done[at] = await work(items[at]);
      }
    }),
  );
  return done;
}

export function createSenders(options: {
  box: EmailBox;
  readers: Pick<Readers, "headOf" | "pretendingOf">;
  opened: Pick<OpenedMail, "head">;
  undo: Undo;
  source: SenderSource;
  unsubscribe: (oneClick: OneClick) => Promise<Unsubscribed>;
  file?: string;
  now?: () => number;
  answerMs?: number;
  save?: (file: string, text: string) => Promise<void>;
  log?: EmailLog;
}): Senders {
  const { box, readers, opened, undo, source } = options;
  const file = options.file ?? stoppedFile;
  const now = options.now ?? (() => Date.now());
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const asked = new Map<string, number>();
  const jobs = new Map<string, Promise<Archived>>();
  const progress = new Map<string, Progress>();
  const stopping = new Map<string, Promise<StopResult>>();
  let damaged: number | null = null;
  let stopped = new Map<string, StoppedSender>();
  let loading: Promise<void> | null = null;
  let writing: Promise<unknown> = Promise.resolve();
  let closing = new AbortController();

  async function read(): Promise<void> {
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      options.log?.({ email: "stopped unreadable" }, "the list of stopped senders couldn't be read, so it's kept as .bad");
      damaged = now();
      await rename(file, `${file}.bad`).catch(() => undefined);
      return;
    }
    const held = readStopped(text);
    if (held === null) {
      options.log?.({ email: "stopped damaged" }, "the list of stopped senders was damaged, so it's kept as .bad");
      damaged = now();
      await rename(file, `${file}.bad`).catch(() => undefined);
    }
    stopped = new Map((held ?? []).map((one) => [one.id, one]));
    await source.tallies();
    const renamed = new Map([...stopped.values()].map((one): [string, string] => [one.id, source.senderOf(one.address, one.proved)]).filter(([was, is]) => was !== is));
    if (renamed.size === 0) return;
    stopped = new Map([...stopped.values()].map((one) => ({ ...one, id: renamed.get(one.id) ?? one.id })).map((one) => [one.id, one]));
    await undo.renamed(renamed);
    await write().catch(() => undefined);
  }

  const load = () => (loading ??= read());

  function write(): Promise<void> {
    const turn = writing.then(() => save(file, `${JSON.stringify({ v: 1, stopped: [...stopped.values()] })}\n`));
    writing = turn.catch(() => undefined);
    return turn;
  }

  async function change(next: () => void, back: () => void): Promise<void> {
    next();
    try {
      await write();
    } catch (error) {
      back();
      throw error;
    }
  }

  async function letBack(id: string): Promise<boolean> {
    await load();
    const one = stopped.get(id);
    if (one === undefined) return false;
    await change(
      () => stopped.delete(id),
      () => stopped.set(id, one),
    );
    return true;
  }

  undo.when("stopped", async (entry) => {
    if (entry.sender !== null) await letBack(entry.sender);
  });

  const idOf = (head: Pick<Head, "address" | "checks">) => (head.address === null ? null : source.senderOf(head.address, isProved(head)));

  async function sampleOf(id: string, signal: AbortSignal): Promise<{ tally: SenderTally; head: Head; address: string } | null> {
    const tally = (await source.tallies()).find((one) => one.sender === id);
    const head = tally === undefined ? null : await opened.head(tally.sample, signal);
    const address = oneAddress(head?.address ?? null);
    return tally === undefined || head === null || address === null || idOf(head) !== id ? null : { tally, head, address };
  }

  const pretends = (head: Head) => readers.pretendingOf(head) !== null;
  const isFrom = (head: Head | null, id: string) => head !== null && idOf(head) === id;

  async function readyAccounts(): Promise<GoogleAccountId[]> {
    return (await box.accounts()).filter((one) => one.ready).map((one) => one.id);
  }

  async function waysToAsk(id: string, address: string, sample: Head, signal: AbortSignal): Promise<{ ways: OneClick[]; suspicious: boolean }> {
    const heads = [sample];
    for (const account of await readyAccounts()) {
      const ids = await box.ids(account, { q: `from:"${address}"`, most: 3 }, signal).catch(() => []);
      for (const one of ids) heads.push(...[await opened.head(keyOf(account, one.id), signal).catch(() => null)].filter((head): head is Head => isFrom(head, id)));
    }
    const ways = new Map<GoogleAccountId, { at: number; way: OneClick }>();
    for (const head of heads) {
      const way = safeOneClick(head, pretends(head));
      if (way !== null && head.at >= (ways.get(head.account)?.at ?? 0)) ways.set(head.account, { at: head.at, way });
    }
    return { ways: [...new Map([...ways.values()].map(({ way }) => [way.address, way])).values()], suspicious: heads.some((head) => pretends(head) || head.checks.state === "failed") };
  }

  async function stopNow(id: string, signal: AbortSignal, sure: boolean): Promise<StopResult> {
    const already = stopped.get(id);
    if (already !== undefined) return { how: already.how, why: null, undo: await undo.latest("stopped", id) };
    const found = await sampleOf(id, signal);
    if (found === null) return "unknown";
    if (source.wroteTo(source.senderOf(found.address)) && !(sure && (asked.get(id) ?? 0) + askedAgainMs > now())) {
      asked.set(id, now());
      return { confirm: true, why: wroteWhy };
    }
    asked.delete(id);
    const { ways, suspicious } = await waysToAsk(id, found.address, found.head, signal);
    const proved = isProved(found.head);
    const entry = await undo.begin("stopped", { sender: id });
    const one: StoppedSender = { id, name: cleanText(found.head.name, nameMost), address: found.address, proved, how: "archive-only", at: now(), archivedSince: 0 };
    if (stopped.size >= stoppedMost) stopped.delete([...stopped.values()].sort((a, b) => a.at - b.at)[0].id);
    try {
      await change(
        () => stopped.set(id, one),
        () => stopped.delete(id),
      );
    } catch (error) {
      await undo.run(entry, signal).catch(() => undefined);
      throw error;
    }
    const answers: Unsubscribed[] = [];
    for (const way of ways) answers.push(await options.unsubscribe(way));
    if (answers.includes("asked")) {
      one.how = "asked";
      await write().catch(() => undefined);
    }
    options.log?.({ email: "sender stopped", ways: ways.length, how: one.how, answer: answers[0] ?? (suspicious ? "suspicious" : "none") }, "a sender was stopped, by his tap");
    const why = one.how === "asked" ? null : !proved ? stopWhys[suspicious ? "faked" : "unproved"] : answers.length > 0 ? stopWhys[answers.includes("refused") ? "refused" : answers.includes("failed") ? "failed" : "unsafe"] : stopWhys[suspicious ? "suspicious" : "none"];
    return { how: one.how, why, undo: entry };
  }

  async function archiveFrom(id: string, address: string, first: string | null, signal: AbortSignal): Promise<Archived> {
    let moving: () => void = () => undefined;
    const so: Progress = { count: 0, left: 0, going: true, undo: null, moved: new Promise((resolve) => (moving = resolve)) };
    progress.set(id, so);
    let entry: string | null = null;
    let undone = false;
    let trouble: unknown = null;
    try {
      const lists: { account: GoogleAccountId; ids: string[] }[] = [];
      for (const account of await readyAccounts()) lists.push({ account, ids: (await box.ids(account, { q: `from:"${address}"`, labels: ["INBOX"], most: undoIdsMost }, signal)).map((one) => one.id) });
      so.left = lists.reduce((sum, one) => sum + one.ids.length, 0);
      for (const { account, ids } of lists) {
        const own = await box.address(account, signal);
        for (let from = 0; from < ids.length; from += archiveBatch) {
          signal.throwIfAborted();
          const some = ids.slice(from, from + archiveBatch);
          const theirs = await eachOf(some, async (mail) => {
            const known = source.known?.(keyOf(account, mail)) ?? null;
            if (known !== null) return known === id ? mail : null;
            const raw = await box.head(account, mail, signal);
            return raw !== null && raw.labels.includes("INBOX") && isFrom(readers.headOf(raw, own), id) ? mail : null;
          });
          const mine = theirs.filter((one): one is string => one !== null);
          if (mine.length > 0) {
            entry ??= await undo.begin("archived", { sender: id, key: first ?? keyOf(account, mine[0]) });
            if (!undo.open(entry)) throw new UndoClosed("that's been undone");
            if (undo.room(entry) < mine.length) entry = await undo.begin("archived", { sender: id, key: first ?? keyOf(account, mine[0]) });
            if (undo.room(entry) < mine.length) throw new UndoNotSaved("there's no more room to keep what can be undone");
            so.count += await undo.archive(entry, account, mine, signal);
            so.undo = entry;
          }
          so.left -= some.length;
          if (so.count > 0) moving();
        }
      }
    } catch (error) {
      undone = error instanceof UndoClosed;
      trouble = error;
      options.log?.({ email: "archive cut short", count: so.count, left: so.left, undone }, "archiving a sender's email stopped part way");
    }
    so.going = false;
    if (trouble === null || undone || so.count === 0) progress.delete(id);
    if (so.count === 0 && trouble !== null) throw trouble;
    options.log?.({ email: "archived", count: so.count }, "a sender's email was archived, by his tap");
    return { count: so.count, undo: so.undo, ...(trouble === null || undone ? {} : { left: so.left, more: "stopped" as const }) };
  }

  const archivingOf = (id: string): Pick<SenderRow, "archiving"> => {
    const so = progress.get(id);
    return so === undefined ? {} : { archiving: { count: so.count, left: so.left, going: so.going } };
  };

  return {
    load,
    damagedAt: () => damaged,
    async view(signal) {
      await load();
      const why = await source.why();
      const biggest = [...(await source.tallies())].filter((one) => one.total >= sendersFrom && !stopped.has(one.sender)).sort((a, b) => b.unopened - a.unopened || b.total - a.total).slice(0, sendersAsked);
      let failed: unknown = null;
      const rows = await eachOf(biggest, async (tally): Promise<SenderRow | null> => {
        const head = await opened.head(tally.sample, signal).catch((error: unknown) => {
          failed ??= error;
          return null;
        });
        const address = oneAddress(head?.address ?? null);
        if (head === null || address === null || idOf(head) !== tally.sender) return null;
        const pretending = pretends(head);
        return { id: tally.sender, name: cleanText(head.name, nameMost), address, aMonth: tally.aMonth, unopened: tally.unopened, total: tally.total, stop: safeOneClick(head, pretending) === null ? "archive-only" : "one-press", suspicious: pretending || head.checks.state === "failed", proved: isProved(head), ...archivingOf(tally.sender) };
      });
      const senders = rows.filter((one): one is SenderRow => one !== null).slice(0, sendersShown);
      if (senders.length === 0 && failed !== null) throw failed;
      return { ready: why === null, why: why ?? (failed === null ? null : sendersUnread), senders, stopped: [...stopped.values()].sort((a, b) => b.at - a.at).map((one) => ({ ...one, at: new Date(one.at).toISOString() })) };
    },
    async stop(id, sure, signal) {
      await load();
      const going = stopping.get(id);
      if (going !== undefined) return going;
      const stop = stopNow(id, signal, sure).finally(() => stopping.delete(id));
      stopping.set(id, stop);
      return stop;
    },
    start: letBack,
    async archive(id, signal) {
      await load();
      const held = stopped.get(id);
      const found = held === undefined ? await sampleOf(id, signal) : null;
      const address = held?.address ?? found?.address ?? null;
      if (address === null) return "unknown";
      const job = jobs.get(id) ?? archiveFrom(id, address, found?.tally.sample ?? null, closing.signal).finally(() => jobs.delete(id));
      jobs.set(id, job);
      let timer: NodeJS.Timeout | undefined;
      const long = new Promise<"long">((resolve) => {
        timer = setTimeout(() => resolve("long"), options.answerMs ?? archiveAnswerMs);
      });
      const first = await Promise.race([job, long]).finally(() => clearTimeout(timer));
      if (first !== "long") return first;
      job.catch(() => undefined);
      await Promise.race([job.catch(() => undefined), progress.get(id)?.moved]);
      const so = progress.get(id);
      return so?.going !== true ? job : { count: so.count, undo: so.undo, left: so.left, more: "going" };
    },
    stopped: (head) => stopped.size > 0 && stopped.has(idOf(head) ?? ""),
    nameOf: (id) => {
      const one = stopped.get(id);
      return one === undefined ? null : (one.name ?? one.address);
    },
    async arrived(account, heads, signal) {
      await load();
      const coming = heads.filter((head) => head.labels.includes("INBOX") && stopped.has(idOf(head) ?? ""));
      const bySender = Map.groupBy(coming, (head) => idOf(head) ?? "");
      const again: string[] = [];
      for (const [id, theirs] of bySender) {
        const one = stopped.get(id);
        if (one === undefined) continue;
        for (let from = 0; from < theirs.length; from += undoBatch) {
          const ids = theirs.slice(from, from + undoBatch).map((head) => head.id);
          try {
            let entry = await undo.latest("stopped", id);
            if (entry === null || undo.room(entry) < ids.length) entry = await undo.begin("stopped", { sender: id });
            if (undo.room(entry) < ids.length) throw new UndoNotSaved("there's no more room to keep what can be undone");
            one.archivedSince += await undo.archive(entry, account, ids, signal);
          } catch {
            again.push(...ids);
          }
        }
        await write().catch(() => undefined);
        options.log?.({ email: "stopped sender", account, archived: theirs.length - again.length, waiting: again.length }, "email from a stopped sender was archived as it came in, and any that couldn't be is tried again");
      }
      return again;
    },
    clear() {
      closing.abort();
      closing = new AbortController();
      asked.clear();
    },
    async kept() {
      await load();
      const all = [...stopped.values()];
      return { items: all.length, oldest: all.length === 0 ? null : new Date(Math.min(...all.map((one) => one.at))).toISOString() };
    },
    async forget() {
      await load();
      closing.abort();
      closing = new AbortController();
      stopped = new Map();
      progress.clear();
      asked.clear();
      await writing.catch(() => undefined);
      await removeWith(file);
    },
  };
}
