import { askJson, isObject, SourceFailed, whyOf, type Ask } from "../network/ask.js";
import { tidyText } from "../network/network.js";
import { londonDay, londonMidnight } from "../google/calendar.js";
import { dayBefore } from "../events/feed.js";
import { historyKeptMs, longType, memoryHistory, memoryRecords, mostRecords, shortType } from "./history.js";
import type { BeszelSettings } from "./settings.js";
import { swapOf } from "./swap.js";
import { liveEveryMs, liveOldMs, liveReading, withLive, type LiveReading } from "./live.js";
import type { Beszel, BeszelContainer, BeszelHost, BeszelRead, ContainerHealth, MemoryHistory, Temperature } from "./types.js";

export type BeszelFacts = Record<string, number | string>;
export type BeszelOptions = { fetcher?: typeof fetch; now?: () => number; log?: (facts: BeszelFacts) => void; swap?: boolean; live?: boolean };

export const keptMs = 30_000;
export const beatMs = 60_000;
export const beatLateMs = 1_500;
export const askAgainMs = 2_000;
export const beatGivenUpMs = 15_000;
export const watchedMs = 20_000;
export const watchedOldMs = 2 * 60_000;
export const signInAgainMs = 60_000;
export const refusedWaitMs = 5 * 60_000;
export const staleAfterMs = 3 * 60_000;
export const mostContainers = 100;
export const mostTemperatures = 8;
export const mostSystems = 200;
export const containersPerPage = 1000;
export const mostStatusLength = 40;
export const mostImageLength = 80;
export const mostSensorLength = 40;
export const mostHostNameLength = 80;
export const mostAgentLength = 20;
export const signInPath = "/api/collections/users/auth-with-password";
export const systemIdPattern = /^[a-z0-9]{15}$/;
export const containerNamePattern = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
export const healthWords: readonly ContainerHealth[] = ["none", "starting", "healthy", "unhealthy"];

const tokenPattern = /^[\x21-\x7E]{1,4096}$/;
const hostStatuses = ["up", "down", "paused", "pending"] as const;

export const beszelWhys = {
  notReadOnly: "Beszel's user for the hub must be read-only",
  noSuchSystem: "Beszel doesn't share a system called that with the hub's user",
  noSystems: "Beszel shares no systems with the hub's user",
  manySystems: (count: number) => `Beszel shares ${count} systems: set BESZEL_SYSTEM`,
  agentDown: "Beszel can't reach its agent just now",
  paused: "Beszel's watching is paused",
  pending: "Beszel hasn't heard from its agent yet",
  oddStatus: "Beszel's system status wasn't what the hub expected",
  oddId: "Beszel's system id wasn't what the hub expected",
  signInRefused: (status: number) => `Beszel refused the sign-in (${status}): wrong login or password sign-in is off`,
  signInTooOften: "Beszel refused the sign-in (429) for asking too often",
  readRefused: (status: number) => `Beszel refused the hub's read (${status})`,
  readTooOften: "Beszel refused the read (429) for asking too often",
  replied: (status: number) => `Beszel replied ${status}`,
  oddSignIn: "Beszel's sign-in reply wasn't what the hub expected",
  oddSystems: "Beszel's system list wasn't what the hub expected",
  oddContainers: "Beszel's container list wasn't what the hub expected",
  slow: "Beszel didn't answer within 5 seconds",
  unreachable: "couldn't reach Beszel",
  tooBig: "Beszel's reply was too big",
  redirect: "Beszel answered with a redirect, which isn't followed",
  notJson: "Beszel's reply wasn't JSON",
  unknown: "couldn't read Beszel",
} as const;

export function signInRefused(status: number): string {
  if (status === 400 || status === 401 || status === 403) return beszelWhys.signInRefused(status);
  if (status === 429) return beszelWhys.signInTooOften;
  return beszelWhys.replied(status);
}

