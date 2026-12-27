import type { WireColour } from "../circuits/model.js";
import { area, changeSettings, filledIn, newColour, newDark, newThings, wasLike } from "./changes.js";
import { colourSettings, fullOf, hueIn, hueOf, looseBy, sureHues, type Hue } from "./colours.js";
import { leanAt } from "./eye.js";
import type { Spot } from "./flat.js";
import type { HoleSeen } from "./hole-state.js";
import { sheetScale, toPixel, type Sheet } from "./sheet.js";
import { blobsOf, closed, cored, drawn, spotAt, strandOf, type End, type Strand } from "./trace.js";
import type { StepMark, StepVerdict } from "./types.js";
import { unsure } from "./verdict.js";

export const wireSettings = {
  leastWire: 0.28,
  otherWire: 0.3,
  piece: 0.2,
  join: 1.6,
  speck: 0.12,
  plugTall: 5.6,
  wireTall: 3.4,
  backBy: 0.4,
  unseen: 0.3,
  coreLeast: 0.32,
  coreMost: 0.41,
  coreOver: 0.05,
  corePeak: 0.37,
  footSlack: 0.35,
  busy: 0.18,
  wireWide: 0.8,
  endWide: 0.86,
  little: 0.4,
  gap: 5,
} as const;

type Traced = { strand: Strand; others: number };

function mended(mask: Uint8Array, before: Sheet, now: Sheet, band: Hue | null): Uint8Array {
  const { tone, wide, high } = now;
  const wider = closed(mask, wide, high, wireSettings.gap);
  const out = mask.slice();
  for (let at = 0; at < out.length; at += 1) {
    if (out[at] === 1 || wider[at] === 0) continue;
    const [r, g, b] = [tone[at * 3], tone[at * 3 + 1], tone[at * 3 + 2]];
    if (band === null ? fullOf(r, g, b) < 0.3 && !wasLike(before, at, r, g, b, changeSettings.changed) : fullOf(r, g, b) >= colourSettings.full && hueIn(hueOf(r, g, b), band, looseBy)) out[at] = 1;
  }
  return closed(out, wide, high, 2);
}

export function traced(mask: Uint8Array, before: Sheet, now: Sheet, band: Hue | null): Traced | null {
  const { wide, high } = now;
  let work = mended(mask, before, now, band);
  let blobs = blobsOf(work, wide, high, wireSettings.piece);
  for (let round = 0; round < 4 && blobs.length > 1; round += 1) {
    const strands = blobs.slice(0, 5).map((blob) => strandOf(blob, wide, high));
    let best: { from: Spot; to: Spot; gap: number } | null = null;
    for (let a = 0; a < strands.length; a += 1) for (let b = a + 1; b < strands.length; b += 1) for (const one of strands[a].ends) for (const other of strands[b].ends) {
      const dx = other.tip.x - one.tip.x;
      const dy = other.tip.y - one.tip.y;
      const gap = Math.hypot(dx, dy);
      if (gap > wireSettings.join || (gap > 0.25 && ((one.way.x * dx + one.way.y * dy) / gap < 0.75 || (other.way.x * dx + other.way.y * dy) / gap > -0.75))) continue;
      if (best === null || gap < best.gap) best = { from: one.tip, to: other.tip, gap };
    }
    if (best === null) break;
    work = work.slice();
    drawn(work, wide, high, best.from, best.to, 3);
    blobs = blobsOf(work, wide, high, wireSettings.piece);
  }
  if (blobs.length === 0) return null;
  return { strand: strandOf(blobs[0], wide, high, band === null), others: blobs.slice(1).reduce((sum, blob) => sum + blob.size, 0) };
}

type Placed = { hole: HoleSeen | null; near: Spot };
type Core = { cells: Spot[] };
export type Around = { before: Sheet; now: Sheet; holes: readonly HoleSeen[]; new: Uint8Array; dark: Uint8Array | null; cores: Core[]; far: Int32Array };

const gapOf = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y);

