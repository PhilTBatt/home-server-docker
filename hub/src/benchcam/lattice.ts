import { flatColumns, flatHeights, flatTall, type FlatBoard, type Spot } from "./flat.js";
import { deepest, depthAt, middled, nearestOf, reachOf, type Dot, type Sight } from "./holes.js";
import { backwards, planeFrom, through, type Pair } from "./plane.js";

export type Lens = { h: number[]; k: number; x: number; y: number };
export type Basis = { across: Spot; down: Spot };
export type Node = { i: number; j: number; dot: Dot };
export type Ends = { sure: boolean; wrong: boolean };
export type Nearest = ReturnType<typeof nearestOf>;

export const latticeSettings = { reach: 0.3, seeds: 16, leastNodes: 24, fits: 0.24, hole: 0.5, lead: 8, mostStray: 0.06, mostStrayHere: 0.14, onPlace: 0.18, stops: 5, nearAcross: 8, nearDown: 5, bendMost: 0.06, bendPairs: 110, shade: 0.2, alikeLeast: 0.2, alikeMost: 0.9, shallow: 0.3, bare: 0.4, past: 9, pastHoles: 4, bareRow: 0.8 } as const;
export type Start = { bend: number | null; near: boolean; lots: number };
export const starts: readonly Start[] = [
  { bend: null, near: false, lots: 2 },
  { bend: null, near: true, lots: 4 },
  { bend: -0.022, near: true, lots: 2 },
  { bend: 0.022, near: true, lots: 2 },
];
export const mainRows: readonly number[] = flatHeights.slice(2, 12);

export function spotOf(lens: Lens, x: number, y: number): Spot {
  const at = through(lens.h, x, y);
  if (lens.k === 0) return at;
  const dx = at.x - lens.x;
  const dy = at.y - lens.y;
  const by = 1 + (lens.k * (dx * dx + dy * dy)) / (lens.x * lens.x + lens.y * lens.y);
  return { x: lens.x + dx * by, y: lens.y + dy * by };
}

export function straightened(lens: Pick<Lens, "k" | "x" | "y">, at: Spot): Spot {
  if (lens.k === 0) return at;
  const far = lens.x * lens.x + lens.y * lens.y;
  const dx = at.x - lens.x;
  const dy = at.y - lens.y;
  let by = 1;
  for (let round = 0; round < 4; round += 1) by = 1 / (1 + (lens.k * by * by * (dx * dx + dy * dy)) / far);
  return { x: lens.x + dx * by, y: lens.y + dy * by };
}

export function pitchOf(lens: Lens, x: number, y: number): number {
  const at = spotOf(lens, x, y);
  const beside = spotOf(lens, x + 1, y);
  const below = spotOf(lens, x, y + 1);
  return Math.min(Math.hypot(beside.x - at.x, beside.y - at.y), Math.hypot(below.x - at.x, below.y - at.y));
}

export function middleOf(numbers: number[]): number {
  if (numbers.length === 0) return 0;
  numbers.sort((left, right) => left - right);
  return numbers[numbers.length >> 1];
}

export function basisNear(dots: readonly Dot[], index: number, pitch: number, turn: number): Basis | null {
  const dot = dots[index];
  const steps = dots.filter((other) => other !== dot && Math.hypot(other.x - dot.x, other.y - dot.y) < pitch * 1.7).map((other) => ({ x: other.x - dot.x, y: other.y - dot.y })).sort((left, right) => Math.hypot(left.x, left.y) - Math.hypot(right.x, right.y)).slice(0, 6);
  let across: Spot | null = null;
  let down: Spot | null = null;
  for (const step of steps) {
    let angle = Math.atan2(step.y, step.x) - turn;
    if (angle > Math.PI) angle -= 2 * Math.PI;
    if (angle < -Math.PI) angle += 2 * Math.PI;
    const flipped = { x: -step.x, y: -step.y };
    if (across === null && Math.abs(angle) < Math.PI / 5) across = step;
    if (across === null && Math.abs(angle) > (Math.PI * 4) / 5) across = flipped;
    if (down === null && Math.abs(angle - Math.PI / 2) < Math.PI / 5) down = step;
    if (down === null && Math.abs(angle + Math.PI / 2) < Math.PI / 5) down = flipped;
  }
  return across === null || down === null ? null : { across, down };
}

