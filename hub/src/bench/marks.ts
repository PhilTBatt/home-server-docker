import { flatColumns, flatMargin, flatTall, unitOf, type FlatBoard } from "../benchcam/flat.js";
import { catalogue, type Circuit, type Kind, type Part } from "../circuits/model.js";
import type { Build, Live } from "./build.js";

export type At = { x: number; y: number };
export type Box = readonly [number, number, number, number];
export type View = { board: FlatBoard; x: number; wide: number; unit: number; box: Box };
export type Tone = "step" | "want" | "faint" | "cross";
export type Ring = At & { hole: string; tone: Tone };
export type Pill = At & { hole: string; tag: string; word: string; wide: number; tall: number; tone: Tone; lead: readonly [At, At] | null };
export type Probe = At & { angle: number; hue: "red" | "black" };
export type Marks = { radius: number; rings: Ring[]; line: { path: At[]; colour: string } | null; body: { box: Box; usb: "left" | "right" } | null; probes: Probe[]; pills: Pill[] };
export type Target = { holes: readonly string[]; wire: { from: string; to: string; colour: string } | null; part: Part | null; ends: readonly [string, string] | null };
type Pointed = { lit: { parts: readonly string[]; joins: readonly string[] }; ends: readonly [string, string] | null };
type Asked = { at: Ring; tag: string; word: string; away: At | null };
type Sized = Omit<Asked, "away"> & { wide: number };

export const tagSize = 34;
export const wordSize = 28;
export const pillTall = 48;
export const edgeCut = 0.7;
export const flatWhole = flatTall + 2 * flatMargin;
export const boardTall = flatTall + 2 * (flatMargin - edgeCut);
export const ringReach = 0.62;
export const closeReach = 0.4;
export const probeLong = 5.4;
const mostRings = 8;
const fanFrom = 4;
const fanGap = 10;
const sideRoom = 5;
const goesHere = "goes here";
const electrolytic = 1e-6;
const noShift = { x: 0, y: 0 };
const railWords: Readonly<Record<string, string>> = { tp: "+ rail", bp: "+ rail", tn: "− rail", bn: "− rail" };
const legWords: Readonly<Partial<Record<Kind, readonly string[]>>> = {
  led: ["long leg", "short leg"],
  diode: ["plain end", "stripe end"],
  battery: ["red lead", "black lead"],
  supply: ["red lead", "black lead"],
  motor: ["red lead", "black lead"],
  buzzer: ["plus leg", "other leg"],
  npn: ["E", "B", "C"],
  nmos: ["G", "D", "S"],
  pico: ["pin 1"],
  strip: ["power", "data", "ground"],
  servo: ["ground", "power", "signal"],
  beam: ["LED +", "LED −", "VCC", "OUT", "GND"],
  reed: ["", ""],
};
const nameless: readonly Kind[] = ["pot", "switch", "button", "resistor", "ldr"];

export function lineWide(unit: number): number {
  return Math.max(7, unit * 0.28);
}

export function wideOf(board: FlatBoard): number {
  return flatColumns[board] - 1 + 2 * flatMargin;
}

export function targetOf(circuit: Circuit | null, draw: Pointed, mark: Build["mark"]): Target {
  const wire = circuit?.wires.find((one) => one.id === draw.lit.joins[0]);
  if (wire !== undefined) return { holes: [wire.from, wire.to], wire, part: null, ends: draw.ends };
  const part = circuit?.parts.find((one) => one.id === (draw.lit.parts.length === 1 ? draw.lit.parts[0] : mark?.part));
  if (part !== undefined) return { holes: part.at, wire: null, part, ends: null };
  if (mark === null) return { holes: [], wire: null, part: null, ends: null };
  return { holes: mark.holes.length > 0 || mark.wire === null ? mark.holes : [mark.wire.from, mark.wire.to], wire: mark.wire, part: null, ends: null };
}

export function spotsOf(holes: readonly string[], live: Pick<Live, "board" | "rails">): (At & { hole: string })[] {
  return holes.flatMap((hole) => {
    const rail = /^b[pn]/.test(hole) ? live.rails.top : /^t[pn]/.test(hole) ? live.rails.bottom : noShift;
    const at = rail === null || Number(/\d+$/.exec(hole)?.[0] ?? Infinity) > flatColumns[live.board] ? null : unitOf(hole, { top: rail, bottom: rail });
    return at === null ? [] : [{ hole, ...at }];
  });
}

