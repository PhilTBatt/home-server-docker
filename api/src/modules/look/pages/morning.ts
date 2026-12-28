import type { CommuteJourney } from "../../commute/record.js";
import type { DisruptionCard } from "../../disruptions/disruptions.js";
import { firstWet, nextHours, wetnessOf, type Ahead } from "../../forecast/ahead.js";
import { morningLine, rainRow, staleWords, takeWords, umbrellaHours, warmRow } from "../../forecast/said.js";
import { capital, hourWords, isWetSky, wetName } from "../../forecast/words.js";
import { dayKind } from "../../google/day-facts.js";
import { londonDay, type CalendarDay } from "../../google/calendar.js";
import { nightEndsMinutes, noonMinutes } from "../../goodnight/goodnight.js";
import type { LastNight, NightItem } from "../../morning/last-night.js";
import type { MorningPhase, MorningView } from "../../morning/morning.js";
import type { Reminder } from "../../reminders/reminders.js";
import { clockMinutes, londonNow } from "../../trains/alerts.js";
import type { LeaveView } from "../../trains/leave.js";
import { gapFrom, type MyTrain } from "../../trains/my-train.js";
import { afterWords, awayWords, busWords, changeLine, firstLine, goesFirst, whereLine } from "../../trains/my-train-words.js";
import { nbsp } from "../day-bits.js";
import { dayOffName } from "../day-night.js";
import { bodyOf, clockOf, cut, failedBody, pageOf, within } from "../parts.js";
import type { LookAsk, LookBody, LookPage, LookReader, LookTab, LookTone } from "../types.js";
import { listWords } from "./home-notes.js";

export type MorningParts = {
  morning?: (now: Date) => MorningView;
  office?: (now: Date) => boolean;
  dropped?: (view: MorningView, now: Date) => boolean;
  leave?: (now: Date) => LeaveView;
  train?: (now: Date) => Promise<MyTrain>;
  tram?: (train: string | null) => Promise<{ leaves: string; scheduled: boolean } | null>;
  disruption?: (now: Date) => DisruptionCard | null;
  ahead?: (now: Date) => Ahead | null;
  calendar?: (now: Date) => Promise<CalendarDay | null>;
  reminders?: () => Reminder[];
  commute?: (now: Date) => Promise<{ journeys: CommuteJourney[] }>;
  slept?: (now: Date) => Promise<LastNight>;
};

export const upKeptMs = 20 * 60_000;
export const wakingPhases: readonly MorningPhase[] = ["brightening", "sound", "speaking", "snoozed"];
export const morningBeadsMost = 6;
export const usualJourneys = 10;
export const usualLeast = 3;
export const beadMost = 16;
const under = "Comes up by itself when you wake up";
const weekdayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });

export type MorningBead = { time: string; name: string; tone: LookTone; on: boolean };
export type SkyDraw = { night: boolean; up: number | null; cloud: number; wet: number; snow: boolean; frost: boolean };

export function morningUp(view: MorningView | null, now: Date): boolean {
  if (view === null) return false;
  if (wakingPhases.includes(view.phase)) return true;
  const since = view.upAt === null ? Infinity : now.getTime() - Date.parse(view.upAt);
  return (view.phase === "up" || view.phase === "over") && since >= 0 && since < upKeptMs;
}

export type DeskCounts = { opens: number; backs: number };

export function createUpHold(desk: (now: Date) => DeskCounts, leaving: (now: Date) => boolean = () => false): (view: MorningView, now: Date) => boolean {
  let mark: DeskCounts | null = null;
  let markDay = "";
  let gone = "";
  return (view, now) => {
    const counts = desk(now);
    if (view.day !== markDay || view.upAt === null || mark === null) {
      if (view.day !== markDay) gone = "";
      mark = { opens: counts.opens, backs: counts.backs };
      markDay = view.day;
      if (view.upAt === null) return false;
    }
    if (counts.opens !== mark.opens || counts.backs !== mark.backs || leaving(now)) gone = view.day;
    return gone === view.day;
  };
}

