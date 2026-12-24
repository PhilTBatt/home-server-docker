import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { Notification } from "../notify/notifier.js";

export const spendPeriods = ["day", "month"] as const;
export type SpendPeriod = (typeof spendPeriods)[number];
export const spendPercents = [80, 100] as const;
export type SpendPercent = (typeof spendPercents)[number];

export type SpendTotals = {
  day: { date: string; usd: number };
  week: { from: string; usd: number };
  month: { month: string; usd: number };
  limits: { day: number | null; month: number | null };
};
export type SpendWarn = { period: SpendPeriod; percent: SpendPercent };
export type SpendTold = { totals: SpendTotals; warn: SpendWarn | null };
export type SpendView = { spend: SpendTotals | null; toldAt: string | null; stale: boolean };
export type SpendSent = { day: { date: string; percent: SpendPercent; limit: number } | null; month: { month: string; percent: SpendPercent; limit: number } | null };
export type SpendLog = (facts: Record<string, number | string>, line: string) => void;

export const mostUsd = 1_000_000;
export const staleMs = 15 * 60_000;
export const spendBodyLimit = 1024;
export const spendSentFile = "/data/spend/sent.json";
export const mostSentFileBytes = 1024;
export const spendShape = 'Send {"day": {"date", "usd"}, "week": {"from", "usd"}, "month": {"month", "usd"}, "limits": {"day", "month"}, "warn": null or {"period": "day" or "month", "percent": 80 or 100}}, with dollars from 0 to 1000000 and limits null or above 0';

const datePattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(value: Record<string, unknown>, keys: string[]): boolean {
  const names = Object.keys(value).sort();
  return names.length === keys.length && [...keys].sort().every((key, index) => names[index] === key);
}

function dollars(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= mostUsd ? Number(value.toFixed(6)) : null;
}

function limit(value: unknown): number | null | undefined {
  if (value === null) return null;
  const usd = dollars(value);
  return usd === null || usd === 0 ? undefined : usd;
}

export function readSpend(body: unknown): SpendTold | null {
  if (!isObject(body) || !keysAre(body, ["day", "week", "month", "limits", "warn"])) return null;
  const { day, week, month, limits, warn } = body;
  if (!isObject(day) || !keysAre(day, ["date", "usd"]) || typeof day.date !== "string" || !datePattern.test(day.date)) return null;
  if (!isObject(week) || !keysAre(week, ["from", "usd"]) || typeof week.from !== "string" || !datePattern.test(week.from)) return null;
  if (!isObject(month) || !keysAre(month, ["month", "usd"]) || typeof month.month !== "string" || !monthPattern.test(month.month)) return null;
  if (!isObject(limits) || !keysAre(limits, ["day", "month"])) return null;
  const dayUsd = dollars(day.usd);
  const weekUsd = dollars(week.usd);
  const monthUsd = dollars(month.usd);
  const dayLimit = limit(limits.day);
  const monthLimit = limit(limits.month);
  if (dayUsd === null || weekUsd === null || monthUsd === null || dayLimit === undefined || monthLimit === undefined) return null;
  let warned: SpendWarn | null = null;
  if (warn !== null) {
    if (!isObject(warn) || !keysAre(warn, ["period", "percent"])) return null;
    const period = spendPeriods.find((one) => one === warn.period);
    const percent = spendPercents.find((one) => one === warn.percent);
    if (period === undefined || percent === undefined) return null;
    if ((period === "day" ? dayLimit : monthLimit) === null) return null;
    warned = { period, percent };
  }
  return { totals: { day: { date: day.date, usd: dayUsd }, week: { from: week.from, usd: weekUsd }, month: { month: month.month, usd: monthUsd }, limits: { day: dayLimit, month: monthLimit } }, warn: warned };
}

