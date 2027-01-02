import { cutWhole, lineBreaks, unseenCharacters } from "../../unseen.js";
import type { Sky } from "../forecast/types.js";
import { notLive, toneOf, wordOf, type Facts, type NotLiveKind } from "../printer/view.js";
import type { ProjectorStatus } from "../projector/projector.js";
import type { Playing } from "../spotify/client.js";
import type { Problem } from "../system/alerts.js";
import type { DoctorReport } from "../system/doctor.js";
import { serverItem } from "../wall/picture.js";

export type LiveSky = { light: number; top: string; bottom: string; stars: boolean; words: string };
export type LiveTv = { state: "on" | "off" | "unknown"; title: string; under: string };
export type LiveServer = { state: "good" | "warn" | "bad" | "unknown"; words: string };
export type LivePrinter = { state: "printing" | "idle" | "paused" | "problem" | "off" | "unknown"; percent: number | null; words: string };
export type RoomLive = { guest: boolean; at: string; sky: LiveSky | null; tv: LiveTv | null; server: LiveServer | null; printer: LivePrinter | null };
export type TvSeen = Pick<ProjectorStatus, "paired" | "on" | "onSeenAt">;
export type WallSeen = { title: string; drawnAt: number | null };
export type PlayingSeen = { value: Playing; at: number };
export type LiveSources = {
  sky?: () => { sunAlt: number };
  weather?: () => Sky;
  tvs?: () => TvSeen[];
  projector?: () => TvSeen;
  wall?: () => WallSeen;
  playing?: () => PlayingSeen | null;
  doctor?: () => DoctorReport | null;
  problems?: () => Promise<Problem[]>;
  printer?: () => Facts;
};
export type RoomLiveReader = { read(shut: { guest: boolean; locked: boolean }): Promise<RoomLive> };

export const mostLiveWords = 60;
export const mostLiveTitle = 40;
export const wallLatelyMs = 90_000;
export const playingLatelyMs = 60_000;
export const tvSeenMs = 3 * 60 * 60_000;
export const doctorLatelyMs = 10 * 60_000;
export const doctorAgainMs = 5 * 60_000;

const skies: readonly (readonly [alt: number, top: string, bottom: string])[] = [
  [-18, "#050a1e", "#0b1430"],
  [-12, "#0a1230", "#1a2448"],
  [-6, "#1d2a55", "#6b4a5e"],
  [-1, "#34508a", "#e8804a"],
  [4, "#4a7fc4", "#f3b27a"],
  [12, "#4a90d9", "#a9d0ee"],
  [40, "#3b86d6", "#bfe0f5"],
];
const covered: Partial<Record<Sky, string>> = { cloudy: "cloudy", fog: "foggy", drizzle: "drizzle", rain: "raining", "heavy-rain": "heavy rain", showers: "showers", sleet: "sleet", hail: "hail", snow: "snowing", thunder: "thunder" };

export function said(text: string, most: number): string {
  const flat = text.replace(lineBreaks, " ").replace(unseenCharacters, "").replace(/\s+/g, " ").trim();
  return flat.length > most ? `${cutWhole(flat, most - 1).trimEnd()}…` : flat;
}

function partsOf(colour: string): number[] {
  return [1, 3, 5].map((from) => Number.parseInt(colour.slice(from, from + 2), 16));
}

function mixed(from: string, to: string, share: number): string {
  const end = partsOf(to);
  return `#${partsOf(from).map((part, at) => Math.round(part + (end[at] - part) * share).toString(16).padStart(2, "0")).join("")}`;
}

function greyer(colour: string, share: number): string {
  const [red, green, blue] = partsOf(colour);
  const grey = Math.round(red * 0.3 + green * 0.59 + blue * 0.11).toString(16).padStart(2, "0");
  return mixed(colour, `#${grey}${grey}${grey}`, share);
}

export function skyLook(sunAlt: number, weather: Sky = "unknown"): LiveSky {
  const alt = Math.min(Math.max(sunAlt, skies[0][0]), skies[skies.length - 1][0]);
  const upto = Math.max(1, skies.findIndex(([at]) => at >= alt));
  const [low, high] = [skies[upto - 1], skies[upto]];
  const share = (alt - low[0]) / (high[0] - low[0]);
  const cloud = covered[weather];
  const grey = cloud !== undefined ? 0.7 : weather === "partly" ? 0.25 : 0;
  const light = Math.min(Math.max((sunAlt + 8) / 18, 0), 1) * (cloud === undefined ? 1 : 0.75);
  const part = sunAlt < -12 ? "Night" : sunAlt < -0.833 ? "Twilight" : sunAlt < 8 ? "Low sun" : "Daylight";
  const over = cloud ?? (weather === "partly" ? "some cloud" : weather === "clear" ? "clear" : null);
  return { light: Math.round(light * 100) / 100, top: greyer(mixed(low[1], high[1], share), grey), bottom: greyer(mixed(low[2], high[2], share), grey), stars: sunAlt < -12 && cloud === undefined, words: over === null ? part : `${part}, ${over}` };
}

function fresh(at: number | null, now: number, most: number): boolean {
  return at !== null && Number.isFinite(at) && now - at <= most && at - now <= most;
}

export function tvState(tvs: readonly TvSeen[], now: number): LiveTv["state"] {
  const states = tvs.filter((tv) => tv.paired).map((tv) => (fresh(tv.onSeenAt === null ? null : Date.parse(tv.onSeenAt), now, tvSeenMs) ? tv.on : null));
  if (states.includes(true)) return "on";
  return states.length > 0 && states.every((on) => on === false) ? "off" : "unknown";
}

