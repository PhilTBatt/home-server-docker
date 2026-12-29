import { readFile, rename, rm, writeFile } from "node:fs/promises";
import type { HubEvent } from "../events/feed.js";
import { bankHolidayOn } from "../google/holidays.js";
import { nightEndsMinutes } from "../goodnight/goodnight.js";
import { londonAt, nextDay, nextLondon, type Mode } from "../modes/modes.js";
import { saidWhen } from "../office/days.js";
import type { Asked, Reminder } from "../reminders/reminders.js";
import { clockText, londonNow } from "../trains/alerts.js";

export type DayTally = { bedtime: number | null; snoozes: Record<string, number>; trains: number; backupsOk: number; backupsFailed: number };
export type Offer = { key: string; at: string; accepted: boolean };
export type Kept = { since: string; seq: number; days: Record<string, DayTally>; offers: Offer[] };
export type PatternKind = "snooze" | "bedtime" | "trains" | "backup";
export type Pattern = { key: string; kind: PatternKind; seen: string; offer: string; at: string | null };
export type Context = { reminders: Reminder[] | null; bedtimeFrom: number | null; trainDays: string[] | null; trainReminder: number | null };
export type Action = { kind: "snooze"; id: string; minutes: number } | { kind: "done"; id: string } | { kind: "add"; asked: Asked };
export type PatternStore = { load(): Promise<Kept | "missing" | null>; save(kept: Kept): Promise<void>; removeAside?(): Promise<void> };

export const keptDays = 14;
export const keptOffersMs = 8 * 24 * 60 * 60 * 1000;
export const sameAgainMs = 7 * 24 * 60 * 60 * 1000;
export const mostSnoozeIds = 50;
export const snoozesForPattern = 3;
export const bedtimeNights = 7;
export const bedtimeAtLeast = 5;
export const bedtimeSpread = 30;
export const lateTrainDays = 4;
export const trainEarlier = 10;
export const backupDays = 2;
export const backupLookAt = 10 * 60;
export const keyPattern = /^(?:bedtime|trains|backup|snooze-[0-9a-f]{8})$/;
const byPhil = ["voice", "typed", "phone", "owner"];
const weekdays = ["mon", "tue", "wed", "thu", "fri"];
const allDays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const dayMs = 24 * 60 * 60 * 1000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
}

function isTime(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 100_000;
}

export function emptyDay(): DayTally {
  return { bedtime: null, snoozes: {}, trains: 0, backupsOk: 0, backupsFailed: 0 };
}

export function emptyKept(now: Date): Kept {
  return { since: londonNow(now).day, seq: 0, days: {}, offers: [] };
}

function readDay(value: unknown): DayTally | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "backupsFailed,backupsOk,bedtime,snoozes,trains") return null;
  const { bedtime, snoozes, trains, backupsOk, backupsFailed } = value;
  if (bedtime !== null && (typeof bedtime !== "number" || !Number.isInteger(bedtime) || bedtime < 720 || bedtime >= 2160)) return null;
  if (!isCount(trains) || !isCount(backupsOk) || !isCount(backupsFailed) || !isObject(snoozes)) return null;
  const ids = Object.entries(snoozes);
  if (ids.length > mostSnoozeIds || !ids.every(([id, count]) => /^[0-9a-f]{8}$/.test(id) && isCount(count))) return null;
  return { bedtime: bedtime as number | null, snoozes: Object.fromEntries(ids) as Record<string, number>, trains, backupsOk, backupsFailed };
}

export function readKept(text: string): Kept | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || Object.keys(parsed).sort().join(",") !== "days,offers,seq,since") return null;
  const { since, seq, days, offers } = parsed;
  if (!isDay(since) || typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0 || !isObject(days) || !Array.isArray(offers)) return null;
  const read: Record<string, DayTally> = {};
  for (const [day, tally] of Object.entries(days)) {
    const one = readDay(tally);
    if (!isDay(day) || one === null) return null;
    read[day] = one;
  }
  if (Object.keys(read).length > keptDays + 1 || offers.length > 50) return null;
  const kept: Offer[] = [];
  for (const offer of offers) {
    if (!isObject(offer) || Object.keys(offer).sort().join(",") !== "accepted,at,key") return null;
    if (typeof offer.key !== "string" || !keyPattern.test(offer.key) || !isTime(offer.at) || typeof offer.accepted !== "boolean") return null;
    kept.push({ key: offer.key, at: offer.at, accepted: offer.accepted });
  }
  return { since, seq, days: read, offers: kept };
}

