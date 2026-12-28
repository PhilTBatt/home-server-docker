import { wireColours, type Board, type Circuit, type WireColour } from "../circuits/model.js";
import type { Need, StepKind, StepMark } from "../benchcam/types.js";
import { thatsIt } from "../benchcam/words.js";
import { isLesson, lessonGuide } from "./lessons.js";
import { checkSkipped, guideById, guideNamed, guides, heldBetween, poweredBy, powerOut, putOff, shapeOf, shownFor, wireLabels, wiresOf, type Guide, type GuideStep, type Shown } from "./guides.js";

export type Flash = { what: "wire" | "part"; id: string };
export type WalkView = { guide: string; title: string; step: number; of: number; id: string; short: string; say: string; done: string; show: { kind: "board" | "diagram" | "words"; name: string }; flash: Flash | null; key: number; colours: WireColour[]; kind: StepKind; need: Need | null; mark: StepMark | null; board: Board | null; apart?: true };
export type WalkStep = { id: string; short: string; say: string; done: string; wire?: string; part?: string; parts?: readonly string[]; joins?: readonly string[] };
export type WalkSource = { what: "walk" | "pc" | "case"; id: string; title: string; steps: readonly WalkStep[] };
export type WalkPlace = { source: WalkSource; guide: Guide | null; index: number; since: number; flash: Flash | null; key: number };
export type Move = "next" | "back" | "again" | "where" | "step" | "apart" | "together" | "later";
export type By = "voice" | "phone" | "bench" | "other";
export type Moved = { view: WalkView; say: string; last?: true; held?: true; late?: true };
export type WalkWhy = "opened" | "moved" | "shown" | "noted" | "held" | "closed";
export type WalkListener = (view: WalkView | null, why: WalkWhy, by: By) => void;
export type BeginFrom = { index?: number; wrong?: readonly string[]; say?: string };
export type ShowAnswer = { kind: "shown"; view: WalkView; say: string } | { kind: "ask"; colour: WireColour; options: string[]; say: string } | { kind: "none"; say: string };
export type Walk = {
  open(): WalkView | null;
  circuit(): Circuit | null;
  guide(): Guide | null;
  place(): WalkPlace | null;
  keys(): number;
  next(): { step: number; say: string; done: string } | null;
  start(name: string, by?: By): Moved | null;
  begin(source: WalkSource, index?: number, by?: By): Moved | null;
  beginGuide(guide: Guide, from?: BeginFrom, by?: By): Moved | null;
  refresh(source: WalkSource): void;
  done(key: number, by?: By): Moved | null;
  move(to: Move, step?: number, key?: number, by?: By): Moved | null;
  show(colour: WireColour, pick?: string, by?: By): ShowAnswer | null;
  close(by?: By): { say: string } | null;
  drop(): void;
  closed(): boolean;
  wrong(words: string): void;
  hold(guide: string, say: string | null): void;
  wording(how: (view: WalkView, to: Move) => string): void;
  wrongSoFar(): string[];
  onChange(listener: WalkListener): () => void;
  list(): { id: string; title: string; steps: number }[];
};

type Open = { source: WalkSource; guide: Guide | null; index: number; since: number; first: number; flash: Flash | null; key: number; touched: number; wrong: string[]; ticked: boolean };

export const idleMs = 6 * 60 * 60 * 1000;
export const partsShort = "The parts";
export const nothingOpen = "No walk-through is open";
export const lastSay = "That was the last step. Say stop the walk-through when you're finished.";
export const mostWrong = 12;
export const wrongMost = 160;
export const moves: readonly Move[] = ["next", "back", "again", "where", "step", "apart", "together", "later"];
export const laterSay = "We'll come back to that one.";
export const mustGoFirstSay = "That one has to go in first: what's left hangs off it.";
export const lastToGoSay = "That's the last thing to go in, so there's nothing else to do first.";
export const cantWaitSay = "This step can't wait. It comes before what's next for a reason.";
export const pieceCantWaitSay = "I can't tell which pieces can wait, so they go on in the order they're written. Say next step to leave this one, and go back when you're ready for it.";