export function readRefused(status: number): string {
  if (status === 401 || status === 403) return beszelWhys.readRefused(status);
  if (status === 429) return beszelWhys.readTooOften;
  return beszelWhys.replied(status);
}

function refusal(error: unknown): boolean {
  return error instanceof SourceFailed && (error.status === 401 || error.status === 403);
}

function within(since: number | null, ms: number, at: number): boolean {
  return since !== null && at >= since && at - since < ms;
}

function itemsOf(body: unknown, why: string): unknown[] {
  if (!isObject(body) || !Array.isArray(body.items)) throw new SourceFailed(why);
  return body.items;
}

function share(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function celsiusOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= -50 && value <= 150 ? value : null;
}

export function dateOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const at = Date.parse(value.replace(" ", "T"));
  return Number.isNaN(at) || at <= 0 ? null : new Date(at).toISOString();
}

export function temperaturesOf(stats: unknown, at: number): Temperature[] {
  if (!isObject(stats) || !isObject(stats.stats) || !isObject(stats.stats.t)) return [];
  const created = dateOf(stats.created);
  if (created === null || at - Date.parse(created) > staleAfterMs) return [];
  const temperatures = Object.entries(stats.stats.t).slice(0, 200).flatMap(([name, value]): Temperature[] => {
    const sensor = tidyText(name.slice(0, 200), mostSensorLength);
    const celsius = celsiusOf(value);
    return sensor === "" || celsius === null ? [] : [{ sensor, celsius }];
  });
  return temperatures.sort((a, b) => b.celsius - a.celsius || (a.sensor < b.sensor ? -1 : a.sensor > b.sensor ? 1 : 0)).slice(0, mostTemperatures);
}

export function hostOf(record: Record<string, unknown>, stats: unknown, at: number): BeszelHost {
  const info = isObject(record.info) ? record.info : {};
  const status = hostStatuses.find((one) => one === record.status) ?? "other";
  const la = Array.isArray(info.la) ? info.la.slice(0, 3) : [];
  const load = la.length === 3 && la.every((one) => typeof one === "number" && Number.isFinite(one) && one >= 0) ? (la as [number, number, number]) : null;
  const temperatures = temperaturesOf(stats, at);
  const dashboard = celsiusOf(info.dt);
  const total = Array.isArray(info.pu) ? count(info.pu[0]) : null;
  const uptime = typeof info.u === "number" && Number.isFinite(info.u) && info.u >= 0 ? info.u : null;
  return {
    name: typeof record.name === "string" ? tidyText(record.name.slice(0, 400), mostHostNameLength) : "",
    status,
    cpu: share(info.cpu),
    memoryPct: share(info.mp),
    diskPct: share(info.dp),
    load,
    hottest: temperatures[0] ?? (dashboard === null ? null : { sensor: "dashboard", celsius: dashboard }),
    temperatures,
    uptimeSeconds: uptime,
    updates: total === null || !Array.isArray(info.pu) ? null : { total, security: info.pu.length > 1 ? count(info.pu[1]) : null },
    agent: typeof info.v === "string" ? tidyText(info.v.slice(0, 200), mostAgentLength) || null : null,
    seenAt: dateOf(record.updated),
  };
}

function healthOf(value: unknown): ContainerHealth | null {
  if (value === undefined || value === null) return "none";
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 3 ? healthWords[value] : null;
}