const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

export function grown(dots: readonly Dot[], seed: number, start: Basis, nearest: Nearest): Node[] {
  const taken = new Set<number>([seed]);
  const cells = new Set<number>();
  const nodes: (Node & Basis)[] = [{ i: 0, j: 0, dot: dots[seed], ...start }];
  const keyOf = (i: number, j: number): number => (j + 200) * 1000 + i + 500;
  cells.add(keyOf(0, 0));
  for (let at = 0; at < nodes.length; at += 1) {
    const node = nodes[at];
    const least = Math.min(Math.hypot(node.across.x, node.across.y), Math.hypot(node.down.x, node.down.y));
    for (const [di, dj] of ways) {
      const key = keyOf(node.i + di, node.j + dj);
      if (cells.has(key)) continue;
      const way = di !== 0 ? node.across : node.down;
      const sign = di + dj;
      const hit = nearest({ x: node.dot.x + way.x * sign, y: node.dot.y + way.y * sign }, least * latticeSettings.reach);
      if (hit < 0 || taken.has(hit)) continue;
      const mixed = { x: way.x * 0.6 + (dots[hit].x - node.dot.x) * sign * 0.4, y: way.y * 0.6 + (dots[hit].y - node.dot.y) * sign * 0.4 };
      taken.add(hit);
      cells.add(key);
      nodes.push({ i: node.i + di, j: node.j + dj, dot: dots[hit], across: di !== 0 ? mixed : node.across, down: dj !== 0 ? mixed : node.down });
    }
  }
  return nodes.map(({ i, j, dot }) => ({ i, j, dot }));
}

export function spread(dots: readonly Dot[], nodes: Node[], x: number, y: number, { bend, near: close }: Start): { lens: Lens; nodes: Node[] } | null {
  const fit = (list: Node[], bend: number | null): Lens | null => lensFrom(list.map(({ i, j, dot }) => ({ from: { x: i, y: j }, to: dot })), x, y, bend);
  const near = close ? nodes.filter(({ i, j }) => Math.abs(i) <= latticeSettings.nearAcross && Math.abs(j) <= latticeSettings.nearDown) : nodes;
  let kept = near.length >= latticeSettings.leastNodes ? near : nodes;
  let lens = fit(kept, bend ?? 0);
  for (let round = 0; round < 9 && lens !== null; round += 1) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const { i, j } of kept) {
      x0 = Math.min(x0, i);
      x1 = Math.max(x1, i);
      y0 = Math.min(y0, j);
      y1 = Math.max(y1, j);
    }
    const back = backwards(lens.h);
    const slack = round < 7 ? 3.2 + 2 * round : 60;
    const best = new Map<number, { node: Node; gap: number }>();
    for (const dot of dots) {
      const plain = straightened(lens, dot);
      const at = through(back, plain.x, plain.y);
      if (at.x < x0 - slack || at.x > x1 + slack || at.y < y0 - slack || at.y > y1 + slack) continue;
      const i = Math.round(at.x);
      const j = Math.round(at.y);
      const gap = Math.hypot(at.x - i, at.y - j);
      const key = (j + 300) * 2000 + i + 1000;
      if (gap <= latticeSettings.fits && gap < (best.get(key)?.gap ?? Infinity)) best.set(key, { node: { i, j, dot }, gap });
    }
    kept = [...best.values()].map((one) => one.node);
    if (kept.length < latticeSettings.leastNodes) return null;
    lens = fit(kept, lens.k);
    if (lens === null || bend !== null || round < 1 || x1 - x0 < 12) continue;
    const pairs = kept.map(({ i, j, dot }) => ({ from: { x: i, y: j }, to: dot }));
    lens = lensFrom(trimmed(pairs, gapsTo(lens, pairs), pitchOf(lens, (x0 + x1) / 2, (y0 + y1) / 2) * 0.15), x, y, null);
  }
  return lens === null ? null : { lens, nodes: kept };
}

