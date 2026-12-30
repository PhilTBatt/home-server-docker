import { createReadStream } from "node:fs";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { hubApiUrl } from "./hub-tools.js";

export const spendWarnedFile = fileURLToPath(new URL("../data/spend-warned.json", import.meta.url));
export const spendEveryMs = 5 * 60_000;
export const spendTimeoutMs = 20_000;
export const mostLimitUsd = 100_000;
export const spendOffWhy = "the hub isn't counting his spend, so it's older than him";

export type SpendLimits = { day: number | null; month: number | null };
export type SpendPeriod = "day" | "month";
export type SpendPercent = 80 | 100;
export type SpendTotals = { day: { date: string; usd: number }; week: { from: string; usd: number }; month: { month: string; usd: number } };
export type SpendWarn = { period: SpendPeriod; percent: SpendPercent };
export type Warned = { day: { date: string; percent: SpendPercent; limit: number } | null; month: { month: string; percent: SpendPercent; limit: number } | null };
export type SpendBody = SpendTotals & { limits: SpendLimits; warn: SpendWarn | null };
export type SpendSend = (body: SpendBody, signal: AbortSignal) => Promise<boolean>;
export type WarnedStore = { read(): Promise<Warned>; save(warned: Warned): Promise<void> };

const london = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

export function londonDate(at: Date): string {
  const parts = london.formatToParts(at);
  const part = (type: string) => parts.find((one) => one.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function weekFrom(date: string): string {
  const day = new Date(`${date}T12:00:00Z`);
  const back = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

export function readLimit(text: string): number | null {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return null;
  const usd = Number(text);
  return usd > 0 && usd <= mostLimitUsd ? usd : null;
}

function money(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 1_000_000 ? value : null;
}

function emailSpent(at: Date, usd: number | null): { at: Date; usd: number } | null {
  return Number.isNaN(at.getTime()) || usd === null || usd === 0 ? null : { at, usd };
}

export function spentIn(line: unknown): { at: Date; usd: number } | null {
  if (typeof line !== "object" || line === null || Array.isArray(line)) return null;
  const fields = line as Record<string, unknown>;
  if (typeof fields.at !== "string") return null;
  const at = new Date(fields.at);
  if (fields.kind === "email") return emailSpent(at, money(fields.costEstimateUsd));
  if (Number.isNaN(at.getTime())) return null;
  const usd = !("kind" in fields) ? money(fields.costUsd) : fields.kind === "look-up" && fields.by === "api" ? money(fields.costEstimateUsd) : fields.kind === "wiring-check" || fields.kind === "bench-look" || fields.kind === "drive-himself" || fields.kind === "model-steps" || fields.kind === "pc-photo-check" || fields.kind === "parts-box" || fields.kind === "model-design" || fields.kind === "forge-ideas" || fields.kind === "film" || fields.kind === "print-watch" || fields.kind === "think-out-loud" || fields.kind === "photo-question" || fields.kind === "quiz-mark" || fields.kind === "online-voice" ? money(fields.costEstimateUsd) : null;
  return usd === null || usd === 0 ? null : { at, usd };
}

export function spentInText(text: string): { at: Date; usd: number }[] {
  return text.split("\n").flatMap((one) => {
    if (one.trim() === "") return [];
    try {
      const spent = spentIn(JSON.parse(one));
      return spent === null ? [] : [spent];
    } catch {
      return [];
    }
  });
}

export type SpendBook = { add(at: Date, usd: number): void; totals(now: Date): SpendTotals };

export function createSpendBook(): SpendBook {
  const days = new Map<string, number>();
  const sum = (keep: (date: string) => boolean) => Number([...days].reduce((total, [date, usd]) => (keep(date) ? total + usd : total), 0).toFixed(6));
  return {
    add(at, usd) {
      const date = londonDate(at);
      days.set(date, (days.get(date) ?? 0) + usd);
    },
    totals(now) {
      const today = londonDate(now);
      const from = weekFrom(today);
      const month = today.slice(0, 7);
      const oldest = from < `${month}-01` ? from : `${month}-01`;
      for (const date of days.keys()) if (date < oldest) days.delete(date);
      return { day: { date: today, usd: sum((date) => date === today) }, week: { from, usd: sum((date) => date >= from && date <= today) }, month: { month, usd: sum((date) => date.startsWith(month) && date <= today) } };
    },
  };
}

export async function rebuildFrom(file: string, book: SpendBook, now: Date): Promise<number> {
  const today = londonDate(now);
  const month = `${today.slice(0, 7)}-01`;
  const from = weekFrom(today);
  const oldest = from < month ? from : month;
  let lines = 0;
  const stream = createReadStream(file, { encoding: "utf8" });
  const opened = new Promise<boolean>((resolve) => {
    stream.once("open", () => resolve(true));
    stream.once("error", () => resolve(false));
  });
  if (!(await opened)) return 0;
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
    for (const spent of spentInText(line)) {
      if (londonDate(spent.at) < oldest) continue;
      book.add(spent.at, spent.usd);
      lines++;
    }
  }
  return lines;
}

export function reached(usd: number, limit: number | null): SpendPercent | 0 {
  if (limit === null) return 0;
  if (usd >= limit) return 100;
  return usd >= limit * 0.8 ? 80 : 0;
}

export function warningDue(totals: SpendTotals, limits: SpendLimits, warned: Warned): SpendWarn | null {
  const dayBefore = warned.day?.date === totals.day.date && warned.day.limit === limits.day ? warned.day.percent : 0;
  const monthBefore = warned.month?.month === totals.month.month && warned.month.limit === limits.month ? warned.month.percent : 0;
  const day = reached(totals.day.usd, limits.day);
  if (day > dayBefore) return { period: "day", percent: day as SpendPercent };
  const month = reached(totals.month.usd, limits.month);
  if (month > monthBefore) return { period: "month", percent: month as SpendPercent };
  return null;
}

export function afterWarning(totals: SpendTotals, limits: SpendLimits, warned: Warned, warn: SpendWarn): Warned {
  return warn.period === "day" ? { ...warned, day: { date: totals.day.date, percent: warn.percent, limit: limits.day ?? 0 } } : { ...warned, month: { month: totals.month.month, percent: warn.percent, limit: limits.month ?? 0 } };
}

function readWarned(text: string): Warned {
  const none: Warned = { day: null, month: null };
  try {
    const value = JSON.parse(text) as Record<string, unknown>;
    const day = value.day as Record<string, unknown> | null | undefined;
    const month = value.month as Record<string, unknown> | null | undefined;
    const percent = (one: unknown): SpendPercent | null => (one === 80 || one === 100 ? one : null);
    const limit = (one: unknown): number | null => (typeof one === "number" && Number.isFinite(one) && one > 0 && one <= mostLimitUsd ? one : null);
    return {
      day: day !== null && typeof day === "object" && typeof day.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day.date) && percent(day.percent) !== null && limit(day.limit) !== null ? { date: day.date, percent: percent(day.percent) as SpendPercent, limit: limit(day.limit) as number } : null,
      month: month !== null && typeof month === "object" && typeof month.month === "string" && /^\d{4}-\d{2}$/.test(month.month) && percent(month.percent) !== null && limit(month.limit) !== null ? { month: month.month, percent: percent(month.percent) as SpendPercent, limit: limit(month.limit) as number } : null,
    };
  } catch {
    return none;
  }
}

export function warnedFile(file = spendWarnedFile): WarnedStore {
  return {
    async read() {
      try {
        return readWarned(await readFile(file, "utf8"));
      } catch {
        return { day: null, month: null };
      }
    },
    async save(warned) {
      await mkdir(dirname(file), { recursive: true });
      const next = `${file}.next`;
      await writeFile(next, `${JSON.stringify(warned)}\n`, { mode: 0o600 });
      await chmod(next, 0o600);
      await rename(next, file);
    },
  };
}

export function spendToHub(token: string, url = hubApiUrl): SpendSend {
  return async (body, signal) => {
    const response = await fetch(`${url}/spend`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body), redirect: "error", signal });
    if (response.status !== 200) await response.body?.cancel().catch(() => {});
    if (response.status === 404) throw new Error(spendOffWhy);
    if (response.status === 401) throw new Error("the hub refused his token");
    if (response.status === 400) throw new Error("the hub didn't take the totals, so the API may be older than Jarvis");
    if (response.status === 502) throw new Error("the hub couldn't send the warning to the phone");
    if (response.status !== 200) throw new Error(`the hub answered ${response.status}`);
    const told = (await response.json().catch(() => null)) as { warned?: unknown; repeat?: unknown } | null;
    return told?.warned === true || told?.repeat === true;
  };
}

