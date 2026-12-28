import { sinceWords, type Ahead } from "../../forecast/ahead.js";
import { capital, numberWords } from "../../forecast/words.js";
import { dayLine } from "../../forecast/said.js";
import { addDays, londonDay, type Calendar, type CalendarDay, type CalendarEvent, type CalendarMonth, type CalendarRead } from "../../google/calendar.js";
import { busiestDay, clockIn, comingWords, dayFacts, dayKind, dayKindNames, eventsIn, factRows, freeDay, isDayOff, monthFacts, nextEvent, nextLine, ordinal, ownColour, thingsWords, weekdayName, weekLook, workingLine, type DayKind } from "../../google/day-facts.js";
import { bankHolidayOn, namedDay } from "../../google/holidays.js";
import type { BinsView } from "../../bins/collections.js";
import type { Outing } from "../../outings/outings.js";
import type { Reminder } from "../../reminders/reminders.js";
import { londonNow } from "../../trains/alerts.js";
import { cutWords } from "../../wall/remember.js";
import { bodyOf, clockOf, cut, emptyBody, failedBody, pageOf, wordsOf, within } from "../parts.js";
import type { LookBody, LookReader, LookTone, LookWords } from "../types.js";

export type ParcelDue = { day: string | null; lastDay: string | null; status: string };
export type CalendarParts = {
  calendar?: Pick<Calendar, "read" | "month" | "last">;
  reminders?: () => readonly Reminder[];
  office?: (day: string) => boolean;
  outings?: (day: string) => Promise<Outing[]>;
  ahead?: (now: Date) => Ahead | null;
  parcels?: () => Promise<readonly ParcelDue[]>;
  bins?: (now: Date) => Promise<BinsView>;
};
export type BlockDraw = { from: number; to: number; lane: number; lanes: number; tone: string };
export type ListDraw = { time: string; title: string; tone: string; from: number | null };
export type DayDraw = { id: string; name: string; date: string; today: boolean; off: boolean; blocks: BlockDraw[]; allDay: string[]; list: ListDraw[]; more: number };
export type CellDraw = { key: string; date: string; inside: boolean; today: boolean; past: boolean; off: boolean; blocks: string[]; more: number; list: ListDraw[]; extra: number };

export const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
export const kindTones: Readonly<Record<DayKind, LookTone>> = { work: "jarvis", out: "watch", fun: "next", home: "media", none: "soft" };
export const listMost = 6;
export const listTitleMost = 40;
export const blocksMost = 12;
export const lanesMost = 3;
export const cellBlocksMost = 3;
export const cardsMost = 5;
export const oldWeekMs = 24 * 60 * 60_000;

const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const minutesIn = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const isWeekend = (date: string) => [0, 6].includes(weekdayOf(date));
const sentences = (parts: (string | null | undefined | false)[]) => parts.filter((part) => typeof part === "string" && part !== "").join(" ");
const dateWords = (date: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(`${date}T12:00:00Z`));

export const dayTab = (date: string): string => weekdays[weekdayOf(date)];

export function eventTone(event: CalendarEvent, guest: boolean): string {
  if (guest) return "soft";
  const kind = dayKind(event);
  return kind === "none" ? (ownColour(event) ?? "soft") : kindTones[kind];
}

export const titleOf = (event: Pick<CalendarEvent, "title">, guest: boolean): string => (guest ? "Busy" : cut(event.title ?? "Busy", listTitleMost));

export function spanIn(event: CalendarEvent, date: string): { from: number; to: number } | null {
  if (event.allDay) return null;
  const start = londonDay(new Date(event.start));
  const end = londonDay(new Date(event.end));
  if (start > date || end < date) return null;
  const from = start < date ? 0 : minutesIn(clockIn(event.start));
  return { from, to: Math.max(from, end > date ? 24 * 60 : minutesIn(clockIn(event.end))) };
}

