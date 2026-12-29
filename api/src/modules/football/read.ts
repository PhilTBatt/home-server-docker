import { askJson, isObject, SourceFailed, type Ask } from "../network/ask.js";
import { tidyText } from "../network/network.js";
import { londonNow } from "../trains/alerts.js";
import { footballCaps, type Football, type FootballMatch, type FootballRead, type FootballRow, type FootballSettings, type FootballStatus, type FootballTeam } from "./types.js";

export type FootballFacts = Record<string, number | string>;
export type FootballOptions = { fetcher?: typeof fetch; now?: () => number; log?: (facts: FootballFacts) => void; everyMs?: number };

export const footballBase = "https://api.football-data.org/v4";
export const footballEveryMs = 15 * 60_000;
export const footballPauseMs = 10 * 60_000;
export const footballLeastGapMs = 60_000;
export const recentDays = 9;

const statusWords: Record<string, FootballStatus> = { SCHEDULED: "upcoming", TIMED: "upcoming", IN_PLAY: "live", PAUSED: "live", FINISHED: "finished", AWARDED: "finished", POSTPONED: "postponed", SUSPENDED: "suspended", CANCELLED: "cancelled" };

export const footballWhys = {
  keyRefused: (status: number) => `football-data.org refused the key or the competition (${status}): check FOOTBALL_KEY and FOOTBALL_COMPETITION`,
  notFound: "football-data.org doesn't know that team or competition (404): check FOOTBALL_TEAM",
  tooOften: "football-data.org refused the read (429) for asking too often",
  replied: (status: number) => `football-data.org replied ${status}`,
  waiting: "football-data.org asked the hub to wait, so it's waiting",
  odd: "football-data.org's reply wasn't what the hub expected",
  notYet: "football-data.org hasn't been read yet",
  unknown: "couldn't read football-data.org",
} as const;

export function footballRefused(status: number): string {
  if (status === 401 || status === 403) return footballWhys.keyRefused(status);
  if (status === 404) return footballWhys.notFound;
  if (status === 429) return footballWhys.tooOften;
  return footballWhys.replied(status);
}

export const nothingYet: FootballRead = { source: { state: "failed", why: footballWhys.notYet }, at: null, season: null, matchday: null, round: [], roundRead: false, recentRead: false, recent: [], team: [], table: null, dropped: 0 };

function whole(value: unknown, least: number, most: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most ? value : null;
}

export function teamOf(value: unknown): FootballTeam | null {
  if (!isObject(value)) return null;
  const id = whole(value.id, 1, 9_999_999);
  const name = typeof value.name === "string" ? tidyText(value.name.slice(0, footballCaps.name * 4), footballCaps.name) : "";
  if (id === null || name === "") return null;
  const shortGiven = typeof value.shortName === "string" ? tidyText(value.shortName.slice(0, footballCaps.short * 4), footballCaps.short) : "";
  const short = shortGiven === "" ? tidyText(name, footballCaps.short) : shortGiven;
  const tlaGiven = typeof value.tla === "string" && /^[A-Z0-9]{2,4}$/.test(value.tla) ? value.tla : "";
  const tla = tlaGiven === "" ? short.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3) || "?" : tlaGiven;
  return { id, name, short, tla };
}

export function matchOf(value: unknown, fallback: string): FootballMatch | null {
  if (!isObject(value)) return null;
  const id = whole(value.id, 1, Number.MAX_SAFE_INTEGER);
  const kickoffMs = typeof value.utcDate === "string" && value.utcDate.length <= 40 ? Date.parse(value.utcDate) : Number.NaN;
  const status = typeof value.status === "string" ? statusWords[value.status] : undefined;
  const home = teamOf(value.homeTeam);
  const away = teamOf(value.awayTeam);
  if (id === null || !Number.isFinite(kickoffMs) || status === undefined || home === null || away === null) return null;
  const code = isObject(value.competition) && typeof value.competition.code === "string" && /^[A-Z0-9]{2,5}$/.test(value.competition.code) ? value.competition.code : fallback;
  const full = isObject(value.score) && isObject(value.score.fullTime) ? value.score.fullTime : null;
  const homeGoals = full === null ? null : whole(full.home, 0, 99);
  const awayGoals = full === null ? null : whole(full.away, 0, 99);
  return {
    id,
    competition: code,
    matchday: value.matchday === null || value.matchday === undefined ? null : whole(value.matchday, 1, 60),
    kickoff: new Date(kickoffMs).toISOString(),
    provisional: value.status === "SCHEDULED",
    status,
    home,
    away,
    score: homeGoals === null || awayGoals === null ? null : { home: homeGoals, away: awayGoals },
  };
}

