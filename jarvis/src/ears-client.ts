import type { EarsMode } from "./config.js";
import type { Marked, WakeNumbers, WakeWhy } from "./wake-why.js";
export const earsUrl = "http://ears:8090";
export const earsQuickMs = 4_000;
export const earsStopMs = 70_000;

export type Ender = "loudness" | "silero";

export type EarsVoice = { who: string | null; owner: boolean; score: number | null };
export type Unscored = "too short" | "no speech" | "unchecked";
export type EarsLast = { seconds: number; reason: string; text: string | null; textProblem: string | null; ender?: Ender; pauseMs?: number; voice?: EarsVoice; unscored?: Unscored };
export type EarsCurrent = { id: number; by: "push" | "wake" | "follow" | "button"; claimed: boolean };
export type EarsAsking = { id: number; n: number; text: string };
export type EarsWake = { on: boolean; listening: boolean; held: boolean; problem: string | null; late?: { count: number; behindMs: number | null }; noise?: number; interrupt?: "wake" | "speech"; slow?: string };
export type EarsAnswer = { status: number; state: string | null; reason: string | null; error: string | null; seconds: number | null; last: EarsLast | null; id?: number | null; version?: number | null; run?: string | null; lastId?: number | null; current?: EarsCurrent | null; wake?: EarsWake | null; asking?: EarsAsking | null; early?: EarsAsking | null };
export type EarsCall = (method: "GET" | "POST", path: string, ms: number, signal?: AbortSignal) => Promise<EarsAnswer>;

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function tidy(value: string): string {
  const flat = value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/ {2,}/g, " ").trim();
  return flat.length > 200 ? `${flat.slice(0, 199)}…` : flat;
}

function lastOf(value: unknown): EarsLast | null {
  if (typeof value !== "object" || value === null) return null;
  const last = value as Record<string, unknown>;
  if (typeof last.seconds !== "number" || !Number.isFinite(last.seconds) || last.seconds < 0 || typeof last.reason !== "string") return null;
  if (last.text !== null && typeof last.text !== "string") return null;
  if (last.textProblem !== null && typeof last.textProblem !== "string") return null;
  const voice = voiceOf(last.voice);
  return { seconds: last.seconds, reason: tidy(last.reason), text: last.text, textProblem: last.textProblem === null ? null : tidy(last.textProblem), ...(last.ender === "loudness" || last.ender === "silero" ? { ender: last.ender } : {}), ...(count(last.pauseMs, 1) === null ? {} : { pauseMs: last.pauseMs as number }), ...(voice === null ? {} : { voice }), ...(voice === null && (last.unscored === "too short" || last.unscored === "no speech" || last.unscored === "unchecked") ? { unscored: last.unscored } : {}) };
}

export function voiceOf(value: unknown): EarsVoice | null {
  if (typeof value !== "object" || value === null) return null;
  const voice = value as Record<string, unknown>;
  const who = voice.who === null ? null : typeof voice.who === "string" && /^[a-z0-9-]{1,20}$/.test(voice.who) ? voice.who : undefined;
  const score = voice.score === null ? null : typeof voice.score === "number" && Number.isFinite(voice.score) && voice.score >= -1 && voice.score <= 1 ? voice.score : undefined;
  if (who === undefined || score === undefined || typeof voice.owner !== "boolean" || (voice.owner && who === null)) return null;
  return { who, owner: voice.owner, score };
}

function count(value: unknown, least: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least ? value : null;
}

function currentOf(value: unknown): EarsCurrent | null {
  if (typeof value !== "object" || value === null) return null;
  const current = value as Record<string, unknown>;
  const id = count(current.id, 1);
  if (id === null || (current.by !== "push" && current.by !== "wake" && current.by !== "follow" && current.by !== "button") || typeof current.claimed !== "boolean") return null;
  return { id, by: current.by, claimed: current.claimed };
}

function askingOf(value: unknown): EarsAsking | null {
  if (typeof value !== "object" || value === null) return null;
  const asking = value as Record<string, unknown>;
  const id = count(asking.id, 1);
  const n = count(asking.n, 1);
  return id === null || n === null || typeof asking.text !== "string" ? null : { id, n, text: asking.text };
}

function wakeOf(value: unknown): EarsWake | null {
  if (typeof value !== "object" || value === null) return null;
  const wake = value as Record<string, unknown>;
  if (typeof wake.on !== "boolean" || typeof wake.listening !== "boolean" || typeof wake.held !== "boolean") return null;
  if (wake.problem !== null && typeof wake.problem !== "string") return null;
  const late = typeof wake.late === "object" && wake.late !== null ? (wake.late as Record<string, unknown>) : null;
  const ignored = late === null ? null : count(late.count, 0);
  const behindMs = late === null ? null : count(late.behindMs, 0);
  const known = ignored !== null ? { late: { count: ignored, behindMs } } : {};
  const interrupt: { interrupt?: "wake" | "speech" } = wake.interrupt === "wake" ? { interrupt: "wake" } : wake.interrupt === "speech" ? { interrupt: "speech" } : {};
  const noise = count(wake.noise, 0);
  return { on: wake.on, listening: wake.listening, held: wake.held, problem: wake.problem === null ? null : tidy(wake.problem), ...known, ...(noise === null ? {} : { noise }), ...interrupt, ...(typeof wake.slow === "string" ? { slow: tidy(wake.slow) } : {}) };
}

