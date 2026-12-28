import { capital, numberWords } from "../forecast/words.js";
import { cutWhole } from "../../unseen.js";
import { addDays, londonDay, londonZone, type CalendarDay, type CalendarEvent, type CalendarMonth } from "./calendar.js";
import { bankHolidayOn, namedDay } from "./holidays.js";

export type DayKind = "work" | "out" | "fun" | "home" | "none";
export type Gap = { from: string; to: string; minutes: number };
export type DayFacts = { count: number; allDay: number; first: string | null; last: string | null; doneBy: string | null; gap: Gap | null };
export type NextEvent = { event: CalendarEvent; date: string; time: string; until: string | null; on: boolean };
export type MonthFacts = { count: number; busiestWeek: number | null; daysOff: number; repeats: { title: string; count: number } | null; nextMonth: { title: string; date: string } | null };

export const gapFrom = 9 * 60;
export const gapUntil = 18 * 60;
export const gapLeast = 30;
export const nightUntil = 5 * 60;
export const workDone = 18 * 60;
export const quietMost = 7;
export const steadyMost = 15;
export const dayKindNames: Readonly<Record<Exclude<DayKind, "none">, string>> = { work: "Work", out: "Out", fun: "Fun", home: "Home" };

const kindWords: readonly [Exclude<DayKind, "none">, readonly string[]][] = [
  ["fun", ["work ?out", "team night out", "christmas do", "work do", "bank holiday"]],
  ["work", ["stand ?up", "sprint", "retro(spective)?", "refinement", "planning", "review", "meeting", "meet with", "one to one", "1 ?(to|on|:) ?1", "1 1", "121", "sync", "catch ?up with", "interview", "demo", "workshop", "all hands", "town hall", "kick ?off meeting", "office", "work", "shift", "training course", "deadline", "release", "appraisal", "onboarding", "conference"]],
  ["out", ["dentist", "doctors?", "gp", "hospital", "clinic", "optician'?s?", "opticians", "physio", "vets?", "vaccine", "jab", "appointment", "hair ?cut", "barbers?", "hairdressers?", "garage", "mot", "car service", "train to", "train home", "flight", "airport", "shopping", "food shop", "shops", "post office", "bank", "passport", "pick up", "drop off", "collect", "viewing"]],
  ["fun", ["foot(y|ball)", "five a side", "5 a side", "gym", "run", "parkrun", "swim(ming)?", "climbing", "tennis", "padel", "golf", "cricket", "rugby", "badminton", "bowling", "yoga", "film", "movie", "cinema", "theatre", "gig", "concert", "festival", "comedy", "museum", "zoo", "party", "birthday", "wedding", "anniversary", "drinks", "pub", "dinner", "lunch", "brunch", "breakfast", "meal", "takeaway", "date night", "barbecue", "bbq", "games?", "gaming", "quiz", "match", "walk", "hike", "holiday", "trip", "weekend away", "presents", "christmas", "new years?( eve)?"]],
  ["home", ["tidy( up)?", "clean(ing|er)?", "bins?", "washing", "laundry", "ironing", "hoover(ing)?", "cook(ing)?", "bake", "baking", "diy", "decorat(e|ing)", "paint(ing)?", "garden(ing)?", "boiler", "plumber", "electrician", "engineer", "delivery", "parcel", "landlord", "inspection", "meter reading", "call (mum|dad|home)", "wrap(ping)?", "pack(ing)?", "print(ing)?"]],
];
const kindPatterns = kindWords.map(([kind, words]) => [kind, new RegExp(`(^|[^a-z0-9])(${words.join("|")})($|[^a-z0-9])`, "i")] as const);
const offPattern = /(^|[^a-z])(day off|days off|annual leave|on leave|a\/l|off work|bank holiday)($|[^a-z])/i;

