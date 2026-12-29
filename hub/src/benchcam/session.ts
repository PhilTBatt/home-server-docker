import type { Found } from "./board-find.js";
import type { FlatBoard, Spot } from "./flat.js";
import { againWords, awayWords, closedWords, finishedWords, idleWords, lookFailedWords, lookingWords, offlineWords, photoDoneWords, photoFailedWords, stoppedWords, takenWords, unfitWords } from "./page-words.js";
import type { BenchAsk, CameraState, Pointed, RailsNow, SeenPost, SeenReply, SeeTrouble, StepNow, StepVerdict } from "./types.js";
import { surelySaid } from "./verdict.js";
import { isChecked } from "./watch.js";
import { briefStep, byTouch, lookingCloser, lookDayFull, lookOff, openedWith, thatsIt, troubles } from "./words.js";

export type Phase = "loading" | "shut" | "empty" | "ready" | "starting" | "running" | "stopped";
export type Screen = "taps" | "fitting" | "confirm" | "step" | "photo";
export type By = "taps" | "marks" | "follow";
export type Tapped = NonNullable<SeenPost["tapped"]>["what"];
export type Tone = "good" | "wrong" | "unsure" | "plain";
export type Said = { words: string; tone: Tone; at: number; past?: true };
export type LookAsk = Exclude<BenchAsk, "point">;
export type Plan = { title: string; step: number; of: number };
export type Outbox = { verdict: SeenPost["verdict"]; tapped: NonNullable<SeenPost["tapped"]>[]; answer: SeenPost["answer"] };

export type Session = {
  phase: Phase;
  words: string;
  login: boolean;
  taken: boolean;
  plan: Plan | null;
  step: StepNow | null;
  waiting: boolean;
  finishedAt: number | null;
  taking: boolean;
  camera: CameraState;
  board: FlatBoard;
  chosen: boolean;
  taps: Spot[];
  found: Found | null;
  agreed: boolean;
  again: boolean;
  trouble: SeeTrouble | null;
  lostAt: number | null;
  touched: number;
  steppedAt: number;
  awayAt: number | null;
  restarted: number;
  said: Said | null;
  unsure: number;
  unsureAt: number;
  looked: boolean;
  lookedOver: boolean;
  lookingSince: number | null;
  looks: SeenReply["looks"];
  jarvis: SeenReply["jarvis"];
  wanted: boolean;
  line: { n: number; say: string } | null;
  asked: string | null;
  lookingFor: string | null;
  outbox: Outbox;
};

export type Effect =
  | { do: "open"; take: boolean }
  | { do: "close" }
  | { do: "restart"; reopen: boolean }
  | { do: "post" }
  | { do: "sound" }
  | { do: "step"; step: StepNow | null; carried: boolean }
  | { do: "fit"; board: FlatBoard; taps: Spot[] }
  | { do: "unfit"; board: FlatBoard }
  | { do: "photo" }
  | { do: "point"; ask: string | null }
  | { do: "look"; ask: LookAsk; by: "itself" | "asked"; request: string | null; key: number | null };

export type SessionEvent =
  | { on: "opened"; plan: Plan | null; board: FlatBoard | null }
  | { on: "shut"; words: string; login: boolean }
  | { on: "start"; now: number; take?: boolean }
  | { on: "live"; now: number }
  | { on: "stop"; words?: string; login?: boolean; taken?: boolean }
  | { on: "board"; board: FlatBoard }
  | { on: "tap"; now: number; at: Spot }
  | { on: "untap" }
  | { on: "unfit"; trouble: SeeTrouble | null; now: number }
  | { on: "seen"; now: number; found: Found | null; by: By; trouble: SeeTrouble | null; moving: boolean }
  | { on: "agree"; now: number }
  | { on: "again"; now: number }
  | { on: "verdict"; now: number; id: string; verdict: StepVerdict; words: string }
  | { on: "press"; now: number; what: Tapped }
  | { on: "photo"; now: number; yes: boolean }
  | { on: "photographed"; ok: boolean }
  | { on: "point"; now: number }
  | { on: "pointed"; now: number; ask: string | null; pointed: Pointed | null; cannot: string | null; words: string; right: boolean }
  | { on: "look"; now: number; ask: LookAsk }
  | { on: "looked"; now: number; ok: boolean; words: string; cannot: "no-board" | null }
  | { on: "posted"; now: number; sent: Outbox; reply: SeenReply }
  | { on: "refused"; now: number; status: number; sent: Outbox; words: string; taken: boolean; ended: string | null }
  | { on: "clock"; now: number };