export function inLanes<T extends { from: number; to: number }>(spans: readonly T[]): (T & { lane: number; lanes: number })[] {
  const sorted = spans.map((span) => ({ ...span, lane: 0, lanes: 1 })).sort((one, two) => one.from - two.from || two.to - one.to);
  let group: typeof sorted = [];
  let ends: number[] = [];
  const close = () => {
    for (const one of group) one.lanes = Math.max(1, Math.min(lanesMost, ends.length));
    group = [];
    ends = [];
  };
  for (const span of sorted) {
    const shown = Math.max(span.to, span.from + 30);
    if (ends.length > 0 && ends.every((end) => end <= span.from)) close();
    const free = ends.findIndex((end) => end <= span.from);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = shown;
    span.lane = Math.min(lane, lanesMost - 1);
    group.push(span);
  }
  close();
  return sorted;
}

function carriedWords(event: CalendarEvent, date: string): string | null {
  if (event.allDay || londonDay(new Date(event.start)) >= date) return null;
  return londonDay(new Date(event.end)) > date ? "all day" : `until ${clockIn(event.end)}`;
}

function endWords(event: CalendarEvent, now: Date): string {
  const end = Date.parse(event.end);
  return end - Date.parse(event.start) < 24 * 60 * 60_000 ? clockIn(event.end) : whenWords(end, now, false).replace("Tomorrow", "tomorrow");
}

function listOf(day: CalendarDay, guest: boolean, parcels: number): { list: ListDraw[]; extra: number } {
  const all: ListDraw[] = day.events.map((event) => {
    const span = spanIn(event, day.date);
    return { time: event.allDay ? "All day" : capital(carriedWords(event, day.date) ?? clockIn(event.start)), title: titleOf(event, guest), tone: eventTone(event, guest), from: span === null ? null : span.from };
  });
  if (parcels > 0) all.splice(all.filter((one) => one.from === null).length, 0, { time: "Parcel", title: parcels === 1 ? "One due" : `${capital(numberWords(parcels))} due`, tone: "media", from: null });
  const room = all.length > listMost || day.more > 0 ? listMost - 1 : listMost;
  return { list: all.slice(0, room), extra: Math.max(0, all.length - room) + day.more };
}

const allDayTones = (day: CalendarDay, guest: boolean, parcels: number) => [...day.events.filter((event) => event.allDay).map((event) => eventTone(event, guest)), ...(parcels > 0 ? ["media"] : [])].slice(0, 2);

export function dayDraw(day: CalendarDay, today: string, guest: boolean, parcels = 0): DayDraw {
  const spans = day.events.flatMap((event) => {
    const span = spanIn(event, day.date);
    return span === null ? [] : [{ ...span, tone: eventTone(event, guest) }];
  });
  const { list, extra } = listOf(day, guest, parcels);
  const blocks = inLanes(spans).slice(0, blocksMost).map((one) => ({ from: one.from / 60, to: one.to / 60, lane: one.lane, lanes: one.lanes, tone: one.tone }));
  return { id: dayTab(day.date), name: weekdayName(day.date).slice(0, 3), date: String(Number(day.date.slice(8))), today: day.date === today, off: isWeekend(day.date) || bankHolidayOn(day.date) !== null || (!guest && isDayOff(day)), blocks, allDay: allDayTones(day, guest, parcels), list, more: extra };
}

export function kindsIn(days: readonly CalendarDay[], guest: boolean, parcels = false): [string, string][] {
  if (guest) return [];
  const found = new Set(days.flatMap((day) => day.events.map(dayKind)));
  if (parcels) found.add("home");
  return (Object.keys(dayKindNames) as Exclude<DayKind, "none">[]).filter((kind) => found.has(kind)).map((kind) => [dayKindNames[kind], kindTones[kind]]);
}

export type DayExtras = { guest: boolean; now: Date; today: string; office?: (day: string) => boolean; outings: Outing[]; weather: string | null; parcels: number; bins: string[]; reminders: number };

function dayKick(day: CalendarDay, more: DayExtras): string {
  const named = namedDay(day.date);
  const near = day.date === more.today ? "Today" : day.date === addDays(more.today, 1) ? "Tomorrow" : null;
  if (named !== null) return near === null ? named : `${near}, ${named}`;
  const name = near ?? weekdayName(day.date);
  if (more.guest || isWeekend(day.date)) return name;
  if (isDayOff(day)) return `${name}, day off`;
  return more.office === undefined ? name : `${name}, ${more.office(day.date) ? "office" : "home"} day`;
}

