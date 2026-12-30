import { longestGap, dayKind } from "../google/day-facts.js";
import { londonDay, type CalendarDay, type CalendarEvent } from "../google/calendar.js";
import type { CommuteJourney } from "../commute/record.js";
import type { DayMapWhole } from "../daymap/daymap.js";
import { rideAround, type Leg } from "../daymap/draw.js";
import { scoreWords } from "../fiveaside/scores.js";
import { rainWas, wasWords, type PastHour } from "../forecast/past.js";
import { capital, numberWords } from "../forecast/words.js";
import type { LeaveView } from "../trains/leave.js";
import { clockMinutes } from "../trains/alerts.js";
import { clockOf, cut, rowsOf } from "./parts.js";
import type { LookTone } from "./types.js";

export type BitKind = "train" | "office" | "lunch" | "football" | "event" | "place" | "home" | "trainhome";
export type DayBit = { kind: BitKind; from: number; to: number; name: string; chip: string; tone: LookTone; place: string | null; weight: number; words: { kick: string; big: string; sub: string; rows: [string, string][] } };
export type Score = { us: number; them: number };
export type BitsFrom = {
  day: string;
  midnight: number;
  minute: number;
  over: boolean;
  whole: DayMapWhole | null;
  work: string | null;
  calendar: CalendarDay | null;
  morning: CommuteJourney | null;
  evening: CommuteJourney | null;
  leave: LeaveView | null;
  stations: { from: string; to: string } | null;
  past: PastHour[];
  score: Score | null;
  football: (event: Pick<CalendarEvent, "title" | "location">) => boolean;
  leaveBy: (event: CalendarEvent) => string | null;
  lastSeen?: number | null;
};

export const bitsMost = 4;
export const lunchFrom = 11 * 60 + 15;
export const lunchUntil = 14 * 60 + 30;
export const lunchLeast = 8;
export const lunchMost = 150;
export const placeLeast = 10;
export const workLeast = 180;
export const workBefore = 14 * 60;
export const quietAfter = 2 * 60;
export const missedAfter = 20;
export const rideGuess = 30;
export const nbsp = "\u00a0";
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });

type Stay = { id: string; name: string; home: boolean; from: number; to: number | null };

export function spanWords(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  if (whole < 60) return `${whole}${nbsp}min`;
  const hours = Math.floor(whole / 60);
  return whole % 60 === 0 ? `${hours}${nbsp}hour${hours === 1 ? "" : "s"}` : `${hours}${nbsp}h${nbsp}${whole % 60}`;
}

export function gapWords(minutes: number): string {
  const halves = Math.round(minutes / 30);
  if (minutes < 60 || Math.abs(halves * 30 - minutes) > 5) return minutes < 60 ? `${minutes} minutes` : spanWords(minutes);
  const hours = Math.floor(halves / 2);
  if (halves % 2 === 0) return hours === 1 ? "an hour" : `${numberWords(hours)} hours`;
  return hours === 1 ? "an hour and a half" : `${numberWords(hours)} and a half hours`;
}

export function kmWords(metres: number): string {
  return metres < 950 ? `${Math.max(1, Math.round(metres / 50)) * 50}${nbsp}m` : `${(metres / 1000).toFixed(1)}${nbsp}km`;
}

export function runningLate(late: number | null): string | null {
  return late === null ? null : late < 5 ? "on time" : `${late}${nbsp}min late`;
}

function staysOf(whole: DayMapWhole | null): Stay[] {
  return whole === null ? [] : whole.view.stops.map((stop, index) => ({ id: whole.places[index] ?? "", name: stop.name, home: stop.home, from: stop.from, to: stop.to })).sort((a, b) => a.from - b.from);
}

function workStays(stays: Stay[], work: string | null, minute: number, day: string): Stay[] {
  if (work !== null) return stays.filter((stay) => stay.id === work);
  if ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) return [];
  const totals = new Map<string, number>();
  for (const stay of stays) if (!stay.home && stay.from < workBefore) totals.set(stay.id, (totals.get(stay.id) ?? 0) + (stay.to ?? minute) - stay.from);
  const longest = [...totals].sort((a, b) => b[1] - a[1])[0];
  return longest === undefined || longest[1] < workLeast ? [] : stays.filter((stay) => stay.id === longest[0]);
}

