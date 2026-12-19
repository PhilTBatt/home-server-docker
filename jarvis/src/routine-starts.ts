import { errorOf, hubAsk, lastSentenceOf, londonStamp, olderHubNote, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";
import { inTheNight } from "./modes.js";
import { dayNamed, saidDay } from "./office-days.js";
import { plainName, routinesOf, routinesPath, type Routine, type RoutineList, type RoutineMove, type RoutineTurn } from "./routines.js";
import { pause } from "./wake.js";

export type StartWhen = "today" | "tomorrow" | null;
export type StartWord = { kind: "next" } | { kind: "due" } | { kind: "skip" | "run"; id: string | null; when: StartWhen; bare?: true };
export type StartDue = { id: string; name: string; day: string; at: string; held: string | null; on?: RoutineMove["on"]; place?: string };
export type StartEvent = { kind: "routine due" } | { kind: "routine note"; line: string };
export type StartNews = { events: AsyncIterable<StartEvent>; due(): StartDue | null; waits(due: StartDue, why: string): boolean; begin(due: StartDue, signal: AbortSignal): Promise<{ routine: Routine } | { refused: string }> };
export type StartWords = { wordIn(text: string): StartWord | null; fits(word: StartWord, now: Date): boolean; act(word: StartWord, signal: AbortSignal): Promise<CodeWordReply> };
export type StartReply = { status: number; fields: Record<string, unknown> };
type Ask = (path: string, init: RequestInit, signal: AbortSignal, url: string) => Promise<StartReply>;

export const startPollMs = 15_000;
export const talkedWithinMs = 20_000;
export const thoughtWithinMs = 45_000;
export const startAskedMs = 2 * 60_000;

export const nextRoutineWords = ["what's my next routine", "what is my next routine", "what's the next routine", "what is the next routine", "when's my next routine", "when is my next routine", "which routine is next", "what routine is next", "which routine's next", "my next routine", "next routine"];
export const dueRoutineWords = ["what routines are due", "which routines are due", "what routines are due today", "which routines are due today", "what routines are due next", "what routines are coming up", "which routines are coming up", "any routines due", "any routines due today", "are any routines due", "are any routines due today", "any routines today", "what routines have i got today", "what routines start today", "which routines start today", "when do my routines start"];
export const skipNextWords = ["skip my next routine", "skip the next routine", "skip my routine today", "skip the routine today", "skip today's routine", "don't run my routine today", "don't run the routine today"];
export const notTodayWords = ["not today"];
export const runAfterAllWords = ["do run it", "do run it today", "run it after all", "do run it after all", "run it today after all", "don't skip it", "don't skip it after all"];

const skipping = /^(?:skip|don't run|do not run|don't start|do not start|not) (.+?)(?: (today|tomorrow))?$/;
const running = [/^(?:do run|don't skip|do not skip|unskip) (.+?)(?: (today|tomorrow))?(?: after all)?$/, /^run (.+?)(?: (today|tomorrow))? after all$/, /^put (.+?) back(?: on)?(?: (?:for )?(today|tomorrow))?$/];

function bareName(text: string): string {
  return plainName(text).replace(/^(?:the|my) /, "").replace(/ routine$/, "").replace(/^(?:i'm|im|i am) /, "");
}

function named(text: string, routines: readonly Routine[]): Routine | null {
  const asked = bareName(text);
  return asked === "" ? null : (routines.find((one) => bareName(one.name) === asked || bareName(requestIn(one.name)) === asked) ?? null);
}

function alone(said: string, routines: readonly Routine[]): StartWord | null {
  const request = requestIn(said);
  if (nextRoutineWords.includes(request)) return { kind: "next" };
  if (dueRoutineWords.includes(request)) return { kind: "due" };
  if (skipNextWords.includes(request)) return { kind: "skip", id: null, when: request.includes("next") ? null : "today" };
  const wanted = request.replace(/^never ?mind /, "");
  const asking = /\?\s*$/.test(said);
  if (notTodayWords.includes(request)) return asking ? null : { kind: "skip", id: null, when: "today", bare: true };
  if (runAfterAllWords.includes(wanted)) return asking ? null : { kind: "run", id: null, when: null, bare: true };
  const skip = skipping.exec(request);
  const skipped = skip === null ? null : named(skip[1], routines);
  if (skip !== null && skipped !== null) return { kind: "skip", id: skipped.id, when: (skip[2] ?? null) as StartWhen };
  for (const pattern of running) {
    const run = pattern.exec(wanted);
    const back = run === null ? null : named(run[1], routines);
    if (run !== null && back !== null) return { kind: "run", id: back.id, when: (run[2] ?? null) as StartWhen };
  }
  return null;
}

export function startWordIn(said: string, routines: readonly Routine[]): StartWord | null {
  const whole = alone(said, routines);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  const word = last === null ? null : alone(last, routines);
  return word !== null && "bare" in word ? null : word;
}

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });

function isWhen(turn: RoutineTurn, when: StartWhen, now: Date): boolean {
  if (when === null) return true;
  return turn.day === dayKey.format(saidDay(when, now).when === "today" ? now : new Date(Date.parse(`${dayKey.format(now)}T12:00:00Z`) + 86_400_000));
}

export function startTurn(word: StartWord & { kind: "skip" | "run" }, routines: readonly Routine[], now: Date): { routine: Routine; turn: RoutineTurn } | null {
  const turns = routines
    .filter((one) => word.id === null || one.id === word.id)
    .flatMap((one) => (word.kind === "skip" ? [one.next ?? null] : (one.skipped ?? [])).flatMap((turn) => (turn === null || !isWhen(turn, word.when, now) ? [] : [{ routine: one, turn }])));
  return turns.sort((one, other) => `${one.turn.day} ${one.turn.at}`.localeCompare(`${other.turn.day} ${other.turn.at}`))[0] ?? null;
}

function laterTurn(word: StartWord & { kind: "skip" | "run" }, routines: readonly Routine[], now: Date): { routine: Routine; turn: RoutineTurn } | null {
  const routine = word.kind === "skip" && word.when === "tomorrow" ? routines.find((one) => one.id === word.id) : undefined;
  if (!routine?.next) return null;
  const turn = { day: dayKey.format(new Date(Date.parse(`${dayKey.format(now)}T12:00:00Z`) + 86_400_000)), at: routine.next.at, when: "tomorrow" };
  return routine.next.day < turn.day && isWhen(turn, word.when, now) ? { routine, turn } : null;
}

function notDueSay(routine: Routine, when: StartWhen, now: Date): string {
  return `${plainSpoken(routine.name)} isn't due${when === null ? " to start itself" : ` ${askedWhen(when, now)}`}.`;
}

function spokenWhen(turn: RoutineTurn, now: Date, said: StartWhen = null): string {
  const unclear = said === null && inTheNight(londonStamp(now).slice(11)) && (turn.when === "tomorrow" || (turn.when === "today" && !inTheNight(turn.at)));
  if (said === "tomorrow" || unclear) return `on ${dayNamed(turn.day, turn.when)}`;
  return turn.when === "today" || turn.when === "tomorrow" ? turn.when : `on ${turn.when}`;
}

function startsSaid(turn: RoutineTurn, now: Date, said: StartWhen = null): string {
  return `${spokenWhen(turn, now, said)} at ${turn.at}`;
}

export const startsFailedSay = "I couldn't get to your routines.";
export const noneStartSay = "None of your routines start themselves. You can set when one does on your phone, at Routines.";
export const noNextSay = "None of your routines are due in the next two weeks.";
export const nothingSkippedSay = "Nothing's been skipped.";
export const tooLateSay = "That one's changed since, so I've left it. Ask me what's next.";

export function startingSay(name: string): string {
  return `Starting ${plainSpoken(name)}.`;
}

export function moveWords(move: RoutineMove): string {
  if (move.on === "home") return "when you get home";
  return `when you ${move.on === "leave" ? "leave" : "get to"} ${move.name ?? "one of your places"}`;
}

export function whyStarts(due: Pick<StartDue, "at" | "on" | "place">): string {
  return `that routine starts itself ${due.on === undefined ? `at ${due.at}` : moveWords({ on: due.on, ...(due.place === undefined ? {} : { name: due.place }) })}, as you set on your phone`;
}

export function noTurnSay(name: string, move: RoutineMove): string {
  return `${name} starts ${moveWords(move)}, not at a set time, so there's no turn to skip.`;
}

function plainSpoken(name: string): string {
  return name.replace(/[.!?]+$/, "");
}

export function nextSay(routines: readonly Routine[], now: Date, most: number): string {
  const moving = routines.flatMap((one) => (one.move ? [` ${plainSpoken(one.name)} starts ${moveWords(one.move)}.`] : [])).slice(0, most).join("");
  if (routines.every((one) => one.next === undefined)) return moving === "" ? noneStartSay : moving.trim();
  const due = routines.flatMap((one) => (one.next ? [{ name: plainSpoken(one.name), turn: one.next }] : [])).sort((one, other) => `${one.turn.day} ${one.turn.at}`.localeCompare(`${other.turn.day} ${other.turn.at}`));
  const skipped = routines.filter((one) => (one.skipped ?? []).some((turn) => isWhen(turn, "today", now))).map((one) => ` ${plainSpoken(one.name)} is skipped today.`).join("");
  if (due.length === 0) return `${noNextSay}${skipped}${moving}`;
  const shown = due.slice(0, most).map((one) => `${one.name}, ${startsSaid(one.turn, now)}`);
  return `Next is ${shown.join(", then ")}.${skipped}${moving}`;
}

function askedWhen(when: "today" | "tomorrow", now: Date): string {
  return when === "today" ? when : `on ${saidDay(when, now).name}`;
}

export function startsDo(word: StartWord, now: Date): string {
  if (word.kind === "next" || word.kind === "due") return "say which routine starts itself next, and when";
  const when = word.when === null ? "" : ` ${askedWhen(word.when, now)}`;
  return word.kind === "skip" ? `skip a routine that was due to start itself${when}` : `let the routine you skipped start itself${when} after all`;
}

export function createStartWords(token: string, list: RoutineList & { refresh(): Promise<void> }, options: { url?: string; ask?: Ask; now?: () => Date; places?: boolean } = {}): StartWords {
  const ask = options.ask ?? hubAsk;
  const now = options.now ?? (() => new Date());
  const url = options.url ?? hubApiUrl;
  return {
    wordIn: (text) => startWordIn(text, list.list()),
    fits: (word, at) => !("bare" in word) || startTurn(word, list.list(), at) !== null,
    async act(word, signal) {
      const headers = { Authorization: `Bearer ${token}` };
      try {
        const read = await ask(routinesPath(options.places === true), { headers }, signal, url);
        const routines = read.status === 200 ? routinesOf(read.fields.routines) : null;
        if (routines === null) return { say: failed(startsFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(read.fields, read.status)}` };
        if (word.kind === "next" || word.kind === "due") return { say: nextSay(routines, now(), word.kind === "next" ? 1 : 3) };
        const later = laterTurn(word, routines, now());
        const found = startTurn(word, routines, now()) ?? later;
        if (found === null) {
          if (word.kind === "run") return { say: nothingSkippedSay };
          const one = routines.find((routine) => routine.id === word.id);
          if (one?.move !== undefined) return { say: noTurnSay(plainSpoken(one.name), one.move) };
          return { say: one === undefined ? nextSay(routines, now(), 1) : notDueSay(one, word.when, now()) };
        }
        const { routine, turn } = found;
        const name = plainSpoken(routine.name);
        const path = `/routines/${routine.id}/skip`;
        const skip = word.kind === "skip";
        const { status, fields } = await ask(path, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ day: turn.day, skip }) }, signal, url);
        await list.refresh();
        if (status === 409) return { say: later !== null && /^It isn't due/.test(errorOf(fields, status)) ? notDueSay(routine, word.when, now()) : tooLateSay, note: `the hub said: ${errorOf(fields, status)}` };
        if (status !== 200) return { say: failed(startsFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
        const back = `${name} starts ${startsSaid(turn, now(), word.when)} after all.`;
        const off = `${name.replace(/^./, (letter) => letter.toUpperCase())} won't start ${spokenWhen(turn, now(), word.when)}.`;
        return { say: skip ? `${off} Say do run it to put it back.` : back.replace(/^./, (letter) => letter.toUpperCase()), did: { what: `${skip ? "skipped" : "put back"} ${name} ${spokenWhen(turn, now(), word.when)}`, undo: { kind: "hub", steps: [{ method: "POST", path, body: { day: turn.day, skip: !skip } }], say: skip ? back : off } } };
      } catch (error) {
        return { say: failed(startsFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
      }
    },
  };
}

export const startsOffNote = `routines: ${olderHubNote("them")}, and until then none start themselves`;
export const startsOldHubNote = "routines: this hub can't say which are due yet, so rebuild it with docker compose up --build --wait api";
export const startsBackNote = "routines: the hub is answering again";

export function startsUnreachableNote(why: string): string {
  return `routines: couldn't ask the hub which are due (${why}), so trying again every ${startPollMs / 1000} seconds`;
}

export function startWaitsNote(due: StartDue, why: string): string {
  return `the routine "${due.name}" is due (${due.at}) and waits for now: ${why}`;
}

export function startLetGoNote(due: StartDue, why: string): string {
  return `the routine "${due.name}", due at ${due.at}, didn't start: it waited (${why}) until its ten minutes were up, or was skipped`;
}

function dueOf(fields: Record<string, unknown>): StartDue | null | "unreadable" {
  const { due } = fields;
  if (due === null) return null;
  if (typeof due !== "object" || Array.isArray(due)) return "unreadable";
  const { id, name, day, at, held, on, place } = due as Record<string, unknown>;
  if (typeof id !== "string" || typeof name !== "string" || typeof day !== "string" || typeof at !== "string" || (held !== null && typeof held !== "string")) return "unreadable";
  if ((on !== undefined && on !== "home" && on !== "leave" && on !== "arrive") || (place !== undefined && typeof place !== "string")) return "unreadable";
  return { id, name, day, at, held, ...(on === undefined ? {} : { on }), ...(typeof place === "string" && on !== undefined ? { place } : {}) };
}

function keyOf(due: StartDue): string {
  return `${due.id} ${due.day} ${due.at}`;
}

export function watchStarts(deps: { token: string; signal: AbortSignal; fresh?: () => void; url?: string; ask?: Ask; pollMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void>; places?: boolean }): StartNews {
  const ask = deps.ask ?? hubAsk;
  const url = deps.url ?? hubApiUrl;
  const wait = deps.wait ?? pause;
  const headers = { Authorization: `Bearer ${deps.token}` };
  const started = new Set<string>();
  let waiting: StartDue | null = null;
  let held: { key: string; why: string } | null = null;
  async function* events(): AsyncGenerator<StartEvent> {
    let failing: string | null = null;
    while (!deps.signal.aborted) {
      let why: string | null = null;
      let next: StartDue | null | undefined;
      deps.fresh?.();
      try {
        const { status, fields } = await ask(routinesPath(deps.places === true, "/routines/due"), { headers }, deps.signal, url);
        const read = status === 200 ? dueOf(fields) : null;
        if (status === 404) why = typeof fields.error === "string" && /switched off/i.test(fields.error) ? startsOffNote : startsOldHubNote;
        else if ((status !== 200 && status !== 403) || read === "unreadable") why = startsUnreachableNote(status === 200 ? "its answer couldn't be read" : errorOf(fields, status));
        else if (status === 200) next = read;
      } catch (error) {
        if (deps.signal.aborted) return;
        why = startsUnreachableNote(reasonOf(error));
      }
      if (next !== undefined) {
        if (failing !== null) yield { kind: "routine note", line: startsBackNote };
        failing = null;
        const before = waiting;
        waiting = next === null || started.has(keyOf(next)) ? null : next;
        if (before !== null && held?.key === keyOf(before) && (waiting === null || keyOf(waiting) !== keyOf(before))) yield { kind: "routine note", line: startLetGoNote(before, held.why) };
        if (waiting !== null) yield { kind: "routine due" };
      }
      if (why !== null && why !== failing) yield { kind: "routine note", line: why };
      if (why !== null) failing = why;
      await wait(deps.pollMs ?? startPollMs, deps.signal).catch(() => {});
    }
  }
  return {
    events: events(),
    due: () => waiting,
    waits(due, why) {
      const first = held?.key !== keyOf(due) || held.why !== why;
      held = { key: keyOf(due), why };
      return first;
    },
    async begin(due, signal) {
      try {
        const { status, fields } = await ask(`/routines/${due.id}/started`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ day: due.day, at: due.at }) }, signal, url);
        const routine = status === 200 ? (routinesOf([fields.routine])?.[0] ?? null) : null;
        if (routine === null) return { refused: status === 200 ? "the hub's answer couldn't be read" : errorOf(fields, status) };
        started.add(keyOf(due));
        waiting = null;
        return { routine };
      } catch (error) {
        return { refused: `couldn't reach the hub: ${reasonOf(error)}` };
      }
    },
  };
}
