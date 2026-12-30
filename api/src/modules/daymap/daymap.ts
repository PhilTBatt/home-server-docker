import { londonNow } from "../trains/alerts.js";
import { dayAfter, londonMidnight, type PlaySession } from "../playtime/log.js";
import type { FeedAnswer } from "../events/feed.js";
import type { Location, NamedVisit } from "../location/location.js";
import { homeId } from "../location/location.js";
import { projectsCaps, type ProjectsRead } from "../projects/types.js";
import { drawTrail, legsOf, minuteOf, pointAt, type DrawnPoint, type Leg } from "./draw.js";
import { hoursKept, type DayTally } from "./tally.js";
import { unseenCharacters } from "../../unseen.js";

export type DayChoice = "today" | "yesterday";
export type StripBand = { row: "where" | "doing"; kind: "home" | "place" | "walk" | "ride" | "gaming"; from: number; to: number; label: string | null };
export type DayStop = { name: string; home: boolean; from: number; to: number | null; x: number | null; y: number | null };
export type DayHours = { jarvis: number[]; pages: number[]; songs: number[]; commits: number[] };
export type SourceShown = "on" | "off";
export type DayMapView = {
  kind: "daymap";
  guest: false;
  day: string;
  today: boolean;
  length: number;
  now: number | null;
  drawing: DrawnPoint[];
  stops: DayStop[];
  strip: StripBand[];
  hours: DayHours;
  modes: Array<{ m: number; to: string }>;
  totals: { rideMinutes: number; walkMetres: number; away: { name: string; minutes: number } | null; points: number };
  sources: { music: SourceShown; games: SourceShown; commits: SourceShown; modes: SourceShown | "not kept" };
};
export type DayMapGuest = { kind: "daymap"; guest: true; day: string };
export type DaySummary = {
  day: string;
  today: boolean;
  visits: Array<{ name: string; from: string; to: string | null }>;
  moving: { walkMinutes: number; rideMinutes: number; walkKm: number };
  gaming: Array<{ game: string; from: string; to: string }>;
  counts: { jarvis: number; pages: number; songs: number | null; commits: number | null };
  modes: Array<{ at: string; to: string }>;
};
export type DayMapSources = {
  location: Pick<Location, "trail" | "visits">;
  tally: DayTally;
  games?: () => PlaySession[];
  commits?: () => ProjectsRead;
  events?: () => FeedAnswer;
  recent?: (after: number) => Promise<number[]>;
};
export type DayMapWhole = { view: DayMapView; legs: Leg[]; places: string[] };
export type DayMap = {
  read(choice: DayChoice): Promise<DayMapView>;
  whole?(choice: DayChoice): Promise<DayMapWhole>;
  summary(choice: DayChoice): Promise<DaySummary>;
  pollMusic(): Promise<number>;
  start(): void;
  stop(): void;
};

export const musicEveryMs = 20 * 60_000;
export const musicLookBackMs = 24 * 60 * 60_000;
export const mostNameChars = 40;
export const mostStops = 40;
export const mostBands = 120;
export const mostModes = 60;

export function shortName(text: string): string {
  const tidy = text.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  const chars = [...tidy];
  return chars.length > mostNameChars ? `${chars.slice(0, mostNameChars - 1).join("")}…` : tidy;
}

export function isDayChoice(value: unknown): value is DayChoice {
  return value === "today" || value === "yesterday";
}