export function tvLook(sources: Pick<LiveSources, "tvs" | "projector" | "wall" | "playing">, now: number): LiveTv | null {
  const paired = (sources.tvs?.() ?? []).filter((tv) => tv.paired);
  const beside = sources.projector?.();
  const screens = paired.length === 0 && beside?.paired === true ? [beside] : paired;
  const wall = sources.wall?.();
  if (screens.length === 0 && wall === undefined) return null;
  const state = tvState(screens, now);
  if (wall === undefined || !fresh(wall.drawnAt, now, wallLatelyMs)) return { state, title: "", under: "" };
  const heard = sources.playing?.() ?? null;
  const song = heard !== null && fresh(heard.at, now, playingLatelyMs) && heard.value.playing ? heard.value.item : null;
  return { state, title: said(wall.title, mostLiveTitle), under: song === null ? "" : said([song.name, ...(song.by.length === 0 ? [] : [song.by.join(", ")])].join(" · "), mostLiveTitle) };
}

const serverStates = { ok: "good", warn: "warn", problem: "bad" } as const;

export async function serverLook(sources: Pick<LiveSources, "doctor" | "problems">, now: number): Promise<LiveServer | null> {
  const report = sources.doctor?.() ?? null;
  if (report !== null && fresh(Date.parse(report.checkedAt), now, doctorLatelyMs)) {
    const { note } = serverItem(report);
    return { state: serverStates[report.state], words: said(`${note.slice(0, 1).toUpperCase()}${note.slice(1)}`, mostLiveWords) };
  }
  if (sources.problems === undefined) return null;
  const problems = await sources.problems();
  if (problems.length === 0) return sources.doctor === undefined ? { state: "good", words: "No alerts" } : { state: "unknown", words: "No alerts, but not checked lately" };
  return { state: "warn", words: said(problems[0].message, mostLiveWords) };
}

const notLiveWords: Record<NotLiveKind, string> = { settings: "Waiting for its settings", "access code": "Access code refused", certificate: "Its certificate has changed", first: "Not trusted yet", "not the printer": "Something else answered", note: "Its certificate note can't be read", locked: "Locked down", unreachable: "Not answering", connecting: "Connecting" };

export function printerLook(facts: Facts): LivePrinter {
  const quiet = (state: LivePrinter["state"], words: string): LivePrinter => ({ state, percent: null, words });
  const why = notLive(facts);
  if (why !== null) return facts.power?.on === false ? quiet("off", "Off at its plug") : quiet("unknown", notLiveWords[why.kind]);
  const seen = facts.link?.printer ?? null;
  if (seen === null || seen.state === "unknown") return quiet("unknown", "Nothing heard yet");
  const { percent } = seen;
  if (toneOf(seen) === "red") return { state: "problem", percent: null, words: seen.state === "failed" ? "The print failed" : "Needs a look" };
  if (seen.state === "paused") return { state: "paused", percent, words: "Paused" };
  if (seen.state === "printing" || seen.state === "preparing") return { state: "printing", percent, words: said(`${wordOf(seen)}${seen.doneClock === null ? "" : `, done about ${seen.doneClock}`}`, mostLiveWords) };
  return quiet("idle", said(wordOf(seen), mostLiveWords));
}

export function createRoomLive(sources: LiveSources, options: { now?: () => number; log?: (facts: Record<string, string>, line: string) => void } = {}): RoomLiveReader {
  const now = options.now ?? Date.now;
  const failing = new Set<string>();
  const tried = async <Value>(source: string, look: () => Value | null | Promise<Value | null>): Promise<Value | null> => {
    try {
      const value = await look();
      failing.delete(source);
      return value;
    } catch {
      if (!failing.has(source)) options.log?.({ event: "source failed", source }, "something live in the 3D room couldn't be read, so it's left out until it can be");
      failing.add(source);
      return null;
    }
  };
  const skyNow = async (): Promise<LiveSky | null> => {
    const { sky } = sources;
    const weather = sources.weather === undefined ? null : await tried("weather", sources.weather);
    return sky === undefined ? null : tried("sky", () => skyLook(sky().sunAlt, weather ?? "unknown"));
  };
  return {
    async read({ guest, locked }) {
      const at = now();
      const shut = guest || locked;
      const { printer } = sources;
      const [sky, tv, server, printing] = await Promise.all([
        skyNow(),
        shut ? null : tried("tv", () => tvLook(sources, at)),
        shut ? null : tried("server", () => serverLook(sources, at)),
        shut || printer === undefined ? null : tried("printer", () => printerLook(printer())),
      ]);
      return { guest, at: new Date(at).toISOString(), sky, tv, server, printer: printing };
    },
  };
}

export function askedAgain<Value>(seen: { read: () => Promise<Value>; last: () => { value: Value; at: number } | null }, everyMs: number, now: () => number = Date.now): () => Value | null {
  let asking = false;
  return () => {
    const last = seen.last();
    if (!asking && (last === null || now() - last.at >= everyMs)) {
      asking = true;
      void seen.read().then(
        () => (asking = false),
        () => (asking = false),
      );
    }
    return last?.value ?? null;
  };
}

export function remembered<Value>(read: () => Promise<Value>, now: () => number = Date.now): { read: () => Promise<Value>; last: () => { value: Value; at: number } | null } {
  let last: { value: Value; at: number } | null = null;
  return {
    read: async () => {
      const value = await read();
      last = { value, at: now() };
      return value;
    },
    last: () => last,
  };
}
