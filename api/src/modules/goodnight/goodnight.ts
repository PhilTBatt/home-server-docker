import { addDays, cleanText, londonDay, type CalendarEvent, type CalendarRead } from "../google/calendar.js";
import type { CommuteView } from "../commute/log.js";
import type { CommuteJourney } from "../commute/record.js";
import type { OfficeView } from "../office/days.js";
import type { Reminder } from "../reminders/reminders.js";
import type { LeaveChosen } from "../trains/leave.js";
import type { LeaveSettings } from "../trains/leave-settings.js";

export const todayMost = 4;
export const morningMost = 3;
export const afternoonMost = 2;
export const noonMinutes = 12 * 60;
export const nightEndsMinutes = 4 * 60;
export const titleMost = 40;
export const goodnightSources = ["calendar", "office", "reminders", "trains"] as const;

export type GoodnightSource = (typeof goodnightSources)[number];
export type SourceWord = "ok" | "failed" | "off";
export type NightKind = "event" | "train" | "leave" | "reminder";
export type NightItem = { time: string | null; title: string; note: string | null; kind: NightKind; done: boolean };
export type NightDay = { date: string; weekday: string; office: boolean | null; items: NightItem[]; more: number };
export type Afternoon = { items: NightItem[]; more: number; freeFrom: string | null };
export type GoodnightPage = {
  kind: "goodnight";
  at: string;
  guest: boolean;
  today: NightDay;
  tomorrow: NightDay & { afternoon: Afternoon | null; first: string | null };
  wake: string | null;
  line: string;
  sources: Record<GoodnightSource, SourceWord>;
};
export type GoodnightSources = {
  calendar?: () => Promise<CalendarRead>;
  office?: (now: Date) => OfficeView;
  reminders?: () => Reminder[];
  leave?: LeaveSettings;
  chosen?: (now: Date) => LeaveChosen[];
  commute?: (now: Date) => Promise<CommuteView>;
  bedtimeUntil?: number | null;
};

const weekdayNames = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" });
const londonClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

type Timed = NightItem & { minutes: number; day: string; end: number | null };

export function weekdayName(day: string): string {
  return weekdayNames.format(new Date(`${day}T12:00:00.000Z`));
}

export function clockOf(ms: number): string {
  return londonClock.format(new Date(ms));
}

export function minutesOf(clock: string): number {
  return Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
}

export function clockFromMinutes(minutes: number): string {
  const whole = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}

