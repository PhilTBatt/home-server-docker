// @ts-check

import { springStep } from "./wall-hands.js";
import { isCityMap } from "./wall-city.js";
import { mapHost, stateWord } from "./wall-map.js";

/**
 * @typedef {import("./wall-map.js").ServerMap} ServerMap
 * @typedef {{ x: number, y: number, z: number }} Point
 * @typedef {{ x: number, y: number }} Spot
 * @typedef {{ id: string, group: string, state: string, host: boolean, home: Point, out: Point, size: number, colour: string }} Piece
 * @typedef {{ pieces: Piece[], links: { from: number, to: number, outside: boolean }[] }} Layout
 * @typedef {{ blend: number, yaw: number, lift: number, turnX: number, turnY: number, held: string | null, time: number }} Stance
 * @typedef {{ id: string, x: number, y: number, z: number, turnX: number, turnY: number, held: boolean }} Placed
 * @typedef {{ blend: number, target: number, yaw: number, lift: number, turnX: number, turnY: number, held: string | null, moving: boolean, shown: boolean }} ApartNow
 * @typedef {{ name: string, lines: string[], tone: string }} PieceWords
 * @typedef {{ left: number, top: number, side: "left" | "right" }} LabelSpot
 * @typedef {{ left: number, top: number, right: number, bottom: number }} Rect
 * @typedef {{ x: number, y: number, opacity: number }} NameSpot
 */

export const server3dOn = true;
export const serverPage = "server";
export const stageSize = { width: 1280, height: 720 };
export const cameraAway = 1150;
export const apartOn = 1.25;
export const apartOff = 1.08;
export const apartFull = 2.2;
export const apartLeast = 0.3;
export const lingerMs = 7_000;
export const letGoLingerMs = 1_600;
export const blendOmega = 5.5;
export const turnOmega = 12;
export const yawMost = 0.9;
export const turnPerPx = 0.011;
export const turnMost = 1.4;
export const liftForward = 230;
export const liftCentre = 0.35;
export const grabReachPx = 34;
export const driftPx = 7;
export const driftYaw = 0.05;
export const frameMostS = 0.05;
export const hostId = "this server";
export const groupDepth = { front: 250, network: 130, jarvis: 30, media: -70, watching: -170, outside: -330 };
export const groupSpread = { front: 1.05, network: 1.3, jarvis: 1.25, media: 1.25, watching: 1.3, outside: 1.15 };
export const groupShift = { front: [0, 10], network: [-50, 30], jarvis: [80, 0], media: [-90, -10], watching: [30, 40], outside: [0, -30] };
export const stateColours = { ok: "#5ee3b0", warn: "#f5d547", problem: "#ff7a5a", off: "#5b6678", unchecked: "#7f8da3" };
export const hostColour = "#f5d547";
export const pieceScale = 3.1;
export const keepIn = { left: 70, right: 1210, top: 84, bottom: 606 };
export const hostScale = 1.5;
export const nameFrom = 0.45;
export const nameFull = 0.85;
export const nameGapPx = 6;
export const nameTallPx = 18;
export const nameRoomPx = 4;
export const nameBlockSpread = 1.25;
export const nameRoom = { left: 8, right: 1272, top: 70, bottom: 644 };
export const labelWidePx = 250;
export const labelLinePx = 24;
export const labelTopPx = 40;
export const keepSceneMs = 300_000;
export const warmWaitMs = 800;
export const warmFrames = 12;
export const slowFrameMs = 24;

/**
 * @param {number} value
 * @param {number} least
 * @param {number} most
 * @returns {number}
 */
function clamp(value, least, most) {
  return Math.min(most, Math.max(least, value));
}

/**
 * @param {string} state
 * @returns {string}
 */
export function stateColour(state) {
  return /** @type {Record<string, string>} */ (stateColours)[state] ?? stateColours.unchecked;
}

/**
 * @param {ServerMap} map
 * @returns {Layout}
 */