function money(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

export function spendNotification(totals: SpendTotals, warn: SpendWarn): Notification {
  const spent = warn.period === "day" ? totals.day.usd : totals.month.usd;
  const most = (warn.period === "day" ? totals.limits.day : totals.limits.month) ?? 0;
  const which = warn.period === "day" ? "today" : "this month";
  const line =
    warn.percent === 100
      ? `Jarvis has cost ${money(spent)} ${which}, past the ${money(most)} limit.`
      : `Jarvis has cost ${money(spent)} ${which}, ${warn.percent}% of the ${money(most)} limit.`;
  return { title: "What Jarvis costs", message: `${line} That counts his thinking, and his online voice if he uses one. He keeps answering: the limit only warns.`, tags: "moneybag", sequence: `spend-${warn.period}`, unbatched: true };
}

export function isRepeat(sent: SpendSent, totals: SpendTotals, warn: SpendWarn): boolean {
  const limit = warn.period === "day" ? totals.limits.day : totals.limits.month;
  const before = warn.period === "day" ? (sent.day?.date === totals.day.date ? sent.day : null) : sent.month?.month === totals.month.month ? sent.month : null;
  return before !== null && before.limit === limit && before.percent >= warn.percent;
}

export function afterSent(sent: SpendSent, totals: SpendTotals, warn: SpendWarn): SpendSent {
  const limit = (warn.period === "day" ? totals.limits.day : totals.limits.month) ?? 0;
  return warn.period === "day" ? { ...sent, day: { date: totals.day.date, percent: warn.percent, limit } } : { ...sent, month: { month: totals.month.month, percent: warn.percent, limit } };
}

export function readSentFile(text: string): SpendSent | null {
  if (Buffer.byteLength(text, "utf8") > mostSentFileBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || !keysAre(value, ["day", "month"])) return null;
  const percent = (one: unknown) => spendPercents.find((each) => each === one);
  const one = (entry: unknown, key: "date" | "month", pattern: RegExp) => {
    if (entry === null) return null;
    if (!isObject(entry) || !keysAre(entry, [key, "percent", "limit"])) return undefined;
    const when = entry[key];
    const at = percent(entry.percent);
    const most = limit(entry.limit);
    return typeof when === "string" && pattern.test(when) && at !== undefined && typeof most === "number" ? { when, percent: at, limit: most } : undefined;
  };
  const day = one(value.day, "date", datePattern);
  const month = one(value.month, "month", monthPattern);
  if (day === undefined || month === undefined) return null;
  return { day: day === null ? null : { date: day.when, percent: day.percent, limit: day.limit }, month: month === null ? null : { month: month.when, percent: month.percent, limit: month.limit } };
}

export type Spend = { tell(told: SpendTold, at: Date): void; view(at: Date): SpendView; warnOnce(totals: SpendTotals, warn: SpendWarn, send: () => Promise<void>): Promise<"sent" | "repeat"> };

export function createSpend(options: { file?: string; log?: SpendLog; save?: (file: string, text: string) => Promise<void> } = {}): Spend {
  const file = options.file ?? spendSentFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let latest: { totals: SpendTotals; at: Date } | null = null;
  let sent: SpendSent | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<SpendSent> => {
    if (sent !== null) return sent;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") options.log?.({ event: "unreadable" }, "the sent spend warnings couldn't be read, so one may go to the phone again");
    }
    const read = text === null ? null : readSentFile(text);
    if (text !== null && read === null) options.log?.({ event: "bad file" }, "the sent spend warnings' file wasn't the right shape, so one may go to the phone again");
    sent = read ?? { day: null, month: null };
    return sent;
  };
  return {
    tell(told, at) {
      latest = { totals: told.totals, at };
    },
    view(at) {
      if (latest === null) return { spend: null, toldAt: null, stale: false };
      return { spend: latest.totals, toldAt: latest.at.toISOString(), stale: at.getTime() - latest.at.getTime() > staleMs };
    },
    warnOnce(totals, warn, send) {
      const work = async (): Promise<"sent" | "repeat"> => {
        const before = await loaded();
        if (isRepeat(before, totals, warn)) return "repeat";
        await send();
        sent = afterSent(before, totals, warn);
        try {
          await save(file, `${JSON.stringify(sent)}\n`);
        } catch {
          options.log?.({ event: "not saved" }, "the sent spend warning couldn't be saved, so it may go to the phone again after a restart");
        }
        return "sent";
      };
      const next = queue.then(work, work);
      queue = next.catch(() => undefined);
      return next;
    },
  };
}
