import { readFile, rename, writeFile } from "node:fs/promises";
import { nightEndsMinutes } from "../goodnight/goodnight.js";
import { bankHolidayOn } from "../google/holidays.js";
import { dayNames, londonNow } from "../trains/alerts.js";

export const officeWhens = ["today", "tomorrow"] as const;
export const mostOneOffs = 4;

export type OfficeWhen = (typeof officeWhens)[number];
export type OfficeSettings = { days: string[] };
export type OneOff = { day: string; office: boolean };
export type OfficeDay = { day: string; weekday: string; office: boolean; oneOff: boolean };
export type OfficeView = { days: string[]; today: OfficeDay; tomorrow: OfficeDay; oneOffs: OneOff[] };
export type OfficeStore = { load(): Promise<OneOff[] | "missing" | null>; save(oneOffs: OneOff[]): Promise<void> };
export type OfficeLog = { info?: (fields: Record<string, unknown>, message: string) => void; warn?: (fields: Record<string, unknown>, message: string) => void };
export type OfficeAnswer = { view: OfficeView; changed: boolean; day: OfficeDay };
export type OfficeDays = { load(now: Date): Promise<void>; view(now: Date): OfficeView; officeToday(now: Date): boolean; set(when: OfficeWhen, office: boolean, now: Date): Promise<OfficeAnswer> };

export function isOfficeWhen(value: unknown): value is OfficeWhen {
  return typeof value === "string" && (officeWhens as readonly string[]).includes(value);
}

export function nextDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
}

export function weekdayOf(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return dayNames[(new Date(Date.UTC(year, month - 1, date)).getUTCDay() + 6) % 7];
}

export function usuallyIn(days: readonly string[], day: string): boolean {
  return days.includes(weekdayOf(day)) && bankHolidayOn(day) === null;
}

export function saidWhen(when: OfficeWhen, now: Date): OfficeWhen {
  return when === "tomorrow" && londonNow(now).minutes < nightEndsMinutes ? "today" : when;
}

function isDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
}

export function readOneOffs(text: string): OneOff[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const list = (parsed as Record<string, unknown>).oneOffs;
  if (!Array.isArray(list) || list.length > mostOneOffs) return null;
  const read: OneOff[] = [];
  for (const one of list) {
    if (typeof one !== "object" || one === null || Array.isArray(one)) return null;
    const fields = one as Record<string, unknown>;
    if (Object.keys(fields).some((key) => key !== "day" && key !== "office")) return null;
    if (!isDay(fields.day) || typeof fields.office !== "boolean" || read.some((kept) => kept.day === fields.day)) return null;
    read.push({ day: fields.day, office: fields.office });
  }
  return read;
}

export function createOfficeStore(path: string): OfficeStore {
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return "missing";
        await rename(path, `${path}.bad`).catch(() => {});
        return null;
      }
      const oneOffs = readOneOffs(text);
      if (oneOffs === null) await rename(path, `${path}.bad`).catch(() => {});
      return oneOffs;
    },
    async save(oneOffs) {
      const temporary = `${path}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify({ oneOffs }), { mode: 0o600 });
        await rename(temporary, path);
      } catch {
        throw new Error("Couldn't save the one-off day");
      }
    },
  };
}

export function createOfficeDays(options: { settings: OfficeSettings; store: OfficeStore; log?: OfficeLog }): OfficeDays {
  const { settings, store, log } = options;
  let oneOffs: OneOff[] = [];
  let turn: Promise<unknown> = Promise.resolve();

  const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
    const mine = turn.then(run, run);
    turn = mine.catch(() => undefined);
    return mine;
  };
  const current = (today: string) => oneOffs.filter((one) => one.day >= today);
  const usual = (day: string) => usuallyIn(settings.days, day);
  const dayOf = (day: string): OfficeDay => {
    const kept = oneOffs.find((one) => one.day === day);
    return { day, weekday: weekdayOf(day), office: kept?.office ?? usual(day), oneOff: kept !== undefined };
  };
  const view = (now: Date): OfficeView => {
    const today = londonNow(now).day;
    return { days: [...settings.days], today: dayOf(today), tomorrow: dayOf(nextDay(today)), oneOffs: current(today) };
  };

  return {
    async load(now) {
      const saved = await store.load().catch(() => null);
      if (saved === null) log?.warn?.({}, "the saved one-off days couldn't be read, so they were moved to office-days.json.bad and none are kept");
      const today = londonNow(now).day;
      oneOffs = saved === null || saved === "missing" ? [] : saved.filter((one) => one.day >= today);
      log?.info?.({ office: { days: settings.days.length, oneOffs: oneOffs.length } }, "office days at start");
    },
    view,
    officeToday(now) {
      return dayOf(londonNow(now).day).office;
    },
    set: (when, office, now) => inTurn(async () => {
      const today = londonNow(now).day;
      const day = when === "today" ? today : nextDay(today);
      const before = dayOf(day);
      const others = current(today).filter((one) => one.day !== day);
      const next = office === usual(day) ? others : [...others, { day, office }].sort((a, b) => a.day.localeCompare(b.day));
      const changed = before.office !== office;
      if (changed || next.length !== oneOffs.length) {
        await store.save(next);
        oneOffs = next;
        log?.info?.({ office: { when, office, oneOffs: next.length } }, "a one-off day was set");
      }
      return { view: view(now), changed, day: dayOf(day) };
    }),
  };
}