export function serverLayout(map) {
  const depths = /** @type {Record<string, number>} */ (groupDepth);
  const spreads = /** @type {Record<string, number>} */ (groupSpread);
  const shifts = /** @type {Record<string, number[]>} */ (groupShift);
  const counts = new Map();
  /** @type {Piece[]} */
  const pieces = [{ id: hostId, group: "host", state: "ok", host: true, home: { x: mapHost.x - stageSize.width / 2, y: stageSize.height / 2 - mapHost.y, z: 0 }, out: { x: mapHost.x - stageSize.width / 2, y: stageSize.height / 2 - mapHost.y, z: 0 }, size: mapHost.size * hostScale, colour: hostColour }];
  for (const node of map.nodes) {
    const nth = counts.get(node.group) ?? 0;
    counts.set(node.group, nth + 1);
    const home = { x: node.x - stageSize.width / 2, y: stageSize.height / 2 - node.y, z: 0 };
    const spread = spreads[node.group] ?? 1.2;
    const shift = shifts[node.group] ?? [0, 0];
    const fromHost = { x: home.x - pieces[0].home.x, y: home.y - pieces[0].home.y };
    const z = (depths[node.group] ?? 0) + ((nth % 3) - 1) * 34;
    const seen = cameraAway / (cameraAway - z);
    const half = (clamp(node.size, 8, 24) * pieceScale * seen) / 2;
    const outX = clamp(pieces[0].home.x + fromHost.x * spread + shift[0], (keepIn.left + half - stageSize.width / 2) / seen, (keepIn.right - half - stageSize.width / 2) / seen);
    const outY = clamp(pieces[0].home.y + fromHost.y * spread - shift[1], (stageSize.height / 2 - keepIn.bottom + half) / seen, (stageSize.height / 2 - keepIn.top - half) / seen);
    pieces.push({
      id: node.id,
      group: node.group,
      state: node.state,
      host: false,
      home,
      out: { x: outX, y: outY, z },
      size: clamp(node.size, 8, 24) * pieceScale,
      colour: stateColour(node.state),
    });
  }
  const at = new Map(pieces.map((piece, index) => [piece.id, index]));
  /** @type {Layout["links"]} */
  const links = [];
  for (const link of map.links) {
    const from = at.get(link.from);
    const to = at.get(link.to);
    if (from !== undefined && to !== undefined && from !== to) links.push({ from, to, outside: link.outside });
  }
  for (const [index, piece] of pieces.entries()) if (!piece.host && piece.group === "front") links.push({ from: 0, to: index, outside: false });
  return { pieces, links };
}

/**
 * @param {number} t
 * @returns {number}
 */
