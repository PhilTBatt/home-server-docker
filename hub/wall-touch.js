// @ts-check

import { letterbox } from "./wall-fit.js";

/**
 * @typedef {{ x: number, y: number }} Spot
 * @typedef {{ cx: number, cy: number, rx: number, ry: number }} Ring
 * @typedef {{ ring: Ring | null, count: number, zoomable: boolean, look?: boolean }} Room
 * @typedef {{ kind: "tap" | "hold-start", x: number, y: number } | { kind: "hold-end" } | { kind: "twist", turns: number } | { kind: "swipe", way: "next" | "back" } | { kind: "pinch", zoom: number, x: number, y: number }} Touch
 * @typedef {{ path: string, body: Record<string, unknown> }} Sent
 * @typedef {"idle" | "press" | "ring" | "held" | "spin" | "slide" | "pinch" | "done"} Mode
 * @typedef {{ zoom: number, x: number, y: number }} Zoom
 * @typedef {{ page: string, zoom: number, x: number, y: number }} PageZoom
 * @typedef {{ kind: "tap" | "hold" | "spin" | "swipe" | "pinch", way: string }} Felt
 * @typedef {{ note: "" | "off" | "login" | "failed", felt: Felt | null, zoomable: boolean, hints: { word: string, does: string }[] }} TouchView
 */

export const stage = { width: 1280, height: 720 };
export const holdMs = 550;
export const tapMost = 24;
export const swipeLeast = 120;
export const swipeMostMs = 900;
export const ringNear = 0.12;
export const spinStepMost = 1 / 6;
export const gestureGapMs = 120;
export const feltMs = 1_400;
export const mostZoom = 3;
export const zoomPages = ["network", "server"];
export const queueMost = 12;

/**
 * @param {string} search
 * @returns {boolean}
 */
export function touchMode(search) {
  return new URLSearchParams(search).get("touch") === "1";
}

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function touchOn(picture) {
  return typeof picture === "object" && picture !== null && !Array.isArray(picture) && /** @type {{ touch?: unknown }} */ (picture).touch === true;
}

/**
 * @param {number} value
 * @param {number} low
 * @param {number} high
 * @returns {number}
 */
function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/**
 * @param {number} value
 * @param {number} places
 * @returns {number}
 */
function rounded(value, places) {
  const by = 10 ** places;
  const done = Math.round(value * by) / by;
  return done === 0 ? 0 : done;
}

/**
 * @param {number} clientX
 * @param {number} clientY
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @param {boolean} [held]
 * @returns {Spot | null}
 */
export function stagePoint(clientX, clientY, screenWidth, screenHeight, held = false) {
  const [[left, top], [right]] = letterbox(screenWidth, screenHeight, stage.width, stage.height);
  const scale = (right - left) / stage.width;
  if (!(scale > 0)) return null;
  const x = (clientX - left) / scale;
  const y = (clientY - top) / scale;
  if (held) return { x: clamp(x, 0, stage.width), y: clamp(y, 0, stage.height) };
  if (x < 0 || y < 0 || x > stage.width || y > stage.height) return null;
  return { x, y };
}

/**
 * @param {number} after
 * @returns {string}
 */
export function mirrorAddress(after) {
  return `/api/wall/wand?after=${after}`;
}

/**
 * @param {Spot} spot
 * @returns {Spot}
 */
export function wandUnit(spot) {
  return { x: rounded(clamp(spot.x / (stage.width / 2) - 1, -1, 1), 4), y: rounded(clamp(spot.y / (stage.height / 2) - 1, -1, 1), 4) };
}

/**
 * @param {Spot} spot
 * @param {Ring} ring
 * @returns {boolean}
 */
export function onRing(spot, ring) {
  const reach = Math.hypot((spot.x - ring.cx) / ring.rx, (spot.y - ring.cy) / ring.ry);
  return Math.abs(reach - 1) <= ringNear;
}

/**
 * @param {Spot} spot
 * @param {Ring} ring
 * @returns {number}
 */
export function ringAngle(spot, ring) {
  return Math.atan2((spot.y - ring.cy) / ring.ry, (spot.x - ring.cx) / ring.rx);
}

/**
 * @param {number} from
 * @param {number} to
 * @returns {number}
 */
export function angleStep(from, to) {
  let step = to - from;
  while (step > Math.PI) step -= 2 * Math.PI;
  while (step <= -Math.PI) step += 2 * Math.PI;
  return step;
}

/**
 * @param {Zoom | null} zoom
 * @returns {string}
 */
export function zoomTransform(zoom) {
  if (zoom === null || !(zoom.zoom > 1)) return "";
  const z = clamp(zoom.zoom, 1, mostZoom);
  const cx = ((clamp(zoom.x, -1, 1) + 1) / 2) * stage.width;
  const cy = ((clamp(zoom.y, -1, 1) + 1) / 2) * stage.height;
  return `translate(${rounded(cx * (1 - z), 1)}px, ${rounded(cy * (1 - z), 1)}px) scale(${rounded(z, 3)})`;
}

/**
 * @param {PageZoom | null} zoom
 * @param {string | null} open
 * @returns {PageZoom | null}
 */
