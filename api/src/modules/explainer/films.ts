import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { cutWhole, unseenCharacters } from "../../unseen.js";
import { saveAtomically } from "../auth/sessions.js";
import { forModel } from "../forge/ideas.js";
import type { Design } from "../forge/model.js";
import type { ForgeStore } from "../forge/store.js";
import { londonDayOf } from "../rtt/clock.js";
import { alreadyIn, filmProblem, type Already } from "./film-rules.js";
import { most, type Explanation } from "./format.js";
import { ExplainerFull, explanationIdPattern, mostExplanations, readHeld, type ExplanationStore, type Saved } from "./store.js";

export const filmsFile = "/data/explainer-films.json";
export const filmsFileMostBytes = 1024 * 1024;
export const defaultFilmsADay = 3;
export const mostFilmsADay = 10;
export const defaultFilmUsd = 3;
export const leastFilmUsd = 1;
export const mostFilmUsd = 10;
export const usual = { new: { usd: 1.5, minutes: 8 }, change: { usd: 0.45, minutes: 4 } } as const;
export const filmWaitMs = 90_000;
export const filmSilentMs = 6 * 60_000;
export const filmLostMs = 30_000;
export const filmWorkMs = 30 * 60_000;
export const failureShownMs = 24 * 60 * 60_000;
export const jarvisNearMs = 45_000;
export const openedLatelyMs = 30 * 60_000;
export const mostReads = 12;
export const mostGoes = 12;
export const mostAsk = 300;
export const leastAsk = 3;
export const newsKept = 5;
export const workPattern = /^[0-9a-f]{16}$/;
export const printPattern = /^[0-9a-f]{32}$/;
export const whats = ["new", "change", "design"] as const;
export const steps = ["looking up", "drawing", "checking", "looking at it", "mending"] as const;
export const failures = ["claude-failed", "bad-answer", "too-slow", "spent", "not-good", "not-safe", "guest", "locked", "cut-off", "no-room", "no-jarvis", "stopped"] as const;

export type What = (typeof whats)[number];
export type Step = (typeof steps)[number];
export type Failure = (typeof failures)[number];
export type Ended = "made" | Failure;
export type Closed = "guest" | "locked";
export type Mark = { at: string; ask: string; what: What; of: string | null; opened: string | null };
export type Marks = Readonly<Record<string, Mark>>;
export type Last = { seq: number; what: What; ask: string; ended: Ended; says: string; film: string | null; at: string };
export type NewsItem = { seq: number; ended: "made" | "failed"; what: What; ask: string; says: string };
export type FilmsNews = { seq: number; quiet: boolean; atHand: boolean; news: NewsItem[] };
export type FilmsState = { v: 1; day: { date: string; count: number }; seq: number; open: { work: string; what: What; ask: string; at: string } | null; last: Last | null; news: NewsItem[]; made: Marks; watched: { id: string; at: string } | null };
export type Usual = { new: { usd: number; minutes: number }; change: { usd: number; minutes: number } };
export type FilmsView = { jarvis: boolean; able: boolean; today: number; most: number; usd: number; usual: Usual; work: { work: string; what: What; ask: string; state: Step | "waiting"; go: number; since: string } | null; last: Last | null };
export type Asked =
  | { work: string; what: What; of: string | null; usd: number; most: number; minutes: number; left: number }
  | { refused: "busy" | "day" | "full" | "not able" | "no design" | "no film" | "nothing to change" | Closed };
export type Taken = { work: string; what: What; ask: string; film: Explanation | null; design: Design | null; usd: number };
export type Read = { read: false; problem: string } | { read: true; print: string } | "over" | "too many";
export type Kept = { film: string } | "over" | "not good" | "no room" | "not saved";
export type Silence = "unopened" | "unknown" | null;
export type FilmsNote = (facts: Record<string, string | number>, line: string) => void;