export function notYetSay(gate: number, look: boolean): string {
  return `Not yet. Step ${gate} is the ${look ? "look over the whole board" : "meter check"}, and it comes before any power.`;
}

const ordinals: readonly (readonly string[])[] = [
  ["first", "1st", "former"],
  ["second", "2nd", "latter", "other"],
  ["third", "3rd"],
  ["fourth", "4th"],
];
const numbers: readonly string[] = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];

export function isColour(value: unknown): value is WireColour {
  return typeof value === "string" && (wireColours as readonly string[]).includes(value);
}

export function pickOf(options: readonly string[], said: string): number | null {
  const plain = ` ${said.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/ {2,}/g, " ").trim()} `.replace(/ pin ([a-z]+) /g, (whole, word: string) => (numbers.includes(word) ? ` pin ${numbers.indexOf(word)} ` : whole)).replace(/ (?:gp|gpio) ?(\d+) /g, " pin $1 ");
  for (let index = 0; index < options.length && index < ordinals.length; index += 1) {
    if ((ordinals[index] as readonly string[]).some((word) => plain.includes(` ${word} `))) return index;
  }
  const ends = options.map((option) => option.replace(/^the one (?:from|at) /, "").split(" to ").map((end) => end.replace(/^the /, "")));
  const hits = ends.map((names) => names.filter((name) => plain.includes(` ${name} `) && ends.filter((other) => other.includes(name)).length === 1).length);
  const best = Math.max(...hits);
  return best > 0 && hits.filter((count) => count === best).length === 1 ? hits.indexOf(best) : null;
}

export function sourceOf(guide: Guide): WalkSource {
  return { what: "walk", id: guide.id, title: guide.title, steps: guide.steps };
}

function partsSay(source: WalkSource): string {
  return source.what === "walk" ? "The parts, laid out. Say next step to start." : source.what === "pc" ? "The parts, taken apart. Say next step to put it together." : "The case, taken apart. Say next step to put it together.";
}

