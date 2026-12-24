import { wireColours, type Circuit, type WireColour } from "../circuits/model.js";
import { guideById, guideNamed, guides, shownFor, wireLabel, wiresOf, type Guide, type GuideStep } from "./guides.js";

export type Flash = { what: "wire" | "part"; id: string };
export type WalkView = { guide: string; title: string; step: number; of: number; id: string; short: string; say: string; done: string; show: { kind: "board" | "diagram" | "words"; name: string }; flash: Flash | null; key: number; colours: WireColour[] };
export type Move = "next" | "back" | "again" | "where" | "step";
export type Moved = { view: WalkView; say: string };
export type ShowAnswer = { kind: "shown"; view: WalkView; say: string } | { kind: "ask"; colour: WireColour; options: string[]; say: string } | { kind: "none"; say: string };
export type Walk = {
  open(): WalkView | null;
  circuit(): Circuit | null;
  start(name: string): Moved | null;
  move(to: Move, step?: number): Moved | null;
  show(colour: WireColour, pick?: string): ShowAnswer | null;
  close(): { say: string } | null;
  list(): { id: string; title: string; steps: number }[];
};

type Open = { guide: Guide; index: number; flash: Flash | null; key: number; touched: number };

export const idleMs = 6 * 60 * 60 * 1000;
export const nothingOpen = "No walk-through is open";
export const moves: readonly Move[] = ["next", "back", "again", "where", "step"];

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

export function createWalk(deps: { now?: () => number; locked?: () => boolean; finished?: (guide: { id: string; title: string; at: number }) => void } = {}): Walk {
  const now = deps.now ?? (() => Date.now());
  let at: Open | null = null;
  let keys = 0;

  function leave(open: Open, when: number): void {
    at = null;
    if (open.index === open.guide.steps.length - 1) deps.finished?.({ id: open.guide.id, title: open.guide.title, at: when });
  }

  function current(): Open | null {
    if (at !== null && deps.locked?.() === true) at = null;
    if (at !== null && now() - at.touched > idleMs) leave(at, at.touched);
    return at;
  }

  function stepOf(open: { guide: Guide; index: number }): GuideStep {
    return open.guide.steps[open.index] as GuideStep;
  }

  function ownFlash(step: GuideStep): Flash | null {
    return step.wire !== undefined ? { what: "wire", id: step.wire } : step.part !== undefined ? { what: "part", id: step.part } : null;
  }

  function view(): WalkView | null {
    const open = current();
    if (open === null) return null;
    const step = stepOf(open);
    const shown = shownFor(open.guide, step);
    return {
      guide: open.guide.id,
      title: open.guide.title,
      step: open.index + 1,
      of: open.guide.steps.length,
      id: step.id,
      short: step.short,
      say: step.say,
      done: step.done,
      show: shown === null ? { kind: "words", name: open.guide.title } : { kind: shown.kind, name: shown.name },
      flash: shown === null ? null : open.flash,
      key: open.key,
      colours: shown === null ? [] : wireColours.filter((colour) => wiresOf(shown.circuit, colour).length > 0),
    };
  }

  function go(guide: Guide, index: number): WalkView {
    keys += 1;
    at = { guide, index, flash: ownFlash(guide.steps[index] as GuideStep), key: keys, touched: now() };
    return view() as WalkView;
  }

  function counted(seen: WalkView): string {
    return `Step ${seen.step} of ${seen.of}.`;
  }

  return {
    open: view,
    circuit() {
      const open = current();
      return open === null ? null : (shownFor(open.guide, stepOf(open))?.circuit ?? null);
    },
    start(name) {
      if (deps.locked?.() === true) return null;
      const guide = guideById(name) ?? guideNamed(name);
      if (guide === null) return null;
      const open = current();
      if (open !== null) leave(open, now());
      const seen = go(guide, 0);
      return { view: seen, say: `${guide.title}, in ${seen.of} steps. Say next step when each is done. Step 1. ${seen.say}` };
    },
    move(to, step) {
      const open = current();
      if (open === null) return null;
      const last = open.guide.steps.length - 1;
      if (to === "step") {
        if (step === undefined || !Number.isInteger(step) || step < 1 || step > last + 1) return { view: view() as WalkView, say: `There are ${last + 1} steps, and this is step ${open.index + 1}.` };
        const seen = go(open.guide, step - 1);
        return { view: seen, say: `${counted(seen)} ${seen.say}` };
      }
      if (to === "next" && open.index === last) {
        open.touched = now();
        return { view: view() as WalkView, say: "That was the last step. Say stop the walk-through when you're finished." };
      }
      if (to === "back" && open.index === 0) {
        const seen = go(open.guide, 0);
        return { view: seen, say: `This is the first step. ${seen.say}` };
      }
      const seen = go(open.guide, to === "next" ? open.index + 1 : to === "back" ? open.index - 1 : open.index);
      if (to === "where") return { view: seen, say: `${seen.title}, step ${seen.step} of ${seen.of}. Done when: ${seen.done}` };
      return { view: seen, say: to === "again" ? seen.say : `${counted(seen)} ${seen.say}` };
    },
    show(colour, pick) {
      const open = current();
      if (open === null) return null;
      const step = stepOf(open);
      const shown = shownFor(open.guide, step);
      const found = shown === null ? [] : wiresOf(shown.circuit, colour);
      if (shown === null || found.length === 0) return { kind: "none", say: shown === null ? "This step has no wires to show." : `There's no ${colour} wire on this one.` };
      const labels = found.map((wire) => wireLabel(shown.circuit, wire));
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
      const label = (labels[chosen] as string).replace(/^the one /, "");
      return { kind: "shown", view: view() as WalkView, say: `The ${colour} wire runs ${label}. It's flashing on the wall.` };
    },
    close() {
      const open = current();
      if (open === null) return null;
      const say = `Walk-through closed at step ${open.index + 1} of ${open.guide.steps.length}.`;
      leave(open, now());
      return { say };
    },
    list: () => guides.map((guide) => ({ id: guide.id, title: guide.title, steps: guide.steps.length })),
  };
}
