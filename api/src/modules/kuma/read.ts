import { askJson, isObject, SourceFailed, whyOf, type Ask } from "../network/ask.js";
import { tidyText } from "../network/network.js";
import { kumaSlug, type KumaSettings } from "./settings.js";
import type { Kuma, KumaMonitor, KumaRead, MonitorState } from "./types.js";

export type KumaFacts = Record<string, number | string>;
export type KumaOptions = { fetcher?: typeof fetch; now?: () => number; log?: (facts: KumaFacts) => void };

export const keptMs = 60_000;
export const mostMonitors = 200;
export const mostGroups = 200;
export const mostNameLength = 60;
export const mostGroupLength = 40;
export const mostTypeLength = 20;
export const mostTitleLength = 60;
export const mostIncidentLength = 80;
export const mostPingMs = 600_000;
export const staleBeatMs = 2 * 60 * 60 * 1000;
export const statusWords: readonly MonitorState[] = ["down", "up", "pending", "maintenance"];

export const kumaWhys = {
  badSlug: "KUMA_STATUS_PAGE isn't a status page's slug",
  noSuchPage: "Kuma has no status page called that: check KUMA_STATUS_PAGE",
  busy: "Kuma's database was busy (503)",
  replied: (status: number) => `Kuma replied ${status}`,
  oddPage: "Kuma's status page wasn't what the hub expected",
  oddHeartbeats: "Kuma's heartbeats weren't what the hub expected",
  slow: "Kuma didn't answer within 5 seconds",
  unreachable: "couldn't reach Kuma",
  tooBig: "Kuma's reply was too big",
  redirect: "Kuma answered with a redirect, which isn't followed",
  notJson: "Kuma's reply wasn't JSON",
  unknown: "couldn't read Kuma",
} as const;

export function kumaRefused(status: number): string {
  if (status === 404) return kumaWhys.noSuchPage;
  if (status === 503) return kumaWhys.busy;
  return kumaWhys.replied(status);
}

const kumaTime = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?$/;
const isoTime = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})?$/;

export function heartbeatTime(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const parts = kumaTime.exec(value) ?? isoTime.exec(value);
  if (parts === null) return null;
  const [year, month, day, hour, minute, second] = parts.slice(1, 7).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate() || hour > 23 || minute > 59 || second > 59) return null;
  const zone = parts[8] ?? "Z";
  const at = Date.parse(`${parts.slice(1, 4).join("-")}T${parts.slice(4, 7).join(":")}${parts[7] ?? ""}${zone}`);
  return Number.isNaN(at) || at <= 0 ? null : new Date(at).toISOString();
}

export function uptimeOf(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < -1e-6 || value > 1 + 1e-6) return null;
  return Math.min(1, Math.max(0, value));
}

function pingOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= mostPingMs ? value : null;
}

type Beat = { state: MonitorState; pingMs: number | null; seenAt: string | null };

export function newestBeat(list: unknown): Beat | null {
  if (!Array.isArray(list)) return null;
  let best: Beat | null = null;
  let bestAt: number | null = null;
  for (const one of list.slice(-1000)) {
    if (!isObject(one) || typeof one.status !== "number" || !Number.isInteger(one.status) || one.status < 0 || one.status > 3) continue;
    const seenAt = heartbeatTime(one.time);
    const at = seenAt === null ? null : Date.parse(seenAt);
    const newer = best === null || (at !== null && (bestAt === null || at >= bestAt)) || (at === null && bestAt === null);
    if (!newer) continue;
    best = { state: statusWords[one.status], pingMs: pingOf(one.ping), seenAt };
    bestAt = at;
  }
  return best;
}

type Listed = { id: number; name: string; group: string; type: string };

