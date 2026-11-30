import { clockText, londonNow } from "../trains/alerts.js";
import { competitionNames, footballCaps, footballCredit, type FootballMatch, type FootballRead, type FootballSettings, type FootballShown, type FootballSide, type FootballTableShown, type FootballTeam, type FootballView } from "./types.js";

export type Watched = { ids: ReadonlySet<number>; at: string | null };

export const matchOverMs = 105 * 60_000;
export const slotLookDays = 9;

const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
const clockWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const weekdayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" });

export function londonInstant(day: string, minutes: number): number {
  const [year, month, date] = day.split("-").map(Number);
  const plain = Date.UTC(year, month - 1, date, 0, minutes);
  for (const offset of [0, 60]) {
    const at = plain - offset * 60_000;
    const seen = londonNow(new Date(at));
    if (seen.day === day && seen.minutes === minutes) return at;
  }
  return plain;
}

export function unlockAt(kickoff: string, settings: Pick<FootballSettings, "motd" | "unlockMinutes">): number | null {
  const over = Date.parse(kickoff) + matchOverMs;
  const first = londonNow(new Date(Date.parse(kickoff))).day;
  let best: number | null = null;
  for (let add = 0; add <= slotLookDays; add++) {
    const day = new Date(Date.parse(`${first}T12:00:00.000Z`) + add * 86_400_000).toISOString().slice(0, 10);
    const weekday = londonNow(new Date(Date.parse(`${day}T12:00:00.000Z`))).weekday;
    for (const slot of settings.motd) {
      if (slot.day !== weekday) continue;
      const at = londonInstant(day, slot.minutes);
      if (at >= over && (best === null || at < best)) best = at;
    }
  }
  return best === null ? null : best + settings.unlockMinutes * 60_000;
}

export function unlocksWords(at: number | null, now: number): string {
  if (at === null) return "";
  const when = new Date(at);
  const sameDay = londonNow(when).day === londonNow(new Date(now)).day;
  return sameDay ? `today ${clockWords.format(when)}` : `${weekdayWords.format(when)} ${clockWords.format(when)}`;
}

export function ruleWords(settings: Pick<FootballSettings, "motd" | "unlockMinutes">): string {
  const slots = settings.motd.map((slot) => `${slot.day[0].toUpperCase()}${slot.day.slice(1)} ${clockText(slot.minutes)}`);
  const list = slots.length === 1 ? slots[0] : `${slots.slice(0, -1).join(", ")} and ${slots.at(-1)}`;
  const after = settings.unlockMinutes === 0 ? "when Match of the Day starts" : `${settings.unlockMinutes} minutes after Match of the Day starts`;
  return `Scores and the table stay hidden until you tap I've watched it, or ${after} (${list}), whichever comes first`;
}

export function started(match: FootballMatch, now: number): boolean {
  if (match.status === "postponed" || match.status === "cancelled") return false;
  return match.status !== "upcoming" || Date.parse(match.kickoff) <= now;
}

export function isUnlocked(match: FootballMatch, settings: Pick<FootballSettings, "motd" | "unlockMinutes">, watched: Watched, now: number): boolean {
  if (match.status !== "finished" && match.status !== "suspended") return false;
  if (watched.ids.has(match.id)) return true;
  const at = unlockAt(match.kickoff, settings);
  return at !== null && now >= at;
}

function sideOf(team: FootballTeam, ours: number): FootballSide {
  return { id: team.id, name: team.name, short: team.short, tla: team.tla, ours: team.id === ours };
}