export function zoomFor(zoom, open) {
  return zoom !== null && open === zoom.page && zoomPages.includes(open) ? zoom : null;
}

/**
 * @param {Spot} a
 * @param {Spot} b
 * @returns {number}
 */
function apart(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function createTouchReader() {
  /** @type {Map<number, Spot>} */
  const fingers = new Map();
  /** @type {Mode} */
  let mode = "idle";
  let start = { x: 0, y: 0 };
  let startAt = 0;
  let angle = 0;
  let carried = 0;
  /** @type {Zoom} */
  let zoom = { zoom: 1, x: 0, y: 0 };
  let pinch = { apart: 1, mid: { x: 0, y: 0 }, zoom: 1, focus: { x: 640, y: 360 } };

  const twoFingers = () => {
    const [a, b] = [...fingers.values()];
    return { a, b };
  };
  const focusOf = () => ({ x: ((zoom.x + 1) / 2) * stage.width, y: ((zoom.y + 1) / 2) * stage.height });

  return {
    /**
     * @param {number} id
     * @param {Spot} spot
     * @param {number} at
     * @param {Room} room
     * @returns {Touch[]}
     */
    down(id, spot, at, room) {
      fingers.set(id, spot);
      if (fingers.size === 1) {
        start = spot;
        startAt = at;
        carried = 0;
        mode = room.ring !== null && room.count > 1 && (!room.zoomable || room.look === true) && onRing(spot, room.ring) ? "ring" : "press";
        if (room.ring !== null) angle = ringAngle(spot, room.ring);
        return [];
      }
      /** @type {Touch[]} */
      const out = mode === "held" ? [{ kind: "hold-end" }] : [];
      if (fingers.size === 2 && room.zoomable) {
        const { a, b } = twoFingers();
        mode = "pinch";
        pinch = { apart: Math.max(1, apart(a, b)), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, zoom: zoom.zoom, focus: zoom.zoom > 1 ? focusOf() : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      } else mode = "done";
      return out;
    },
    /**
     * @param {number} id
     * @param {Spot} spot
     * @param {number} _at
     * @param {Room} room
     * @returns {Touch[]}
     */
    move(id, spot, _at, room) {
      if (!fingers.has(id)) return [];
      fingers.set(id, spot);
      if ((mode === "press" || mode === "ring") && apart(start, spot) > tapMost) mode = mode === "ring" && room.ring !== null ? "spin" : "slide";
      if (mode === "spin" && room.ring !== null && room.count > 1) {
        const now = ringAngle(spot, room.ring);
        carried += angleStep(angle, now) / (2 * Math.PI);
        angle = now;
        const step = Math.min(1 / room.count, spinStepMost);
        const steps = Math.trunc(carried / step);
        if (steps === 0) return [];
        carried -= steps * step;
        return [{ kind: "twist", turns: rounded(clamp(steps * step, -1, 1), 4) }];
      }
      if (mode === "pinch" && fingers.size >= 2) {
        const { a, b } = twoFingers();
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const z = clamp((pinch.zoom * apart(a, b)) / pinch.apart, 1, mostZoom);
        const focus = z > 1.01 ? { x: clamp(pinch.focus.x - (mid.x - pinch.mid.x) / (z - 1), 0, stage.width), y: clamp(pinch.focus.y - (mid.y - pinch.mid.y) / (z - 1), 0, stage.height) } : mid;
        const unit = wandUnit(focus);
        const next = { zoom: rounded(z, 3), x: unit.x, y: unit.y };
        if (next.zoom === zoom.zoom && next.x === zoom.x && next.y === zoom.y) return [];
        zoom = next;
        return [{ kind: "pinch", ...next }];
      }
      return [];
    },
    /**
     * @param {number} id
     * @param {Spot} spot
     * @param {number} at
     * @returns {Touch[]}
     */
    up(id, spot, at) {
      if (!fingers.has(id)) return [];
      fingers.delete(id);
      /** @type {Touch[]} */
      const out = [];
      if (fingers.size === 0) {
        if ((mode === "press" || mode === "ring") && at - startAt < holdMs) out.push({ kind: "tap", x: start.x, y: start.y });
        else if (mode === "held") out.push({ kind: "hold-end" });
        else if (mode === "slide") {
          const dx = spot.x - start.x;
          const dy = spot.y - start.y;
          if (Math.abs(dx) >= swipeLeast && Math.abs(dx) > 1.5 * Math.abs(dy) && at - startAt <= swipeMostMs) out.push({ kind: "swipe", way: dx < 0 ? "next" : "back" });
        }
        mode = "idle";
      } else if (mode !== "pinch") mode = "done";
      return out;
    },
    /**
     * @param {number} id
     * @returns {Touch[]}
     */
    cancel(id) {
      if (!fingers.has(id)) return [];
      fingers.delete(id);
      /** @type {Touch[]} */
      const out = mode === "held" ? [{ kind: "hold-end" }] : [];
      mode = fingers.size === 0 ? "idle" : "done";
      return out;
    },
    /**
     * @param {number} at
     * @returns {Touch[]}
     */
    held(at) {
      if ((mode !== "press" && mode !== "ring") || fingers.size !== 1 || at - startAt < holdMs) return [];
      mode = "held";
      return [{ kind: "hold-start", x: start.x, y: start.y }];
    },
    resetZoom() {
      zoom = { zoom: 1, x: 0, y: 0 };
    },
    /** @returns {Mode} */
    mode: () => mode,
  };
}

/**
 * @param {Touch} touch
 * @param {() => number} seq
 * @returns {Sent[]}
 */
export function requestsFor(touch, seq) {
  if (touch.kind === "tap" || touch.kind === "hold-start") {
    const unit = wandUnit(touch);
    return [
      { path: "/api/wand/move", body: { seq: seq(), x: unit.x, y: unit.y } },
      { path: "/api/wand/gesture", body: { seq: seq(), kind: touch.kind } },
    ];
  }
  if (touch.kind === "hold-end") return [{ path: "/api/wand/gesture", body: { seq: seq(), kind: "hold-end" } }];
  if (touch.kind === "twist") return [{ path: "/api/wand/gesture", body: { seq: seq(), kind: "twist", turns: touch.turns } }];
  if (touch.kind === "swipe") return [{ path: "/api/wand/gesture", body: { seq: seq(), kind: "swipe", way: touch.way } }];
  if (touch.kind === "pinch") return [{ path: "/api/wand/gesture", body: { seq: seq(), kind: "pinch", zoom: touch.zoom, x: touch.x, y: touch.y } }];
  return [];
}

/**
 * @param {Touch[]} queue
 * @param {Touch} touch
 * @returns {Touch[]}
 */
export function queued(queue, touch) {
  const last = queue.at(-1);
  if (last !== undefined && last.kind === "twist" && touch.kind === "twist") return [...queue.slice(0, -1), { kind: "twist", turns: rounded(clamp(last.turns + touch.turns, -1, 1), 4) }];
  if (last !== undefined && last.kind === "pinch" && touch.kind === "pinch") return [...queue.slice(0, -1), touch];
  return [...queue, touch].slice(-queueMost);
}

/**
 * @param {Touch} touch
 * @returns {Felt}
 */
export function feltOf(touch) {
  if (touch.kind === "tap") return { kind: "tap", way: "" };
  if (touch.kind === "hold-start" || touch.kind === "hold-end") return { kind: "hold", way: touch.kind === "hold-start" ? "on" : "off" };
  if (touch.kind === "twist") return { kind: "spin", way: touch.turns > 0 ? "round" : "back" };
  if (touch.kind === "swipe") return { kind: "swipe", way: touch.way };
  if (touch.kind === "pinch") return { kind: "pinch", way: String(Math.round(touch.zoom * 10) / 10) };
  return { kind: "tap", way: "" };
}

/**
 * @param {Felt} felt
 * @returns {string}
 */
export function feltWords(felt) {
  if (felt.kind === "tap") return "Tap: opening what's nearest";
  if (felt.kind === "hold") return felt.way === "on" ? "Holding: the wall shows which one" : "Let go";
  if (felt.kind === "spin") return felt.way === "round" ? "Spinning the orbit round" : "Spinning the orbit back";
  if (felt.kind === "swipe") return felt.way === "next" ? "Next page" : "Page before";
  return `Zoom ${felt.way}x`;
}

/**
 * @param {{ on: boolean, refused: boolean, failed: boolean, felt: Felt | null, zoomable: boolean, touched?: boolean, look?: boolean, turns?: boolean }} given
 * @returns {TouchView}
 */
export function touchView(given) {
  const note = given.refused ? "login" : !given.on ? "off" : given.failed ? "failed" : "";
  const hints = given.touched === true || note !== "" ? [] : [
    { word: "Tap", does: "open" },
    ...(given.look !== true ? [{ word: "Drag the orbit", does: "spin" }] : given.turns === true ? [{ word: "Drag round it", does: "turn" }] : []),
    { word: "Swipe", does: "next page" },
    ...(given.zoomable ? [{ word: "Pinch", does: "zoom" }] : []),
    { word: "Long-press", does: "point it out" },
  ];
  return { note, felt: note === "" ? given.felt : null, zoomable: given.zoomable, hints };
}

/** @param {string | null} open @returns {string} */
export function backWords(open) {
  return open === null ? "" : open === "drive" ? "Leave drive mode" : "Back";
}

/** @param {string} screen @returns {Sent} */
export function backPage(screen) {
  return { path: "/api/controls/do", body: { screen, press: null, back: true } };
}

/** @param {string} open @param {string} screen @returns {Sent} */
export function backRequest(open, screen) {
  return open === "drive" ? { path: "/api/drive/stop", body: {} } : backPage(screen);
}

/**
 * @param {TouchView["note"]} note
 * @returns {string}
 */
export function noteWords(note) {
  if (note === "login") return "Log in on the hub app first, then open Touch the wall again.";
  if (note === "off") return "Touch the wall is switched off: it comes with the wall, and a lockdown switches it off.";
  if (note === "failed") return "The hub didn't take that touch. Trying again with the next one.";
  return "";
}