export function monitorsOf(page: unknown): { listed: Listed[]; dropped: number; title: string | null; incident: string | null } {
  if (!isObject(page) || !isObject(page.config) || !Array.isArray(page.publicGroupList)) throw new SourceFailed(kumaWhys.oddPage);
  let dropped = 0;
  const seen = new Set<number>();
  const listed: Listed[] = [];
  for (const group of page.publicGroupList.slice(0, mostGroups)) {
    if (!isObject(group) || !Array.isArray(group.monitorList)) {
      dropped++;
      continue;
    }
    const groupName = typeof group.name === "string" ? tidyText(group.name.slice(0, 400), mostGroupLength) : "";
    for (const monitor of group.monitorList.slice(0, 1000)) {
      const name = isObject(monitor) && typeof monitor.name === "string" ? tidyText(monitor.name.slice(0, 400), mostNameLength) : "";
      if (!isObject(monitor) || typeof monitor.id !== "number" || !Number.isSafeInteger(monitor.id) || monitor.id <= 0 || name === "") {
        dropped++;
        continue;
      }
      if (seen.has(monitor.id)) continue;
      seen.add(monitor.id);
      listed.push({ id: monitor.id, name, group: groupName, type: typeof monitor.type === "string" ? tidyText(monitor.type.slice(0, 200), mostTypeLength) : "" });
    }
  }
  dropped += Math.max(0, listed.length - mostMonitors);
  const incidents = Array.isArray(page.incidents) ? page.incidents : [];
  const pinned = incidents.slice(0, 100).find((one) => isObject(one) && one.pin === true && typeof one.title === "string" && tidyText(one.title.slice(0, 400), mostIncidentLength) !== "");
  return {
    listed: listed.slice(0, mostMonitors),
    dropped,
    title: typeof page.config.title === "string" ? tidyText(page.config.title.slice(0, 400), mostTitleLength) || null : null,
    incident: isObject(pinned) && typeof pinned.title === "string" ? tidyText(pinned.title.slice(0, 400), mostIncidentLength) : null,
  };
}

export function freshBeat(beat: Beat | null, now: number): Beat | null {
  if (beat === null || beat.seenAt === null) return null;
  const at = Date.parse(beat.seenAt);
  return Number.isNaN(at) || now - at > staleBeatMs ? null : beat;
}

export function joined(page: unknown, beats: unknown, now: number = Date.now()): KumaRead {
  const { listed, dropped, title, incident } = monitorsOf(page);
  if (!isObject(beats) || !isObject(beats.heartbeatList)) throw new SourceFailed(kumaWhys.oddHeartbeats);
  const lists = beats.heartbeatList;
  const uptimes = isObject(beats.uptimeList) ? beats.uptimeList : {};
  const counts: Record<MonitorState, number> = { up: 0, down: 0, pending: 0, maintenance: 0, unknown: 0 };
  const monitors = listed.map((one): KumaMonitor => {
    const newest = Object.hasOwn(lists, String(one.id)) ? newestBeat(lists[String(one.id)]) : null;
    const beat = freshBeat(newest, now);
    const key = `${one.id}_24`;
    const monitor: KumaMonitor = { ...one, state: beat?.state ?? "unknown", pingMs: beat?.pingMs ?? null, uptime24: Object.hasOwn(uptimes, key) ? uptimeOf(uptimes[key]) : null, seenAt: newest?.seenAt ?? null };
    counts[monitor.state]++;
    return monitor;
  });
  return { source: { state: "ok", why: null }, title, monitors, ...counts, incident, dropped };
}

function failed(why: string): KumaRead {
  return { source: { state: "failed", why }, title: null, monitors: [], up: 0, down: 0, pending: 0, maintenance: 0, unknown: 0, incident: null, dropped: 0 };
}

export function createKuma(settings: KumaSettings, options: KumaOptions = {}): Kuma {
  const now = options.now ?? Date.now;
  const ask: Ask = { fetcher: options.fetcher };
  let kept: { at: number; read: Promise<KumaRead> } | null = null;

  const get = (path: string) => askJson(`${settings.url}${path}`, { headers: { accept: "application/json" } }, "Kuma", kumaRefused, ask);

  const readAll = async (): Promise<KumaRead> => {
    const slug = kumaSlug(settings.slug);
    if (slug === null) throw new SourceFailed(kumaWhys.badSlug);
    const [page, beats] = await Promise.all([get(`/api/status-page/${slug}`), get(`/api/status-page/heartbeat/${slug}`)]);
    return joined(page, beats, now());
  };

  const fresh = async (): Promise<KumaRead> => {
    const started = now();
    let read: KumaRead;
    try {
      read = await readAll();
    } catch (error) {
      read = failed(whyOf(error, "Kuma"));
    }
    try {
      options.log?.({ monitors: read.monitors.length, down: read.down, dropped: read.dropped, ms: Math.max(0, now() - started), state: read.source.state });
    } catch {
      return read;
    }
    return read;
  };

  return {
    read: () => {
      const at = now();
      if (kept === null || at - kept.at >= keptMs || at < kept.at) kept = { at, read: fresh() };
      return kept.read;
    },
  };
}
