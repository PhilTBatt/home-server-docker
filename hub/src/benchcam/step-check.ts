import type { Circuit } from "../circuits/model.js";
import { newMask } from "./changes.js";
import type { Flat } from "./flatten.js";
import { holeLook, holesNow, type HoleSeen, type Look } from "./hole-state.js";
import { partVerdict } from "./part-check.js";
import { sheetOf, type Sheet } from "./sheet.js";
import { allStayed } from "./stayed.js";
import type { Need, StepKind, StepMark, StepVerdict } from "./types.js";
import { unsure } from "./verdict.js";
import { wantedHoles, wireVerdict } from "./wire-check.js";

export type Before = { sheet: Sheet; look: Look };
export type Step = { kind: StepKind; mark: StepMark | null; need: Need | null };
export type CheckOptions = { hand?: boolean };

export const leastPitch = 11;

export function lookBefore(flat: Flat): Before {
  const sheet = sheetOf(flat);
  return { sheet, look: holeLook(sheet) };
}

export function checkStep(before: Before, flat: Flat, step: Step, circuit: Circuit, options: CheckOptions = {}): StepVerdict {
  const { mark } = step;
  if (options.hand === true) return unsure("hand");
  if (mark === null || (step.kind !== "wire" && step.kind !== "part")) return { kind: "nothing" };
  if (circuit.board !== flat.board || before.sheet.board !== flat.board || !before.sheet.sure || !flat.sure) return unsure("moved");
  if (Math.min(flat.pitch, before.sheet.pitch) < leastPitch) return unsure("far");
  const now = sheetOf(flat, before.sheet.black);
  const holes = holesNow(before.look, now);
  const verdict = judged(before, now, flat, holes, step, mark, circuit);
  if (verdict.kind !== "ticked") return verdict;
  const mine = mark.holes.flatMap((hole) => wantedHoles(hole, holes).map((one) => one.hole));
  const drawn = new Set<string>([...circuit.parts.flatMap((part) => part.at), ...circuit.wires.flatMap((wire) => [wire.from, wire.to])]);
  return allStayed(before.look, before.sheet, now, holes, mine, drawn) ? verdict : unsure("shifted");
}

function judged(before: Before, now: Sheet, flat: Flat, holes: readonly HoleSeen[], step: Step, mark: StepMark, circuit: Circuit): StepVerdict {
  if (mark.wire !== null) return wireVerdict(before.sheet, now, holes, mark.wire);
  const part = circuit.parts.find((one) => one.id === mark.part);
  return part === undefined ? unsure("covered") : partVerdict({ before: before.sheet, now, flat, holes, mask: newMask(before.sheet, now), part, value: step.need?.value ?? part.value ?? null });
}