export function skyNow(ahead: Ahead | null, now: Date, night: boolean): SkyDraw {
  const hour = ahead === null || ahead.stale ? null : ahead.now;
  const today = ahead?.days.find((day) => day.date === londonNow(now).day) ?? null;
  const rise = today === null || today.sunrise === null ? null : clockMinutes(today.sunrise);
  const minutes = londonNow(now).minutes;
  const sky = hour?.sky ?? "unknown";
  const wet = isWetSky(sky);
  return {
    night,
    up: night || rise === null ? null : Math.max(0, Math.min(1, (minutes - rise + 30) / 90)),
    cloud: sky === "clear" || sky === "unknown" ? 0 : sky === "partly" ? 0.4 : 1,
    wet: wet ? (sky === "drizzle" ? 0.4 : sky === "heavy-rain" ? 1 : 0.7) : 0,
    snow: sky === "snow" || sky === "sleet",
    frost: hour !== null && hour.temp !== null && Math.round(hour.temp) <= 0,
  };
}

export function usualHome(journeys: readonly CommuteJourney[], today: string): string | null {
  const taken = journeys.filter((one) => one.way === "evening" && one.day < today && one.taken !== null).sort((a, b) => b.day.localeCompare(a.day)).slice(0, usualJourneys).map((one) => one.taken as string);
  const counts = new Map<string, number>();
  for (const one of taken) counts.set(one, (counts.get(one) ?? 0) + 1);
  const best = [...counts].sort((a, b) => b[1] - a[1])[0];
  return best === undefined || best[1] < usualLeast ? null : best[0];
}

function trainSays(leave: LeaveView | null): string | null {
  if (leave === null || leave.train === null || leave.expected === null) return null;
  const moved = leave.usualCancelled && leave.train !== leave.usual ? `The ${leave.usual}’s cancelled, so it’s the ${leave.train}.` : leave.slowBus !== undefined ? `The ${leave.slowBus}’s a bus and gets in no sooner, so it’s the ${leave.train}.` : null;
  const bus = leave.bus === true ? `${busWords} ` : "";
  if (moved !== null) return `${moved}${leave.bus === true ? ` ${busWords}` : ""}`;
  if (leave.board === "timetable" || leave.notListed === true) return null;
  if (leave.delayed === true || leave.expected === "Delayed") return `${bus}Your ${leave.bus === true ? "bus is" : "train’s"} delayed.`;
  if (clockMinutes(leave.expected) === null && leave.expected !== "On time") return null;
  const late = gapFrom(clockMinutes(leave.train) ?? 0, leave.expected) ?? 0;
  return `${bus}Your ${leave.bus === true ? "bus is" : "train’s"} ${late <= 0 ? "on time" : `${late}${nbsp}min late`}.`;
}

function dayBeads(from: { now: Date; leave: LeaveView | null; calendar: CalendarDay | null; home: string | null; reminders: Reminder[] | null }): MorningBead[] {
  const today = londonNow(from.now).day;
  const beads: MorningBead[] = [];
  if (from.leave !== null && from.leave.train !== null) beads.push({ time: from.leave.train, name: from.leave.bus === true ? "Bus in" : "Train in", tone: "watch", on: false });
  for (const event of from.calendar?.events ?? []) {
    if (event.allDay || event.title === null || londonDay(new Date(event.start)) !== today || Date.parse(event.end) <= from.now.getTime()) continue;
    const kind = dayKind(event);
    beads.push({ time: clockOf(event.start), name: cut(event.title, beadMost), tone: kind === "work" ? "jarvis" : kind === "out" ? "watch" : kind === "fun" ? "next" : "civic", on: false });
  }
  if (from.home !== null) beads.push({ time: from.home, name: "Train, usually", tone: "civic", on: false });
  for (const one of from.reminders ?? []) {
    const at = one.snoozedTo ?? one.at;
    if (one.kind !== "reminder" || one.timer === true || at === null || londonDay(new Date(at)) !== today || Date.parse(at) <= from.now.getTime()) continue;
    beads.push({ time: clockOf(at), name: cut(one.text, beadMost), tone: "next", on: false });
  }
  const sorted = beads.sort((a, b) => a.time.localeCompare(b.time));
  const kept = sorted.slice(0, morningBeadsMost);
  if (from.home !== null && !kept.some((one) => one.name === "Train, usually")) kept[kept.length - 1] = sorted.find((one) => one.name === "Train, usually") as MorningBead;
  return kept.map((one, index) => ({ ...one, on: index === 0 }));
}

