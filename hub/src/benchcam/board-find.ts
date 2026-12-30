import { flatColumns, flatTall, unitOf, type FlatBoard, type Rails, type Spot } from "./flat.js";
import { dotsIn, nearestOf, sightOf, type Area, type Dot, type Grey, type Sight } from "./holes.js";
import { basisNear, drifts, endsOf, gapsTo, grown, knownFrom, latticeSettings, lensFrom, middleOf, pitchOf, seenBy, shiftOf, spotOf, spread, starts, trimmed, type Basis, type Lens, type Node } from "./lattice.js";
import { backwards, planeFrom, through, type Pair } from "./plane.js";
import { railsKept, railsOf } from "./rails.js";

export { findMarks, type Marks } from "./marks-find.js";
export { shiftBetween, troubleOf, type SeenNow } from "./trouble.js";
export type { Grey, Lens };

export type Taps = Readonly<Record<string, Spot>>;
export type Found = {
  board: FlatBoard;
  h: number[];
  lens: Lens;
  rails: Rails;
  railsSeen: { top: boolean; bottom: boolean };
  missing: string[];
  holes: number;
  pitch: number;
  light: boolean;
  depth: number;
  sure: boolean;
  open: number[];
};

export const findSettings = { leastHoles: 45, leastShare: 0.16, followHoles: 24, followSlack: 0.42, tightSlack: 0.2, tapReach: 5, otherWay: 0.6, busyShare: 0.3, mostOpened: 6 } as const;

export function greyOf(rgba: Grey, into?: Uint8Array): Uint8Array {
  const count = rgba.length >> 2;
  const out = into !== undefined && into.length === count ? into : new Uint8Array(count);
  for (let at = 0, from = 0; at < count; at += 1, from += 4) out[at] = (rgba[from] * 77 + rgba[from + 1] * 150 + rgba[from + 2] * 29) >> 8;
  return out;
}

export function holeSpot(found: Found, hole: string): Spot | null {
  const unit = unitOf(hole, found.rails);
  return unit === null || found.missing.includes(hole) ? null : spotOf(found.lens, unit.x, unit.y);
}

export function realHole(found: Pick<Found, "missing" | "board">, hole: string): string {
  if (!found.missing.includes(hole)) return hole;
  const row = hole.slice(0, 2);
  const column = Number(hole.slice(2));
  for (let away = 1; away < 8; away += 1) for (const next of [column - away, column + away]) if (next >= 1 && next <= flatColumns[found.board] && !found.missing.includes(`${row}${next}`)) return `${row}${next}`;
  return hole;
}

