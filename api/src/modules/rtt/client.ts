import { clearOfRepeatedHour, londonClockOf, londonLocalText } from "./clock.js";
import { createBudget, defaultRetryMs, retryMsOf, type Budget, type BudgetView, type Spare } from "./limits.js";
import type { RttSettings } from "./settings.js";
import type { RttAccess, RttLineUp, RttLineUpService, RttService, RttStop } from "./shapes-from-spec.js";
import { readAccess, readLineUp, readService, readStops, RttShapeError } from "./validate.js";

export const rttBase = "https://data.rtt.io";
export const rttVersion = "2026-07-25";
export const rttCredit = "Train times from Realtime Trains (realtimetrains.co.uk)";
export const rttStandInCredit = "Made-up trains from the hub's stand-in for Realtime Trains";
export const rttMs = 8_000;
export const mostBodyBytes = 2 * 1024 * 1024;
export const mostStopsBytes = 8 * 1024 * 1024;
export const lineUpKeptMs = 60_000;
export const liveKeptMs = 60_000;
export const quietKeptMs = 10 * 60_000;
export const failureKeptMs = 20_000;
export const stopsKeptMs = 24 * 3_600_000;
export const stopsFailureKeptMs = 30 * 60_000;
export const liveBeforeMs = 2 * 3_600_000;
export const liveAfterMs = 30 * 60_000;
export const accessSpareMs = 5 * 60_000;
export const mostKept = 200;

export const rttCalls = ["lineup", "service", "stops", "token"] as const;
export type RttCallName = (typeof rttCalls)[number];
export const rttProblems = ["not-found", "refused", "limited", "unreachable", "shape", "failed"] as const;
export type RttProblem = (typeof rttProblems)[number];

export class RttError extends Error {
  constructor(
    readonly problem: RttProblem,
    message: string,
    readonly reserve = false,
  ) {
    super(message);
  }
}

export type RttFacts = { call: RttCallName; outcome: "ok" | "none" | RttProblem; status: number; ms: number; bytes: number; minuteLeft: number | null; hourLeft: number | null; dayLeft: number | null; standIn: boolean };
export type RttLog = (facts: RttFacts) => void;
export type RttClient = {
  standIn: boolean;
  credit: string;
  lineUp(code: string, fromMs: number, toMs: number): Promise<RttLineUp>;
  service(identity: string, date: string): Promise<RttService>;
  stops(): Promise<RttStop[]>;
  budget(): BudgetView;
  reserving?(spare: Spare): RttClient;
  reserve?(): number;
  addReserve?(extra: () => number): void;
};
export type RttClientOptions = { fetcher?: typeof fetch; now?: () => number; log?: RttLog; budget?: Budget };

type Kept<Value> = { until: number; answer: Promise<Value> };

export function reserved(client: RttClient, spare: Spare): RttClient {
  return client.reserving?.(spare) ?? client;
}

export function rttUrl(path: string, query: Record<string, string>): string {
  const params = new URLSearchParams(query);
  const text = params.toString();
  return `${rttBase}${path}${text === "" ? "" : `?${text}`}`;
}