export const failedBecause: Readonly<Record<Failure, string>> = {
  "claude-failed": "I couldn't get an answer out of Claude. Ask me again in a bit",
  "bad-answer": "what Claude sent back wasn't a film the hub could read. Ask me again, perhaps in other words",
  "too-slow": "it was taking too long, so I stopped",
  spent: "it reached the most one film may cost before it was good enough",
  "not-good": "I couldn't get it right, so I've kept nothing. A smaller question might go better",
  "not-safe": "it would have shown how to get past something that keeps people safe, and I don't make those",
  guest: "guests arrived, so I stopped",
  locked: "the hub was locked down, so I stopped",
  "cut-off": "I was cut off half way, so there's nothing to show for it",
  "no-room": `Explainers is full at ${mostExplanations}. Remove one and ask me again`,
  "no-jarvis": "I wasn't running, so nobody picked it up. Ask me again",
  stopped: "you stopped it",
};
export const wayOut = "Put api/data/explainer.json and api/data/explainer-films.json back, both from the same backup, or press Forget on your saved explanations on What the hub knows about me, which clears every saved film and starts afresh. Never put back or delete just one of the two: a film you haven't opened yet could then be read out, and the day's count could start again";
export const notAbleBecause = "I haven't got what I check a film with. Restart me, and if I say this again, build the hub's pages on the server first";
export const notKeptBecause = "it was made, but the hub couldn't save it";

