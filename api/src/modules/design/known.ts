import type { DesignDraft, DesignParam } from "./scad.js";
import { gadgetParts } from "./known-gadget.js";
import { robotParts } from "./known-robot.js";
import { roomParts } from "./known-room.js";

export const partGroups = ["gadget", "room", "robot"] as const;
export type PartGroup = (typeof partGroups)[number];
export type SizeWay = "width" | "length" | "height" | "thickness" | "diameter" | "hole" | "gap" | "count" | "angle" | "other";
export type KnownSize = DesignParam & { way: SizeWay; words: readonly string[]; ask: string | null; screw?: true; fits?: true };
export type KnownPart = { id: string; title: string; names: readonly string[]; group: PartGroup; about: string; print: string; scad: string; sizes: readonly KnownSize[] };

export const knownParts: readonly KnownPart[] = [...gadgetParts, ...roomParts, ...robotParts];

export function knownPart(id: string): KnownPart | null {
  return knownParts.find((one) => one.id === id) ?? null;
}

export function draftOf(part: KnownPart, values: Readonly<Record<string, number>> = {}): DesignDraft {
  return { title: part.title, scad: part.scad, params: part.sizes.map(({ name, label, value, min, max, step, unit }) => ({ name, label, value: values[name] ?? value, min, max, step, unit })) };
}
