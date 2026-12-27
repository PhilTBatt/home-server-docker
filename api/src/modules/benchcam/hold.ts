import type { Circuit, Hole } from "../circuits/model.js";
import type { LookAnswer, LookFinding } from "./types.js";
import { findingWords, holdOn, notPowerYet, somethingOff, wrongsIn } from "./words.js";

export const heardItMs = 2_000;

export type Spot = { place: string; holes: readonly Hole[] };
export type LookedOver = { answer: LookAnswer; circuit: Circuit | null; whole: boolean; spot: Spot };
type Mistake = { place: string; byEye: boolean; say: string; holes: readonly Hole[]; toldAt: number | null };
type Kept = { danger: { say: string; place: string; at: number } | null; mistakes: Mistake[] };
export type Holds = {
  danger(guide: string, say: string, place: string, at: number): void;
  seenWrong(guide: string, spot: Spot, say: string): void;
  seenRight(guide: string, spot: Spot): void;
  looked(guide: string, over: LookedOver, before: boolean): void;
  told(guide: string, said: string, at: number): void;
  carryOn(guide: string, at: number): "lifted" | "too soon" | "nothing";
  isDanger(guide: string): boolean;
  stop(guide: string): string | null;
  isTold(guide: string): boolean;
  words(guide: string): string | null;
};

function holesOf(finding: LookFinding, circuit: LookedOver["circuit"]): Hole[] {
  const wire = circuit?.wires.find((one) => one.id === finding.wire);
  const part = circuit?.parts.find((one) => one.id === finding.part);
  return [...(finding.hole === undefined ? [] : [finding.hole]), ...(wire === undefined ? [] : [wire.from, wire.to]), ...(part?.at ?? [])];
}

function isThere(one: Mistake, { holes }: Spot): boolean {
  return holes.length > 0 && holes.every((hole) => one.holes.includes(hole));
}

function isHidden(hole: Hole, rows: readonly (string | undefined)[]): boolean {
  return rows.includes(hole.replace(/[0-9]+$/, "")) || (/^[a-j]/.test(hole) && rows.includes(hole.replace(/^[a-z]+/, "")));
}

export function createHolds(): Holds {
  const kept = new Map<string, Kept>();
  const of = (guide: string): Kept => kept.get(guide) ?? { danger: null, mistakes: [] };
  const keep = (guide: string, next: Kept): void => {
    if (next.danger === null && next.mistakes.length === 0) kept.delete(guide);
    else kept.set(guide, next);
  };

  return {
    danger: (guide, say, place, at) => keep(guide, { ...of(guide), danger: { say, place, at } }),
    seenWrong(guide, { place, holes }, say) {
      const now = of(guide);
      keep(guide, { ...now, mistakes: [...now.mistakes.filter((one) => !(one.byEye && one.place === place)), { place, byEye: true, say, holes, toldAt: null }] });
    },
    seenRight(guide, spot) {
      const now = of(guide);
      keep(guide, { ...now, mistakes: now.mistakes.filter((one) => !(isThere(one, spot) || (one.byEye && one.place === spot.place))) });
    },
    looked(guide, { answer, circuit, whole, spot }, before) {
      const now = of(guide);
      const rows = answer.findings.filter((finding) => finding.kind === "cant-see").map((finding) => finding.row);
      const clear = answer.danger === null && answer.board === "seen" && answer.sure !== "low" && answer.verdict !== "cant-tell";
      const settled = (one: Mistake): boolean => clear && (whole || one.place === spot.place || isThere(one, spot)) && (rows.length === 0 || (one.holes.length > 0 && !one.holes.some((hole) => isHidden(hole, rows))));
      const wrongs = wrongsIn(answer, circuit).map((finding) => ({ say: findingWords(finding, circuit), holes: holesOf(finding, circuit) }));
      const found = (wrongs.length === 0 && answer.danger === null && answer.verdict === "wrong" && answer.board !== "not-seen" ? [{ say: somethingOff, holes: [] }] : wrongs).map((one) => ({ ...one, place: whole ? "" : spot.place, byEye: false, toldAt: null }));
      const older = now.mistakes.filter((one) => !settled(one) && !found.some((other) => other.say === one.say));
      keep(guide, {
        danger: now.danger !== null && clear && rows.length === 0 && (whole || now.danger.place === spot.place) ? null : now.danger,
        mistakes: before ? [...found, ...older] : older,
      });
    },
    told(guide, said, at) {
      const now = of(guide);
      keep(guide, { ...now, mistakes: now.mistakes.map((one) => ({ ...one, toldAt: one.toldAt ?? (said.includes(one.say) ? at : null) })) });
    },
    carryOn(guide, at) {
      const now = of(guide);
      const times = [now.danger?.at, ...now.mistakes.map((one) => one.toldAt)].filter((time) => time !== undefined && time !== null);
      if (times.length === 0) return "nothing";
      if (times.some((time) => Math.abs(at - time) < heardItMs)) return "too soon";
      keep(guide, { danger: null, mistakes: now.mistakes.filter((one) => one.toldAt === null) });
      return "lifted";
    },
    isDanger: (guide) => of(guide).danger !== null,
    stop: (guide) => of(guide).danger?.say ?? null,
    isTold: (guide) => of(guide).danger !== null || of(guide).mistakes.some((one) => one.toldAt !== null),
    words(guide) {
      const { danger, mistakes } = of(guide);
      if (danger !== null) return `${danger.say} ${holdOn}`;
      return mistakes.length === 0 ? null : notPowerYet([...new Set(mistakes.map((one) => one.say))]);
    },
  };
}
