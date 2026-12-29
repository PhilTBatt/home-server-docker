import { setTimeout as sleep } from "node:timers/promises";
import { googleAccountIds, type GoogleAccountId } from "../google/settings.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { costOf } from "./cost.js";
import { EmailBoxProblem } from "./gmail-box.js";
import { aheadIds, mostScanned, scanBackMs } from "./point.js";
import { readBackMs, type HeldAccount, type Sift } from "./sift.js";
import { newLook, type EmailStore, type LookRecord, type SkippedWhy, type WaitingMail } from "./store.js";
import { fromKey, keyOf, mostDetailBatch, mostSortBatch, type EmailBox } from "./types.js";

export const lookBackMs = 2 * 365 * 86_400_000;
export const mostLongOpened = 1_500;
export const mostListed = 60_000;
export const mostSent = 2_000;
export const mostLookSort = 1_500;
export const mostLookFull = 300;
export const headsAtOnce = 20;
export const unitsAMinute = 5_000;
export const headUnits = 20;
export const wholeUnits = 60;
export const sortSeconds = 5;
export const fullSeconds = 10;
export const doubtfulShare = 0.15;
export const readInFullShare = 0.4;
export const progressSteps = 1_000;
export const pauseLookMs = 5_000;
export const watchMs = 1_000;
export const asideMs = 250;
export const mostAside = 120;
export const slowMs = 60_000;
export const mostSlow = 10;
export const claudeWaitMs = 30_000;
export const claudeLongWaitMs = 5 * 60_000;
export const mostClaudeFails = 12;
export const fewLeft = 10;
export const mostHandedOver = 150;

export const lookWhy = {
  locked: "Paused while the hub's locked down",
  guest: "Paused while the hub's in guest mode",
  jarvis: "Waiting for Jarvis: he's the one who asks Claude, and he isn't running",
  slow: "Google asked it to slow down, so it's waiting a few minutes",
  claude: "Claude isn't answering, so it's trying again in a few minutes",
  day: "That's as much as the hub asks of Claude in a day, so it carries on tomorrow",
  stoppedClaude: "Claude stopped answering",
  cutOff: "The count was cut off when the hub restarted, so count again",
  nobody: "No Google account is signed in with the permission this needs",
  failed: "Something went wrong looking through the email",
} as const;

export type LookView = { state: LookRecord["state"]; why: string | null; counted: number | null; heads: number | null; costMostUsd: number | null; minutesAbout: number | null; done: number; total: number | null; asked: number; spentUsd: number; skipped: number; skippedWhy: SkippedWhy | null; finishedAt: string | null };
export type LookLog = (facts: Record<string, string | number | boolean>, line: string) => void;
export type Look = {
  view(): LookView;
  count(): "started" | "busy";
  start(): "started" | "busy" | "not-counted" | "no-jarvis";
  stop(): Promise<void>;
  resume(): void;
  shut(): void;
  close(): Promise<void>;
  settled(): Promise<void>;
};

export function lookDoneNote(count: number, whole = true): Notification {
  const message = `I've finished looking through ${whole ? "your email" : "the email I could read"}: ${count === 0 ? "nothing you've missed" : `${count} ${count === 1 ? "thing" : "things"} worth a look`}.`;
  return { title: "Your email", message, tags: "envelope", click: appLinks.email };
}

class ClaudeGone extends Error {}

const seconds = (ms: number) => Math.floor(ms / 1000);
const longOpenedGroup = 4;
const mostIn = (group: number) => (group === longOpenedGroup ? mostLongOpened : mostListed);

const longOpenedWords = ["renew", "renews", "renewal", "expires", "expiry", "expire", "runs out", "due", "valid until", "ends on", "MOT", "insurance", "policy", "passport", "licence", "tenancy", "lease", "contract", "appointment", "booking", "tickets", "warranty", "matures"];

