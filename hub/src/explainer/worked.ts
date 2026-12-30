import type { Design } from "../forge/model.js";
import { framesOf, numbersOf, type Values } from "../forge/motion.js";
import type { Tape } from "../forge/running.js";
import { designWith, type Explanation, type Run } from "./format.js";

export type Worked = { joints: string[]; progress: number[]; frames: number[][]; stop: { at: number; a: string; b: string; say: string } | null };

const round = (value: number, to: number) => Math.round(value * to) / to;

export function designFor(design: Design, run: Run | null): Design {
  if (run === null) return design;
  const changed = designWith(design, run.ops);
  const made = "problem" in changed ? design : changed.design;
  return run.drive === undefined ? made : { ...made, drive: run.drive };
}

export function runOf(explanation: Explanation, name: string | null): Run | null {
  return explanation.runs.find((one) => one.name === name) ?? null;
}

export function workedFrom(design: Design, tape: Tape, fine = 1): Worked {
  const n = numbersOf(design);
  const asked = framesOf(design, fine);
  const progress = tape.frames.map((_, at) => {
    const frame = asked[at];
    const phase = design.drive[frame?.phase ?? 0];
    if (frame === undefined || phase === undefined) return 0;
    const from = n(phase.from);
    const to = n(phase.to);
    return round(frame.phase + (to === from ? 1 : (frame.value - from) / (to - from)), 1e5);
  });
  const stop = tape.stop === null ? null : { at: progress[Math.max(0, progress.length - 1)] ?? 0, a: tape.stop.a, b: tape.stop.b, say: tape.stop.say };
  return { joints: tape.joints, progress, frames: tape.frames.map((frame) => frame.map((value) => round(value, 1000))), stop };
}

export function restWorked(design: Design): Worked {
  return { joints: design.joints.map((joint) => joint.id), progress: [0], frames: [design.joints.map(() => 0)], stop: null };
}

export function reachOf(worked: Worked): number {
  return worked.progress[worked.progress.length - 1] ?? 0;
}

export function valuesAt(worked: Worked, progress: number): Values {
  const { progress: marks, frames, joints } = worked;
  const last = marks.length - 1;
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if ((marks[mid] as number) <= progress) low = mid;
    else high = mid;
  }
  const a = marks[low] as number;
  const b = marks[high] as number;
  const share = b === a ? 0 : Math.max(0, Math.min(1, (progress - a) / (b - a)));
  const from = frames[low] as number[];
  const to = frames[high] as number[];
  const out: Values = {};
  joints.forEach((joint, k) => {
    out[joint] = (from[k] as number) + ((to[k] as number) - (from[k] as number)) * share;
  });
  return out;
}

export type Packed = { of: string; joints: string[]; progress: number[]; moves: Record<string, number[]>; stop: Worked["stop"] };

export function printOf(design: Design, fine = 1): string {
  const words = JSON.stringify([design.parts.map((part) => [part.id, part.at, part.turn, part.shape]), design.sizes, design.gap, design.joints, design.links, design.drive, design.back]);
  return `${markOf(words)}${fine === 1 ? "" : `x${fine}`}`;
}

export function markOf(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ (code + at), 0x85ebca6b) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
}

export function packed(design: Design, worked: Worked, fine = 1): Packed {
  const moves: Record<string, number[]> = {};
  worked.joints.forEach((joint, k) => {
    const column = worked.frames.map((frame) => round(frame[k] as number, 100));
    if (column.some((value) => value !== 0)) moves[joint] = column;
  });
  return { of: printOf(design, fine), joints: worked.joints, progress: worked.progress.map((one) => round(one, 1e4)), moves, stop: worked.stop };
}

export function unpacked(design: Design, kept: unknown, fine = 1): Worked | null {
  const one = kept as Partial<Packed> | null;
  if (typeof one !== "object" || one === null || one.of !== printOf(design, fine) || !Array.isArray(one.joints) || !Array.isArray(one.progress) || typeof one.moves !== "object" || one.moves === null) return null;
  const joints = design.joints.map((joint) => joint.id);
  if (joints.length !== one.joints.length || joints.some((joint, k) => joint !== one.joints?.[k])) return null;
  const moves = one.moves;
  const progress = one.progress;
  if (progress.length < 1 || progress.some((value) => typeof value !== "number")) return null;
  for (const column of Object.values(moves)) if (!Array.isArray(column) || column.length !== progress.length || column.some((value) => typeof value !== "number" || !Number.isFinite(value))) return null;
  return { joints, progress, frames: progress.map((_, at) => joints.map((joint) => moves[joint]?.[at] ?? 0)), stop: one.stop ?? null };
}