export function viewOf(board: FlatBoard, spots: readonly At[], room: Box, was: View | null = null): View {
  const [wide, tall] = [room[2] - room[0], room[3] - room[1]];
  const whole = wideOf(board);
  const xs = spots.map((one) => one.x);
  const [low, high] = [Math.min(...xs), Math.max(...xs)];
  const shown = xs.length === 0 ? whole : Math.min(whole, Math.max((wide / tall) * boardTall, high - low + 2 * sideRoom));
  const unit = Math.min(wide / shown, tall / boardTall);
  const [w, h] = [shown * unit, boardTall * unit];
  const [x, y] = [room[0] + (wide - w) / 2, room[1] + (tall - h) / 2];
  const most = whole - shown - flatMargin;
  const kept = was !== null && was.board === board && Math.abs(was.wide - shown) < 0.5 && low - 2 >= was.x && high + 2 <= was.x + was.wide;
  const from = shown >= whole ? -flatMargin : Math.min(most, Math.max(-flatMargin, kept ? was.x : (low + high - shown) / 2));
  return { board, x: from, wide: shown, unit, box: [x, y, x + w, y + h] };
}

export function placed(view: View, at: At): At {
  return { x: view.box[0] + (at.x - view.x) * view.unit, y: view.box[1] + (at.y + flatMargin - edgeCut) * view.unit };
}

function wordFor(part: Part, hole: string): string {
  const leg = part.at.indexOf(hole);
  if (part.kind === "capacitor") return (part.value ?? 0) < electrolytic ? "" : (["long leg", "stripe side"][leg] ?? "");
  return legWords[part.kind]?.[leg] ?? (nameless.includes(part.kind) ? "" : (catalogue[part.kind].legs[leg] ?? "").toUpperCase());
}

function tagOf(hole: string): string {
  return railWords[hole.slice(0, 2)] ?? hole;
}

export function curveOf(from: At, to: At, radius: number): At[] {
  const long = Math.hypot(to.x - from.x, to.y - from.y);
  if (long <= 2.2 * radius) return [];
  const bulge = Math.min(1.5 * radius, long * 0.09);
  const bend = { x: (from.x + to.x) / 2 + ((to.y - from.y) / long) * bulge, y: (from.y + to.y) / 2 - ((to.x - from.x) / long) * bulge };
  const edge = (at: At): At => {
    const reach = Math.hypot(bend.x - at.x, bend.y - at.y) || 1;
    return { x: at.x + ((bend.x - at.x) / reach) * radius, y: at.y + ((bend.y - at.y) / reach) * radius };
  };
  const [a, b] = [edge(from), edge(to)];
  return Array.from({ length: 25 }, (_, i) => {
    const [t, s] = [i / 24, 1 - i / 24];
    return { x: s * s * a.x + 2 * s * t * bend.x + t * t * b.x, y: s * s * a.y + 2 * s * t * bend.y + t * t * b.y };
  });
}

function outOf(pill: { x: number; y: number; wide: number; tall: number }, at: At): number {
  return Math.hypot(Math.max(0, Math.abs(at.x - pill.x) - pill.wide / 2), Math.max(0, Math.abs(at.y - pill.y) - pill.tall / 2));
}

export function pillsFor(asked: readonly Asked[], rings: readonly Ring[], radius: number, path: readonly At[], inside: Box, area: Box, wide: (words: string, size: number) => number): Pill[] {
  const out: Pill[] = [];
  const angles = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
  for (const { at, tag, word, away } of asked) {
    const long = wide(tag, tagSize) + (word === "" ? 0 : wide(word, wordSize) + 12) + 30;
    let best: { pill: Pill; cost: number } | null = null;
    for (const far of [12, 34, 60, 96, 140, 190]) for (const angle of angles) {
      const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
      const pill = { x: at.x + dx * (radius + far + long / 2), y: at.y + dy * (radius + far + pillTall / 2), wide: long, tall: pillTall };
      if (Math.abs(dx) < 0.1) pill.x = at.x;
      if (pill.x - long / 2 < area[0] || pill.x + long / 2 > area[2] || pill.y - pillTall / 2 < area[1] || pill.y + pillTall / 2 > area[3]) continue;
      if (rings.some((ring) => outOf(pill, ring) < radius + 7)) continue;
      if (out.some((other) => Math.abs(other.x - pill.x) < (other.wide + long) / 2 + 8 && Math.abs(other.y - pill.y) < pillTall + 8)) continue;
      const near = { x: Math.max(pill.x - long / 2, Math.min(pill.x + long / 2, at.x)), y: Math.max(pill.y - pillTall / 2, Math.min(pill.y + pillTall / 2, at.y)) };
      const gap = Math.hypot(near.x - at.x, near.y - at.y) || 1;
      const lead = [{ x: at.x + ((near.x - at.x) / gap) * (radius + 3), y: at.y + ((near.y - at.y) / gap) * (radius + 3) }, near] as const;
      const along = Array.from({ length: 9 }, (_, i) => ({ x: lead[0].x + ((near.x - lead[0].x) * i) / 8, y: lead[0].y + ((near.y - lead[0].y) * i) / 8 }));
      if (out.some((other) => along.some((one) => outOf(other, one) < 4))) continue;
      const covers = path.filter((one) => outOf(pill, one) < 10).length;
      const over = rings.filter((ring) => ring !== at && along.some((one) => Math.hypot(one.x - ring.x, one.y - ring.y) < radius + 3)).length;
      const through = out.filter((other) => other.lead !== null && along.some((one) => Math.hypot(one.x - (other.lead as readonly [At, At])[1].x, one.y - (other.lead as readonly [At, At])[1].y) < 14)).length;
      const wrongWay = away === null ? 0 : (Math.cos(Math.atan2(away.y - at.y, away.x - at.x) - angle) + 1) * 26;
      const across = Math.max(0, Math.min(pill.x + long / 2, inside[2]) - Math.max(pill.x - long / 2, inside[0])) > 0 ? 6 : 0;
      const cost = gap + Math.min(6, covers) * 40 + over * 90 + through * 60 + wrongWay + across + Math.abs(dx * dy) * 14;
      if (best === null || cost < best.cost) best = { pill: { ...pill, hole: at.hole, tag, word, tone: at.tone, lead: gap > radius + 26 ? lead : null }, cost };
    }
    if (best !== null) out.push(best.pill);
  }
  return out;
}