export function createWalk(deps: { now?: () => number; locked?: () => boolean; finished?: (guide: { id: string; title: string; at: number }) => void; changed?: () => void } = {}): Walk {
  const now = deps.now ?? (() => Date.now());
  let at: Open | null = null;
  let keys = 0;
  let opened = false;
  let worded = (seen: WalkView, _to: Move): string => seen.say;
  const holds = new Map<string, string>();
  const listeners = new Set<WalkListener>();

  function tell(seen: WalkView | null, why: WalkWhy, by: By = "other"): void {
    for (const listener of [...listeners]) {
      try {
        listener(seen, why, by);
      } catch {
        continue;
      }
    }
  }

  function leave(open: Open, when: number): void {
    at = null;
    keys += 1;
    deps.changed?.();
    if (open.source.what === "walk" && open.index === open.source.steps.length - 1) deps.finished?.({ id: open.source.id, title: open.source.title, at: when });
  }

  function current(): Open | null {
    if (at !== null && deps.locked?.() === true) {
      at = null;
      tell(null, "closed");
    }
    if (at !== null && now() - at.touched > idleMs) {
      leave(at, at.touched);
      tell(null, "closed");
    }
    return at;
  }

  function stepOf(open: Open): WalkStep {
    return open.index < 0 ? { id: "parts", short: partsShort, say: partsSay(open.source), done: "" } : (open.source.steps[open.index] as WalkStep);
  }

  function shownOf(open: Open): Shown | null {
    if (open.guide === null) return null;
    return shownFor(open.guide, open.index < 0 ? { id: "parts", short: partsShort, say: "", done: "" } : (open.guide.steps[open.index] as GuideStep));
  }

  function ownFlash(step: WalkStep | undefined): Flash | null {
    return step?.wire !== undefined ? { what: "wire", id: step.wire } : step?.part !== undefined ? { what: "part", id: step.part } : null;
  }

  function view(): WalkView | null {
    const open = current();
    if (open === null) return null;
    const step = stepOf(open);
    const shown = shownOf(open);
    return {
      guide: open.source.what === "walk" ? open.source.id : `${open.source.what}-${open.source.id}`,
      title: open.source.title,
      step: Math.max(1, open.index + 1),
      of: open.source.steps.length,
      id: step.id,
      short: step.short,
      say: step.say,
      done: step.done,
      show: shown === null ? { kind: "words", name: open.source.title } : { kind: shown.kind, name: shown.name },
      flash: shown === null ? null : open.flash,
      key: open.key,
      colours: shown === null ? [] : wireColours.filter((colour) => wiresOf(shown.circuit, colour).length > 0),
      ...(open.guide === null || open.index < 0 ? { kind: "words" as const, need: null, mark: null } : shapeOf(open.guide, open.guide.steps[open.index] as GuideStep)),
      board: shown?.kind === "board" && !isLesson(open.source.id) ? shown.circuit.board : null,
      ...(open.index < 0 ? { apart: true as const } : {}),
    };
  }

  function go(source: WalkSource, guide: Guide | null, index: number, wrong: string[], why: WalkWhy, by: By, ticked = false): WalkView {
    keys += 1;
    opened = true;
    const same = at !== null && why !== "opened" && at.source.what === source.what && at.source.id === source.id && at.index === index && at.source.steps[index]?.id === source.steps[index]?.id;
    at = { source, guide, index, since: same ? (at as Open).since : now(), first: same ? (at as Open).first : keys, flash: ownFlash(source.steps[index]), key: keys, touched: now(), wrong, ticked };
    deps.changed?.();
    const seen = view() as WalkView;
    tell(seen, why, by);
    return seen;
  }

  function counted(seen: WalkView): string {
    return seen.apart === true ? "" : `Step ${seen.step} of ${seen.of}. `;
  }

  function begin(source: WalkSource, guide: Guide | null, index: number, from: BeginFrom, by: By): Moved | null {
    if (deps.locked?.() === true || source.steps.length === 0) return null;
    const open = current();
    if (open !== null) leave(open, now());
    const wanted = Math.min(index, source.steps.length - 1);
    const power = guide !== null && holds.has(guide.id) ? poweredBy(guide, wanted) : -1;
    const seen = go(source, guide, power >= 0 ? Math.max(0, power - 1) : wanted, (from.wrong ?? []).slice(-mostWrong), "opened", by);
    if (power >= 0) return { view: seen, say: `${source.title}. ${counted(seen)}${seen.say}` };
    if (from.say !== undefined) return { view: seen, say: from.say };
    return { view: seen, say: wanted < 0 ? `${source.title}, in ${seen.of} steps. ${seen.say}` : `${source.title}, in ${seen.of} steps. Say next step when each is done. Step ${seen.step}. ${seen.say}` };
  }

  function stopped(open: Open, to: number): string | null {
    const why = open.guide === null ? undefined : holds.get(open.guide.id);
    return why !== undefined && heldBetween(open.guide as Guide, open.index, to) ? why : null;
  }

  function held(open: Open, say: string, by: By): Moved {
    open.touched = now();
    const seen = view() as WalkView;
    tell(seen, "held", by);
    return { view: seen, say, held: true };
  }

  function stay(open: Open, say: string): Moved {
    open.touched = now();
    return { view: view() as WalkView, say };
  }

  function forward(open: Open, by: By, ticked = false): Moved {
    const stop = stopped(open, open.index + 1);
    if (stop !== null) return held(open, stop, by);
    if (open.index === open.source.steps.length - 1) return { ...stay(open, lastSay), last: true };
    const seen = go(open.source, open.guide, open.index + 1, open.wrong, "moved", by, ticked);
    return { view: seen, say: `${counted(seen)}${worded(seen, "next")}` };
  }

  function backward(open: Open, to: number, by: By, move: Move): Moved {
    const first = open.guide === null ? "" : powerOut(open.guide, open.index, to);
    const seen = go(open.source, open.guide, to, open.wrong, "moved", by);
    return { view: seen, say: `${first === "" ? "" : `${first} `}${counted(seen)}${worded(seen, move)}` };
  }

  function toStep(open: Open, step: number | undefined, by: By): Moved {
    const count = open.source.steps.length;
    if (step === undefined || !Number.isInteger(step) || step < 0 || step > count) return { view: view() as WalkView, say: `There are ${count} steps${open.index < 0 ? "" : `, and this is step ${open.index + 1}`}.` };
    const to = step - 1;
    if (to < open.index) return backward(open, to, by, "step");
    const stop = to > open.index ? stopped(open, to) : null;
    if (stop !== null) return held(open, stop, by);
    const gate = to > open.index && open.guide !== null ? checkSkipped(open.guide, open.index, to) : null;
    if (gate !== null) return stay(open, notYetSay(gate + 1, shapeOf(open.guide as Guide, (open.guide as Guide).steps[gate] as GuideStep).kind === "look"));
    const seen = go(open.source, open.guide, to, open.wrong, "moved", by);
    return { view: seen, say: `${counted(seen)}${worded(seen, "step")}` };
  }

  function later(open: Open, by: By): Moved {
    const put = open.guide === null || open.index < 0 ? { kind: "no" as const, why: "cant" as const } : putOff(open.guide, open.index);
    if (put.kind === "no") return stay(open, { first: mustGoFirstSay, last: lastToGoSay, cant: open.guide !== null && (stepOf(open) as GuideStep).kind === "piece" ? pieceCantWaitSay : cantWaitSay }[put.why]);
    const seen = go(sourceOf(put.guide), put.guide, open.index, open.wrong, "moved", by);
    return { view: seen, say: `${laterSay} ${counted(seen)}${worded(seen, "later")}` };
  }

  return {
    open: view,
    circuit() {
      const open = current();
      return open === null ? null : (shownOf(open)?.circuit ?? null);
    },
    guide: () => current()?.guide ?? null,
    place() {
      const open = current();
      return open === null ? null : { source: open.source, guide: open.guide, index: open.index, since: open.since, flash: open.flash, key: open.key };
    },
    keys: () => keys,
    next() {
      const open = current();
      const step = open?.source.steps[open.index + 1];
      return open === null || step === undefined ? null : { step: open.index + 2, say: step.say, done: step.done };
    },
    start(name, by = "other") {
      const guide = guideById(name) ?? guideNamed(name);
      return guide === null ? null : begin(sourceOf(guide), guide, 0, {}, by);
    },
    begin(source, index = 0, by = "other") {
      return begin(source, source.what === "walk" ? (guideById(source.id) ?? lessonGuide(source.id)) : null, index, {}, by);
    },
    beginGuide(guide, from = {}, by = "other") {
      return begin(sourceOf(guide), guide, Math.max(0, Math.trunc(from.index ?? 0)), from, by);
    },
    refresh(source) {
      const open = current();
      if (open === null || open.source.what !== source.what || open.source.id !== source.id || source.steps.length === 0) return;
      const id = open.source.steps[open.index]?.id;
      const found = source.steps.findIndex((step) => step.id === id);
      open.source = source;
      open.index = open.index < 0 ? -1 : found >= 0 ? found : Math.min(open.index, source.steps.length - 1);
    },
    done(key, by = "other") {
      const open = current();
      return open === null || key < open.first || key > open.key ? null : forward(open, by, by === "bench");
    },
    move(to, step, key, by = "other") {
      const open = current();
      if (open === null) return null;
      if (to === "step") return toStep(open, step, by);
      if (to === "later") return later(open, by);
      if (to === "apart") return backward(open, -1, by, "apart");
      if (to === "together" && open.index >= 0) return { view: view() as WalkView, say: "It's together already." };
      if (to === "next" && key !== undefined && key < open.first) {
        const seen = view() as WalkView;
        return { view: seen, say: `${open.ticked ? `${thatsIt} ` : counted(seen)}${worded(seen, "next")}`, late: true };
      }
      if (to === "next" || to === "together") return forward(open, by);
      if (to === "back" && open.index > 0) return backward(open, open.index - 1, by, "back");
      if (to === "back" && open.index === 0) {
        const seen = go(open.source, open.guide, 0, open.wrong, "moved", by);
        return { view: seen, say: `This is the first step. ${seen.say}` };
      }
      const seen = go(open.source, open.guide, open.index, open.wrong, "moved", by);
      if (to === "where") return { view: seen, say: seen.apart === true ? `${seen.title}, before the first of ${seen.of} steps.` : `${seen.title}, step ${seen.step} of ${seen.of}.${seen.done === "" ? "" : ` Done when: ${seen.done}`}` };
      return { view: seen, say: to === "again" ? seen.say : `${counted(seen)}${seen.say}` };
    },
    show(colour, pick, by = "other") {
      const open = current();
      if (open === null) return null;
      const step = stepOf(open);
      const shown = shownOf(open);
      const found = shown === null ? [] : wiresOf(shown.circuit, colour);
      if (shown === null || found.length === 0) return { kind: "none", say: shown === null ? "This step has no wires to show." : `There's no ${colour} wire on this one.` };
      const labels = wireLabels(shown.circuit, found);
      const own = found.findIndex((wire) => wire.id === step.wire);
      const chosen = found.length === 1 ? 0 : pick !== undefined ? pickOf(labels, pick) : own >= 0 ? own : null;
      if (chosen === null) {
        open.touched = now();
        const listed = labels.length === 2 ? `${labels[0]} or ${labels[1]}` : `${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}`;
        return { kind: "ask", colour, options: labels, say: `There are ${labels.length} ${colour} wires. ${listed.charAt(0).toUpperCase()}${listed.slice(1)}?` };
      }
      keys += 1;
      open.flash = { what: "wire", id: (found[chosen] as { id: string }).id };
      open.key = keys;
      open.touched = now();
      deps.changed?.();
      const label = (labels[chosen] as string).replace(/^the one /, "");
      const seen = view() as WalkView;
      tell(seen, "shown", by);
      return { kind: "shown", view: seen, say: `The ${colour} wire runs ${label}. It's flashing on the wall.` };
    },
    close(by = "other") {
      const open = current();
      if (open === null) return null;
      const say = open.index < 0 ? "Walk-through closed." : `Walk-through closed at step ${open.index + 1} of ${open.source.steps.length}.`;
      leave(open, now());
      tell(null, "closed", by);
      return { say };
    },
    closed: () => opened && current() === null,
    drop() {
      if (at === null) return;
      at = null;
      keys += 1;
      deps.changed?.();
      tell(null, "closed");
    },
    wrong(words) {
      const open = current();
      const kept = words.replace(/\s+/g, " ").trim().slice(0, wrongMost);
      if (open === null || kept === "" || open.wrong[open.wrong.length - 1] === kept) return;
      open.wrong = [...open.wrong, kept].slice(-mostWrong);
      tell(view(), "noted");
    },
    hold(guide, say) {
      if (say === null) holds.delete(guide);
      else holds.set(guide, say);
    },
    wording: (how) => void (worded = how),
    wrongSoFar: () => [...(current()?.wrong ?? [])],
    onChange(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    list: () => guides.map((guide) => ({ id: guide.id, title: guide.title, steps: guide.steps.length })),
  };
}