export function walkedIn(legs: readonly Leg[], from: number, to: number): number {
  return legs.filter((leg) => leg.kind === "walk" && leg.from >= from - 3 && leg.to <= to + 3).reduce((sum, leg) => sum + leg.metres, 0);
}

const eventMinutes = (event: CalendarEvent, midnight: number) => ({ from: Math.round((Date.parse(event.start) - midnight) / 60_000), to: Math.round((Date.parse(event.end) - midnight) / 60_000) });

function trainBit(from: BitsFrom, stays: Stay[], legs: readonly Leg[]): DayBit | null {
  const journey = from.morning;
  const nudge = from.leave !== null && from.leave.state !== "off today" ? from.leave : null;
  const train = journey?.taken ?? nudge?.train ?? null;
  if (train === null) return null;
  const at = clockMinutes(train) ?? 0;
  const expected = nudge?.expected === undefined || nudge.expected === null ? null : nudge.expected === "On time" ? 0 : clockMinutes(nudge.expected) === null ? null : (clockMinutes(nudge.expected) as number) - at;
  const base = { kind: "train" as const, from: at, chip: train, name: "Train in", tone: "civic" as const, place: null, weight: 80 };
  const usual = nudge === null ? null : nudge.usual;
  const between = from.stations === null ? null : `${from.stations.from} to ${from.stations.to}`;
  const cancelled = journey?.cancelled === true && journey.planned !== null && journey.planned !== train ? `The ${journey.planned} was cancelled.` : nudge?.usualCancelled === true && usual !== train ? `The ${usual} was cancelled.` : null;
  const leftAt = [...stays].reverse().find((stay) => stay.home && stay.to !== null && stay.to <= at + 5)?.to ?? null;
  const ride = rideAround(legs, at);
  if (journey === null && ride === null) {
    const goes = at + Math.max(0, expected ?? 0);
    const gone = from.minute >= goes;
    if (gone && stays.some((stay) => stay.home && stay.from <= goes && (stay.to ?? from.minute) >= goes + missedAfter)) return null;
    const bus = nudge?.bus === true;
    const running = gone ? null : nudge?.delayed === true ? "delayed" : runningLate(nudge?.board === "timetable" || nudge?.notListed === true ? null : expected);
    return { ...base, ...(bus ? { name: "Bus in" } : {}), to: goes + rideGuess, words: { kick: bus ? "Your bus in" : "Your train in", big: train, sub: [bus ? "It’s a replacement bus." : null, between === null ? null : `${between}${running === null ? "" : `, ${running}`}.`, cancelled].filter(Boolean).join(" "), rows: rowsOf([leftAt === null ? ["Leave by", gone ? null : (nudge?.leaveAt ?? null)] : ["Left home", clockAt(from, leftAt)], ["Platform", nudge?.platform ?? null]]) } };
  }
  const minutes = journey?.ride ?? (ride === null ? null : Math.round(ride.to - ride.from));
  const late = journey === null ? null : journey.late;
  const running = runningLate(late);
  const guess = journey !== null && journey.by === "usual" ? "Your usual train." : null;
  const line = between === null ? (running === null ? null : `${capital(running)}.`) : `${between}${running === null ? "" : `, ${running}`}.`;
  return {
    ...base,
    to: ride === null ? at + (minutes ?? rideGuess) : ride.to,
    words: {
      kick: "This morning",
      big: minutes === null ? train : spanWords(minutes),
      sub: [line, cancelled, guess].filter(Boolean).join(" "),
      rows: rowsOf([["Left home", leftAt === null ? null : clockAt(from, leftAt)], ["Platform", journey?.platform ?? nudge?.platform ?? null], ["Got in", ride === null ? null : `about ${clockAt(from, ride.to)}`], ["Train", minutes === null ? null : `the ${train}`]]),
    },
  };
}

