// @ts-check
import { inEarshot, inside, outside, room } from "./drive-pretend-room.js";

/** @typedef {import("./drive-pretend-room.js").Place} Place */
/** @typedef {{ far: number, x: number, y: number, soft: number }} Hit */

export const ahead = 60;
export const farthest = 4000;
export const nearest = 20;
export const beamWide = 18;
export const beamStep = 2;
export const slantMost = 20;
const bouncesMost = 2;
const quietest = 0.05;

/**
 * @param {number} fromX
 * @param {number} fromY
 * @param {number} wayX
 * @param {number} wayY
 * @returns {Hit}
 */
export function hit(fromX, fromY, wayX, wayY) {
  /** @type {Hit} */
  let best = { far: Infinity, x: 0, y: 0, soft: 0 };
  const walls = [
    { far: (room.left - fromX) / wayX, x: 1, y: 0 },
    { far: (room.right - fromX) / wayX, x: -1, y: 0 },
    { far: (room.back - fromY) / wayY, x: 0, y: 1 },
    { far: (room.front - fromY) / wayY, x: 0, y: -1 },
  ];
  for (const wall of walls) if (wall.far > 0.5 && wall.far < best.far) best = { ...wall, soft: 0 };
  for (const one of inEarshot) {
    const at = inside(one, fromX, fromY);
    const end = inside(one, fromX + wayX, fromY + wayY);
    const way = { x: end.x - at.x, y: end.y - at.y };
    if (one.round) {
      const along = at.x * way.x + at.y * way.y;
      const under = along * along - (at.x * at.x + at.y * at.y - (one.w / 2) ** 2);
      if (under < 0) continue;
      const far = -along - Math.sqrt(under);
      if (far <= 0.5 || far >= best.far) continue;
      best = { far, ...outside(one, (at.x + way.x * far) / (one.w / 2), (at.y + way.y * far) / (one.w / 2)), soft: one.soft };
      continue;
    }
    const spanX = [(-one.w / 2 - at.x) / way.x, (one.w / 2 - at.x) / way.x].sort((a, b) => a - b);
    const spanY = [(-one.d / 2 - at.y) / way.y, (one.d / 2 - at.y) / way.y].sort((a, b) => a - b);
    const into = Math.max(Number(spanX[0]), Number(spanY[0]));
    const out = Math.min(Number(spanX[1]), Number(spanY[1]));
    if (!(into <= out) || into <= 0.5 || into >= best.far) continue;
    const face = Number(spanX[0]) > Number(spanY[0]) ? outside(one, -Math.sign(way.x), 0) : outside(one, 0, -Math.sign(way.y));
    best = { far: into, ...face, soft: one.soft };
  }
  return best;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} degrees
 * @returns {{ far: number, loud: number } | null}
 */
export function bounced(x, y, degrees) {
  const angle = (degrees * Math.PI) / 180;
  let [wayX, wayY] = [Math.sin(angle), Math.cos(angle)];
  let [atX, atY, far, loud] = [x, y, 0, 1];
  for (let go = 0; go <= bouncesMost; go += 1) {
    const met = hit(atX, atY, wayX, wayY);
    if (!Number.isFinite(met.far)) return null;
    far += met.far;
    loud *= (1 - met.soft) ** 2;
    if (far > farthest || loud === 0) return null;
    const facing = -(wayX * met.x + wayY * met.y);
    const slant = (Math.acos(Math.min(1, Math.max(-1, facing))) * 180) / Math.PI;
    if (slant <= slantMost) return { far, loud: loud * (1 - 0.7 * (slant / slantMost) ** 2) };
    atX += wayX * met.far;
    atY += wayY * met.far;
    wayX += 2 * facing * met.x;
    wayY += 2 * facing * met.y;
    loud *= 0.45;
  }
  return null;
}

/**
 * @param {Place} at
 * @param {number} a
 * @param {() => number} [random]
 * @returns {number | null}
 */
export function hear(at, a, random = Math.random) {
  const facing = (at.turn * Math.PI) / 180;
  const x = at.x + ahead * Math.sin(facing);
  const y = at.y + ahead * Math.cos(facing);
  let best = Infinity;
  for (let off = -beamWide; off <= beamWide; off += beamStep) {
    const echo = bounced(x, y, at.turn + a + off);
    if (echo === null || echo.far >= best) continue;
    if (echo.loud * Math.exp(-((off / 9) ** 2)) >= quietest * Math.max(0.1, echo.far / 1000) ** 1.2) best = echo.far;
  }
  const missed = random() < 0.02;
  const wobble = (random() - 0.5) * (4 + best * 0.006);
  return missed || best > farthest ? null : Math.round(Math.max(nearest, Math.min(farthest, best + wobble)));
}
