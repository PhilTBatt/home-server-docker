// @ts-check
import { lineHalfMm, ringMm } from "./drive-race.js";
import { spotOf, times } from "./drive-shared.js";

/** @typedef {import("./drive-shared.js").Look} Look */
/** @typedef {import("./drive-shared.js").Heard} Heard */
/** @typedef {import("./drive-shared.js").Place} Place */
/** @typedef {Heard & { heardAt: number }} Fresh */
/** @typedef {{ back: string, line: string, soft: string, ink: string, accent: string, ghost: string }} MapColours */

export const reachMm = 1200;
export const ringsMm = Object.freeze([250, 500]);
export const beamDegrees = 15;
export const cellMm = 40;
export const spotsMost = 3000;
export const stepMm = 30;
export const stepsMost = 2000;
export const startedNearMm = 80;
export const startedFarMm = 300;
export const listeningMs = 3000;
const full = Math.PI * 2;
const nowhere = Object.freeze({ x: 0, y: 0, turn: 0 });

/**
 * @param {{ x: number, y: number }} spot
 * @param {Place | null} at
 * @returns {{ x: number, y: number }}
 */
export function seenFrom(spot, at) {
  const { x, y, turn } = at ?? nowhere;
  const angle = (turn * Math.PI) / 180;
  const across = spot.x - x;
  const ahead = spot.y - y;
  return { x: across * Math.cos(angle) - ahead * Math.sin(angle), y: across * Math.sin(angle) + ahead * Math.cos(angle) };
}

/**
 * @param {{ ageMs: number }} echo
 * @returns {number}
 */
export function strengthOf({ ageMs }) {
  return Math.max(0, Math.min(1, 1 - ageMs / times.echoKeptMs));
}

