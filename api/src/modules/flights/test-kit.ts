import type { Caller } from "../../caller.js";
import { filmEntryBytes, filmHeadBytes } from "./film.js";
import type { CraftDraft, FlightDraft, Point } from "./flights.js";

export const hubPage = "https://hub.home";
export const callers: readonly Caller[] = ["hub", "jarvis", "login", "wall", "deckbuilder", "location", "board", "gadget", "none"];
export const filmedAt = "2027-01-02T12:00:00.000Z";
export const savedAt = new Date("2027-01-02T12:05:00.000Z");
export const jpeg = (size = 20): Buffer => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size - 4, 7)]);

export function film(options: { pictures?: Buffer[]; width?: number; height?: number; magic?: string; count?: number; zero?: number; seconds?: number; mark?: [number, number]; lengths?: number[]; after?: Buffer } = {}): Buffer {
  const pictures = options.pictures ?? [jpeg(20), jpeg(31)];
  const head = Buffer.alloc(filmHeadBytes + pictures.length * filmEntryBytes);
  head.write(options.magic ?? "HHF1", 0, "latin1");
  head.writeUInt16LE(options.width ?? 320, 4);
  head.writeUInt16LE(options.height ?? 180, 6);
  head.writeUInt16LE(options.count ?? pictures.length, 8);
  head.writeUInt16LE(options.zero ?? 0, 10);
  pictures.forEach((picture, n) => {
    const at = filmHeadBytes + n * filmEntryBytes;
    head.writeFloatLE(options.seconds ?? n / 10 - 0.05, at);
    head.writeFloatLE(options.mark?.[0] ?? 0.5, at + 4);
    head.writeFloatLE(options.mark?.[1] ?? NaN, at + 8);
    head.writeUInt32LE(options.lengths?.[n] ?? picture.length, at + 12);
  });
  return Buffer.concat([head, ...pictures, options.after ?? Buffer.alloc(0)]);
}

export const path = (count = 4): Point[] => Array.from({ length: count }, (_, n) => [n / 100, n / 50, 1.6 - n / 1000, null, n === 0 ? null : -5.5]);

export function draft(over: Partial<FlightDraft> = {}): FlightDraft {
  return {
    at: filmedAt,
    craft: { name: "Example glider", length: 180, span: 250.5, weight: 9.3, balance: null },
    craftId: null,
    note: "flatter flaps",
    view: "side",
    launch: { by: "hand", pull: null, angle: 10 },
    fps: 59.94,
    landing: 0,
    path: path(),
    sums: { distance: 4.2, air: 1.1, speed: 5, angle: 12, release: 1.6, top: 1.9, glide: 2.6, steepest: 40, dropAt: null, landSpeed: 4, spread: 0.3 },
    ...over,
  };
}

export const craft = (over: Partial<CraftDraft> = {}): CraftDraft => ({ name: "Example glider", length: 180, span: 250.5, weight: 9.3, balance: 25, note: "card wing", ...over });

export function ids(): (bytes: number) => string {
  let n = 0;
  return (bytes) => (n += 1).toString(16).padStart(bytes * 2, "0");
}
