import type { Marks, Snapped, Untold, WayUp } from "./breaking.js";
import { cross, unit } from "./camera.js";
import type { Check } from "./checks.js";
import { plastic } from "./screws.js";
import type { V3 } from "./pose.js";

export const loads: readonly number[] = [0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 7, 10, 15, 20, 25];
export const startLoad = 7;
const everyday: readonly [number, string][] = [
  [0.1, "a bar of soap"],
  [0.2, "a phone"],
  [0.4, "a tin of beans"],
  [1, "a bag of sugar"],
  [2, "a 2 litre bottle of water"],
  [5, "five bags of sugar"],
  [10, "a packed rucksack"],
  [20, "a packed suitcase"],
];
export const neverWords = "Never for anything that holds a person up, or that could hurt someone if it broke: a swing, a step, a helmet strap, a shelf over a bed.";
export const mostSaid = 50;
const mostSentence = 240;
export const wayNames: Readonly<Record<WayUp["id"], string>> = { now: "As it is", side: "Tipped sideways", over: "Tipped back" };

export function weigh(kg: number): string {
  if (kg < 0.095) return `${Math.max(1, Math.round(kg * 1000))} g`;
  if (kg < 0.95) return `${Math.round(kg * 100) * 10} g`;
  return `${kg < 9.95 ? Number(kg.toFixed(1)) : Math.round(kg)} kg`;
}

export function likeWords(kg: number): string {
  let best = everyday[0] as [number, string];
  for (const one of everyday) if (Math.abs(Math.log(one[0] / kg)) < Math.abs(Math.log(best[0] / kg))) best = one;
  return `about ${best[1]}`;
}

export function rangeWords(low: number, high: number): string {
  if (low >= mostSaid) return `over ${mostSaid} kg`;
  if (high >= mostSaid) return `${weigh(low)} or more`;
  const [from, to] = [weigh(low), weigh(high)];
  if (from === to) return `about ${from}`;
  return from.endsWith(" kg") && to.endsWith(" kg") ? `${from.slice(0, -3)} to ${to}` : `${from} to ${to}`;
}

export function bendWords(mm: number): string {
  return mm < 0.05 ? "less than 0.1 mm" : `about ${mm < 10 ? Number(mm.toFixed(1)) : Math.round(mm)} mm`;
}

export function heldWords(marks: Marks): string {
  const words = marks.held.map((one) => one.words);
  if (words.length === 1) return words[0] ?? "";
  const holes = words.filter((one) => one.endsWith(" hole"));
  if (holes.length === words.length) return `${words.length} holes${new Set(holes).size === 1 ? `, ${(holes[0] ?? "").replace(/^the | hole$/g, "")}` : ""}`;
  return words.map((one) => one.replace(/,.*$/, "")).join(" and ");
}

export function floppy(found: Snapped): boolean {
  return found.droop * found.low > found.long * 0.1;
}

export function folded(found: Snapped, kg: number): boolean {
  return found.droop * kg > found.long * 0.5;
}

export type Verdict = { answer: "fine" | "problem" | "unknown"; head: string; say: string };

export function verdictOf(found: Snapped, kg: number): Verdict {
  const range = rangeWords(found.low, found.high);
  const load = weigh(kg);
  const folds = found.by === "fold";
  const where = `It'd go ${found.where}.`;
  if (floppy(found)) {
    if (folded(found, kg)) return { answer: "problem", head: `${load} is too much for it`, say: "It'd bend right over. It's too floppy for a figure on what would break it: that's further than this sum can follow." };
    if (found.droop * kg > found.long * 0.1) return { answer: "unknown", head: "Can't tell: it bends too far", say: `${load} would bend it ${bendWords(found.droop * kg)}, and this sum is only right while it bends a little.` };
    const close = kg * 2 > found.low;
    return { answer: close ? "unknown" : "fine", head: close ? `It'd probably hold ${load}, only just` : `It'd hold ${load}`, say: `It bends ${bendWords(found.droop * kg)} under that. It's too floppy for a figure on what would break it: first it bends further than this sum can follow.` };
  }
  const goes = folds ? `It'd bow out sideways and fold at ${range}, before it broke` : `It'd take ${range} to break it`;
  const more = folds ? "That's with nothing to steady it where it's pushed." : where;
  if (kg >= found.high) return { answer: "problem", head: `${load} would ${folds ? "fold" : "snap"} it`, say: `${goes}. ${more}` };
  if (kg >= found.low) return { answer: "problem", head: `${load} could ${folds ? "fold" : "snap"} it`, say: `${goes}, so ${load} is too close. ${more}` };
  if (kg * 2 > found.low) return { answer: "unknown", head: `It'd probably hold ${load}, only just`, say: `${goes}, which leaves little to spare. ${more}` };
  return { answer: "fine", head: `It'd hold ${load}`, say: `${goes}. ${more}` };
}

