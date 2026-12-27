import { bankHolidayOn } from "../google/holidays.js";
import { clockText, londonNow } from "../trains/alerts.js";

export type DayFacts = { bedtimeFrom: number | null; bedtimeUntil: number | null; morningAt: number | null; morningDays: readonly string[]; out: { from: number; to: number } | null; officeDay(day: string, weekday: string): boolean };
export type Where = "up" | "asleep" | "out";
export type Suggestion = { startAt: string; startClock: string; doneAt: string; doneClock: string; why: "up" | "home"; line: string };
export type QuietTiming = { later: boolean; line: string; suggest: Suggestion | null };
export type PrintTiming = { minutes: number; doneAt: string; doneClock: string; lands: Where; line: string; overnight: boolean; suggest: Suggestion | null; quiet: QuietTiming | null };

export const stepMinutes = 5;
export const lookAheadMinutes = 36 * 60;
export const mostMinutes = 100_000;
export const eveningFrom = 12 * 60;
const minute = 60_000;
const dayMs = 24 * 60 * minute;

export function wakeAt(weekday: string, facts: DayFacts, dayOff = false): number | null {
  return !dayOff && facts.morningAt !== null && facts.morningDays.includes(weekday) ? facts.morningAt : facts.bedtimeUntil;
}

export function whereAt(at: number, facts: DayFacts): Where {
  const london = londonNow(new Date(at));
  const wake = wakeAt(london.weekday, facts, bankHolidayOn(london.day) !== null && !facts.officeDay(london.day, london.weekday));
  const from = facts.bedtimeFrom;
  if (from !== null && wake !== null) {
    if (from >= eveningFrom ? london.minutes >= from || london.minutes < wake : london.minutes >= from && london.minutes < wake) return "asleep";
  }
  if (facts.out !== null && london.minutes >= facts.out.from && london.minutes < facts.out.to && facts.officeDay(london.day, london.weekday)) return "out";
  return "up";
}

export function runsOvernight(from: number, minutes: number, facts: DayFacts): boolean {
  for (let passed = 0; passed <= minutes; passed += stepMinutes) if (whereAt(from + passed * minute, facts) === "asleep") return true;
  return whereAt(from + minutes * minute, facts) === "asleep";
}

function clock(at: number): string {
  return clockText(londonNow(new Date(at)).minutes);
}

export function inBedtime(at: number, facts: Pick<DayFacts, "bedtimeFrom" | "bedtimeUntil">): boolean {
  const { bedtimeFrom: from, bedtimeUntil: until } = facts;
  if (from === null || until === null) return false;
  const minutes = londonNow(new Date(at)).minutes;
  return from >= until ? minutes >= from || minutes < until : minutes >= from && minutes < until;
}

function crossesBedtime(facts: DayFacts): (start: number, end: number) => boolean {
  const known = new Map<number, boolean>();
  const bedtime = (at: number) => {
    const found = known.get(at) ?? inBedtime(at, facts);
    known.set(at, found);
    return found;
  };
  return (start, end) => {
    for (let at = start; at < end; at += stepMinutes * minute) if (bedtime(at)) return true;
    return bedtime(end);
  };
}

function startAfter(now: number, length: number, facts: DayFacts, fits: (start: number) => boolean): Suggestion | null {
  const first = Math.ceil(now / (stepMinutes * minute)) * stepMinutes * minute;
  for (let start = first + stepMinutes * minute; start <= now + lookAheadMinutes * minute; start += stepMinutes * minute) {
    if (whereAt(start, facts) !== "up" || whereAt(start + length, facts) !== "up" || !fits(start)) continue;
    const before = whereAt(start + length - stepMinutes * minute, facts);
    const why = before === "out" ? "home" : "up";
    const startClock = clock(start);
    const doneClock = clock(start + length);
    return { startAt: new Date(start).toISOString(), startClock, doneAt: new Date(start + length).toISOString(), doneClock, why, line: `Start at ${startClock} and it's done at ${doneClock}, when you're ${why}` };
  }
  return null;
}

function quietTiming(now: number, length: number, facts: DayFacts, plain: Pick<PrintTiming, "line" | "doneClock" | "suggest">): QuietTiming | null {
  const crosses = crossesBedtime(facts);
  const later = crosses(now, now + length);
  const suggested = plain.suggest;
  const slowed = suggested !== null && crosses(Date.parse(suggested.startAt), Date.parse(suggested.doneAt));
  if (!later && !slowed) return null;
  const clear = length >= dayMs ? null : startAfter(now, length, facts, (start) => !crosses(start, start + length));
  const late = suggested === null ? null : { ...suggested, line: `Start at ${suggested.startClock} and it's done some time after ${suggested.doneClock}, as Quiet slows it at bedtime` };
  return { later, line: later ? `Done some time after ${plain.doneClock}, as Quiet slows it at bedtime` : plain.line, suggest: clear ?? late };
}

export function planPrint(now: number, minutes: number, facts: DayFacts): PrintTiming | null {
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > mostMinutes || !Number.isFinite(now)) return null;
  const length = Math.round(minutes) * minute;
  const done = now + length;
  const lands = whereAt(done, facts);
  const doneClock = clock(done);
  const line = lands === "up" ? `Done about ${doneClock}` : `Done about ${doneClock}, ${lands === "asleep" ? "while you're asleep" : "while you're out"}`;
  const suggest = lands === "up" ? null : startAfter(now, length, facts, () => true);
  return { minutes: Math.round(minutes), doneAt: new Date(done).toISOString(), doneClock, lands, line, overnight: runsOvernight(now, Math.round(minutes), facts), suggest, quiet: quietTiming(now, length, facts, { line, doneClock, suggest }) };
}

export type TimingSources = { modes: { bedtimeFrom: number | null; bedtimeUntil: number | null } | null; morning: { at: number; days: readonly string[] } | null; leave: number | null; back: number | null; officeDay: ((day: string, weekday: string) => boolean) | null };

export function dayFacts(sources: TimingSources): DayFacts {
  const out = sources.officeDay !== null && sources.leave !== null && sources.back !== null && sources.back > sources.leave ? { from: sources.leave, to: sources.back } : null;
  return { bedtimeFrom: sources.modes?.bedtimeFrom ?? null, bedtimeUntil: sources.modes?.bedtimeUntil ?? null, morningAt: sources.morning?.at ?? null, morningDays: sources.morning?.days ?? [], out, officeDay: sources.officeDay ?? (() => false) };
}