export function around(before: Sheet, now: Sheet, holes: readonly HoleSeen[], dark: Uint8Array, strand: Strand, black: boolean): Around {
  const { wide, high } = now;
  const all = dark.slice();
  for (const at of strand.cells) all[at] = 1;
  const filled = filledIn(closed(all, wide, high, 2), now, holes);
  const thin = strand.widths.slice(1, Math.max(2, strand.widths.length - 1)).sort((a, b) => a - b);
  const { coreLeast, coreMost, coreOver, corePeak } = wireSettings;
  const half = (thin[Math.floor(thin.length * (strand.long < 6 ? 0.25 : 0.5))] ?? strand.width) / 2;
  const { core, far } = cored(filled, wide, high, Math.min(coreMost, Math.max(coreLeast, half + coreOver)));
  const peak = Math.max(corePeak, half + coreOver + 0.02) * sheetScale * 5;
  const cores = blobsOf(core, wide, high, 0).filter((blob) => blob.cells.some((at) => far[at] >= peak)).map((blob) => ({ cells: [...blob.cells].map((at) => spotAt(at, wide)) }));
  return { before, now, holes, new: filled, dark: black ? null : dark, cores, far };
}

function footOf(end: End, strand: Strand, { now, cores, holes, far }: Around): { hole: HoleSeen; out: Spot } | "none" | "unclear" {
  const lean = leanAt(now.eye, end.tip.x, end.tip.y);
  const strong = Math.hypot(lean.x, lean.y);
  const out = strong > 1e-6 ? { x: lean.x / strong, y: lean.y / strong } : end.way;
  const { plugTall, coreLeast, footSlack } = wireSettings;
  const other = strand.ends[0] === end ? strand.ends[1] : strand.ends[0];
  const to = (core: Core, tip: Spot): number => Math.min(...core.cells.map((cell) => gapOf(cell, tip)));
  const mine = cores.filter((core) => {
    const near = to(core, end.tip);
    return near < 0.75 && near <= to(core, other.tip);
  });
  if (mine.length === 0) return "none";
  const cells = mine.flatMap((core) => core.cells);
  const deepAt = (hole: Spot): number => {
    const [cx, cy] = [Math.round(toPixel(hole.x)), Math.round(toPixel(hole.y))];
    let most = 0;
    for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) most = Math.max(most, far[(cy + j) * now.wide + cx + i] ?? 0);
    return most / (5 * sheetScale);
  };
  const inside = holes.filter((hole) => cells.some((cell) => gapOf(cell, hole) < 0.2) && deepAt(hole) >= coreLeast);
  const outward = (spot: Spot): number => spot.x * out.x + spot.y * out.y;
  const first = inside.sort((a, b) => outward(a) - outward(b))[0];
  if (first === undefined) return "unclear";
  const inner = Math.min(...cells.map(outward));
  if (outward(first) - inner > footSlack) return "unclear";
  const onAxis = (spot: Spot): boolean => {
    const along = outward(spot) - outward(first);
    return along > -0.45 && along < strong * plugTall + 0.45 && Math.abs(-(spot.x - first.x) * out.y + (spot.y - first.y) * out.x) < 0.42;
  };
  if (inside.some((hole) => !onAxis(hole)) || cells.filter((cell) => !onAxis(cell)).length > cells.length * 0.4) return "unclear";
  return { hole: first, out };
}

function busyAt({ tone, wide, high, black }: Sheet, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= wide || y >= high || black) return false;
  const at = (y * wide + x) * 3;
  const most = Math.max(tone[at], tone[at + 1], tone[at + 2]);
  const full = fullOf(tone[at], tone[at + 1], tone[at + 2]);
  return full > 0.35 || (most < 0.45 && full > 0.25);
}

function hidden(from: Spot, way: Spot, start: number, { before, new: mask }: Around): boolean {
  let all = 0;
  let busy = 0;
  for (let along = start; along <= start + 0.6; along += 0.05) for (let side = -0.3; side <= 0.3; side += 0.05) {
    const x = Math.round(toPixel(from.x + way.x * along - way.y * side));
    const y = Math.round(toPixel(from.y + way.y * along + way.x * side));
    all += 1;
    if (mask[y * before.wide + x] === 1) continue;
    if (busyAt(before, x, y) && busyAt(before, x - 2, y) && busyAt(before, x + 2, y) && busyAt(before, x, y - 2) && busyAt(before, x, y + 2)) busy += 1;
  }
  return busy > all * wireSettings.busy;
}

