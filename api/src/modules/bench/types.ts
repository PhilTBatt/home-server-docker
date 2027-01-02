import type { Circuit } from "../circuits/model.js";
import type { Frame } from "../circuits/live.js";
import type { Build } from "../pc/model.js";

export type BenchKind = "walk" | "circuit" | "pc" | "case" | "model" | "picture";
export type Fact = [string, string];
export type OutlineBox = { role: "wall" | "floor" | "lid" | "rail" | "hole" | "round" | "board" | "metal" | "chip" | "sensor"; at: [number, number, number]; size: [number, number, number] };
export type OutlineLayer = { z: number; loops: number[][] };
export type OutlinePiece = { id: string; name: string; colour: string; boxes: OutlineBox[]; layers: OutlineLayer[]; high: number };
export type Outline = { size: [number, number, number]; pieces: OutlinePiece[]; bed?: number };
export type BenchDraw =
  | { by: "circuit"; circuit: Circuit; frame: Frame | null }
  | { by: "pc"; build: Build }
  | { by: "outline"; outline: Outline }
  | { by: "diagram"; circuit: Circuit }
  | { by: "picture"; id: string; film: boolean }
  | { by: "words" };
export type BenchPart = { id: string; name: string; facts: Fact[] };
export type BenchJoin = { id: string; colour: string; from: string; to: string; fromPin: number | null };
export type BenchStep = { id: string; short: string; say: string; done: string; parts: string[]; joins: string[]; facts: Fact[] };
export type Bench = {
  kind: "bench";
  guest: boolean;
  what: BenchKind | "none";
  id: string | null;
  title: string;
  rev: string;
  draw: BenchDraw;
  parts: BenchPart[];
  joins: BenchJoin[];
  steps: BenchStep[];
  stops: { id: string; name: string }[];
  at: number;
  flash: { what: "part" | "join"; id: string } | null;
  key: number;
  can: { move: boolean; listening: boolean; heardAt: string | null };
  problem?: string;
  notes: Fact[];
  heard: number | null;
};

export const mostStops = 12;
export const valueMost = 30;
export const nameMost = 18;

export function capital(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

export function cut(text: string, most: number): string {
  const chars = [...text.replace(/\s+/g, " ").trim()];
  return chars.length <= most ? chars.join("") : `${chars.slice(0, most - 1).join("").trimEnd()}…`;
}

export function ofModel(bench: { what: string; id: string | null }): boolean {
  return bench.what === "walk" && bench.id?.startsWith("model-") === true;
}

export function counted(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