export type Next = { state: Session; effects: Effect[] };

export const lostAfterMs = 1_500;
export const tapAgainAfterMs = 8_000;
export const idleMs = 20 * 60_000;
export const awayMs = 60_000;
export const lookWaitMs = 60_000;
export const photoWaitMs = 60_000;
export const mostRestarts = 3;
export const unsureApartMs = 2_000;
export const tickShownMs = 4_000;
export const doneApartMs = 700;
export const restartable: readonly (string | null)[] = [null, "none", "quiet"];
export const mostWaitingTaps = 4;
export const emptyOutbox: Outbox = { verdict: null, tapped: [], answer: null };
export const noLooks: SeenReply["looks"] = { on: false, usedToday: 0, most: 60, thisBuild: 0 };

export const newSession: Session = {
  phase: "loading",
  words: "",
  login: false,
  taken: false,
  plan: null,
  step: null,
  waiting: false,
  finishedAt: null,
  taking: false,
  camera: "off",
  board: "half",
  chosen: false,
  taps: [],
  found: null,
  agreed: false,
  again: false,
  trouble: null,
  lostAt: null,
  touched: 0,
  steppedAt: 0,
  awayAt: null,
  restarted: 0,
  said: null,
  unsure: 0,
  unsureAt: 0,
  looked: false,
  lookedOver: false,
  lookingSince: null,
  looks: noLooks,
  jarvis: { here: true, muted: null },
  wanted: false,
  line: null,
  asked: null,
  lookingFor: null,
  outbox: emptyOutbox,
};

export function onBoard(state: Pick<Session, "step">): boolean {
  return state.step !== null && state.step.board !== null;
}

export function screenOf(state: Session): Screen {
  if (state.finishedAt !== null) return "photo";
  if (!onBoard(state) || state.agreed) return "step";
  if (state.found !== null) return "confirm";
  return state.taps.length >= 4 ? "fitting" : "taps";
}

export function cornersOf(board: FlatBoard): string[] {
  const last = board === "half" ? 30 : 63;
  return ["j1", `j${last}`, `a${last}`, "a1"];
}

export function canLook(state: Session): boolean {
  return state.looks.on && state.looks.usedToday < state.looks.most && state.lookingSince === null && state.camera !== "off" && (!onBoard(state) || state.found !== null);
}

export function outboxEmpty(outbox: Outbox): boolean {
  return outbox.verdict === null && outbox.tapped.length === 0 && outbox.answer === null;
}

export function railsOf({ rails, railsSeen }: Pick<Found, "rails" | "railsSeen">): RailsNow {
  return { top: railsSeen.top ? rails.top : null, bottom: railsSeen.bottom ? rails.bottom : null };
}

export function postOf(state: Session, session: string): SeenPost {
  return { session, camera: state.camera, trouble: state.trouble, board: state.board, rails: state.agreed && state.found !== null ? railsOf(state.found) : null, verdict: state.outbox.verdict, tapped: state.outbox.tapped[0] ?? null, answer: state.outbox.answer };
}

export function sameStep(was: StepNow | null, now: StepNow | null): boolean {
  if (was === null || now === null) return was === now;
  return was.id === now.id && was.title === now.title && was.board === now.board && was.kind === now.kind && JSON.stringify(was.mark) === JSON.stringify(now.mark);
}

const same = (state: Session): Next => ({ state, effects: [] });

