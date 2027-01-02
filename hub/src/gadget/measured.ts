import { cleaned } from "../circuits/owned.js";
import { measures, type Gadget, type PartId } from "./format.js";

export type Thing = { id: string; name: string; long: number; wide: number; thick: number | null };
export type Offer = { key: string; what: string; things: { thing: Thing; sizes: Record<string, number>; on: boolean }[] };
type Group = { what: string; long: string; wide: string; thick: string | null; named: RegExp };

export const offersMost = 4;

const groups: Readonly<Partial<Record<PartId, readonly Group[]>>> = {
  wheels: [
    { what: "The motors' battery box", long: "pack_long", wide: "pack_wide", thick: "pack_tall", named: /batter|\bcells?\b|\d ?x ?aa|\bpack\b/i },
    { what: "The Pico's battery box", long: "cells_long", wide: "cells_wide", thick: "cells_tall", named: /batter|\bcells?\b|\d ?x ?aa|\bpack\b/i },
  ],
  phone: [{ what: "The phone", long: "long", wide: "wide", thick: "thick", named: /phone|mobile|pixel|galaxy|motorola|\bmoto\b/i }],
  keypad: [{ what: "The keypad", long: "deep", wide: "wide", thick: null, named: /key ?pad/i }],
  oled: [{ what: "The screen's board", long: "wide", wide: "deep", thick: "thick", named: /oled|screen|display|ssd ?1306/i }],
  air: [{ what: "The air sensor's board", long: "wide", wide: "deep", thick: "thick", named: /\bair\b|bme ?280|bmp ?280/i }],
  light: [{ what: "The light sensor's board", long: "wide", wide: "deep", thick: "thick", named: /\blight\b|veml|\blux\b/i }],
  dial: [{ what: "The dial's board", long: "wide", wide: "deep", thick: null, named: /\bdial\b|encoder|knob/i }],
  dialtwo: [{ what: "The second dial's board", long: "wide", wide: "deep", thick: null, named: /\bdial\b|encoder|knob/i }],
};
const anyName: readonly PartId[] = ["wheels", "phone"];

const isMm = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

export function readThings(value: unknown): Thing[] | null {
  const sizes = typeof value === "object" && value !== null ? (value as { sizes?: unknown }).sizes : undefined;
  if (!Array.isArray(sizes)) return null;
  return sizes.slice(0, 300).flatMap((raw: unknown) => {
    if (typeof raw !== "object" || raw === null) return [];
    const { id, name, long, wide, thick } = raw as Record<string, unknown>;
    const called = typeof name === "string" ? cleaned(name).slice(0, 40) : "";
    return typeof id !== "string" || called === "" || !isMm(long) || !isMm(wide) ? [] : [{ id: id.slice(0, 16), name: called, long: Math.max(long, wide), wide: Math.min(long, wide), thick: isMm(thick) ? thick : null }];
  });
}

export function offersFor(gadget: Pick<Gadget, "sizes">, id: PartId, things: readonly Thing[]): Offer[] {
  return (groups[id] ?? []).flatMap((group) => {
    const fitting = things.flatMap((thing) => {
      const sizes: Record<string, number> = { [group.long]: thing.long, [group.wide]: thing.wide };
      if (group.thick !== null && thing.thick !== null) sizes[group.thick] = thing.thick;
      const fits = Object.entries(sizes).every(([size, mm]) => measures[id].some((one) => one.size === size && mm >= one.least && mm <= one.most));
      const named = group.named.test(thing.name);
      return fits && (named || anyName.includes(id)) ? [{ thing, sizes, named, on: Object.entries(sizes).every(([size, mm]) => gadget.sizes[id]?.[size] === mm) }] : [];
    });
    const first = [...fitting.filter((one) => one.named), ...fitting.filter((one) => !one.named)].slice(0, offersMost);
    return first.length === 0 ? [] : [{ key: group.long, what: group.what, things: first.map(({ thing, sizes, on }) => ({ thing, sizes, on })) }];
  });
}