function mainEvent(day: CalendarDay, more: DayExtras): CalendarEvent | null {
  const left = day.date === more.today ? day.events.filter((event) => event.allDay || Date.parse(event.end) > more.now.getTime()) : day.events;
  const leaving = more.outings.find((one) => one.startMs > more.now.getTime());
  const out = leaving === undefined ? undefined : left.find((event) => !event.allDay && Date.parse(event.start) === leaving.startMs && event.title === leaving.title);
  return out ?? left.find((event) => !event.allDay && dayKind(event) !== "work") ?? left.find((event) => !event.allDay) ?? left[0] ?? null;
}

function daySub(day: CalendarDay, main: CalendarEvent | null, more: DayExtras): string {
  if (day.events.length === 0) return bankHolidayOn(day.date) !== null ? "It\u2019s a bank holiday." : more.parcels > 0 ? "Just a parcel to take in." : "Nothing in the calendar.";
  if (main === null) return "That\u2019s all done for today.";
  const carried = carriedWords(main, day.date);
  if (more.guest) return main.allDay ? "Busy all day." : `Busy ${carried ?? `at ${clockIn(main.start)}`}.`;
  const title = titleOf(main, false);
  if (main.allDay || carried !== null) return `${title}, ${carried ?? "all day"}.`;
  const started = Date.parse(main.start) <= more.now.getTime();
  const outing = more.outings.find((one) => one.title === main.title && one.startMs === Date.parse(main.start) && one.startMs > more.now.getTime());
  const coming = comingWords(main);
  return sentences([started ? `${title}, until ${endWords(main, more.now)}.` : `${title} at ${clockIn(main.start)}.`, outing === undefined ? null : outing.leaveMs <= more.now.getTime() ? "Leave now." : `Leave ${outing.walk.about ? "by about" : "by"} ${outing.leaveAt}.`, coming === null ? null : `${coming} coming.`]);
}

export function dayWords(day: CalendarDay, more: DayExtras): LookWords & { tone: LookTone } {
  const count = day.events.length + day.more;
  const main = mainEvent(day, more);
  const extras: ([string, string] | null)[] = [
    more.bins.length === 0 ? null : ["Bins", more.bins.join(", ")],
    more.weather === null ? null : ["Weather", more.weather],
    more.reminders === 0 ? null : ["Reminders", String(more.reminders)],
  ];
  const kind = main === null || more.guest ? "none" : dayKind(main);
  return { ...wordsOf({ kick: dayKick(day, more), big: count === 0 ? "Nothing booked" : thingsWords(count), sub: daySub(day, main, more), rows: [...factRows(dayFacts(day)), ...extras] }), tone: count === 0 ? "civic" : kind === "none" ? "jarvis" : kindTones[kind] };
}

function missingWords(read: CalendarRead): string | null {
  const lost = read.accounts.filter((one) => one.state !== "ok").length;
  return lost === 0 ? (read.accounts.some((one) => one.more) ? "There\u2019s more than I can read at once, so later days may be missing some." : null) : lost === 1 ? "One calendar couldn\u2019t be read, so there may be more." : `${capital(numberWords(lost))} calendars couldn\u2019t be read, so there may be more.`;
}

function onLine(event: CalendarEvent, now: Date, guest: boolean): string {
  const until = `until ${endWords(event, now)}`;
  return guest ? until : `${cut(event.title ?? "Busy", 28 - until.length)}, ${until}`;
}

export function weekWords(read: CalendarRead, days: CalendarDay[], guest: boolean, now: Date): LookWords {
  const count = eventsIn(days);
  const missing = missingWords(read);
  const next = nextEvent(days, now);
  const busy = busiestDay(days);
  const free = freeDay(days);
  const dayIs = (date: string) => (date === days[0]?.date ? "Today" : weekdayName(date));
  const nextRow = next === null ? null : next.on ? onLine(next.event, now, guest) : guest ? `${next.date === days[0]?.date ? "" : `${dayIs(next.date)}, `}${next.time}` : nextLine(next, days[0]?.date ?? next.date);
  return wordsOf({
    kick: `The next ${numberWords(days.length)} days`,
    big: count === 0 ? "Nothing booked" : weekLook(count),
    sub: sentences([guest ? "Only the times show while guests are here." : workingLine(days, londonNow(now).minutes), missing]),
    rows: [busy === null ? null : ["Busiest", dayIs(busy.date)], nextRow === null ? null : [next?.on === true ? "On now" : "Next", nextRow], free === null || count === 0 || missing !== null ? null : ["Free", dayIs(free.date)]],
  });
}