function areaOf(lens: Lens, board: FlatBoard, margin: number): Area {
  const right = flatColumns[board] - 1;
  const spots = [-margin, right / 2, right + margin].flatMap((x) => [-margin, flatTall / 2, flatTall + margin].map((y) => spotOf(lens, x, y)));
  const xs = spots.map((spot) => spot.x);
  const ys = spots.map((spot) => spot.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

function plainOf(lens: Lens, board: FlatBoard): number[] {
  if (lens.k === 0) return lens.h;
  const right = flatColumns[board] - 1;
  const pairs = [0, 0.25, 0.5, 0.75, 1].flatMap((x) => [0, 0.5, 1].map((y) => ({ from: { x: x * right, y: y * flatTall }, to: spotOf(lens, x * right, y * flatTall) })));
  return planeFrom(pairs) ?? lens.h;
}

function openIn(pairs: readonly Pair[]): number[] {
  return pairs.map(({ from }) => from.y * 100 + from.x);
}

type Settled = { lens: Lens; depth: number; cells: Spot[] };

function settledOn(sight: Sight, from: Lens, board: FlatBoard, light: boolean, start: number, bend: number | null): Settled | null {
  const least = Math.max(findSettings.leastHoles, flatColumns[board] * 10 * findSettings.leastShare);
  let lens = from;
  let depth = start;
  let cells: Spot[] = [];
  for (let round = 0; round < 4; round += 1) {
    const seen = seenBy(sight, lens, board, light, depth, round === 0 ? 0.36 : 0.24);
    if (seen.pairs.length < least) return null;
    const first = lensFrom(trimmed(seen.pairs, seen.gaps, 0.12), lens.x, lens.y, bend ?? (round < 1 ? lens.k : null));
    if (first === null) return null;
    const kept = trimmed(seen.pairs, gapsTo(first, seen.pairs), 0.6);
    const next = lensFrom(kept, lens.x, lens.y, first.k);
    if (next === null) return null;
    lens = next;
    depth = middleOf([...seen.depths]);
    cells = kept.map((pair) => pair.from);
  }
  return cells.length < least ? null : { lens, depth, cells };
}

function stepped(lens: Lens, i: number, j: number): Lens {
  const { h } = lens;
  return { ...lens, h: [h[0], h[1], h[0] * i + h[1] * j + h[2], h[3], h[4], h[3] * i + h[4] * j + h[5], h[6], h[7], h[6] * i + h[7] * j + h[8]].map((one, _, all) => one / all[8]) };
}

function proven(sight: Sight, from: Lens, board: FlatBoard, light: boolean, start: number, bend: number | null): Found | null {
  let lens = from;
  let depth = start;
  for (let round = 0; round < 3; round += 1) {
    const settled = settledOn(sight, lens, board, light, depth, bend);
    if (settled === null) return null;
    lens = settled.lens;
    depth = settled.depth;
    const known = knownFrom(sight, lens, settled.cells, light, depth);
    const close = shiftOf(sight, lens, known, board, [-2, 2], [-3, 3]);
    const shift = close !== null && close.i === 0 && close.j === 0 && close.lead >= latticeSettings.lead ? close : shiftOf(sight, lens, known, board, [-7, 7], [-3, 3]);
    if (shift === null) return null;
    if (shift.i !== 0 || shift.j !== 0) {
      lens = stepped(lens, shift.i, shift.j);
      continue;
    }
    const ends = endsOf(sight, lens, board, known, true);
    if (shift.lead < latticeSettings.lead || ends.wrong || drifts(sight, lens, board, knownFrom(sight, lens, seenBy(sight, lens, board, light, depth, latticeSettings.fits).pairs.map((pair) => pair.from), light, depth))) return null;
    return { board, h: plainOf(lens, board), lens, ...railsOf(sight, lens, board, known), holes: settled.cells.length, pitch: pitchOf(lens, flatColumns[board] / 2, flatTall / 2), light, depth, sure: ends.sure, open: openIn(seenBy(sight, lens, board, light, depth, findSettings.tightSlack).pairs) };
  }
  return null;
}

type Prior = { board: FlatBoard; area: Area; pitchAt: (x: number, y: number) => number; basisAt: (dots: readonly Dot[], index: number) => Basis | null; toBoard: ((spot: Spot) => Spot) | null; bend: number | null };

function busy(lines: readonly number[]): Set<number> {
  const counts = new Map<number, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  const least = Math.max(...counts.values()) * findSettings.busyShare;
  return new Set([...counts].filter(([, count]) => count >= least).map(([line]) => line));
}

function reachedBy(prior: Prior, nodes: readonly Node[]): { across: [number, number]; down: [number, number] } {
  if (prior.toBoard !== null) {
    const { toBoard } = prior;
    const i = Math.round(middleOf(nodes.map((node) => node.i - toBoard(node.dot).x)));
    const j = Math.round(middleOf(nodes.map((node) => node.j - toBoard(node.dot).y)));
    const far = findSettings.tapReach;
    return { across: [i - far, i + far], down: [j - far, j + far] };
  }
  const rows = busy(nodes.map((node) => node.j));
  const columns = busy(nodes.filter((node) => rows.has(node.j)).map((node) => node.i));
  const js = [...rows];
  const is = [...columns];
  return { across: [Math.max(...is) - flatColumns[prior.board] - 1, Math.min(...is) + 2], down: [Math.max(...js) - flatTall - 1, Math.min(...js) + 1] };
}

function isNear({ toBoard, board }: Prior, { lens }: Found): boolean {
  if (toBoard === null) return true;
  const middle = { x: (flatColumns[board] - 1) / 2, y: flatTall / 2 };
  const at = toBoard(spotOf(lens, middle.x, middle.y));
  return Math.abs(at.x - middle.x) <= findSettings.tapReach + 1 && Math.abs(at.y - middle.y) <= findSettings.tapReach + 1;
}

type Dots = { light: boolean; dots: Dot[]; usual: number };

function dotsFor(sight: Sight, prior: Prior, light: boolean): Dots {
  const dots = dotsIn(sight, prior.area, prior.pitchAt, light);
  return { light, dots, usual: middleOf(dots.slice(0, flatColumns[prior.board] * 8).map((dot) => dot.depth)) };
}

function lockOn(sight: Sight, prior: Prior, { light, dots, usual }: Dots): Found | null {
  if (dots.length < latticeSettings.leastNodes) return null;
  const nearest = nearestOf(dots);
  const strong = dots.flatMap((dot, index) => (dot.depth > usual * 0.6 ? [index] : []));
  const every = Math.max(1, Math.floor(strong.length / latticeSettings.seeds));
  const used = new Set<Dot>();
  const lots: Node[][] = [];
  for (let at = every >> 1; at < strong.length; at += every) {
    if (used.has(dots[strong[at]])) continue;
    const basis = prior.basisAt(dots, strong[at]);
    if (basis === null) continue;
    const nodes = grown(dots, strong[at], basis, nearest);
    for (const node of nodes) used.add(node.dot);
    if (nodes.length >= latticeSettings.leastNodes) lots.push(nodes);
  }
  lots.sort((left, right) => right.length - left.length);
  const tried: Spot[][] = [];
  for (const start of prior.bend === null ? starts : [{ bend: prior.bend, near: false, lots: 3 }, { bend: prior.bend, near: true, lots: 4 }]) for (const nodes of lots.slice(0, start.lots)) {
    const wide = spread(dots, nodes, sight.width / 2, sight.height / 2, start);
    if (wide === null) continue;
    const depth = middleOf(wide.nodes.map((node) => node.dot.depth));
    const { across, down } = reachedBy(prior, wide.nodes);
    const known = knownFrom(sight, wide.lens, wide.nodes.map(({ i, j }) => ({ x: i, y: j })), light, depth);
    const shift = shiftOf(sight, wide.lens, known, prior.board, across, down);
    if (shift === null) continue;
    const lens = stepped(wide.lens, shift.i, shift.j);
    const at = [[0, 3], [flatColumns[prior.board] - 1, 3], [0, 14], [flatColumns[prior.board] - 1, 14]].map(([x, y]) => spotOf(lens, x, y));
    if (tried.some((spots) => spots.every((spot, index) => Math.hypot(spot.x - at[index].x, spot.y - at[index].y) < 2.5))) continue;
    tried.push(at);
    const found = proven(sight, lens, prior.board, light, depth, prior.bend);
    if (found !== null && found.sure && isNear(prior, found)) return found;
  }
  return null;
}

function eitherWay(sight: Sight, prior: Prior): Found | null {
  const [first, second] = [dotsFor(sight, prior, true), dotsFor(sight, prior, false)].sort((left, right) => right.usual - left.usual);
  return lockOn(sight, prior, first) ?? (second.usual > first.usual * findSettings.otherWay ? lockOn(sight, prior, second) : null);
}

function isMirrored([first, second, third]: readonly Spot[]): boolean {
  const [a, b, c] = [first as Spot, second as Spot, third as Spot];
  return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0;
}

export function findBoard(grey: Grey, width: number, height: number, taps: Taps, board: FlatBoard): Found | null {
  const columns = flatColumns[board];
  const pairs = Object.entries(taps).flatMap(([hole, to]) => {
    const from = unitOf(hole);
    return from === null || from.x >= columns ? [] : [{ from, to }];
  });
  const h = planeFrom(pairs);
  if (h === null) return null;
  const lens: Lens = { h, k: 0, x: width / 2, y: height / 2 };
  const far = [spotOf(lens, 0, 0), spotOf(lens, columns - 1, 0), spotOf(lens, columns - 1, flatTall), spotOf(lens, 0, flatTall)];
  if (far.some((spot) => !(Math.abs(spot.x) < width * 4 && Math.abs(spot.y) < height * 4))) return null;
  if (isMirrored(far)) return null;
  const sight = sightOf(grey, width, height, areaOf(lens, board, 6));
  const back = backwards(h);
  const toBoard = (spot: Spot): Spot => through(back, spot.x, spot.y);
  return eitherWay(sight, {
    board,
    area: sight,
    toBoard,
    bend: null,
    pitchAt: (x, y) => {
      const unit = toBoard({ x, y });
      return unit.x < -6 || unit.x > columns + 5 || unit.y < -5 || unit.y > flatTall + 5 ? 0 : pitchOf(lens, unit.x, unit.y);
    },
    basisAt: (dots, index) => {
      const unit = toBoard(dots[index]);
      const at = through(h, unit.x, unit.y);
      const beside = through(h, unit.x + 1, unit.y);
      const below = through(h, unit.x, unit.y + 1);
      return { across: { x: beside.x - at.x, y: beside.y - at.y }, down: { x: below.x - at.x, y: below.y - at.y } };
    },
  });
}

export function searchBoard(grey: Grey, width: number, height: number, last: Found): Found | null {
  const sight = sightOf(grey, width, height);
  const middle = { x: flatColumns[last.board] / 2, y: flatTall / 2 };
  const at = spotOf(last.lens, middle.x, middle.y);
  const beside = spotOf(last.lens, middle.x + 1, middle.y);
  const turn = Math.atan2(beside.y - at.y, beside.x - at.x);
  for (const by of [1, 0.75, 1.33]) {
    const pitch = last.pitch * by;
    const prior: Prior = { board: last.board, area: sight, toBoard: null, bend: last.lens.k, pitchAt: () => pitch, basisAt: (dots, index) => basisNear(dots, index, pitch, turn) };
    const found = lockOn(sight, prior, dotsFor(sight, prior, last.light));
    if (found !== null) return { ...found, ...railsKept(last, () => found) };
  }
  return null;
}

function wellSpread(pairs: readonly Pair[], board: FlatBoard): boolean {
  const xs = pairs.map((pair) => pair.from.x);
  const ys = pairs.map((pair) => pair.from.y);
  return pairs.length >= 60 && Math.max(...xs) - Math.min(...xs) >= flatColumns[board] * 0.6 && Math.max(...ys) - Math.min(...ys) >= 9;
}

function movedBy(last: Found, pairs: readonly Pair[], gaps: readonly number[]): Lens | null {
  const { lens } = last;
  if (wellSpread(pairs, last.board)) {
    const first = lensFrom(trimmed(pairs, gaps, 0.05), lens.x, lens.y, lens.k);
    if (first === null) return null;
    const off = gapsTo(first, pairs);
    const near = pairs.filter((_, index) => off[index] < last.pitch * 0.12);
    return near.length < pairs.length * 0.6 ? null : lensFrom(near, lens.x, lens.y, lens.k);
  }
  const steps = pairs.map(({ from, to }) => {
    const at = spotOf(lens, from.x, from.y);
    return { x: to.x - at.x, y: to.y - at.y };
  });
  const x = middleOf(steps.map((step) => step.x));
  const y = middleOf(steps.map((step) => step.y));
  const steady = steps.filter((step) => Math.hypot(step.x - x, step.y - y) < last.pitch * 0.12).length;
  if (steady < pairs.length * 0.6 || steady < findSettings.followHoles) return null;
  const { h } = lens;
  return { ...lens, h: [h[0] + x * h[6], h[1] + x * h[7], h[2] + x * h[8], h[3] + y * h[6], h[4] + y * h[7], h[5] + y * h[8], h[6], h[7], h[8]] };
}

export function followBoard(grey: Grey, width: number, height: number, last: Found): Found | null {
  const { board, light } = last;
  const sight = sightOf(grey, width, height, areaOf(last.lens, board, 2.5));
  let seen = seenBy(sight, last.lens, board, light, last.depth, findSettings.tightSlack);
  if (seen.pairs.length < last.holes * 0.5) {
    const wider = seenBy(sight, last.lens, board, light, last.depth, findSettings.followSlack);
    if (wider.pairs.length > seen.pairs.length * 1.2) seen = wider;
  }
  if (seen.pairs.length < findSettings.followHoles) return null;
  let lens = movedBy(last, seen.pairs, seen.gaps);
  if (lens === null) return null;
  const again = seenBy(sight, lens, board, light, last.depth, findSettings.tightSlack);
  const kept = trimmed(again.pairs, again.gaps, 0.05);
  if (kept.length < findSettings.followHoles) return null;
  if (wellSpread(kept, board)) lens = lensFrom(kept, lens.x, lens.y, lens.k) ?? lens;
  const depth = middleOf([...again.depths]);
  const known = knownFrom(sight, lens, kept.map((pair) => pair.from), light, depth);
  const ends = endsOf(sight, lens, board, known, false);
  if (ends.wrong) return null;
  const open = openIn(again.pairs);
  if (!ends.sure) {
    const before = new Set(last.open);
    if (open.filter((hole) => !before.has(hole)).length > findSettings.mostOpened) return null;
  }
  const place = lens;
  return { ...last, ...railsKept(last, () => (ends.sure ? railsOf(sight, place, board, known) : last)), lens, h: plainOf(lens, board), holes: kept.length, pitch: pitchOf(lens, flatColumns[board] / 2, flatTall / 2), depth, sure: ends.sure, open: ends.sure ? open : last.open };
}
