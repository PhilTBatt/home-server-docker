import type { Part } from "../circuits/model.js";
import { bandSettings, bandsMatch, bandsSeen, profileOf } from "./bands.js";
import { fullOf, hueIn, hueOf } from "./colours.js";
import { leanAt } from "./eye.js";
import type { Spot } from "./flat.js";
import type { Flat } from "./flatten.js";
import type { HoleSeen } from "./hole-state.js";
import { sheetScale, toPixel, toUnit, type Sheet } from "./sheet.js";
import type { StepVerdict } from "./types.js";
import { unsure } from "./verdict.js";
import { joinedTo } from "./wire-check.js";

export type PartLook = { before: Sheet; now: Sheet; flat: Flat; holes: readonly HoleSeen[]; mask: Uint8Array; part: Part; value: number | null };

export const partSettings = { least: 0.4, around: 1.05, board: 0.55, pico: 1.3, resistor: 0.75, leg: 0.95 } as const;

const gapOf = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y);

function legsOf(look: PartLook, across: number, down: number): HoleSeen[] | null {
  const legs: HoleSeen[] = [];
  for (const hole of look.part.at) {
    const own = look.holes.find((one) => one.hole === hole);
    if (own === undefined) return null;
    const to = across === 0 && down === 0 ? own : look.holes.find((one) => Math.abs(one.x - own.x - across) < 0.05 && Math.abs(one.y - own.y - down) < 0.05);
    if (to === undefined) return null;
    legs.push(to);
  }
  return legs;
}

function filled(look: PartLook, legs: readonly HoleSeen[]): boolean {
  return legs.every((leg) => leg.empty && leg.filled);
}

function edged(look: PartLook, legs: readonly HoleSeen[], under: (spot: Spot) => boolean): boolean {
  return look.holes.every((hole) => legs.includes(hole) || hole.clear || under(hole) || !legs.some((leg) => gapOf(leg, hole) < partSettings.around));
}

function countIn(sheet: Sheet, x0: number, y0: number, x1: number, y1: number, is: (r: number, g: number, b: number, at: number) => boolean): number {
  let all = 0;
  let hits = 0;
  for (let y = Math.max(0, Math.round(toPixel(y0))); y <= Math.min(sheet.high - 1, Math.round(toPixel(y1))); y += 1) {
    for (let x = Math.max(0, Math.round(toPixel(x0))); x <= Math.min(sheet.wide - 1, Math.round(toPixel(x1))); x += 1) {
      const at = y * sheet.wide + x;
      all += 1;
      if (is(sheet.tone[at * 3], sheet.tone[at * 3 + 1], sheet.tone[at * 3 + 2], at)) hits += 1;
    }
  }
  return all === 0 ? 0 : hits / all;
}

const green = (r: number, g: number, b: number): boolean => fullOf(r, g, b) > 0.3 && hueIn(hueOf(r, g, b), { from: 95, to: 175 });
const silver = (r: number, g: number, b: number): boolean => fullOf(r, g, b) < 0.24 && Math.max(r, g, b) > 0.42;