function ended(state: Session, words: string, more: Partial<Session> = {}): Next {
  const live = state.phase === "running" || state.phase === "starting";
  return { state: { ...state, phase: "stopped", words, login: false, taken: false, camera: "off", finishedAt: null, taking: false, taps: [], agreed: false, again: false, trouble: null, lostAt: null, awayAt: null, said: null, lookingSince: null, outbox: emptyOutbox, ...more }, effects: live ? [{ do: "close" }] : [] };
}

function asking(state: Session, words: string, now: number): Session {
  return { ...state, agreed: false, found: null, taps: [], again: state.agreed, lostAt: null, camera: state.agreed ? "lost" : "finding", said: { words, tone: "plain", at: now } };
}

function look(state: Session, now: number, ask: LookAsk, by: "itself" | "asked", lookingFor: string | null): Next {
  return { state: { ...state, lookingSince: now, lookingFor, touched: now, said: { words: by === "itself" ? lookingCloser : lookingWords, tone: "plain", at: now } }, effects: [{ do: "look", ask, by, request: null, key: state.step?.key ?? null }] };
}

function unlooked(state: Session, event: Extract<SessionEvent, { on: "looked" }>): Next {
  const next: Session = { ...state, lookingSince: null, lookingFor: null, said: { words: event.words === "" ? lookFailedWords : event.words, tone: "unsure", at: event.now } };
  if (event.cannot === null || state.lookingFor === null) return same(next);
  return { state: { ...next, outbox: { ...next.outbox, answer: { ask: state.lookingFor, pointed: null, cannot: event.cannot } } }, effects: [{ do: "post" }] };
}

function seen(state: Session, event: Extract<SessionEvent, { on: "seen" }>): Next {
  if (state.phase !== "running") return same(state);
  const { now, found, by, trouble, moving } = event;
  const next: Session = { ...state, trouble, board: found?.board ?? state.board, touched: moving ? now : state.touched };
  if (!onBoard(state)) return same({ ...next, camera: "on", trouble: null, found: found ?? state.found });
  if (!state.agreed) {
    if (found === null) {
      if (state.found === null) return same({ ...next, camera: state.again ? "lost" : "finding" });
      const since = state.lostAt ?? now;
      return same(now - since >= lostAfterMs ? asking(next, againWords, now) : { ...next, lostAt: since });
    }
    if (state.again && by !== "taps" && state.taps.length === 0 && state.found === null && state.camera === "lost") return { state: { ...next, found, agreed: true, again: false, camera: "on", lostAt: null, said: null }, effects: [{ do: "post" }] };
    if (state.found === null && state.taps.length > 0 && state.taps.length < 4) return same(next);
    return same({ ...next, found, lostAt: null });
  }
  if (found !== null) return same({ ...next, found, camera: "on", lostAt: null });
  const since = state.lostAt ?? now;
  const gone = now - since;
  if (gone >= tapAgainAfterMs && trouble !== "hand") return { state: asking(next, againWords, now), effects: [{ do: "post" }] };
  return same({ ...next, lostAt: since, camera: gone >= lostAfterMs && trouble !== "hand" ? "lost" : state.camera });
}

export function isNews(say: string, step: StepNow, said: Said | null): boolean {
  const shown = byTouch(say);
  return !say.includes(step.say) && !say.includes(briefStep(step)) && (said === null || !(said.words.includes(shown) || shown.startsWith(said.words)));
}

export function firstWords(say: string, step: StepNow): string {
  const at = Math.max(say.indexOf(step.say), say.indexOf(briefStep(step)));
  const first = at > 0 ? say.slice(0, at).trim() : "";
  return first === thatsIt || first === openedWith("").trim() ? "" : first;
}

function heardNow(say: string, step: StepNow, said: Said | null, now: number): Said | null {
  if (isNews(say, step, said)) return { words: byTouch(say), tone: /^Stop\b/.test(say) ? "wrong" : "plain", at: now };
  const first = firstWords(say, step);
  return first === "" ? null : { words: byTouch(first), tone: "plain", at: now };
}