export function createPatternStore(path: string): PatternStore {
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : null;
      }
      const kept = readKept(text);
      if (kept === null) await rename(path, `${path}.bad`).catch(() => {});
      return kept;
    },
    async save(kept) {
      const temporary = `${path}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(kept), { mode: 0o600 });
        await rename(temporary, path);
      } catch {
        throw new Error("Couldn't save the patterns");
      }
    },
    removeAside: () => rm(`${path}.bad`, { force: true }),
  };
}

function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - dayMs).toISOString().slice(0, 10);
}

function weekdayOf(day: string): string {
  return allDays[(new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7] as string;
}

function dayOf(kept: Kept, day: string): DayTally {
  const tally = kept.days[day] ?? emptyDay();
  kept.days[day] = tally;
  return tally;
}

export function tallyEvent(kept: Kept, event: HubEvent): boolean {
  if (event.seq <= kept.seq) return false;
  kept.seq = event.seq;
  const seen = londonNow(new Date(event.at));
  const facts = event.facts;
  switch (event.kind) {
    case "mode.switched": {
      if (facts.to !== "bedtime" || !byPhil.includes(String(facts.by))) return true;
      const evening = seen.minutes < 720 ? dayBefore(seen.day) : seen.day;
      const minutes = seen.minutes < 720 ? seen.minutes + 1440 : seen.minutes;
      const tally = dayOf(kept, evening);
      if (tally.bedtime === null) tally.bedtime = minutes;
      return true;
    }
    case "reminder.snoozed": {
      const id = String(facts.id);
      if (!/^[0-9a-f]{8}$/.test(id)) return true;
      const tally = dayOf(kept, seen.day);
      if (Object.hasOwn(tally.snoozes, id) || Object.keys(tally.snoozes).length < mostSnoozeIds) tally.snoozes[id] = Math.min((tally.snoozes[id] ?? 0) + 1, 100_000);
      return true;
    }
    case "trains.changed":
      dayOf(kept, seen.day).trains++;
      return true;
    case "backup.ran":
      if (facts.ok === true) dayOf(kept, seen.day).backupsOk++;
      else dayOf(kept, seen.day).backupsFailed++;
      return true;
    default:
      return true;
  }
}

export function prune(kept: Kept, now: Date): void {
  const today = londonNow(now).day;
  let oldest = today;
  for (let i = 1; i < keptDays; i++) oldest = dayBefore(oldest);
  for (const day of Object.keys(kept.days)) if (day < oldest || day > today) delete kept.days[day];
  if (kept.since > today) kept.since = today;
  kept.offers = kept.offers.filter((offer) => Date.parse(offer.at) + keptOffersMs > now.getTime() && Date.parse(offer.at) <= now.getTime() + 60_000);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] as number;
}

function roundTo(minutes: number, step: number): number {
  return (Math.round(minutes / step) * step) % 1440;
}

function snoozePatterns(kept: Kept, today: string, context: Context): Pattern[] {
  if (context.reminders === null) return [];
  const found: Pattern[] = [];
  for (const [day, when] of [[today, "today"], [dayBefore(today), "yesterday"]] as const) {
    for (const [id, count] of Object.entries(kept.days[day]?.snoozes ?? {})) {
      const reminder = context.reminders.find((one) => one.id === id);
      if (count < snoozesForPattern || reminder === undefined || reminder.kind !== "reminder" || found.some((one) => one.key === `snooze-${id}`)) continue;
      const offer = reminder.repeat === null ? "Move it to tomorrow, at the time it was first due." : "Skip it until its next time.";
      found.push({ key: `snooze-${id}`, kind: "snooze", seen: `Phil snoozed the reminder ${id} ${count} times ${when}.`, offer, at: null });
    }
  }
  return found;
}

function bedtimePattern(kept: Kept, today: string, context: Context): Pattern | null {
  if (context.bedtimeFrom !== null || context.reminders === null) return null;
  if (context.reminders.some((one) => one.kind === "mode" && one.mode === "bedtime" && one.repeat !== null)) return null;
  const nights: number[] = [];
  let day = today;
  for (let i = 0; i < bedtimeNights; i++) {
    day = dayBefore(day);
    const minutes = kept.days[day]?.bedtime;
    if (typeof minutes === "number") nights.push(minutes);
  }
  if (nights.length < bedtimeAtLeast) return null;
  const middle = median(nights);
  if (nights.some((minutes) => Math.abs(minutes - middle) > bedtimeSpread)) return null;
  const at = roundTo(middle, 15);
  return { key: "bedtime", kind: "bedtime", seen: `Phil switched to bedtime himself at about ${clockText(at)} on ${nights.length} of the last ${bedtimeNights} nights.`, offer: `Switch to bedtime every night at ${clockText(at)} by itself, on a timer he can cancel.`, at: clockText(at) };
}

export const leaveEarlierText = "Trains have been late lately: time to leave";

export function trainRepeat(days: string[]): "weekdays" | "daily" | null {
  if (days.length === 7) return "daily";
  if (days.length === 5 && weekdays.every((one) => days.includes(one))) return "weekdays";
  return null;
}

function trainPattern(kept: Kept, today: string, context: Context): Pattern | null {
  if (context.trainDays === null || context.trainReminder === null || context.reminders === null) return null;
  const repeat = trainRepeat(context.trainDays);
  if (repeat === null || context.trainReminder < trainEarlier) return null;
  if (context.reminders.some((one) => one.kind === "reminder" && one.repeat === repeat && one.text === leaveEarlierText)) return null;
  const alertDays: string[] = [];
  let day = today;
  for (let i = 0; i < 14 && alertDays.length < lateTrainDays && day >= kept.since; i++, day = dayBefore(day)) {
    if (!context.trainDays.includes(weekdayOf(day)) || (bankHolidayOn(day) !== null && (kept.days[day]?.trains ?? 0) === 0)) continue;
    if (day === today && (kept.days[day]?.trains ?? 0) === 0) continue;
    alertDays.push(day);
  }
  if (alertDays.length < lateTrainDays || !alertDays.every((one) => (kept.days[one]?.trains ?? 0) > 0)) return null;
  const at = clockText(context.trainReminder - trainEarlier);
  return { key: "trains", kind: "trains", seen: `A train Phil's alerts watch was late, cancelled or moved on each of his last ${lateTrainDays} train days.`, offer: `A reminder at ${at} on ${repeat === "daily" ? "every day" : "weekdays"}, ${trainEarlier} minutes before his train reminder, to leave a bit earlier.`, at };
}