export async function readCapped(response: Response, most: number): Promise<string> {
  const stated = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(stated) && stated > most) {
    await response.body?.cancel();
    throw new RttError("failed", `Realtime Trains' reply was over ${Math.round(most / 1024 / 1024)} MB, so the hub didn't read it`);
  }
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > most) {
      await reader.cancel();
      throw new RttError("failed", `Realtime Trains' reply was over ${Math.round(most / 1024 / 1024)} MB, so the hub didn't read it`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function keptMsFor(service: RttService, now: number): number {
  const times = service.calls.flatMap((call) => [call.arrival?.booked, call.departure?.booked, call.arrival?.forecast, call.departure?.forecast]).filter((one): one is number => typeof one === "number");
  if (times.length === 0) return liveKeptMs;
  const first = Math.min(...times);
  const last = Math.max(...times);
  return now >= first - liveBeforeMs && now <= last + liveAfterMs ? liveKeptMs : quietKeptMs;
}

function timesHere({ here }: RttLineUpService): number[] {
  return [here.arrival, here.departure, here.pass].flatMap((times) => [times?.booked, times?.actual, times?.forecast, times?.estimate]).filter((one) => typeof one === "number");
}

function keep<Value>(store: Map<string, Kept<Value>>, key: string, at: number, ask: () => Promise<{ value: Value; keptMs: number }>): Promise<Value> {
  const held = store.get(key);
  if (held !== undefined && at < held.until) return held.answer;
  for (const [old, one] of store) if (one.until <= at) store.delete(old);
  while (store.size >= mostKept) store.delete(store.keys().next().value as string);
  const slot: Kept<Value> = { until: Number.POSITIVE_INFINITY, answer: Promise.resolve(undefined as Value) };
  slot.answer = ask().then(
    (got) => {
      slot.until = at + got.keptMs;
      return got.value;
    },
    (error: unknown) => {
      slot.until = error instanceof RttError && error.reserve ? at : at + failureKeptMs;
      throw error;
    },
  );
  slot.answer.catch(() => {});
  store.set(key, slot);
  return slot.answer;
}

export function createRttClient(settings: RttSettings, options: RttClientOptions = {}): RttClient {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now;
  const budget = options.budget ?? createBudget(now);
  const lineUps = new Map<string, Kept<RttLineUp>>();
  const services = new Map<string, Kept<RttService>>();
  let stopsKept: Kept<RttStop[]> | null = null;
  let access: RttAccess | null = null;
  let accessAsk: Promise<string> | null = null;

  const note = (call: RttCallName, outcome: RttFacts["outcome"], status: number, started: number, bytes: number) => {
    const left = budget.view();
    options.log?.({ call, outcome, status, ms: Math.max(0, now() - started), bytes, minuteLeft: left.told.minute ?? left.left.minute, hourLeft: left.told.hour ?? left.left.hour, dayLeft: left.told.day ?? left.left.day, standIn: settings.standIn });
  };

  const ask = async (call: RttCallName, path: string, query: Record<string, string>, most: number, bearer: () => Promise<string>, spare: Spare = 0): Promise<{ body: unknown; status: number }> => {
    const token = await bearer();
    const taken = budget.take(spare);
    if (!taken.ok) {
      note(call, "limited", 0, now(), 0);
      if (taken.span === "reserve") throw new RttError("limited", `the hour's last ${spare === "page" ? budget.reserve() : spare} reads are kept for watched trains, until ${londonClockOf(taken.until)}`, true);
      throw new RttError("limited", taken.span === "rtt" ? `Realtime Trains asked the hub to wait, so it asks again after ${londonClockOf(taken.until)}` : `the hub's own limit of Realtime Trains reads per ${taken.span} is used up until ${londonClockOf(taken.until)}`);
    }
    const started = now();
    let response: Response;
    try {
      response = await fetcher(rttUrl(path, query), { headers: { accept: "application/json", authorization: `Bearer ${token}`, version: rttVersion }, redirect: "error", signal: AbortSignal.timeout(rttMs) });
    } catch (error) {
      note(call, "unreachable", 0, started, 0);
      const redirected = error instanceof Error && error.cause instanceof Error && error.cause.message.includes("redirect");
      throw new RttError("unreachable", redirected ? "Realtime Trains' address redirected somewhere else, so the hub didn't follow it" : `Realtime Trains couldn't be reached (${error instanceof Error && error.name === "TimeoutError" ? `no answer within ${rttMs / 1000} seconds` : "no connection"})`);
    }
    budget.noteHeaders(response.headers);
    if (response.status === 204) {
      await response.body?.cancel();
      note(call, "none", 204, started, 0);
      return { body: null, status: 204 };
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 429) {
        const until = now() + (retryMsOf(response.headers.get("retry-after"), now()) ?? defaultRetryMs);
        budget.hold(until);
        note(call, "limited", 429, started, 0);
        throw new RttError("limited", `Realtime Trains said the hub asked too often (429), so it asks again after ${londonClockOf(until)}`);
      }
      if (response.status === 404) {
        note(call, "not-found", 404, started, 0);
        throw new RttError("not-found", "Realtime Trains doesn't know that train (404)");
      }
      if (response.status === 401 || response.status === 403) {
        if (settings.tokenKind === "refresh") access = null;
        note(call, "refused", response.status, started, 0);
        throw new RttError("refused", `Realtime Trains refused the hub's token (${response.status}), so check RTT_TOKEN and RTT_TOKEN_KIND`);
      }
      note(call, "failed", response.status, started, 0);
      throw new RttError("failed", response.status === 400 ? "Realtime Trains said the question was invalid (400)" : `Realtime Trains replied ${response.status}`);
    }
    let text: string;
    try {
      text = await readCapped(response, most);
    } catch (error) {
      note(call, "failed", response.status, started, 0);
      if (error instanceof RttError) throw error;
      throw new RttError("unreachable", "Realtime Trains stopped answering part-way through its reply");
    }
    let body: unknown;
    try {
      body = text === "" ? null : JSON.parse(text);
    } catch {
      note(call, "shape", response.status, started, Buffer.byteLength(text));
      throw new RttError("shape", "Realtime Trains' reply wasn't JSON");
    }
    note(call, "ok", response.status, started, Buffer.byteLength(text));
    return { body, status: response.status };
  };

  const shaped = <Value>(call: RttCallName, read: () => Value): Value => {
    try {
      return read();
    } catch (error) {
      if (error instanceof RttShapeError) {
        note(call, "shape", 200, now(), 0);
        throw new RttError("shape", error.message);
      }
      throw error;
    }
  };

  const bearer = async (): Promise<string> => {
    if (settings.standIn) return "stand-in";
    if (settings.tokenKind === "access") return settings.token;
    if (access !== null && now() < access.validUntil - accessSpareMs) return access.token;
    if (accessAsk !== null) return accessAsk;
    accessAsk = (async () => {
      const got = await ask("token", "/api/get_access_token", {}, mostBodyBytes, async () => settings.token);
      access = shaped("token", () => readAccess(got.body, now()));
      return access.token;
    })();
    try {
      return await accessAsk;
    } finally {
      accessAsk = null;
    }
  };

  const make = (spare: Spare): RttClient => ({
    standIn: settings.standIn,
    credit: settings.standIn ? rttStandInCredit : rttCredit,
    lineUp(code, fromMs, toMs) {
      const from = clearOfRepeatedHour(fromMs, -3_600_000);
      const to = clearOfRepeatedHour(toMs, 3_600_000);
      const query = { code, timeFrom: londonLocalText(from), timeTo: londonLocalText(to) };
      const answer = keep(lineUps, `${code}|${query.timeFrom}|${query.timeTo}`, now(), async () => {
        const got = await ask("lineup", "/gb-nr/location", query, mostBodyBytes, bearer, spare);
        return { value: shaped("lineup", () => readLineUp(got.body)), keptMs: lineUpKeptMs };
      });
      return from === fromMs && to === toMs ? answer : answer.then((got) => ({ ...got, services: got.services.filter((one) => timesHere(one).some((at) => at >= fromMs && at <= toMs)) }));
    },
    service(identity, date) {
      return keep(services, `${identity}|${date}`, now(), async () => {
        const got = await ask("service", "/gb-nr/service", { identity, departureDate: date }, mostBodyBytes, bearer, spare);
        if (got.status === 204) throw new RttError("not-found", "Realtime Trains doesn't know that train (no reply)");
        const value = shaped("service", () => readService(got.body));
        return { value, keptMs: keptMsFor(value, now()) };
      });
    },
    stops() {
      const at = now();
      if (stopsKept !== null && at < stopsKept.until) return stopsKept.answer;
      const slot: Kept<RttStop[]> = { until: Number.POSITIVE_INFINITY, answer: Promise.resolve([]) };
      slot.answer = (async () => {
        const got = await ask("stops", "/data/stops", {}, mostStopsBytes, bearer, spare);
        return shaped("stops", () => readStops(got.body));
      })().then(
        (stops) => {
          slot.until = at + stopsKeptMs;
          return stops;
        },
        (error: unknown) => {
          slot.until = error instanceof RttError && error.reserve ? at : at + (error instanceof RttError && error.problem === "limited" ? failureKeptMs : stopsFailureKeptMs);
          throw error;
        },
      );
      slot.answer.catch(() => {});
      stopsKept = slot;
      return slot.answer;
    },
    budget: () => budget.view(),
    reserving: (more) => make(more),
    reserve: () => budget.reserve(),
    addReserve: (extra) => budget.addReserve(extra),
  });
  return make(0);
}