function posted(state: Session, event: Extract<SessionEvent, { on: "posted" }>): Next {
  const { now, sent, reply } = event;
  if (state.phase !== "running") return same(state);
  const outbox: Outbox = {
    verdict: state.outbox.verdict === sent.verdict ? null : state.outbox.verdict,
    tapped: sent.tapped[0] !== undefined && state.outbox.tapped[0] === sent.tapped[0] ? state.outbox.tapped.slice(1) : state.outbox.tapped,
    answer: state.outbox.answer === sent.answer ? null : state.outbox.answer,
  };
  const had = state.step;
  if (reply.step === null) {
    if (state.finishedAt !== null) return same({ ...state, outbox, awayAt: null });
    if (had !== null && had.step === had.of) return { state: { ...state, outbox, awayAt: null, step: null, finishedAt: now, touched: now, said: null, lookingSince: null }, effects: [{ do: "step", step: null, carried: false }] };
    return ended({ ...state, outbox, plan: null, step: null }, closedWords, { found: null, again: false });
  }
  const line = reply.line !== null && reply.line.n !== state.line?.n ? reply.line : state.line;
  let next: Session = { ...state, outbox, awayAt: null, restarted: 0, finishedAt: null, taking: false, step: reply.step, plan: { title: reply.step.title, step: reply.step.step, of: reply.step.of }, waiting: reply.waiting, looks: reply.looks, jarvis: reply.jarvis, wanted: reply.wanted, line, said: state.said?.words === offlineWords ? null : state.said };
  const effects: Effect[] = [];
  if (!sameStep(had, reply.step)) {
    const ticked = state.said?.tone === "good" && now - state.said.at < tickShownMs;
    if (reply.step.board !== null && !state.chosen && !state.agreed && state.taps.length === 0) next = { ...next, board: reply.step.board };
    next = { ...next, unsure: 0, looked: false, lookedOver: false, lookingSince: null, touched: now, steppedAt: had === null ? state.steppedAt : now, said: ticked && state.said !== null ? { ...state.said, past: true } : null };
    effects.push({ do: "step", step: reply.step, carried: ticked && isChecked(had) });
  }
  if (line !== state.line && line !== null) next = { ...next, lookedOver: next.lookedOver || state.lookingSince !== null, lookingSince: null, said: heardNow(line.say, reply.step, next.said, now) ?? (state.lookingSince !== null ? null : next.said) };
  if (reply.ask !== null && reply.ask.id !== state.asked) {
    next = { ...next, asked: reply.ask.id, touched: now };
    const { id, ask } = reply.ask;
    if (ask === "point") effects.push({ do: "point", ask: id });
    else if (canLook(next)) {
      const looking = look(next, now, ask, "asked", id);
      next = looking.state;
      effects.push(...looking.effects);
    } else {
      next = { ...next, outbox: { ...next.outbox, answer: { ask: id, pointed: null, cannot: !next.looks.on ? "off" : onBoard(next) && next.found === null ? "no-board" : "busy" } } };
      effects.push({ do: "post" });
    }
  }
  return { state: next, effects };
}

function refused(state: Session, event: Extract<SessionEvent, { on: "refused" }>): Next {
  const { now, status, words, taken, sent } = event;
  if (state.phase !== "running") return same(state);
  if (status === 0 || status >= 500 || status === 429) {
    const since = state.awayAt ?? now;
    if (now - since >= awayMs) return ended(state, awayWords);
    return same({ ...state, awayAt: since, said: now - since >= 3_000 ? { words: offlineWords, tone: "plain", at: now } : state.said });
  }
  if (status === 401) return ended(state, words, { login: true });
  if (event.ended === "taken") return ended(state, takenWords, { taken: true });
  if (status === 404 && restartable.includes(event.ended) && state.restarted < mostRestarts) return { state: { ...state, restarted: state.restarted + 1, awayAt: state.awayAt ?? now }, effects: [{ do: "restart", reopen: event.ended !== "quiet" }] };
  if (status === 400) return same({ ...state, outbox: { verdict: state.outbox.verdict === sent.verdict ? null : state.outbox.verdict, tapped: state.outbox.tapped[0] === sent.tapped[0] ? state.outbox.tapped.slice(1) : state.outbox.tapped, answer: state.outbox.answer === sent.answer ? null : state.outbox.answer } });
  return ended(state, taken ? takenWords : words, { taken });
}