export function readEarsAnswer(status: number, body: unknown): EarsAnswer {
  const fields = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const seconds = typeof fields.seconds === "number" && Number.isFinite(fields.seconds) ? fields.seconds : null;
  const tidied = (value: unknown) => {
    const found = text(value);
    return found === null ? null : tidy(found);
  };
  const answer: EarsAnswer = { status, state: tidied(fields.state), reason: tidied(fields.reason), error: tidied(fields.error), seconds, last: lastOf(fields.last), ...("lastId" in fields ? { lastId: count(fields.lastId, 1) } : {}), ...("id" in fields ? { id: count(fields.id, 1) } : {}) };
  if (!("version" in fields)) return answer;
  const run = typeof fields.run === "string" && /^[0-9a-f]{1,32}$/.test(fields.run) ? fields.run : null;
  return { ...answer, version: count(fields.version, 0), run, lastId: count(fields.lastId, 1), current: currentOf(fields.current), wake: wakeOf(fields.wake), asking: askingOf(fields.asking), early: askingOf(fields.early) };
}

function code(error: unknown): string {
  const cause = (error as { cause?: { code?: unknown } }).cause;
  return typeof cause?.code === "string" && /^[A-Z0-9_]+$/.test(cause.code) ? ` (${cause.code})` : "";
}

export function earsCaller(token: string, url = earsUrl): EarsCall {
  return async (method, path, ms, signal) => {
    const limit = AbortSignal.timeout(ms);
    const within = signal === undefined ? limit : AbortSignal.any([signal, limit]);
    let response: Response;
    try {
      response = await fetch(`${url}${path}`, { method, headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: within });
    } catch (error) {
      if (signal?.aborted === true) throw signal.reason;
      if (limit.aborted) throw new Error(`Ears didn't answer within ${ms / 1000} seconds`);
      throw new Error(`Couldn't reach ears at ${url}${code(error)}. Start it on the server with bash host/ears.sh start`);
    }
    if (response.status === 401) {
      await response.body?.cancel().catch(() => {});
      throw new Error("Ears turned down Jarvis's token. Start Jarvis with bash host/jarvis.sh, which passes in EARS_TOKEN from ears/.env");
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      if (signal?.aborted === true) throw signal.reason;
      if (limit.aborted) throw new Error(`Ears didn't answer within ${ms / 1000} seconds`);
      throw new Error(`Ears answered ${response.status} without its usual JSON`);
    }
    return readEarsAnswer(response.status, body);
  };
}

export function guestDoor(ears: EarsMode, call: EarsCall | null): ((on: boolean) => Promise<void>) | undefined {
  if (ears !== "wake" || call === null) return undefined;
  return async (on) => {
    const answer = await call("POST", `/wake/guests?on=${on ? 1 : 0}`, 3_000);
    if (answer.status !== 200) throw new Error(answer.error ?? `ears replied ${answer.status}`);
  };
}

export const wakeFactsMs = 3_000;

export function wakeNumbersOf(body: unknown): WakeNumbers | null {
  const facts = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>).wakeFacts : null;
  if (typeof facts !== "object" || facts === null || Array.isArray(facts)) return null;
  const fields = facts as Record<string, unknown>;
  const ms = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 60_000 ? Math.round(value) : null);
  const score = typeof fields.score === "number" && Number.isFinite(fields.score) && fields.score >= -1 && fields.score <= 1 ? fields.score : null;
  return { runMs: ms(fields.runMs), speechMs: ms(fields.speechMs), score };
}

export function wakeDoor(ears: EarsMode, token: string | null, url = earsUrl, ms = wakeFactsMs): WakeWhy | undefined {
  if (ears !== "wake" || token === null) return undefined;
  const ask = async (method: "GET" | "POST", path: string, id: number, signal?: AbortSignal): Promise<{ status: number; body: unknown }> => {
    const limit = AbortSignal.timeout(ms);
    const response = await fetch(`${url}${path}?id=${id}`, { method, headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: signal === undefined ? limit : AbortSignal.any([signal, limit]) });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  return {
    async facts(id, signal) {
      try {
        const got = await ask("GET", "/wake/facts", id, signal);
        return got.status === 200 ? wakeNumbersOf(got.body) : null;
      } catch {
        return null;
      }
    },
    async mark(id, signal): Promise<Marked> {
      try {
        const got = await ask("POST", "/wake/false", id, signal);
        if (got.status === 200) return "marked";
        if (got.status === 409) return "already";
        if (got.status === 404) return "gone";
        return { error: `ears answered ${got.status}` };
      } catch (error) {
        return { error: `ears couldn't be reached${code(error)}` };
      }
    },
  };
}
