import type { Ahead } from "../forecast/ahead.js";
import type { PastHour } from "../forecast/past.js";
import { mightBeIcy } from "../forecast/past.js";
import { darkRow, dryRow } from "../forecast/said.js";
import { dayFrom } from "../forecast/ahead.js";
import { londonDay } from "../google/calendar.js";
import { weekdayName } from "../google/day-facts.js";
import { cutWhole } from "../../unseen.js";
import type { Outing, Walk } from "./outings.js";

export type OutingWords = { kick: string; big: string; sub: string; rows: [string, string][] };
export type OutingWeather = { ahead: Ahead | null; past: PastHour[] };

export const drinkMinutes = 10;
export const shoesMinutes = 5;

const keep = (rows: ([string, string] | null)[]) => rows.filter((row): row is [string, string] => row !== null).slice(0, 3);
const short = (text: string, most: number) => ([...text].length <= most ? text : `${cutWhole(text, most - 1).trimEnd()}\u2026`);

export function distanceWords(metres: number, about: boolean): string {
  const size = metres < 950 ? `${Math.max(1, Math.round(metres / 50)) * 50} m` : `${(Math.round(metres / 100) / 10).toFixed(1)} km`;
  return about ? `About ${size}` : size;
}

function minutesWords(minutes: number): string {
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

function article(minutes: number): string {
  return minutes === 8 || minutes === 11 || minutes === 18 || (minutes >= 80 && minutes < 90) ? "an" : "a";
}

export function walkLine(walk: Walk): string {
  return walk.about ? `It\u2019s about ${article(walk.minutes)} ${walk.minutes} minute walk.` : `It\u2019s ${article(walk.minutes)} ${walk.minutes} minute walk.`;
}

export function readyLine(minutes: number): string {
  if (minutes > drinkMinutes) return "You\u2019ve got time for a drink.";
  if (minutes >= shoesMinutes) return "Nearly time.";
  if (minutes > 0) return "Shoes on.";
  return minutes === 0 ? "Time to go." : `You\u2019ll be ${-minutes} min late.`;
}

export function howLongWords(outing: Outing, minutes: number, now: Date, weather: OutingWeather): OutingWords {
  const from = new Date(Math.max(now.getTime(), outing.leaveMs));
  return {
    kick: `${short(outing.title, 25)} at ${outing.at}`,
    big: minutes > 0 ? `Leave at ${outing.leaveAt}` : "Leave now",
    sub: `${walkLine(outing.walk)} ${readyLine(minutes)}`,
    rows: keep([
      ["Walk", `${outing.walk.about ? "about " : ""}${minutesWords(outing.walk.minutes)}`],
      weather.ahead === null ? null : dryRow(weather.ahead, from),
      outing.guests === null ? null : ["Coming", `${outing.guests.yes} of ${outing.guests.asked}`],
      outing.backBy === null ? null : ["Back by", `about ${outing.backBy}`],
    ]),
  };
}

export function lastWalkLine(walk: Walk, now: Date): string {
  if (walk.last === null) return "I haven\u2019t seen you walk it yet.";
  const today = londonDay(now);
  const day = walk.last.day;
  if (day === today) return "The way you went earlier.";
  if (day === dayFrom(today, -1)) return "The way you went yesterday.";
  if (day >= dayFrom(today, -7)) return `The way you went ${day === dayFrom(today, -7) ? "last" : "on"} ${weekdayName(day)}.`;
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(`${day}T12:00:00Z`));
  return `The way you went on ${date}.`;
}

export function theWayWords(outing: Outing, now: Date, weather: OutingWeather): OutingWords {
  const leave = new Date(Math.max(now.getTime(), outing.leaveMs));
  const dark = weather.ahead === null ? null : darkRow(weather.ahead, leave);
  const icy = mightBeIcy(weather.past, weather.ahead?.hours ?? [], leave);
  return {
    kick: distanceWords(outing.walk.metres, outing.walk.about && outing.walk.last === null),
    big: `${outing.walk.about ? "About " : ""}${minutesWords(outing.walk.minutes)}`,
    sub: lastWalkLine(outing.walk, now),
    rows: keep([dark, icy ? ["Path", "might be icy"] : null, outing.backBy === null ? null : ["Back by", `about ${outing.backBy}`]]),
  };
}
