import { doneMost, sayMost } from "../guides/guides.js";
import { mostPieces, pieceIdPattern, pieceNameMost, pieceWords } from "./pieces.js";

export const wheres = ["start", "above", "below", "left", "right", "front", "back", "inside"] as const;
export const ways = ["as-printed", "upside-down", "on-its-side", "stood-up"] as const;
export const holdings = ["push", "clip", "slide", "screw", "glue", "rest"] as const;
export const sureWords = ["high", "medium", "low"] as const;
export type Where = (typeof wheres)[number];
export type Way = (typeof ways)[number];
export type Holds = (typeof holdings)[number];
export type Sure = (typeof sureWords)[number];
export type PieceStep = { say: string; done: string; pieces: string[]; on: string | null; where: Where; way: Way; holds: Holds };
export type WrittenSteps = { names: { piece: string; name: string }[]; steps: PieceStep[]; sure: Sure };
export type KeptSteps = { by: "claude" | "hand"; edited: boolean; sure: Sure | null; at: string; names: Record<string, string>; steps: PieceStep[] };

export const mostSteps = 40;
export const mostTogether = 12;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(value: Record<string, unknown>, keys: string): boolean {
  return Object.keys(value).sort().join(",") === keys;
}

function oneOf<T extends string>(words: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (words as readonly string[]).includes(value);
}

export function stepWords(value: unknown, most: number): string | null {
  if (typeof value !== "string" || value.length > most * 8) return null;
  const plain = value.replace(/\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+/gi, " ").replace(/[<>{}`\\]+/g, " ");
  const whole = pieceWords(plain, most * 8);
  if (whole === null || whole.length <= most) return whole;
  const cut = (pieceWords(whole, most - 1) ?? "").replace(/\s+\S*$/, "").replace(/[,;:.\s]+$/, "");
  return cut === "" ? pieceWords(whole, most) : `${cut}\u2026`;
}

export function readStep(value: unknown, pieces: readonly string[]): PieceStep | null {
  if (!isObject(value) || !keysAre(value, "done,holds,on,pieces,say,way,where")) return null;
  const say = stepWords(value.say, sayMost);
  const done = stepWords(value.done, doneMost);
  if (say === null || done === null || !oneOf(wheres, value.where) || !oneOf(ways, value.way) || !oneOf(holdings, value.holds)) return null;
  if (!Array.isArray(value.pieces) || value.pieces.length > mostTogether || new Set(value.pieces).size !== value.pieces.length) return null;
  if (!value.pieces.every((one) => typeof one === "string" && pieces.includes(one))) return null;
  if (value.on !== null && (typeof value.on !== "string" || !pieces.includes(value.on))) return null;
  return { say, done, pieces: [...(value.pieces as string[])], on: value.on as string | null, where: value.where, way: value.way, holds: value.holds };
}

export function settled(steps: readonly PieceStep[]): PieceStep[] {
  const placed = new Set<string>();
  return steps.map((step) => {
    const first = placed.size === 0 && step.pieces.length > 0;
    const on = step.on !== null && placed.has(step.on) && !step.pieces.includes(step.on) ? step.on : null;
    for (const piece of step.pieces) placed.add(piece);
    return { ...step, on: first || step.pieces.length === 0 ? null : on, where: first ? "start" : step.where };
  });
}

export function readSteps(value: unknown, pieces: readonly string[]): PieceStep[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > mostSteps) return null;
  const steps: PieceStep[] = [];
  for (const one of value as unknown[]) {
    const step = readStep(one, pieces);
    if (step === null) return null;
    steps.push(step);
  }
  return settled(steps);
}

export function readNames(value: unknown, pieces: readonly string[]): { piece: string; name: string }[] | null {
  if (!Array.isArray(value) || value.length > mostPieces) return null;
  const names: { piece: string; name: string }[] = [];
  for (const one of value as unknown[]) {
    if (!isObject(one) || !keysAre(one, "name,piece") || typeof one.piece !== "string" || !pieces.includes(one.piece) || names.some((other) => other.piece === one.piece)) return null;
    const name = stepWords(one.name, pieceNameMost);
    if (name === null) return null;
    names.push({ piece: one.piece, name });
  }
  return names;
}

export function readWritten(value: unknown, pieces: readonly string[]): WrittenSteps | null {
  if (!isObject(value) || !keysAre(value, "names,steps,sure") || !oneOf(sureWords, value.sure)) return null;
  const names = readNames(value.names, pieces);
  const steps = readSteps(value.steps, pieces);
  return names === null || steps === null ? null : { names, steps, sure: value.sure };
}

export function namesKept(names: readonly { piece: string; name: string }[]): Record<string, string> {
  return Object.fromEntries(names.map((one) => [one.piece, one.name]));
}

const anyPiece = Array.from({ length: mostPieces }, (_, index) => `p${index + 1}`);

export function readKeptSteps(value: unknown): KeptSteps | null {
  if (!isObject(value) || !keysAre(value, "at,by,edited,names,steps,sure")) return null;
  if ((value.by !== "claude" && value.by !== "hand") || typeof value.edited !== "boolean" || !(value.sure === null || oneOf(sureWords, value.sure))) return null;
  if (typeof value.at !== "string" || !Number.isFinite(Date.parse(value.at)) || !isObject(value.names)) return null;
  const names: Record<string, string> = {};
  for (const [piece, name] of Object.entries(value.names)) {
    if (!pieceIdPattern.test(piece) || stepWords(name, pieceNameMost) !== name) return null;
    names[piece] = name as string;
  }
  const steps = readSteps(value.steps, anyPiece);
  return steps === null ? null : { by: value.by, edited: value.edited, sure: value.sure as Sure | null, at: value.at, names, steps };
}

export function notInAnyStep(steps: readonly PieceStep[], pieces: readonly string[]): string[] {
  return pieces.filter((piece) => !steps.some((step) => step.pieces.includes(piece)));
}
