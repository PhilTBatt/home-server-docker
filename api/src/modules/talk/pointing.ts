import { readPointing as readWandPointing, titleOf, type PointingKind as WandPointingKind } from "../wand/wand.js";

export const pointingHeader = "talk-pointing";
export type PointingKind = Exclude<WandPointingKind, "none">;
export type Pointing = { kind: PointingKind; key: string; title: string };

export const mostPointingHeader = 1024;

export function readPointing(value: unknown): Pointing | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { kind, key } = value as Record<string, unknown>;
  if (typeof kind !== "string" || typeof key !== "string" || kind === "none") return null;
  const pointing = readWandPointing(`${kind}:${key}`);
  if (pointing === null || pointing === "wrong") return null;
  return { kind: pointing.kind, key: pointing.key, title: titleOf(pointing) };
}

export function pointingFromHeader(header: unknown): Pointing | null | "dropped" {
  if (header === undefined) return null;
  if (typeof header !== "string" || header.length === 0 || header.length > mostPointingHeader) return "dropped";
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeURIComponent(header));
  } catch {
    return "dropped";
  }
  return readPointing(parsed) ?? "dropped";
}

export function pointingToHeader(pointing: Pointing): string {
  return encodeURIComponent(JSON.stringify(pointing));
}
