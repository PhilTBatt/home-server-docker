import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { cleanText } from "../deals/source.js";
import { londonNow } from "../trains/alerts.js";

export type Countdown = { id: string; name: string; date: string; createdAt: string };
export type CountdownView = Countdown & { days: number };
export type CountdownsView = { today: string; most: number; countdowns: CountdownView[]; damaged?: true };
export type CountdownAsk = { name: string; date: string } | { name: string; day: number; month: number | null };
export type CountdownSet = { set: true; countdown: CountdownView } | { set: false; countdown: CountdownView } | { refused: string };
export type CountdownNote = (facts: Record<string, string | number>, line: string) => void;
export type Countdowns = {
  view(at: Date): Promise<CountdownsView>;
  add(asked: CountdownAsk, at: Date): Promise<CountdownSet>;
  cancel(id: string, at: Date): Promise<CountdownView | null>;
};

export const countdownsFile = "/data/countdowns.json";
export const mostCountdowns = 20;
export const nameMost = 40;
export const aheadMostDays = 1100;
export const countdownFileMostBytes = 32 * 1024;
export const idPattern = /^[0-9a-f]{8}$/;
export const datePattern = /^\d{4}-\d\d-\d\d$/;

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const dayMs = 86_400_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function countdownName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = cleanText(value, nameMost + 1);
  const length = [...name].length;
  return length < 1 || length > nameMost ? null : name;
}

export function realDate(text: unknown): text is string {
  if (typeof text !== "string" || !datePattern.test(text)) return false;
  const at = new Date(`${text}T00:00:00Z`);
  return Number.isFinite(at.getTime()) && at.toISOString().slice(0, 10) === text;
}

function dateOf(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / dayMs);
}

export function nextDate(day: number, month: number | null, today: string): string | null {
  const [year, thisMonth] = today.split("-").map(Number);
  if (month !== null) {
    for (let ahead = 0; ahead <= 4; ahead++) {
      const date = dateOf(year + ahead, month, day);
      if (realDate(date) && date > today) return date;
    }
    return null;
  }
  for (let ahead = 0; ahead <= 13; ahead++) {
    const index = thisMonth - 1 + ahead;
    const date = dateOf(year + Math.floor(index / 12), (index % 12) + 1, day);
    if (realDate(date) && date > today) return date;
  }
  return null;
}

export function dateFor(asked: CountdownAsk, today: string): string | { refused: string } {
  const date = "date" in asked ? asked.date : nextDate(asked.day, asked.month, today);
  if (date === null || !realDate(date)) return { refused: "That day doesn't exist in the next few years" };
  if (date < today) return { refused: "That date has already gone" };
  if (daysBetween(today, date) > aheadMostDays) return { refused: `A countdown can be at most ${aheadMostDays} days ahead` };
  return date;
}

export function readCountdown(value: unknown): Countdown | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "createdAt,date,id,name") return null;
  const name = countdownName(value.name);
  if (typeof value.id !== "string" || !idPattern.test(value.id) || name === null || name !== value.name || !realDate(value.date)) return null;
  if (typeof value.createdAt !== "string" || !atPattern.test(value.createdAt) || !Number.isFinite(Date.parse(value.createdAt))) return null;
  return { id: value.id, name, date: value.date, createdAt: value.createdAt };
}

export function readCountdownFile(text: string): Countdown[] | null {
  if (text.length > countdownFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "countdowns" || !Array.isArray(value.countdowns) || value.countdowns.length > mostCountdowns) return null;
  const kept: Countdown[] = [];
  for (const one of value.countdowns) {
    const countdown = readCountdown(one);
    if (countdown === null || kept.some((other) => other.id === countdown.id)) return null;
    kept.push(countdown);
  }
  return kept;
}

export function stillCounting(list: readonly Countdown[], today: string): Countdown[] {
  return list.filter((one) => one.date >= today);
}

