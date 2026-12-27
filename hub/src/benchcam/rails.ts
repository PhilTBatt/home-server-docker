import { flatColumns, type FlatBoard, type Rails } from "./flat.js";
import { deepest, depthAt, middled, reachOf, type Sight } from "./holes.js";
import { cellAt, latticeSettings, middleOf, pitchOf, spotOf, straightened, type Known, type Lens } from "./lattice.js";
import { backwards, through } from "./plane.js";

export type RailsSeen = { rails: Rails; missing: string[]; railsSeen: { top: boolean; bottom: boolean } };

export const railSettings = { across: 5, down: 8, leastScore: 7, leastHoles: 8 } as const;
const sides = [["top", [0, 1], ["bn", "bp"]], ["bottom", [16, 17], ["tn", "tp"]]] as const;

export function railsOf(sight: Sight, lens: Lens, board: FlatBoard, known: Known): RailsSeen {
  const { light, depth } = known;
  const columns = flatColumns[board];
  const back = backwards(lens.h);
  const rails: Rails = { top: { x: 0, y: 0 }, bottom: { x: 0, y: 0 } };
  const missing: string[] = [];
  const railsSeen = { top: false, bottom: false };
  for (const [side, rows, names] of sides) {
    const pitch = pitchOf(lens, columns / 2, rows[0]);
    const reach = reachOf(pitch);
    let best = { score: -Infinity, x: 0, y: 0 };
    for (let dy = -railSettings.down; dy <= railSettings.down; dy += 1) {
      for (let dx = -railSettings.across; dx <= railSettings.across; dx += 1) {
        let score = -0.02 * (Math.abs(dx) + Math.abs(dy));
        for (const row of rows) {
          for (let x = 0; x < columns; x += 1) {
            const at = spotOf(lens, x + dx / 10, row + dy / 10);
            const one = depthAt(sight, Math.round(at.x), Math.round(at.y), reach, light) / depth;
            if (one > 0.25) score += Math.min(1, one);
          }
        }
        if (score > best.score) best = { score, x: dx / 10, y: dy / 10 };
      }
    }
    const hide = (): void => names.forEach((name) => {
      for (let x = 1; x <= columns; x += 1) missing.push(`${name}${x}`);
    });
    if (best.score < railSettings.leastScore) {
      hide();
      continue;
    }
    const xs: number[] = [];
    const ys: number[] = [];
    const states = rows.map((row) => Array.from({ length: columns }, (_, x) => {
      const guess = spotOf(lens, x + best.x, row + best.y);
      const dot = deepest(sight, guess.x, guess.y, pitch, pitch * 0.25, light, reach);
      if (dot === null || dot.depth < depth * latticeSettings.hole) return Math.min(0, cellAt(sight, lens, x + best.x, row + best.y, known));
      const at = straightened(lens, middled(sight, dot, pitch, light));
      const unit = through(back, at.x, at.y);
      xs.push(unit.x - x);
      ys.push(unit.y - row);
      return 1;
    }));
    if (xs.length < railSettings.leastHoles) {
      hide();
      continue;
    }
    railsSeen[side] = true;
    rails[side] = { x: middleOf(xs), y: middleOf(ys) };
    const gone = groupsOf(states, columns);
    names.forEach((name, index) => {
      for (let x = 0; x < columns; x += 1) if (gone === null ? states[index][x] < 0 : gone(x)) missing.push(`${name}${x + 1}`);
    });
  }
  return { rails, missing, railsSeen };
}

export function railsKept(last: RailsSeen, next: () => RailsSeen): RailsSeen {
  if (last.railsSeen.top && last.railsSeen.bottom) return { rails: last.rails, missing: last.missing, railsSeen: last.railsSeen };
  const fresh = next();
  const [top, bottom] = [last.railsSeen.top ? last : fresh, last.railsSeen.bottom ? last : fresh];
  return {
    rails: { top: top.rails.top, bottom: bottom.rails.bottom },
    missing: [...top.missing.filter((hole) => /^b[np]/.test(hole)), ...bottom.missing.filter((hole) => /^t[np]/.test(hole))],
    railsSeen: { top: top.railsSeen.top, bottom: bottom.railsSeen.bottom },
  };
}

export function groupsOf(states: readonly (readonly number[])[], columns: number): ((x: number) => boolean) | null {
  let best = { phase: -1, right: 0, wrong: 0 };
  for (let phase = 0; phase < 6; phase += 1) {
    let right = 0;
    let wrong = 0;
    for (const line of states) {
      for (let x = phase; x < columns; x += 6) {
        if (line[x] < 0) right += 1;
        if (line[x] > 0) wrong += 1;
      }
    }
    if (best.phase < 0 || right - 2 * wrong > best.right - 2 * best.wrong) best = { phase, right, wrong };
  }
  const { phase } = best;
  if (best.right < 3 || best.wrong > best.right * 0.2) return null;
  const gone = (x: number): boolean => !states.some((line) => line[x] > 0) && (x % 6 === phase || states.every((line) => line[x] < 0));
  let first = 0;
  let last = columns - 1;
  while (first < 6 && gone(first)) first += 1;
  while (last > columns - 7 && gone(last)) last -= 1;
  return (x) => x < first || x > last || x % 6 === phase;
}
