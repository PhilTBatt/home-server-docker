export const gadgetVersion = 1;

export const partIds = ["keypad", "oled", "dial", "dialtwo", "air", "light", "door", "wheels", "phone"] as const;
export type PartId = (typeof partIds)[number];
export type BoardWish = "auto" | "half" | "full";
export type Measure = { size: string; what: string; guess: number; least: number; most: number };
export type Copy = { id: string; rev: number };
export type CopyKind = "circuit" | "design";
export type Sizes = Partial<Record<PartId, Record<string, number>>>;
export type Gadget = { v: 1; name: string; board: BoardWish; first: "vcc" | "gnd"; parts: PartId[]; sizes: Sizes; copies: Partial<Record<CopyKind, Copy>> };
export type Problem = { problem: string };

export const most = { name: 40, jsonBytes: 8 * 1024 } as const;
export const gadgetNamePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:+&()'/_-]*$/;

const board = (what: string, wide: number, deep: number, least: number, room: number): Measure[] => [
  { size: "wide", what: `${what}, side to side`, guess: wide, least, most: room },
  { size: "deep", what: `${what}, top to bottom`, guess: deep, least, most: room },
];
const shaft = (which: string): Measure[] => [
  ...board(`${which} whole board`, 38, 38, 18, 50),
  { size: "thick", what: "From the top of its board to the flat face its thread rises from", guess: 6.5, least: 3, most: 15 },
  { size: "hole", what: "Its thread, straight across, plus half a millimetre", guess: 8, least: 5, most: 14 },
  { size: "right", what: "How far the shaft is right of the board's middle. Left is a minus number", guess: 0, least: -15, most: 15 },
  { size: "up", what: "How far the shaft is above the board's middle. Below is a minus number", guess: 0, least: -15, most: 15 },
];

export const measures: Readonly<Record<PartId, readonly Measure[]>> = {
  keypad: [
    ...board("The whole keypad, without its ribbon", 69, 76, 50, 110),
    { size: "tail", what: "Its ribbon, side to side", guess: 20, least: 10, most: 40 },
  ],
  oled: [
    ...board("The screen's whole board, with its pins at the top", 27.5, 27.5, 20, 45),
    { size: "thick", what: "From the front of the glass to the back of the board, without the pins", guess: 4, least: 2, most: 9 },
    { size: "window_wide", what: "The part that lights up, side to side, plus a millimetre", guess: 23, least: 15, most: 34 },
    { size: "window_deep", what: "The part that lights up, top to bottom, plus a millimetre", guess: 12, least: 8, most: 22 },
    { size: "right", what: "How far the middle of the lit part is right of the board's middle. Left is a minus number", guess: 0, least: -8, most: 8 },
    { size: "up", what: "How far the middle of the lit part is above the board's middle. Below is a minus number", guess: 0, least: -8, most: 8 },
  ],
  dial: shaft("The dial's"),
  dialtwo: shaft("The second dial's"),
  air: [...board("The air sensor's whole board", 27, 20, 9, 40), { size: "thick", what: "Its board and what's on it, without the pins", guess: 4, least: 2, most: 9 }],
  light: [
    ...board("The light sensor's whole board", 16.6, 16.5, 9, 40),
    { size: "thick", what: "Its board and what's on it, without the pins", guess: 3, least: 2, most: 9 },
    { size: "hole", what: "The hole over the sensor, straight across", guess: 8, least: 4, most: 9 },
  ],
  door: [{ size: "cable", what: "The hole its two wires come out of, straight across", guess: 5, least: 3, most: 10 }],
  wheels: [
    { size: "wheel", what: "A wheel, straight across, tyre and all", guess: 60, least: 40, most: 80 },
    { size: "tread", what: "A wheel's tyre, how wide it is", guess: 8, least: 4, most: 20 },
    { size: "motor_long", what: "A motor's body along its longer side, without its two ears", guess: 23.2, least: 20, most: 30 },
    { size: "motor_thick", what: "A motor's body along its shorter side", guess: 12.5, least: 10, most: 20 },
    { size: "ears", what: "A motor from the end of one ear to the end of the other", guess: 32.6, least: 26, most: 45 },
    { size: "behind", what: "From the back of a motor to the side of its ears that faces the back", guess: 16.5, least: 10, most: 30 },
    { size: "pack_long", what: "The motors' battery box, its longer side", guess: 63, least: 50, most: 75 },
    { size: "pack_wide", what: "The motors' battery box, its shorter side", guess: 58, least: 25, most: 70 },
    { size: "pack_tall", what: "The motors' battery box, how thick it is", guess: 16, least: 12, most: 32 },
    { size: "cells_long", what: "The Pico's battery box, its longer side", guess: 68, least: 40, most: 75 },
    { size: "cells_wide", what: "The Pico's battery box, its shorter side", guess: 47, least: 20, most: 70 },
    { size: "cells_tall", what: "The Pico's battery box, how thick it is", guess: 17, least: 8, most: 30 },
  ],
  phone: [
    { size: "long", what: "The phone, its longer side", guess: 164.2, least: 110, most: 175 },
    { size: "wide", what: "The phone, its shorter side", guess: 75, least: 55, most: 85 },
    { size: "thick", what: "The phone, how thick it is in its case, if it wears one", guess: 8.5, least: 6, most: 16 },
  ],
};