export function createMap() {
  /** @type {Map<string, { x: number, y: number }>} */
  const spots = new Map();
  /** @type {{ x: number, y: number }[]} */
  let steps = [];
  /** @type {Fresh[]} */
  let fresh = [];
  /** @type {Place | null} */
  let at = null;
  /** @type {Place | null} */
  let last = null;
  let robot = "";
  let newest = 0;
  let heardAt = -Infinity;

  const clear = () => {
    spots.clear();
    steps = [];
    fresh = [];
    at = null;
    last = null;
    newest = 0;
  };

  /** @param {Look} look @param {number} now @returns {boolean} */
  const startedAgain = (look, now) => {
    const top = look.echoes.length === 0 ? newest : look.echoes[look.echoes.length - 1].i;
    if (top < newest) return true;
    if (look.at === null || last === null || now - heardAt > listeningMs) return false;
    return Math.hypot(look.at.x, look.at.y) < startedNearMm && Math.hypot(last.x, last.y) > startedFarMm;
  };

  return {
    clear,
    /** @param {Look} look @param {number} now */
    hear(look, now) {
      const is = look.robot === null ? robot : `${look.robot.id}/${look.robot.pretend}`;
      if (!look.on || is !== robot || startedAgain(look, now)) clear();
      robot = is;
      heardAt = now;
      if (!look.on) return;
      at = look.at;
      if (at !== null) {
        last = at;
        const step = steps[steps.length - 1];
        if (step === undefined || Math.hypot(at.x - step.x, at.y - step.y) >= stepMm) steps.push({ x: at.x, y: at.y });
        if (steps.length > stepsMost) steps.splice(0, steps.length - stepsMost);
      }
      for (const echo of look.echoes) {
        if (echo.i <= newest) continue;
        newest = echo.i;
        fresh.push({ ...echo, heardAt: now - echo.ageMs });
        const spot = spotOf(echo);
        if (spot === null) continue;
        const cell = `${Math.round(spot.x / cellMm)} ${Math.round(spot.y / cellMm)}`;
        if (!spots.has(cell)) spots.set(cell, spot);
        if (spots.size > spotsMost) spots.delete(/** @type {string} */ (spots.keys().next().value));
      }
    },
    /** @param {number} now @returns {boolean} */
    busy(now) {
      fresh = fresh.filter((echo) => now - echo.heardAt < times.echoKeptMs);
      return fresh.length > 0;
    },
    place: () => at ?? last,
    kept: () => ({ spots: spots.size, steps: steps.length, fresh: fresh.length }),
    /** @param {CanvasRenderingContext2D} k @param {number} size @param {number} now @param {MapColours} colours @param {import("./drive-race.js").Track | null} [track] */
    paint(k, size, now, colours, track = null) {
      const middle = size / 2;
      const edge = middle - size * 0.01;
      const scale = edge / reachMm;
      const from = at ?? last;
      /** @param {{ x: number, y: number }} spot @returns {[number, number]} */
      const put = (spot) => {
        const seen = seenFrom(spot, from);
        return [middle + seen.x * scale, middle - seen.y * scale];
      };
      k.clearRect(0, 0, size, size);
      k.save();
      k.beginPath();
      k.arc(middle, middle, edge, 0, full);
      k.fillStyle = colours.back;
      k.fill();
      k.clip();

      k.strokeStyle = colours.line;
      k.lineWidth = Math.max(1, size / 200);
      for (const ring of ringsMm) {
        k.beginPath();
        k.arc(middle, middle, ring * scale, 0, full);
        k.stroke();
      }

      k.globalAlpha = 0.45;
      k.strokeStyle = colours.soft;
      k.lineWidth = Math.max(1.5, size / 110);
      k.lineJoin = "round";
      k.setLineDash([size / 60, size / 45]);
      k.beginPath();
      steps.forEach((step, index) => {
        const [x, y] = put(step);
        if (index === 0) k.moveTo(x, y);
        else k.lineTo(x, y);
      });
      if (steps.length > 0) k.lineTo(middle, middle);
      k.stroke();
      k.setLineDash([]);

      const dot = Math.max(2, size / 70);
      k.globalAlpha = 0.4;
      k.fillStyle = colours.soft;
      for (const spot of spots.values()) {
        const [x, y] = put(spot);
        if (x < 0 || y < 0 || x > size || y > size) continue;
        k.fillRect(x - dot / 2, y - dot / 2, dot, dot);
      }

      const facing = (from ?? nowhere).turn;
      const body = Math.max(size / 24, 60 * scale);
      /** @param {number} x @param {number} y @param {number} turn */
      const shape = (x, y, turn) => {
        k.save();
        k.translate(x, y);
        k.rotate((turn * Math.PI) / 180);
        k.beginPath();
        k.moveTo(0, -body * 1.25);
        k.lineTo(body * 0.85, body * 0.85);
        k.lineTo(0, body * 0.4);
        k.lineTo(-body * 0.85, body * 0.85);
        k.closePath();
        k.fill();
        k.restore();
      };
      if (track !== null) {
        k.lineCap = "round";
        k.strokeStyle = colours.ghost;
        k.globalAlpha = 0.5;
        k.lineWidth = Math.max(1.5, size / 90);
        k.beginPath();
        track.path.forEach(([, x, y], index) => k[index === 0 ? "moveTo" : "lineTo"](...put({ x, y })));
        k.stroke();
        for (const [line, dashes] of /** @type {[Place | null, number[]][]} */ ([[track.start, []], [track.finish, [size / 40, size / 40]]])) {
          if (line === null) continue;
          k.strokeStyle = colours.ink;
          const angle = (line.turn * Math.PI) / 180;
          k.globalAlpha = 1;
          k.lineCap = "butt";
          k.lineWidth = Math.max(3, size / 45);
          k.setLineDash(dashes);
          k.beginPath();
          k.moveTo(...put({ x: line.x - lineHalfMm * Math.cos(angle), y: line.y + lineHalfMm * Math.sin(angle) }));
          k.lineTo(...put({ x: line.x + lineHalfMm * Math.cos(angle), y: line.y - lineHalfMm * Math.sin(angle) }));
          k.stroke();
        }
        k.setLineDash([]);
        if (track.ring !== null) {
          const [x, y] = put(track.ring);
          k.strokeStyle = colours.ghost;
          k.globalAlpha = 0.9;
          k.lineWidth = Math.max(1.5, size / 120);
          k.setLineDash([size / 50, size / 60]);
          k.beginPath();
          k.arc(x, y, ringMm * scale, 0, full);
          k.stroke();
          k.setLineDash([]);
        }
      }

      k.strokeStyle = colours.accent;
      k.lineWidth = Math.max(2.5, size / 65);
      k.lineCap = "round";
      for (const echo of fresh) {
        const strength = strengthOf({ ageMs: now - echo.heardAt });
        if (echo.mm === null || strength <= 0) continue;
        const heard = echo.at ?? from ?? nowhere;
        const [x, y] = put(heard);
        const towards = ((heard.turn + echo.a - facing - 90) * Math.PI) / 180;
        const wide = (beamDegrees * Math.PI) / 180;
        k.globalAlpha = strength;
        k.beginPath();
        k.arc(x, y, echo.mm * scale, towards - wide, towards + wide);
        k.stroke();
      }

      if (track?.ghost) {
        k.fillStyle = colours.ghost;
        const [x, y] = put(track.ghost);
        const far = Math.hypot(x - middle, y - middle);
        const near = Math.min(1, (edge - body * 1.3) / Math.max(1, far));
        k.globalAlpha = near < 1 ? 0.45 : 0.7;
        shape(middle + (x - middle) * near, middle + (y - middle) * near, track.ghost.turn - facing);
      }
      k.globalAlpha = 1;
      k.fillStyle = colours.ink;
      shape(middle, middle, 0);
      k.restore();
    },
  };
}