export function smooth(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * @param {Layout} layout
 * @param {Stance} stance
 * @returns {Placed[]}
 */
export function placePieces(layout, stance) {
  const blend = clamp(stance.blend, 0, 1);
  const eased = smooth(blend);
  const yaw = (stance.yaw + Math.sin(stance.time * 0.23) * driftYaw) * eased;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return layout.pieces.map((piece, index) => {
    const held = stance.held === piece.id;
    const bob = Math.sin(stance.time * 0.7 + index * 1.7) * driftPx * eased;
    const x = piece.home.x + (piece.out.x - piece.home.x) * eased;
    const y = piece.home.y + (piece.out.y - piece.home.y) * eased + bob;
    const z = piece.home.z + (piece.out.z - piece.home.z) * eased;
    const turnedX = x * cos + z * sin;
    const turnedZ = -x * sin + z * cos;
    const lift = held ? clamp(stance.lift, 0, 1) : 0;
    return {
      id: piece.id,
      x: turnedX * (1 - lift * liftCentre),
      y: y * (1 - lift * liftCentre),
      z: turnedZ + lift * liftForward,
      turnX: held ? stance.turnX : eased * 0.22,
      turnY: held ? stance.turnY : eased * (0.5 + (index % 5) * 0.09) + yaw,
      held,
    };
  });
}

/**
 * @param {Point} point
 * @returns {{ x: number, y: number, scale: number }}
 */
export function project(point) {
  const scale = cameraAway / Math.max(1, cameraAway - point.z);
  return { x: stageSize.width / 2 + point.x * scale, y: stageSize.height / 2 - point.y * scale, scale };
}

/**
 * @param {Layout} layout
 * @param {Placed[]} placed
 * @param {Spot} spot
 * @returns {string | null}
 */
export function pieceAt(layout, placed, spot) {
  /** @type {string | null} */
  let best = null;
  let bestGap = Infinity;
  placed.forEach((one, index) => {
    const piece = layout.pieces[index];
    if (piece === undefined || piece.host) return;
    const seen = project(one);
    const gap = Math.hypot(spot.x - seen.x, spot.y - seen.y) - (piece.size * seen.scale) / 2;
    if (gap <= grabReachPx && gap < bestGap) {
      best = piece.id;
      bestGap = gap;
    }
  });
  return best;
}

/**
 * @param {number} mb
 * @returns {string}
 */
export function memoryWords(mb) {
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB of memory`;
  return `${Math.round(mb)} MB of memory`;
}

/**
 * @param {ServerMap} map
 * @param {string} id
 * @returns {PieceWords | null}
 */
export function pieceWords(map, id) {
  const node = map.nodes.find((one) => one.id === id);
  if (node === undefined) return null;
  const word = stateWord(node.state);
  const lines = [node.state === "ok" ? "running fine" : node.state === "unchecked" ? "not checked by the hub" : word];
  if (node.note !== "") lines.push(node.note);
  const use = isCityMap(map) ? map.city.use.find((one) => one.id === id) : undefined;
  if (use !== undefined && use.mb !== null) lines.push(memoryWords(use.mb));
  if (use !== undefined && use.cpu !== null) lines.push(`${Math.round(use.cpu)}% of the processor`);
  return { name: node.id, lines, tone: node.state };
}

/**
 * @param {Placed} placed
 * @param {number} size
 * @returns {LabelSpot}
 */
export function labelSpot(placed, size) {
  const seen = project(placed);
  const half = (size * seen.scale) / 2;
  const side = seen.x > stageSize.width * 0.62 ? "left" : "right";
  return { left: Math.round(side === "right" ? seen.x + half + 26 : seen.x - half - 26), top: Math.round(clamp(seen.y, 70, stageSize.height - 110)), side };
}

/**
 * @param {number} blend
 * @returns {number}
 */
export function nameShare(blend) {
  return smooth((blend - nameFrom) / (nameFull - nameFrom));
}

/**
 * @param {Layout} layout
 * @param {string} host
 * @returns {string[]}
 */
export function pieceNames(layout, host) {
  return layout.pieces.map((piece) => (piece.host ? host : piece.id));
}

/**
 * @param {Rect} a
 * @param {Rect} b
 * @returns {boolean}
 */
export function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * @param {LabelSpot} spot
 * @param {number} lines
 * @returns {Rect}
 */
export function labelRect(spot, lines) {
  const tall = labelTopPx + labelLinePx * Math.max(0, lines);
  const left = spot.side === "right" ? spot.left : spot.left - labelWidePx;
  return { left, right: left + labelWidePx, top: spot.top - tall / 2, bottom: spot.top + tall / 2 };
}

/**
 * @param {Layout} layout
 * @param {Placed[]} placed
 * @param {number[]} widths
 * @param {number} blend
 * @param {{ skip: string | null, first: string | null, avoid: Rect[] }} how
 * @returns {NameSpot[]}
 */
export function nameSpots(layout, placed, widths, blend, how) {
  const share = nameShare(blend);
  const seen = placed.map((one, index) => {
    const piece = layout.pieces[index];
    const at = project(one);
    const half = piece === undefined ? 0 : (piece.size * at.scale * nameBlockSpread) / 2;
    return { at, half, z: one.z, id: piece?.id ?? "" };
  });
  /** @type {NameSpot[]} */
  const out = seen.map((one, index) => ({ x: Math.round(one.at.x - (Number.isFinite(widths[index]) ? Math.max(0, widths[index]) : 0) / 2), y: Math.round(one.at.y + one.half + nameGapPx), opacity: 0 }));
  if (!(share > 0)) return out;
  const order = seen.map((_, index) => index).sort((a, b) => (seen[a].id === how.first ? -1 : seen[b].id === how.first ? 1 : seen[b].z - seen[a].z || a - b));
  /** @type {Rect[]} */
  const kept = [...how.avoid];
  /** @type {Rect[]} */
  const blocks = [];
  for (const index of order) {
    const one = seen[index];
    const block = { left: one.at.x - one.half, right: one.at.x + one.half, top: one.at.y - one.half, bottom: one.at.y + one.half };
    const wide = Number.isFinite(widths[index]) ? Math.max(0, widths[index]) : 0;
    const top = one.at.y + one.half + nameGapPx;
    const box = { left: one.at.x - wide / 2 - nameRoomPx, right: one.at.x + wide / 2 + nameRoomPx, top: top - nameRoomPx / 2, bottom: top + nameTallPx + nameRoomPx / 2 };
    const inside = box.left >= nameRoom.left && box.right <= nameRoom.right && box.top >= nameRoom.top && box.bottom <= nameRoom.bottom;
    if (one.id !== how.skip && layout.pieces[index] !== undefined && wide > 0 && inside && !kept.some((other) => overlaps(other, box)) && !blocks.some((other) => overlaps(other, box))) {
      kept.push(box);
      out[index] = { x: Math.round(one.at.x - wide / 2), y: Math.round(top), opacity: share };
    }
    blocks.push(block);
  }
  return out;
}

/**
 * @param {boolean} apart
 * @param {number} zoom
 * @returns {boolean}
 */
export function apartAfter(apart, zoom) {
  if (!Number.isFinite(zoom)) return apart;
  return apart ? zoom > apartOff : zoom >= apartOn;
}

/**
 * @param {number} zoom
 * @returns {number}
 */
export function blendFor(zoom) {
  return clamp((zoom - 1) / (apartFull - 1), apartLeast, 1);
}

export function createApart() {
  let apart = false;
  let stretching = false;
  let target = 0;
  let lingerUntil = Infinity;
  /** @type {string | null} */
  let held = null;
  /** @type {Spot | null} */
  let from = null;
  /** @type {number | null} */
  let last = null;
  const blend = { x: 0, v: 0 };
  const yaw = { x: 0, v: 0, to: 0 };
  const lift = { x: 0, v: 0 };
  const turnX = { x: 0, v: 0, to: 0 };
  const turnY = { x: 0, v: 0, to: 0 };
  /** @type {string | null} */
  let shownHeld = null;

  const close = () => {
    apart = false;
    stretching = false;
    target = 0;
    held = null;
    lingerUntil = Infinity;
    yaw.to = 0;
  };

  return {
    /** @returns {boolean} */
    apart: () => apart,
    /** @returns {string | null} */
    held: () => held,
    /**
     * @param {number} zoom
     * @param {number} turn
     */
    stretch(zoom, turn) {
      apart = apartAfter(apart, zoom);
      stretching = true;
      lingerUntil = Infinity;
      target = apart ? blendFor(zoom) : 0;
      yaw.to = apart && Number.isFinite(turn) ? clamp(turn * 2 * Math.PI, -yawMost, yawMost) : 0;
      if (!apart) held = null;
    },
    /**
     * @param {number} now
     */
    stretchEnd(now) {
      if (!stretching) return;
      stretching = false;
      if (apart && held === null) lingerUntil = now + lingerMs;
    },
    /**
     * @param {string | null} id
     * @param {Spot} spot
     * @returns {boolean}
     */
    grab(id, spot) {
      if (!apart) return false;
      stretching = false;
      held = id;
      from = { x: spot.x, y: spot.y };
      turnX.to = 0.25;
      turnY.to = 0.6;
      if (id !== null) lingerUntil = Infinity;
      return true;
    },
    /**
     * @param {Spot} spot
     */
    aim(spot) {
      if (held === null || from === null) return;
      turnY.to = clamp(0.6 + (spot.x - from.x) * turnPerPx, -Math.PI * 2, Math.PI * 2);
      turnX.to = clamp(0.25 + (spot.y - from.y) * turnPerPx, -turnMost, turnMost);
    },
    /**
     * @param {number} now
     * @returns {boolean}
     */
    letGo(now) {
      if (!apart) return false;
      held = null;
      lingerUntil = now + letGoLingerMs;
      return true;
    },
    rest() {
      close();
    },
    shut() {
      close();
      Object.assign(blend, { x: 0, v: 0 });
      Object.assign(lift, { x: 0, v: 0 });
      Object.assign(yaw, { x: 0, v: 0 });
      shownHeld = null;
    },
    /**
     * @param {number} now
     * @param {boolean} still
     * @returns {ApartNow}
     */
    step(now, still) {
      const dt = last === null ? 0 : clamp((now - last) / 1000, 0, frameMostS);
      last = now;
      if (apart && !stretching && held === null && now >= lingerUntil) close();
      if (held !== null) shownHeld = held;
      const lifted = held !== null ? 1 : 0;
      if (still) {
        Object.assign(blend, { x: target, v: 0 });
        Object.assign(yaw, { x: yaw.to, v: 0 });
        Object.assign(lift, { x: lifted, v: 0 });
        Object.assign(turnX, { x: turnX.to, v: 0 });
        Object.assign(turnY, { x: turnY.to, v: 0 });
      } else {
        Object.assign(blend, springStep(blend, target, dt, blendOmega));
        Object.assign(yaw, springStep(yaw, yaw.to, dt, blendOmega));
        Object.assign(lift, springStep(lift, lifted, dt, turnOmega));
        Object.assign(turnX, springStep(turnX, turnX.to, dt, turnOmega));
        Object.assign(turnY, springStep(turnY, turnY.to, dt, turnOmega));
      }
      const near = (/** @type {{ x: number, v: number }} */ one, /** @type {number} */ to) => Math.abs(one.x - to) < 0.0015 && Math.abs(one.v) < 0.01;
      if (near(blend, target)) Object.assign(blend, { x: target, v: 0 });
      if (near(lift, lifted)) Object.assign(lift, { x: lifted, v: 0 });
      if (lift.x === 0 && held === null) shownHeld = null;
      const settled = near(blend, target) && near(yaw, yaw.to) && near(lift, lifted) && (held === null || (near(turnX, turnX.to) && near(turnY, turnY.to)));
      const drifting = !still && blend.x > 0;
      return { blend: clamp(blend.x, 0, 1), target, yaw: yaw.x, lift: clamp(lift.x, 0, 1), turnX: turnX.x, turnY: turnY.x, held: shownHeld, moving: !settled || drifting, shown: blend.x > 0.002 || target > 0 };
    },
  };
}

/**
 * @param {boolean} lowPower
 * @param {number[]} gaps
 * @returns {boolean}
 */
export function smoothEdges(lowPower, gaps) {
  if (lowPower) return false;
  const sorted = gaps.filter((gap) => Number.isFinite(gap) && gap > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return true;
  return sorted[Math.floor((sorted.length - 1) / 2)] <= slowFrameMs;
}