function trainHomeBit(from: BitsFrom, stays: Stay[], legs: readonly Leg[]): DayBit | null {
  const journey = from.evening;
  if (journey === null || journey.taken === null) return null;
  const at = clockMinutes(journey.taken) ?? 0;
  const ride = rideAround(legs, at);
  const minutes = journey.ride ?? (ride === null ? null : Math.round(ride.to - ride.from));
  const running = runningLate(journey.late);
  const home = stays.find((stay) => stay.home && stay.from >= at)?.from ?? null;
  const between = from.stations === null ? null : `${from.stations.to} to ${from.stations.from}`;
  const line = between === null ? (running === null ? null : `${capital(running)}.`) : `${between}${running === null ? "" : `, ${running}`}.`;
  return { kind: "trainhome", from: at, to: ride?.to ?? at + (minutes ?? rideGuess), name: "Train home", chip: journey.taken, tone: "civic", place: null, weight: 55, words: { kick: "On the way home", big: minutes === null ? journey.taken : spanWords(minutes), sub: [line, journey.by === "usual" ? "Your usual train." : null].filter(Boolean).join(" "), rows: rowsOf([["Train", `the ${journey.taken}`], ["Platform", journey.platform], ["Home by", home === null ? null : clockAt(from, home)]]) } };
}

function officeBit(from: BitsFrom, work: Stay[]): DayBit | null {
  const first = work[0];
  const last = work[work.length - 1];
  if (first === undefined || last === undefined) return null;
  const there = last.to === null && !from.over;
  const until = last.to ?? from.minute;
  const away = work.slice(1).reduce((sum, stay, index) => sum + (stay.from - (work[index].to ?? stay.from) > lunchMost ? stay.from - (work[index].to ?? stay.from) : 0), 0);
  const long = until - first.from - away;
  const events = (from.calendar?.events ?? []).filter((event) => !event.allDay && londonDay(new Date(event.start)) === from.day).map((event) => eventMinutes(event, from.midnight)).filter((event) => event.from < Math.max(until, there ? 17 * 60 : 0) && event.to > first.from);
  const gap = there ? null : longestGap(events);
  const count = from.calendar === null ? null : events.length;
  const sub = [there ? stillThere(from, "You’re still there.") : null, count === null ? null : count === 0 ? "Nothing in your calendar." : `${capital(numberWords(count))} thing${count === 1 ? "" : "s"} in your calendar.`, gap === null ? null : `Longest gap was ${gapWords(gap.minutes)}.`].filter(Boolean).join(" ");
  return { kind: "office", from: first.from, to: until, name: cut(first.name, 14), chip: clockAt(from, first.from), tone: "jarvis", place: first.name, weight: 90, words: { kick: first.name, big: there ? `${spanWords(long)} so far` : spanWords(long), sub, rows: rowsOf([["Got there", clockAt(from, first.from)], ["Left", there || last.to === null ? null : clockAt(from, last.to)], ["In your calendar", count === null || count === 0 ? null : String(count)]]) } };
}

function lunchBit(from: BitsFrom, work: Stay[], stays: Stay[], legs: readonly Leg[]): DayBit | null {
  const outs = work.slice(1).flatMap((stay, index) => {
    const left = work[index].to;
    return left === null || stay.from - left < 5 ? [] : [{ left, back: stay.from }];
  });
  const lunch = outs.filter((out) => out.left >= lunchFrom && out.left <= lunchUntil && out.back - out.left >= lunchLeast && out.back - out.left <= lunchMost).sort((a, b) => b.back - b.left - (a.back - a.left))[0];
  if (lunch === undefined) return null;
  const place = stays.find((stay) => !stay.home && !work.includes(stay) && stay.from >= lunch.left - 1 && (stay.to ?? Infinity) <= lunch.back + 1) ?? null;
  const metres = walkedIn(legs, lunch.left, lunch.back);
  const at = (minute: number) => new Date(from.midnight + minute * 60_000);
  const gone = work[work.length - 1].to !== null;
  return { kind: "lunch", from: lunch.left, to: lunch.back, name: "Lunch", chip: clockAt(from, lunch.left), tone: "watch", place: place?.name ?? null, weight: 70, words: { kick: place?.name ?? "Out for lunch", big: `${spanWords(lunch.back - lunch.left)} out`, sub: outs.length === 1 ? `The only time you${gone ? "" : "’ve"} left ${work[0].name.replace(/^The /, "the ")}.` : `You were out ${outs.length === 2 ? "twice" : `${numberWords(outs.length)} times`} today.`, rows: rowsOf([["Walked", metres < 50 ? null : kmWords(metres)], ["Back by", clockAt(from, lunch.back)], ["Weather", wasWords(from.past, at(lunch.left), at(lunch.back))]]) } };
}

