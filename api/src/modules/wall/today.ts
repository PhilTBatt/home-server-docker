import type { Audience, EventKind, FeedAnswer } from "../events/feed.js";
import { londonNow } from "../trains/alerts.js";

export const mostToday = 200;
export const shortestSpan = 60;

export type TodayEvent = { seq: number; kind: EventKind; title: string; time: string; minute: number };
export type TodayHour = { text: string; minute: number };
export type TodayPage = { kind: "today"; day: string; now: string; span: number; hours: TodayHour[]; events: TodayEvent[]; more: number; reach: Audience };

function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function londonAt(day: string, minutes: number): number | null {
  const base = Date.parse(`${day}T00:00:00Z`) + minutes * 60_000;
  for (const at of [base - 3_600_000, base]) {
    const there = londonNow(new Date(at));
    if (there.day === day && there.minutes === minutes) return at;
  }
  return null;
}

export function midnightOf(day: string): number {
  return londonAt(day, 0) ?? Date.parse(`${day}T00:00:00Z`);
}

export function todayPage(answer: Pick<FeedAnswer, "day" | "events" | "more">, reach: Audience, now: Date): TodayPage {
  const start = midnightOf(answer.day);
  const minuteOf = (ms: number) => Math.max(0, Math.min(1500, Math.floor((ms - start) / 60_000)));
  const events = answer.events.map((event) => ({ seq: event.seq, kind: event.kind, title: event.title, time: clock(londonNow(new Date(event.at)).minutes), minute: minuteOf(Date.parse(event.at)) }));
  const span = Math.max(shortestSpan, minuteOf(now.getTime()), events.at(-1)?.minute ?? 0);
  const hours = [0, 360, 720, 1080].flatMap((minutes) => {
    const at = londonAt(answer.day, minutes);
    return at === null ? [] : [{ text: clock(minutes), minute: minuteOf(at) }];
  });
  return { kind: "today", day: answer.day, now: clock(londonNow(now).minutes), span, hours, events, more: answer.more, reach };
}