export type Known = { light: boolean; depth: number; plastic: (x: number, y: number, level: number) => boolean; shape: Float32Array; alike: number };

const shapeSide = 9;
const shapeReach = 0.46;
const patch = new Float32Array(shapeSide * shapeSide);

function patchAt(sight: Sight, lens: Lens, x: number, y: number, dx: number, dy: number, into: Float32Array): boolean {
  const at = spotOf(lens, x, y);
  const beside = spotOf(lens, x + 1, y);
  const below = spotOf(lens, x, y + 1);
  const step = (2 * shapeReach) / (shapeSide - 1);
  const [ax, ay, bx, by] = [(beside.x - at.x) * step, (beside.y - at.y) * step, (below.x - at.x) * step, (below.y - at.y) * step];
  const half = (shapeSide - 1) / 2;
  let sum = 0;
  let count = 0;
  for (let j = -half; j <= half; j += 1) {
    for (let i = -half; i <= half; i += 1) {
      const px = Math.round(at.x + dx + i * ax + j * bx);
      const py = Math.round(at.y + dy + i * ay + j * by);
      if (px < 0 || py < 0 || px >= sight.width || py >= sight.height) return false;
      const v = sight.grey[py * sight.width + px];
      into[count] = v;
      sum += v;
      count += 1;
    }
  }
  const mean = sum / count;
  let size = 0;
  for (let at2 = 0; at2 < count; at2 += 1) {
    into[at2] -= mean;
    size += into[at2] * into[at2];
  }
  size = Math.sqrt(size) || 1;
  for (let at2 = 0; at2 < count; at2 += 1) into[at2] /= size;
  return true;
}

function likeness(shape: Float32Array): number {
  let same = 0;
  for (let k = 0; k < patch.length; k += 1) same += patch[k] * shape[k];
  return same;
}

export function levelAt(sight: Sight, at: Spot, pitch: number): number {
  const { m, b, ring } = reachOf(pitch);
  const { sums, wide } = sight;
  const cx = Math.round(at.x) - sight.x0;
  const cy = Math.round(at.y) - sight.y0;
  if (cx - b < 0 || cy - b < 0 || cx + b + 1 >= wide || cy + b + 1 > sight.y1 - sight.y0) return -1;
  const box = (far: number): number => sums[(cy + far + 1) * wide + cx + far + 1] - sums[(cy + far + 1) * wide + cx - far] - sums[(cy - far) * wide + cx + far + 1] + sums[(cy - far) * wide + cx - far];
  return (box(b) - box(m)) / ring;
}

export function knownFrom(sight: Sight, lens: Lens, cells: readonly Spot[], light: boolean, depth: number): Known {
  const wide = 5;
  const tall = 4;
  const keyOf = (x: number, y: number): number => (Math.floor(y / tall) + 100) * 1000 + Math.floor(x / wide) + 500;
  const lists = new Map<number, number[]>();
  const shape = new Float32Array(shapeSide * shapeSide);
  for (const { x, y } of cells) {
    const level = levelAt(sight, spotOf(lens, x, y), pitchOf(lens, x, y));
    if (level < 0) continue;
    const list = lists.get(keyOf(x, y));
    if (list === undefined) lists.set(keyOf(x, y), [level]);
    else list.push(level);
    if (patchAt(sight, lens, x, y, 0, 0, patch)) for (let at = 0; at < patch.length; at += 1) shape[at] += patch[at];
  }
  let size = 0;
  for (const one of shape) size += one * one;
  size = Math.sqrt(size) || 1;
  for (let at = 0; at < shape.length; at += 1) shape[at] /= size;
  const levels = new Map([...lists].filter(([, list]) => list.length >= 3).map(([key, list]) => [key, middleOf(list)]));
  const same: number[] = [];
  for (const { x, y } of cells) if (patchAt(sight, lens, x, y, 0, 0, patch)) same.push(likeness(shape));
  same.sort((left, right) => left - right);
  return {
    light,
    depth,
    shape,
    alike: Math.min(latticeSettings.alikeMost, Math.max(latticeSettings.alikeLeast, (same[Math.floor(same.length * 0.1)] ?? 1) - 0.03)),
    plastic: (x, y, level) => {
      for (let j = -1; j <= 1; j += 1) for (let i = -2; i <= 2; i += 1) {
        const usual = levels.get(keyOf(x + i * wide, y + j * tall));
        if (usual !== undefined && Math.abs(level - usual) < Math.max(usual * latticeSettings.shade, Math.min(depth * 0.5, 14))) return true;
      }
      return false;
    },
  };
}