function rainToday(ahead: Ahead, now: Date): [string, string] | null {
  const wet = firstWet(nextHours(ahead.hours, now, umbrellaHours));
  const said = rainRow(ahead, now);
  if (wet === null || (said !== null && said[1] !== "none")) return said;
  return [capital(wetName(wet.sky)), `${wetnessOf(wet)} at ${hourWords(wet.time)}`];
}

function todayBody(from: { now: Date; office: boolean | null; leave: LeaveView | null; ahead: Ahead | null; aheadOn: boolean; calendar: CalendarDay | null; calendarOn: boolean; home: string | null; reminders: Reminder[] | null; my?: MyTrain | null }): LookBody {
  const { now, office, leave, ahead } = from;
  const seen = from.my?.state === "ok" && from.my.train !== null && from.my.train.leaves === leave?.train ? from.my.train.leaveBy : null;
  const beads = dayBeads(from);
  const umbrella = ahead === null ? null : takeWords(ahead, now);
  const weather = ahead === null ? null : morningLine(ahead);
  const left = (from.calendar?.events ?? []).filter((event) => event.allDay || Date.parse(event.end) > now.getTime());
  const allDay = beads.length > 0 ? [] : left.flatMap((event) => (event.allDay && event.title !== null ? [event.title.replace(/\s+/g, " ").trim()] : []));
  const none = beads.length > 0 || !from.calendarOn ? null : allDay.length > 0 ? `${listWords(allDay)}, all day.` : left.length > 0 || (from.calendar?.more ?? 0) > 0 ? null : "Nothing in your calendar.";
  const leaving = leave === null || !["waiting", "sent"].includes(leave.state) ? null : (seen ?? leave.leaveAt);
  const sub = [weather, trainSays(office === false ? null : leave), umbrella?.umbrella === true ? "Take an umbrella." : null, ahead === null ? null : staleWords(ahead), from.aheadOn && ahead === null ? "I couldn’t read the forecast." : null, from.calendarOn && from.calendar === null ? "I couldn’t read your calendar." : none].filter(Boolean).join(" ");
  const warmest = ahead === null ? null : warmRow(ahead, londonNow(now).day);
  return bodyOf({
    kick: "Good morning",
    big: office === true ? "Office day" : (dayOffName({ date: londonNow(now).day, office, weekday: weekdayWords.format(now) }) ?? (office === false ? "Home day" : weekdayWords.format(now))),
    sub,
    rows: [["Leave by", leaving], warmest, ahead === null ? null : rainToday(ahead, now), ["First thing", leaving === null ? (beads[0]?.time ?? null) : null]],
    tone: "next",
    draw: { kind: "hills", beads, ...skyNow(ahead, now, false) },
    credit: ahead?.credit ?? null,
  });
}

function stopBeads(my: MyTrain, leaveBy: string | null): MorningBead[] {
  const stops = my.legs.flatMap((leg, index) => {
    const on = leg.stops.findIndex((stop) => stop.me === "on");
    return leg.stops.slice(Math.max(0, on)).filter((stop, at) => !stop.cancelled && (index === 0 || at > 0));
  });
  const timed = stops.map((stop) => ({ name: stop.name, time: stop.expected ?? stop.booked })).filter((stop): stop is { name: string; time: string } => stop.time !== null);
  const room = leaveBy === null ? 4 : 3;
  const picked = timed.length <= room ? timed : [timed[0], ...Array.from({ length: room - 2 }, (_, i) => timed[Math.round(((i + 1) * (timed.length - 1)) / (room - 1))]), timed[timed.length - 1]];
  const beads: MorningBead[] = picked.map((stop) => ({ time: stop.time, name: cut(stop.name, beadMost), tone: "watch", on: false }));
  return [...(leaveBy === null ? [] : [{ time: leaveBy, name: "Leave", tone: "next" as const, on: true }]), ...beads];
}

