import type { BeszelRead } from "../beszel/types.js";
import type { NetworkPage } from "../network/network.js";
import { within } from "../recap/recap.js";
import type { SkyPage } from "../sky/sky.js";
import type { StationBoards } from "../stations/board.js";
import type { BrainView } from "./brain.js";
import type { CodeCounts } from "./code-counts.js";
import { seeing } from "./container-states.js";
import { cityNow, growthPage, type CityBuilding } from "./growth.js";
import type { MonthView } from "./month-tally.js";
import { caught, count, laidOut, lastDays, mostCount, wordsToSay } from "./show-mum.js";
import type { DecisionRecord } from "./timeline.js";

export const showOffStops = ["hello", "galaxy", "sky", "city", "built", "month", "live"] as const;
export type ShowOffStop = (typeof showOffStops)[number];
export const showOffSeconds: Readonly<Record<ShowOffStop, number>> = { hello: 7, galaxy: 13, sky: 13, city: 12, built: 30, month: 16, live: 15 };
export const showOffParts = ["looks", "built", "use"] as const;
export type ShowOffPart = (typeof showOffParts)[number];
export const partOf: Readonly<Record<ShowOffStop, ShowOffPart>> = { hello: "looks", galaxy: "looks", sky: "looks", city: "looks", built: "built", month: "use", live: "use" };
export const showOffStation = "KGX";
export const showOffRows = 5;
export const mostClusters = 12;
export const mostTiles = 6;
export const leastTiles = 2;
export const mostSayAfter = 4;
export const recentMs = 7 * 86_400_000;
export const showOffWaitMs = 2_500;
export const lateLiveMs = 5_000;

export type Cluster = { count: number; recent: number };
export type GrowthFrame = { day: string; title: string; buildings: CityBuilding[]; added: string[]; days: number; commits: number | null; patches: number | null; tests: number | null; records: number | null };
export type MonthTile = { id: "answers" | "mornings" | "trains" | "reminders" | "bins" | "blocked"; value: number; label: string; when: string };
export type LiveRow = { due: string; destination: string; platform: string | null; expected: string; cancelled: boolean };
export type LiveBoard = { name: string; at: string; rows: LiveRow[] };
export type ShowOffScene = { clusters?: Cluster[]; sky?: SkyPage; buildings?: CityBuilding[]; frames?: GrowthFrame[]; tiles?: MonthTile[]; board?: LiveBoard };
export type ShowOffStopView = { id: ShowOffStop; from: number; to: number; part: ShowOffPart; title: string; line: string; big: string | null; small: string | null } & ShowOffScene;
export type ShowOffPage = { kind: "showoff"; stops: ShowOffStopView[]; seconds: number; say: string[]; credit: string | null };
export type ShowOffSources = {
  brain?: () => BrainView | null;
  sky?: () => SkyPage;
  containers?: () => Promise<BeszelRead | null>;
  records?: () => Promise<DecisionRecord[] | null>;
  code?: () => Promise<CodeCounts | null>;
  month?: () => Promise<MonthView>;
  answers?: () => number | null;
  network?: () => Promise<NetworkPage>;
  boards?: Pick<StationBoards, "read">;
  pagesOn: (id: string) => boolean;
};

export const showOffSay: readonly { page: string; say: string }[] = [
  { page: "sky", say: "show me the stars" },
  { page: "window", say: "show me the city at night" },
  { page: "growth", say: "show me how the city was built" },
  { page: "how", say: "show me how you work" },
  { page: "weather", say: "show me the weather" },
  { page: "server", say: "show me the server" },
];

const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function dayWords(day: string): string {
  const [, month, date] = day.split("-").map(Number);
  return `${date} ${months[month - 1]}`;
}

