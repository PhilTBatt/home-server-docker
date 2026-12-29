import { randomBytes } from "node:crypto";
import type { By } from "../guides/walk.js";
import { flatMargin, flatSize, flatTall } from "./flat.js";
import { createHolds, type Spot } from "./hold.js";
import { createLooks, type LookCount, type LookEnded, type LookOut } from "./looks.js";
import type { AskReply, BenchAsk, BenchGlance, BenchLine, BenchMode, BenchState, CameraState, CircuitNow, Ended, LookAnswer, LookFailure, LookFlat, LookPiece, LookPost, RailsNow, SeenPost, SeenReply, SeeTrouble, StepNow, StepVerdict, WaitReply } from "./types.js";
import { circuitMark, placedOnly, type WalkLink } from "./walk-link.js";
import { whyNotLit } from "./why.js";
import { askReplaced, briefStep, byTouch, cameraNotOn, cameraOn, cameraOnNoBuild, cannotWords, cantTell, carryingOn, doItYourself, endings, failures, finishedBuild, holdOn, lookBusy, lookDayFull, lookedWords, lookingCloser, lookOff, lookToo, movedPast, noDrawing, noPicture, noPointer, noStepOpen, notFoundYet, nothingNew, openedWith, pieceAsks, pointedWords, powerOff, sayNext, seeIt, sortedNow, stepMatches, stillHeld, stoppedAt, thatsIt, tickedThen, tickedWaiting, troubles, tryFirst, unsureWords, verdictLater, verdictWrong, waitingNow, wrongNote, type Told } from "./words.js";

export const seenQuietMs = 15_000;
export const idleMs = 20 * 60_000;
export const frameKeptMs = 5_000;
export const lineFreshMs = 8_000;
export const dangerFreshMs = 60_000;
export const lineShownMs = 20_000;
export const pointWaitMs = 4_000;
export const pictureWaitMs = 12_000;
export const lookWaitMs = 60_000;
export const jarvisHereMs = 40_000;
export const wantedMs = 10_000;
export const noBuildAfterMs = 3_000;
export const unsureApartMs = 2_000;
export const sameWrongMs = 8_000;
export const troubleAfterMs = 6_000;
export const troubleAgainMs = 60_000;
export const justSpokenMs = 60_000;
export const quietAfter = 3;
export const askedOverMs = 60_000;

type Asker = "voice" | "phone" | "itself";
type Session = {
  id: string;
  owner: string;
  mode: BenchMode;
  startedAt: number;
  seenAt: number;
  stirredAt: number;
  camera: CameraState;
  trouble: SeeTrouble | null;
  troubleSince: number;
  board: SeenPost["board"];
  rails: RailsNow | null;
  opened: boolean;
  waiting: boolean;
  held: boolean;
  frame: { jpeg: Buffer; at: number } | null;
};
type Build = { guide: string | null; looks: number; looked: Set<string>; right: number; saw: string | null; ticked: string | null; slipped: string | null; unsure: Map<string, { count: number; at: number }>; lastWrong: { what: string; at: number } | null; told: string | null; finished: string | null };
type Pending = { id: string; ask: BenchAsk; said: string | null; by: Asker; place: string | null; at: number; look: string | null; before: string; done: ((reply: AskReply) => void) | null };
type Place = { place: string; step: StepNow };
type Photo = { bytes: Buffer; width: number; height: number };
export type LookRefused = "off" | "session" | "moved" | "once" | "busy" | "day" | "no-jarvis" | "no-board" | "no-build" | "no-drawing";
export type DeskOptions = { link: WalkLink; looksOn: boolean; count: LookCount; pieceSays?: (answer: LookAnswer, piece: LookPiece) => string; changed?: () => void; now?: () => number };