function bareAt(sight: Sight, at: Spot, x: number, y: number, pitch: number, known: Known): boolean {
  const { grey, width } = sight;
  const far = Math.max(2, Math.round(pitch * 0.4));
  const mx = Math.round(at.x);
  const my = Math.round(at.y);
  if (mx - far < 0 || my - far < 0 || mx + far >= sight.width || my + far >= sight.height) return false;
  const step = Math.max(1, Math.round(far / 4));
  let count = 0;
  let bare = 0;
  for (let py = my - far; py <= my + far; py += step) {
    for (let px = mx - far; px <= mx + far; px += step) {
      count += 1;
      if (known.plastic(x, y, grey[py * width + px])) bare += 1;
    }
  }
  return bare >= count * latticeSettings.bare;
}

export type Probe = { best: number; same: number };

export function probeAt(sight: Sight, lens: Lens, x: number, y: number, known: Known): Probe | null {
  const { light, shape } = known;
  const at = spotOf(lens, x, y);
  const pitch = pitchOf(lens, x, y);
  if (!(pitch > 5 && at.x >= sight.x0 && at.y >= sight.y0 && at.x < sight.x1 && at.y < sight.y1)) return null;
  const reach = reachOf(pitch);
  const step = Math.max(1, Math.round(pitch * 0.07));
  let best = -Infinity;
  let dx = 0;
  let dy = 0;
  for (let j = -2; j <= 2; j += 1) for (let i = -2; i <= 2; i += 1) {
    const one = depthAt(sight, Math.round(at.x) + i * step, Math.round(at.y) + j * step, reach, light);
    if (one <= best) continue;
    best = one;
    dx = i * step;
    dy = j * step;
  }
  if (best === -Infinity || !patchAt(sight, lens, x, y, dx, dy, patch)) return null;
  return { best, same: likeness(shape) };
}

export function cellAt(sight: Sight, lens: Lens, x: number, y: number, known: Known): number {
  const probe = probeAt(sight, lens, x, y, known);
  if (probe === null) return 0;
  const deep = probe.best / known.depth;
  if (deep >= latticeSettings.hole && probe.same >= known.alike) return 1;
  return (deep < latticeSettings.shallow || probe.same < known.alike - 0.05) && bareAt(sight, spotOf(lens, x, y), x, y, pitchOf(lens, x, y), known) ? -1 : 0;
}

export type Shift = { i: number; j: number; score: number; lead: number };

export function shiftOf(sight: Sight, lens: Lens, known: Known, board: FlatBoard, across: readonly [number, number], down: readonly [number, number]): Shift | null {
  const columns = flatColumns[board];
  const seen = new Map<number, number>();
  const cell = (i: number, j: number): number => {
    const key = (j + 300) * 2000 + i + 1000;
    const held = seen.get(key);
    if (held !== undefined) return held;
    const value = cellAt(sight, lens, i, j, known);
    seen.set(key, value);
    return value;
  };
  let best: Shift | null = null;
  let second = -Infinity;
  for (let j = down[0]; j <= down[1]; j += 1) {
    for (let i = across[0]; i <= across[1]; i += 1) {
      let score = 0;
      for (const row of mainRows) {
        for (let x = 0; x < columns; x += 1) {
          const state = cell(x + i, row + j);
          score += state > 0 ? 1 : state < 0 ? -1.5 : 0;
        }
        for (const x of [-1, columns]) {
          const state = cell(x + i, row + j);
          score += state > 0 ? -1.5 : state < 0 ? 1 : 0;
        }
      }
      for (const row of [8, 9]) for (let x = 0; x < columns; x += 1) {
        const state = cell(x + i, row + j);
        score += state > 0 ? -1.5 : state < 0 ? 0.5 : 0;
      }
      if (best === null || score > best.score) {
        second = best === null ? -Infinity : best.score;
        best = { i, j, score, lead: 0 };
      } else second = Math.max(second, score);
    }
  }
  return best === null ? null : { ...best, lead: best.score - second };
}

