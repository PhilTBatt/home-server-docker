import { cacheControl } from "./cache.js";
import { applyEdits, designGiven, readFilmAnswer } from "./film-answer.js";
import type { FilmClaude, Replied, Turn } from "./film-claude.js";
import { mostFilmBytes, wholeDesign, type Film, type FilmFailure, type FilmRequest, type FilmStep, type HubRead } from "./film-desk.js";
import { filmSystem, firstAsk, lastGo, lookAsk, problemAsk } from "./film-guide.js";
import { lookUpFacts, type FilmSource } from "./film-look-up.js";
import { problems, type Worked } from "./film-working.js";
import { pause } from "./wake.js";

export const mostAnswers = 8;
export const mostChecks = 6;
export const firstFilm = { think: 12_000, maxTokens: 32_000 } as const;
export const mending = { think: 6_000, maxTokens: 12_000 } as const;
export const mostWorkings = 2;
export const mostNonsense = 3;
export const mostLastLooks = 2;
export const mostSources = 12;
export const makerTimes = { all: 28 * 60_000, draw: 10 * 60_000, mend: 5 * 60_000, claudeAgain: 30_000, hubAgain: 10_000, hubAway: 4 * 60_000 } as const;

export const goodTooEarly = "Good doesn't count yet: this film has to have been checked with nothing found wrong, and you have to have looked at its pictures. Put right what's wrong first.";
export const drawItYourself = '"from" has to hold a whole design that you draw yourself, as {"design":{...}}. A ready-made one can\'t be looked up here.';
export const addressInIt = "There's a web address in it. A film holds none, not even in its words, and its sources are added for you.";
export const nothingChanged = "That leaves the film exactly as it was, so there was nothing new to check.";
export const noFilmYet = 'There\'s no film to edit yet. Send a whole one, as {"film":{...}}.';
export const tooLongToArrive = "The answer was longer than there's room for, so it stopped part-way and none of it was kept. Send edits, or a film with fewer moments and parts.";
export const nothingSaid = "The answer was empty.";
export const sizesGuessed = "No page about this could be read, so its sizes are guessed and how it works is from general knowledge.";
export const mostNotes = 8;
export const whereThePicturesAre = "The pictures are at the very end of everything said here, and only ever those of the last film that was worked out: older ones are taken away.";
export const onlyGoodNow = 'No more changes can be taken, so none were made: the film stands as it was worked out, with nothing called wrong. If its pictures show somebody truly how the thing works, answer {"good":true}. If they don\'t, answer {"cannot":"not-good"}: nothing is saved, and the owner is told so.';

export const oneMoreChange = 'Only one more change can be checked. If this film already shows somebody truly how the thing works, answer {"good":true}. If you do change it and that comes out worse, this one is gone back to.';
export const goneBack = "There's no room for another change, so the changes since have been taken back. The film is again the last one that had nothing called wrong, and the rest of this is about that one.";

export const checkHeldUp = "The check was held up too many times to finish.";

export type MakerTimes = { [Name in keyof typeof makerTimes]: number };
export type Made = ({ keep: string } | { failed: FilmFailure }) & { goes: number; checks: number };
export type MakerDeps = {
  claude: FilmClaude;
  step: (step: FilmStep, go: number) => Promise<void>;
  read: (film: Film, signal: AbortSignal) => Promise<{ status: number; read: HubRead | null }>;
  work: (film: Film, signal: AbortSignal) => Promise<Worked | "busy" | "cut off">;
  signal: AbortSignal;
  lookUp?: typeof lookUpFacts;
  now?: () => number;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
  times?: Partial<MakerTimes>;
};

type Whole = Extract<Worked, { ok: true }>;
type Still = Whole["stills"][number];
type Checked = { problem: string } | { print: string; worked: Whole };
type Clean = Pick<Whole, "say" | "notes" | "stills"> & { film: Film };
type Block = { type: string; [field: string]: unknown };
type Said = { role: "user"; words: string[] } | { role: "assistant"; text: string };

const address = /:\/\/|\bwww\./i;