export function containersOf(body: unknown, systemId: string, at: number): { containers: BeszelContainer[]; dropped: number; stale: number } {
  const items = itemsOf(body, beszelWhys.oddContainers);
  let dropped = 0;
  let stale = 0;
  const containers: BeszelContainer[] = [];
  for (const item of items.slice(0, containersPerPage)) {
    const health = isObject(item) ? healthOf(item.health) : null;
    const updated = isObject(item) && typeof item.updated === "number" && Number.isFinite(item.updated) && item.updated > 0 ? item.updated : null;
    if (!isObject(item) || typeof item.name !== "string" || !containerNamePattern.test(item.name) || item.system !== systemId || health === null || updated === null || !Number.isFinite(new Date(updated).getTime())) {
      dropped++;
      continue;
    }
    if (at - updated > staleAfterMs) {
      stale++;
      continue;
    }
    const memory = typeof item.memory === "number" && Number.isFinite(item.memory) && item.memory >= 0 ? item.memory : null;
    containers.push({
      name: item.name,
      health,
      status: typeof item.status === "string" ? tidyText(item.status.slice(0, 400), mostStatusLength) : "",
      cpu: share(item.cpu),
      memoryMB: memory,
      image: typeof item.image === "string" ? tidyText(item.image.slice(0, 400), mostImageLength) : "",
      seenAt: new Date(updated).toISOString(),
    });
  }
  containers.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  dropped += Math.max(0, containers.length - mostContainers);
  return { containers: containers.slice(0, mostContainers), dropped, stale };
}

function failed(why: string, host: BeszelHost | null = null): BeszelRead {
  return { source: { state: "failed", why }, host, containers: [], dropped: 0, stale: 0 };
}

function whyForStatus(status: BeszelHost["status"]): string | null {
  if (status === "up") return null;
  if (status === "down") return beszelWhys.agentDown;
  if (status === "paused") return beszelWhys.paused;
  if (status === "pending") return beszelWhys.pending;
  return beszelWhys.oddStatus;
}

export function keptUntil(read: BeszelRead, readAt: number, at: number): number {
  const seen = read.source.state === "ok" && typeof read.host?.seenAt === "string" ? Date.parse(read.host.seenAt) : Number.NaN;
  if (Number.isNaN(seen) || seen > at) return readAt + keptMs;
  const due = seen + beatMs + beatLateMs;
  if (due > at) return Math.min(due, readAt + keptMs);
  return at - due < beatGivenUpMs ? Math.min(at + askAgainMs, readAt + keptMs) : readAt + keptMs;
}