const googleColours: readonly string[] = ["#7986cb", "#33b679", "#8e24aa", "#e67c73", "#f6bf26", "#f4511e", "#039be5", "#616161", "#3f51b5", "#0b8043", "#d50000"];
const clocks = new Intl.DateTimeFormat("en-GB", { timeZone: londonZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function clockIn(iso: string): string {
  return clocks.format(new Date(iso));
}

const minutesOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const clockAt = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function dayKind(event: Pick<CalendarEvent, "title" | "kind">): DayKind {
  if (event.kind === "focus") return "work";
  if (event.kind === "birthday") return "fun";
  if (event.title === null) return "none";
  const title = event.title.normalize("NFKC").replace(/[\u2010-\u2015]/g, "-").replace(/-/g, " ").replace(/\u2019/g, "'");
  return kindPatterns.find(([, pattern]) => pattern.test(title))?.[0] ?? "none";
}

export function ownColour(event: Pick<CalendarEvent, "colour">): string | null {
  return event.colour === undefined ? null : (googleColours[event.colour - 1] ?? null);
}

export function isDayOff(day: CalendarDay): boolean {
  return bankHolidayOn(day.date) !== null || day.events.some((event) => event.allDay && (event.kind === "out-of-office" || (event.title !== null && offPattern.test(event.title))));
}

const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());

export function isWorkingDay(day: CalendarDay): boolean {
  return !isWeekend(day.date) && !isDayOff(day);
}

function spanOn(event: CalendarEvent, date: string): { from: number; to: number } | null {
  if (event.allDay) return null;
  const startDay = londonDay(new Date(event.start));
  const endDay = londonDay(new Date(event.end));
  if (startDay > date || endDay < date) return null;
  return { from: startDay < date ? 0 : minutesOf(clockIn(event.start)), to: endDay > date ? 24 * 60 : minutesOf(clockIn(event.end)) };
}

export function longestGap(spans: { from: number; to: number }[]): Gap | null {
  const sorted = [...spans].sort((one, two) => one.from - two.from);
  let best: { from: number; to: number; inDay: number } | null = null;
  let end = sorted[0]?.to ?? 0;
  for (const span of sorted.slice(1)) {
    const inDay = Math.min(span.from, gapUntil) - Math.max(end, gapFrom);
    if (end >= nightUntil && inDay >= gapLeast && (best === null || inDay > best.inDay)) best = { from: end, to: span.from, inDay };
    end = Math.max(end, span.to);
  }
  return best === null ? null : { from: clockAt(best.from), to: clockAt(best.to), minutes: best.to - best.from };
}

export function dayFacts(day: CalendarDay): DayFacts {
  const spans = day.events.flatMap((event) => spanOn(event, day.date) ?? []);
  const starts = day.events.flatMap((event) => (event.allDay || londonDay(new Date(event.start)) !== day.date ? [] : [minutesOf(clockIn(event.start))]));
  const last = Math.max(...spans.map((span) => span.to));
  return {
    count: day.events.length + day.more,
    allDay: day.events.filter((event) => event.allDay).length,
    first: starts.length === 0 ? null : clockAt(Math.min(...starts)),
    last: starts.length === 0 ? null : clockAt(Math.max(...starts)),
    doneBy: spans.length === 0 || last >= 24 * 60 || day.more > 0 ? null : clockAt(last),
    gap: day.more > 0 ? null : longestGap(spans),
  };
}

export function nextEvent(days: CalendarDay[], now: Date, most = days.length): NextEvent | null {
  for (const day of days.slice(0, most)) {
    for (const event of day.events) {
      if (event.allDay || Date.parse(event.end) <= now.getTime() || londonDay(new Date(event.start)) !== day.date) continue;
      return { event, date: day.date, time: clockIn(event.start), until: londonDay(new Date(event.end)) === day.date ? clockIn(event.end) : null, on: Date.parse(event.start) <= now.getTime() };
    }
  }
  return null;
}

export function weekdayName(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(new Date(`${date}T12:00:00Z`));
}

export function dayTitle(date: string, today: string): string {
  return namedDay(date) ?? (date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : weekdayName(date));
}

export function ordinal(day: number): string {
  const end = day % 10;
  return `${day}${day >= 11 && day <= 13 ? "th" : end === 1 ? "st" : end === 2 ? "nd" : end === 3 ? "rd" : "th"}`;
}

export function thingsWords(count: number): string {
  return count === 0 ? "Nothing on" : count === 1 ? "1 thing" : `${count} things`;
}

export function comingWords(event: Pick<CalendarEvent, "guests">): string | null {
  return event.guests === undefined ? null : `${event.guests.yes} of ${event.guests.asked}`;
}

export function weekLook(count: number): string {
  return count <= quietMost ? "Quiet one" : count <= steadyMost ? "Steady" : "Busy one";
}

export function busiestDay(days: CalendarDay[]): CalendarDay | null {
  const size = (day: CalendarDay) => day.events.length + day.more;
  const best = days.reduce<CalendarDay | null>((found, day) => (found === null || size(day) > size(found) ? day : found), null);
  return best === null || size(best) < 2 ? null : best;
}

export function freeDay(days: CalendarDay[]): CalendarDay | null {
  return days.find((day) => day.events.length + day.more === 0) ?? null;
}

export function eventsIn(days: CalendarDay[]): number {
  return days.reduce((sum, day, index) => sum + (index === 0 ? day.events.length : startedOn(day).length) + day.more, 0);
}

export function workingLine(days: CalendarDay[], minutes = 0): string | null {
  const today = days[0];
  const left = today !== undefined && minutes >= workDone && isWorkingDay(today) ? days.slice(1) : days;
  const first = left[0];
  if (today === undefined || first === undefined) return null;
  if (!isWorkingDay(first)) {
    const back = left.find(isWorkingDay);
    return back === undefined ? "No working days in it." : `Back to work ${back.date === addDays(today.date, 1) ? "tomorrow" : `on ${weekdayName(back.date)}`}.`;
  }
  const stop = left.findIndex((day) => !isWorkingDay(day));
  if (stop === -1) return null;
  const count = `${capital(numberWords(stop))} working day${stop === 1 ? "" : "s"}`;
  const off = left[stop];
  if (isWeekend(off.date)) return `${count}, then the weekend.`;
  const name = bankHolidayOn(off.date)?.name;
  return `${count}, then ${name === undefined ? "a day off" : name === "Christmas Day" ? "Christmas" : name.endsWith("(bank holiday)") ? "a bank holiday" : name.replace(/^(Early|Spring|Summer)/, (word) => `the ${word}`)}.`;
}

export function factRows(facts: DayFacts): [string, string][] {
  const rows: ([string, string] | null)[] = [
    facts.first === null ? null : ["First", facts.first],
    facts.gap === null ? null : ["Longest gap", `${facts.gap.from} to ${facts.gap.to}`],
    facts.gap !== null || facts.last === null || facts.last === facts.first ? null : ["Last", facts.last],
    facts.doneBy === null ? null : ["Done by", facts.doneBy],
  ];
  return rows.filter((row): row is [string, string] => row !== null).slice(0, 3);
}

export function nextLine(next: NextEvent, today: string): string {
  const title = next.event.title ?? "Busy";
  const when = next.date === today ? next.time : `${next.date === addDays(today, 1) ? "tomorrow" : weekdayName(next.date)}, ${next.time}`;
  const room = 30 - when.length - 2;
  return `${[...title].length > room ? `${cutWhole(title, room - 1).trimEnd()}\u2026` : title}, ${when}`;
}

const startedOn = (day: CalendarDay) => day.events.filter((event) => (event.allDay ? event.start === day.date : londonDay(new Date(event.start)) === day.date));
const sameTitle = (title: string) => title.toLowerCase().replace(/\s+/g, " ").trim();

export function monthFacts(read: CalendarMonth): MonthFacts {
  const inMonth = read.days.filter((day) => day.date.startsWith(read.month));
  const count = eventsIn(inMonth);
  const weeks = Array.from({ length: Math.ceil(read.days.length / 7) }, (_, week) => eventsIn(read.days.slice(week * 7, week * 7 + 7).filter((day) => day.date.startsWith(read.month))));
  const top = Math.max(0, ...weeks);
  const titles = new Map<string, { title: string; count: number }>();
  for (const event of inMonth.flatMap(startedOn)) {
    if (event.title === null) continue;
    const found = titles.get(sameTitle(event.title));
    if (found === undefined) titles.set(sameTitle(event.title), { title: event.title, count: 1 });
    else found.count += 1;
  }
  const repeats = [...titles.values()].reduce<{ title: string; count: number } | null>((best, one) => (one.count >= 2 && (best === null || one.count > best.count) ? one : best), null);
  const after = read.days.filter((day) => day.date > `${read.month}-31`).flatMap((day) => startedOn(day).flatMap((event) => (event.title === null || event.kind === "birthday" ? [] : [{ title: event.title, date: day.date }])))[0];
  return { count, busiestWeek: top < 2 || weeks.filter((one) => one === top).length > 1 ? null : weeks.indexOf(top), daysOff: inMonth.filter((day) => !isWeekend(day.date) && isDayOff(day)).length, repeats, nextMonth: after ?? null };
}
