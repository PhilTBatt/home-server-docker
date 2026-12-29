import { cutWhole } from "../../unseen.js";
import { londonDay, type CalendarEvent, type CalendarRead } from "../google/calendar.js";
import { clockIn } from "../google/day-facts.js";
import { bankHolidayOn } from "../google/holidays.js";
import { tillWords } from "../look/pages/home.js";
import { trainAt } from "../look/pages/train.js";
import { within } from "../look/parts.js";
import type { Reminder } from "../reminders/reminders.js";
import { minutesUntil } from "../rtt/clock.js";
import { legNow } from "../trains/my-train-words.js";
import { gapFrom, tightSpare, type MyRow, type MyTrain, type MyTrainAsk } from "../trains/my-train.js";
import { clockMinutes } from "../trains/alerts.js";

export type WidgetRow = { leaves: string; expected: string | null; late: number | null; delayed: boolean; cancelled: boolean; bus: boolean; platform: string | null };
export type WidgetTrain =
  | { state: "failed"; checked: string | null }
  | { state: "none"; way: "out" | "home"; cancelled: string[]; last: string | null; gone: boolean }
  | ({ state: "ok"; way: "out" | "home"; checked: string | null; goes: string; onIt: boolean; platformWas: string | null; leaveBy: string | null; before: string[]; after: WidgetRow[] } & WidgetRow);
export type WidgetRide = { next: { name: string; time: string | null } | null; arrives: string | null; late: number | null; along: number | null; change: { at: string; leaves: string; platform: string | null; tight: boolean; missed: boolean; bus: boolean } | null };
export type WidgetItem = { kind: "event" | "reminder"; title: string; when: string; on: boolean; till: string | null };
export type WidgetToday = { state: "ok" | "failed" | "off"; items: WidgetItem[]; more: number; tomorrow: string | null };
export type WidgetAnswer = { at: string; day: string; again: number; hidden: "guest" | "lockdown" | null; talk: boolean; off: string | null; train: WidgetTrain | null; ride: WidgetRide | null; today: WidgetToday | null };
export type WidgetParts = {
  guest: () => boolean;
  locked: () => boolean;
  talk: boolean;
  office: (now: Date) => boolean;
  isIn?: () => boolean | null;
  going?: (now: Date) => string | null;
  train?: (now: Date, ask: MyTrainAsk) => Promise<MyTrain>;
  changeWalk?: number;
  calendar?: () => Promise<CalendarRead>;
  reminders?: () => readonly Reminder[];
};

export const readMs = 7_000;
export const titleMost = 80;
export const itemsMost = 8;
export const afterMost = 2;
export const usualAgain = 300;
export const soonAgain = 120;
export const rideAgain = 60;
export const soonMinutes = 75;
export const stopMost = 40;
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

const travelling = ({ train }: Pick<MyTrain, "train">, going: string | null) => train !== null && !train.cancelled && (train.onIt || (going !== null && (train.leaves === going || train.insteadOf === going)));

function changeNow(my: MyTrain, walk: number | null): WidgetRide["change"] {
  const change = my.train?.change ?? null;
  if (change === null) return null;
  const arrives = my.legs[0]?.source === "live" ? my.legs[0].stops.find((stop) => stop.me === "off")?.expected : null;
  const seen = my.legs[1]?.source === "live" && !change.bus ? my.legs[1].stops.find((stop) => stop.me === "on") : undefined;
  const leaves = seen?.expected ?? change.expected ?? change.leaves;
  const from = clockMinutes(arrives ?? change.arrives ?? "");
  const minutes = from === null ? change.minutes : gapFrom(from, leaves);
  return { at: cutWhole(change.at, stopMost), leaves, platform: seen?.platform ?? change.platform, tight: minutes === null || walk === null ? change.tight : minutes < walk + tightSpare, missed: seen?.cancelled === true || (minutes !== null && minutes < 0), bus: change.bus };
}

export function rideOf(my: MyTrain | null, going: string | null, changeWalk: number | null = null): WidgetRide | null {
  const train = my?.state === "ok" ? my.train : null;
  if (my === null || train === null || !travelling(my, going)) return null;
  const which = legNow(my);
  const leg = my.legs[which];
  const where = leg?.where?.reported === true ? leg.where : null;
  const at = leg === undefined || where === null ? null : trainAt(leg);
  const second = my.legs[1];
  const change = changeNow(my, changeWalk);
  const missed = change?.missed === true;
  const aboard = which > 0 && !missed && (trainAt(second) ?? 0) > second.stops.findIndex((stop) => stop.me === "on");
  const changing = which > 0 && change !== null && !aboard;
  const ahead = !train.onIt || at === null || changing ? undefined : leg.stops.find((stop, index) => index > at && !stop.cancelled);
  const off = my.legs[my.legs.length - 1]?.stops.find((stop) => stop.me === "off");
  return { next: ahead === undefined ? null : { name: cutWhole(ahead.name, stopMost), time: ahead.expected ?? ahead.booked }, arrives: missed ? null : off?.expected ?? off?.booked ?? train.getsIn, late: train.onIt && where !== null && !changing ? (leg?.reported?.late ?? null) : null, along: !train.onIt ? null : changing ? which / my.legs.length : at === null ? null : (which + at / Math.max(1, leg.stops.length - 1)) / my.legs.length, change: aboard ? null : change };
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
    const plain: WidgetAnswer = { at: now.toISOString(), day: londonDay(now), again: usualAgain, hidden: null, talk: parts.talk, off: null, train: null, ride: null, today: null };
    const shut = () => (parts.locked() ? ("lockdown" as const) : parts.guest() ? ("guest" as const) : null);
    const hidden = shut();
    if (hidden !== null) return { ...plain, hidden };
    const office = parts.office(now);
    const going = parts.going?.(now) ?? null;
    const his = async (): Promise<MyTrain | null> => {
      const began = performance.now();
      const plainly = await within(parts.train?.(now, { live: false }), readMs);
      if (plainly === null || !travelling(plainly, going)) return plainly;
      return (await within(parts.train?.(now, { live: true }), Math.max(0, readMs - (performance.now() - began)))) ?? plainly;
    };
    const [my, calendar] = await Promise.all([office && parts.train !== undefined ? his() : undefined, parts.calendar === undefined ? undefined : within(parts.calendar(), readMs)]);
    const since = shut();
    if (since !== null) return { ...plain, hidden: since };
    const back = my?.way === "home" && my.train?.onIt !== true && parts.isIn?.() === true;
    const train = my === undefined || back ? null : trainOf(my, now);
    const ride = my === undefined || back ? null : rideOf(my, going, parts.changeWalk);
    const soon = train?.state === "ok" && Date.parse(train.goes) - now.getTime() <= soonMinutes * minuteMs;
    return { ...plain, again: ride !== null || (going !== null && train?.state === "failed") ? rideAgain : soon ? soonAgain : usualAgain, off: bankHolidayOn(plain.day)?.name ?? null, train, ride, today: todayOf(calendar, parts.reminders?.(), now) };
  };
}
