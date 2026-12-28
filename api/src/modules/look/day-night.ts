import type { GoodnightPage, NightItem } from "../goodnight/goodnight.js";
import type { MorningView } from "../morning/morning.js";
import { addDays, londonMidnight } from "../google/calendar.js";
import { namedDay } from "../google/holidays.js";
import { clockMinutes, clockText, londonNow } from "../trains/alerts.js";
import type { WakeView } from "../wakelight/wake.js";
import { spanWords } from "./day-bits.js";
import { bodyOf, cut, failedBody } from "./parts.js";
import type { LookBody, LookTone } from "./types.js";

export type NightFrom = { page: GoodnightPage | null; now: Date; wakeAt: string | null; bedtime: boolean; held: number | null; lights: WakeView | null };
export type TideItem = { time: string; name: string; tone: LookTone };

export const tideMost = 3;
export const tideNameMost = 14;
export const eveningFrom = 20 * 60;
export const nightEnds = 4 * 60;
export const mostSleep = 14 * 60;

export function wakesTomorrow(view: MorningView, days: readonly string[], now: Date): string | null {
  const time = londonNow(now);
  if (time.minutes < nightEnds) return view.dayOff === true || !days.includes(time.weekday) ? null : view.at;
  const tomorrow = londonNow(new Date(Date.parse(`${time.day}T12:00:00Z`) + 86_400_000)).weekday;
  return view.offTomorrow === true || !days.includes(tomorrow) ? null : view.at;
}

function toneFor(item: NightItem): LookTone {
  return item.kind === "train" || item.kind === "leave" ? "watch" : item.kind === "reminder" ? "next" : "jarvis";
}

function tideItem(item: NightItem): TideItem {
  return { time: item.time ?? "All day", name: cut(item.kind === "leave" ? "Leave" : item.kind === "train" ? (item.title.endsWith("home") ? "Train home" : "Train") : item.title, tideNameMost), tone: toneFor(item) };
}

export function minutesTill(clock: string, now: Date): number {
  const { day, minutes } = londonNow(now);
  const wanted = clockMinutes(clock) ?? 0;
  const guess = londonMidnight(wanted > minutes ? day : addDays(day, 1)).getTime() + wanted * 60_000;
  return Math.round((guess + (wanted - londonNow(new Date(guess)).minutes) * 60_000 - now.getTime()) / 60_000);
}

export function sleepWords(wakeAt: string, minutes: number, left = ((clockMinutes(wakeAt) ?? 0) - minutes + 1440) % 1440): string | null {
  return left === 0 || left > mostSleep ? null : `${spanWords(left)} if you go now`;
}

export function dayOffName({ date, office, weekday }: { date: string; office: boolean | null; weekday: string }): string | null {
  return office === true ? null : (namedDay(date) ?? (["Saturday", "Sunday"].includes(weekday) ? weekday : null));
}

function dayLine(page: GoodnightPage): string | null {
  const name = page.tomorrow.office === true ? "an office day" : (dayOffName(page.tomorrow) ?? (page.tomorrow.office === false ? "a home day" : null));
  return name === null ? null : `Tomorrow’s ${name}.`;
}

export function nightBody(from: NightFrom): LookBody {
  const { page, now, wakeAt } = from;
  if (page === null) return failedBody("your evening");
  const minutes = londonNow(now).minutes;
  const late = minutes >= eveningFrom || minutes < nightEnds || from.bedtime;
  const isGone = (time: string) => minutes < nightEnds && (clockMinutes(time) ?? 0) <= minutes;
  const coming = [...page.tomorrow.items, ...(page.tomorrow.afternoon?.items ?? [])].filter((item) => (item.time === null ? item.note === null || /^(All day|maybe)/.test(item.note) : !isGone(item.time)));
  const timed = coming.filter((item) => item.time !== null);
  const leave = timed.find((item) => item.kind === "leave")?.time ?? null;
  const first = page.tomorrow.first !== null && !isGone(page.tomorrow.first) ? page.tomorrow.first : (timed[0]?.time ?? null);
  const said = [late ? dayLine(page) : null, wakeAt !== null ? `I’ll wake you at ${wakeAt}.` : leave !== null ? `Leave by ${leave}.` : first !== null ? `The first thing’s at ${first}.` : coming.length > 0 ? `${cut(coming[0].title, 40)}, all day.` : page.sources.calendar === "ok" ? "Nothing in the calendar." : null].filter(Boolean).join(" ");
  const fading = from.lights?.fading ?? null;
  const out = page.today.items.filter((item) => item.time !== null).slice(-tideMost).map(tideItem);
  const next = (timed.length === 0 ? coming : timed).slice(0, tideMost).map(tideItem);
  return bodyOf({
    kick: late ? "Goodnight" : "Tomorrow",
    big: late ? "Sleep well" : page.tomorrow.office === true ? "Office day" : (dayOffName(page.tomorrow) ?? (page.tomorrow.office === false ? "Home day" : page.tomorrow.weekday)),
    sub: page.sources.calendar === "failed" ? `${said}${said === "" ? "" : " "}I couldn’t read the calendar.` : said,
    rows: [
      late && wakeAt !== null ? ["Sleep", sleepWords(wakeAt, minutes, minutesTill(wakeAt, now))] : null,
      ["Lights", fading !== null && fading.kind === "wind" ? "fading down" : null],
      ["Held back", from.bedtime && from.held !== null && from.held > 0 ? `${from.held} alert${from.held === 1 ? "" : "s"}` : null],
      wakeAt !== null && leave !== null ? ["Leave by", leave] : null,
      wakeAt !== null && first !== null && first !== leave ? ["First thing", first] : null,
    ],
    tone: "civic",
    draw: { kind: "night", out, in: next },
  });
}

export function nightChip(bedtimeFrom: number | null): string {
  return bedtimeFrom === null ? "Night" : clockText(bedtimeFrom);
}