const askPattern = /^[\p{L}\p{N} .,:;'’"“”()/%+°×£?!&-]*$/u;
const askLead = /^(?:please,? )?(?:(?:can|could|will|would) you )?(?:please )?(?:make|do|create)(?: me| us)?(?: an?)?(?: short| little)* (?:film|explainer|animation) (?:about|on|of|showing) /i;
const askTail = /[ ,]+please[ .?!]*$/i;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const dayPattern = /^(\d{4}-\d\d-\d\d)?$/;
const mostSays = 400;
const plainPattern = /^[A-Za-z0-9 ,.':()$-]+$/;
export const mostMade = 200;

export class FilmsFileBad extends Error {
  constructor() {
    super("the file of films Jarvis made is bad");
  }
}

export class FilmsNotSaved extends Error {
  constructor() {
    super("the file of films Jarvis made couldn't be saved");
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function has(value: unknown, keys: string): value is Record<string, unknown> {
  return isObject(value) && Object.keys(value).sort().join(",") === keys;
}

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return (list as readonly unknown[]).includes(value);
}

function isAt(value: unknown): value is string {
  return typeof value === "string" && atPattern.test(value) && Number.isFinite(Date.parse(value));
}

function isCount(value: unknown, limit: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= limit;
}

function isSays(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= mostSays && value.replace(unseenCharacters, "") === value;
}

function plainAsk(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/…/g, "...").replace(/[–—]/g, "-").trim().replace(/\s+/g, " ");
  return text.length >= leastAsk && text.length <= mostAsk && askPattern.test(text) && text.replace(unseenCharacters, "") === text ? text : null;
}

export function readAsk(value: unknown): string | null {
  const text = plainAsk(value);
  if (text === null) return null;
  const thing = text.replace(askTail, "").replace(askLead, "").trim();
  return thing.length >= leastAsk ? thing : text;
}

function isAsk(value: unknown): value is string {
  return plainAsk(value) === value;
}

export function readFilmsFile(text: string): FilmsState | null {
  if (Buffer.byteLength(text) > filmsFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!has(value, "day,last,made,news,open,seq,v,watched") || value.v !== 1 || !isCount(value.seq, Number.MAX_SAFE_INTEGER)) return null;
  const { day, open, last, news, made, watched } = value;
  if (!has(day, "count,date") || typeof day.date !== "string" || !dayPattern.test(day.date) || !isCount(day.count, 1000)) return null;
  if (open !== null && !(has(open, "ask,at,what,work") && typeof open.work === "string" && workPattern.test(open.work) && oneOf(whats, open.what) && isAsk(open.ask) && isAt(open.at))) return null;
  if (last !== null && !(has(last, "ask,at,ended,film,says,seq,what") && isCount(last.seq, value.seq) && oneOf(whats, last.what) && isAsk(last.ask) && (last.ended === "made" || oneOf(failures, last.ended)) && isSays(last.says) && (last.film === null || (typeof last.film === "string" && explanationIdPattern.test(last.film))) && isAt(last.at))) return null;
  if (!Array.isArray(news) || news.length > newsKept) return null;
  for (const one of news as unknown[]) if (!has(one, "ask,ended,says,seq,what") || !isCount(one.seq, value.seq) || (one.ended !== "made" && one.ended !== "failed") || !oneOf(whats, one.what) || !isAsk(one.ask) || !isSays(one.says)) return null;
  if (!isObject(made) || Object.keys(made).length > mostMade) return null;
  for (const [id, one] of Object.entries(made)) if (!explanationIdPattern.test(id) || !has(one, "ask,at,of,opened,what") || !isAt(one.at) || !isAsk(one.ask) || (one.of !== null && !isAsk(one.of)) || !oneOf(whats, one.what) || (one.opened !== null && !isAt(one.opened))) return null;
  if (watched !== null && !(has(watched, "at,id") && typeof watched.id === "string" && explanationIdPattern.test(watched.id) && isAt(watched.at))) return null;
  return value as FilmsState;
}

function withoutModel(film: Explanation): Explanation {
  return "design" in film.from ? { ...film, from: { design: film.from.design } } : film;
}

export function printOfFilm(film: Explanation): string {
  return createHash("sha256").update(JSON.stringify(film)).digest("hex").slice(0, 32);
}

export function freshName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name;
  const root = / \d{1,2}$/.test(name) && taken.includes(name.replace(/ \d{1,2}$/, "")) ? name.replace(/ \d{1,2}$/, "") : name;
  for (let n = 2; ; n += 1) {
    const end = ` ${n}`;
    const next = `${cutWhole(root, most.name - end.length).trimEnd()}${end}`;
    if (!taken.includes(next)) return next;
  }
}

function plainly(words: string | null): string | null {
  const text = (words ?? "").replace(/[‘’]/g, "'").replace(/[\s.?!]+$/, "");
  return plainPattern.test(text) ? text : null;
}

function aboutOf(one: { what: What; ask: string; of: string | null }): string | null {
  return one.what === "design" ? "your design" : plainly(one.what === "change" ? one.of : one.ask);
}

export function filmSays(one: { what: What; ask: string; of: string | null }, ended: Ended, because?: string): string {
  const about = aboutOf(one);
  const kind = one.what === "change" ? "changed" : "new";
  const says = (words: string | null) => {
    const film = words === null ? `${kind} film` : `${one.what === "change" ? "changed " : ""}film about ${words}`;
    return ended === "made" ? `Your ${film} is ready, in Explainers.` : `There's no ${film}: ${because ?? failedBecause[ended]}.`;
  };
  const whole = says(about);
  return whole.length <= mostSays ? whole : says(null);
}

export function readSent(value: unknown, already?: Already): { film: Explanation } | { problem: string } {
  if (isObject(value) && isObject(value.from) && Object.keys(value.from).join(",") !== "design") return { problem: "'from' has to be { design } and nothing else: the whole design goes in the film, and a ready-made one can't be named." };
  const read = readHeld(value);
  if ("problem" in read) return read;
  const wrong = filmProblem(read.explanation, already);
  return wrong === null ? { film: read.explanation } : { problem: wrong };
}

type Work = {
  work: string;
  what: What;
  ask: string;
  of: string | null;
  from: string | null;
  at: number;
  taken: boolean;
  heard: number;
  state: Step | "waiting";
  go: number;
  reads: number;
  film: Explanation | null;
  design: Design | null;
  already: Already;
  keeping: boolean;
  held: { film: Explanation; print: string } | null;
};

export type FilmsDesk = {
  ask(asking: { what: What; ask: string; film: string | null }, at: number): Promise<Asked>;
  stop(at: number): boolean;
  shut(why: Closed, at: number): boolean;
  sweep(at: number): void;
  able(can: boolean): void;
  take(at: number): Taken | null;
  polling(open: boolean, at: number): void;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  step(work: string, step: Step, go: number, at: number): boolean;
  read(work: string, film: unknown, at: number): Read;
  keep(work: string, print: string, at: number): Promise<Kept>;
  fail(work: string, why: Failure, at: number): boolean;
  view(at: number): Promise<FilmsView>;
  news(after: number, at: number): Promise<FilmsNews>;
  marks(): Promise<Marks>;
  silence(film: string): Promise<Silence>;
  opened(film: string, at: number, watched: boolean): Promise<void>;
  copying<T>(from: string, copy: (mark: (to: string) => Promise<void>) => Promise<T>): Promise<T>;
  damaged(): Promise<boolean>;
  settled(): Promise<void>;
  forget(at: number): Promise<void>;
};

export type FilmsDeskOptions = {
  store: ExplanationStore;
  designs: Pick<ForgeStore, "opened">;
  most?: number;
  usd?: number;
  file?: string;
  save?: (file: string, text: string) => Promise<void>;
  closed?: () => Closed | null;
  quiet?: () => boolean;
  note?: FilmsNote;
  newId?: () => string;
  now?: () => number;
};

export function createFilmsDesk(options: FilmsDeskOptions): FilmsDesk {
  const { store, designs } = options;
  const limit = options.most ?? defaultFilmsADay;
  const usd = options.usd ?? defaultFilmUsd;
  const costs: Usual = { new: { ...usual.new, usd: Math.min(usual.new.usd, usd) }, change: { ...usual.change, usd: Math.min(usual.change.usd, usd) } };
  const file = options.file ?? filmsFile;
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const clock = options.now ?? (() => Date.now());
  const closed = () => options.closed?.() ?? null;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const saving = new Set<string>();
  const waiters = new Set<() => void>();
  let state: FilmsState | null = null;
  let bad = false;
  let work: Work | null = null;
  let starting = false;
  let able = true;
  let polls = 0;
  let seen = Number.NEGATIVE_INFINITY;
  let queue: Promise<unknown> = Promise.resolve();

  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(job, job);
    queue = next.catch(() => undefined);
    return next;
  };
  const put = async (next: FilmsState): Promise<void> => {
    const text = `${JSON.stringify(next)}\n`;
    if (readFilmsFile(text) === null) throw new FilmsNotSaved();
    await save(file, text);
    state = next;
  };
  const ending = (now: FilmsState, one: { what: What; ask: string }, ended: Ended, says: string, film: string | null, at: number): FilmsState => {
    const seq = now.seq + 1;
    const last: Last = { seq, what: one.what, ask: one.ask, ended, says, film, at: new Date(at).toISOString() };
    const item: NewsItem = { seq, ended: ended === "made" ? "made" : "failed", what: one.what, ask: one.ask, says };
    return { ...now, seq, open: null, last, news: ended === "stopped" ? now.news : [...now.news, item].slice(-newsKept) };
  };
  const loaded = async (): Promise<FilmsState> => {
    if (state !== null) return state;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = unreadable ? null : text === null ? { v: 1 as const, day: { date: "", count: 0 }, seq: Math.floor(clock() / 1000), open: null, last: null, news: [], made: {}, watched: null } : readFilmsFile(text);
    if (read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the file of films Jarvis made couldn't be read, so none is started and no saved film is read out until it's put right");
      bad = true;
      throw new FilmsFileBad();
    }
    bad = false;
    state = read;
    if (read.open !== null) {
      const { work: id, what, ask } = read.open;
      options.note?.({ event: "ended", work: id, ended: "cut-off" }, "a film was cut off when the hub stopped");
      const next = ending(read, { what, ask }, "cut-off", filmSays({ what, ask, of: null }, "cut-off"), null, clock());
      await put(next).catch(() => void (state = next));
    }
    return state;
  };
  const read = () => inTurn(loaded);
  const change = (edit: (now: FilmsState) => FilmsState): Promise<FilmsState> =>
    inTurn(async () => {
      const before = await loaded();
      const next = edit(before);
      if (next !== before) await put(next).catch(() => Promise.reject(new FilmsNotSaved()));
      return next;
    });
  const end = (ended: Ended, at: number, more: { film?: string; because?: string } = {}): boolean => {
    const mine = work;
    if (mine === null || (mine.keeping && more.film === undefined && more.because === undefined)) return false;
    work = null;
    const says = filmSays({ what: mine.what, ask: mine.ask, of: mine.from }, ended, more.because);
    options.note?.({ event: "ended", work: mine.work, ended, go: mine.go, reads: mine.reads }, "a film Jarvis was making ended");
    void inTurn(async () => {
      const next = ending(await loaded(), mine, ended, says, more.film ?? null, at);
      await put(next).catch(() => {
        state = next;
        options.note?.({ event: "not saved", work: mine.work }, "how a film ended couldn't be saved");
      });
    }).catch(() => undefined);
    return true;
  };
  const sweep = (at: number): void => {
    const why = closed();
    if (work === null) return;
    if (why !== null) end(why, at);
    else if (!work.taken && at - work.at >= filmWaitMs) end("no-jarvis", at, able ? {} : { because: notAbleBecause });
    else if (at - work.at >= filmWorkMs) end("too-slow", at);
    else if (work.taken && at - work.heard >= filmSilentMs) end("cut-off", at);
  };
  const current = (id: string, at: number): Work | null => {
    sweep(at);
    return work !== null && work.work === id && work.taken ? work : null;
  };
  const without = (made: Marks, gone: (id: string) => boolean): Marks => (Object.keys(made).some(gone) ? Object.fromEntries(Object.entries(made).filter(([id]) => !gone(id))) : made);
  const drop = async (films: readonly string[]): Promise<void> => {
    const gone = (id: string) => films.includes(id) && !saving.has(id);
    await change((now) => {
      const made = without(now.made, gone);
      const last = now.last !== null && now.last.film !== null && gone(now.last.film) ? { ...now.last, film: null } : now.last;
      const watched = now.watched !== null && gone(now.watched.id) ? null : now.watched;
      return made === now.made && last === now.last && watched === now.watched ? now : { ...now, made, last, watched };
    });
  };
  const marking = (made: Marks, id: string, mark: Mark, saved: readonly Saved[]): Marks => {
    const spare = Object.keys(made).length + 1 - mostMade;
    const lost = Object.entries(made).filter(([one]) => !saving.has(one) && !saved.some((film) => film.id === one)).sort(([, a], [, b]) => a.at.localeCompare(b.at)).slice(0, Math.max(0, spare)).map(([one]) => one);
    return { ...without(made, (one) => lost.includes(one)), [id]: mark };
  };
  store.whenChanged((gone) => drop(gone).catch(() => undefined));

  const atHand = (now: FilmsState, saved: readonly Saved[], at: number): Saved | null =>
    now.watched !== null && at - Date.parse(now.watched.at) <= openedLatelyMs ? (saved.find((one) => one.id === now.watched?.id) ?? null) : null;
  const toChange = (now: FilmsState, saved: readonly Saved[], film: string | null, at: number): Saved | null => {
    if (film !== null) return saved.find((one) => one.id === film) ?? null;
    const watched = atHand(now, saved, at);
    if (watched !== null) return watched;
    const newest = Object.entries(now.made).filter(([id]) => saved.some((one) => one.id === id)).sort(([, a], [, b]) => b.at.localeCompare(a.at))[0]?.[0];
    return saved.find((one) => one.id === newest) ?? null;
  };
  const countOn = (now: FilmsState, at: number) => (now.day.date === londonDayOf(at) ? now.day.count : 0);

  return {
    async ask(asking, at) {
      sweep(at);
      if (work !== null || starting) return { refused: "busy" };
      starting = true;
      try {
        const now = await read();
        const saved = await store.all();
        if (saved.length >= mostExplanations) return { refused: "full" };
        const old = asking.what === "change" ? toChange(now, saved, asking.film, at) : null;
        if (asking.what === "change" && old === null) return { refused: asking.film === null ? "nothing to change" : "no film" };
        const opened = asking.what === "design" ? await designs.opened() : null;
        if (asking.what === "design" && (opened === null || opened.design.parts.length === 0)) return { refused: "no design" };
        if (!able) return { refused: "not able" };
        if (countOn(now, at) >= limit) return { refused: "day" };
        const before = closed();
        if (before !== null) return { refused: before };
        const id = randomBytes(8).toString("hex");
        const counted = await change((held) => ({ ...held, day: { date: londonDayOf(at), count: countOn(held, at) + 1 }, open: { work: id, what: asking.what, ask: asking.ask, at: new Date(at).toISOString() } }));
        const mark = old === null ? undefined : counted.made[old.id];
        const from = mark?.of ?? null;
        const of = old === null ? null : mark === undefined ? plainAsk(old.name) : from;
        const film = old === null ? null : withoutModel(old.explanation);
        const design = opened === null ? null : forModel(opened.design);
        work = { work: id, what: asking.what, ask: asking.ask, of, from, at, taken: false, heard: at, state: "waiting", go: 0, reads: 0, film, design, already: alreadyIn(film, design), keeping: false, held: null };
        const after = closed();
        if (after !== null) {
          end(after, at);
          return { refused: after };
        }
        for (const wake of [...waiters]) wake();
        const cost = costs[asking.what === "change" ? "change" : "new"];
        return { work: id, what: asking.what, of, usd: cost.usd, most: usd, minutes: cost.minutes, left: Math.max(0, limit - counted.day.count) };
      } finally {
        starting = false;
      }
    },
    stop: (at) => end("stopped", at),
    shut: (why, at) => end(why, at),
    sweep,
    able(can) {
      able = can;
    },
    take(at) {
      sweep(at);
      seen = at;
      if (work !== null && work.taken && at - work.heard > filmLostMs) end("cut-off", at);
      if (!able || work === null || work.taken || closed() !== null) return null;
      work.taken = true;
      work.heard = at;
      return { work: work.work, what: work.what, ask: work.ask, film: work.film, design: work.design, usd };
    },
    polling(open, at) {
      polls += open ? 1 : -1;
      seen = at;
    },
    waitForWork(ms, signal) {
      if ((able && work !== null && !work.taken) || signal.aborted) return Promise.resolve();
      return new Promise((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          waiters.delete(finish);
          signal.removeEventListener("abort", finish);
          resolve();
        };
        const timer = setTimeout(finish, ms);
        waiters.add(finish);
        signal.addEventListener("abort", finish, { once: true });
      });
    },
    step(id, step, go, at) {
      const mine = current(id, at);
      if (mine === null) return false;
      Object.assign(mine, { state: step, go, heard: at });
      seen = at;
      return true;
    },
    read(id, film, at) {
      const mine = current(id, at);
      if (mine === null || mine.keeping) return "over";
      if (mine.reads >= mostReads) return "too many";
      Object.assign(mine, { reads: mine.reads + 1, held: null, heard: at });
      seen = at;
      const one = readSent(film, mine.already);
      if ("problem" in one) return { read: false, problem: one.problem };
      mine.held = { film: one.film, print: printOfFilm(one.film) };
      return { read: true, print: mine.held.print };
    },
    async keep(id, print, at) {
      const mine = current(id, at);
      if (mine === null) return "over";
      if (mine.keeping || mine.held === null || mine.held.print !== print) return "not good";
      const { film } = mine.held;
      let mark: string | null = null;
      mine.keeping = true;
      const lost = (because: string, room: boolean): Kept => {
        end("no-room", at, { because });
        return room ? "no room" : "not saved";
      };
      try {
        const saved = await store.all();
        const judged = readSent(film, mine.already);
        const again = readHeld({ ...film, name: freshName(film.name, saved.map((one) => one.name)) });
        const why = closed();
        if ("problem" in judged || "problem" in again) return "not good";
        if (why !== null) {
          mine.keeping = false;
          end(why, at);
          return "over";
        }
        if (saved.length >= mostExplanations) return lost(failedBecause["no-room"], true);
        let to = newId();
        while (saved.some((one) => one.id === to)) to = newId();
        mark = to;
        saving.add(to);
        const fresh: Mark = { at: new Date(at).toISOString(), ask: mine.ask, what: mine.what, of: mine.what === "change" ? mine.from : mine.ask, opened: null };
        await change((now) => ({ ...now, open: null, made: marking(now.made, to, fresh, saved) }));
        await store.add(again.explanation, new Date(at), to);
        end("made", at, { film: to });
        return { film: to };
      } catch (error) {
        const room = error instanceof ExplainerFull;
        if (mark !== null) {
          saving.delete(mark);
          await drop([mark]).catch(() => undefined);
        }
        return lost(room ? failedBecause["no-room"] : notKeptBecause, room);
      } finally {
        mine.keeping = false;
        if (mark !== null) saving.delete(mark);
      }
    },
    fail(id, why, at) {
      return current(id, at) !== null && end(why, at);
    },
    async view(at) {
      sweep(at);
      const now = await read();
      return {
        jarvis: polls > 0 || at - seen < jarvisNearMs,
        able,
        today: countOn(now, at),
        most: limit,
        usd,
        usual: costs,
        work: work === null ? null : { work: work.work, what: work.what, ask: work.ask, state: work.state, go: work.go, since: new Date(work.at).toISOString() },
        last: now.last !== null && now.last.ended !== "made" && at - Date.parse(now.last.at) >= failureShownMs ? null : now.last,
      };
    },
    async news(after, at) {
      const now = await read();
      const saved = await store.all().catch(() => []);
      return { seq: now.seq, quiet: options.quiet?.() === true, atHand: atHand(now, saved, at) !== null, news: now.news.filter((one) => one.seq > after) };
    },
    marks: async () => (await read()).made,
    async silence(film) {
      if (!explanationIdPattern.test(film)) return null;
      const now = await read().catch(() => null);
      if (now === null) return "unknown";
      return Object.hasOwn(now.made, film) && now.made[film].opened === null ? "unopened" : null;
    },
    async opened(film, at, watched) {
      const iso = new Date(at).toISOString();
      await change((now) => {
        const mark = Object.hasOwn(now.made, film) ? now.made[film] : undefined;
        const made = mark !== undefined && mark.opened === null ? { ...now.made, [film]: { ...mark, opened: iso } } : now.made;
        return made === now.made && !watched ? now : { ...now, made, watched: watched ? { id: film, at: iso } : now.watched };
      });
    },
    async copying(from, copy) {
      const marked: string[] = [];
      const { made } = await read();
      const saved = await store.all();
      try {
        return await copy(async (to) => {
          if (!Object.hasOwn(made, from)) return;
          marked.push(to);
          saving.add(to);
          await change((now) => ({ ...now, made: marking(now.made, to, now.made[from] ?? made[from], saved) }));
        });
      } catch (error) {
        for (const one of marked) saving.delete(one);
        if (marked.length > 0) await drop(marked).catch(() => undefined);
        throw error;
      } finally {
        for (const one of marked) saving.delete(one);
      }
    },
    damaged: () => read().then(() => false, () => true),
    settled: () => inTurn(async () => undefined),
    async forget(at) {
      end("stopped", at);
      const known = new Set(Object.keys((await read().catch(() => null))?.made ?? {}));
      const busy = new Set(saving);
      const held = new Set((await store.all()).map((one) => one.id));
      await inTurn(async () => {
        const now = await loaded().catch(() => null);
        if (now !== null && now.open === null && now.last === null && now.news.length === 0 && now.watched === null && Object.keys(now.made).length === 0) return;
        const made = without(now?.made ?? {}, (id) => known.has(id) && !busy.has(id) && !held.has(id) && !saving.has(id));
        await put({ v: 1, day: now?.day ?? { date: londonDayOf(at), count: mostFilmsADay }, seq: now?.seq ?? Math.floor(at / 1000), open: null, last: null, news: [], made, watched: null });
        bad = false;
      });
    },
  };
}