function clockAt(from: BitsFrom, minute: number): string {
  return clockOf(from.midnight + Math.round(minute) * 60_000);
}

function stillThere(from: BitsFrom, words: string): string {
  const seen = from.lastSeen;
  if (seen === undefined || seen === null || from.minute - seen <= quietAfter) return words;
  return seen < 0 ? `Your phone ${from.over ? "didn\u2019t say where you were" : "hasn\u2019t said where you are today"}.` : `Your phone last said so at ${clockAt(from, seen)}.`;
}

function homeAfter(from: BitsFrom, stays: Stay[], minute: number): string | null {
  const next = stays.find((stay) => stay.from >= minute - 1);
  return next === undefined || !next.home ? null : `Home by ${clockAt(from, next.from)}.`;
}

function eventBit(from: BitsFrom, event: CalendarEvent, stays: Stay[], work: Stay[], legs: readonly Leg[]): DayBit {
  const span = eventMinutes(event, from.midnight);
  const football = from.football(event);
  const title = cut(event.title ?? "Busy", 28);
  const kind = dayKind(event);
  const tone: LookTone = football ? "next" : kind === "work" ? "jarvis" : kind === "out" ? "watch" : kind === "fun" ? "next" : "civic";
  const start = clockOf(event.start);
  const end = clockOf(event.end);
  const stay = stays.filter((one) => !one.home && !work.includes(one)).map((one) => ({ one, shared: Math.min(one.to ?? from.minute, span.to) - Math.max(one.from, span.from) })).filter((one) => one.shared >= 10).sort((a, b) => b.shared - a.shared)[0]?.one ?? null;
  const coming = event.guests === undefined ? null : `${event.guests.yes} of ${event.guests.asked}`;
  const base = { kind: football ? ("football" as const) : ("event" as const), from: span.from, to: span.to, name: cut(event.title ?? "Busy", 14), chip: start, tone, place: stay?.name ?? null, weight: football ? 100 : 60 + (span.from > from.minute ? 20 : 0) + (stay === null ? 0 : 5) };
  if (span.to > from.minute && !from.over) {
    const on = span.from <= from.minute;
    const away = span.from - from.minute;
    const halves = Math.round(away / 30) * 30;
    const lasts = span.to - span.from >= 1440;
    const till = lasts ? dayWords.format(new Date(event.end)) : end;
    const leaveBy = on ? null : from.leaveBy(event);
    return { ...base, words: { kick: on ? "On now" : `Today at ${start}`, big: title, sub: on ? `Till ${till}.` : leaveBy === null ? `In ${away < 60 ? `${Math.max(1, away)}${nbsp}minute${away <= 1 ? "" : "s"}` : `${Math.abs(halves - away) > 5 ? "about " : ""}${gapWords(halves)}`}.` : `Leave by ${leaveBy}.`, rows: rowsOf([["Ends", on ? null : till], ["Coming", coming]]) } };
  }
  const there = stay === null ? null : (stay.to ?? from.minute) - stay.from;
  const before = stay === null ? null : [...stays].reverse().find((one) => one.to !== null && one.to <= stay.from + 1 && one !== stay) ?? null;
  const metres = stay === null || before === null || before.to === null ? 0 : walkedIn(legs, before.to, stay.from);
  const at = (minute: number) => new Date(from.midnight + minute * 60_000);
  const home = homeAfter(from, stays, stay?.to ?? span.to);
  const walked: [string, string | null] = ["Walked there", metres < 100 ? null : kmWords(metres)];
  if (football) {
    const rain = rainWas(from.past, at(span.from), at(span.to));
    return { ...base, words: { kick: title, big: from.score !== null ? capital(scoreWords(from.score)) : there === null ? "All done" : spanWords(there), sub: [from.score === null ? "How did you get on? Tell me the score." : null, home].filter(Boolean).join(" "), rows: rowsOf([[`At ${stay === null ? "it" : "the pitch"}`, there === null ? null : `${Math.round(there)}${nbsp}minutes`], walked, ["Rain", rain], ["Ended", there === null ? end : null]]) } };
  }
  return { ...base, words: { kick: `${start} to ${end}`, big: title, sub: [stay === null ? null : `You were at ${stay.name.replace(/^The /, "the ")} for ${spanWords(there ?? 0)}.`, home].filter(Boolean).join(" "), rows: rowsOf([["Got there", stay === null ? null : clockAt(from, stay.from)], walked, ["Weather", stay === null ? null : wasWords(from.past, at(span.from), at(span.to))]]) } };
}