export function lookQueries(from: number, until = from): string[] {
  const span = (back: number) => `after:${seconds(from - back)} before:${seconds(until) + 1} -in:sent -in:drafts`;
  const longOpened = `{${longOpenedWords.map((one) => `"${one}"`).join(" ")}} -is:unread -category:promotions -category:social after:${seconds(from - lookBackMs)} before:${Math.min(seconds(from - readBackMs), seconds(until) + 1)} -in:sent -in:drafts`;
  return [`is:unread -category:promotions -category:social ${span(lookBackMs)}`, `is:unread category:promotions ${span(lookBackMs)}`, `is:unread category:social ${span(lookBackMs)}`, `-is:unread ${span(readBackMs)}`, longOpened];
}

export function minutesFor(accounts: readonly { heads: number; sent: number; scans: number }[]): number {
  const heads = accounts.reduce((sum, one) => sum + one.heads, 0);
  const sorts = Math.min(mostLookSort, Math.ceil(heads * doubtfulShare));
  const fulls = Math.min(mostLookFull, sorts);
  const google = Math.max(0, ...accounts.map((one) => ((one.heads + one.sent) * headUnits + one.scans * wholeUnits) / unitsAMinute)) + ((fulls * wholeUnits + sorts * headUnits) / unitsAMinute);
  const claude = (Math.ceil(sorts / mostSortBatch) * sortSeconds + Math.ceil(fulls / mostDetailBatch) * fullSeconds) / 60;
  return Math.max(1, Math.ceil(google + claude));
}

export function progressOf(look: Pick<LookRecord, "done" | "total" | "sorted" | "full">, waiting: { sort: number; full: number }): { done: number; total: number } | null {
  if (look.total === null || look.total === 0) return null;
  const perMail = { step: 60 / (unitsAMinute / headUnits), sort: sortSeconds / mostSortBatch, full: fullSeconds / mostDetailBatch };
  const reading = look.done < look.total;
  const sorts = Math.min(mostLookSort, look.sorted + (reading ? Math.max(waiting.sort, Math.ceil(look.total * doubtfulShare)) : waiting.sort));
  const sortsLeft = Math.max(0, sorts - look.sorted);
  const fulls = Math.min(mostLookFull, look.full + waiting.full + Math.ceil(sortsLeft * readInFullShare));
  const all = Math.max(look.total, look.done) * perMail.step + sorts * perMail.sort + fulls * perMail.full;
  const done = look.done * perMail.step + look.sorted * perMail.sort + look.full * perMail.full;
  return { done: Math.round(done * 10), total: Math.max(1, Math.round(all * 10)) };
}

export function mostItCosts(heads: number): number {
  return Math.max(0.01, Math.ceil((costOf("sort", Math.min(mostLookSort, heads)) + costOf("detail", Math.min(mostLookFull, heads))) * 100) / 100);
}

