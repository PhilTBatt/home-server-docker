// @ts-check
import { waysFrom } from "./maze-make.js";

/** @typedef {import("./maze-make.js").Maze} Maze */
/** @typedef {{ x: number, y: number, vx: number, vy: number, home: boolean }} Marble */
/** @typedef {{ x: number, y: number }} Tilt */
/** @typedef {[number, number, number, number]} Box */

export const stepSeconds = 1 / 240;
export const radius = 0.2;
export const wallHalf = 0.06;
export const mostSpeed = 7;
export const homeWithin = 0.36;
export const homeRing = 0.24;
export const apart = 0.21;
const push = 11;
const drag = 1.7;
const bounce = 0.32;

/** @param {Maze} maze @returns {Box[]} */
export function wallsOf(maze) {
  const { wide, tall, right, below } = maze;
  /** @type {Box[]} */
  const walls = [[-wallHalf, -wallHalf, wide + wallHalf, wallHalf], [-wallHalf, tall - wallHalf, wide + wallHalf, tall + wallHalf], [-wallHalf, -wallHalf, wallHalf, tall + wallHalf], [wide - wallHalf, -wallHalf, wide + wallHalf, tall + wallHalf]];
  for (let x = 0; x < wide - 1; x++) {
    for (let y = 0; y < tall; y++) {
      if (!right[y * wide + x]) continue;
      const from = y;
      while (y + 1 < tall && right[(y + 1) * wide + x]) y++;
      walls.push([x + 1 - wallHalf, from - wallHalf, x + 1 + wallHalf, y + 1 + wallHalf]);
    }
  }
  for (let y = 0; y < tall - 1; y++) {
    for (let x = 0; x < wide; x++) {
      if (!below[y * wide + x]) continue;
      const from = x;
      while (x + 1 < wide && below[y * wide + x + 1]) x++;
      walls.push([from - wallHalf, y + 1 - wallHalf, x + 1 + wallHalf, y + 1 + wallHalf]);
    }
  }
  return walls;
}

/** @param {Maze} maze @param {number} count @returns {Marble[]} */
export function setOff(maze, count) {
  const [x, y] = maze.start;
  const [[dx] = [1]] = waysFrom(maze, maze.start);
  return Array.from({ length: count }, (_, at) => {
    const aside = count === 1 ? 0 : at === 0 ? -apart : apart;
    return { x: x + 0.5 + (dx === 0 ? aside : 0), y: y + 0.5 + (dx === 0 ? 0 : aside), vx: 0, vy: 0, home: false };
  });
}

/** @param {number} value @param {number} most */
const held = (value, most) => (Number.isFinite(value) ? Math.max(-most, Math.min(most, value)) : 0);

/** @param {Marble} one @param {readonly Box[]} walls */
function clear(one, walls) {
  for (const [left, top, right, bottom] of walls) {
    const nx = Math.max(left, Math.min(right, one.x)), ny = Math.max(top, Math.min(bottom, one.y));
    const dx = one.x - nx, dy = one.y - ny;
    const far = Math.hypot(dx, dy);
    if (far >= radius || far === 0) continue;
    const [ux, uy] = [dx / far, dy / far];
    one.x = nx + ux * radius;
    one.y = ny + uy * radius;
    const into = one.vx * ux + one.vy * uy;
    if (into >= 0) continue;
    const back = into * (1 + (into < -0.6 ? bounce : 0));
    one.vx -= back * ux;
    one.vy -= back * uy;
  }
}

/** @param {Marble} one @param {Tilt} tilt @param {readonly Box[]} walls @param {Maze} maze @returns {boolean} */
export function rollOn(one, tilt, walls, maze) {
  if (one.home) return false;
  one.vx = held(one.vx + held(tilt.x, 1) * push * stepSeconds, mostSpeed) * (1 - drag * stepSeconds);
  one.vy = held(one.vy - held(tilt.y, 1) * push * stepSeconds, mostSpeed) * (1 - drag * stepSeconds);
  one.x += one.vx * stepSeconds;
  one.y += one.vy * stepSeconds;
  clear(one, walls);
  clear(one, walls);
  if (Math.hypot(one.x - maze.goal[0] - 0.5, one.y - maze.goal[1] - 0.5) >= homeWithin) return false;
  one.home = true;
  one.x = maze.goal[0] + 0.5;
  one.y = maze.goal[1] + 0.5;
  one.vx = one.vy = 0;
  return true;
}