export function clock(at: number): string {
  const { minutes } = londonNow(new Date(at));
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function longestAway(visits: ReadonlyArray<{ id: string; name: string; from: number; to: number }>): { name: string; minutes: number } | null {
  const totals = new Map<string, number>();
  for (const visit of visits) if (visit.id !== homeId) totals.set(shortName(visit.name), (totals.get(shortName(visit.name)) ?? 0) + Math.round((visit.to - visit.from) / 60_000));
  let best: { name: string; minutes: number } | null = null;
  for (const [name, minutes] of totals) if (best === null || minutes > best.minutes) best = { name, minutes };
  return best;
}

function sum(values: readonly number[]): number {
  return values.reduce((all, one) => all + one, 0);
}

export function createDayMap(sources: DayMapSources, options: { now?: () => number; music?: boolean; log?: (facts: Record<string, number | string>) => void } = {}): DayMap {
  const now = options.now ?? Date.now;
  let timer: ReturnType<typeof setInterval> | null = null;
  let musicFailed = false;
  let musicReadTo = 0;

  const dayFor = (choice: DayChoice) => {
    const today = londonNow(new Date(now())).day;
    return choice === "today" ? today : dayAfter(today, -1);
  };

  const visitsFor = async (day: string, midnight: number, end: number) => {
    const all: NamedVisit[] = [...(await sources.location.visits(dayAfter(day, -1))), ...(await sources.location.visits(day))];
    return all
      .map((visit) => ({ id: visit.id, name: visit.name, from: Date.parse(visit.from), to: visit.to === null ? null : Date.parse(visit.to) }))
      .filter((visit, index, list) => Number.isFinite(visit.from) && visit.from < end && (visit.to === null || visit.to > midnight) && list.findIndex((one) => one.id === visit.id && one.from === visit.from) === index)
      .sort((a, b) => a.from - b.from)
      .slice(-mostStops);
  };

  const gamesFor = (midnight: number, end: number) => {
    if (sources.games === undefined) return [];
    return sources.games()
      .map((one) => ({ name: shortName(one.name), from: Math.max(midnight, Date.parse(one.start)), to: Math.min(end, Date.parse(one.end)) }))
      .filter((one) => Number.isFinite(one.from) && Number.isFinite(one.to) && one.to > one.from)
      .sort((a, b) => a.from - b.from);
  };

  const commitHours = (midnight: number, end: number): number[] | null => {
    if (sources.commits === undefined) return null;
    const hours = new Array<number>(hoursKept).fill(0);
    const seen = new Set<string>();
    for (const project of sources.commits().projects) {
      for (const commit of project.commits) {
        const at = Date.parse(commit.at);
        if (!Number.isFinite(at) || at < midnight || at >= end || seen.has(`${project.owner}/${project.name}/${commit.sha}`)) continue;
        seen.add(`${project.owner}/${project.name}/${commit.sha}`);
        hours[Math.min(hoursKept - 1, Math.floor((at - midnight) / 3_600_000))]++;
      }
    }
    return hours;
  };

  const commitsRead = (midnight: number, end: number): boolean => {
    const projects = sources.commits?.().projects ?? [];
    return projects.length > 0 && projects.every((one) => one.month !== null && !(Date.parse(one.at ?? "") < end && one.source.state !== "ok") && !(one.commits.length >= projectsCaps.commits && one.commits.every((commit) => Date.parse(commit.at) >= midnight)));
  };

  const modesFor = (day: string, midnight: number) => {
    if (sources.events === undefined) return { state: "off" as const, list: [] };
    const answer = sources.events();
    if (answer.day !== day) return { state: "not kept" as const, list: [] };
    const list = answer.events.filter((event) => event.kind === "mode.switched" && typeof event.facts.to === "string").map((event) => ({ m: minuteOf(Date.parse(event.at), midnight), to: String(event.facts.to) }));
    return { state: "on" as const, list: list.slice(-mostModes) };
  };

  const build = async (choice: DayChoice) => {
    await sources.tally.load();
    const at = now();
    const day = dayFor(choice);
    const today = choice === "today";
    const midnight = londonMidnight(day);
    const end = londonMidnight(dayAfter(day, 1));
    const until = today ? Math.min(at, end) : end;
    const length = minuteOf(end, midnight);
    const trail = (await sources.location.trail(day)).filter((point) => point.at <= until);
    const drawing = drawTrail(trail, midnight);
    const visits = await visitsFor(day, midnight, end);
    const clipped = visits.map((visit) => ({ ...visit, from: Math.max(midnight, visit.from), to: visit.to === null ? until : Math.min(until, visit.to) })).filter((visit) => visit.to >= visit.from);
    const inside = (minute: number) => clipped.some((visit) => minute >= minuteOf(visit.from, midnight) && minute <= minuteOf(visit.to, midnight));
    const legs = legsOf(trail, midnight, inside);
    const games = gamesFor(midnight, until);
    return { at, day, today, midnight, end, until, length, trail, drawing, visits, clipped, legs, games };
  };

  const viewOf = (built: Awaited<ReturnType<typeof build>>): DayMapView => {
    const { day, today, midnight, until, length, trail, drawing, visits, clipped, legs, games } = built;
    const stops: DayStop[] = visits.map((visit) => {
      const from = minuteOf(Math.max(midnight, visit.from), midnight);
      const spot = pointAt(drawing, from);
      return { name: shortName(visit.name), home: visit.id === homeId, from, to: visit.to === null || visit.to > until ? null : minuteOf(visit.to, midnight), x: spot?.x ?? null, y: spot?.y ?? null };
    });
    const where: StripBand[] = [
      ...clipped.map((visit) => ({ row: "where" as const, kind: visit.id === homeId ? ("home" as const) : ("place" as const), from: minuteOf(visit.from, midnight), to: minuteOf(visit.to, midnight), label: shortName(visit.name) })),
      ...legs.map((leg) => ({ row: "where" as const, kind: leg.kind, from: leg.from, to: leg.to, label: null })),
    ];
    const doing: StripBand[] = games.map((game) => ({ row: "doing", kind: "gaming", from: minuteOf(game.from, midnight), to: minuteOf(game.to, midnight), label: game.name }));
    const strip = [...where, ...doing].filter((band) => band.to > band.from).sort((a, b) => a.from - b.from).slice(0, mostBands);
    const counts = sources.tally.day(day);
    const commits = commitHours(midnight, until + 1);
    const modes = modesFor(day, midnight);
    const away = longestAway(clipped);
    return {
      kind: "daymap",
      guest: false,
      day,
      today,
      length,
      now: today ? minuteOf(until, midnight) : null,
      drawing,
      stops,
      strip,
      hours: { jarvis: counts.jarvis, pages: counts.pages, songs: options.music === true ? counts.songs : new Array<number>(hoursKept).fill(0), commits: commits ?? new Array<number>(hoursKept).fill(0) },
      modes: modes.list,
      totals: { rideMinutes: Math.round(sum(legs.filter((leg) => leg.kind === "ride").map((leg) => leg.to - leg.from))), walkMetres: sum(legs.filter((leg) => leg.kind === "walk").map((leg) => leg.metres)), away, points: trail.length },
      sources: { music: options.music === true ? "on" : "off", games: sources.games === undefined ? "off" : "on", commits: commits === null ? "off" : "on", modes: modes.state },
    };
  };

  return {
    async read(choice) {
      return viewOf(await build(choice));
    },
    async whole(choice) {
      const built = await build(choice);
      return { view: viewOf(built), legs: built.legs, places: built.visits.map((visit) => visit.id) };
    },
    async summary(choice) {
      const built = await build(choice);
      const { day, today, midnight, legs, games, visits, until } = built;
      const counts = sources.tally.day(day);
      const commits = commitHours(midnight, until + 1);
      const modes = modesFor(day, midnight);
      return {
        day,
        today,
        visits: visits.map((visit) => ({ name: shortName(visit.name), from: clock(visit.from), to: visit.to === null || visit.to > until ? null : clock(visit.to) })),
        moving: {
          walkMinutes: Math.round(sum(legs.filter((leg) => leg.kind === "walk").map((leg) => leg.to - leg.from))),
          rideMinutes: Math.round(sum(legs.filter((leg) => leg.kind === "ride").map((leg) => leg.to - leg.from))),
          walkKm: Math.round(sum(legs.filter((leg) => leg.kind === "walk").map((leg) => leg.metres)) / 100) / 10,
        },
        gaming: games.map((game) => ({ game: game.name, from: clock(game.from), to: clock(game.to) })),
        counts: { jarvis: sum(counts.jarvis), pages: sum(counts.pages), songs: options.music === true && !(musicFailed && musicReadTo < until) ? sum(counts.songs) : null, commits: commits === null || !commitsRead(midnight, until) ? null : sum(commits) },
        modes: modes.list.map((one) => ({ at: clock(midnight + one.m * 60_000), to: one.to })),
      };
    },
    async pollMusic() {
      if (options.music !== true || sources.recent === undefined) return 0;
      await sources.tally.load();
      const after = sources.tally.lastSong() ?? now() - musicLookBackMs;
      const at = now();
      try {
        const played = await sources.recent(Math.max(after, now() - musicLookBackMs));
        const added = await sources.tally.songs(played);
        musicFailed = false;
        musicReadTo = at;
        options.log?.({ event: "songs", added });
        return added;
      } catch {
        musicFailed = true;
        options.log?.({ event: "songs", added: -1 });
        return -1;
      }
    },
    start() {
      if (timer !== null || options.music !== true || sources.recent === undefined) return;
      void this.pollMusic();
      timer = setInterval(() => void this.pollMusic(), musicEveryMs);
      timer.unref();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
  };
}