export function placed(end: End, strand: Strand, near: Around): Placed {
  const { now, holes, dark } = near;
  const covered = (at: Spot): Placed => ({ hole: null, near: at });
  const lean = leanAt(now.eye, end.tip.x, end.tip.y);
  const strong = Math.hypot(lean.x, lean.y);
  const under = (spot: Spot): boolean => strand.line.some((one) => gapOf(one, spot) < strand.width * 0.5 + 0.34);
  if (now.black && strong * wireSettings.plugTall > wireSettings.unseen) return covered(end.tip);
  const foot = footOf(end, strand, near);
  if (foot === "unclear") return covered(end.tip);
  if (foot !== "none") {
    const { hole, out } = foot;
    const inward = { x: -out.x, y: -out.y };
    if (!hole.filled || !hole.empty) return covered(hole);
    if (hidden(hole, strong > 0.012 ? inward : end.way, 0.45, near)) return covered(hole);
    const more = holes.some((one) => {
      const step = { x: one.x - hole.x, y: one.y - hole.y };
      const long = Math.hypot(step.x, step.y);
      return long > 0 && long < 1.2 && (step.x * inward.x + step.y * inward.y) / long > 0.5 && !one.clear && !under(one);
    });
    return more ? covered(hole) : { hole, near: hole };
  }
  if (dark !== null && darkBy(dark, now, end.tip) > wireSettings.speck) return covered(end.tip);
  if (strand.width > wireSettings.wireWide || end.width > Math.max(wireSettings.endWide, strand.width * 1.4)) return covered(end.tip);
  const list = holes.map((hole) => ({ hole, along: (hole.x - end.tip.x) * end.way.x + (hole.y - end.tip.y) * end.way.y, beside: Math.abs(-(hole.x - end.tip.x) * end.way.y + (hole.y - end.tip.y) * end.way.x) })).filter((one) => one.along > -0.75 && one.along < 1.2 && one.beside < 0.66);
  const first = list.filter((one) => one.along >= -0.5 && one.along <= 0.52 && one.beside <= 0.32).sort((a, b) => Math.abs(a.along) + a.beside - Math.abs(b.along) - b.beside)[0];
  if (first === undefined || !first.hole.filled || !first.hole.empty || hidden(end.tip, end.way, 0.1, near)) return covered(end.tip);
  const back = strong > 1e-6 && holes.some((hole) => {
    if (hole === first.hole || hole.clear) return false;
    const [dx, dy] = [end.tip.x - hole.x, end.tip.y - hole.y];
    const inward = (dx * lean.x + dy * lean.y) / strong;
    return inward > -0.1 && inward < strong * wireSettings.wireTall + wireSettings.backBy && Math.abs(-dx * lean.y + dy * lean.x) / strong < 0.5;
  });
  if (back || list.some((one) => one !== first && one.along > first.along - 0.5 && !one.hole.clear)) return covered(end.tip);
  return { hole: first.hole, near: end.tip };
}

function darkBy(dark: Uint8Array, now: Sheet, at: Spot): number {
  const cx = Math.round(toPixel(at.x));
  const cy = Math.round(toPixel(at.y));
  const reach = Math.round(sheetScale * 0.8);
  let count = 0;
  for (let y = Math.max(0, cy - reach); y <= Math.min(now.high - 1, cy + reach); y += 1) for (let x = Math.max(0, cx - reach); x <= Math.min(now.wide - 1, cx + reach); x += 1) if ((x - cx) ** 2 + (y - cy) ** 2 <= reach * reach) count += dark[y * now.wide + x];
  return area(count);
}