export function countdownView(list: readonly Countdown[], at: Date): CountdownsView {
  const today = londonNow(at).day;
  const countdowns = stillCounting(list, today)
    .map((one) => ({ ...one, days: daysBetween(today, one.date) }))
    .sort((a, b) => (a.date === b.date ? a.name.localeCompare(b.name) : a.date < b.date ? -1 : 1));
  return { today, most: mostCountdowns, countdowns };
}

function newId(): string {
  return randomBytes(4).toString("hex");
}

export class CountdownFileBad extends Error {
  constructor() {
    super("the countdowns' file is bad");
  }
}

export function createCountdowns(options: { file?: string; note?: CountdownNote; save?: (file: string, text: string) => Promise<void>; makeId?: () => string } = {}): Countdowns {
  const file = options.file ?? countdownsFile;
  const makeId = options.makeId ?? newId;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let list: Countdown[] | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const write = (next: Countdown[]) => save(file, `${JSON.stringify({ countdowns: next })}\n`);
  const loaded = async (at: Date): Promise<Countdown[]> => {
    const today = londonNow(at).day;
    if (list === null) {
      let text: string | null = null;
      let unreadable = false;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
      }
      const read = text === null ? [] : readCountdownFile(text);
      if (unreadable || read === null) {
        if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, unreadable ? "the countdowns couldn't be read, so none show and none can be set until the file is fixed" : "the countdowns' file wasn't the right shape, so none show and none can be set until it's fixed or removed");
        bad = true;
        return [];
      }
      bad = false;
      list = read;
      options.note?.({ event: "loaded", countdowns: read.length }, "the countdowns were read");
    }
    const kept = stillCounting(list, today);
    if (kept.length < list.length) {
      const gone = list.length - kept.length;
      list = kept;
      try {
        await write(kept);
        options.note?.({ event: "gone", gone, countdowns: kept.length }, "countdowns whose day has passed were removed");
      } catch {
        options.note?.({ event: "gone not saved", gone }, "countdowns whose day has passed couldn't be removed from the file");
      }
    }
    return list;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const viewOf = (one: Countdown, at: Date): CountdownView => ({ ...one, days: daysBetween(londonNow(at).day, one.date) });
  return {
    view(at) {
      return inTurn(async () => {
        const view = countdownView(await loaded(at), at);
        return bad ? { ...view, damaged: true } : view;
      });
    },
    add(asked, at) {
      return inTurn(async () => {
        const before = await loaded(at);
        if (bad) throw new CountdownFileBad();
        const name = countdownName(asked.name);
        if (name === null) return { refused: `A countdown's name must be 1 to ${nameMost} characters once hidden characters are taken out` };
        const today = londonNow(at).day;
        const date = dateFor(asked, today);
        if (typeof date !== "string") return date;
        const same = before.find((one) => one.date === date && one.name.toLowerCase() === name.toLowerCase());
        if (same !== undefined) return { set: false, countdown: viewOf(same, at) };
        if (before.length >= mostCountdowns) return { refused: `${mostCountdowns} countdowns are already set, the most at once: cancel one first` };
        let id = makeId();
        while (!idPattern.test(id) || before.some((one) => one.id === id)) id = newId();
        const countdown: Countdown = { id, name, date, createdAt: at.toISOString() };
        const after = [...before, countdown];
        await write(after);
        list = after;
        options.note?.({ event: "set", id, days: daysBetween(today, date), countdowns: after.length }, "countdown set");
        return { set: true, countdown: viewOf(countdown, at) };
      });
    },
    cancel(id, at) {
      return inTurn(async () => {
        const before = await loaded(at);
        if (bad) throw new CountdownFileBad();
        const found = before.find((one) => one.id === id);
        if (found === undefined) return null;
        const after = before.filter((one) => one.id !== id);
        await write(after);
        list = after;
        options.note?.({ event: "cancelled", id, countdowns: after.length }, "countdown cancelled");
        return viewOf(found, at);
      });
    },
  };
}