export function dayNumber(first: string, day: string): number {
  return Math.max(1, Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${first}T12:00:00Z`)) / 86_400_000) + 1);
}

type Scene = Omit<ShowOffStopView, "id" | "from" | "to" | "part">;

export function clustersOf(view: BrainView | null, now: Date): Cluster[] {
  if (view === null) return [];
  const groups = new Map<string, Cluster>();
  for (const note of view.map.notes) {
    const folder = note.path.split("/")[0];
    const was = groups.get(folder) ?? { count: 0, recent: 0 };
    groups.set(folder, { count: was.count + 1, recent: was.recent + (now.getTime() - Date.parse(note.changedAt) <= recentMs ? 1 : 0) });
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || b.recent - a.recent).slice(0, mostClusters);
}

function galaxyScene(clusters: Cluster[], notes: number): Scene | null {
  if (notes === 0 || clusters.length === 0) return null;
  const fresh = clusters.reduce((sum, one) => sum + one.recent, 0);
  return { title: "My memory", line: fresh === 0 ? "This is my memory. Every star is a note I can read." : "This is my memory. Every star is a note, and the bright ones changed in the last week.", big: notes.toLocaleString("en-GB"), small: notes === 1 ? "note in my memory" : "notes in my memory", clusters };
}

function skyScene(page: SkyPage): Scene | null {
  if (page.stars.length === 0) return null;
  const up = count(page.starsUp);
  const line = page.dark === "day" ? "The stars are still up there, behind the daylight. I work out where." : "This is the sky over us right now. I work it out right here at home.";
  return { title: page.dark === "day" ? "Behind the daylight" : "The sky right now", line, big: up === null || up === 0 ? null : up.toLocaleString("en-GB"), small: up === null || up === 0 ? null : up === 1 ? "star above us" : "stars above us", sky: page };
}

function cityScene(buildings: CityBuilding[], read: BeszelRead | null): Scene | null {
  if (buildings.length === 0) return null;
  const seen = seeing(read);
  const running = seen === null || seen.source.state !== "ok" ? 0 : Math.min(seen.containers.filter((one) => one.health !== "unhealthy").length, mostCount);
  return { title: "Where I live", line: "This is my city. Every building is a program, and it all runs on one old laptop.", big: String(running === 0 ? buildings.length : running), small: running === 0 ? (buildings.length === 1 ? "building" : "buildings") : running === 1 ? "program running now" : "programs running now", buildings };
}

export function framesOf(records: DecisionRecord[] | null, code: CodeCounts | null, now: Date): GrowthFrame[] {
  const page = growthPage(records, now);
  const first = page.stages[0].date;
  const patchesBy = (day: string): number | null => {
    if (code === null) return null;
    let total = 0;
    for (const [at, , patches] of code.days) if (at <= day) total = patches;
    return total;
  };
  return [
    ...page.stages.map((stage): GrowthFrame => ({ day: stage.date, title: stage.title, buildings: stage.built, added: stage.added, days: dayNumber(first, stage.date), commits: code === null ? null : stage.commits, patches: patchesBy(stage.date), tests: null, records: records === null ? null : stage.records })),
    { day: page.now.date, title: "Today", buildings: page.now.buildings, added: page.now.added, days: dayNumber(first, page.now.date), commits: code?.commits ?? null, patches: code?.patches ?? null, tests: code?.tests ?? null, records: page.now.records },
  ];
}

function builtScene(frames: GrowthFrame[]): Scene {
  return { title: "How I was built", line: "This is how I was built, from an empty plot to today.", big: null, small: null, frames };
}

export function tilesOf(month: MonthView | null, answers: number | null, network: NetworkPage | null): MonthTile[] {
  const tiles: MonthTile[] = [];
  const add = (id: MonthTile["id"], value: number | null, one: string, many: string, when: string) => {
    const shown = count(value);
    if (shown !== null && shown > 0) tiles.push({ id, value: shown, label: shown === 1 ? one : many, when });
  };
  add("answers", answers, "question answered", "questions answered", "in the last month");
  if (month !== null) {
    const when = month.whole ? "in the last month" : `since ${dayWords(month.since)}`;
    add("mornings", month.counts.mornings, "morning started", "mornings started", when);
    add("trains", month.counts.trains, "train change spotted", "train changes spotted", when);
    add("reminders", month.counts.reminders, "reminder or timer", "reminders and timers", when);
    add("bins", month.counts.bins, "bin night remembered", "bin nights remembered", when);
  }
  if (network !== null && network.adguard.state === "ok" && network.adguard.blocked !== null) {
    add("blocked", network.adguard.blocked, "ad or tracker blocked", "ads and trackers blocked", lastDays(network.adguard.statsHours));
  }
  return tiles.slice(0, mostTiles);
}

function monthScene(tiles: MonthTile[]): Scene | null {
  if (tiles.length < leastTiles) return null;
  return { title: "What I'm for", line: "And this is what I get on with, day to day.", big: null, small: null, tiles };
}

function liveScene(board: LiveBoard | null): Scene | null {
  if (board === null || board.rows.length === 0) return null;
  return { title: "Live right now", line: `And this is live: the next trains out of ${board.name}.`, big: null, small: null, board };
}

async function soon<T>(read: (() => Promise<T>) | undefined): Promise<T | null> {
  return read === undefined ? null : within(read, showOffWaitMs);
}

async function boardNow(boards: ShowOffSources["boards"]): Promise<LiveBoard | null> {
  const read = boards === undefined ? null : await within(() => boards.read(showOffStation), showOffWaitMs);
  if (read === null || !("board" in read)) return null;
  const rows = read.board.departures.filter((one) => one.destination !== null).slice(0, showOffRows);
  return { name: read.board.name, at: read.board.at, rows: rows.map((one) => ({ due: one.due, destination: one.destination as string, platform: one.platform, expected: one.expected, cancelled: one.cancelled })) };
}

export async function showOffPage(sources: ShowOffSources, now: Date): Promise<ShowOffPage> {
  const [containers, records, code, month, network, board] = await Promise.all([soon(sources.containers), soon(sources.records), soon(sources.code), soon(sources.month), soon(sources.network), sources.pagesOn("departures") ? boardNow(sources.boards) : null]);
  const brain = caught(sources.brain);
  const sky = sources.pagesOn("sky") ? caught(sources.sky) : null;
  const buildings = cityNow();
  const scenes: Record<ShowOffStop, () => Scene | null> = {
    hello: () => ({ title: "Hello", line: "Hello, I'm Jarvis. Here's what I am, how I was built, and what I'm for.", big: null, small: null }),
    galaxy: () => galaxyScene(clustersOf(brain, now), brain === null ? 0 : Math.min(brain.map.notes.length + brain.map.skipped, mostCount)),
    sky: () => (sky === null ? null : skyScene(sky)),
    city: () => cityScene(buildings, containers),
    built: () => builtScene(framesOf(records, code, now)),
    month: () => monthScene(tilesOf(month, caught(sources.answers), network)),
    live: () => liveScene(board),
  };
  const tour = laidOut(showOffStops, showOffSeconds, (id) => {
    const scene = scenes[id]();
    return scene === null ? null : { part: partOf[id], ...scene };
  });
  return { kind: "showoff", stops: tour.stops, seconds: tour.seconds, say: wordsToSay(showOffSay, sources.pagesOn, mostSayAfter), credit: tour.stops.find((one) => one.sky !== undefined)?.sky?.credit ?? null };
}

export function steadied(held: ShowOffPage, fresh: ShowOffPage, ageMs: number): ShowOffPage {
  const live = fresh.stops.find((one) => one.id === "live");
  if (live === undefined) return held;
  if (held.stops.some((one) => one.id === "live")) return { ...held, stops: held.stops.map((one) => (one.id === "live" ? { ...live, from: one.from, to: one.to } : one)) };
  if (ageMs > held.seconds * 1000 - lateLiveMs) return held;
  const to = held.seconds + showOffSeconds.live;
  return { ...held, stops: [...held.stops, { ...live, from: held.seconds, to }], seconds: to };
}

export function keptShowOff(read: () => Promise<ShowOffPage>, opening: () => { opens: number; ageMs: number }): () => Promise<ShowOffPage> {
  let held: { opens: number; page: ShowOffPage } | null = null;
  return async () => {
    const fresh = await read();
    const { opens, ageMs } = opening();
    held = { opens, page: held === null || held.opens !== opens ? fresh : steadied(held.page, fresh, ageMs) };
    return held.page;
  };
}