function trainBody(from: { now: Date; my: MyTrain | null; tram: { leaves: string; scheduled: boolean } | null; disruption: DisruptionCard | null; ahead: Ahead | null }): LookBody {
  const { now, my } = from;
  const sky = skyNow(from.ahead, now, false);
  const warned = from.disruption === null ? null : `${cut(from.disruption.title, 60).replace(/[.…\s]+$/, "")}.`;
  if (my === null || my.state === "failed") {
    const body = failedBody("the trains", null);
    return { ...body, sub: `${my?.checked === null || my === null ? "" : `It last worked at ${my.checked}. `}I’ll keep trying.${warned === null ? "" : ` ${warned}`}` };
  }
  const train = my.train;
  if (train === null) return bodyOf({ state: "empty", kick: "Your train", big: my.board.some((row) => row.cancelled) ? "All cancelled" : "Nothing yet", sub: warned ?? "There’s nothing on the board you can catch yet.", tone: "watch", draw: { kind: "hills", beads: [], ...sky } });
  const minutes = londonNow(now).minutes;
  const left = train.leaveBy === null ? null : gapFrom(minutes, train.leaveBy);
  const leg = my.legs[0];
  const away = leg === undefined ? null : awayWords(leg.away);
  const where = leg === undefined || leg.where === null || !leg.where.reported ? null : away !== null ? `It’s ${away}.` : whereLine(leg.where, leg.away);
  const late = train.late !== null && train.late > 0 && train.expected !== null ? `${train.late}${nbsp}min late, so ${train.expected}.` : train.delayed ? "Delayed, no new time yet." : null;
  const change = changeLine(my);
  const gone = left !== null && left < 0 && my.walk !== null && (gapFrom(minutes, train.expected ?? train.leaves) ?? 0) < my.walk;
  const missed = my.after.find((row) => !row.cancelled && !goesFirst(train, row)) ?? null;
  return bodyOf({
    kick: train.onIt ? "You’re on it" : left === null || gone ? "Your train" : left > 0 ? `Leave in ${left}${nbsp}min` : "Leave now",
    big: train.leaves,
    sub: [train.bus ? busWords : train.platform === null ? null : `Platform ${train.platform}.`, late ?? where ?? (train.late !== null ? "On time." : "No live time yet."), train.onIt ? null : firstLine(train, my.after), warned, warned === null ? change : null].filter(Boolean).join(" "),
    rows: [["If you miss it", missed === null ? null : afterWords(missed)], ["Tram", from.tram === null ? null : `${from.tram.leaves}${from.tram.scheduled ? ", by the timetable" : ""}`], ["Gets in", train.getsIn], ["Coaches", train.coaches === null ? null : String(train.coaches)]],
    tone: late === null && warned === null ? "watch" : "next",
    draw: { kind: "hills", beads: stopBeads(my, left !== null && left > 0 ? train.leaveBy : null), ...sky },
  });
}

const shortItems: Readonly<Record<string, [name: string, tone: LookTone]>> = {
  back: ["back up", "watch"],
  "print.finished": ["Print done", "media"],
  "print.failed": ["Print failed", "bad"],
  updates: ["Updated", "watch"],
  "hub-update": ["Updated", "watch"],
  "monitor.down": ["A check failed", "bad"],
  "sound.heard": ["A noise", "jarvis"],
  "deal.found": ["A deal", "next"],
};

export function sleptBead(item: NightItem): MorningBead | null {
  if (item.at === null) return null;
  const app = /^(.+?) (?:stopped|fell over|was down|couldn’t)/.exec(item.what)?.[1] ?? null;
  const bad = item.tone === "bad";
  if (item.kind === "down") return { time: item.at, name: cut(app === null ? "Apps down" : `${cut(app, 11)} down`, beadMost), tone: "bad", on: true };
  if (item.kind === "back") return { time: item.at, name: app === null ? "Apps back up" : cut(`${cut(app, 8)} back up`, beadMost), tone: "watch", on: false };
  if (item.kind === "container.unhealthy") {
    const name = /^(.+?) wasn’t well/.exec(item.what)?.[1] ?? null;
    return { time: item.at, name: name === null ? "App unwell" : cut(`${cut(name, 9)} unwell`, beadMost), tone: "next", on: false };
  }
  if (item.kind === "backup.ran") return { time: item.at, name: bad ? "Backup failed" : "Backed up", tone: bad ? "bad" : "watch", on: bad };
  if (item.kind === "tests") return { time: item.at, name: bad ? "Tests failed" : "Tests passed", tone: bad ? "bad" : "watch", on: bad };
  if (item.kind === "updates" && bad) return { time: item.at, name: "Update failed", tone: "bad", on: true };
  const known = shortItems[item.kind];
  return known === undefined ? null : { time: item.at, name: known[0], tone: known[1], on: bad };
}