export type CameraDesk = {
  start(mode: BenchMode, owner: string, take: boolean, at: number): { session: string } | { refused: "taken" };
  stop(at: number): boolean;
  end(why: Ended, at: number): void;
  endedWhy(session: string): Ended;
  owns(owner: string): boolean;
  open(): boolean;
  is(session: unknown): boolean;
  seen(post: SeenPost, at: number): SeenReply | null;
  keepFrame(jpeg: Buffer, at: number): boolean;
  frame(at: number): Buffer | null;
  glance(wanted?: boolean): BenchGlance | null;
  state(at: number): BenchState;
  wait(on: boolean, by: "voice" | "phone", at: number): WaitReply | null;
  ask(ask: BenchAsk, said: string | null, by: "voice" | "phone", at: number): { until: number; reply: Promise<AskReply> } | null;
  look(post: LookPost, photo: Photo, piece: LookPiece | null, at: number): { look: string } | { refused: LookRefused };
  takeLook(at: number): (LookOut & { mode: BenchMode; step: StepNow | null }) | null;
  answerLook(id: string, answer: unknown, at: number): "done" | "bad answer" | "unknown" | "wrong state";
  failLook(id: string, why: LookFailure, at: number): "done" | "unknown" | "wrong state";
  lines(after: number | null, muted: boolean | null, at: number): { last: number; lines: BenchLine[] };
  waitFor(what: "line" | "look", ms: number, signal: AbortSignal): Promise<void>;
  circuit(): CircuitNow;
  want(at: number): void;
  wanted(at: number): boolean;
  sweep(at: number): void;
  held(): { frame: number; look: number; asks: number; today: number };
};

const apart = (at: number, then: number): number => Math.abs(at - then);

function newBuild(guide: string | null): Build {
  return { guide, looks: 0, looked: new Set(), right: 0, saw: null, ticked: null, slipped: null, unsure: new Map(), lastWrong: null, told: null, finished: null };
}

const byHand: readonly StepNow["kind"][] = ["wire", "part"];
const noBoardNeeded: readonly BenchAsk[] = ["part", "where", "piece", "joint"];
const wholeAsks: readonly BenchAsk[] = ["board", "why", "see"];
const drawingAsks: readonly BenchAsk[] = ["step", ...wholeAsks];
const byEar: readonly StepNow["kind"][] = ["check", "look", "power"];
const wholeSteps: readonly StepNow["kind"][] = [...byEar, "words"];
const inHand: readonly BenchAsk[] = ["part", "where"];

export function flatOf(photo: Photo, board: SeenPost["board"], seen: RailsNow | null): LookFlat | null {
  if (board === null) return null;
  const scale = Math.round(photo.height / (flatTall + 2 * flatMargin));
  const size = flatSize(board, scale);
  const rails = seen === null || seen.top === null || seen.bottom === null ? null : { top: seen.top, bottom: seen.bottom };
  return scale > 0 && size.width === photo.width && size.height === photo.height ? { board, scale, rails } : null;
}