function placeBit(from: BitsFrom, stay: Stay, stays: Stay[], legs: readonly Leg[]): DayBit {
  const there = stay.to === null && !from.over;
  const until = stay.to ?? from.minute;
  const before = [...stays].reverse().find((one) => one.to !== null && one.to <= stay.from + 1 && one !== stay) ?? null;
  const metres = before === null || before.to === null ? 0 : walkedIn(legs, before.to, stay.from);
  return { kind: "place", from: stay.from, to: until, name: cut(stay.name, 14), chip: clockAt(from, stay.from), tone: "watch", place: stay.name, weight: 30 + Math.min(20, (until - stay.from) / 10), words: { kick: stay.name, big: `${spanWords(until - stay.from)}${there ? " so far" : ""}`, sub: there ? stillThere(from, "You’re still there.") : (homeAfter(from, stays, until) ?? ""), rows: rowsOf([["Got there", clockAt(from, stay.from)], ["Left", there ? null : clockAt(from, until)], ["Walked there", metres < 100 ? null : kmWords(metres)]]) } };
}

function homeBit(from: BitsFrom, stays: Stay[]): DayBit | null {
  if (stays.length === 0 || stays.some((stay) => !stay.home) || from.minute < 9 * 60) return null;
  return { kind: "home", from: 0, to: from.minute, name: "Home", chip: from.over ? "All day" : "Today", tone: "field", place: stays[0].name, weight: 35, words: { kick: from.over ? "All day" : "Today so far", big: "At home", sub: stillThere(from, from.over ? "You stayed in all day." : "You haven’t been anywhere yet."), rows: [] } };
}

export function bitsOf(from: BitsFrom): DayBit[] {
  const stays = staysOf(from.whole);
  const legs = from.whole?.legs ?? [];
  const work = workStays(stays, from.work, from.minute, from.day);
  const office = officeBit(from, work);
  const lunch = lunchBit(from, work, stays, legs);
  const insideWork = (event: CalendarEvent) => {
    const span = eventMinutes(event, from.midnight);
    return office !== null && span.from >= office.from - 30 && span.from < (work[work.length - 1].to === null ? Math.max(office.to, 17 * 60) : office.to);
  };
  const events = (from.calendar?.events ?? []).filter((event) => !event.allDay && event.kind !== "birthday" && event.title !== null && londonDay(new Date(event.start)) === from.day && !insideWork(event)).map((event) => eventBit(from, event, stays, work, legs));
  const used = new Set([lunch?.place, ...events.map((one) => one.place)].filter((one): one is string => typeof one === "string"));
  const places = stays.filter((stay) => !stay.home && !work.includes(stay) && !used.has(stay.name) && (stay.to ?? from.minute) - stay.from >= placeLeast).map((stay) => placeBit(from, stay, stays, legs));
  const all = [trainBit(from, stays, legs), office, lunch, trainHomeBit(from, stays, legs), homeBit(from, stays), ...events, ...places].filter((one): one is DayBit => one !== null);
  return all.sort((a, b) => b.weight - a.weight || a.from - b.from).slice(0, bitsMost).sort((a, b) => a.from - b.from);
}

export function bitNow(bits: readonly DayBit[], minute: number): number {
  const going = bits.findLastIndex((bit) => bit.from <= minute && (bit.kind === "office" || bit.kind === "place" ? bit.to >= minute : bit.to > minute));
  if (going !== -1) return going;
  const next = bits.findIndex((bit) => bit.from > minute);
  return next === -1 ? Math.max(0, bits.length - 1) : next;
}
