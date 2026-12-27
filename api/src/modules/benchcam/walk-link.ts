import { createHash } from "node:crypto";
import { catalogue, type Circuit } from "../circuits/model.js";
import { nextPower, poweredBy, powerOut, type GuideStep } from "../guides/guides.js";
import type { By, Move, Moved, Walk, WalkWhy } from "../guides/walk.js";
import type { LookCircuit, LookSince, StepNow } from "./types.js";

export type WalkLink = {
  step(): StepNow | null;
  guide(): string | null;
  circuit(): Circuit | null;
  since(): LookSince | null;
  powerStep(): number | null;
  powerOut(from: number): string;
  done(key: number, by: By): Moved | null;
  hold(guide: string, say: string | null): void;
  wording(how: (id: string, to: Move) => string | null): void;
  move(to: Move, by: By): void;
  close(by: By): void;
  wrong(words: string): void;
  wrongSoFar(): string[];
  onChange(listener: (by: By, why: WalkWhy) => void): void;
};

export function circuitMark(circuit: Circuit | null): string | null {
  return circuit === null ? null : createHash("sha256").update(JSON.stringify([circuit.board, circuit.parts, circuit.wires])).digest("hex").slice(0, 16);
}

export function lookCircuit(circuit: Pick<Circuit, "board" | "parts" | "wires"> | null): LookCircuit | null {
  if (circuit === null) return null;
  return {
    board: circuit.board,
    parts: circuit.parts.map((part) => ({ id: part.id, kind: part.kind, name: catalogue[part.kind].name, legs: catalogue[part.kind].legs, at: [...part.at], ...(part.value === undefined ? {} : { value: part.value }), ...(part.colour === undefined ? {} : { colour: part.colour }), ...(part.count === undefined ? {} : { count: part.count }) })),
    wires: circuit.wires.map((wire) => ({ ...wire })),
  };
}

export function placedOnly(circuit: Circuit | null, since: LookSince | null): Circuit | null {
  if (circuit === null || since === null) return circuit;
  const there = new Set([...since.before, ...since.now]);
  return { ...circuit, parts: circuit.parts.filter((part) => there.has(part.id)), wires: circuit.wires.filter((wire) => there.has(wire.id)) };
}

const idsOf = (steps: readonly GuideStep[]): string[] => steps.flatMap((step) => [step.wire, step.part]).filter((id) => id !== undefined);

export function createWalkLink(walk: Walk): WalkLink {
  return {
    step() {
      const open = walk.open();
      if (open === null) return null;
      const { key, id, step, of, title, say, done, kind, need, mark } = open;
      return { key, id, step, of, title, say, done, kind, need, mark, board: walk.circuit()?.board ?? null };
    },
    guide: () => walk.open()?.guide ?? null,
    circuit() {
      const circuit = walk.circuit();
      return circuit === null ? null : { ...circuit, code: "" };
    },
    since() {
      const steps = walk.guide()?.steps;
      const open = walk.open();
      if (steps === undefined || open === null) return null;
      const at = open.apart === true ? 0 : open.step;
      return { before: idsOf(steps.slice(0, Math.max(0, at - 1))), now: idsOf(steps.slice(Math.max(0, at - 1), at)) };
    },
    powerStep() {
      const place = walk.place();
      if (place === null || place.guide === null) return null;
      const on = poweredBy(place.guide, place.index);
      const at = on >= 0 ? on : nextPower(place.guide, place.index);
      return at < 0 ? null : at + 1;
    },
    powerOut(from) {
      const place = walk.place();
      return place === null || place.guide === null ? "" : powerOut(place.guide, from - 1, place.index);
    },
    done: (key, by) => walk.done(key, by),
    hold: (guide, say) => walk.hold(guide, say),
    wording: (how) => walk.wording((view, to) => how(view.id, to) ?? view.say),
    move: (to, by) => void walk.move(to, undefined, undefined, by),
    close: (by) => void walk.close(by),
    wrong: (words) => walk.wrong(words),
    wrongSoFar: () => walk.wrongSoFar(),
    onChange: (listener) => void walk.onChange((_view, why, by) => listener(by, why)),
  };
}