export function sleptBeads(night: LastNight, upAt: string | null): MorningBead[] {
  const picked = night.items.flatMap((item) => {
    const bead = sleptBead(item);
    return bead === null ? [] : [{ bead, at: item.atMs }];
  }).slice(0, morningBeadsMost - 2).sort((a, b) => a.at - b.at).map((one) => one.bead);
  return [...(night.from === "21:00" ? [] : [{ time: night.from, name: "Bedtime", tone: "civic" as const, on: false }]), ...picked, ...(upAt === null ? [] : [{ time: clockOf(upAt), name: "You’re up", tone: "next" as const, on: false }])];
}

export function sleptBody(night: LastNight | null, upAt: string | null, ahead: Ahead | null, now: Date): LookBody {
  if (night === null) return failedBody("last night");
  return bodyOf({ kick: "While you slept", big: night.big, sub: night.sub, rows: night.rows, tone: night.needs > 0 ? "bad" : "civic", draw: { kind: "hills", beads: sleptBeads(night, upAt), ...skyNow(ahead, now, true) } });
}

function upTimeOf(view: MorningView | null): string | null {
  return view?.upAt ?? null;
}

export function morningLook(parts: MorningParts): (ask: LookAsk) => Promise<LookPage | null> {
  return async (ask) => {
    const { now } = ask;
    const view = parts.morning?.(now) ?? null;
    if (view === null) return null;
    const dropped = parts.dropped?.(view, now) ?? false;
    if (ask.guest || !morningUp(view, now) || (view.upAt !== null && dropped)) return null;
    const office = parts.office?.(now) ?? null;
    const leaveNow = parts.leave?.(now) ?? null;
    const leave = leaveNow === null || leaveNow.state === "off today" ? null : leaveNow;
    const aheadNow = parts.ahead?.(now) ?? null;
    const ahead = aheadNow === null || aheadNow.now === null ? null : aheadNow;
    const trains = office !== false && parts.train !== undefined;
    const [calendar, commute, my, tram, slept] = await Promise.all([
      within(parts.calendar?.(now)),
      within(office === false ? undefined : parts.commute?.(now)),
      within(trains ? parts.train?.(now) : undefined),
      within(trains && parts.tram !== undefined ? parts.tram(leave?.train ?? null) : undefined),
      within(parts.slept?.(now)),
    ]);
    const today = londonNow(now).day;
    const tabs: (LookTab | null)[] = [
      { id: "today", name: "Today", body: todayBody({ now, office, leave: office === false ? null : leave, ahead, aheadOn: parts.ahead !== undefined, calendar, calendarOn: parts.calendar !== undefined, home: office === false || commute === null ? null : usualHome(commute.journeys, today), reminders: office === false ? (parts.reminders?.() ?? null) : null, my }) },
      trains ? { id: "yourtrain", name: "Your train", body: trainBody({ now, my, tram, disruption: parts.disruption?.(now) ?? null, ahead }) } : null,
      parts.slept === undefined ? null : { id: "slept", name: "While you slept", body: sleptBody(slept, upTimeOf(view), ahead, now) },
    ];
    return pageOf({ id: "morning", title: "Good morning", under, now, guest: false, tabs });
  };
}

export function sleptLook(parts: MorningParts): LookReader | undefined {
  if (parts.slept === undefined) return undefined;
  const slept = parts.slept;
  return async (ask) => {
    const { minutes } = londonNow(ask.now);
    const early = minutes >= nightEndsMinutes && minutes < noonMinutes;
    const night = await within(slept(ask.now));
    const aheadNow = parts.ahead?.(ask.now) ?? null;
    return pageOf({ id: "overnight", title: early ? "Good morning" : "Last night", under: night === null ? "While you slept" : `From ${night.from} to ${night.until}`, now: ask.now, guest: ask.guest, tabs: [{ id: "slept", name: "While you slept", body: sleptBody(night, upTimeOf(parts.morning?.(ask.now) ?? null), aheadNow, ask.now) }] });
  };
}