export function fanned(asked: readonly Asked[], rings: readonly Ring[], radius: number, area: Box, wide: (words: string, size: number) => number): Pill[] {
  const pills = asked.map(({ at, tag, word }) => ({ at, tag, word, wide: wide(tag, tagSize) + (word === "" ? 0 : wide(word, wordSize) + 12) + 30 })).sort((a, b) => a.at.x - b.at.x);
  const [top, bottom] = [Math.min(...rings.map((ring) => ring.y)) - radius - 46 - pillTall / 2, Math.max(...rings.map((ring) => ring.y)) + radius + 46 + pillTall / 2];
  const [above, below] = [top - pillTall / 2 >= area[1], bottom + pillTall / 2 <= area[3]];
  if (!above && !below) return [];
  const sides = above && below ? [pills.filter((_, i) => i % 2 === 0), pills.filter((_, i) => i % 2 === 1)] : above ? [pills, []] : [[], pills];
  return sides.flatMap((row, side) => {
    if (row.length === 0 || row.reduce((sum, one) => sum + one.wide + fanGap, 0) > area[2] - area[0]) return [];
    const xs = row.map((one) => one.at.x);
    for (let i = 1; i < row.length; i += 1) xs[i] = Math.max(xs[i] as number, (xs[i - 1] as number) + ((row[i - 1] as Sized).wide + (row[i] as Sized).wide) / 2 + fanGap);
    const over = xs.reduce((sum, x, i) => sum + x - (row[i] as Sized).at.x, 0) / row.length;
    const [first, last] = [(xs[0] as number) - (row[0] as Sized).wide / 2, (xs[xs.length - 1] as number) + (row[row.length - 1] as Sized).wide / 2];
    const by = Math.min(area[2] - last, Math.max(area[0] - first, -over));
    const y = side === 0 ? top : bottom;
    const edge = side === 0 ? y + pillTall / 2 : y - pillTall / 2;
    return row.map((one, i): Pill => ({ x: (xs[i] as number) + by, y, hole: one.at.hole, tag: one.tag, word: one.word, wide: one.wide, tall: pillTall, tone: one.at.tone, lead: [{ x: one.at.x, y: one.at.y + (side === 0 ? -1 : 1) * (radius + 3) }, { x: (xs[i] as number) + by, y: edge }] }));
  });
}

