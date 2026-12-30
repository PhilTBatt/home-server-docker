// @ts-check

export const across = 13;
export const down = 8;
export const shortest = 26;
export const longest = 34;
const mostTries = 400;

/** @typedef {[number, number]} Cell */
/** @typedef {{ wide: number, tall: number, right: boolean[], below: boolean[], start: Cell, goal: Cell, steps: number }} Maze */

/** @type {readonly Cell[]} */
const ways = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** @param {number} seed @returns {() => number} */
export function rollFrom(seed) {
  let now = seed >>> 0;
  return () => {
    now = (now + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(now ^ (now >>> 15), now | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {Pick<Maze, "wide" | "tall" | "right" | "below">} maze @param {Cell} from @param {Cell} way @returns {boolean} */
export function openTo(maze, [x, y], [dx, dy]) {
  const [nx, ny] = [x + dx, y + dy];
  if (nx < 0 || ny < 0 || nx >= maze.wide || ny >= maze.tall) return false;
  if (dx !== 0) return maze.right[y * maze.wide + Math.min(x, nx)] === false;
  return maze.below[Math.min(y, ny) * maze.wide + x] === false;
}

/** @param {Pick<Maze, "wide" | "tall" | "right" | "below">} maze @param {Cell} from @returns {Cell[]} */
export function waysFrom(maze, from) {
  return ways.filter((way) => openTo(maze, from, way));
}

/** @param {Pick<Maze, "wide" | "tall" | "right" | "below">} maze @param {Cell} from @returns {Int32Array} */
export function stepsFrom(maze, from) {
  const steps = new Int32Array(maze.wide * maze.tall).fill(-1);
  steps[from[1] * maze.wide + from[0]] = 0;
  const left = [from];
  for (const at of left) {
    for (const [dx, dy] of waysFrom(maze, at)) {
      const next = /** @type {Cell} */ ([at[0] + dx, at[1] + dy]);
      const index = next[1] * maze.wide + next[0];
      if (steps[index] !== -1) continue;
      steps[index] = steps[at[1] * maze.wide + at[0]] + 1;
      left.push(next);
    }
  }
  return steps;
}

/** @param {() => number} roll @param {number} wide @param {number} tall */
function carved(roll, wide, tall) {
  const right = Array.from({ length: wide * tall }, () => true);
  const below = Array.from({ length: wide * tall }, () => true);
  /** @type {Cell[]} */
  const trail = [[Math.floor(roll() * wide), Math.floor(roll() * tall)]];
  const seen = new Set([trail[0][1] * wide + trail[0][0]]);
  while (trail.length > 0) {
    const at = roll() < 0.2 ? Math.floor(roll() * trail.length) : trail.length - 1;
    const [x, y] = trail[at];
    const free = ways.filter(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < wide && y + dy < tall && !seen.has((y + dy) * wide + x + dx));
    if (free.length === 0) {
      trail.splice(at, 1);
      continue;
    }
    const [dx, dy] = free[Math.floor(roll() * free.length)];
    if (dx !== 0) right[y * wide + Math.min(x, x + dx)] = false;
    else below[Math.min(y, y + dy) * wide + x] = false;
    seen.add((y + dy) * wide + x + dx);
    trail.push([x + dx, y + dy]);
  }
  return { wide, tall, right, below };
}

/** @param {number} seed @returns {Maze} */
export function makeMaze(seed) {
  const roll = rollFrom(seed);
  const start = /** @type {Cell} */ ([0, down - 1]);
  /** @type {Maze | null} */
  let nearest = null;
  for (let tried = 0; tried < mostTries; tried++) {
    const maze = carved(roll, across, down);
    if (waysFrom(maze, start).length !== 1) continue;
    const steps = stepsFrom(maze, start);
    for (const goal of /** @type {Cell[]} */ ([[across - 1, 0], [across - 1, down - 1], [Math.floor(across / 2), 0]])) {
      const far = steps[goal[1] * across + goal[0]];
      if (waysFrom(maze, goal).length !== 1) continue;
      const made = { ...maze, start, goal, steps: far };
      if (far >= shortest && far <= longest) return made;
      if (nearest === null || Math.abs(far - shortest) < Math.abs(nearest.steps - shortest)) nearest = made;
    }
  }
  return nearest ?? { ...carved(roll, across, down), start, goal: [across - 1, 0], steps: across + down - 2 };
}
