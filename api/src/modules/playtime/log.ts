import { londonNow } from "../trains/alerts.js";
import { gamePlatforms, type GameNow, type GamePlatform } from "../games/now.js";

export type PlaySession = { platform: GamePlatform; id: string; name: string; start: string; end: string };
export type PlayGame = { platform: GamePlatform; id: string; name: string; minutes: number; lastWeek: number };
export type PlayWeek = { start: string; minutes: number };
export type PlayCheck = { id: string; name: string; ours: number; steam: number };
export type PlayTimeView = { at: string; week: { start: string; minutes: number; games: PlayGame[] }; lastWeek: PlayWeek; weeks: PlayWeek[]; playing: { platform: GamePlatform; name: string; since: string } | null; check: PlayCheck[]; kept: { sessions: number; from: string | null } };

export const playTickMs = 5 * 60_000;
export const joinGapMs = 2 * playTickMs + 60_000;
export const keptDays = 366;
export const mostBackfillMs = 12 * 60 * 60_000;
export const mostSessions = 20_000;
export const mostGames = 12;
export const weeksShown = 8;
export const twoWeeksMs = 14 * 24 * 60 * 60_000;
const dayMs = 24 * 60 * 60_000;
const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const instantPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function iso(at: number): string {
  return new Date(at).toISOString();
}

export function dayAfter(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * dayMs).toISOString().slice(0, 10);
}

export function londonMidnight(day: string): number {
  const noonUtc = Date.parse(`${day}T00:00:00Z`);
  for (const at of [noonUtc - 60 * 60_000, noonUtc, noonUtc + 60 * 60_000]) if (londonNow(new Date(at)).day === day) return at;
  return noonUtc;
}

export function weekStartOf(at: number): string {
  const london = londonNow(new Date(at));
  return dayAfter(london.day, -Math.max(0, weekdays.indexOf(london.weekday)));
}

type Times = { start: string; end: string };
const readTimes = new WeakMap<Times, Times & { from: number; to: number }>();

function timesOf(session: Times): { from: number; to: number } {
  const kept = readTimes.get(session);
  if (kept !== undefined && kept.start === session.start && kept.end === session.end) return kept;
  const read = { start: session.start, end: session.end, from: Date.parse(session.start), to: Date.parse(session.end) };
  readTimes.set(session, read);
  return read;
}

export function minutesIn(session: Times, from: number, to: number): number {
  const times = timesOf(session);
  const start = Math.max(times.from, from);
  const end = Math.min(times.to, to);
  return end > start ? (end - start) / 60_000 : 0;
}

