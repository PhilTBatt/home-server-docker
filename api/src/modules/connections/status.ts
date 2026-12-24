import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { connectionList, type Connection } from "./list.js";

export const failWhys = {
  refused: "the key or sign-in was refused",
  limited: "it said the hub asked too often",
  broken: "the service had a problem at its end",
  odd: "it gave an answer the hub didn't expect",
  slow: "it didn't answer in time",
  unreachable: "it couldn't be reached",
  failed: "the call failed",
} as const;
export type FailWhy = keyof typeof failWhys;
export type Outcome = { ok: true; status: number | null } | { ok: false; why: FailWhy; status: number | null };

export type Kept = { calls: number; ok: number; failed: number; lastOkAt: number | null; lastFailedAt: number | null; last: "ok" | "failed" | null; why: FailWhy | null; status: number | null; stamps: number[] };

export type AnswerTime = { at: number; ms: number };

export type ConnectionStatus = {
  list: readonly Connection[];
  startedAt: number;
  seen(host: string): string | null;
  answered(id: string, outcome: Outcome, ms?: number): void;
  times(id: string): readonly AnswerTime[];
  note(id: string, outcome: Outcome): void;
  kept(id: string): Readonly<Kept> | null;
  used(id: string, now: number): number;
  unlisted(): number;
};

export const hourMs = 3_600_000;
export const dayMs = 24 * hourMs;
export const stampsMost = 2;
export const timesMost = 20;

const unreachableCodes = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"]);
const privateHost = /^(?:localhost|\d{1,3}(?:\.\d{1,3}){3}|\[[0-9a-f:.]*\])$/i;
const homeEndings = [".home", ".local", ".lan", ".internal", ".arpa", ".ts.net"];

export function hostMatches(host: string, listed: string): boolean {
  return host === listed || host.endsWith(`.${listed}`);
}

export function isOutside(host: string): boolean {
  return host.includes(".") && !privateHost.test(host) && !homeEndings.some((ending) => host.endsWith(ending));
}