export function createBeszel(settings: BeszelSettings, options: BeszelOptions = {}): Beszel {
  const now = options.now ?? Date.now;
  const ask: Ask = { fetcher: options.fetcher };
  let token: string | null = null;
  let triedAt: number | null = null;
  let held: string = beszelWhys.unknown;
  let refused: { at: number; why: string } | null = null;
  let kept: { at: number; until: number; read: Promise<BeszelRead> } | null = null;
  let last: { at: number; read: BeszelRead } | null = null;
  let watchedUntil = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lively: { at: number; reading: LiveReading } | null = null;
  let pulsing = false;
  let pulsedAt: number | null = null;
  let liveUntil = Number.NEGATIVE_INFINITY;
  let systemId: string | null = null;
  let keptHistory: { at: number; day: string; ms: number; read: Promise<MemoryHistory | null> } | null = null;

  const signIn = async (): Promise<string> => {
    triedAt = now();
    let body: unknown;
    try {
      body = await askJson(`${settings.url}${signInPath}`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ identity: settings.user, password: settings.password }),
      }, "Beszel", signInRefused, ask);
    } catch (error) {
      held = whyOf(error, "Beszel");
      if (error instanceof SourceFailed && (error.status === 400 || error.status === 401 || error.status === 403)) refused = { at: now(), why: held };
      throw error;
    }
    if (!isObject(body) || typeof body.token !== "string" || !tokenPattern.test(body.token) || !isObject(body.record)) {
      held = beszelWhys.oddSignIn;
      throw new SourceFailed(held);
    }
    if (body.record.role !== "readonly") {
      held = beszelWhys.notReadOnly;
      refused = { at: now(), why: held };
      throw new SourceFailed(held);
    }
    token = body.token;
    return body.token;
  };

  const tokenNow = async (): Promise<string> => {
    const at = now();
    if (refused !== null && within(refused.at, refusedWaitMs, at)) throw new SourceFailed(refused.why);
    if (token !== null) return token;
    if (within(triedAt, signInAgainMs, at)) throw new SourceFailed(held);
    return signIn();
  };

  const records = (name: string, query: Record<string, string>, value: string) => askJson(`${settings.url}/api/collections/${name}/records?${new URLSearchParams(query).toString()}`, { headers: { authorization: value, accept: "application/json" } }, "Beszel", readRefused, ask);

  const partsOf = (id: string, value: string): Promise<[unknown, unknown]> =>
    Promise.all([
      records("containers", { page: "1", perPage: String(containersPerPage), sort: "name", filter: `(system='${id}')`, fields: "id,system,name,image,status,health,cpu,memory,updated" }, value),
      records("system_stats", { page: "1", perPage: "1", sort: "-created", filter: `(system='${id}' && type='1m')`, fields: "stats,created" }, value).then((body) => (isObject(body) && Array.isArray(body.items) ? body.items[0] : null), (error: unknown) => {
        if (refusal(error)) throw error;
        return null;
      }),
    ]);

  const readWith = async (value: string): Promise<BeszelRead> => {
    const guessed = systemId;
    const early = guessed === null ? null : partsOf(guessed, value);
    early?.catch(() => undefined);
    const systems = itemsOf(await records("systems", { page: "1", perPage: String(mostSystems), sort: "name", fields: "id,name,status,info,updated" }, value), beszelWhys.oddSystems).flatMap((one) => (isObject(one) && typeof one.name === "string" ? [one] : []));
    if (systems.length === 0) throw new SourceFailed(beszelWhys.noSystems, 401);
    const system = settings.system === "" ? (systems.length === 1 ? systems[0] : undefined) : systems.find((one) => one.name === settings.system);
    if (system === undefined) throw new SourceFailed(settings.system !== "" ? beszelWhys.noSuchSystem : systems.length === 0 ? beszelWhys.noSystems : beszelWhys.manySystems(systems.length));
    if (typeof system.id !== "string" || !systemIdPattern.test(system.id)) throw new SourceFailed(beszelWhys.oddId);
    const id = system.id;
    systemId = id;
    const bare = hostOf(system, null, now());
    const notUp = whyForStatus(bare.status);
    if (notUp !== null) return failed(notUp, bare);
    const [containers, stats] = await (early !== null && guessed === id ? early : partsOf(id, value));
    const at = now();
    const host = hostOf(system, stats, at);
    return { source: { state: "ok", why: null }, host: options.swap === true ? { ...host, swap: swapOf(stats, at) } : host, ...containersOf(containers, id, at) };
  };

  const readHeld = async (value: string): Promise<BeszelRead> => {
    try {
      return await readWith(value);
    } catch (error) {
      if (refusal(error) && token === value) {
        token = null;
        held = whyOf(error, "Beszel");
      }
      throw error;
    }
  };

  const readAll = async (): Promise<BeszelRead> => {
    const value = await tokenNow();
    try {
      return await readHeld(value);
    } catch (error) {
      if (!refusal(error)) throw error;
    }
    try {
      return await readHeld(await tokenNow());
    } catch (error) {
      if (refusal(error)) refused = { at: now(), why: held };
      throw error;
    }
  };

  const fresh = async (): Promise<BeszelRead> => {
    const started = now();
    let read: BeszelRead;
    try {
      read = await readAll();
    } catch (error) {
      read = failed(whyOf(error, "Beszel"));
    }
    try {
      options.log?.({ containers: read.containers.length, dropped: read.dropped, stale: read.stale, ms: Math.max(0, now() - started), state: read.source.state });
    } catch {
      return read;
    }
    return read;
  };

  const read = (): Promise<BeszelRead> => {
    const at = now();
    if (kept !== null && at >= kept.at && at < kept.until) return kept.read;
    const one = { at, until: at + keptMs, read: fresh() };
    kept = one;
    void one.read.then((got) => {
      const done = now();
      one.until = keptUntil(got, at, done);
      if (kept === one) last = got.source.state === "ok" ? { at: done, read: got } : null;
    });
    return one.read;
  };

  const pulse = async (): Promise<void> => {
    if (pulsing) return;
    const started = now();
    pulsedAt = started;
    if (token === null || systemId === null) return;
    pulsing = true;
    try {
      const reading = await liveReading({ url: settings.url, token, systemId, fetcher: options.fetcher });
      if (reading !== null) lively = { at: started, reading };
    } finally {
      pulsing = false;
    }
  };

  const liveDue = (at: number): number => (options.live !== true || at >= liveUntil ? Number.POSITIVE_INFINITY : pulsedAt === null || at < pulsedAt ? at : pulsedAt + liveEveryMs);

  const plan = (): void => {
    const at = now();
    if (timer !== null || kept === null || at >= watchedUntil) return;
    timer = setTimeout(() => {
      timer = null;
      const fired = now();
      if (fired >= watchedUntil) return;
      const both: Promise<unknown>[] = [];
      if (kept === null || fired >= kept.until || fired < kept.at) both.push(read());
      if (fired >= liveDue(fired)) both.push(pulse());
      void Promise.allSettled(both).then(plan);
    }, Math.max(askAgainMs / 8, Math.min(kept.until, liveDue(at)) - at));
    timer.unref?.();
  };

  const lit = (read: BeszelRead, at: number): BeszelRead => {
    if (lively === null || at < lively.at || at - lively.at >= liveOldMs) return read;
    const seen = typeof read.host?.seenAt === "string" ? Date.parse(read.host.seenAt) : Number.NaN;
    if (Number.isNaN(seen) || seen < lively.at) return withLive(read, lively.reading, lively.at);
    const since = lively.at;
    const running = new Set(lively.reading.containers.map((one) => one.name));
    const containers = read.containers.filter((one) => running.has(one.name) || Date.parse(one.seenAt) >= since);
    return containers.length === read.containers.length ? read : { ...read, containers };
  };

  const watch = async (how: { live?: boolean; forMs?: number } = {}): Promise<BeszelRead> => {
    const at = now();
    watchedUntil = Math.max(watchedUntil, at + (how.forMs ?? watchedMs));
    if (how.live === true) liveUntil = at + watchedMs;
    const due = kept === null || at < kept.at || at >= kept.until;
    const got = read();
    void got.then(plan, plan);
    return lit(due && last !== null && at >= last.at && at - last.at < watchedOldMs ? last.read : await got, at);
  };

  const historyOf = async (at: number): Promise<MemoryHistory | null> => {
    if ((await read()).source.state !== "ok" || systemId === null) return null;
    const id = systemId;
    const value = await tokenNow();
    const today = londonDay(new Date(at));
    const [yesterday, midnight] = [londonMidnight(dayBefore(today)).getTime(), londonMidnight(today).getTime()];
    const of = (type: string, from: number) =>
      records("system_stats", { page: "1", perPage: String(mostRecords), sort: "-created", filter: `(system='${id}' && type='${type}' && created>='${new Date(from).toISOString().replace("T", " ")}')`, fields: "stats,created" }, value).then(memoryRecords);
    const [long, short] = await Promise.all([of(longType, yesterday), of(shortType, midnight)]);
    return long === null || short === null ? null : memoryHistory(long, short, yesterday, midnight, at);
  };

  return {
    read,
    watch,
    memoryHistory() {
      const at = now();
      const day = londonDay(new Date(at));
      if (keptHistory !== null && keptHistory.day === day && at - keptHistory.at < keptHistory.ms && at >= keptHistory.at) return keptHistory.read;
      const one = { at, day, ms: historyKeptMs, read: historyOf(at).catch(() => null) };
      keptHistory = one;
      void one.read.then((found) => {
        if (found === null) one.ms = signInAgainMs;
      });
      return one.read;
    },
  };
}