export function playedMinutes(sessions: readonly Times[], from: number, to: number): number {
  const spans: [number, number][] = [];
  for (const one of sessions) {
    const times = timesOf(one);
    const start = Math.max(times.from, from);
    const end = Math.min(times.to, to);
    if (end > start) spans.push([start, end]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let upTo = -Infinity;
  for (const [start, end] of spans) {
    if (end <= upTo) continue;
    total += end - Math.max(start, upTo);
    upTo = end;
  }
  return total / 60_000;
}

export function noteTick(sessions: readonly PlaySession[], playing: readonly GameNow[], now: number): PlaySession[] {
  const next = [...sessions];
  for (const game of playing) {
    const since = game.since === null ? now : Math.min(now, Date.parse(game.since));
    const at = next.findLastIndex((one) => one.platform === game.platform && one.id === game.id && Date.parse(one.end) >= now - joinGapMs && Date.parse(one.end) <= now);
    if (at >= 0) {
      const one = next[at];
      const sameStart = game.since === null || Math.abs(Date.parse(one.start) - since) < joinGapMs || since <= Date.parse(one.end);
      if (sameStart) {
        next[at] = { ...one, name: game.name, end: iso(now) };
        continue;
      }
    }
    const before = next.filter((one) => one.platform === game.platform && one.id === game.id).reduce((latest, one) => Math.max(latest, Date.parse(one.end)), -Infinity);
    const start = Math.max(since, before, now - mostBackfillMs);
    next.push({ platform: game.platform, id: game.id, name: game.name, start: iso(start), end: iso(now) });
  }
  return next;
}

export function pruned(sessions: readonly PlaySession[], now: number): PlaySession[] {
  const from = now - keptDays * dayMs;
  return sessions.filter((one) => Date.parse(one.end) >= from).slice(-mostSessions);
}

export function readSessions(value: unknown): PlaySession[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  const list = (value as { sessions?: unknown }).sessions;
  if (!Array.isArray(list)) return [];
  return list.slice(-mostSessions).flatMap((one): PlaySession[] => {
    if (typeof one !== "object" || one === null) return [];
    const { platform, id, name, start, end } = one as Record<string, unknown>;
    if (typeof platform !== "string" || !(gamePlatforms as readonly string[]).includes(platform)) return [];
    if (typeof id !== "string" || id === "" || id.length > 120 || typeof name !== "string" || name.length > 120) return [];
    if (typeof start !== "string" || typeof end !== "string" || !instantPattern.test(start) || !instantPattern.test(end) || Date.parse(end) < Date.parse(start)) return [];
    return [{ platform: platform as GamePlatform, id, name, start, end }];
  });
}

function whole(minutes: number): number {
  return Math.round(minutes);
}

export function playTimeView(sessions: readonly PlaySession[], now: number, extra: { playing?: GameNow | null; steam?: { id: string; name: string; minutes: number }[] } = {}): PlayTimeView {
  const thisStart = weekStartOf(now);
  const thisFrom = londonMidnight(thisStart);
  const lastStart = dayAfter(thisStart, -7);
  const lastFrom = londonMidnight(lastStart);
  const games = new Map<string, PlayGame>();
  for (const one of sessions) {
    const key = `${one.platform}:${one.id}`;
    const minutes = minutesIn(one, thisFrom, now);
    const lastWeek = minutesIn(one, lastFrom, thisFrom);
    if (minutes === 0 && lastWeek === 0) continue;
    const known = games.get(key) ?? { platform: one.platform, id: one.id, name: one.name, minutes: 0, lastWeek: 0 };
    games.set(key, { ...known, name: one.name, minutes: known.minutes + minutes, lastWeek: known.lastWeek + lastWeek });
  }
  const listed = [...games.values()].map((game) => ({ ...game, minutes: whole(game.minutes), lastWeek: whole(game.lastWeek) })).filter((game) => game.minutes > 0 || game.lastWeek > 0).sort((a, b) => b.minutes - a.minutes || b.lastWeek - a.lastWeek || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const weeks: PlayWeek[] = [];
  for (let back = weeksShown - 1; back >= 0; back--) {
    const start = dayAfter(thisStart, -7 * back);
    const from = londonMidnight(start);
    const to = back === 0 ? now : londonMidnight(dayAfter(start, 7));
    weeks.push({ start, minutes: whole(playedMinutes(sessions, from, to)) });
  }
  const check = (extra.steam ?? []).filter((game) => game.minutes > 0).map((game) => ({ id: game.id, name: game.name, ours: whole(sessions.filter((one) => one.platform === "steam" && one.id === game.id).reduce((sum, one) => sum + minutesIn(one, now - twoWeeksMs, now), 0)), steam: game.minutes }));
  const playing = extra.playing ?? null;
  return {
    at: iso(now),
    week: { start: thisStart, minutes: whole(playedMinutes(sessions, thisFrom, now)), games: listed.slice(0, mostGames) },
    lastWeek: { start: lastStart, minutes: weeks[weeks.length - 2]?.minutes ?? 0 },
    weeks,
    playing: playing === null ? null : { platform: playing.platform, name: playing.name, since: playing.since ?? iso(now) },
    check: check.slice(0, mostGames),
    kept: { sessions: sessions.length, from: sessions.reduce<string | null>((first, one) => (first === null || one.start < first ? one.start : first), null) },
  };
}