function picoVerdict(look: PartLook): StepVerdict {
  const legs = legsOf(look, 0, 0);
  if (legs === null || legs.length !== 40) return unsure("covered");
  const { now, holes } = look;
  const xs = legs.map((leg) => leg.x);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [legs[0].y, legs[39].y].sort((a, b) => a - b);
  const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const lean = leanAt(now.eye, middle.x, middle.y);
  const up = { x: lean.x * partSettings.pico, y: lean.y * partSettings.pico };
  const covered = legs.filter((leg) => leg.filled).length;
  const body = countIn(now, x0 + up.x, y0 + 0.4 + up.y, x1 + up.x, y1 - 0.4 + up.y, (r, g, b, at) => look.mask[at] === 1 && green(r, g, b));
  if (covered < 40 || body < partSettings.board) return shifted(look, legs);
  const beyond = (x: number): HoleSeen[] => holes.filter((hole) => Math.abs(hole.x - x) < 0.05 && hole.y > y0 - 0.5 && hole.y < y1 + 0.5 && hole.row.length === 1);
  const free = (x: number): boolean | null => {
    const list = beyond(x);
    return list.length === 0 ? null : list.filter((hole) => hole.clear).length >= Math.ceil(list.length / 2);
  };
  const sides = [free(x0 - 1), free(x1 + 1)];
  if (sides.includes(false) || sides.every((side) => side === null)) return unsure("covered");
  const rows = [y0 - 1, y1 + 1].map((y) => holes.filter((hole) => Math.abs(hole.y - y) < 0.05 && hole.x >= x0 && hole.x <= x1));
  if (rows.some((row) => row.length > 0 && row.filter((hole) => hole.clear).length < row.length * 0.5)) return unsure("covered");
  const usbLeft = legs[0].x < middle.x;
  const endAt = (left: boolean): number => {
    const edge = left ? x0 - 0.54 + up.x : x1 + 0.54 + up.x;
    return countIn(now, left ? edge + 0.25 : edge - 1.1, middle.y - 0.8 + up.y, left ? edge + 1.1 : edge - 0.25, middle.y + 0.8 + up.y, silver);
  };
  return endAt(usbLeft) > 0.7 && endAt(!usbLeft) < 0.25 ? { kind: "ticked" } : endAt(!usbLeft) > 0.7 && endAt(usbLeft) < 0.25 ? { kind: "wrong", what: "way-round", hole: null, want: null, colour: null } : unsure("covered");
}

function resistorVerdict(look: PartLook): StepVerdict {
  const legs = legsOf(look, 0, 0);
  if (legs === null || legs.length !== 2 || look.value === null) return unsure("covered");
  const [a, b] = legs;
  const long = gapOf(a, b);
  if (!filled(look, legs)) return shifted(look, legs);
  if (long < 2.9) return unsure("covered");
  const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
  const under = (spot: Spot): boolean => {
    const along = (spot.x - a.x) * ux + (spot.y - a.y) * uy;
    return along > 0.4 && along < long - 0.4 && Math.abs(-(spot.x - a.x) * uy + (spot.y - a.y) * ux) < 1.3;
  };
  if (!edged(look, legs, under)) return unsure("covered");
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const lean = leanAt(look.now.eye, middle.x, middle.y);
  const cells: { along: number; beside: number }[] = [];
  const reach = long / 2 + 0.4;
  for (let y = Math.round(toPixel(middle.y - reach)); y <= toPixel(middle.y + reach); y += 1) for (let x = Math.round(toPixel(middle.x - reach)); x <= toPixel(middle.x + reach); x += 1) {
    if (x < 0 || y < 0 || x >= look.now.wide || y >= look.now.high) continue;
    const at = y * look.now.wide + x;
    const [r, g, bl] = [look.now.tone[at * 3], look.now.tone[at * 3 + 1], look.now.tone[at * 3 + 2]];
    if (look.mask[at] === 0 || fullOf(r, g, bl) < 0.2) continue;
    const [dx, dy] = [toUnit(x) - middle.x, toUnit(y) - middle.y];
    const along = dx * ux + dy * uy;
    const beside = -dx * uy + dy * ux;
    if (Math.abs(along) < long / 2 && Math.abs(beside) < 1.2) cells.push({ along, beside });
  }
  if (cells.length < partSettings.resistor * sheetScale * sheetScale) return unsure("faint");
  const alongs = cells.map((cell) => cell.along).sort((p, q) => p - q);
  const besides = cells.map((cell) => cell.beside).sort((p, q) => p - q);
  const at = (list: number[], share: number): number => list[Math.min(list.length - 1, Math.floor(list.length * share))];
  const [low, high] = [at(alongs, 0.015), at(alongs, 0.985)];
  const side = at(besides, 0.5);
  if (high - low < 1.9 || high - low > 3.1 || Math.abs(side) > 0.5 + Math.hypot(lean.x, lean.y) || at(besides, 0.95) - at(besides, 0.05) > 1.25) return unsure("faint");
  if (Math.min(look.flat.pitch, look.flat.scale) < bandSettings.leastPitch) return unsure("far");
  const spot = (along: number): Spot => ({ x: middle.x + ux * along - uy * side, y: middle.y + uy * along + ux * side });
  return bandsMatch(bandsSeen(profileOf(look.flat, look.now, spot(low + 0.06), spot(high - 0.06))), look.value) ? { kind: "ticked" } : unsure("faint");
}

