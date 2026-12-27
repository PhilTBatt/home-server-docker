import type { Snapped } from "./breaking.js";
import { applyOps, envOf, evalNum, isSizeName, kindWords, type Design, type Env, type Num, type Op, type Part, type Shape } from "./model.js";
import { foldsSoon } from "./screws.js";

export type Change = { id: string; words: string; ops: Op[]; walls: number };
export type Tried = Change & { gain: number; more: number };

export const wallSteps: readonly number[] = [2, 3, 4, 6];
export const mostTries = 9;
export const mostProofs = 3;
export const leastGain = 1.15;
const grow = 1.25;

type Spot = { shape: Shape; path: number[] };

function solidsIn(shape: Shape, path: number[] = []): Spot[] {
  if (shape.kind === "cut") return shape.of[0] === undefined ? [] : solidsIn(shape.of[0], [...path, 0]);
  if (shape.kind === "join" || shape.kind === "meet") return shape.of.flatMap((one, at) => solidsIn(one, [...path, at]));
  if (shape.kind === "repeat" || shape.kind === "ring") return solidsIn(shape.of, [...path, 0]);
  return [{ shape, path }];
}

function sizeOf(shape: Shape, env: Env): string {
  const nums = shape.kind === "box" || shape.kind === "wedge" ? [...shape.size] : shape.kind === "cylinder" || shape.kind === "cone" ? [shape.r, shape.h] : shape.kind === "extrude" ? [shape.h] : [];
  const worked = nums.map((one) => evalNum(one, env));
  return worked.length === 0 || worked.includes(null) ? "" : `${worked.map((one) => mm(one ?? 0)).join(" by ")} mm `;
}

const mm = (value: number): string => String(Number(value.toFixed(1)));

export function fatter(outline: readonly (readonly [number, number])[], by: number): [number, number][] {
  const count = outline.length;
  let area = 0;
  for (let at = 0; at < count; at += 1) {
    const a = outline[at] as [number, number];
    const b = outline[(at + 1) % count] as [number, number];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const out = area > 0 ? 1 : -1;
  const facing = (a: readonly [number, number], b: readonly [number, number]): [number, number] => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(out * (b[1] - a[1])) / long, (-out * (b[0] - a[0])) / long];
  };
  return outline.map((point, at) => {
    const first = facing(outline[(at + count - 1) % count] as [number, number], point);
    const second = facing(point, outline[(at + 1) % count] as [number, number]);
    const share = Math.max(0.35, 1 + first[0] * second[0] + first[1] * second[1]);
    return [Math.round((point[0] + ((first[0] + second[0]) * by) / share) * 100) / 100, Math.round((point[1] + ((first[1] + second[1]) * by) / share) * 100) / 100];
  });
}

function outlineIn(shape: Shape, path: readonly number[], next: [number, number][]): Shape {
  const [first, ...rest] = path;
  if (first === undefined) return shape.kind === "extrude" ? { ...shape, outline: next } : shape;
  if (shape.kind === "repeat" || shape.kind === "ring") return { ...shape, of: outlineIn(shape.of, rest, next) };
  if (shape.kind === "cut" || shape.kind === "join" || shape.kind === "meet") return { ...shape, of: shape.of.map((one, at) => (at === first ? outlineIn(one, rest, next) : one)) };
  return shape;
}

export function changesFor(design: Design, part: Part, walls: number): Change[] {
  const env = envOf(design);
  const out: Change[] = [];
  const next = wallSteps.find((one) => one >= walls + 2 || (one > walls && walls >= 3));
  if (next !== undefined) out.push({ id: "walls", words: `Print it with ${next} walls instead of ${walls}`, ops: [], walls: next });
  const solids = solidsIn(part.shape);
  const named = new Set<string>();
  for (const { shape, path } of solids) {
    const like = solids.filter((one) => one.shape.kind === shape.kind).length;
    const it = solids.length === 1 ? "it" : `the ${like > 1 ? sizeOf(shape, env) : ""}${kindWords[shape.kind]}`;
    const size = (key: string, value: Num, word: string) => {
      const was = evalNum(value, env);
      if (was === null || was <= 0) return;
      const wider = Math.max(was + 1, Math.round(was * grow * 2) / 2);
      if (typeof value === "string") {
        if (!isSizeName(value) || !design.sizes.some((one) => one.name === value) || named.has(value)) return;
        named.add(value);
        out.push({ id: `size-${value}`, words: `Make ${value} ${mm(wider)} mm instead of ${mm(was)}`, ops: [{ op: "size", name: value, value: wider }], walls });
        return;
      }
      out.push({ id: `${path.join(".")}-${key}`, words: `Make ${it} ${mm(wider)} mm ${word} instead of ${mm(was)}`, ops: [{ op: "set", id: part.id, path, key, value: wider }], walls });
    };
    if (shape.kind === "box" || shape.kind === "wedge") shape.size.forEach((value, at) => size(`size.${at}`, value, ["wide", "deep", "tall"][at] ?? "big"));
    else if (shape.kind === "cylinder" || shape.kind === "cone") size("r", shape.r, "in radius");
    else if (shape.kind === "extrude") {
      size("h", shape.h, "tall");
      if (shape.outline.every((point) => typeof point[0] === "number" && typeof point[1] === "number")) out.push({ id: `${path.join(".")}-fat`, words: `Make ${solids.length === 1 ? "the outline" : it} 1 mm fatter all round`, ops: [{ op: "shape", id: part.id, shape: outlineIn(part.shape, path, fatter(shape.outline as [number, number][], 1)) }], walls });
      if ((evalNum(shape.round ?? 0, env) ?? 0) < 1) out.push({ id: `${path.join(".")}-round`, words: solids.length === 1 ? "Round its corners by 2 mm" : `Round the corners of ${it} by 2 mm`, ops: [{ op: "set", id: part.id, path, key: "round", value: 2 }], walls });
    }
  }
  return out.filter((one) => one.ops.length === 0 || !("problem" in applyOps(design, one.ops))).slice(0, mostTries);
}

export function stout(before: Pick<Snapped, "by" | "folds" | "low">): boolean {
  return before.by !== "fold" && !foldsSoon(before.folds, before.low);
}

export function tried(change: Change, before: Pick<Snapped, "rough" | "used" | "loops">, after: Pick<Snapped, "low" | "used" | "loops">): Tried {
  return { ...change, gain: after.loops === before.loops ? after.low / before.rough : 0, more: after.used / before.used - 1 };
}

export function proved(change: Tried, before: Pick<Snapped, "low" | "spread" | "loops">, after: Pick<Snapped, "low" | "spread" | "loops">): Tried {
  return { ...change, gain: after.loops === before.loops ? (after.low * after.spread) / (before.low * before.spread) : 0 };
}

export function ranked(list: readonly Tried[]): Tried[] {
  const worth = (one: Tried) => Math.log(one.gain) / (0.15 + Math.max(0, one.more));
  return list.filter((one) => one.gain >= leastGain && Number.isFinite(one.gain)).sort((a, b) => worth(b) - worth(a));
}

export function gainWords(best: Tried, folds = false): string {
  const times = `about ${Number(best.gain.toFixed(1))} times as much before it ${folds ? "folds or breaks" : "breaks"}`;
  const extra = Math.round(best.more * 100);
  return `${best.words}: it'd take ${times}, for ${extra <= 2 ? "about the same" : `${extra}% more`} plastic.`;
}