export function createLook(options: {
  box: EmailBox;
  store: EmailStore;
  sift: Sift;
  found: () => number;
  guest: () => boolean;
  locked: () => boolean;
  jarvisThere: () => boolean;
  askedFirst?: () => boolean;
  notify?: (notification: Notification) => Promise<void>;
  now: () => number;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
  watchEveryMs?: number;
  log?: LookLog;
}): Look {
  const { box, store, sift, now } = options;
  const wait = options.wait ?? ((ms: number, signal: AbortSignal) => sleep(ms, undefined, { signal, ref: false }));
  let stopping: AbortController | null = null;
  let job: Promise<void> = Promise.resolve();
  const steps = new Set<AbortController>();
  const pauses = new Map<string, string>();
  const record = () => store.data().look;
  let farthest = 0;
  let counted: readonly GoogleAccountId[] = [];
  const shutWhy = () => (options.locked() ? lookWhy.locked : options.guest() ? lookWhy.guest : null);

  function shut(): void {
    for (const step of steps) step.abort();
  }

  async function ready(who: string, needsJarvis: boolean, signal: AbortSignal): Promise<void> {
    for (let i = 0; i < mostAside && options.askedFirst?.() === true; i += 1) await wait(asideMs, signal);
    for (;;) {
      signal.throwIfAborted();
      const why = shutWhy() ?? (needsJarvis && !options.jarvisThere() ? lookWhy.jarvis : null);
      if (why === null) {
        pauses.delete(who);
        return;
      }
      pauses.set(who, why);
      await wait(pauseLookMs, signal);
    }
  }

  async function step<T>(who: string, needsJarvis: boolean, signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    for (;;) {
      await ready(who, needsJarvis, signal);
      const mine = new AbortController();
      steps.add(mine);
      try {
        const got = await work(AbortSignal.any([signal, mine.signal]));
        if (!mine.signal.aborted) return got;
      } catch (error) {
        signal.throwIfAborted();
        if (!mine.signal.aborted) throw error;
      } finally {
        steps.delete(mine);
      }
      signal.throwIfAborted();
    }
  }

  async function patiently<T>(who: string, needsJarvis: boolean, signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    for (let slow = 0; ; slow += 1) {
      try {
        return await step(who, needsJarvis, signal, work);
      } catch (error) {
        signal.throwIfAborted();
        if (!(error instanceof EmailBoxProblem) || !error.retry || slow >= mostSlow) throw error;
        pauses.set(who, lookWhy.slow);
        options.log?.({ event: "slowed", status: error.status, times: slow + 1 }, "Google asked the look through the email to slow down");
        await wait(slowMs * Math.min(slow + 1, 5), signal);
      }
    }
  }

  async function readyAccounts(): Promise<{ id: GoogleAccountId; label: string | null }[]> {
    return (await box.accounts()).filter((one) => one.ready).map(({ id, label }) => ({ id, label }));
  }

  async function counting(signal: AbortSignal): Promise<void> {
    const from = now();
    const accounts = await step("count", false, signal, () => readyAccounts());
    if (accounts.length === 0) {
      Object.assign(record(), { state: "failed", why: lookWhy.nobody });
      return;
    }
    counted = accounts.map((one) => one.id);
    const counts = await Promise.allSettled(
      accounts.map(async ({ id }) => {
        const historyId = await patiently(id, false, signal, (one) => box.latest(id, one));
        const all = await patiently(id, false, signal, (one) => box.ids(id, { q: `after:${seconds(from - lookBackMs)} before:${seconds(from) + 1} -in:sent -in:drafts`, most: mostListed }, one));
        const groups: number[] = [];
        for (const [group, q] of lookQueries(from).entries()) groups.push((await patiently(id, false, signal, (one) => box.ids(id, { q, most: mostIn(group) }, one))).length);
        const sent = await patiently(id, false, signal, (one) => box.ids(id, { q: "in:sent", most: mostSent }, one));
        const scans = await patiently(id, false, signal, (one) => scanIds(id, from, one));
        return { id, historyId, all: all.length, heads: groups.reduce((sum, one) => sum + one, 0), free: groups[longOpenedGroup], sent: sent.length, scans: scans.length };
      }),
    );
    signal.throwIfAborted();
    const read = counts.flatMap((one) => (one.status === "fulfilled" ? [one.value] : []));
    if (read.length === 0) throw (counts[0] as PromiseRejectedResult).reason;
    const data = store.data();
    for (const one of read) data.history[one.id] ??= one.historyId;
    const heads = read.reduce((sum, one) => sum + one.heads, 0);
    const lost = accounts.filter((_, i) => counts[i].status === "rejected");
    const scans = read.reduce((sum, one) => sum + one.scans, 0);
    const free = read.reduce((sum, one) => sum + one.free, 0);
    data.look = { ...newLook(), state: "counted", why: lost.length === 0 ? null : lostWhy(lost), counted: read.reduce((sum, one) => sum + one.all, 0), heads, total: heads + scans, costMostUsd: mostItCosts(heads - free + scans), minutesAbout: minutesFor(read) };
    for (const { id } of lost) data.look.through[id].lost = true;
    options.log?.({ event: "counted", emails: data.look.counted ?? 0, heads, lost: lost.length }, "the email was counted");
  }

  async function scanIds(id: GoogleAccountId, from: number, signal: AbortSignal): Promise<string[]> {
    const recent = await box.ids(id, { q: `after:${seconds(from - scanBackMs)} before:${seconds(from) + 1} -in:sent -in:drafts`, most: mostScanned }, signal);
    return [...new Set([...recent.map((one) => one.id), ...(await aheadIds(box, id, from - lookBackMs, from, signal))])];
  }

  const named = (some: readonly { id: GoogleAccountId; label: string | null }[]) => some.map((one) => (one.label === null ? "One of the accounts" : `The ${one.label} account`)).join(" and ");
  const lostWhy = (lost: readonly { id: GoogleAccountId; label: string | null }[]) => `${named(lost)} couldn't be read, so it only has the other one`;

  async function sentPart(id: GoogleAccountId, signal: AbortSignal): Promise<void> {
    const through = record().through[id];
    if (through.sent === null) return;
    const ids = await patiently(id, false, signal, (one) => box.ids(id, { q: "in:sent", most: mostSent }, one));
    for (let at = through.sent; at < ids.length; at += headsAtOnce) {
      const some = ids.slice(at, at + headsAtOnce).map((one) => one.id);
      await patiently(id, false, signal, (one) => sift.wrote(id, some, one));
      through.sent = at + some.length;
      store.changed();
    }
    through.sent = null;
    store.changed();
  }

  function seenSince(key: string, from: number): boolean {
    const data = store.data();
    return (data.judged.get(key)?.judgedAt ?? 0) >= from || (data.waiting.get(key)?.since ?? 0) >= from;
  }

  async function headsPart(id: GoogleAccountId, signal: AbortSignal): Promise<void> {
    const look = record();
    const through = look.through[id];
    const from = look.startedAt ?? now();
    for (; through.group < lookQueries(from).length; Object.assign(through, { group: through.group + 1, before: null, edge: [] })) {
      const q = lookQueries(from, through.before ?? from)[through.group];
      const listed = await patiently(id, false, signal, (one) => box.ids(id, { q, most: mostIn(through.group) }, one));
      const ids = listed.map((one) => one.id).filter((one) => !through.edge.includes(one));
      for (let at = 0; at < ids.length; at += headsAtOnce) {
        const some = ids.slice(at, at + headsAtOnce);
        const fresh = some.filter((one) => !seenSince(keyOf(id, one), look.startedAt ?? 0));
        const heads = await patiently(id, false, signal, (one) => sift.first(id, fresh, "look", one));
        look.done += fresh.length;
        if (heads.length > 0) through.before = Math.min(through.before ?? Number.MAX_SAFE_INTEGER, ...heads.map((one) => one.at));
        through.edge = [...some, ...through.edge].slice(0, 100);
        store.changed();
      }
    }
  }

  async function scanPart(id: GoogleAccountId, signal: AbortSignal): Promise<void> {
    const look = record();
    const through = look.through[id];
    if (through.scan === null) return;
    const ids = await patiently(id, false, signal, (one) => scanIds(id, look.startedAt ?? now(), one));
    for (let at = through.scan; at < ids.length; at += headsAtOnce) {
      const some = ids.slice(at, at + headsAtOnce);
      await patiently(id, false, signal, (one) => sift.scan(id, some, "look", one));
      through.scan = at + some.length;
      look.done += some.length;
      store.changed();
    }
    through.scan = null;
    store.changed();
  }

  async function claudePart(signal: AbortSignal): Promise<{ held: HeldAccount[]; few: boolean }> {
    let fails = 0;
    let waits = 0;
    for (;;) {
      signal.throwIfAborted();
      const look = record();
      const left = { sort: mostLookSort - look.sorted, full: mostLookFull - look.full };
      const next = (["sort", "full"] as const).find((one) => sift.pick("look", one, left[one]).length > 0);
      if (next === undefined) {
        const held = left.sort > 0 ? sift.held("look") : [];
        if (waits >= mostSlow || !held.some((one) => one.problem.retry)) return { held, few: false };
        waits += 1;
        pauses.set("claude", lookWhy.slow);
        await wait(slowMs * Math.min(waits, 5), signal);
        continue;
      }
      const got = await patiently("claude", true, signal, (one) => sift.ask("look", next, left[next], one)).catch((error: unknown) => {
        signal.throwIfAborted();
        if (error instanceof EmailBoxProblem && look.asked > 0 && sift.left("look") <= fewLeft) return null;
        throw error;
      });
      if (got === null) return { held: [], few: true };
      look.spentUsd = Math.round((look.spentUsd + got.usd) * 1_000_000) / 1_000_000;
      look.asked += got.emails;
      if (next === "sort") look.sorted += got.asked;
      else look.full += got.asked;
      store.changed();
      if (look.costMostUsd !== null && look.spentUsd >= look.costMostUsd) {
        options.log?.({ event: "cost reached", asked: look.asked }, "the look through the email stopped at the most it said it would cost");
        look.skippedWhy = "cost";
        return { held: [], few: false };
      }
      if ("did" in got) {
        fails = 0;
        waits = 0;
        continue;
      }
      if (got.failed === "bad-answer") continue;
      if (got.failed === "guest" || got.failed === "locked" || got.failed === "no-jarvis") {
        pauses.set("claude", got.failed === "no-jarvis" ? lookWhy.jarvis : lookWhy[got.failed]);
        await wait(pauseLookMs, signal);
        continue;
      }
      if (got.failed === "day") {
        pauses.set("claude", lookWhy.day);
        await wait(claudeLongWaitMs, signal);
        continue;
      }
      fails += 1;
      if (fails >= mostClaudeFails && look.asked > 0 && sift.left("look") <= fewLeft) return { held: [], few: true };
      if (fails >= mostClaudeFails) throw new ClaudeGone();
      if (fails >= 3) pauses.set("claude", lookWhy.claude);
      await wait(fails >= 3 ? claudeLongWaitMs : claudeWaitMs, signal);
    }
  }

  async function looking(signal: AbortSignal): Promise<void> {
    const look = record();
    sift.wake();
    const signedIn = await step("accounts", false, signal, () => box.accounts());
    const all = signedIn.filter((one) => one.ready).map(({ id, label }) => ({ id, label }));
    const away = googleAccountIds.filter((id) => !all.some((one) => one.id === id) && (counted.includes(id) || look.through[id].lost || look.through[id].sent !== 0));
    const each = [...all, ...away.map((id) => ({ id, label: signedIn.find((one) => one.id === id)?.label ?? null }))];
    const accounts = all.filter((one) => !look.through[one.id].lost);
    if (accounts.length === 0) {
      Object.assign(look, { state: "failed", why: lookWhy.nobody });
      return;
    }
    const read = await Promise.allSettled(
      accounts.map(async ({ id }) => {
        await sentPart(id, signal);
        await headsPart(id, signal);
        await scanPart(id, signal);
        pauses.delete(id);
      }),
    );
    signal.throwIfAborted();
    const lost = accounts.filter((_, i) => read[i].status === "rejected");
    for (const [i, { id }] of accounts.entries()) {
      const one = read[i];
      if (one.status === "rejected") options.log?.({ event: "account lost", account: id, status: one.reason instanceof EmailBoxProblem ? one.reason.status : 0 }, "one account couldn't be looked through to the end");
    }
    pauses.clear();
    if (lost.length === accounts.length) throw (read[0] as PromiseRejectedResult).reason;
    const { held, few } = await claudePart(signal);
    const holding = new Set(held.map((one) => one.account));
    const unread = accounts.filter((one) => holding.has(one.id));
    const waits = (row: WaitingMail) => row.of === "look" && (few || holding.has(fromKey(row.key)?.account ?? "a"));
    const waiting = [...store.data().waiting.values()].filter(waits).length;
    if (unread.length > 0 && (waiting > mostHandedOver || unread.length + lost.length >= accounts.length)) throw held[0].problem;
    const later = sift.handOver(waits);
    const left = sift.settle((row) => row.of === "look");
    look.skipped += left;
    if (left > 0) look.skippedWhy ??= "most";
    const data = store.data();
    for (const { id } of accounts) if (!lost.some((one) => one.id === id)) data.missed[id] = null;
    Object.assign(data.aside, { judged: null, key: null });
    const found = options.found();
    const waitWhy = later === 0 ? null : few ? `The last ${later} couldn't be finished, so they're gone through with each day's new email` : `${named(each.filter((one) => holding.has(one.id)))} couldn't be read near the end, so ${later} of its emails wait until it can be`;
    for (const { id } of lost) look.through[id].lost = true;
    for (const id of away) if (look.through[id].group < lookQueries(0).length || look.through[id].scan !== null) look.through[id].lost = true;
    const without = each.filter((one) => look.through[one.id].lost);
    Object.assign(look, { state: "done", why: without.length === 0 ? waitWhy : lostWhy(without), finishedAt: now() });
    await store.save().catch(() => store.changed());
    options.log?.({ event: "finished", heads: look.done, sorted: look.sorted, full: look.full, left, later, found }, "finished looking through the email");
    if (options.notify !== undefined && !options.guest() && !options.locked()) await options.notify(lookDoneNote(found, look.why === null)).catch(() => options.log?.({ event: "not sent" }, "the phone couldn't be told the look had finished"));
  }

  function run(work: (signal: AbortSignal) => Promise<void>): void {
    const mine = new AbortController();
    stopping = mine;
    pauses.clear();
    const watching = setInterval(() => {
      if (steps.size > 0 && shutWhy() !== null) shut();
    }, options.watchEveryMs ?? watchMs);
    watching.unref();
    job = work(mine.signal)
      .catch((error: unknown) => {
        if (mine.signal.aborted) return;
        const why = error instanceof ClaudeGone ? lookWhy.stoppedClaude : error instanceof EmailBoxProblem ? error.message.slice(0, 300) : lookWhy.failed;
        Object.assign(record(), { state: "failed", why });
        options.log?.({ event: "failed", status: error instanceof EmailBoxProblem ? error.status : 0, claude: error instanceof ClaudeGone }, "the look through the email stopped with a problem");
      })
      .finally(() => {
        clearInterval(watching);
        if (stopping === mine) stopping = null;
        pauses.clear();
        store.changed();
      });
  }

  const stopped = async () => {
    const was = stopping;
    was?.abort();
    await job;
  };

  return {
    view() {
      const look = record();
      const paused = look.state === "running" || look.state === "counting" ? ([...pauses.values()][0] ?? null) : null;
      const waiting = { sort: 0, full: 0 };
      if (look.state === "running" || look.state === "stopped" || look.state === "failed") for (const row of store.data().waiting.values()) if (row.of === "look") waiting[row.next] += 1;
      const far = look.state === "done" || look.state === "counted" ? null : progressOf(look, waiting);
      farthest = far === null ? 0 : Math.max(farthest, Math.min(1, far.done / far.total));
      const [done, total] = far === null ? [look.done, look.total] : [Math.floor(farthest * progressSteps), progressSteps];
      return { state: look.state, why: paused ?? look.why, counted: look.counted, heads: look.heads, costMostUsd: look.costMostUsd, minutesAbout: look.minutesAbout, done, total, asked: look.asked, spentUsd: Math.round(look.spentUsd * 10_000) / 10_000, skipped: look.skipped, skippedWhy: look.skipped === 0 ? null : look.skippedWhy, finishedAt: look.finishedAt === null ? null : new Date(look.finishedAt).toISOString() };
    },
    count() {
      if (stopping !== null) return "busy";
      store.data().look = { ...newLook(), state: "counting" };
      store.changed();
      run(counting);
      return "started";
    },
    start() {
      if (stopping !== null) return "busy";
      const data = store.data();
      if (data.look.state !== "counted" && data.look.state !== "stopped" && data.look.state !== "failed") return "not-counted";
      if (data.look.total === null) return "not-counted";
      if (!options.jarvisThere()) return "no-jarvis";
      if (data.look.startedAt === null) {
        data.senders.clear();
        for (const row of data.waiting.values()) if (row.of === "look") data.waiting.delete(row.key);
        data.look.startedAt = now();
      }
      Object.assign(data.look, { state: "running", why: null });
      store.changed();
      run(looking);
      return "started";
    },
    async stop() {
      const look = record();
      if (look.state !== "running" && look.state !== "counting") return;
      const wasCounting = look.state === "counting";
      await stopped();
      Object.assign(record(), wasCounting ? newLook() : { state: "stopped", why: null });
      await store.save().catch(() => store.changed());
    },
    resume() {
      if (stopping !== null) return;
      const look = record();
      if (look.state === "counting") Object.assign(look, newLook(), { why: lookWhy.cutOff });
      else if (look.state === "running") run(looking);
    },
    shut,
    async close() {
      await stopped();
    },
    settled: () => job,
  };
}

