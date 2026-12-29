import { cutWhole } from "../../unseen.js";
import { londonDay, type CalendarEvent, type CalendarRead } from "../google/calendar.js";
import { clockIn } from "../google/day-facts.js";
import { bankHolidayOn } from "../google/holidays.js";
import { tillWords } from "../look/pages/home.js";
import { within } from "../look/parts.js";
import type { Reminder } from "../reminders/reminders.js";
import { minutesUntil } from "../rtt/clock.js";
import type { MyRow, MyTrain, MyTrainAsk } from "../trains/my-train.js";

export type WidgetRow = { leaves: string; expected: string | null; late: number | null; delayed: boolean; cancelled: boolean; bus: boolean; platform: string | null };
export type WidgetTrain =
  | { state: "failed"; checked: string | null }
  | { state: "none"; way: "out" | "home"; cancelled: string[]; last: string | null; gone: boolean }
  | ({ state: "ok"; way: "out" | "home"; checked: string | null; goes: string; onIt: boolean; platformWas: string | null; leaveBy: string | null; before: string[]; after: WidgetRow[] } & WidgetRow);
export type WidgetItem = { kind: "event" | "reminder"; title: string; when: string; on: boolean; till: string | null };
export type WidgetToday = { state: "ok" | "failed" | "off"; items: WidgetItem[]; more: number; tomorrow: string | null };
export type WidgetAnswer = { at: string; day: string; again: number; hidden: "guest" | "lockdown" | null; talk: boolean; off: string | null; train: WidgetTrain | null; today: WidgetToday | null };
export type WidgetParts = {
  guest: () => boolean;
  locked: () => boolean;
  talk: boolean;
  office: (now: Date) => boolean;
  isIn?: () => boolean | null;
  train?: (now: Date, ask: MyTrainAsk) => Promise<MyTrain>;
  calendar?: () => Promise<CalendarRead>;
  reminders?: () => readonly Reminder[];
};

export const readMs = 7_000;
export const titleMost = 80;
export const itemsMost = 8;
export const afterMost = 2;
export const usualAgain = 300;
export const soonAgain = 120;
export const soonMinutes = 75;
const minuteMs = 60_000;

const rowOf = (row: MyRow): WidgetRow => ({ leaves: row.leaves, expected: row.expected, late: row.late, delayed: row.delayed, cancelled: row.cancelled, bus: row.bus, platform: row.platform });
const goesIn = (row: Pick<MyRow, "leaves" | "expected">, now: Date) => minutesUntil(now, row.expected ?? row.leaves) ?? 0;

export function trainOf(my: MyTrain | null, now: Date): WidgetTrain {
  if (my === null || my.state === "failed") return { state: "failed", checked: my?.checked ?? null };
  const cancelled = my.board.filter((row) => row.cancelled && goesIn(row, now) >= 0);
  const train = my.train;
  if (my.state === "empty" || train === null) return { state: "none", way: my.way, cancelled: cancelled.map((row) => row.leaves), last: my.last, gone: my.lastGone === true };
  const before = cancelled.filter((row) => goesIn(row, now) < goesIn({ leaves: train.leaves, expected: null }, now)).map((row) => row.leaves);
  return { state: "ok", way: my.way, checked: my.checked, goes: new Date(Math.floor(now.getTime() / minuteMs) * minuteMs + goesIn(train, now) * minuteMs).toISOString(), onIt: train.onIt, platformWas: train.platformWas, leaveBy: train.onIt ? null : train.leaveBy, before, after: my.after.slice(0, afterMost).map(rowOf), ...rowOf(train) };
}

function eventItem(event: CalendarEvent, now: Date): WidgetItem {
  const start = new Date(event.start);
  const on = !event.allDay && start.getTime() <= now.getTime();
  const when = event.allDay ? "All day" : londonDay(start) !== londonDay(now) ? tillWords(event.end, now) : clockIn(event.start);
  return { kind: "event", title: cutWhole(event.title ?? "Busy", titleMost), when, on, till: event.allDay ? null : event.end };
}

function remindersOf(reminders: readonly Reminder[], now: Date): { at: number; item: WidgetItem }[] {
  return reminders.flatMap((reminder) => {
    const at = Date.parse(reminder.snoozedTo ?? reminder.at ?? "");
    if (reminder.kind !== "reminder" || !(at > now.getTime()) || londonDay(new Date(at)) !== londonDay(now)) return [];
    return [{ at, item: { kind: "reminder" as const, title: cutWhole(reminder.text, titleMost), when: clockIn(new Date(at).toISOString()), on: false, till: new Date(at).toISOString() } }];
  });
}

export function todayOf(calendar: CalendarRead | null | undefined, reminders: readonly Reminder[] | undefined, now: Date): WidgetToday | null {
  if (calendar === undefined && reminders === undefined) return null;
  const read = calendar?.source.state === "ok" ? calendar : null;
  const events = (read?.days.find((day) => day.date === londonDay(now))?.events ?? []).filter((event) => event.allDay || Date.parse(event.end) > now.getTime()).map((event) => ({ at: event.allDay ? 0 : Date.parse(event.start), item: eventItem(event, now) }));
  const all = [...events, ...remindersOf(reminders ?? [], now)].sort((a, b) => a.at - b.at).map((one) => one.item);
  const ahead = read?.days.find((day) => day.date > londonDay(now));
  const next = ahead?.events.find((event) => !event.allDay && londonDay(new Date(event.start)) === ahead.date) ?? ahead?.events.find((event) => event.allDay);
  const tomorrow = next === undefined ? null : `${next.allDay ? "All day" : clockIn(next.start)} ${cutWhole(next.title ?? "Busy", titleMost)}`;
  return { state: calendar === undefined ? "off" : read === null || read.accounts.some((account) => account.state !== "ok") ? "failed" : "ok", items: all.slice(0, itemsMost), more: Math.max(0, all.length - itemsMost), tomorrow };
}

export function createWidget(parts: WidgetParts) {
  return async (now: Date): Promise<WidgetAnswer> => {
    const plain: WidgetAnswer = { at: now.toISOString(), day: londonDay(now), again: usualAgain, hidden: null, talk: parts.talk, off: null, train: null, today: null };
    const shut = () => (parts.locked() ? ("lockdown" as const) : parts.guest() ? ("guest" as const) : null);
    const hidden = shut();
    if (hidden !== null) return { ...plain, hidden };
    const office = parts.office(now);
    const [my, calendar] = await Promise.all([office && parts.train !== undefined ? within(parts.train(now, { live: false }), readMs) : undefined, parts.calendar === undefined ? undefined : within(parts.calendar(), readMs)]);
    const since = shut();
    if (since !== null) return { ...plain, hidden: since };
    const back = my?.way === "home" && my.train?.onIt !== true && parts.isIn?.() === true;
    const train = my === undefined || back ? null : trainOf(my, now);
    const soon = train?.state === "ok" && Date.parse(train.goes) - now.getTime() <= soonMinutes * minuteMs;
    return { ...plain, again: soon ? soonAgain : usualAgain, off: bankHolidayOn(plain.day)?.name ?? null, train, today: todayOf(calendar, parts.reminders?.(), now) };
  };
}
