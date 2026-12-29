import type { CommuteView } from "../../commute/log.js";
import { reliableLeastDays, type Reliable } from "../../commute/month.js";
import type { CommuteJourney } from "../../commute/record.js";
import type { DayMapWhole } from "../../daymap/daymap.js";
import type { HubEvent } from "../../events/feed.js";
import type { PastHour } from "../../forecast/past.js";
import { addDays, londonMidnight, type CalendarDay, type CalendarEvent } from "../../google/calendar.js";
import { weekdayName, type GoodnightPage } from "../../goodnight/goodnight.js";
import { londonNow } from "../../trains/alerts.js";
import type { LeaveView } from "../../trains/leave.js";
import type { WakeView } from "../../wakelight/wake.js";
import { bitNow, bitsOf, nbsp, type DayBit, type Score } from "../day-bits.js";
import { nightBody, nightChip, nightEnds } from "../day-night.js";
import { beadsOf, countFrom, neededWords, thingsOf, type Thing } from "../day-things.js";
import { trailOf } from "../day-trail.js";
import { bodyOf, emptyBody, failedBody, pageOf, within } from "../parts.js";
import type { LookAsk, LookBody, LookReader, LookTab } from "../types.js";

export type DaymapParts = {
  map?: (choice: "today" | "yesterday") => Promise<DayMapWhole>;
  work?: string | null;
  calendar?: (day: string, now: Date) => Promise<CalendarDay | null>;
  commute?: (now: Date, month?: string) => Promise<CommuteView>;
  leave?: (now: Date) => LeaveView;
  stations?: (now: Date) => Promise<{ from: string; to: string } | null>;
  events?: (day: string) => HubEvent[];
  changed?: (day: string) => string[];
  past?: (now: Date) => PastHour[];
  score?: (day: string) => Promise<Score | null>;
  football?: (event: Pick<CalendarEvent, "title" | "location">) => boolean;
  leaveBy?: (day: string) => Promise<ReadonlyMap<string, string>>;
  goodnight?: (now: Date) => Promise<GoodnightPage>;
  wakeAt?: (now: Date) => string | null;
  lights?: (now: Date) => WakeView;
  mode?: () => string | null;
  held?: () => number;
  bedtimeFrom?: number | null;
};

export const bitIds = ["stopa", "stopb", "stopc", "stopd"] as const;
export const lateOpens = 22 * 60;
export const quietFrom = 10 * 60;
export const marksMost = 40;
export const dotsMost = 32;
const monthShort = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "short" });
const monthLong = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long" });
const dateWords = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

export function startKey(event: Pick<CalendarEvent, "title" | "start">): string {
  return `${event.start} ${event.title ?? ""}`;
}

export function dayUnder(day: string): string {
  return dateWords.format(new Date(`${day}T12:00:00Z`)).replace(",", "");
}

function monthBack(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
}

function sameTrain(a: Reliable | null, b: Reliable | null): boolean {
  return a !== null && b !== null && a.way === b.way && a.train === b.train;
}

export function latesOf(journey: CommuteJourney): (number | null)[] {
  if (journey.taken === null) return [];
  return journey.change === null || journey.change.caught === null ? [journey.late] : [journey.late, journey.change.late];
}

export function commuteBody(view: CommuteView | null, thisMonth: string, rail: boolean): LookBody {
  if (view === null) return failedBody("your commute");
  const stats = view.stats;
  const name = monthLong.format(new Date(`${view.month}-15T12:00:00Z`));
  const kick = view.month === thisMonth ? "Your commute this month" : `Your commute in ${name}`;
  const lates = view.journeys.flatMap(latesOf);
  const known = lates.filter((late) => late !== null);
  if (known.length === 0) return emptyBody({ kick, big: "No trains yet", sub: lates.length > 0 ? "I saw your trains, but not how late they ran." : stats.journeys > 0 ? "I saw the trains, but not which one you got. Tap On my way as you leave and I’ll know." : "Your next office day starts the count.", tone: "civic", draw: { kind: "days", marks: [], rail: false } });
  const marks = [...view.journeys].reverse().slice(rail ? -dotsMost : -marksMost).map((journey) => {
    const mine = latesOf(journey).filter((late) => late !== null);
    const late = mine.length === 0 ? null : Math.max(...mine);
    return { day: String(Number(journey.day.slice(8))), way: journey.way, state: late === null ? "unknown" : late >= view.lateFrom ? "late" : "ok", late };
  });
  const changes = view.journeys.some((journey) => latesOf(journey).length > 1);
  return bodyOf({
    kick,
    big: `${known.filter((late) => late < view.lateFrom).length} of ${known.length}`,
    sub: `On time${changes ? ", counting the train after each change" : ""}${stats.known < stats.journeys || known.length < lates.length ? ", of the ones I saw" : ""}.${stats.cancelled > 0 ? ` Your usual was cancelled ${stats.cancelled === 1 ? "once" : `${stats.cancelled} times`}.` : ""}`,
    rows: [["Lost to delays", view.journeys.every((journey) => journey.lost === null) ? null : stats.lost === 0 ? "nothing" : `${stats.lost}${nbsp}min`], ["Best train", stats.reliable === null ? null : `the ${stats.reliable.train}`], ["Worst", stats.worst === null || sameTrain(stats.worst, stats.reliable) ? null : `the ${stats.worst.train}`], stats.reliable === null ? ["Best train", `needs ${reliableLeastDays} days to say`] : null],
    tone: "civic",
    draw: { kind: "days", marks, rail },
  });
}