export function shownMatch(match: FootballMatch, settings: FootballSettings, watched: Watched, now: number): FootballShown {
  const kickoff = new Date(Date.parse(match.kickoff));
  const begun = started(match, now);
  const unlocked = begun && isUnlocked(match, settings, watched, now);
  const locked = begun && !unlocked;
  const at = begun ? unlockAt(match.kickoff, settings) : null;
  return {
    id: match.id,
    competition: match.competition,
    matchday: match.matchday,
    kickoff: match.kickoff,
    day: dayWords.format(kickoff),
    time: clockWords.format(kickoff),
    provisional: match.provisional,
    status: match.status,
    home: sideOf(match.home, settings.team),
    away: sideOf(match.away, settings.team),
    score: match.status === "finished" && unlocked ? match.score : null,
    locked,
    unlocksAt: locked && at !== null ? new Date(at).toISOString() : null,
    unlocks: locked ? unlocksWords(at, now) : "",
  };
}

export function lockingMatches(read: FootballRead, settings: FootballSettings, now: number): FootballMatch[] {
  const byId = new Map<number, FootballMatch>();
  for (const match of [...read.recent, ...read.round, ...read.team]) if (match.competition === settings.competition && started(match, now)) byId.set(match.id, match);
  return [...byId.values()];
}

export function tableShown(read: FootballRead, settings: FootballSettings, watched: Watched, now: number): FootballTableShown {
  if (!read.roundRead || read.round.length === 0) return { locked: true, why: "unread", waiting: 0, unlocksAt: null, unlocks: "" };
  const waiting = lockingMatches(read, settings, now).filter((match) => !isUnlocked(match, settings, watched, now));
  if (waiting.length > 0) {
    const times = waiting.map((match) => unlockAt(match.kickoff, settings));
    const latest = times.some((at) => at === null) ? null : Math.max(...(times as number[]));
    return { locked: true, why: waiting.some((match) => match.status === "live" || match.status === "upcoming") ? "live" : "unwatched", waiting: waiting.length, unlocksAt: latest === null ? null : new Date(latest).toISOString(), unlocks: unlocksWords(latest, now) };
  }
  return {
    locked: false,
    rows: (read.table ?? []).map((row) => ({ position: row.position, id: row.team.id, name: row.team.name, short: row.team.short, tla: row.team.tla, ours: row.team.id === settings.team, played: row.played, won: row.won, drawn: row.drawn, lost: row.lost, goalDifference: row.goalDifference, points: row.points, form: row.form })),
  };
}

export function ourTeam(read: FootballRead, settings: FootballSettings): FootballView["team"] {
  const row = read.table?.find((one) => one.team.id === settings.team);
  if (row !== undefined) return { ...row.team };
  for (const match of [...read.team, ...read.round, ...read.recent]) for (const side of [match.home, match.away]) if (side.id === settings.team) return { ...side };
  return null;
}

export function footballView(read: FootballRead, settings: FootballSettings, watched: Watched, now: number): FootballView {
  const shown = (match: FootballMatch) => shownMatch(match, settings, watched, now);
  const table = tableShown(read, settings, watched, now);
  const ours = table.locked ? undefined : table.rows.find((row) => row.ours);
  const next = read.team.filter((match) => match.status === "upcoming" && !started(match, now)).slice(0, footballCaps.next);
  const recent = read.team.filter((match) => started(match, now)).reverse().slice(0, footballCaps.recent);
  return {
    source: read.source,
    at: read.at,
    credit: footballCredit,
    competition: settings.competition,
    competitionName: competitionNames[settings.competition],
    team: ourTeam(read, settings),
    watchedAt: watched.at,
    rule: ruleWords(settings),
    next: next.map(shown),
    recent: recent.map(shown),
    round: { matchday: read.round[0]?.matchday ?? null, matches: read.round.map(shown) },
    table,
    standing: ours === undefined ? null : { position: ours.position, played: ours.played, points: ours.points, goalDifference: ours.goalDifference, form: ours.form },
  };
}

export function watchedNow(read: FootballRead): number[] {
  const ids = new Set<number>();
  for (const match of [...read.recent, ...read.round, ...read.team]) if (match.status === "finished" || match.status === "suspended") ids.add(match.id);
  return [...ids];
}
