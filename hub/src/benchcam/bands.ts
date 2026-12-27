import { flatMargin, type Spot } from "./flat.js";
import type { Flat } from "./flatten.js";
import { fullOf, hueOf } from "./colours.js";
import { toPixel, type Sheet } from "./sheet.js";

export type BandName = "black" | "brown" | "red" | "orange" | "yellow" | "green" | "blue" | "violet" | "grey" | "white" | "gold" | "silver";
export const digitNames: readonly BandName[] = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];
export const bandSettings = { step: 0.035, beside: 0.16, thin: 0.1, towards: 0.46, leastPitch: 19 } as const;

export function bandsFor(ohms: number, digits: 2 | 3): BandName[] | null {
  if (!Number.isFinite(ohms) || ohms <= 0) return null;
  let power = Math.floor(Math.log10(ohms) + 1e-9) - digits + 1;
  let head = Math.round(ohms / 10 ** power);
  if (head >= 10 ** digits) {
    head = Math.round(head / 10);
    power += 1;
  }
  const by = power === -1 ? "gold" : power === -2 ? "silver" : digitNames[power];
  return by === undefined ? null : [...[...String(head)].map((digit) => digitNames[Number(digit)]), by];
}

type Tone = [number, number, number];

function toneAt(flat: Flat, sheet: Sheet, x: number, y: number): Tone {
  const px = Math.min(flat.width - 1, Math.max(0, Math.round((x + flatMargin) * flat.scale - 0.5)));
  const py = Math.min(flat.height - 1, Math.max(0, Math.round((y + flatMargin) * flat.scale - 0.5)));
  const at = (py * flat.width + px) * 4;
  const from = (Math.round(toPixel(y)) * sheet.wide + Math.round(toPixel(x))) * 3;
  return [0, 1, 2].map((c) => flat.data[at + c] / sheet.lit[from + c]) as Tone;
}

export function profileOf(flat: Flat, sheet: Sheet, from: Spot, to: Spot): Tone[] {
  const long = Math.hypot(to.x - from.x, to.y - from.y);
  const [ux, uy] = [(to.x - from.x) / long, (to.y - from.y) / long];
  const count = Math.max(8, Math.round(long / bandSettings.step));
  const wide = Math.max(1, Math.round(bandSettings.beside * flat.scale));
  return Array.from({ length: count + 1 }, (_, index) => {
    const sum: Tone = [0, 0, 0];
    for (let side = -wide; side <= wide; side += 1) {
      const off = (side / wide) * bandSettings.beside;
      const x = from.x + (ux * long * index) / count - uy * off;
      const y = from.y + (uy * long * index) / count + ux * off;
      const tone = toneAt(flat, sheet, x, y);
      for (let c = 0; c < 3; c += 1) sum[c] += tone[c] / (2 * wide + 1);
    }
    return sum;
  });
}

export function bandName([r, g, b]: Tone): BandName | null {
  const most = Math.max(r, g, b);
  const full = fullOf(r, g, b);
  const hue = hueOf(r, g, b);
  if (most < 0.3 && full < 0.45) return "black";
  if (full < 0.18) return most > 0.86 ? "white" : most < 0.72 && most > 0.36 ? "grey" : null;
  if (full < 0.4) return null;
  if (hue >= -22 && hue <= 10) return most > 0.5 && full > 0.55 ? "red" : null;
  if (hue > 13 && hue <= 38) return most < 0.58 ? "brown" : most > 0.72 && full > 0.7 ? "orange" : null;
  if (hue >= 45 && hue <= 66) return most > 0.7 && full > 0.6 ? "yellow" : null;
  if (hue >= 95 && hue <= 165) return "green";
  if (hue >= 200 && hue <= 238) return full > 0.5 ? "blue" : null;
  if (hue >= 255 && hue <= 310) return "violet";
  return null;
}

export type Band = { name: BandName | null; at: number };
type Run = { name: BandName | null; from: number; long: number };

export function bandsSeen(profile: readonly Tone[]): Band[] {
  const runs: Run[] = [];
  const add = (run: Run): void => {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.name === run.name) last.long = run.from + run.long - last.from;
    else runs.push(run);
  };
  const raw: Run[] = [];
  profile.forEach((tone, from) => {
    const name = bandName(tone);
    const last = raw[raw.length - 1];
    if (last !== undefined && last.name === name) last.long += 1;
    else raw.push({ name, from, long: 1 });
  });
  for (const run of raw) if (run.long >= Math.round(bandSettings.thin / bandSettings.step)) add(run);
  const between = new Map<BandName | null, number>();
  for (const { name, long } of runs.slice(1, -1)) between.set(name, (between.get(name) ?? 0) + 1 + (name === null ? 0.5 : 0) + long / 1000);
  const [body] = [...between].sort((a, b) => b[1] - a[1])[0] ?? [null];
  const bands = runs.filter(({ name }) => name !== body && (name !== null || body === null)).map(({ name, from, long }) => ({ name, at: (from + long / 2) / profile.length }));
  const leg = (band: Band | undefined): boolean => band !== undefined && (band.name === "white" || band.name === "grey" || band.name === null);
  while (leg(bands[0])) bands.shift();
  while (leg(bands[bands.length - 1])) bands.pop();
  return bands;
}

export function bandsMatch(seen: readonly Band[], ohms: number): boolean {
  const turned = [...seen].reverse().map(({ name, at }) => ({ name, at: 1 - at }));
  return ([2, 3] as const).some((digits) => {
    const want = bandsFor(ohms, digits);
    if (want === null) return false;
    return [seen, turned].some((way) => {
      if (way.length !== want.length && way.length !== want.length + 1) return false;
      const place = want.reduce((sum, _, index) => sum + way[index].at, 0) / want.length;
      return place < bandSettings.towards && want.every((name, index) => way[index].name === name);
    });
  });
}
