import { createPurse, filmClaude, filmModel, type FilmClaude, type FilmLine } from "./film-claude.js";
import type { Film, FilmDesk, FilmFailure, FilmRequest, FilmStep, FilmWhat } from "./film-desk.js";
import { filmSystem } from "./film-guide.js";
import { makeFilm, type Made } from "./film-maker.js";
import type { Worked, Working } from "./film-working.js";
import { pricesPerMTok, type Prices } from "./prices.js";
import { pause } from "./wake.js";

export const filmTimes = { off: 15_000, retry: 15_000, shortest: 1_000, shut: 1_000, away: 5_000, beat: 5_000, look: 100, pace: 2_000, calm: 3_000, able: 60_000, tell: 3_000, tellAgain: 5_000, tellFor: 3 * 60_000 } as const;
export const filmTokenNote = "films: the hub wants Jarvis's own token for this (JARVIS_API_TOKEN in api/.env, the same value as API_TOKEN in jarvis/.env), so none will be made";
export const filmGuideNote = "films: jarvis/film-guide.md or jarvis/film-example.json is missing, so none can be made until they're put back";
export const filmCheckerNote = "films: what they're checked with isn't here, so none can be made: restart him with home-hub-jarvis restart, and if it says this again, build the pages first with bash host/hub-build.sh";
export const filmUnreadNote = "films: the hub's request couldn't be read, so nothing was asked of Claude";

const kinds: Record<FilmWhat, string> = { new: "a new one", change: "a change", design: "one of the open design" };
const endings: Record<FilmFailure, string> = {
  "claude-failed": "Claude didn't answer",
  "bad-answer": "the answer couldn't be read",
  "too-slow": "out of time",
  spent: "out of money",
  "not-good": "no good one in the goes there are",
  "not-safe": "not a thing to explain",
  guest: "guest mode",
  locked: "the hub is locked down",
  "cut-off": "cut off",
  "no-room": "no room for it",
  "no-jarvis": "nobody to make it",
  stopped: "stopped at the hub",
};

export type FilmTimes = { [Name in keyof typeof filmTimes]: number };
export type FilmShut = "guest" | "locked";
export type FilmAsker = (work: string, usd: number) => FilmClaude;
export type FilmWatchDeps = {
  desk: FilmDesk;
  claude: FilmAsker;
  working: Working;
  quiet: () => boolean;
  note: (line: string) => void;
  signal: AbortSignal;
  shut?: () => FilmShut | null;
  make?: typeof makeFilm;
  guide?: () => unknown;
  now?: () => number;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
  times?: Partial<FilmTimes>;
};

export function filmAsker(settings: { apiKey: string; record: (line: FilmLine) => Promise<void>; prices?: Prices; url?: string }): FilmAsker {
  return (work, usd) => filmClaude({ ...settings, prices: settings.prices ?? pricesPerMTok[filmModel], work, purse: createPurse(usd) });
}

export function filmNote(request: Pick<FilmRequest, "work" | "what">, ended: { film: string | null } | FilmFailure, numbers: { goes: number; checks: number; ms: number; usd: number }): string {
  const { goes, checks, ms, usd } = numbers;
  const how = typeof ended === "string" ? `not made, ${endings[ended]}` : `made and kept${ended.film === null ? "" : ` as ${ended.film}`}`;
  return `film ${request.work} (${kinds[request.what]}): ${how}, ${goes} go${goes === 1 ? "" : "es"}, ${checks} check${checks === 1 ? "" : "s"}, ${Math.round(ms / 1000)} s, about $${usd.toFixed(2)}`;
}