function backupPattern(kept: Kept, today: string): Pattern | null {
  const days: string[] = [];
  let day = today;
  for (let i = 0; i < backupDays; i++) {
    day = dayBefore(day);
    days.push(day);
  }
  if (days.some((one) => one < kept.since)) return null;
  if (days.some((one) => (kept.days[one]?.backupsOk ?? 0) > 0)) return null;
  const failed = days.some((one) => (kept.days[one]?.backupsFailed ?? 0) > 0);
  const usual = Object.entries(kept.days).some(([one, tally]) => !days.includes(one) && one < today && tally.backupsOk > 0);
  if (!failed && !usual) return null;
  return { key: "backup", kind: "backup", seen: failed ? `The backup failed, and none ran well, on the last ${backupDays} days.` : `No backup ran on the last ${backupDays} days, though they ran before that.`, offer: `A reminder at ${clockText(backupLookAt)} to look at the backup.`, at: clockText(backupLookAt) };
}

export function findPatterns(kept: Kept, now: Date, context: Context): Pattern[] {
  const today = londonNow(now).day;
  const found = [...snoozePatterns(kept, today, context), bedtimePattern(kept, today, context), trainPattern(kept, today, context), backupPattern(kept, today)];
  return found.filter((one): one is Pattern => one !== null);
}

export function offeredToday(kept: Kept, now: Date): Offer | null {
  const today = londonNow(now).day;
  return kept.offers.find((offer) => londonNow(new Date(offer.at)).day === today) ?? null;
}

export function recentlyOffered(kept: Kept, key: string, now: Date): boolean {
  return kept.offers.some((offer) => offer.key === key && now.getTime() - Date.parse(offer.at) < sameAgainMs);
}

export function blockedBy(kept: Kept, now: Date, mode: Mode | null): "bedtime" | "guest" | "offered today" | null {
  if (mode === "bedtime" || mode === "guest") return mode;
  return offeredToday(kept, now) === null ? null : "offered today";
}

function sameMinutesTomorrow(reminder: Reminder, now: Date): number {
  const { day } = londonNow(now);
  const { minutes } = londonNow(new Date(Date.parse(reminder.first)));
  const at = londonAt(minutes >= nightEndsMinutes && saidWhen("tomorrow", now) === "today" ? day : nextDay(day), minutes);
  return Math.max(1, Math.ceil((at.getTime() - now.getTime()) / 60_000));
}

export function actionFor(pattern: Pattern, now: Date, context: Context): Action | null {
  if (pattern.kind === "snooze") {
    const id = pattern.key.slice("snooze-".length);
    const reminder = context.reminders?.find((one) => one.id === id);
    if (reminder === undefined || reminder.kind !== "reminder") return null;
    return reminder.repeat === null ? { kind: "snooze", id, minutes: sameMinutesTomorrow(reminder, now) } : { kind: "done", id };
  }
  if (pattern.kind === "bedtime") {
    const match = /^(\d\d):(\d\d)$/.exec(pattern.at ?? "");
    if (match === null) return null;
    const at = nextLondon(now, Number(match[1]) * 60 + Number(match[2]));
    return { kind: "add", asked: { text: "Bedtime", at, repeat: "daily", urgent: false, kind: "mode", mode: "bedtime" } };
  }
  if (pattern.kind === "trains") {
    if (context.trainDays === null || context.trainReminder === null) return null;
    const repeat = trainRepeat(context.trainDays);
    if (repeat === null) return null;
    let at = nextLondon(now, context.trainReminder - trainEarlier);
    for (let i = 0; i < 8 && !context.trainDays.includes(weekdayOf(londonNow(at).day)); i++) at = nextLondon(new Date(at.getTime() + 60_000), context.trainReminder - trainEarlier);
    return { kind: "add", asked: { text: leaveEarlierText, at, repeat, urgent: false, kind: "reminder", mode: null } };
  }
  return { kind: "add", asked: { text: "Look at the backup: it hasn't run well lately", at: nextLondon(now, backupLookAt), repeat: null, urgent: false, kind: "reminder", mode: null } };
}