export function marksFor(circuit: Circuit | null, draw: Pointed, build: Pick<Build, "kind" | "mark" | "saw">, live: Pick<Live, "board" | "rails">, view: View, area: Box, wide: (words: string, size: number) => number): Marks {
  const target = targetOf(circuit, draw, build.mark);
  const on = (holes: readonly string[]) => spotsOf(holes, live).map((one) => ({ hole: one.hole, ...placed(view, one) }));
  const spots = on(target.holes);
  const isPico = target.part?.kind === "pico";
  const closest = Math.min(...spots.flatMap((one, i) => spots.slice(i + 1).map((two) => Math.hypot(one.x - two.x, one.y - two.y))));
  const radius = closest < view.unit * 1.3 && !isPico ? closeReach * view.unit : Math.max(14, ringReach * view.unit);
  const marks: Marks = { radius, rings: [], line: null, body: null, probes: [], pills: [] };
  const pills = (asked: Asked[], path: readonly At[]) => pillsFor(asked, marks.rings, radius, path, view.box, area, wide);
  const wrong = build.saw !== null && build.saw.kind === "wrong" && build.saw.want !== null && !isPico ? build.saw : null;

  if (wrong !== null) {
    const [want] = on([wrong.want as string]);
    const [hole] = wrong.hole === null ? [] : on([wrong.hole]);
    if (want !== undefined) {
      const there: Ring = { ...want, tone: "want" };
      const here: Ring | null = hole === undefined ? null : { ...hole, tone: "cross" };
      marks.rings = [...spots.filter((one) => one.hole !== want.hole && one.hole !== hole?.hole).map((one): Ring => ({ ...one, tone: "faint" })), there, ...(here === null ? [] : [here])];
      marks.radius = Math.min(radius, here === null ? radius : Math.max(9, Math.hypot(here.x - there.x, here.y - there.y) * 0.46));
      marks.pills = pills([{ at: there, tag: tagOf(want.hole), word: goesHere, away: here }, ...(here === null ? [] : [{ at: here, tag: tagOf(here.hole), word: "", away: there }])], []);
      return marks;
    }
  }

  const [first, last] = [spots[0], spots[spots.length - 1]];
  if (first === undefined || last === undefined) return marks;
  marks.rings = spots.map((one) => ({ ...one, tone: "step" }));

  if (isPico) {
    const [xs, ys] = [spots.map((one) => one.x), spots.map((one) => one.y)];
    const [reach, more] = [view.unit * 0.55, view.unit * 0.3];
    const box: Box = [Math.min(...xs) - more, Math.min(...ys) - reach, Math.max(...xs) + more, Math.max(...ys) + reach];
    marks.body = { box, usb: first.x <= (box[0] + box[2]) / 2 ? "left" : "right" };
    marks.rings = [{ ...first, tone: "step" }];
    const edge = Array.from({ length: 12 }, (_, i) => ({ x: box[0] + ((box[2] - box[0]) * i) / 11, y: (box[1] + box[3]) / 2 }));
    marks.pills = pills([{ at: marks.rings[0] as Ring, tag: tagOf(first.hole), word: "pin 1", away: { x: first.x, y: (box[1] + box[3]) / 2 } }], edge);
    return marks;
  }

  const asked = (index: number, word: string): Asked => {
    const at = marks.rings[index] as Ring;
    const other = index === 0 ? last : index === spots.length - 1 ? first : null;
    return { at, tag: tagOf(at.hole), word, away: other === null || other.hole === at.hole ? null : other };
  };

  if (build.kind === "check" && target.part === null && target.wire === null && spots.length === 2) {
    const firstLeft = first.x <= last.x;
    marks.probes = [first, last].map((spot, index) => {
      const outward = (index === 0) === firstLeft ? -1 : 1;
      return { x: spot.x, y: spot.y, angle: spot.y >= (view.box[1] + view.box[3]) / 2 ? outward * 28 : 180 - outward * 28, hue: index === 0 ? "red" : "black" };
    });
    const bodies = marks.probes.flatMap((probe) => Array.from({ length: 12 }, (_, i) => {
      const [turn, far] = [(probe.angle * Math.PI) / 180, ((i + 1) / 12) * probeLong * view.unit];
      return { x: probe.x + Math.sin(turn) * far, y: probe.y - Math.cos(turn) * far };
    }));
    const sided = (index: 0 | 1, word: string): Asked => ({ ...asked(index, word), away: { x: (index === 0 ? first : last).x + ((index === 0) === firstLeft ? 100 : -100), y: (index === 0 ? first : last).y } });
    marks.pills = pills([sided(0, "red probe"), sided(1, "black probe")], bodies);
    return marks;
  }

  const { part, wire, ends } = target;
  if (wire !== null && spots.length === 2) marks.line = { path: curveOf(first, last, radius + lineWide(view.unit) / 2 + 5), colour: wire.colour };
  const all = part !== null && ((catalogue[part.kind].footprint === "lead" && part.at.length > 2) || part.kind === "npn" || part.kind === "nmos");
  const order = [0, spots.length - 1, ...(all ? spots.map((_, i) => i).slice(1, -1) : [])].filter((one, i, list) => list.indexOf(one) === i);
  const asks = order.map((index) => {
    const hole = (spots[index] as { hole: string }).hole;
    const end = ends !== null && ends.length === 2 ? ends[target.holes.indexOf(hole)] : undefined;
    const word = part !== null ? wordFor(part, hole) : end === undefined || end === hole || end === tagOf(hole) ? "" : end;
    return spots.length > mostRings && word !== "" ? { ...asked(index, ""), tag: word } : asked(index, word);
  });
  const fan = () => fanned(asks, marks.rings, radius, area, wide);
  const path = marks.line?.path ?? [];
  const turned = asks.map((_, i) => () => pills([...asks.slice(i), ...asks.slice(0, i)], path));
  for (const place of asks.length > fanFrom ? [fan, ...turned] : [...turned, fan]) {
    const got = marks.pills.length >= asks.length ? [] : place();
    if (got.length > marks.pills.length) marks.pills = got;
  }
  return marks;
}