export function watchFilms(deps: FilmWatchDeps): Promise<void> {
  const { desk, working, note, signal } = deps;
  const times: FilmTimes = { ...filmTimes, ...deps.times };
  const now = deps.now ?? (() => performance.now());
  const wait = deps.wait ?? pause;
  const make = deps.make ?? makeFilm;
  const shut = () => deps.shut?.() ?? null;
  const rest = (ms: number, until = signal) => wait(ms, until).catch(() => {});
  let on = false;
  let failing: string | null = null;
  const once = (line: string) => {
    if (failing !== line) note(line);
    failing = line;
  };
  const tell = (work: string, failed: FilmFailure) => desk.done(work, { failed }, AbortSignal.timeout(times.tell)).then((told) => told.status, () => 0);

  let able = true;
  let ableAt = Number.NEGATIVE_INFINITY;
  const canWork = async (): Promise<boolean> => {
    if (now() - ableAt < times.able) return able;
    const was = able;
    able = await working.ready().catch(() => false);
    ableAt = now();
    if (was && !able) note(filmCheckerNote);
    return able;
  };

  const workPaced = async (film: Film, until: AbortSignal): Promise<Worked | "busy" | "cut off"> => {
    let quietSince: number | null = null;
    let said: boolean | null = null;
    let saidAt = 0;
    const look = () => {
      const at = now();
      if (!deps.quiet()) quietSince = null;
      else quietSince ??= at;
      const go = quietSince !== null && at - quietSince >= times.calm;
      if (go === said && at - saidAt < times.pace) return;
      said = go;
      saidAt = at;
      working.pace(go);
    };
    look();
    const looking = setInterval(look, times.look);
    try {
      return await working.work(film, until);
    } finally {
      clearInterval(looking);
      working.pace(false);
    }
  };

  const oneFilm = async (request: FilmRequest): Promise<void> => {
    const { work } = request;
    const began = now();
    const stop = new AbortController();
    const until = AbortSignal.any([signal, stop.signal]);
    let why: FilmShut | "stopped" | "cut-off" | null = null;
    let at: { step: FilmStep; go: number } = { step: request.what === "new" ? "looking up" : "drawing", go: 1 };
    let usd = 0;
    const end = (one: FilmShut | "stopped" | "cut-off") => {
      why ??= one;
      stop.abort();
    };
    const guard = () => {
      const closed = shut();
      if (closed !== null) end(closed);
    };
    const heed = (status: number) => {
      if (status === 404) end("stopped");
      if (status === 409) end("guest");
      if (status === 423) end("locked");
    };
    let handing = false;
    const word = () => desk.step(work, at.step, at.go, until).catch(() => 0);
    const beat = async (): Promise<number> => {
      const status = await word();
      heed(status);
      return status;
    };
    const mayPay = async (stopped: AbortSignal): Promise<boolean> => {
      const from = now();
      while (true) {
        guard();
        const status = stopped.aborted ? 0 : await beat();
        if (stopped.aborted) return false;
        if (status === 200) return true;
        if ((status >= 400 && status < 500) || now() - from >= times.tellFor) end("cut-off");
        await rest(times.tellAgain, stopped);
      }
    };
    until.addEventListener("abort", () => working.stop(), { once: true });
    const guarding = setInterval(guard, times.shut);
    const beating = setInterval(() => void word().then((status) => handing || heed(status)), times.beat);
    const hand = async (body: { keep: string } | { failed: FilmFailure }): Promise<{ film: string | null } | FilmFailure> => {
      const from = now();
      while (true) {
        guard();
        if (until.aborted) return why ?? "cut-off";
        const sent = await desk.done(work, body, until).catch(() => ({ status: 0, film: null }));
        if (sent.status === 200) return "keep" in body ? { film: sent.film } : body.failed;
        if (sent.status === 404) return "stopped";
        if (sent.status === 423) return "locked";
        if (sent.status === 409 && "keep" in body) {
          await beat();
          if (until.aborted) return why === "stopped" ? "no-room" : (why ?? "cut-off");
          return (await tell(work, "not-good")) === 404 ? "no-room" : "not-good";
        }
        if ((sent.status >= 400 && sent.status < 500) || now() - from >= times.tellFor) return "failed" in body ? body.failed : "cut-off";
        await rest(times.tellAgain, until);
      }
    };
    try {
      const claude = deps.claude(work, request.usd);
      const made: Made = await make(request, {
        claude: async (asked, stopped) => {
          if (!(await mayPay(stopped))) return { text: null, stop: null, blocks: [], failed: "cut-off", usd: 0 };
          const reply = await claude(asked, stopped);
          usd += reply.usd;
          return reply;
        },
        step: async (step, go) => {
          at = { step, go };
          guard();
          if (!until.aborted) await beat();
        },
        read: async (film, stopped) => {
          const sent = await desk.read(work, film, stopped);
          heed(sent.status);
          return sent;
        },
        work: workPaced,
        signal: until,
      });
      clearInterval(beating);
      handing = true;
      const ended = until.aborted ? (why ?? "cut-off") : "failed" in made && made.failed === "stopped" ? "stopped" : await hand("keep" in made ? { keep: made.keep } : { failed: made.failed });
      if (until.aborted && typeof ended === "string" && ended !== "stopped") await tell(work, ended);
      note(filmNote(request, ended, { goes: made.goes, checks: made.checks, ms: now() - began, usd }));
    } catch {
      await tell(work, "cut-off");
      note(filmNote(request, "cut-off", { goes: 0, checks: 0, ms: now() - began, usd }));
    } finally {
      clearInterval(guarding);
      clearInterval(beating);
      stop.abort();
    }
  };

  const guided = (): boolean => {
    try {
      (deps.guide ?? filmSystem)();
      return true;
    } catch {
      once(filmGuideNote);
      return false;
    }
  };

  const turn = async (): Promise<void> => {
    if (shut() !== null) {
      failing = null;
      return rest(times.away);
    }
    if (!on) {
      on = (await desk.on(signal)) && guided();
      if (!on) return rest(times.off);
    }
    const reply = await desk.next(await canWork(), signal);
    if (reply.status === 403) {
      once(filmTokenNote);
      on = false;
      return rest(times.off);
    }
    if (reply.status !== 200 && reply.status !== 204) {
      on = false;
      return rest(times.retry);
    }
    if (reply.status === 200 && reply.request === null) {
      if (reply.work !== undefined) await tell(reply.work, "bad-answer");
      return once(filmUnreadNote);
    }
    failing = null;
    if (reply.request === null) return;
    await oneFilm(reply.request);
  };

  return (async () => {
    while (!signal.aborted) {
      const started = now();
      try {
        await turn();
      } catch {
        if (signal.aborted) return;
        on = false;
        await rest(times.retry);
      }
      const left = times.shortest - (now() - started);
      if (left > 0 && !signal.aborted) await rest(left);
    }
  })();
}