export function hostOf(origin: unknown): string | null {
  if (typeof origin !== "string" && !(origin instanceof URL)) return null;
  try {
    return new URL(String(origin)).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function statusOutcome(status: number): Outcome {
  if (status >= 200 && status < 300) return { ok: true, status };
  if (status === 401 || status === 403) return { ok: false, why: "refused", status };
  if (status === 429) return { ok: false, why: "limited", status };
  if (status >= 500 && status < 600) return { ok: false, why: "broken", status };
  return { ok: false, why: "odd", status };
}

export function errorOutcome(error: unknown): Outcome | null {
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError") return null;
  if (name === "TimeoutError") return { ok: false, why: "slow", status: null };
  const code = typeof error === "object" && error !== null && typeof (error as { code?: unknown }).code === "string" ? (error as { code: string }).code : "";
  if (code === "UND_ERR_HEADERS_TIMEOUT") return { ok: false, why: "slow", status: null };
  return { ok: false, why: unreachableCodes.has(code) ? "unreachable" : "failed", status: null };
}

function windowOf(connection: Connection): number | null {
  if (connection.limit === undefined) return null;
  return connection.limit.per === "hour" ? hourMs : dayMs;
}

export function createConnectionStatus(options: { list?: readonly Connection[]; now?: () => number } = {}): ConnectionStatus {
  const list = options.list ?? connectionList;
  const now = options.now ?? Date.now;
  const kept = new Map<string, Kept>(list.map((one) => [one.id, { calls: 0, ok: 0, failed: 0, lastOkAt: null, lastFailedAt: null, last: null, why: null, status: null, stamps: [] }]));
  const answerTimes = new Map<string, AnswerTime[]>(list.map((one) => [one.id, []]));
  let others = 0;

  const prune = (connection: Connection, one: Kept, at: number) => {
    const window = windowOf(connection);
    if (window === null || connection.limit === undefined) return;
    const most = connection.limit.most * stampsMost;
    while (one.stamps.length > 0 && (one.stamps[0] <= at - window || one.stamps.length > most)) one.stamps.shift();
  };

  const called = (connection: Connection) => {
    const one = kept.get(connection.id);
    if (one === undefined) return;
    const at = now();
    one.calls += 1;
    if (connection.limit !== undefined) one.stamps.push(at);
    prune(connection, one, at);
  };

  const answered = (id: string, outcome: Outcome, ms?: number) => {
    const one = kept.get(id);
    if (one === undefined) return;
    const at = now();
    const times = answerTimes.get(id);
    if (times !== undefined && outcome.status !== null && ms !== undefined && Number.isFinite(ms) && ms >= 0) {
      times.push({ at, ms: Math.round(ms) });
      if (times.length > timesMost) times.shift();
    }
    if (outcome.ok) {
      one.ok += 1;
      one.lastOkAt = at;
      one.last = "ok";
    } else {
      one.failed += 1;
      one.lastFailedAt = at;
      one.last = "failed";
      one.why = outcome.why;
    }
    one.status = outcome.status;
  };

  return {
    list,
    startedAt: now(),
    seen(host) {
      const connection = list.find((one) => one.hosts.some((listed) => hostMatches(host, listed)));
      if (connection === undefined) {
        if (isOutside(host)) others += 1;
        return null;
      }
      called(connection);
      return connection.id;
    },
    answered,
    note(id, outcome) {
      const connection = list.find((one) => one.id === id);
      if (connection === undefined) return;
      called(connection);
      answered(id, outcome);
    },
    times: (id) => [...(answerTimes.get(id) ?? [])],
    kept(id) {
      return kept.get(id) ?? null;
    },
    used(id, at) {
      const connection = list.find((one) => one.id === id);
      const one = kept.get(id);
      const window = connection === undefined ? null : windowOf(connection);
      if (one === undefined || window === null) return 0;
      return one.stamps.filter((stamp) => stamp > at - window).length;
    },
    unlisted() {
      return others;
    },
  };
}

export const fetchChannels = { create: "undici:request:create", headers: "undici:request:headers", error: "undici:request:error" } as const;

type RequestMessage = { request?: { origin?: unknown } };

export function watchFetches(status: ConnectionStatus, tick: () => number = () => performance.now()): () => void {
  const asking = new WeakMap<object, { id: string; from: number }>();
  const created = (message: unknown) => {
    const request = (message as RequestMessage | null)?.request;
    if (typeof request !== "object" || request === null) return;
    const host = hostOf(request.origin);
    if (host === null) return;
    const id = status.seen(host);
    if (id !== null) asking.set(request, { id, from: tick() });
  };
  const headers = (message: unknown) => {
    const request = (message as RequestMessage | null)?.request;
    const code = (message as { response?: { statusCode?: unknown } } | null)?.response?.statusCode;
    if (typeof request !== "object" || request === null) return;
    const asked = asking.get(request);
    if (asked === undefined) return;
    asking.delete(request);
    status.answered(asked.id, typeof code === "number" ? statusOutcome(code) : { ok: false, why: "odd", status: null }, tick() - asked.from);
  };
  const failed = (message: unknown) => {
    const request = (message as RequestMessage | null)?.request;
    if (typeof request !== "object" || request === null) return;
    const asked = asking.get(request);
    if (asked === undefined) return;
    asking.delete(request);
    const outcome = errorOutcome((message as { error?: unknown }).error);
    if (outcome !== null) status.answered(asked.id, outcome);
  };
  subscribe(fetchChannels.create, created);
  subscribe(fetchChannels.headers, headers);
  subscribe(fetchChannels.error, failed);
  return () => {
    unsubscribe(fetchChannels.create, created);
    unsubscribe(fetchChannels.headers, headers);
    unsubscribe(fetchChannels.error, failed);
  };
}