export function matchesOf(body: unknown, fallback: string, most: number): { matches: FootballMatch[]; dropped: number } {
  if (!isObject(body) || !Array.isArray(body.matches)) throw new SourceFailed(footballWhys.odd);
  let dropped = 0;
  const matches: FootballMatch[] = [];
  for (const one of body.matches.slice(0, 1000)) {
    const match = matchOf(one, fallback);
    if (match === null) dropped++;
    else matches.push(match);
  }
  matches.sort((a, b) => a.kickoff.localeCompare(b.kickoff) || a.id - b.id);
  return { matches: matches.slice(0, most), dropped };
}

export function rowOf(value: unknown): FootballRow | null {
  if (!isObject(value)) return null;
  const team = teamOf(value.team);
  const position = whole(value.position, 1, 60);
  const played = whole(value.playedGames, 0, 100);
  const won = whole(value.won, 0, 100);
  const drawn = whole(value.draw, 0, 100);
  const lost = whole(value.lost, 0, 100);
  const points = whole(value.points, -100, 300);
  const goalsFor = whole(value.goalsFor, 0, 500);
  const goalsAgainst = whole(value.goalsAgainst, 0, 500);
  const goalDifference = whole(value.goalDifference, -500, 500);
  if (team === null || position === null || played === null || won === null || drawn === null || lost === null || points === null || goalsFor === null || goalsAgainst === null || goalDifference === null) return null;
  const form = typeof value.form === "string" && /^[WDL](,[WDL]){0,9}$/.test(value.form) ? value.form : null;
  return { position, team, played, won, drawn, lost, goalsFor, goalsAgainst, goalDifference, points, form };
}

export function standingsOf(body: unknown): { table: FootballRow[]; season: number | null; matchday: number | null } {
  if (!isObject(body) || !Array.isArray(body.standings)) throw new SourceFailed(footballWhys.odd);
  const total = body.standings.find((one) => isObject(one) && one.type === "TOTAL");
  if (!isObject(total) || !Array.isArray(total.table)) throw new SourceFailed(footballWhys.odd);
  const table = total.table.slice(0, footballCaps.table).flatMap((one) => {
    const row = rowOf(one);
    return row === null ? [] : [row];
  });
  if (table.length === 0) throw new SourceFailed(footballWhys.odd);
  table.sort((a, b) => a.position - b.position);
  const season = isObject(body.season) ? body.season : null;
  const start = season !== null && typeof season.startDate === "string" ? /^(\d{4})-\d\d-\d\d$/.exec(season.startDate) : null;
  return { table, season: start === null ? null : Number(start[1]), matchday: season === null ? null : whole(season.currentMatchday, 1, 60) };
}

