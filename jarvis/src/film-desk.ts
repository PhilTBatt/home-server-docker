import { hubApiUrl } from "./hub-tools.js";

export const filmDeskTimes = { on: 15_000, next: 30_000, step: 10_000, read: 30_000, done: 20_000 } as const;
export const mostFilmBytes = 160 * 1024;
export const mostWorkBytes = 2 * 1024 * 1024;
export const mostProblem = 2_000;
export const filmWorkPattern = /^[0-9a-f]{16}$/;
export const filmIdPattern = /^[0-9a-f]{8}$/;
export const filmWhats = ["new", "change", "design"] as const;
export const filmSteps = ["looking up", "drawing", "checking", "looking at it", "mending"] as const;
export const filmFailures = ["claude-failed", "bad-answer", "too-slow", "spent", "not-good", "not-safe", "guest", "locked", "cut-off", "no-room", "no-jarvis", "stopped"] as const;

export type FilmDeskTimes = { [Name in keyof typeof filmDeskTimes]: number };
export type FilmWhat = (typeof filmWhats)[number];
export type FilmStep = (typeof filmSteps)[number];
export type FilmFailure = (typeof filmFailures)[number];
export type Film = Record<string, unknown>;
export type FilmRequest = { work: string; what: FilmWhat; ask: string; film: Film | null; design: Record<string, unknown> | null; usd: number };
export type HubRead = { read: false; problem: string } | { read: true; print: string };
export type FilmNext = { status: number; request: FilmRequest | null; work?: string };
export type FilmDesk = {
  on(signal: AbortSignal): Promise<boolean>;
  next(able: boolean, signal: AbortSignal): Promise<FilmNext>;
  step(work: string, step: FilmStep, go: number, signal: AbortSignal): Promise<number>;
  read(work: string, film: Film, signal: AbortSignal): Promise<{ status: number; read: HubRead | null }>;
  done(work: string, ended: { keep: string } | { failed: FilmFailure }, signal: AbortSignal): Promise<{ status: number; film: string | null }>;
};

const hidden = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]/u;
const unseen = new RegExp(`${hidden.source}+`, "gu");
const printPattern = /^[\x21-\x7e]{1,200}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(value: unknown, keys: string): value is Record<string, unknown> {
  return isObject(value) && Object.keys(value).sort().join(",") === keys;
}

function isWords(value: unknown, most: number): value is string {
  return typeof value === "string" && value.trim() !== "" && value.length <= most && !hidden.test(value);
}

function flat(words: string): string {
  return words.replace(unseen, " ").replace(/\s+/g, " ").trim().slice(0, mostProblem);
}

function between(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

export function wholeDesign(value: unknown): value is Record<string, unknown> {
  return isObject(value) && value.v === 1 && Array.isArray(value.parts) && value.parts.length >= 1;
}

export function readFilmRequest(value: unknown): FilmRequest | null {
  if (!keysAre(value, "ask,design,film,usd,what,work")) return null;
  const { work, what, ask, film, design, usd } = value;
  if (typeof work !== "string" || !filmWorkPattern.test(work) || !(filmWhats as readonly unknown[]).includes(what)) return null;
  if (!isWords(ask, 600) || [...ask].length > 300 || !between(usd, 0.1, 10)) return null;
  if ((what === "change") !== (film !== null) || (what === "design") !== (design !== null)) return null;
  if (film !== null && !(isObject(film) && film.v === 1 && Array.isArray(film.moments) && isObject(film.from) && wholeDesign(film.from.design))) return null;
  if (design !== null && !wholeDesign(design)) return null;
  return { work, what: what as FilmWhat, ask, film: film as Film | null, design: design as Record<string, unknown> | null, usd };
}

export function readHubRead(value: unknown): HubRead | null {
  if (keysAre(value, "problem,read")) return value.read === false && typeof value.problem === "string" && flat(value.problem) !== "" ? { read: false, problem: flat(value.problem) } : null;
  return keysAre(value, "print,read") && value.read === true && typeof value.print === "string" && printPattern.test(value.print) ? { read: true, print: value.print } : null;
}

async function answerOf(from: AsyncIterable<Uint8Array> | null, most: number): Promise<unknown> {
  const pieces: Uint8Array[] = [];
  let size = 0;
  for await (const piece of from ?? []) {
    size += piece.length;
    if (size > most) throw new Error("the hub sent too much");
    pieces.push(piece);
  }
  try {
    return JSON.parse(Buffer.concat(pieces).toString("utf8"));
  } catch {
    return null;
  }
}

export function filmDesk(token: string, url = hubApiUrl, times: FilmDeskTimes = filmDeskTimes): FilmDesk {
  const auth = { Authorization: `Bearer ${token}` };
  const ask = async (path: string, ms: number, signal: AbortSignal, body?: unknown): Promise<{ status: number; answer: unknown }> => {
    const sent = body === undefined ? { headers: auth } : { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body) };
    const response = await fetch(`${url}${path}`, { ...sent, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(ms)]) });
    if (response.status === 200) return { status: 200, answer: await answerOf(response.body, mostWorkBytes) };
    await response.body?.cancel().catch(() => {});
    return { status: response.status, answer: null };
  };
  const of = (work: string, path: string) => {
    if (!filmWorkPattern.test(work)) throw new Error("that isn't a film's work");
    return `/explainer/films/${work}/${path}`;
  };
  return {
    async on(signal) {
      const { status, answer } = await ask("/system/features", times.on, signal);
      return status === 200 && isObject(answer) && answer.explainerFilms === true;
    },
    async next(able, signal) {
      const { status, answer } = await ask(`/explainer/films/next?able=${able ? "yes" : "no"}`, times.next, signal);
      if (status !== 200) return { status, request: null };
      const request = readFilmRequest(answer);
      return { status, request, ...(request === null && isObject(answer) && typeof answer.work === "string" && filmWorkPattern.test(answer.work) ? { work: answer.work } : {}) };
    },
    async step(work, step, go, signal) {
      const { status, answer } = await ask(of(work, "step"), times.step, signal, { step, go });
      return status === 200 && !(keysAre(answer, "on") && answer.on === true) ? 0 : status;
    },
    async read(work, film, signal) {
      const { status, answer } = await ask(of(work, "read"), times.read, signal, { film });
      return { status, read: status === 200 ? readHubRead(answer) : null };
    },
    async done(work, ended, signal) {
      const { status, answer } = await ask(of(work, "done"), times.done, signal, ended);
      return { status, film: status === 200 && keysAre(answer, "film") && typeof answer.film === "string" && filmIdPattern.test(answer.film) ? answer.film : null };
    },
  };
}