function lengthWords(minutes: number): string | null {
  if (minutes <= 0 || minutes >= 1440) return null;
  if (minutes < 60) return `${minutes} min`;
  if (minutes % 60 === 0) return minutes === 60 ? "1 hour" : `${minutes / 60} hours`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

function eventTitle(event: CalendarEvent): string {
  if (event.kind === "out-of-office") return "Out of office";
  return cleanText(event.title, titleMost) ?? "Busy";
}

function eventItems(read: CalendarRead, day: string, now: number): Timed[] {
  const found = read.days.find((one) => one.date === day);
  if (found === undefined) return [];
  return found.events.map((event) => {
    const title = eventTitle(event);
    if (event.allDay) return { time: null, title, note: event.tentative ? "All day, maybe" : "All day", kind: "event" as const, done: false, minutes: -1, day, end: null };
    const start = Date.parse(event.start);
    const end = Date.parse(event.end);
    const startDay = londonDay(new Date(start));
    const time = startDay === day ? clockOf(start) : null;
    const length = lengthWords(Math.round((end - start) / 60_000));
    const note = [length, event.tentative ? "maybe" : null].filter((one) => one !== null).join(", ");
    return { time, title, note: note === "" ? null : note, kind: "event" as const, done: end <= now, minutes: time === null ? -1 : minutesOf(time), day, end: londonDay(new Date(end)) === day ? minutesOf(clockOf(end)) : 1440 };
  });
}

function reminderItems(reminders: Reminder[], today: string, tomorrow: string): Timed[] {
  const out: Timed[] = [];
  for (const one of reminders) {
    if (one.kind !== "reminder" || one.timer === true) continue;
    const title = cleanText(one.text, titleMost) ?? "Reminder";
    if (one.firedAt !== null && londonDay(new Date(one.firedAt)) === today) {
      const time = clockOf(Date.parse(one.firedAt));
      out.push({ time, title, note: "Reminder, done", kind: "reminder", done: true, minutes: minutesOf(time), day: today, end: null });
    }
    const times = [one.at, one.snoozedTo].filter((at): at is string => at !== null).map(Date.parse);
    if (times.length === 0) continue;
    const next = Math.min(...times);
    const day = londonDay(new Date(next));
    if (day !== today && day !== tomorrow) continue;
    const time = clockOf(next);
    out.push({ time, title, note: one.repeat === null ? "Reminder" : `Reminder, ${one.repeat}`, kind: "reminder", done: false, minutes: minutesOf(time), day, end: null });
  }
  return out;
}

function journeyItem(journey: CommuteJourney, today: string): Timed | null {
  const time = journey.taken ?? journey.planned;
  if (time === null || !/^\d\d:\d\d$/.test(time)) return null;
  const note = journey.cancelled ? "Cancelled" : journey.late === null ? null : journey.late <= 0 ? "On time" : `${journey.late} min late`;
  return { time, title: journey.way === "morning" ? `${time} train` : `${time} train home`, note, kind: "train", done: true, minutes: minutesOf(time), day: today, end: null };
}

function byTime(a: Timed, b: Timed): number {
  return a.minutes - b.minutes || a.title.localeCompare(b.title);
}

function plain(item: Timed): NightItem {
  return { time: item.time, title: item.title, note: item.note, kind: item.kind, done: item.done };
}

async function settled<T>(read: (() => Promise<T>) | undefined): Promise<T | "failed" | null> {
  if (read === undefined) return null;
  return read().catch(() => "failed" as const);
}

function caught<T>(read: (() => T) | undefined): T | "failed" | null {
  if (read === undefined) return null;
  try {
    return read();
  } catch {
    return "failed";
  }
}

function wordOf(value: unknown): SourceWord {
  return value === null ? "off" : value === "failed" ? "failed" : "ok";
}

export function nightLine(page: Omit<GoodnightPage, "line">, firstKind: NightKind | null = null): string {
  if (page.guest) return "Goodnight. Sleep well.";
  const tomorrow = page.tomorrow;
  const known = page.sources.calendar === "ok";
  const empty = !tomorrow.items.some((item) => item.kind === "event");
  const leave = tomorrow.items.find((item) => item.kind === "leave");
  if (tomorrow.office === true && leave !== undefined && leave.time !== null) return `Night. Tomorrow's an office day: leave by ${leave.time}.`;
  const first = tomorrow.first;
  const what = firstKind === null || firstKind === "reminder" ? "a reminder" : "something";
  if (tomorrow.office === true) return first === null ? "Night. Tomorrow's an office day." : `Night. Tomorrow's an office day, starting at ${first}.`;
  if (tomorrow.office === false) {
    if (first !== null) return known ? `Night. Tomorrow's a home day, nothing before ${first}.` : `Night. Tomorrow's a home day, with ${what} at ${first}.`;
    return known && empty ? "Night. Tomorrow's a home day, nothing in the calendar." : "Night. Tomorrow's a home day.";
  }
  if (first !== null) return known ? `Night. Tomorrow starts at ${first}.` : `Night. There's ${what} at ${first} tomorrow.`;
  return known && empty ? "Night. Nothing in the calendar tomorrow." : "Night. Sleep well.";
}

export async function goodnightPage(sources: GoodnightSources, guest: boolean, now: Date): Promise<GoodnightPage> {
  const today = minutesOfNow(now) < nightEndsMinutes ? addDays(londonDay(now), -1) : londonDay(now);
  const tomorrow = addDays(today, 1);
  const ms = now.getTime();
  const [calendar, commute] = guest ? [null, null] : await Promise.all([settled(sources.calendar), settled(sources.commute === undefined ? undefined : () => (sources.commute as (now: Date) => Promise<CommuteView>)(now))]);
  const office = guest ? null : caught(sources.office === undefined ? undefined : () => (sources.office as (now: Date) => OfficeView)(now));
  const reminders = guest ? null : caught(sources.reminders);
  const officeView = office === null || office === "failed" ? null : office;
  const todayItems: Timed[] = [];
  const tomorrowItems: Timed[] = [];
  if (calendar !== null && calendar !== "failed") {
    todayItems.push(...eventItems(calendar, today, ms));
    tomorrowItems.push(...eventItems(calendar, tomorrow, ms));
  }
  if (reminders !== null && reminders !== "failed") {
    for (const item of reminderItems(reminders, today, tomorrow)) (item.day === today ? todayItems : tomorrowItems).push(item);
  }
  let trains: SourceWord = sources.leave === undefined && sources.commute === undefined ? "off" : "ok";
  if (commute === "failed") trains = "failed";
  else if (commute !== null) {
    for (const journey of commute.journeys.filter((one) => one.day === today)) {
      const item = journeyItem(journey, today);
      if (item !== null) todayItems.push(item);
    }
  }
  const pastMidnight = today !== londonDay(now);
  const picked = guest ? [] : (sources.chosen?.(now) ?? []);
  const pickedFor = (day: string) => picked.find((one) => one.day === day)?.train;
  const officeToday = officeView === null || pastMidnight ? null : officeView.today.office;
  const officeTomorrow = officeView === null ? null : pastMidnight ? officeView.today.office : officeView.tomorrow.office;
  if (sources.leave !== undefined && officeToday === true && !todayItems.some((item) => item.kind === "train" && !item.title.endsWith("home"))) {
    const time = pickedFor(today) ?? sources.leave.train;
    todayItems.push({ time, title: `${time} train`, note: pickedFor(today) === undefined ? "Your usual train" : "The train you picked", kind: "train", done: pastMidnight || minutesOf(time) <= minutesOfNow(now), minutes: minutesOf(time), day: today, end: null });
  }
  if (sources.leave !== undefined && officeTomorrow === true) {
    const train = pickedFor(tomorrow) ?? sources.leave.train;
    const leaveAt = minutesOf(train) - sources.leave.walk - sources.leave.spare;
    const time = clockFromMinutes(leaveAt);
    tomorrowItems.push({ time, title: `Leave by ${time}`, note: `For the ${train} train`, kind: "leave", done: false, minutes: leaveAt, day: tomorrow, end: null });
  }
  todayItems.sort(byTime);
  tomorrowItems.sort(byTime);
  const morning = tomorrowItems.filter((item) => item.minutes < noonMinutes);
  const kept = [morning.find((item) => item.time !== null), morning.find((item) => item.kind === "leave")].filter((item) => item !== undefined);
  const early = [...new Set([...kept, ...morning])].slice(0, morningMost).sort(byTime);
  const later = tomorrowItems.filter((item) => item.minutes >= noonMinutes);
  const timedEnds = tomorrowItems.filter((item) => item.kind === "event" && item.time !== null && item.end !== null).map((item) => item.end as number);
  const lastEnd = timedEnds.length === 0 ? null : Math.max(...timedEnds);
  const afternoon: Afternoon | null = later.length === 0 ? null : { items: later.slice(0, afternoonMost).map(plain), more: later.length - Math.min(later.length, afternoonMost), freeFrom: lastEnd !== null && lastEnd >= noonMinutes && lastEnd < 1440 ? clockFromMinutes(lastEnd) : null };
  const firstTimed = tomorrowItems.find((item) => item.time !== null);
  const wake = guest || sources.bedtimeUntil === undefined || sources.bedtimeUntil === null ? null : clockFromMinutes(sources.bedtimeUntil);
  const page: Omit<GoodnightPage, "line"> = {
    kind: "goodnight",
    at: now.toISOString(),
    guest,
    today: { date: today, weekday: weekdayName(today), office: officeToday, items: todayItems.slice(0, todayMost).map(plain), more: Math.max(0, todayItems.length - todayMost) },
    tomorrow: { date: tomorrow, weekday: weekdayName(tomorrow), office: officeTomorrow, items: early.map(plain), more: Math.max(0, morning.length - morningMost), afternoon, first: firstTimed?.time ?? null },
    wake,
    sources: guest ? { calendar: "off", office: "off", reminders: "off", trains: "off" } : { calendar: calendar !== null && calendar !== "failed" && (calendar.source.state !== "ok" || calendar.accounts.some((one) => one.state !== "ok")) ? "failed" : wordOf(calendar), office: wordOf(office), reminders: wordOf(reminders), trains },
  };
  return { ...page, line: nightLine(page, firstTimed?.kind ?? null) };
}

function minutesOfNow(now: Date): number {
  return minutesOf(clockOf(now.getTime()));
}