export function dayFrom(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export function roundOf(first: FootballMatch[], second: FootballMatch[], now: number): FootballMatch[] {
  const median = (matches: FootballMatch[]) => Date.parse(matches[Math.floor(matches.length / 2)].kickoff);
  if (first.length > 0 && median(first) >= now - 36 * 3_600_000) return first.slice(0, footballCaps.round);
  return (second.length > 0 ? second : first).slice(0, footballCaps.round);
}

export function footballPath(settings: FootballSettings, part: "standings" | "matchday" | "recent" | "team", query: Record<string, string> = {}): string {
  const path = part === "team" ? `/teams/${settings.team}/matches` : part === "standings" ? `/competitions/${settings.competition}/standings` : `/competitions/${settings.competition}/matches`;
  const search = new URLSearchParams(query).toString();
  return `${footballBase}${path}${search === "" ? "" : `?${search}`}`;
}

export function createFootball(settings: FootballSettings, options: FootballOptions = {}): Football {
  const now = options.now ?? (() => Date.now());
  const everyMs = options.everyMs ?? footballEveryMs;
  const ask: Ask = { fetcher: options.fetcher };
  let current: FootballRead = nothingYet;
  let pausedUntil: number | null = null;
  let lastRound: number | null = null;
  let inFlight: Promise<FootballRead> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const get = async (url: string, round: { calls: number }): Promise<unknown> => {
    const at = now();
    if (pausedUntil !== null && at < pausedUntil) throw new SourceFailed(footballWhys.waiting);
    round.calls++;
    try {
      return await askJson(url, { method: "GET", headers: { accept: "application/json", "X-Auth-Token": settings.key } }, "football-data.org", footballRefused, ask);
    } catch (error) {
      if (error instanceof SourceFailed && error.status === 429) pausedUntil = now() + footballPauseMs;
      if (error instanceof SourceFailed) throw error;
      throw new SourceFailed(footballWhys.unknown);
    }
  };

  const readOnce = async (): Promise<FootballRead> => {
    const started = now();
    const round = { calls: 0 };
    const next: FootballRead = { ...current, roundRead: false, recentRead: false, dropped: 0 };
    const seen: { why: string | null } = { why: null };
    const failed = (error: unknown) => {
      seen.why ??= error instanceof SourceFailed ? error.message : footballWhys.unknown;
    };
    try {
      const standings = standingsOf(await get(footballPath(settings, "standings"), round));
      next.table = standings.table;
      next.season = standings.season ?? next.season;
      next.matchday = standings.matchday ?? next.matchday;
    } catch (error) {
      failed(error);
    }
    if (seen.why !== footballWhys.waiting && next.matchday !== null) {
      try {
        const first = matchesOf(await get(footballPath(settings, "matchday", { matchday: String(next.matchday) }), round), settings.competition, footballCaps.listMatches);
        const second = next.matchday < 60 ? matchesOf(await get(footballPath(settings, "matchday", { matchday: String(next.matchday + 1) }), round), settings.competition, footballCaps.listMatches) : { matches: [], dropped: 0 };
        next.round = roundOf(first.matches, second.matches, now());
        next.roundRead = true;
        next.dropped += first.dropped + second.dropped;
        lastRound = next.matchday;
      } catch (error) {
        failed(error);
      }
    }
    if (seen.why !== footballWhys.waiting) {
      try {
        const today = londonNow(new Date(now())).day;
        const recent = matchesOf(await get(footballPath(settings, "recent", { dateFrom: dayFrom(today, -recentDays), dateTo: today }), round), settings.competition, footballCaps.listMatches);
        next.recent = recent.matches;
        next.recentRead = true;
        next.dropped += recent.dropped;
      } catch (error) {
        failed(error);
      }
    }
    if (seen.why !== footballWhys.waiting) {
      try {
        const team = matchesOf(await get(footballPath(settings, "team", next.season === null ? {} : { season: String(next.season) }), round), settings.competition, footballCaps.teamMatches);
        next.team = team.matches;
        next.dropped += team.dropped;
      } catch (error) {
        failed(error);
      }
    }
    next.source = seen.why === null ? { state: "ok", why: null } : { state: "failed", why: seen.why };
    if (seen.why === null) next.at = new Date(now()).toISOString();
    current = next;
    try {
      options.log?.({ calls: round.calls, round: next.round.length, recent: next.recent.length, team: next.team.length, table: next.table?.length ?? 0, dropped: next.dropped, matchday: lastRound ?? 0, ms: Math.max(0, now() - started), state: next.source.state });
    } catch {
      return current;
    }
    return current;
  };

  let lastStart: number | null = null;
  const begin = (): Promise<FootballRead> => {
    if (inFlight !== null) return inFlight;
    const at = now();
    if (lastStart !== null && at >= lastStart && at - lastStart < footballLeastGapMs) return Promise.resolve(current);
    lastStart = at;
    inFlight = readOnce().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };

  return {
    read: () => current,
    refresh: () => begin(),
    start() {
      if (timer !== null) return;
      void begin();
      timer = setInterval(() => void begin(), everyMs);
      timer.unref?.();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
  };
}
