import { clockText, londonNow } from "../trains/alerts.js";

export type DayFacts = { bedtimeFrom: number | null; bedtimeUntil: number | null; morningAt: number | null; morningDays: readonly string[]; out: { from: number; to: number } | null; officeDay(day: string, weekday: string): boolean };
export type Where = "up" | "asleep" | "out";
export type Suggestion = { startAt: string; startClock: string; doneAt: string; doneClock: string; why: "up" | "home"; line: string };
export type PrintTiming = { minutes: number; doneAt: string; doneClock: string; lands: Where; line: string; overnight: boolean; suggest: Suggestion | null };

export const stepMinutes = 5;
export const lookAheadMinutes = 36 * 60;
export const mostMinutes = 100_000;
export const eveningFrom = 12 * 60;
const minute = 60_000;

export function wakeAt(weekday: string, facts: DayFacts): number | null {
  return facts.morningAt !== null && facts.morningDays.includes(weekday) ? facts.morningAt : facts.bedtimeUntil;
}

export function whereAt(at: number, facts: DayFacts): Where {
  const london = londonNow(new Date(at));
  const wake = wakeAt(london.weekday, facts);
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

export function planPrint(now: number, minutes: number, facts: DayFacts): PrintTiming | null {
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > mostMinutes || !Number.isFinite(now)) return null;
  const length = Math.round(minutes) * minute;
  const done = now + length;
  const lands = whereAt(done, facts);
  const base = { minutes: Math.round(minutes), doneAt: new Date(done).toISOString(), doneClock: clock(done), lands, overnight: runsOvernight(now, Math.round(minutes), facts) };
  if (lands === "up") return { ...base, line: `Done about ${base.doneClock}`, suggest: null };
  const line = `Done about ${base.doneClock}, ${lands === "asleep" ? "while you're asleep" : "while you're out"}`;
  const first = Math.ceil(now / (stepMinutes * minute)) * stepMinutes * minute;
  for (let start = first + stepMinutes * minute; start <= now + lookAheadMinutes * minute; start += stepMinutes * minute) {
    if (whereAt(start, facts) !== "up" || whereAt(start + length, facts) !== "up") continue;
    const before = whereAt(start + length - stepMinutes * minute, facts);
    const why = before === "out" ? "home" : "up";
    const startClock = clock(start);
    const doneClock = clock(start + length);
    return { ...base, line, suggest: { startAt: new Date(start).toISOString(), startClock, doneAt: new Date(start + length).toISOString(), doneClock, why, line: `Start at ${startClock} and it's done at ${doneClock}, when you're ${why}` } };
  }
  return { ...base, line, suggest: null };
}

export type TimingSources = { modes: { bedtimeFrom: number | null; bedtimeUntil: number | null } | null; morning: { at: number; days: readonly string[] } | null; leave: number | null; back: number | null; officeDay: ((day: string, weekday: string) => boolean) | null };

export function dayFacts(sources: TimingSources): DayFacts {
  const out = sources.officeDay !== null && sources.leave !== null && sources.back !== null && sources.back > sources.leave ? { from: sources.leave, to: sources.back } : null;
  return { bedtimeFrom: sources.modes?.bedtimeFrom ?? null, bedtimeUntil: sources.modes?.bedtimeUntil ?? null, morningAt: sources.morning?.at ?? null, morningDays: sources.morning?.days ?? [], out, officeDay: sources.officeDay ?? (() => false) };
}
