import { exactly, isObject } from "../benchcam/read.js";
import type { Point, ScreenPost, Show } from "./types.js";

export const screenPattern = /^[a-z0-9-]{8,40}$/;
export const fewestPoints = 3;
export const mostPoints = 64;
export const pointReach = 0.5;
export const smallestDot = 0.002;
export const biggestDot = 0.2;
export const smallestScreen = 100;
export const biggestScreen = 8_000;

function within(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && value >= least && value <= most;
}

function isSeq(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function isSide(value: unknown): value is number {
  return Number.isInteger(value) && within(value, smallestScreen, biggestScreen);
}

function readPoint(value: unknown): Point | null {
  if (!exactly(value, ["x", "y"])) return null;
  const { x, y } = value;
  return within(x, -pointReach, 1 + pointReach) && within(y, -pointReach, 1 + pointReach) ? { x, y } : null;
}

function readOneShow(value: unknown): Show | null {
  if (!isObject(value)) return null;
  if (value.kind === "ready" || value.kind === "dark") return exactly(value, ["kind"]) ? { kind: value.kind } : null;
  if (value.kind === "dot") {
    if (!exactly(value, ["kind", "x", "y", "r"])) return null;
    const { x, y, r } = value;
    return within(x, 0, 1) && within(y, 0, 1) && within(r, smallestDot, biggestDot) ? { kind: "dot", x, y, r } : null;
  }
  if (value.kind !== "ring" || !exactly(value, ["kind", "points"]) || !Array.isArray(value.points)) return null;
  if (value.points.length < fewestPoints || value.points.length > mostPoints) return null;
  const points = (value.points as unknown[]).map(readPoint);
  return points.some((point) => point === null) ? null : { kind: "ring", points: points as Point[] };
}

export function readShow(value: unknown): Show | null {
  return exactly(value, ["show"]) ? readOneShow(value.show) : null;
}

export function readScreen(value: unknown): ScreenPost | null {
  if (!exactly(value, ["id", "width", "height", "seen"])) return null;
  const { id, width, height, seen } = value;
  return typeof id === "string" && screenPattern.test(id) && isSide(width) && isSide(height) && isSeq(seen) ? { id, width, height, seen } : null;
}

export function readShown(value: unknown): number | null {
  return exactly(value, ["seq"]) && isSeq(value.seq) ? value.seq : null;
}
