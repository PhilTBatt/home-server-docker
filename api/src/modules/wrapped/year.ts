import { londonNow } from "../trains/alerts.js";
import { dayAfter, londonMidnight, minutesIn, playedMinutes, weekStartOf, type PlaySession } from "../playtime/log.js";
import type { GamePlatform } from "../games/now.js";
import type { GithubYear } from "../github/types.js";
import type { DaySummary } from "../location/location.js";

export type PlayYear = {
  minutes: number;
  sessions: number;
  days: number;
  games: Array<{ platform: GamePlatform; name: string; minutes: number }>;
  longest: { platform: GamePlatform; name: string; minutes: number; day: string } | null;
  bestWeek: { start: string; minutes: number } | null;
  months: number[];
};
export type PlacesYear = {
  days: number;
  metres: number;
  distinct: number;
  top: Array<{ name: string; visits: number; minutes: number; days: number }>;
  months: number[];
};
export type CommitsYear = {
  total: number;
  days: number;
  longestRun: number;
  bestDay: { day: string; commits: number } | null;
  from: string | null;
  months: number[];
};

export const gamesShown = 5;
export const placesShown = 6;
export const monthsInYear = 12;

export function yearStart(year: number): number {
  return londonMidnight(`${year}-01-01`);
}

export function monthIndex(day: string): number {
  return Number(day.slice(5, 7)) - 1;
}

function londonDay(at: number): string {
  return londonNow(new Date(at)).day;
}

function monthStarts(year: number): number[] {
  return Array.from({ length: monthsInYear + 1 }, (_, at) => (at === monthsInYear ? yearStart(year + 1) : londonMidnight(`${year}-${String(at + 1).padStart(2, "0")}-01`)));
}

function emptyMonths(): number[] {
  return new Array<number>(monthsInYear).fill(0);
}

export function playYear(sessions: readonly PlaySession[], year: number): PlayYear {
  const from = yearStart(year);
  const to = yearStart(year + 1);
  const inYear = sessions.filter((one) => minutesIn(one, from, to) > 0);
  const games = new Map<string, { platform: GamePlatform; name: string; minutes: number; last: string }>();
  const days = new Set<string>();
  const weeks = new Set<string>();
  let longest: PlayYear["longest"] = null;
  for (const one of inYear) {
    const minutes = minutesIn(one, from, to);
    const key = `${one.platform}:${one.id}`;
    const game = games.get(key) ?? { platform: one.platform, name: one.name, minutes: 0, last: one.start };
    game.minutes += minutes;
    if (one.start >= game.last) {
      game.name = one.name;
      game.last = one.start;
    }
    games.set(key, game);
    days.add(londonDay(Math.max(Date.parse(one.start), from)));
    weeks.add(weekStartOf(Math.max(Date.parse(one.start), from)));
    if (longest === null || Math.round(minutes) > longest.minutes) longest = { platform: one.platform, name: one.name, minutes: Math.round(minutes), day: londonDay(Math.max(Date.parse(one.start), from)) };
  }
  let bestWeek: PlayYear["bestWeek"] = null;
  for (const start of [...weeks].sort()) {
    const minutes = Math.round(playedMinutes(inYear, Math.max(londonMidnight(start), from), Math.min(londonMidnight(dayAfter(start, 7)), to)));
    if (bestWeek === null || minutes > bestWeek.minutes) bestWeek = { start, minutes };
  }
  const starts = monthStarts(year);
  return {
    minutes: Math.round(playedMinutes(inYear, from, to)),
    sessions: inYear.length,
    days: days.size,
    games: [...games.values()]
      .map(({ platform, name, minutes }) => ({ platform, name, minutes: Math.round(minutes) }))
      .filter((one) => one.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name))
      .slice(0, gamesShown),
    longest,
    bestWeek,
    months: emptyMonths().map((_, at) => Math.round(playedMinutes(inYear, starts[at], starts[at + 1]))),
  };
}

export function placesYear(days: ReadonlyMap<string, DaySummary>, named: (id: string) => string, year: number, now: number, skip: string): PlacesYear {
  const to = Math.min(yearStart(year + 1), now);
  const prefix = `${year}-`;
  const months = emptyMonths();
  const byPlace = new Map<string, { visits: number; minutes: number; days: Set<string> }>();
  let tracked = 0;
  let metres = 0;
  for (const [day, summary] of days) {
    if (!day.startsWith(prefix)) continue;
    if (summary.points > 0) tracked++;
    metres += summary.metres;
    months[monthIndex(day)] += summary.metres;
    for (const visit of summary.visits) {
      if (visit.place === skip) continue;
      const place = byPlace.get(visit.place) ?? { visits: 0, minutes: 0, days: new Set<string>() };
      place.visits++;
      place.minutes += Math.max(0, Math.min(visit.to ?? to, to) - visit.from) / 60_000;
      place.days.add(day);
      byPlace.set(visit.place, place);
    }
  }
  return {
    days: tracked,
    metres,
    distinct: byPlace.size,
    top: [...byPlace.entries()]
      .map(([id, place]) => ({ name: named(id), visits: place.visits, minutes: Math.round(place.minutes), days: place.days.size }))
      .sort((a, b) => b.visits - a.visits || b.minutes - a.minutes || a.name.localeCompare(b.name))
      .slice(0, placesShown),
    months,
  };
}

export function commitsYear(github: GithubYear, year: number): CommitsYear {
  const prefix = `${year}-`;
  const byDay = new Map<string, number>();
  for (const week of github.weeks) week.days.forEach((count, at) => byDay.set(dayAfter(week.start, at), count));
  const inYear = [...byDay.entries()].filter(([day]) => day.startsWith(prefix)).sort((a, b) => a[0].localeCompare(b[0]));
  const months = emptyMonths();
  let total = 0;
  let active = 0;
  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  let bestDay: CommitsYear["bestDay"] = null;
  for (const [day, count] of inYear) {
    total += count;
    months[monthIndex(day)] += count;
    if (count > 0) active++;
    run = count > 0 ? (previous !== null && dayAfter(previous, 1) === day ? run : 0) + 1 : 0;
    longest = Math.max(longest, run);
    previous = day;
    if (count > 0 && (bestDay === null || count > bestDay.commits)) bestDay = { day, commits: count };
  }
  return { total, days: active, longestRun: longest, bestDay, from: inYear[0]?.[0] ?? null, months };
}

export function shownYear(now: number): number {
  const day = londonDay(now);
  const year = Number(day.slice(0, 4));
  return day.slice(5) < "01-15" ? year - 1 : year;
}

export function readYear(text: string | undefined, now: number): number | null {
  const thisYear = Number(londonDay(now).slice(0, 4));
  if (text === undefined || text === "") return shownYear(now);
  if (!/^\d{4}$/.test(text)) return null;
  const year = Number(text);
  return year === thisYear || year === thisYear - 1 ? year : null;
}

export function monthNames(year: number): string[] {
  return Array.from({ length: monthsInYear }, (_, at) => `${year}-${String(at + 1).padStart(2, "0")}`);
}