export function endsOf(sight: Sight, lens: Lens, board: FlatBoard, known: Known, whole: boolean): Ends {
  const columns = flatColumns[board];
  const state = (x: number, y: number): number => cellAt(sight, lens, x, y, known);
  let sure = false;
  let wrong = false;
  for (const [inside, outside] of [[0, -1], [columns - 1, columns]] as const) {
    let holes = 0;
    let bare = 0;
    let beyond = 0;
    let gone = 0;
    for (const row of mainRows) {
      const inner = state(inside, row);
      const outer = state(outside, row);
      if (inner > 0) holes += 1;
      if (inner > 0 && outer < 0) bare += 1;
      if (inner < 0) gone += 1;
      if (outer > 0) beyond += 1;
    }
    if (holes >= 3 && bare >= 3 && beyond <= 1 && gone <= holes * 0.3) sure = true;
    if (beyond >= 4 || (gone >= 4 && holes <= 1)) wrong = true;
  }
  const grid = whole ? mainRows.map((row) => Array.from({ length: columns }, (_, x) => state(x, row))) : [];
  const holesIn = Array.from({ length: columns }, (_, x) => grid.reduce((sum, line) => sum + (line[x] > 0 ? 1 : 0), 0));
  const all = holesIn.reduce((sum, count) => sum + count, 0);
  let before = 0;
  for (let x = 0; whole && x < columns - 1; x += 1) {
    before += holesIn[x];
    const after = all - before;
    const stops = grid.reduce((sum, line) => sum + (line[x] > 0 && line[x + 1] < 0 ? 1 : 0), 0);
    const begins = grid.reduce((sum, line) => sum + (line[x] < 0 && line[x + 1] > 0 ? 1 : 0), 0);
    if ((stops >= latticeSettings.stops && after <= 4) || (begins >= latticeSettings.stops && before <= 4)) wrong = true;
  }
  if (grid.some((line) => line.filter((one) => one < 0).length >= columns * latticeSettings.bareRow)) wrong = true;
  for (const [end, way] of [[0, -1], [columns - 1, 1]] as const) for (const row of whole ? mainRows : []) {
    let past = 0;
    for (let away = 2; away <= latticeSettings.past; away += 1) if (state(end + way * away, row) > 0) past += 1;
    if (past >= latticeSettings.pastHoles) wrong = true;
  }
  let gutter = 0;
  for (let x = 1; x < columns; x += 3) for (const row of [8, 9]) if (state(x, row) > 0) gutter += 1;
  if (gutter >= 5) wrong = true;
  return { sure: sure && !wrong, wrong };
}

function isHole(sight: Sight, lens: Lens, x: number, y: number, dot: Dot, pitch: number, known: Known): boolean {
  const at = spotOf(lens, x, y);
  return known.plastic(x, y, levelAt(sight, dot, pitch)) && patchAt(sight, lens, x, y, dot.x - at.x, dot.y - at.y, patch) && likeness(known.shape) >= known.alike;
}

export function drifts(sight: Sight, lens: Lens, board: FlatBoard, known: Known): boolean {
  const { light, depth } = known;
  const columns = flatColumns[board];
  const least = depth * latticeSettings.hole;
  const across = 6;
  const holes = new Array<number>(across * 2).fill(0);
  const stray = new Array<number>(across * 2).fill(0);
  for (const y of mainRows) for (let x = 0; x < columns; x += 1) {
    const at = spotOf(lens, x, y);
    const pitch = pitchOf(lens, x, y);
    const dot = deepest(sight, at.x, at.y, pitch, pitch * 0.55, light);
    if (dot === null || dot.depth < least) continue;
    if (!isHole(sight, lens, x, y, dot, pitch, known)) continue;
    const part = Math.floor((x * across) / columns) + (y < flatTall / 2 ? 0 : across);
    if (Math.hypot(dot.x - at.x, dot.y - at.y) < pitch * latticeSettings.onPlace) holes[part] += 1;
    else stray[part] += 1;
  }
  const sum = (list: number[]): number => list.reduce((total, one) => total + one, 0);
  const { mostStray, mostStrayHere } = latticeSettings;
  return sum(holes) < latticeSettings.leastNodes || sum(stray) > mostStray * (sum(holes) + sum(stray)) || stray.some((count, part) => count >= 4 && count > mostStrayHere * (holes[part] + count));
}