function dollars(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

export function spendLine(totals: SpendTotals, limits: SpendLimits): string {
  const most = [limits.day === null ? null : `${dollars(limits.day)} a day`, limits.month === null ? null : `${dollars(limits.month)} a month`].filter((one) => one !== null);
  const warns = most.length === 0 ? "no limits set" : `warning your phone at 80% and 100% of ${most.join(" and ")}, never stopping an answer`;
  return `Spend: ${dollars(totals.day.usd)} today, ${dollars(totals.week.usd)} this week, ${dollars(totals.month.usd)} this month (London time, from the answer log); ${warns}`;
}

export type SpendWatch = { saw(text: string): void; totals(): SpendTotals; told(): Promise<void>; close(): void };

export function watchSpend(options: { book: SpendBook; limits: SpendLimits; send: SpendSend; warned: WarnedStore; note: (line: string) => void; now?: () => Date; everyMs?: number; timeoutMs?: number }): SpendWatch {
  const now = options.now ?? (() => new Date());
  const closing = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failing: string | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  let warned: Warned | null = null;

  const once = async (): Promise<boolean> => {
    warned ??= await options.warned.read();
    const totals = options.book.totals(now());
    const warn = warningDue(totals, options.limits, warned);
    let sent: boolean;
    try {
      sent = await options.send({ ...totals, limits: options.limits, warn }, AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? spendTimeoutMs)]));
    } catch (error) {
      if (closing.signal.aborted) return false;
      const why = error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time";
      if (failing === spendOffWhy && !(error instanceof Error && error.name === "Error")) return false;
      if (why !== failing && why === spendOffWhy && (options.limits.day !== null || options.limits.month !== null)) options.note(`${why}, so his spending limits can't warn your phone`);
      if (why !== failing && why !== spendOffWhy) options.note(`couldn't tell the hub his spend${warn === null ? "" : " or send its warning"}: ${why}; trying again every ${Math.max(1, Math.round((options.everyMs ?? spendEveryMs) / 60_000))} minutes`);
      failing = why;
      return false;
    }
    if (failing !== null && failing !== spendOffWhy) options.note("told the hub his spend again");
    failing = null;
    if (warn === null || !sent) return false;
    warned = afterWarning(totals, options.limits, warned, warn);
    await options.warned.save(warned).catch(() => options.note("couldn't save which spend warnings were sent, so one may come again after a restart"));
    return true;
  };

  const tell = (): Promise<void> => {
    if (running !== null) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        while (!closing.signal.aborted && (await once()));
      } while (again && !closing.signal.aborted);
    })().finally(() => {
      running = null;
    });
    return running;
  };

  const tick = () => {
    if (closing.signal.aborted) return;
    void tell().finally(() => {
      if (!closing.signal.aborted) timer = setTimeout(tick, options.everyMs ?? spendEveryMs);
    });
  };
  tick();

  return {
    saw(text) {
      const spent = spentInText(text);
      if (spent.length === 0) return;
      for (const one of spent) options.book.add(one.at, one.usd);
      void tell();
    },
    totals: () => options.book.totals(now()),
    told: () => running ?? Promise.resolve(),
    close() {
      closing.abort();
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}