function weekOf(month: CalendarMonth, week: number, today: string): string {
  const first = addDays(month.days[0].date, week * 7);
  const names = ["first", "second", "third", "fourth", "fifth", "sixth"];
  if (today >= first && today < addDays(first, 7)) return "This is your busiest week.";
  return `Your busiest week ${today > first ? "was" : "is"} the ${names[week] ?? "last"} one.`;
}

const monthName = (month: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long" }).format(new Date(`${month}-15T12:00:00Z`));

export function monthWords(read: CalendarMonth, guest: boolean): LookWords {
  const facts = monthFacts(read);
  const lost = missingWords(read);
  const next = facts.nextMonth;
  const when = next === null ? "" : `, the ${ordinal(Number(next.date.slice(8)))}`;
  return wordsOf({
    kick: monthName(read.month),
    big: facts.count === 0 ? "Nothing booked" : thingsWords(facts.count),
    sub: sentences([guest ? "Only the times show while guests are here." : facts.busiestWeek === null ? null : weekOf(read, facts.busiestWeek, read.today), lost]),
    rows: guest ? [] : [facts.repeats === null ? null : [facts.repeats.title, `${facts.repeats.count} times`], facts.daysOff === 0 ? null : ["Days off", String(facts.daysOff)], next === null ? null : ["Next month", `${cut(next.title, 30 - when.length)}${when}`]],
  });
}

export function monthDraw(read: CalendarMonth, guest: boolean, words: (day: CalendarDay) => LookWords): Record<string, unknown> {
  const weeks = Math.ceil(read.days.filter((day) => day.date <= `${read.month}-31`).length / 7);
  const days = read.days.slice(0, weeks * 7);
  const inside = (day: CalendarDay) => day.date.startsWith(read.month);
  const cells: CellDraw[] = days.map((day) => {
    const tones = day.events.map((event) => eventTone(event, guest));
    const { list, extra } = inside(day) ? listOf(day, guest, 0) : { list: [], extra: 0 };
    return { key: day.date, date: String(Number(day.date.slice(8))), inside: inside(day), today: day.date === read.today, past: day.date < read.today, off: isWeekend(day.date) || bankHolidayOn(day.date) !== null, blocks: inside(day) ? tones.slice(0, cellBlocksMost) : [], more: inside(day) ? Math.max(0, tones.length - cellBlocksMost) + day.more : 0, list, extra };
  });
  return { weeks, cells, kinds: kindsIn(days.filter(inside), guest), picks: Object.fromEntries(days.filter(inside).map((day) => [day.date, words(day)])) };
}

export type Card = { title: string; sub: string; when: string; at: number };

export function whenWords(at: number, now: Date, clock = true): string {
  const { day } = londonNow(new Date(at));
  const today = londonNow(now).day;
  const time = clockOf(at);
  const near = day === today ? (clock && time >= "17:00" ? "Tonight" : "Today") : day === addDays(today, 1) ? "Tomorrow" : day > today && day < addDays(today, 7) ? weekdayName(day) : dateWords(day);
  return clock ? `${near}, ${time}` : near;
}

const waitWords: Readonly<Record<string, string>> = { office: "Next office day", home: "When you get home" };
const repeatWords: Readonly<Record<string, string>> = { daily: "Every day", weekdays: "Every weekday", weekly: "Every week" };

export function reminderCards(reminders: readonly Reminder[], now: Date): { cards: Card[]; late: string[]; today: number; week: number } {
  const today = londonNow(now).day;
  const cards: Card[] = [];
  const late: string[] = [];
  const waiting: Card[] = [];
  for (const one of reminders) {
    if (waitWords[one.kind] !== undefined && one.firedAt === null && one.snoozedTo === null) {
      waiting.push({ title: cutWords(one.text, 60), sub: "Just the once", when: waitWords[one.kind], at: Number.MAX_SAFE_INTEGER });
      continue;
    }
    if (one.kind !== "reminder") continue;
    const upcoming = one.snoozedTo ?? one.at;
    if (upcoming === null) {
      if (one.firedAt !== null) late.push(cutWords(one.text, 30));
      continue;
    }
    const at = Date.parse(upcoming);
    if (!Number.isFinite(at)) continue;
    cards.push({ title: cutWords(one.text, 60), sub: one.snoozedTo !== null ? "Put off till then" : one.repeat === null ? "Just the once" : (repeatWords[one.repeat] ?? ""), when: whenWords(at, now), at });
  }
  cards.sort((one, two) => one.at - two.at);
  const until = (last: string) => cards.filter((card) => londonNow(new Date(card.at)).day <= last).length;
  return { cards: [...cards, ...waiting], late, today: until(today), week: until(addDays(today, 6)) };
}

function dayCards(bins: BinsView | null, parcels: readonly ParcelDue[], now: Date): Card[] {
  const today = londonNow(now).day;
  const cards: Card[] = [];
  const next = bins?.next[0];
  if (next !== undefined && next.date >= today) {
    const at = Date.parse(`${next.date}T07:00:00Z`);
    cards.push({ title: "Bin day", sub: capital(next.bins.join(", ")), when: whenWords(at, now, false), at });
  }
  for (const [day, count] of parcelDays(parcels, today)) {
    const at = Date.parse(`${day}T09:00:00Z`);
    cards.push({ title: count === 1 ? "A parcel\u2019s due" : `${capital(numberWords(count))} parcels are due`, sub: "By the shop\u2019s email", when: whenWords(at, now, false), at });
  }
  return cards;
}

export function parcelDays(parcels: readonly ParcelDue[], today: string): Map<string, number> {
  const days = new Map<string, number>();
  for (const one of parcels) {
    if (one.status === "delivered" || one.day === null || one.day < today || (one.lastDay !== null && one.lastDay !== one.day)) continue;
    days.set(one.day, (days.get(one.day) ?? 0) + 1);
  }
  return days;
}

export function remindersBody(reminders: readonly Reminder[], bins: BinsView | null, parcels: readonly ParcelDue[], now: Date): LookBody {
  const { cards, late, today, week } = reminderCards(reminders, now);
  const all = [...cards, ...dayCards(bins, parcels, now)].sort((one, two) => one.at - two.at);
  const front = cards[0] ?? all[0];
  const lateRow: [string, string] | null = late.length === 0 ? null : ["Late", late.length === 1 ? late[0] : String(late.length)];
  if (front === undefined) return emptyBody({ kick: "Reminders", big: late.length === 0 ? "Nothing to do" : "Nothing coming up", sub: "Say \u201cremind me to\u2026\u201d with a time, and it\u2019ll be here.", rows: [lateRow], tone: "next" });
  const shown = [front, ...all.filter((card) => card !== front)].slice(0, cardsMost);
  return bodyOf({ kick: front.when, big: front.title, sub: front.sub === "" ? "" : `${front.sub}.`, tone: "next", rows: [["Today", today === 0 ? "none left" : `${today} left`], ["Next 7 days", String(week)], lateRow ?? ["To add one", "just tell me"]], draw: { cards: shown.map((card) => [card.title, card.sub, card.when]) } });
}

export function calendarLook(parts: CalendarParts): LookReader | undefined {
  const { calendar, reminders } = parts;
  if (calendar === undefined && reminders === undefined) return undefined;
  return async ({ now, guest, tab }) => {
    const todayNow = londonNow(now).day;
    const [read, bins, parcels] = await Promise.all([
      calendar === undefined ? null : within(calendar.read()),
      guest || parts.bins === undefined ? null : within(parts.bins(now)),
      guest || parts.parcels === undefined ? null : within(parts.parcels()),
    ]);
    const shut = guest || reminders === undefined ? null : { id: "reminder", name: "Reminders", body: remindersBody(reminders(), bins, parcels ?? [], now) };
    const page = (under: string, tabs: Parameters<typeof pageOf>[0]["tabs"]) => pageOf({ id: "calendar", title: "Calendar", under, bar: calendar === undefined ? "tabs" : "toggle", now, guest, tabs });
    if (calendar === undefined) return page("Your reminders", [shut]);

    const good = read !== null && read.source.state === "ok";
    const kept = good ? null : await within(calendar.last?.() ?? null);
    const old = kept !== null && kept.at !== null && now.getTime() - Date.parse(kept.at) < oldWeekMs ? kept : null;
    const shown = good ? read : old;
    const since = good || old === null || old.at === null ? null : `From ${sinceWords(old.at, now)}, since Google isn\u2019t answering.`;
    const failed = (): LookBody => ({ ...failedBody("Google"), sub: read !== null && read.source.why !== null ? cut(`${read.source.why.replace(/[.\s]+$/, "")}.`, 200) : "I\u2019ll keep trying." });

    const binned = new Map((bins?.next ?? []).map((day) => [day.date, day.bins]));
    const due = parcelDays(parcels ?? [], todayNow);
    const ahead = parts.ahead?.(now) ?? null;
    const extrasFor = async (date: string): Promise<DayExtras> => ({
      guest, now, today: todayNow, office: parts.office,
      outings: guest || parts.outings === undefined ? [] : ((await within(parts.outings(date))) ?? []),
      weather: weatherOn(ahead, date),
      parcels: due.get(date) ?? 0,
      bins: binned.get(date) ?? [],
      reminders: guest || reminders === undefined ? 0 : reminders().filter((one) => one.kind === "reminder" && (one.snoozedTo ?? one.at) !== null && londonNow(new Date((one.snoozedTo ?? one.at) as string)).day === date).length,
    });

    if (shown === null) {
      return page("Point at a day to lift it out", [{ id: "calendar", name: "Week", body: failed() }, { id: "month", name: "Month", body: tab === "month" ? failed() : null }, shut]);
    }
    const days = shown.days.filter((day) => day.date >= todayNow);
    const extras = await Promise.all(days.map((day) => extrasFor(day.date)));
    const draws = days.map((day, index) => dayDraw(day, todayNow, guest, extras[index].parcels));
    const kinds = kindsIn(days, guest, extras.some((one) => one.parcels > 0));
    const words = weekWords(shown, days, guest, now);
    const week: LookBody = { ...words, sub: cut(sentences([since, words.sub]), 200), state: "ok", tone: "jarvis", draw: { days: draws, kinds } };
    const month = tab === "month" && calendar.month !== undefined ? await within(calendar.month()) : null;
    const monthBody = (): LookBody => {
      if (month === null || month.source.state !== "ok") return failed();
      const nearby = new Map(days.map((day, index) => [day.date, extras[index]]));
      const plain = (date: string): DayExtras => ({ guest, now, today: todayNow, office: date >= todayNow ? parts.office : undefined, outings: [], weather: null, parcels: 0, bins: binned.get(date) ?? [], reminders: 0 });
      return bodyOf({ ...monthWords(month, guest), tone: "civic", draw: monthDraw(month, guest, (day) => {
        const { tone: _tone, ...said } = dayWords(day, nearby.get(day.date) ?? plain(day.date));
        return day.date < todayNow ? { ...said, sub: day.events.length === 0 ? "Nothing in the calendar." : pastSub(day, guest) } : said;
      }) });
    };
    return page(guest ? "Only the times, while guests are here" : "Point at a day to lift it out", [
      { id: "calendar", name: "Week", body: week },
      calendar.month === undefined ? null : { id: "month", name: "Month", body: tab === "month" ? monthBody() : null },
      shut,
      ...days.map((day, index) => {
        const { tone, ...said } = dayWords(day, extras[index]);
        return { id: dayTab(day.date), name: weekdayName(day.date), of: "calendar", body: { ...said, sub: cut(sentences([since, said.sub, missingWords(shown)]), 200), state: "ok" as const, tone, draw: { on: index } } };
      }),
    ]);
  };
}

function pastSub(day: CalendarDay, guest: boolean): string {
  if (guest) return "Been and gone.";
  const main = day.events.find((event) => !event.allDay && dayKind(event) !== "work") ?? day.events[0];
  const carried = main.allDay ? "all day" : carriedWords(main, day.date);
  return carried !== null ? `${titleOf(main, false)}, ${carried}.` : `${titleOf(main, false)} was at ${clockIn(main.start)}.`;
}

export function weatherOn(ahead: Ahead | null, date: string): string | null {
  const day = ahead?.days.find((one) => one.date === date);
  return day === undefined ? null : dayLine(day);
}