function buttonVerdict(look: PartLook): StepVerdict {
  const legs = legsOf(look, 0, 0);
  if (legs === null || legs.length !== 4) return unsure("covered");
  if (!filled(look, legs)) return shifted(look, legs);
  const middle = { x: (legs[0].x + legs[1].x) / 2, y: (legs[0].y + legs[2].y) / 2 };
  const under = (spot: Spot): boolean => Math.abs(spot.x - middle.x) < 0.95 && Math.abs(spot.y - middle.y) < 1.7;
  if (!edged(look, legs, under)) return unsure("covered");
  const lean = leanAt(look.now.eye, middle.x, middle.y);
  const [cx, cy] = [middle.x + lean.x * 1.8, middle.y + lean.y * 1.8];
  const cap = countIn(look.now, cx - 0.35, cy - 0.35, cx + 0.35, cy + 0.35, (r, g, b, at) => look.mask[at] === 1 && Math.max(r, g, b) < 0.4);
  const corners = [-0.88, 0.88].flatMap((x) => [-0.88, 0.88].map((y) => countIn(look.now, cx + x - 0.12, cy + y - 0.12, cx + x + 0.12, cy + y + 0.12, silver)));
  return cap > 0.6 && corners.filter((corner) => corner > 0.6).length >= 3 ? { kind: "ticked" } : unsure("covered");
}

function shifted(look: PartLook, legs: readonly HoleSeen[]): StepVerdict {
  if (!legs.every((leg) => leg.empty) || !legs.some((leg) => leg.clear) || legs.length > 4) return unsure("covered");
  const fits: HoleSeen[][] = [];
  for (let down = -2; down <= 2; down += 1) for (let across = -4; across <= 4; across += 1) {
    if (across === 0 && down === 0) continue;
    const other = legsOf(look, across, down);
    if (other !== null && filled(look, other)) fits.push(other);
  }
  const one = fits[0];
  if (fits.length !== 1) return unsure("covered");
  const sameRail = (leg: HoleSeen, index: number): boolean => leg.row.length === 2 && leg.row === (legs[index] as HoleSeen).row;
  const joined = (leg: HoleSeen, index: number): boolean => joinedTo(leg.hole, (legs[index] as HoleSeen).hole);
  const out = one.findIndex((leg, index) => !sameRail(leg, index) && !joined(leg, index));
  if (out < 0) return unsure(one.every(joined) ? "joined" : "rail");
  return { kind: "wrong", what: "part", hole: (one[out] as HoleSeen).hole, want: (legs[out] as HoleSeen).hole, colour: null };
}

export function partVerdict(look: PartLook): StepVerdict {
  let count = 0;
  for (const cell of look.mask) count += cell;
  const legs = legsOf(look, 0, 0);
  if (count / (sheetScale * sheetScale) < partSettings.least) return legs === null || legs.every((leg) => leg.clear || !leg.empty) ? { kind: "nothing" } : unsure("faint");
  if (legs === null) return unsure("rail");
  if (look.part.kind === "pico") return picoVerdict(look);
  if (look.part.kind === "resistor") return resistorVerdict(look);
  if (look.part.kind === "button") return buttonVerdict(look);
  return shifted(look, legs);
}