export const partNames: Readonly<Record<PartId, string>> = { keypad: "Keypad", oled: "Small screen", dial: "Dial", dialtwo: "Second dial", air: "Air sensor", light: "Light sensor", door: "Door contact", wheels: "Wheels, motors and battery boxes", phone: "Phone for its eyes" };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isPart = (value: unknown): value is PartId => typeof value === "string" && (partIds as readonly string[]).includes(value);
const only = (value: Record<string, unknown>, keys: readonly string[]): string | null => Object.keys(value).find((key) => !keys.includes(key)) ?? null;

export function partsProblem(parts: readonly PartId[]): string | null {
  if (parts.includes("dialtwo") && !parts.includes("dial")) return "A second dial needs a first one.";
  if (parts.includes("door") && (parts.includes("air") || parts.includes("light"))) return "The door contact and the room sensors can't share a Pico yet: its program sends one or the other.";
  if (parts.includes("phone") && !parts.includes("wheels")) return "The phone rides on a robot, so it needs the wheels first.";
  if (parts.includes("wheels") && parts.some((id) => id !== "wheels" && id !== "phone")) return "Only a phone can go on a robot.";
  return null;
}

function readSizes(value: unknown): { sizes: Sizes } | Problem {
  if (!isObject(value)) return { problem: "'sizes' has to be an object." };
  const sizes: Sizes = {};
  for (const [id, given] of Object.entries(value)) {
    if (!isPart(id) || !isObject(given)) return { problem: `'sizes' can't have '${id.slice(0, 20)}' in it.` };
    const kept: Record<string, number> = {};
    for (const [size, amount] of Object.entries(given)) {
      const known = measures[id].find((one) => one.size === size);
      if (known === undefined) return { problem: `${partNames[id]} has no size called '${size.slice(0, 20)}'.` };
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount < known.least || amount > known.most) return { problem: `${partNames[id]}: ${known.what.toLowerCase()} has to be ${known.least} to ${known.most} mm.` };
      kept[size] = Math.round(amount * 10) / 10;
    }
    if (Object.keys(kept).length > 0) sizes[id] = kept;
  }
  return { sizes };
}

function readCopies(value: unknown): { copies: Gadget["copies"] } | Problem {
  if (!isObject(value) || only(value, ["circuit", "design"]) !== null) return { problem: "'copies' can only have a circuit and a design in it." };
  const copies: Gadget["copies"] = {};
  for (const [kind, copy] of Object.entries(value)) {
    if (!isObject(copy) || only(copy, ["id", "rev"]) !== null || typeof copy.id !== "string" || !/^[0-9a-f]{8}$/.test(copy.id) || typeof copy.rev !== "number" || !Number.isSafeInteger(copy.rev) || copy.rev < 1) return { problem: `Its ${kind} has to be { id, rev }.` };
    copies[kind as CopyKind] = { id: copy.id, rev: copy.rev };
  }
  return { copies };
}

export function readGadget(value: unknown): { gadget: Gadget } | Problem {
  if (!isObject(value)) return { problem: "A gadget has to be an object." };
  const odd = only(value, ["v", "name", "board", "first", "parts", "sizes", "copies"]);
  if (odd !== null) return { problem: `A gadget can't have '${odd.slice(0, 20)}' in it.` };
  if (value.v !== gadgetVersion) return { problem: "Only version 1 gadgets can be read." };
  if (typeof value.name !== "string") return { problem: "A gadget needs a name." };
  const name = value.name.trim().replace(/ {2,}/g, " ");
  if (name.length > most.name || !gadgetNamePattern.test(name)) return { problem: `Its name has to be 1 to ${most.name} plain letters, digits, spaces or . , : + & ( ) ' / _ - and start with a letter or digit.` };
  if (value.board !== "auto" && value.board !== "half" && value.board !== "full") return { problem: "'board' has to be auto, half or full." };
  if (value.first !== "vcc" && value.first !== "gnd") return { problem: "'first' is the screen's first pin: vcc or gnd." };
  if (!Array.isArray(value.parts) || value.parts.length > partIds.length || !value.parts.every(isPart) || new Set(value.parts).size !== value.parts.length) return { problem: `'parts' has to be a list of different parts, each one of: ${partIds.join(", ")}.` };
  const wanted = value.parts as PartId[];
  const clash = partsProblem(wanted);
  if (clash !== null) return { problem: clash };
  const sizes = readSizes(value.sizes);
  if ("problem" in sizes) return sizes;
  const copies = readCopies(value.copies);
  if ("problem" in copies) return copies;
  return { gadget: { v: gadgetVersion, name, board: value.board, first: value.first, parts: partIds.filter((id) => wanted.includes(id)), sizes: sizes.sizes, copies: copies.copies } };
}

export function sizeOf(gadget: Pick<Gadget, "sizes">, id: PartId, size: string): number {
  return gadget.sizes[id]?.[size] ?? measures[id].find((one) => one.size === size)?.guess ?? 0;
}

export function unmeasured(gadget: Pick<Gadget, "sizes" | "parts">): PartId[] {
  return gadget.parts.filter((id) => measures[id].some((one) => gadget.sizes[id]?.[one.size] === undefined));
}

export const knownSizes: Sizes = { keypad: { wide: 70, deep: 78 }, oled: { wide: 28, deep: 22 } };

export function started(name: string, parts: readonly string[], first: Gadget["first"] = "vcc"): { gadget: Gadget } | Problem {
  const sizes = Object.fromEntries(Object.entries(knownSizes).filter(([id]) => parts.includes(id)));
  return readGadget({ v: gadgetVersion, name, board: "auto", first, parts: [...parts], sizes, copies: {} });
}