function picturesOf(stills: readonly Still[], whose: string): Block[] {
  return stills.flatMap((one, k) => [
    { type: "text", text: `Picture ${k + 1} of ${whose}, moment by moment: ${one.moments.join(", ")}` },
    { type: "image", source: { type: "base64", media_type: "image/png", data: one.png } },
  ]);
}

export function createFilmTalk() {
  const said: Said[] = [];
  let pictures: Block[] = [];
  return {
    ask(words: readonly string[], stills: readonly Still[] | null = null, whose = "the last film that was worked out") {
      if (stills !== null) pictures = picturesOf(stills, whose);
      const last = said.at(-1);
      if (last?.role === "user") last.words.push(...words);
      else said.push({ role: "user", words: [...words] });
    },
    answered(text: string) {
      said.push({ role: "assistant", text });
    },
    turns(): Turn[] {
      return said.map((one, k) => {
        if (one.role === "assistant") return { role: "assistant", content: [{ type: "text", text: one.text }] };
        const newest = k === said.length - 1;
        const words = one.words.map((text, n): Block => ({ type: "text", text, ...(newest && n === one.words.length - 1 ? { cache_control: cacheControl("1h") } : {}) }));
        return { role: "user", content: newest ? [...words, ...pictures] : words };
      });
    },
  };
}

function fits(source: FilmSource): boolean {
  return source.title.trim() !== "" && source.title.length <= 120 && source.url.startsWith("https://");
}

export function lastLook(look: { say: readonly string[]; notes: readonly string[]; stills: number }): string {
  const lines = (all: readonly string[]) => all.map((one) => `- ${JSON.stringify(one)}`).join("\n");
  return [
    "It was worked out, and the checker found nothing wrong. No more changes can be taken after this, so all that's left is to say whether it's kept.",
    ...(look.notes.length === 0 ? [] : [`Worth knowing, as data:\n${lines(look.notes)}`]),
    ...(look.say.length === 0 ? [] : [`What each run did, as data:\n${lines(look.say)}`]),
    `Now LOOK at the ${look.stills === 1 ? "picture" : `${look.stills} pictures`} at the end, one at a time, as somebody who's never seen the thing. Does each show what its words say, with the part they name in plain sight?`,
    'If they show somebody truly how the thing works, answer {"good":true}, even if something small could be better. If they don\'t, answer {"cannot":"not-good"}: nothing is saved, and the owner is told so.',
  ].join("\n\n");
}

function checkersFault(problem: string): boolean {
  return problem === problems.start || problem.startsWith(checkHeldUp) || problem.includes("host/hub-build.sh");
}

function wordsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return typeof value === "object" && value !== null ? Object.values(value).flatMap(wordsIn) : [];
}

function noted(notes: unknown): unknown {
  if (notes === undefined) return [sizesGuessed];
  return !Array.isArray(notes) || notes.includes(sizesGuessed) ? notes : [...notes.slice(0, mostNotes - 1), sizesGuessed];
}

type Settling = { request: FilmRequest; before: Film | null; sources: unknown; guessed: boolean };

function settled(sent: Film, { request, before, sources, guessed }: Settling): { film: Film; problem: string | null } {
  const { sources: _theirs, from, ...rest } = sent;
  const asBefore = from === undefined || (typeof from === "object" && from !== null && (from as { design?: unknown }).design === designGiven);
  const own = request.design !== null ? { design: request.design } : asBefore && before !== null ? before.from : from;
  const film: Film = { ...rest, from: own, ...(guessed ? { notes: noted(rest.notes) } : {}), ...(sources === undefined ? {} : { sources }) };
  if (typeof own !== "object" || own === null || Object.keys(own).join() !== "design" || !wholeDesign((own as { design?: unknown }).design)) return { film, problem: drawItYourself };
  const his = new Set(wordsIn([{ ...request.film, sources: null }, request.design]));
  if (wordsIn([rest, own]).some((words) => address.test(words) && !his.has(words))) return { film, problem: addressInIt };
  const size = Buffer.byteLength(JSON.stringify(film));
  return { film, problem: size > mostFilmBytes ? `It's ${Math.ceil(size / 1024)} KB, and ${mostFilmBytes / 1024} KB is the most a film can be.` : null };
}