export function slowWords(found: Snapped, kg: number): string | null {
  const stress = found.stress * kg;
  if (stress < plastic.creeps || kg >= found.low) return null;
  return `Left loaded, it may slowly give. The plastic there is under ${Math.round(stress)} MPa, and printed PLA was seen starting to creep within an hour from about ${plastic.creeps}.`;
}

const plainWords = /[^A-Za-z0-9 .,:;'()/%+°×²³?!&_-]/g;

export function snapCheck(name: string, marks: Marks | null, found: Snapped | Untold | null, kg: number): Check[] {
  if (marks === null || found === null || marks.push === null) return [];
  const from = `${name}, held at ${marks.held.length > 2 ? `${marks.held.length} places` : heldWords(marks).replace(/,.*$/, "")} and pushed by ${weigh(kg)}: `;
  const said = "cant" in found ? { answer: "unknown" as const, words: `can't tell. ${found.cant}` } : { answer: verdictOf(found, kg).answer, words: `${lowered(verdictOf(found, kg).head)}. ${verdictOf(found, kg).say}` };
  const whole = `${from}${said.words}`.replace(plainWords, " ");
  const say = whole.length <= mostSentence ? whole : whole.slice(0, whole.lastIndexOf(". ", mostSentence - 1) + 1);
  return [{ id: `snap-${marks.part}`.slice(0, 60), group: "snap", answer: said.answer, say: `${say} Rough, and not for holding a person up.`, parts: [marks.part], at: "cant" in found ? null : found.box }];
}

function lowered(words: string): string {
  return /^[A-Z][a-z']/.test(words) ? words.charAt(0).toLowerCase() + words.slice(1) : words;
}

export function drawnBy(found: Snapped, kg: number): number {
  const real = found.droop * Math.min(mostSaid, Math.sqrt(found.low * found.high));
  if (real <= 0) return 1;
  const want = (found.long * 0.14) / real;
  const steps = [1, 2, 3, 5, 10, 20, 30, 50, 100, 200, 300, 500, 1000];
  const by = steps.filter((one) => one <= want).pop() ?? 1;
  return Math.min(by, (found.long * 0.35) / Math.max(1e-9, found.droop * kg));
}

export function moveWords(found: Snapped, kg: number): string {
  if (found.by === "fold") return "The picture shows which way it'd bow, not how far.";
  const by = drawnBy(found, kg);
  const times = by < 10 ? Number(by.toFixed(1)) : Math.round(by);
  const drawn = times > 1 ? `, drawn ${times} times bigger` : times < 1 ? ", further than it's drawn" : "";
  return `It bends ${folded(found, kg) ? "right over" : `${bendWords(found.droop * kg)} there`}${drawn}.`;
}

export function heatOf(near: number, into: Float32Array, at: number): void {
  const stops = [[0, 0.33, 0.4, 0.5], [0.5, 0.92, 0.66, 0.06], [1, 1, 0.07, 0.04]] as const;
  const value = Math.max(0, Math.min(1, near));
  const [from, to] = value < 0.5 ? [stops[0], stops[1]] : [stops[1], stops[2]];
  const by = (value - from[0]) / 0.5;
  for (let k = 0; k < 3; k += 1) into[at + k] = (from[k + 1] as number) + ((to[k + 1] as number) - (from[k + 1] as number)) * by;
}

export function arrowOf(at: V3, way: V3, long: number, inwards: boolean): Float32Array {
  const size = Math.max(9, Math.min(60, long * 0.42));
  const side = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const other = cross(way, side);
  const base = inwards ? -size : 0;
  const ring = (along: number, wide: number, turn: number): V3 => {
    const [c, s] = [Math.cos((turn * Math.PI) / 4) * wide, Math.sin((turn * Math.PI) / 4) * wide];
    return [0, 1, 2].map((k) => (at[k] as number) + (way[k] as number) * (base + along) + (side[k] as number) * c + (other[k] as number) * s) as V3;
  };
  const out: number[] = [];
  const neck = size * 0.62;
  for (let turn = 0; turn < 8; turn += 1) {
    const [a, b, c, d] = [ring(0, size * 0.055, turn), ring(0, size * 0.055, turn + 1), ring(neck, size * 0.055, turn), ring(neck, size * 0.055, turn + 1)];
    out.push(...a, ...b, ...c, ...b, ...d, ...c, ...ring(0, 0, 0), ...b, ...a);
    out.push(...ring(neck, size * 0.15, turn), ...ring(neck, size * 0.15, turn + 1), ...ring(size, 0, 0), ...ring(neck, 0, 0), ...ring(neck, size * 0.15, turn + 1), ...ring(neck, size * 0.15, turn));
  }
  return Float32Array.from(out);
}
