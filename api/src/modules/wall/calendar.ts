import type { SourceState } from "../beszel/types.js";
import { addDays, londonDay, londonZone, type CalendarEvent, type CalendarRead, type EventKind } from "../google/calendar.js";
import type { GoogleAccountId } from "../google/settings.js";

export const wallCalendarDays = 4;
export const wallEventsPerDay = 6;
export const slotEventsMost = 4;

export type CalendarPageEvent = { time: string | null; until: string | null; title: string | null; kind: EventKind; tentative: boolean; account: GoogleAccountId; multiDay: boolean };
export type CalendarPageDay = { date: string; events: CalendarPageEvent[]; more: number };
export type CalendarPage = { kind: "calendar"; source: SourceState; at: string | null; guest: boolean; today: string; accounts: { id: GoogleAccountId; label: string | null; state: "ok" | "failed" | "no-access" }[]; days: CalendarPageDay[] };
export type CalendarSlot = { kind: "calendar-slot"; state: "ok" | "failed"; why: string | null; guest: boolean; events: { time: string | null; until: string | null; title: string | null; kind: EventKind; tentative: boolean; now: boolean }[]; more: number; tomorrow: number };

const londonClock = new Intl.DateTimeFormat("en-GB", { timeZone: londonZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function clockOf(iso: string): string {
  return londonClock.format(new Date(iso));
}

function pageEvent(event: CalendarEvent, date: string, guest: boolean): CalendarPageEvent {
  if (event.allDay) return { time: null, until: null, title: guest ? null : event.title, kind: event.kind, tentative: event.tentative, account: event.account, multiDay: event.start < date || event.end > addDays(date, 1) };
  const startDay = londonDay(new Date(event.start));
  const endDay = londonDay(new Date(event.end));
  return { time: startDay < date ? null : clockOf(event.start), until: endDay > date ? null : clockOf(event.end), title: guest ? null : event.title, kind: event.kind, tentative: event.tentative, account: event.account, multiDay: startDay !== endDay };
}

export function calendarPage(read: CalendarRead, guest: boolean): CalendarPage {
  return {
    kind: "calendar",
    source: read.source,
    at: read.at,
    guest,
    today: read.today,
    accounts: read.accounts.map((one) => ({ id: one.id, label: guest ? null : one.label, state: one.state })),
    days: read.days.slice(0, wallCalendarDays).map((day) => ({ date: day.date, events: day.events.slice(0, wallEventsPerDay).map((event) => pageEvent(event, day.date, guest)), more: day.more + Math.max(0, day.events.length - wallEventsPerDay) })),
  };
}

export function calendarSlot(read: CalendarRead, guest: boolean, now: Date): CalendarSlot {
  const today = read.days.find((day) => day.date === read.today);
  const tomorrow = read.days.find((day) => day.date === addDays(read.today, 1));
  const left = (today?.events ?? []).filter((event) => event.allDay || Date.parse(event.end) > now.getTime());
  const events = left.slice(0, slotEventsMost).map((event) => {
    const shown = pageEvent(event, read.today, guest);
    return { time: shown.time, until: shown.until, title: shown.title, kind: shown.kind, tentative: shown.tentative, now: !event.allDay && Date.parse(event.start) <= now.getTime() };
  });
  return { kind: "calendar-slot", state: read.source.state === "ok" ? "ok" : "failed", why: read.source.state === "ok" ? null : read.source.why, guest, events, more: Math.max(0, left.length - slotEventsMost) + (today?.more ?? 0), tomorrow: (tomorrow?.events.length ?? 0) + (tomorrow?.more ?? 0) };
}