export async function makeFilm(request: FilmRequest, deps: MakerDeps): Promise<Made> {
  const times: MakerTimes = { ...makerTimes, ...deps.times };
  const now = deps.now ?? (() => performance.now());
  const wait = deps.wait ?? pause;
  const began = now();
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), times.all);
  const signal = AbortSignal.any([deps.signal, late.signal]);
  let goes = 0;
  let checks = 0;
  const ended = (failed: FilmFailure): Made => ({ failed: deps.signal.aborted ? "cut-off" : late.signal.aborted ? "too-slow" : failed, goes, checks });

  const readBy = async (film: Film): Promise<HubRead | FilmFailure> => {
    let awaySince: number | null = null;
    while (true) {
      const { status, read } = await deps.read(film, signal).catch(() => ({ status: 0, read: null }));
      if (signal.aborted) return "cut-off";
      if (read !== null) return read;
      if (status === 404) return "stopped";
      if (status === 423) return "locked";
      if (status === 429) return "not-good";
      awaySince ??= now();
      if (now() - awaySince >= times.hubAway) return "cut-off";
      await wait(times.hubAgain, signal).catch(() => {});
      if (signal.aborted) return "cut-off";
    }
  };

  const checkOn = async (film: Film): Promise<Checked | FilmFailure> => {
    const read = await readBy(film);
    if (typeof read === "string") return read;
    if (!read.read) return { problem: read.problem };
    checks++;
    for (let tries = 0; tries < mostWorkings; tries++) {
      const worked = await deps.work(film, signal);
      if (signal.aborted) return "cut-off";
      if (typeof worked !== "string" && (worked.ok || !checkersFault(worked.problem))) return worked.ok ? { print: read.print, worked } : { problem: worked.problem };
      await wait(times.hubAgain, signal).catch(() => {});
      if (signal.aborted) return "cut-off";
    }
    return "cut-off";
  };

  const goOn = async (): Promise<Made> => {
    const system = filmSystem();
    let facts: string | null = null;
    let pages: FilmSource[] = [];
    let busy = false;
    if (request.what === "new") {
      await deps.step("looking up", 1);
      if (signal.aborted) return ended("cut-off");
      const look = () => (deps.lookUp ?? lookUpFacts)({ ask: request.ask, what: request.what }, { claude: deps.claude, signal });
      let found = await look();
      if (found.failed === "claude-failed" && !signal.aborted) {
        busy = true;
        await wait(times.claudeAgain, signal).catch(() => {});
        if (signal.aborted) return ended("cut-off");
        found = await look();
      }
      if (signal.aborted) return ended("cut-off");
      if (found.failed === "claude-failed") return ended("claude-failed");
      facts = found.facts;
      pages = found.sources.filter(fits).slice(0, mostSources);
    }
    const sources = request.film !== null ? request.film.sources : pages.length === 0 ? undefined : pages;
    const guessed = request.what === "new" && pages.length === 0;
    const talk = createFilmTalk();
    let film: Film | null = request.film;
    let seen = film === null ? null : JSON.stringify(settled(film, { request, before: null, sources, guessed }).film);
    let good: string | null = null;
    let next: string[] | null = [firstAsk({ what: request.what, ask: request.ask, film: request.film, design: request.design, facts, sources: pages })];
    let stills: Still[] | null = null;
    let step: FilmStep = "drawing";
    let short = false;
    let cut = false;
    let clean: Clean | null = null;
    let nonsense = 0;
    let lastLooks = 0;
    let drawing = true;
    const mendsLeft = () => Math.min(mostAnswers - goes - 1, mostChecks - checks);
    const nextGo = () => ({ n: goes + 1, most: mostAnswers });

    while (true) {
      const canMend = mendsLeft() >= 1;
      const back: Clean | null = good === null && !canMend && goes < mostAnswers ? clean : null;
      if (back !== null) {
        const read = await readBy(back.film);
        if (typeof read === "string") return ended(read);
        if (!read.read) return ended("not-good");
        good = read.print;
        film = back.film;
        stills = back.stills;
        step = "looking at it";
        lastLooks = mostLastLooks - 1;
        next = [goneBack, lastLook({ say: back.say, notes: back.notes, stills: back.stills.length })];
      }
      if (good === null && !canMend) return ended("not-good");
      if (next !== null) {
        if (!canMend && ++lastLooks > mostLastLooks) return ended("not-good");
        if (!canMend && stills === null) next = [onlyGoodNow];
        const last = mendsLeft() === 1 ? [good === null ? lastGo : oneMoreChange] : [];
        talk.ask([...next, ...last], stills, back === null ? undefined : "the film that's been gone back to");
        drawing = film === null || short || goes === 0;
        stills = null;
      }
      goes++;
      await deps.step(step, goes);
      if (signal.aborted) return ended("cut-off");
      const limit = Math.min(drawing ? times.draw : times.mend, times.all - (now() - began));
      if (limit <= 0) return ended("too-slow");
      const reply: Replied = await deps.claude({ step, system, turns: talk.turns(), ...(drawing ? firstFilm : mending), ms: Math.ceil(limit) }, signal);
      if (signal.aborted) return ended("cut-off");
      if (step === "drawing" && film !== null) step = "mending";

      if (reply.stop === "refusal") return ended("not-safe");
      if (reply.failed === "cut-off" && !cut) {
        cut = true;
        next = null;
        continue;
      }
      if (reply.failed === "claude-failed" && !busy) {
        busy = true;
        next = null;
        goes--;
        await wait(times.claudeAgain, signal).catch(() => {});
        if (signal.aborted) return ended("cut-off");
        continue;
      }
      if (reply.failed !== null) return ended(reply.failed);
      short = reply.stop === "max_tokens";
      if (short) {
        next = [problemAsk(tooLongToArrive, nextGo())];
        continue;
      }
      if (reply.text === null || reply.text.trim() === "") {
        if (++nonsense === mostNonsense) return ended("bad-answer");
        next = [problemAsk(nothingSaid, nextGo())];
        continue;
      }
      talk.answered(reply.text);

      const answer = readFilmAnswer(reply.text);
      if ("problem" in answer) {
        if (++nonsense === mostNonsense) return ended("bad-answer");
        next = [problemAsk(answer.problem, nextGo())];
        continue;
      }
      nonsense = 0;
      if (answer.kind === "cannot") return ended(answer.why === "not-safe" ? "not-safe" : "not-good");
      if (answer.kind === "good") {
        if (good !== null) return { keep: good, goes, checks };
        next = [problemAsk(goodTooEarly, nextGo())];
        continue;
      }
      if (!canMend) {
        next = [onlyGoodNow];
        continue;
      }
      let sent: Film;
      if (answer.kind === "film") sent = answer.film;
      else {
        if (film === null) {
          next = [problemAsk(noFilmYet, nextGo())];
          continue;
        }
        const edited = applyEdits(film, answer.edits);
        if ("problem" in edited) {
          next = [problemAsk(edited.problem, nextGo())];
          continue;
        }
        sent = edited.film;
      }
      const made = settled(sent, { request, before: film, sources, guessed });
      const text = JSON.stringify(made.film);
      if (text === seen) {
        next = [problemAsk(nothingChanged, nextGo())];
        continue;
      }
      film = made.film;
      seen = text;
      good = null;
      step = "mending";
      if (made.problem !== null) {
        next = [problemAsk(made.problem, nextGo())];
        continue;
      }
      await deps.step("checking", goes);
      if (signal.aborted) return ended("cut-off");
      const checked = await checkOn(film);
      if (typeof checked === "string") return ended(checked);
      if ("problem" in checked) {
        next = [problemAsk(checked.problem, nextGo())];
        continue;
      }
      const { say, wrong, notes } = checked.worked;
      stills = checked.worked.stills;
      good = wrong.length === 0 && stills.length > 0 ? checked.print : null;
      if (good !== null) clean = { film, say, notes, stills };
      step = good === null ? "mending" : "looking at it";
      const told = good !== null && mendsLeft() < 1 ? lastLook({ say, notes, stills: stills.length }) : lookAsk({ good: good !== null, say, wrong, notes, stills: stills.length }, nextGo());
      next = [told, ...(stills.length === 0 ? [] : [whereThePicturesAre])];
    }
  };

  try {
    return await goOn();
  } catch {
    return ended("claude-failed");
  } finally {
    clearTimeout(timer);
  }
}