export function happenedBody(things: Thing[] | null, over = false): LookBody {
  if (things === null) return failedBody("the hub’s day");
  if (things.length === 0) return emptyBody({ kick: "Around the hub", big: "All quiet", sub: over ? "Nothing to tell you about that day." : "Nothing to tell you yet. Prints, deals and anything that breaks will show here.", tone: "jarvis", draw: { kind: "beads", beads: [] } });
  return bodyOf({
    kick: "Around the hub",
    big: things.length === 1 ? "1 thing" : `${things.length} things`,
    sub: neededWords(things),
    rows: [["From the server", countFrom(things, "server")], ["From Jarvis", countFrom(things, "jarvis")], ["Deals", countFrom(things, "deals")], ["Prints", countFrom(things, "prints")], ["Around the house", countFrom(things, "home")]],
    tone: "jarvis",
    draw: { kind: "beads", beads: beadsOf(things) },
  });
}

function quietSub(whole: DayMapWhole | null, calendar: CalendarDay | null): string {
  const stayed = whole !== null && whole.view.stops.length > 0 && whole.view.stops.every((stop) => stop.home);
  const free = calendar !== null && calendar.events.length === 0;
  return stayed ? `You stayed in${free ? ", and nothing was booked" : ""}.` : free ? "Nothing was booked." : "I didn’t see much of it.";
}

function soFar(whole: DayMapWhole | null, calendar: CalendarDay | null, unread: string | null, early: boolean): { big: string; sub: string } {
  if (early && unread === null) return { big: "Just starting", sub: "Nothing’s happened yet. Your day fills in as it goes." };
  const parts = [whole !== null && whole.view.stops.length === 0 ? "I haven’t seen you go anywhere yet." : null, calendar?.events.length === 0 ? "Nothing’s booked today." : null, unread].filter(Boolean);
  return { big: early ? "Just starting" : "Quiet so far", sub: parts.length === 0 ? "Your day fills in as it goes." : parts.join(" ") };
}

function placeIndex(names: string[], place: string | null): number | null {
  const at = place === null ? -1 : names.indexOf(place);
  return at === -1 ? null : at;
}