function colourSure(strand: Strand, now: Sheet, colour: WireColour, band: Hue | null): boolean {
  const hues: number[] = [];
  const fulls: number[] = [];
  for (const at of strand.cells) {
    const [r, g, b] = [now.tone[at * 3], now.tone[at * 3 + 1], now.tone[at * 3 + 2]];
    fulls.push(fullOf(r, g, b));
    if (fullOf(r, g, b) >= colourSettings.full) hues.push(hueOf(r, g, b));
  }
  fulls.sort((a, b) => a - b);
  if (band === null) return colour === "black";
  hues.sort((a, b) => a - b);
  return hues.length > 20 && fulls[Math.floor(fulls.length * 0.6)] >= colourSettings.fullest && hueIn(hues[hues.length >> 1], band);
}

export function wantedHoles(hole: string, holes: readonly HoleSeen[]): HoleSeen[] {
  const own = holes.find((one) => one.hole === hole);
  if (own !== undefined) return [own];
  const row = hole.slice(0, 2);
  const column = Number(hole.slice(2));
  const rail = holes.filter((one) => one.row === row);
  const gap = Math.min(...rail.map((one) => Math.abs(Number(one.hole.slice(2)) - column)));
  return gap > 2 ? [] : rail.filter((one) => Math.abs(Number(one.hole.slice(2)) - column) === gap);
}

export function joinedTo(hole: string, want: string): boolean {
  const [row, column] = [hole.replace(/\d+$/, ""), hole.replace(/^[a-z]+/, "")];
  const wanted = want.replace(/\d+$/, "");
  return row.length === 1 && wanted.length === 1 && hole !== want && column === want.slice(1) && row <= "e" === wanted <= "e";
}

export function wireVerdict(before: Sheet, now: Sheet, holes: readonly HoleSeen[], wire: NonNullable<StepMark["wire"]>): StepVerdict {
  const band = sureHues[wire.colour] ?? null;
  if (band === null && (wire.colour === "white" || now.black)) return newThings(before, now) < wireSettings.little ? { kind: "nothing" } : unsure("faint");
  const wants = [wire.from, wire.to].map((hole) => ({ hole, any: wantedHoles(hole, holes) }));
  if (wants.some((want) => want.any.length === 0)) return unsure("rail");
  const fresh = newDark(before, now, holes);
  const dark = band === null ? filledIn(fresh, now, holes) : fresh;
  const found = traced(band === null ? dark : newColour(before, now, band), before, now, band);
  if (found === null || found.strand.size < wireSettings.leastWire) return newThings(before, now) < wireSettings.little ? { kind: "nothing" } : unsure("faint");
  const { strand, others } = found;
  if (others > wireSettings.otherWire) return unsure("same-colour");
  if (!strand.simple) return unsure("crossing");
  if (!colourSure(strand, now, wire.colour, band)) return unsure("faint");
  const near = around(before, now, holes, dark, strand, band === null);
  const [one, other] = strand.ends.map((end) => placed(end, strand, near));
  const [from, to] = wants;
  const hits = (end: Placed, want: { any: HoleSeen[] }): boolean => end.hole !== null && want.any.includes(end.hole);
  if ((hits(one, from) && hits(other, to)) || (hits(one, to) && hits(other, from))) return { kind: "ticked" };
  const far = (end: Placed, want: { any: HoleSeen[] }): number => gapOf(end.near, want.any[0]);
  const pairs = far(one, from) + far(other, to) <= far(one, to) + far(other, from) ? [{ end: one, want: from }, { end: other, want: to }] : [{ end: one, want: to }, { end: other, want: from }];
  const joined = ({ end, want }: (typeof pairs)[number]): boolean => end.hole !== null && joinedTo(end.hole.hole, want.hole);
  if (pairs.some(joined) && pairs.every((pair) => joined(pair) || hits(pair.end, pair.want))) return unsure("joined");
  const [wrong] = pairs.filter((pair) => pair.end.hole !== null && !hits(pair.end, pair.want) && !joined(pair)).sort((a, b) => far(b.end, b.want) - far(a.end, a.want));
  if (wrong === undefined || wrong.end.hole === null) return unsure("covered");
  const { hole, row } = wrong.end.hole;
  return row.length === 2 && row === wrong.want.any[0].row ? unsure("rail") : { kind: "wrong", what: "end", hole, want: wrong.want.hole, colour: wire.colour };
}