function verdict(state: Session, event: Extract<SessionEvent, { on: "verdict" }>): Next {
  if (state.phase !== "running" || state.step === null || event.id !== state.step.id) return same(state);
  const { now, words } = event;
  const found = event.verdict;
  const heard: Session = { ...state, touched: now, outbox: { ...state.outbox, verdict: { key: state.step.key, verdict: found } } };
  if (found.kind === "ticked") return { state: { ...heard, unsure: 0, said: { words, tone: "good", at: now } }, effects: [{ do: "sound" }, { do: "post" }] };
  if (found.kind === "wrong") return { state: { ...heard, unsure: 0, said: { words, tone: "wrong", at: now } }, effects: [{ do: "post" }] };
  if (found.kind === "nothing") return { state: heard, effects: [{ do: "post" }] };
  if (found.kind === "unsure" && surelySaid.includes(found.why)) return { state: { ...heard, unsure: 0, said: { words, tone: found.why === "joined" ? "plain" : "unsure", at: now } }, effects: [{ do: "post" }] };
  const unsure = state.unsure === 0 ? 1 : now - state.unsureAt >= unsureApartMs ? state.unsure + 1 : state.unsure;
  const told: Session = { ...heard, unsure, unsureAt: unsure === state.unsure ? state.unsureAt : now, said: { words, tone: "unsure", at: now } };
  if (unsure < 2 || state.looked || !canLook(state)) return { state: told, effects: [{ do: "post" }] };
  const looking = look({ ...told, looked: true }, now, "step", "itself", null);
  return { state: looking.state, effects: [{ do: "post" }, ...looking.effects] };
}