export function daymapLook(parts: DaymapParts): LookReader | undefined {
  if (parts.map === undefined && parts.calendar === undefined && parts.commute === undefined && parts.events === undefined && parts.goodnight === undefined) return undefined;
  return async (ask: LookAsk) => {
    if (ask.guest) return pageOf({ id: "daymap", title: "Your day", under: "Private while guests are here", bar: "steps", now: ask.now, guest: true, tabs: [] });
    const time = londonNow(ask.now);
    const over = time.minutes < nightEnds;
    const day = over ? addDays(time.day, -1) : time.day;
    const midnight = londonMidnight(day).getTime();
    const minute = Math.round((Math.min(ask.now.getTime(), londonMidnight(addDays(day, 1)).getTime()) - midnight) / 60_000);
    const [whole, calendar, commuteNow, stations, score, leaves, goodnight] = await Promise.all([
      within(parts.map?.(over ? "yesterday" : "today")),
      within(parts.calendar?.(day, ask.now)),
      within(parts.commute?.(ask.now, day.slice(0, 7))),
      within(parts.stations?.(ask.now)),
      within(parts.score?.(day)),
      within(over ? undefined : parts.leaveBy?.(day)),
      within(parts.goodnight?.(ask.now)),
    ]);
    const month = day.slice(0, 7);
    const commute = commuteNow !== null && commuteNow.stats.journeys === 0 && commuteNow.months.some((one) => one.month === monthBack(month) && one.journeys > 0) ? ((await within(parts.commute?.(ask.now, monthBack(month)))) ?? commuteNow) : commuteNow;
    const journey = (way: CommuteJourney["way"]) => commuteNow?.journeys.find((one) => one.day === day && one.way === way) ?? null;
    const past = parts.past?.(ask.now) ?? [];
    const lastSeen = whole === null || whole.view.stops.length === 0 ? null : (whole.view.drawing.at(-1)?.m ?? -1);
    const bits = bitsOf({ day, midnight, minute, over, whole, work: parts.work ?? null, calendar, morning: journey("morning"), evening: journey("evening"), leave: over ? null : (parts.leave?.(ask.now) ?? null), stations, past, score, football: parts.football ?? (() => false), leaveBy: (event) => leaves?.get(startKey(event)) ?? null, lastSeen });
    const mapFailed = parts.map !== undefined && whole === null;
    const map = whole === null ? null : trailOf(whole.view, bits.flatMap((bit) => bit.place ?? []));
    const names = map?.places.map((place) => place.name) ?? [];
    const drawn = map !== null && (map.pieces.length > 0 || map.places.length > 0);
    const beads = bits.map((bit) => ({ time: bit.chip, name: bit.name, tone: bit.tone }));
    const drawOf = (bit: DayBit, index: number): Record<string, unknown> => ({ kind: drawn ? "map" : "line", at: placeIndex(names, bit.place), from: bit.from, upto: Math.min(minute, bit.to ?? minute), on: index, ...(drawn ? {} : { beads }) });
    const unread = parts.calendar !== undefined && calendar === null && !over ? "I couldn’t read your calendar." : null;
    const lost = [mapFailed ? "I can’t see where you’ve been today." : null, unread].filter(Boolean).join(" ");
    const bodies = bits.map((bit, index) => bodyOf({ ...bit.words, sub: [bit.words.sub, index === 0 ? lost : null].filter(Boolean).join(" "), tone: bit.tone, draw: drawOf(bit, index) }));
    const tabs: LookTab[] = bits.map((bit, index) => ({ id: bitIds[index], name: bit.name, chip: bit.chip, body: bodies[index] }));
    if (tabs.length === 0 && (parts.map !== undefined || parts.calendar !== undefined)) {
      const now = soFar(whole, calendar, unread, time.minutes < quietFrom);
      const body = mapFailed ? { ...failedBody("your map"), sub: `${lost} I’ll keep trying.` } : emptyBody({ kick: over ? "All day" : "Today", big: over ? "A quiet one" : now.big, sub: over ? quietSub(whole, calendar) : now.sub, tone: "field", draw: drawn ? { kind: "map", at: null, from: 0, upto: minute, on: 0 } : { kind: "line", beads: [], on: 0, at: null, from: 0, upto: 0 } });
      tabs.push({ id: bitIds[0], name: over ? weekdayName(day) : "Today", chip: over ? "All day" : "So far", body });
    }
    if (parts.commute !== undefined) tabs.push({ id: "commute", name: "My commute", chip: monthShort.format(new Date(`${(commute?.month ?? month)}-15T12:00:00Z`)), body: commuteBody(commute, month, drawn && (map?.pieces.some((piece) => piece.k === "ride") ?? false)) });
    if (parts.events !== undefined) {
      let things: Thing[] | null = null;
      try {
        const home = whole === null ? [] : whole.view.stops.filter((stop, index) => stop.home && index > 0 && stop.from > 0).map((stop): Thing => ({ at: midnight + stop.from * 60_000, name: "You got in", tone: "jarvis", from: "you", bad: false }));
        const changed = (parts.changed?.(day) ?? []).map((at): Thing => ({ at: Date.parse(at), name: "Did that for you", tone: "jarvis", from: "jarvis", bad: false }));
        things = thingsOf(parts.events(day), [...home, ...changed]);
      } catch {
        things = null;
      }
      tabs.push({ id: "today", name: "What happened", chip: "All day", body: happenedBody(things, over) });
    }
    if (parts.goodnight !== undefined) tabs.push({ id: "goodnight", name: "Goodnight", chip: nightChip(parts.bedtimeFrom ?? null), body: nightBody({ page: goodnight, now: ask.now, wakeAt: parts.wakeAt?.(ask.now) ?? null, bedtime: parts.mode?.() === "bedtime", held: parts.held?.() ?? null, lights: parts.lights?.(ask.now) ?? null }) });
    const first = tabs.find((tab) => tab.body?.draw !== null && tab.body?.draw?.kind === "map") ?? tabs.find((tab) => tab.id === "commute" && drawn && tab.body?.draw?.rail === true);
    if (first?.body?.draw && map !== null) first.body.draw.map = map;
    const night = parts.goodnight !== undefined && (over || time.minutes >= lateOpens || parts.mode?.() === "bedtime");
    return pageOf({ id: "daymap", title: "Your day", under: dayUnder(day), bar: "steps", now: ask.now, opens: night ? "goodnight" : bits.length === 0 ? null : bitIds[bitNow(bits, minute)], guest: ask.guest, tabs });
  };
}
