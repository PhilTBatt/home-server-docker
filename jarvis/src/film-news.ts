import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { inTurn } from "./private-file.js";
import { pause } from "./wake.js";

export type FilmEnded = { seq: number; ended: "made" | "failed"; says: string };
export type FilmEvent = { kind: "films" } | { kind: "films note"; line: string };
export type FilmTake = { got: FilmEnded[]; quiet: boolean };
export type EndedNews<Event> = { events: AsyncIterable<Event>; take(): FilmTake; atHand(): boolean };
export type FilmNews = EndedNews<FilmEvent>;
export type Told<Event> = { ready: Event; note: (line: string) => Event; said: (ended: FilmEnded["ended"], says: unknown) => string; unreachable: (why: string) => string; back: string };
export type FilmNewsReply = { status: number; fields: Record<string, unknown> };
export type FilmsHeard = { read(): Promise<number | null>; save(seq: number): Promise<void> };
export type FilmNewsDeps = { ask: (after: number, signal: AbortSignal) => Promise<FilmNewsReply>; signal: AbortSignal; heard?: FilmsHeard; made?: () => void; pollMs?: number; nudgeMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> };

export const filmPollMs = 15_000;
export const filmNudgeMs = 2_000;
export const filmsKept = 3;
export const filmSaysMost = 400;
export const whyFilm = "a film you asked for was made, or couldn't be";
export const filmsBackNote = "the films' news: the hub is answering again";
export const guestFilmNote = "a film ended; it isn't said in guest mode";
export const filmMadeSay = "The explainer you asked for is ready, in Explainers.";
export const filmFailedSay = "The explainer you asked for couldn't be made. Explainers has the reason.";

export function filmsUnreachableNote(why: string): string {
  return `the films' news: couldn't ask the hub (${why}), so trying again every 15 seconds`;
}

const madeSays = /^Your (?:new |changed )?film [\p{L}\p{M}\p{N} ,.;:'"()!?&+/%\u00b0\u00a3$#-]{1,360} ready, in Explainers\.$/u;
const failedSays = /^\p{Lu}[\p{L}\p{M}\p{N} ,.;:'"()&/%$-]{8,398}[.]$/u;
const address = /:\/\/|\bwww\.|\b\p{L}[\p{L}\p{N}-]*\.\p{L}{2,}\b|\S@\S/u;

export function filmSaid(ended: FilmEnded["ended"], says: unknown): string {
  const usual = ended === "made" ? filmMadeSay : filmFailedSay;
  if (typeof says !== "string" || says.length > filmSaysMost || / {2}/.test(says) || address.test(says)) return usual;
  return (ended === "made" ? madeSays : failedSays).test(says) ? says : usual;
}

export function filmsOf(fields: Record<string, unknown>, said: Told<unknown>["said"] = filmSaid): { seq: number; quiet: boolean; atHand: boolean; news: FilmEnded[] } | null {
  const { seq, quiet, news, atHand } = fields;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0 || typeof quiet !== "boolean" || !Array.isArray(news)) return null;
  const read: FilmEnded[] = [];
  for (const one of news) {
    if (typeof one !== "object" || one === null) return null;
    const { seq: id, ended, says } = one as Record<string, unknown>;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1 || (ended !== "made" && ended !== "failed")) return null;
    read.push({ seq: id, ended, says: said(ended, says) });
  }
  return { seq, quiet, atHand: atHand === true, news: read };
}

export function askHubForFilmNews(token: string, url = hubApiUrl): FilmNewsDeps["ask"] {
  return (after, signal) => hubAsk(`/explainer/films/news?after=${after}`, { headers: { Authorization: `Bearer ${token}` } }, signal, url);
}

export function watchFilmNews(deps: FilmNewsDeps): FilmNews {
  return watchEnded<FilmEvent>(deps, { ready: { kind: "films" }, note: (line) => ({ kind: "films note", line }), said: filmSaid, unreachable: filmsUnreachableNote, back: filmsBackNote });
}

export function watchEnded<Event>(deps: FilmNewsDeps, told: Told<Event>): EndedNews<Event> {
  const wait = deps.wait ?? pause;
  let waiting: FilmEnded[] = [];
  let quietNow = false;
  let atHand = false;
  async function* events(): AsyncGenerator<Event> {
    let after = (await deps.heard?.read().catch(() => null)) ?? null;
    let failing: string | null = null;
    let off = false;
    while (!deps.signal.aborted) {
      let reply: FilmNewsReply | null = null;
      let why: string | null = null;
      try {
        reply = await deps.ask(after ?? 0, deps.signal);
      } catch (error) {
        if (deps.signal.aborted) return;
        why = told.unreachable(reasonOf(error));
      }
      atHand = false;
      if (reply !== null) {
        const read = reply.status === 200 ? filmsOf(reply.fields, told.said) : null;
        off = reply.status === 404 || reply.status === 423;
        if (off) {
          if (failing !== null) yield told.note(told.back);
          failing = null;
          waiting = [];
        } else if (read === null) why = told.unreachable(reply.status === 200 ? "its answer couldn't be read" : errorOf(reply.fields, reply.status));
        else {
          if (failing !== null) yield told.note(told.back);
          failing = null;
          const was: number | null = after;
          const fresh = was === null ? [] : read.news.filter((one) => one.seq > was);
          after = read.seq;
          if (after !== was) await deps.heard?.save(after).catch(() => {});
          quietNow = read.quiet;
          atHand = read.atHand;
          if (fresh.length > 0) {
            waiting = [...waiting, ...fresh].slice(-filmsKept);
            if (fresh.some((one) => one.ended === "made")) deps.made?.();
            yield told.ready;
          }
        }
      }
      if (why !== null && why !== failing && !off) yield told.note(why);
      if (why !== null && !off) failing = why;
      const nudgeMs = deps.nudgeMs ?? filmNudgeMs;
      for (let waited = 0; waited < (deps.pollMs ?? filmPollMs) && !deps.signal.aborted; waited += nudgeMs) {
        await wait(nudgeMs, deps.signal).catch(() => {});
        if (waiting.length > 0 && !deps.signal.aborted) yield told.ready;
      }
    }
  }
  return {
    events: events(),
    take() {
      const got = waiting;
      waiting = [];
      return { got, quiet: quietNow };
    },
    atHand: () => atHand,
  };
}

export function filmSay(got: readonly FilmEnded[]): string {
  return got.map((one) => one.says).join(" ");
}

export const filmsHeardFile = fileURLToPath(new URL("../data/film-news.json", import.meta.url));

export function filmsHeardIn(file = filmsHeardFile): FilmsHeard {
  return {
    async read() {
      try {
        const { seq } = JSON.parse(await readFile(file, "utf8")) as { seq?: unknown };
        return typeof seq === "number" && Number.isSafeInteger(seq) && seq >= 0 ? seq : null;
      } catch {
        return null;
      }
    },
    save: (seq) =>
      inTurn(file, async () => {
        await mkdir(dirname(file), { recursive: true, mode: 0o700 });
        const next = `${file}.next`;
        await writeFile(next, `${JSON.stringify({ seq })}\n`, { mode: 0o600 });
        await chmod(next, 0o600);
        await rename(next, file);
      }),
  };
}