export function createCameraDesk(options: DeskOptions): CameraDesk {
  const { link, looksOn, count } = options;
  const clock = options.now ?? (() => Date.now());
  const looks = createLooks(count);
  let session: Session | null = null;
  let gone: { id: string; why: Ended } | null = null;
  let build = newBuild(null);
  let was: (Place & { since: number }) | null = null;
  let moved: { by: By; at: number } | null = null;
  let pending: Pending | null = null;
  let numbered = 0;
  let current: { line: BenchLine; at: number; given: boolean } | null = null;
  let shown: { n: number; say: string; at: number } | null = null;
  let wantedAt: number | null = null;
  let polledAt: number | null = null;
  let polling = 0;
  let muted: boolean | null = null;
  let askedOverAt: number | null = null;
  let verdict: BenchGlance["verdict"] = null;
  let afterTick = false;
  let quietly = false;
  const holds = createHolds();
  const waiters = { line: new Set<() => void>(), look: new Set<() => void>() };

  const wake = (what: "line" | "look") => {
    for (const one of [...waiters[what]]) one();
  };

  function placeNow(): Place | null {
    const step = link.step();
    return step === null ? null : { place: `${link.guide() ?? ""}:${step.id}`, step };
  }

  function stillOn(key: number): boolean {
    return was !== null && key >= was.since && key <= was.step.key;
  }

  function show(say: string, at: number): number {
    numbered += 1;
    shown = { n: numbered, say, at };
    return numbered;
  }

  function freshMs(kind: BenchLine["kind"]): number {
    return kind === "danger" ? dangerFreshMs : lineFreshMs;
  }

  function line(kind: BenchLine["kind"], spoken: string, brief: string, listen: boolean, at: number, key: number | null = null): void {
    const say = muted === true ? byTouch(spoken) : spoken;
    const n = show(say, at);
    if (current !== null && !current.given && current.line.kind === "danger" && kind !== "danger" && at - current.at < dangerFreshMs) return;
    current = { line: { n, key, kind, say, brief, listen: listen && session?.camera !== "off" }, at, given: false };
    wake("line");
  }

  function plain(kind: BenchLine["kind"], say: string, listen: boolean, at: number, key: number | null = null): void {
    line(kind, say, say, listen, at, key);
  }

  function spotOf({ place, step }: Place): Spot {
    return { place, holes: step.mark?.holes ?? [] };
  }

  function waitForHim(): void {
    if (session === null || session.waiting) return;
    session.waiting = true;
    session.held = true;
  }

  function held(guide: string): void {
    link.hold(guide, holds.words(guide));
    if (session === null || !session.held || holds.isTold(guide)) return;
    session.waiting = false;
    session.held = false;
  }

  function heldBack(by: By, at: number): void {
    const guide = link.guide();
    const say = guide === null ? null : holds.words(guide);
    if (guide === null || say === null) return;
    holds.told(guide, say, at);
    waitForHim();
    if (session === null) return;
    session.stirredAt = at;
    if (by === "voice") show(say, at);
    else plain(holds.isDanger(guide) ? "danger" : "wrong", say, true, at);
  }

  function offPower(power: number): number | null {
    quietly = true;
    for (let step = link.step(); power > 1 && step !== null && step.step >= power; step = link.step()) link.move("back", "bench");
    quietly = false;
    return link.step()?.key ?? null;
  }

  function lookerHere(at: number): boolean {
    return polling > 0 || (polledAt !== null && apart(at, polledAt) < jarvisHereMs);
  }

  function canLookItself(place: string, at: number, again = false): boolean {
    return looksOn && lookerHere(at) && pending === null && !looks.busy() && count.today(at) < count.most && (again || !build.looked.has(place));
  }

  function lookItself(ask: LookPost["ask"], place: string, at: number): void {
    build.looked.add(place);
    pending = { id: randomBytes(8).toString("hex"), ask, said: null, by: "itself", place, at, look: null, before: "", done: null };
  }

  function looking(now: Place, at: number): boolean {
    return now.step.kind === "look" && canLookItself(now.place, at, holds.words(link.guide() ?? "") !== null);
  }

  function sayStep(kind: "step" | "ticked", now: Place, first: string, at: number): void {
    const brief = briefStep(now.step);
    const whole = looking(now, at) ? `${now.step.say} ${lookToo}` : now.step.say;
    const say = build.right >= quietAfter && brief !== now.step.say ? brief : kind === "ticked" ? tickedThen(whole) : whole;
    const led = (words: string): string => (first === "" ? words : `${first} ${words}`);
    line(kind, led(say), led(brief), true, at, now.step.key);
  }

  function arrived(now: Place, at: number): void {
    if (session !== null && looking(now, at)) lookItself("board", now.place, at);
  }

  function notice(at: number, by: By = "other"): void {
    const now = placeNow();
    const before = was;
    if (before?.step.key === now?.step.key && before?.place === now?.place) return;
    was = now === null ? null : { ...now, since: before?.place === now.place ? before.since : now.step.key };
    const ticked = afterTick;
    afterTick = false;
    if (before?.place === now?.place) return;
    moved = { by, at };
    if (session !== null) session.stirredAt = at;
    if (pending !== null && pending.ask === "step" && pending.by !== "itself" && pending.look === null) settle(ticked && before !== null ? stepMatches(before.step) : movedPast, ticked ? "worked-out" : "nothing", "step", at);
    if (now === null) {
      const last = before !== null && before.step.step === before.step.of;
      build.finished = last ? build.guide : null;
      if (session !== null && last && by !== "voice") plain("finished", finishedBuild, false, at);
      return;
    }
    const guide = link.guide();
    const same = build.guide === guide && (guide === null || build.finished !== guide);
    if (!same) build = newBuild(guide);
    else if (before !== null && now.step.step === before.step.step + 1 && byHand.includes(before.step.kind) && build.slipped !== before.place) build.right += 1;
    build.ticked = null;
    if (session === null || !session.opened || quietly) return;
    if (by !== "voice") sayStep(ticked ? "ticked" : "step", now, same && before !== null && now.step.step < before.step.step ? link.powerOut(before.step.step) : "", at);
    arrived(now, at);
  }

  function onward(now: Place, by: By, ticked: boolean, at: number): void {
    afterTick = ticked;
    if (link.done(now.step.key, by)?.last === true) link.close(by);
    notice(at);
    afterTick = false;
  }

  function slipped(now: Place, say: string): void {
    build.right = 0;
    build.slipped = now.place;
    build.saw = say;
    link.wrong(wrongNote(now.step.step, say));
  }

  function judge({ key, verdict: found }: { key: number; verdict: StepVerdict }, at: number): void {
    const now = placeNow();
    if (session === null || now === null || !stillOn(key) || !byHand.includes(now.step.kind)) return;
    session.stirredAt = at;
    const guide = link.guide() ?? "";
    if (found.kind === "nothing") {
      build.saw = nothingNew;
      return;
    }
    if (found.kind === "ticked") {
      if (build.ticked === now.place) return;
      build.ticked = now.place;
      build.saw = thatsIt;
      verdict = { key: now.step.key, verdict: found, say: thatsIt, at };
      holds.seenRight(guide, spotOf(now));
      held(guide);
      if (session.waiting) plain("ticked", tickedWaiting, true, at);
      else onward(now, "bench", true, at);
      return;
    }
    if (found.kind === "wrong") {
      const what = `${now.place}:${JSON.stringify(found)}`;
      if (build.lastWrong !== null && build.lastWrong.what === what && at - build.lastWrong.at < sameWrongMs) return;
      build.lastWrong = { what, at };
      build.ticked = null;
      const say = verdictWrong(found, now.step);
      verdict = { key: now.step.key, verdict: found, say, at };
      slipped(now, say);
      if (now.step.step <= (link.powerStep() ?? 0)) holds.seenWrong(guide, spotOf(now), verdictLater(found, now.step));
      held(guide);
      plain("wrong", say, true, at, now.step.key);
      return;
    }
    if (found.why === "joined" || found.why === "shifted") {
      const say = unsureWords(found.why, now.step);
      if (found.why === "joined" && now.step.kind === "wire") {
        holds.seenRight(guide, spotOf(now));
        held(guide);
      }
      if (build.told === `${now.place}:${found.why}`) return;
      build.told = `${now.place}:${found.why}`;
      build.saw = say;
      verdict = { key: now.step.key, verdict: found, say, at };
      plain("unsure", say, true, at);
      return;
    }
    const last = build.unsure.get(now.place);
    if (last !== undefined && at - last.at < unsureApartMs) return;
    const tries = (last?.count ?? 0) + 1;
    build.unsure.set(now.place, { count: tries, at });
    build.saw = unsureWords(found.why, null);
    verdict = { key: now.step.key, verdict: found, say: build.saw, at };
    if (tries < 2) return;
    if (canLookItself(now.place, at)) {
      lookItself("step", now.place, at);
      plain("unsure", lookingCloser, false, at);
    } else if (tries === 2) plain("unsure", unsureWords(found.why, now.step), true, at);
  }

  function wait(on: boolean, by: "voice" | "phone", at: number): WaitReply | null {
    const guide = link.guide() ?? "";
    const lifted = on ? "nothing" : holds.carryOn(guide, at);
    held(guide);
    if (lifted === "too soon") return { waiting: true, say: holds.words(guide) ?? waitingNow };
    if (session === null) return lifted === "lifted" ? { waiting: false, say: sortedNow } : null;
    session.waiting = on;
    session.held = false;
    session.stirredAt = at;
    if (on) return { waiting: true, say: waitingNow };
    const now = placeNow();
    if (now !== null && build.ticked === now.place) onward(now, by === "voice" ? "bench" : by, false, at);
    else if (lifted === "lifted" && now !== null && !byHand.includes(now.step.kind)) return { waiting: false, say: sortedNow };
    return { waiting: false, say: carryingOn };
  }

  function tap(tapped: NonNullable<SeenPost["tapped"]>, at: number): void {
    if (session === null) return;
    session.stirredAt = at;
    if (tapped.what === "wait" || tapped.what === "carry-on") return void wait(tapped.what === "wait", "phone", at);
    const now = placeNow();
    if (now === null || !stillOn(tapped.key)) return;
    if (tapped.what === "done" || tapped.what === "skip-look") {
      if (tapped.what === "skip-look" && now.step.kind !== "look") return;
      return onward(now, "phone", false, at);
    }
    link.move(tapped.what === "back" ? "back" : "again", "phone");
    notice(at);
    const after = placeNow();
    if (after !== null && after.place === now.place) line("step", after.step.say, briefStep(after.step), true, at, after.step.key);
  }

  function settle(say: string, did: AskReply["did"], kind: BenchLine["kind"], at: number, key: number | null = null, late = false): void {
    const asked = pending;
    pending = null;
    if (asked === null) return;
    const whole = asked.before === "" || kind === "danger" ? say : `${asked.before} ${say}`;
    if (asked.done !== null) asked.done({ say: whole, did, kind, ...(late ? { late: true as const } : {}) });
    if (asked.by === "voice" && kind !== "danger") show(whole, at);
    else plain(kind, whole, true, at, key);
  }

  function pointedAt(answer: NonNullable<SeenPost["answer"]>, at: number): void {
    if (session === null || pending === null || pending.id !== answer.ask || pending.look !== null) return;
    session.stirredAt = at;
    if (answer.cannot !== null) return settle(cannotWords(answer.cannot), "nothing", "unsure", at);
    if (pending.ask === "point" && answer.pointed !== null) settle(pointedWords(answer.pointed, placeNow()?.step ?? null), "pointed", "step", at);
  }

  function noteTrouble(at: number): void {
    if (session === null) return;
    const trouble = session.trouble ?? (session.camera === "lost" ? "no-board" : null);
    if (trouble === null || trouble === "hand" || at - session.troubleSince < troubleAfterMs) return;
    if (session.camera === "off" || (session.camera === "finding" && (trouble === "no-board" || trouble === "moved"))) return;
    const said = troubleSaid.get(trouble);
    if (said !== undefined && at - said < troubleAgainMs) return;
    troubleSaid.set(trouble, at);
    plain("trouble", troubles[trouble], false, at);
  }
  const troubleSaid = new Map<SeeTrouble, number>();

  function openNow(at: number): void {
    if (session === null || session.opened) return;
    const now = placeNow();
    if (now === null) {
      if (at - session.startedAt < noBuildAfterMs) return;
      session.opened = true;
      return plain("opened", cameraOnNoBuild, true, at);
    }
    session.opened = true;
    if (moved !== null && moved.by === "voice" && at - moved.at < justSpokenMs) plain("opened", cameraOn, true, at, now.step.key);
    else line("opened", openedWith(now.step.say), briefStep(now.step), true, at, now.step.key);
    arrived(now, at);
  }

  function looksNow(at: number): SeenReply["looks"] {
    return { on: looksOn, usedToday: count.today(at), most: count.most, thisBuild: build.looks };
  }

  function told(ended: LookEnded, at: number): void {
    const { asked } = ended;
    const now = placeNow();
    const waited = pending !== null && pending.look === ended.id;
    const there = asked.place === (now?.place ?? null);
    if (session !== null) session.stirredAt = at;
    if ("why" in ended) {
      const say = failures[ended.why];
      if (waited && !asked.itself) return settle(say, "nothing", "unsure", at);
      if (waited) pending = null;
      if (there) plain("unsure", asked.itself ? `${cantTell} ${doItYourself(asked.step)}` : say, true, at);
      return;
    }
    const { answer } = ended;
    const circuit = ended.seen.circuit === null ? null : { v: 1 as const, code: "", ...ended.seen.circuit };
    const inTheHand = inHand.includes(asked.ask);
    const onBoard = asked.piece === null && !inTheHand;
    const words: Told = asked.piece !== null && options.pieceSays !== undefined ? { say: options.pieceSays(answer, asked.piece), kind: answer.verdict === "wrong" ? "wrong" : "step", wrong: null } : lookedWords(answer, { ask: asked.ask, step: inTheHand ? (now?.step ?? null) : asked.step, circuit, past: !there });
    const off = onBoard && words.kind !== "danger" && (words.kind === "wrong" || (answer.verdict === "wrong" && answer.board !== "not-seen"));
    const mine = asked.guide !== null && asked.guide === link.guide();
    const was = asked.place === null || asked.step === null ? null : { place: asked.place, step: asked.step };
    const guide = asked.guide ?? "";
    const power = mine ? link.powerStep() : null;
    const before = was !== null && power !== null && was.step.step <= power;
    const pastIt = before && was.step.step < power && now !== null && now.step.step >= power;
    const over = off && was !== null && asked.guide !== null && link.guide() === null && build.finished === asked.guide;
    let { say, kind } = words;
    if (onBoard && was !== null) holds.looked(guide, { answer, circuit, whole: wholeAsks.includes(asked.ask), spot: spotOf(was) }, before);
    if (words.wrong !== null && mine && was !== null) slipped(was, words.wrong);
    else if (there) build.saw = words.say;
    if (kind === "danger") {
      if (was !== null) holds.danger(guide, say, was.place, at);
      build.ticked = null;
      waitForHim();
      say = `${say} ${holdOn}`;
    } else if (off && before && (pastIt || byEar.includes(was.step.kind))) {
      holds.told(guide, say, at);
      waitForHim();
      if (pastIt) kind = "danger";
      say = `${pastIt ? `${powerOff} ` : ""}${say} ${holdOn}`;
    } else if (over) {
      kind = "danger";
      say = `${powerOff} ${say}`;
    } else if (onBoard && holds.isTold(guide)) {
      holds.told(guide, say, at);
      say = stillHeld(say);
    } else if (asked.itself && kind === "step") say = `${say} ${sayNext}`;
    held(guide);
    const key = pastIt && kind === "danger" ? offPower(power) : there && kind === "wrong" ? (now?.step.key ?? null) : null;
    if (waited && !asked.itself) return settle(say, "looked", kind, at, key, off && !there);
    if (waited) pending = null;
    if (there || kind === "danger" || (mine && asked.piece === null && (off || !asked.itself))) plain(kind, say, true, at, key);
  }

  function end(why: Ended, at: number): void {
    const open = session;
    session = null;
    const step = placeNow()?.step ?? null;
    looks.drop();
    const asked = pending;
    pending = null;
    if (asked !== null && asked.done !== null) asked.done({ say: endings[why], did: "nothing", kind: "closed" });
    if (open === null) return;
    open.frame = null;
    gone = { id: open.id, why };
    verdict = null;
    wantedAt = null;
    troubleSaid.clear();
    if (why === "guest" || why === "locked") {
      build = newBuild(null);
      current = null;
      shown = null;
      wake("line");
    } else if (why !== "taken") plain("closed", stoppedAt(why, step), false, at);
    wake("look");
    options.changed?.();
  }

  function sweep(at: number): void {
    if (session !== null) {
      if (apart(at, session.seenAt) >= seenQuietMs) end("quiet", at);
      else if (apart(at, session.stirredAt) >= idleMs) end("idle", at);
    }
    if (session?.frame && apart(at, session.frame.at) >= frameKeptMs) session.frame = null;
    const late = looks.late(at);
    if (late !== null) told(late, at);
    if (pending === null) return;
    const age = apart(at, pending.at);
    if (pending.ask === "point" && age >= pointWaitMs) return settle(noPointer, "nothing", "unsure", at);
    if (pending.ask !== "point" && pending.look === null && age >= pictureWaitMs) {
      if (pending.by === "itself") pending = null;
      else settle(noPicture, "nothing", "unsure", at);
    } else if (age >= lookWaitMs && pending.by !== "itself") {
      if (pending.look !== null) looks.drop();
      settle(failures["too-slow"], "nothing", "unsure", at);
    }
  }

  link.onChange((by, why) => (why === "held" ? heldBack(by, clock()) : notice(clock(), by)));
  link.wording((id, to) => {
    const now = placeNow();
    if (session === null || !session.opened || now === null || now.step.id !== id) return null;
    if (now.step.kind === "look" && pending?.by === "itself" && pending.place === now.place) return `${now.step.say} ${lookToo}`;
    return to !== "back" && build.right >= quietAfter ? briefStep(now.step) : null;
  });

  return {
    start(mode, owner, take, at) {
      sweep(at);
      if (session !== null) {
        if (!take && session.owner !== owner) return { refused: "taken" };
        end("taken", at);
      }
      notice(at);
      askedOverAt = null;
      session = { id: randomBytes(16).toString("hex"), owner, mode, startedAt: at, seenAt: at, stirredAt: at, camera: "finding", trouble: null, troubleSince: at, board: null, rails: null, opened: false, waiting: false, held: false, frame: null };
      if (holds.isTold(link.guide() ?? "")) waitForHim();
      return { session: session.id };
    },
    stop(at) {
      if (session === null) return false;
      end("stopped", at);
      return true;
    },
    end,
    endedWhy: (id) => (gone !== null && gone.id === id ? gone.why : "none"),
    owns: (owner) => session !== null && session.owner === owner,
    open: () => session !== null,
    is: (id) => session !== null && session.id === id,
    seen(post, at) {
      sweep(at);
      if (session === null || session.id !== post.session) return null;
      const one = session;
      one.seenAt = at;
      const troubled = post.trouble !== one.trouble || (post.camera === "lost") !== (one.camera === "lost");
      if (troubled) one.troubleSince = at;
      one.camera = post.camera;
      one.trouble = post.trouble;
      one.board = post.board;
      one.rails = post.rails;
      if (post.camera === "off") one.frame = null;
      notice(at);
      openNow(at);
      if (post.answer !== null) pointedAt(post.answer, at);
      if (post.tapped !== null) tap(post.tapped, at);
      if (post.verdict !== null) judge(post.verdict, at);
      noteTrouble(at);
      options.changed?.();
      return {
        session: one.id,
        step: placeNow()?.step ?? null,
        waiting: one.waiting,
        ask: pending === null || pending.look !== null ? null : { id: pending.id, ask: pending.ask },
        looks: looksNow(at),
        line: shown === null || at - shown.at >= lineShownMs ? null : { n: shown.n, say: shown.say },
        jarvis: { here: lookerHere(at), muted: lookerHere(at) ? muted : null },
        wanted: wantedAt !== null && at - wantedAt < wantedMs,
        circuit: circuitMark(link.circuit()),
      };
    },
    keepFrame(jpeg, at) {
      if (session === null || session.camera === "off") return false;
      session.frame = { jpeg, at };
      return true;
    },
    frame(at) {
      sweep(at);
      wantedAt = at;
      return session?.frame?.jpeg ?? null;
    },
    glance(wanted = true) {
      const at = clock();
      sweep(at);
      if (session === null) return null;
      if (wanted) wantedAt = at;
      const { mode, camera, trouble, board, rails, frame } = session;
      return { mode, camera, trouble, board, rails, frameAt: frame?.at ?? null, verdict, stop: holds.stop(link.guide() ?? "") };
    },
    state(at) {
      sweep(at);
      notice(at);
      if (session === null) return { open: false, mode: null, camera: "off", trouble: null, step: null, waiting: false, saw: null, wrongSoFar: [], looks: looksNow(at) };
      return { open: true, mode: session.mode, camera: session.camera, trouble: session.trouble, step: placeNow()?.step ?? null, waiting: session.waiting, saw: build.saw, wrongSoFar: link.wrongSoFar(), looks: looksNow(at) };
    },
    wait,
    ask(wanted, said, by, at) {
      sweep(at);
      if (session === null) return null;
      session.stirredAt = at;
      const now = placeNow();
      const ask = wanted === "step" && now !== null && wholeSteps.includes(now.step.kind) ? "board" : wanted;
      const straight = (say: string, did: AskReply["did"], kind: BenchLine["kind"] = "step") => {
        if (by === "phone") plain(kind, say, true, at);
        else show(say, at);
        return { until: at, reply: Promise.resolve({ say, did, kind }) };
      };
      if (session.camera === "off") return straight(cameraNotOn, "nothing", "unsure");
      const onModel = session.mode === "piece" ? pieceAsks[ask] : undefined;
      if (onModel !== undefined) return straight(onModel, "worked-out");
      const found = session.camera === "on" || session.mode !== "board";
      if (now === null && (ask === "piece" || (ask !== "see" && drawingAsks.includes(ask)))) return straight(noStepOpen, "nothing", "unsure");
      let before = "";
      if (ask === "why") {
        const worked = whyNotLit(link.circuit(), now?.step.step ?? null, link.powerStep());
        const circuit = link.circuit();
        if (worked !== null && (!worked.look || !looksOn)) return straight(worked.look && circuit !== null ? `${worked.say} ${tryFirst(circuit)}` : worked.say, "worked-out");
        before = worked?.say ?? "";
      }
      if (!found && !noBoardNeeded.includes(ask)) return straight(session.trouble === null ? notFoundYet : troubles[session.trouble], "nothing", "unsure");
      if (ask === "see") return straight(session.trouble === null ? seeIt : troubles[session.trouble], "worked-out");
      if (session.mode === "board" && drawingAsks.includes(ask) && now?.step.kind !== "piece" && link.circuit() === null) return straight(before === "" ? noDrawing : before, "nothing", "unsure");
      if (ask !== "point") {
        if (!looksOn) return straight(ask === "step" ? `${lookOff} ${doItYourself(now?.step ?? null)}` : lookOff, "nothing", "unsure");
        if (looks.busy()) return straight(lookBusy, "nothing", "unsure");
        if (count.today(at) >= count.most) return straight(before === "" ? lookDayFull : `${before} ${lookDayFull}`, "nothing", "unsure");
        if (by === "phone" && !lookerHere(at)) return straight(failures["no-jarvis"], "nothing", "unsure");
      }
      const older = pending;
      pending = null;
      older?.done?.({ say: askReplaced, did: "nothing", kind: "unsure" });
      let done: (reply: AskReply) => void = () => undefined;
      const reply = new Promise<AskReply>((resolve) => (done = resolve));
      pending = { id: randomBytes(8).toString("hex"), ask, said, by, place: now?.place ?? null, at, look: null, before, done };
      return { until: at + (ask === "point" ? pointWaitMs : lookWaitMs), reply };
    },
    look(post, photo, piece, at) {
      sweep(at);
      if (!looksOn) return { refused: "off" };
      if (session === null || session.id !== post.session) return { refused: "session" };
      const now = placeNow();
      if (post.key !== null && !stillOn(post.key)) return { refused: "moved" };
      const asked = pending !== null && pending.look === null && pending.ask === post.ask ? pending : null;
      const itself = asked === null ? post.by === "itself" : asked.by === "itself";
      const place = now?.place ?? null;
      if (asked === null && itself && (place === null || build.looked.has(place))) return { refused: "once" };
      if (!lookerHere(at)) return { refused: "no-jarvis" };
      const whole = post.ask === "where" || post.ask === "part";
      const since = link.since();
      const flat = whole || post.ask === "piece" ? null : flatOf(photo, session.board, session.rails);
      if (session.mode === "board" && !whole && post.ask !== "piece" && flat === null) return { refused: "no-board" };
      const circuit = piece !== null ? null : whole ? link.circuit() : placedOnly(link.circuit(), since);
      if (piece === null && circuit === null && session.mode === "board" && drawingAsks.includes(post.ask)) return { refused: now === null ? "no-build" : "no-drawing" };
      const added = looks.add({ ...photo, ask: post.ask, request: asked?.said ?? post.request, itself, guide: link.guide(), place, step: now?.step ?? null, flat, since: circuit === null ? null : since, piece, circuit }, at);
      if ("refused" in added) return added;
      if (itself && place !== null) build.looked.add(place);
      if (asked !== null) asked.look = added.id;
      build.looks += 1;
      session.stirredAt = at;
      wake("look");
      return { look: added.id };
    },
    takeLook(at) {
      sweep(at);
      polledAt = at;
      const taken = session === null ? null : looks.take(at);
      return taken === null || session === null ? null : { ...taken, mode: session.mode, step: taken.asked.step };
    },
    answerLook(id, answer, at) {
      sweep(at);
      const ended = looks.answer(id, answer, at);
      if (typeof ended === "string") return ended;
      told(ended, at);
      return "why" in ended ? "bad answer" : "done";
    },
    failLook(id, why, at) {
      sweep(at);
      const ended = looks.fail(id, why, at);
      if (typeof ended === "string") return ended;
      told(ended, at);
      return "done";
    },
    lines(after, mic, at) {
      sweep(at);
      polledAt = at;
      muted = mic;
      const last = current?.line.n ?? 0;
      if (after === null) return { last, lines: [] };
      const from = after > numbered ? 0 : after;
      if (current === null || last <= from || apart(at, current.at) >= freshMs(current.line.kind)) return { last, lines: [] };
      current.given = true;
      return { last, lines: [current.line] };
    },
    waitFor(what, ms, signal) {
      return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        polling += 1;
        const done = () => {
          clearTimeout(timer);
          waiters[what].delete(done);
          signal.removeEventListener("abort", done);
          polling -= 1;
          polledAt = clock();
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters[what].add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
    circuit() {
      const circuit = link.circuit();
      return { mark: circuitMark(circuit), circuit };
    },
    want: (at) => void (askedOverAt = at),
    wanted: (at) => session === null && askedOverAt !== null && apart(at, askedOverAt) < askedOverMs,
    sweep,
    held: () => ({ frame: session?.frame?.jpeg.length ?? 0, look: looks.held(), asks: pending === null ? 0 : 1, today: count.today(clock()) }),
  };
}