export function advance(state: Session, event: SessionEvent): Next {
  switch (event.on) {
    case "opened":
      if (state.phase === "running" || state.phase === "starting") return same(state);
      if (event.plan === null) return same({ ...state, phase: "empty", plan: null, words: "", login: false, taken: false });
      return same({ ...state, phase: "ready", plan: event.plan, board: state.chosen || event.board === null ? state.board : event.board, words: "", login: false, taken: false });
    case "shut":
      return same({ ...state, phase: "shut", words: event.words, login: event.login });
    case "start":
      if (state.phase !== "ready" && state.phase !== "stopped") return same(state);
      return { state: { ...state, phase: "starting", words: "", login: false, taken: false, touched: event.now, awayAt: null, restarted: 0, outbox: emptyOutbox }, effects: [{ do: "open", take: event.take === true }] };
    case "live":
      if (state.phase !== "starting") return same(state);
      return { state: { ...state, phase: "running", step: null, camera: "finding", touched: event.now, taps: [], agreed: false, again: false, lostAt: null, asked: null }, effects: [{ do: "post" }] };
    case "stop":
      if (state.phase === "loading" || state.phase === "shut" || state.phase === "empty" || state.phase === "ready") return same(state);
      return ended(state, event.words ?? stoppedWords, { login: event.login === true, taken: event.taken === true });
    case "board":
      return { state: { ...state, board: event.board, chosen: true, taps: [], found: null, agreed: false }, effects: [{ do: "unfit", board: event.board }] };
    case "tap": {
      if (state.phase !== "running" || screenOf(state) !== "taps") return same(state);
      const taps = [...state.taps, event.at];
      return { state: { ...state, taps, touched: event.now, said: null }, effects: taps.length === 4 ? [{ do: "fit", board: state.board, taps }] : [] };
    }
    case "untap":
      return same({ ...state, taps: state.taps.slice(0, -1) });
    case "unfit":
      if (state.taps.length === 0) return same(state);
      return { state: { ...state, taps: [], found: null, trouble: event.trouble, said: { words: `${unfitWords} ${event.trouble === null ? "Tap each one again in the order I ask, as near as you can." : troubles[event.trouble]}`, tone: "wrong", at: event.now } }, effects: [] };
    case "seen":
      return seen(state, event);
    case "agree":
      if (screenOf(state) !== "confirm") return same(state);
      return { state: { ...state, agreed: true, again: false, camera: "on", lostAt: null, taps: [], touched: event.now, said: null }, effects: [{ do: "step", step: state.step, carried: false }, { do: "post" }] };
    case "again":
      return { state: { ...state, agreed: false, found: null, taps: [], again: false, camera: "finding", touched: event.now, said: null }, effects: [{ do: "unfit", board: state.board }, { do: "post" }] };
    case "verdict":
      return verdict(state, event);
    case "press": {
      if (state.phase !== "running" || state.step === null || state.outbox.tapped.length >= mostWaitingTaps) return same(state);
      if (event.what === "done" && event.now - state.steppedAt < doneApartMs) return same(state);
      const waiting = event.what === "wait" ? true : event.what === "carry-on" ? false : state.waiting;
      return { state: { ...state, waiting, touched: event.now, said: event.what === "again" ? state.said : null, outbox: { ...state.outbox, tapped: [...state.outbox.tapped, { key: state.step.key, what: event.what }] } }, effects: [{ do: "post" }] };
    }
    case "photo":
      if (state.finishedAt === null || state.taking) return same(state);
      if (!event.yes) return ended({ ...state, plan: null }, finishedWords, { found: null });
      return { state: { ...state, taking: true, touched: event.now }, effects: [{ do: "photo" }] };
    case "photographed":
      if (!state.taking) return same(state);
      return ended({ ...state, plan: null }, event.ok ? photoDoneWords : photoFailedWords, { found: null });
    case "point":
      if (state.phase !== "running") return same(state);
      return { state: { ...state, touched: event.now }, effects: [{ do: "point", ask: null }] };
    case "pointed": {
      if (state.phase !== "running") return same(state);
      const said: Said = { words: event.words, tone: event.right ? "good" : event.pointed === null || event.pointed.holes.length === 0 ? "unsure" : "wrong", at: event.now };
      if (event.ask === null) return same({ ...state, said, touched: event.now });
      return { state: { ...state, said, touched: event.now, outbox: { ...state.outbox, answer: { ask: event.ask, pointed: event.pointed, cannot: event.cannot } } }, effects: [{ do: "post" }] };
    }
    case "look":
      if (state.phase !== "running" || state.lookingSince !== null) return same(state);
      if (!canLook(state)) return same({ ...state, said: { words: !state.looks.on ? lookOff : state.looks.usedToday >= state.looks.most ? lookDayFull : troubles["no-board"], tone: "unsure", at: event.now } });
      return look(state, event.now, event.ask, "asked", null);
    case "looked":
      if (event.ok || state.lookingSince === null) return same(state);
      return unlooked(state, event);
    case "posted":
      return posted(state, event);
    case "refused":
      return refused(state, event);
    case "clock": {
      if (state.phase !== "running") return same(state);
      if (event.now - state.touched >= idleMs) return ended(state, idleWords);
      if (state.finishedAt !== null && !state.taking && event.now - state.finishedAt >= photoWaitMs) return ended({ ...state, plan: null }, finishedWords, { found: null });
      if (state.awayAt !== null && event.now - state.awayAt >= awayMs) return ended(state, awayWords);
      if (state.lookingSince !== null && event.now - state.lookingSince >= lookWaitMs) return same({ ...state, lookingSince: null, said: { words: lookFailedWords, tone: "unsure", at: event.now } });
      if (state.said?.past === true && event.now - state.said.at >= tickShownMs) return same({ ...state, said: null });
      return same(state);
    }
  }
}