export function lensFrom(pairs: readonly Pair[], x: number, y: number, k: number | null): Lens | null {
  const fit = (bend: number, of: readonly Pair[]): { h: number[]; gap: number } | null => {
    const list = bend === 0 ? of : of.map(({ from, to }) => ({ from, to: straightened({ k: bend, x, y }, to) }));
    const h = planeFrom(list);
    if (h === null) return null;
    let gap = 0;
    for (const { from, to } of list) {
      const at = through(h, from.x, from.y);
      gap += (at.x - to.x) ** 2 + (at.y - to.y) ** 2;
    }
    return { h, gap: Math.sqrt(gap / list.length) };
  };
  if (k !== null) {
    const one = fit(k, pairs);
    return one === null ? null : { h: one.h, k, x, y };
  }
  const every = Math.max(1, Math.floor(pairs.length / latticeSettings.bendPairs));
  const some = pairs.filter((_, index) => index % every === 0);
  const plain = fit(0, some);
  if (plain === null) return null;
  let low: number = -latticeSettings.bendMost;
  let high: number = latticeSettings.bendMost;
  for (let round = 0; round < 12; round += 1) {
    const a = low + (high - low) * 0.382;
    const b = low + (high - low) * 0.618;
    if ((fit(a, some)?.gap ?? Infinity) < (fit(b, some)?.gap ?? Infinity)) high = b;
    else low = a;
  }
  const bend = (low + high) / 2;
  const bent = fit(bend, some);
  const use = bent !== null && bent.gap < plain.gap * 0.93 && Math.abs(bend) < latticeSettings.bendMost * 0.97 ? bend : 0;
  const whole = fit(use, pairs);
  return whole === null ? null : { h: whole.h, k: use, x, y };
}

export type Seen = { pairs: Pair[]; depths: number[]; gaps: number[] };

export function seenBy(sight: Sight, lens: Lens, board: FlatBoard, light: boolean, depth: number, slack: number): Seen {
  const pairs: Pair[] = [];
  const depths: number[] = [];
  const gaps: number[] = [];
  const columns = flatColumns[board];
  for (const y of mainRows) {
    let pitch = 0;
    let reach = reachOf(10);
    for (let x = 0; x < columns; x += 1) {
      if (x % 6 === 0) {
        pitch = pitchOf(lens, Math.min(x + 3, columns - 1), y);
        reach = reachOf(pitch);
      }
      const guess = spotOf(lens, x, y);
      if (!(guess.x >= sight.x0 && guess.y >= sight.y0 && guess.x < sight.x1 && guess.y < sight.y1)) continue;
      const dot = deepest(sight, guess.x, guess.y, pitch, pitch * slack, light, reach);
      if (dot === null || dot.depth < depth * latticeSettings.hole) continue;
      const at = middled(sight, dot, pitch, light);
      pairs.push({ from: { x, y }, to: at });
      depths.push(dot.depth);
      gaps.push(Math.hypot(at.x - guess.x, at.y - guess.y) / pitch);
    }
  }
  return { pairs, depths, gaps };
}

export function trimmed(pairs: readonly Pair[], gaps: readonly number[], least: number): Pair[] {
  const most = Math.max(least, middleOf([...gaps]) * 2.6);
  return pairs.filter((_, index) => gaps[index] <= most);
}

export function gapsTo(lens: Lens, pairs: readonly Pair[]): number[] {
  return pairs.map(({ from, to }) => {
    const at = spotOf(lens, from.x, from.y);
    return Math.hypot(at.x - to.x, at.y - to.y);
  });
}
