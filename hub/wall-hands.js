// @ts-check

import { stage, stageSpot } from "./wall-wand.js";

/**
 * @typedef {{ x: number, y: number }} Spot
 * @typedef {{ left: number, top: number, width: number, height: number }} Box
 * @typedef {{ cx: number, cy: number, rx: number, ry: number }} Ring
 * @typedef {{ seq: number, kind: "grab" | "stretch-end" | "rest" | "press" | "release" | "pause" | "resume" } | { seq: number, kind: "let-go", vx: number, vy: number } | { seq: number, kind: "stretch", zoom: number, turn: number, x: number, y: number } | { seq: number, kind: "spin", speed: number }} HandGesture
 * @typedef {{ seq: number, active: boolean, spot: Spot | null, gestures: HandGesture[], dropped: number }} HandsRead
 * @typedef {{ spot: Spot | null, active: boolean, fresh: HandGesture[], dropped: number }} HandsTaken
 * @typedef {"idle" | "pinching" | "holding-item" | "holding-page" | "spinning" | "stretching"} Mode
 * @typedef {"open" | "pinch" | "fist" | "hold" | "stretch"} Look
 * @typedef {{ zoom: number, x: number, y: number }} Zoom
 * @typedef {{ x: number, v: number }} Spring
 * @typedef {{ shown: boolean, reached: { kind: string, key: string, box: Box } | null, anchor: Spot | null, page: { id: string, box: Box } | null, zoomable: boolean, zoom: Zoom | null, ring: Ring | null, count: number, spin: number, privateNow: string[] }} Room
 * @typedef {{ opened: string | null, still: boolean, spinBusy: boolean }} Live
 * @typedef {{ kind: "open", key: string } | { kind: "close" } | { kind: "spin", spin: number } | { kind: "zoom", zoom: Zoom | null } | { kind: "miss" }} Effect
 * @typedef {{ key: string, x: number, y: number, scale: number, tilt: number, opacity: number }} ItemPose
 * @typedef {{ id: string, dx: number, dy: number, turn: number, opacity: number }} PagePose
 * @typedef {{ light: { x: number, y: number, spread: number }, item: ItemPose | null, page: PagePose | null }} Pose
 * @typedef {{ label: string, value: string, note: string, side: "left" | "right" | "top" | "bottom", tone: "" | "good" | "bad" }} HeldWords
 * @typedef {{ look: Look, held: HeldWords | null, wrap: Box | null }} HandsView
 * @typedef {{ tag: string, class: string, text?: string, style?: Record<string, string>, children?: HandsTree[] }} HandsTree
 * @typedef {{ key: string, near: number }} Near
 * @typedef {{ key: string, anchor: Spot, grab: Spot, x: number, y: number, vx: number, vy: number, tx: number, ty: number, scale: number, sv: number, opacity: number, phase: "held" | "back" | "opening" }} HeldItem
 * @typedef {{ id: string, box: Box, grab: Spot, dx: number, dy: number, vx: number, vy: number, tx: number, ty: number, turn: number, opacity: number, phase: "held" | "back" | "flying" }} HeldPage
 * @typedef {{ spin: number, speed: number, count: number, to: number | null, held: { angle: number, ring: Ring, goal: number } | null, sent: number }} Turning
 * @typedef {{ t: number, x: number, y: number }} Mark
 * @typedef {{ gap: number, spread: number, last: number | null, clock: number, path: Mark[] }} Glide
 * @typedef {{ left: number, right: number, up: number, down: number }} Reach
 * @typedef {{ zoom: number, x: number, y: number, vz: number, vx: number, vy: number, to: Zoom, base: number, sent: string }} Zooming
 */

export const handKinds = ["grab", "let-go", "stretch", "stretch-end", "spin", "rest", "press", "release", "pause", "resume"];
export const modes = ["idle", "pinching", "holding-item", "holding-page", "spinning", "stretching"];
export const pageSections = ["map", "switches", "security", "health", "code", "how", "brain", "timeline", "shared", "roadmap", "today", "phone", "network", "media", "weather", "built", "memory", "github", "pages", "sets", "wifi", "trainrun", "goodnight", "departures", "mum", "sky", "window", "remember", "room-page", "geo-page", "tmr-page", "rr-page", "rch-page", "tln-page", "house-page", "explorer-page", "devices-page", "playtime", "g9-pt", "football", "commute", "projects", "tn", "party", "claudepage", "notebook", "canvas", "calendar", "library", "wrapped", "mail", "growth", "dealwatch", "connections", "daymap", "diagnostics", "mission", "modes"];
export const throwMost = 8;
export const sentZoomLeast = 0.2;
export const sentZoomMost = 5;
export const turnMost = 2;
export const spinMost = 4;
export const seenMost = 40;
export const zoomMost = 3;
export const frameMostS = 0.05;
export const lightOmega = 26;
export const heldOmega = 13;
export const pageOmega = 11;
export const backOmega = 9;
export const turnOmega = 18;
export const slotOmega = 6;
export const zoomOmega = 9;
export const scaleOmega = 16;
export const liftScale = 1.14;
export const openScale = 1.3;
export const tiltPerSpeed = 0.011;
export const tiltMost = 9;
export const pageTiltPerSpeed = 0.004;
export const pageTiltMost = 5;
export const pullOpenPx = 120;
export const pullStartPx = 36;
export const pullSpeed = 260;
export const openFadeS = 0.24;
export const throwFriction = 2.4;
export const edgeMarginPx = 140;
export const flyLeastSpeed = 1100;
export const flyFadeS = 0.42;
export const flyTurn = 34;
export const spinFriction = 1.15;
export const spinSettleSpeed = 0.1;
export const ringReach = 0.2;
export const grabReach = 28;
export const nearReachPx = 150;
export const nearMost = 2;
export const nearSteps = 10;
export const restAfterMs = 3_500;
export const spreadLeast = 0.6;
export const spreadMost = 2.4;
export const restPx = 0.25;
export const restSpeed = 4;
export const glideGapMs = 33;
export const glidePauseMs = 250;
export const glideShare = 0.2;
export const glideClockShare = 0.3;
export const glideGaps = 1.1;
export const glideSpreads = 1;
export const glideMostMs = 300;
export const glideMarks = 6;
export const keepInPx = 8;
export const heldDotPx = 9;
export const heldWordsAbove = 36;
export const heldWordsBelow = 34;
export const heldWordsBeside = 42;
export const heldWordsRise = 24;
export const heldFrameX = 18;
export const heldFrameY = 12;
export const frameJumpMs = 200;
export const frameCreepMs = 0.05;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {value is number}
 */
function within(value, least, most) {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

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
 * @param {unknown} picture
 * @returns {boolean}
 */
export function handsOn(picture) {
  return isObject(picture) && picture.hands === true;
}

/**
 * @param {unknown} one
 * @returns {HandGesture | null}
 */
export function readHandGesture(one) {
  if (!isObject(one) || !Number.isSafeInteger(one.seq) || typeof one.kind !== "string") return null;
  const seq = /** @type {number} */ (one.seq);
  const kind = one.kind;
  if (kind === "grab" || kind === "stretch-end" || kind === "rest" || kind === "press" || kind === "release" || kind === "pause" || kind === "resume") return { seq, kind };
  if (kind === "let-go") return within(one.vx, -throwMost, throwMost) && within(one.vy, -throwMost, throwMost) ? { seq, kind, vx: one.vx, vy: one.vy } : null;
  if (kind === "stretch") return within(one.zoom, sentZoomLeast, sentZoomMost) && within(one.turn, -turnMost, turnMost) && within(one.x, -1, 1) && within(one.y, -1, 1) ? { seq, kind, zoom: one.zoom, turn: one.turn, x: one.x, y: one.y } : null;
  if (kind === "spin") return within(one.speed, -spinMost, spinMost) ? { seq, kind, speed: one.speed } : null;
  return null;
}

/**
 * @param {unknown} value
 * @returns {HandsRead | null}
 */
export function readHands(value) {
  if (!isObject(value) || !Number.isSafeInteger(value.seq) || typeof value.active !== "boolean" || !Array.isArray(value.gestures)) return null;
  const placed = within(value.x, -1, 1) && within(value.y, -1, 1);
  /** @type {HandGesture[]} */
  const gestures = [];
  let dropped = 0;
  for (const one of value.gestures) {
    const gesture = readHandGesture(one);
    if (gesture !== null) gestures.push(gesture);
    else if (isObject(one) && typeof one.kind === "string" && handKinds.includes(one.kind)) dropped++;
  }
  gestures.sort((a, b) => a.seq - b.seq);
  const active = value.active && placed;
  return { seq: /** @type {number} */ (value.seq), active, spot: active ? stageSpot(/** @type {number} */ (value.x), /** @type {number} */ (value.y)) : null, gestures, dropped };
}

export function createHandFeed() {
  let seq = -1;
  /** @type {string[]} */
  let seen = [];
  let first = true;
  return {
    /**
     * @param {unknown} value
     * @param {boolean} on
     * @returns {HandsTaken | null}
     */
    take(value, on) {
      if (!on) {
        first = true;
        seen = [];
        return null;
      }
      const read = readHands(value);
      if (read === null) return null;
      const before = seq;
      seq = read.seq;
      if (read.seq < before) seen = [];
      const known = new Set(seen);
      const id = (/** @type {HandGesture} */ one) => `${one.seq}:${one.kind}`;
      const fresh = first ? [] : read.gestures.filter((one) => !known.has(id(one)));
      seen = [...new Set([...seen, ...read.gestures.map(id)])].slice(-seenMost);
      first = false;
      return { spot: read.active && read.seq !== before ? read.spot : null, active: read.active, fresh, dropped: read.dropped };
    },
  };
}

/**
 * @param {Spring} spring
 * @param {number} target
 * @param {number} dt
 * @param {number} omega
 * @returns {Spring}
 */
export function springStep(spring, target, dt, omega) {
  if (!(dt > 0) || !(omega > 0) || !Number.isFinite(dt)) return { x: spring.x, v: spring.v };
  const away = spring.x - target;
  const pull = (spring.v + omega * away) * dt;
  const fade = Math.exp(-omega * dt);
  return { x: target + (away + pull) * fade, v: (spring.v - omega * pull) * fade };
}

/**
 * @param {number} x
 * @param {number} v
 * @param {number} target
 * @param {number} [px]
 * @param {number} [speed]
 * @returns {boolean}
 */
export function atRest(x, v, target, px = restPx, speed = restSpeed) {
  return Math.abs(x - target) <= px && Math.abs(v) <= speed;
}

/**
 * @param {Spot} point
 * @param {Box} box
 * @returns {number}
 */
export function gapTo(point, box) {
  const dx = Math.max(box.left - point.x, 0, point.x - (box.left + box.width));
  const dy = Math.max(box.top - point.y, 0, point.y - (box.top + box.height));
  return Math.hypot(dx, dy);
}

/**
 * @param {number} gap
 * @returns {number}
 */
export function nearness(gap) {
  if (!Number.isFinite(gap)) return 0;
  const t = clamp(1 - gap / nearReachPx, 0, 1);
  return Math.round(t * t * (3 - 2 * t) * 100) / 100;
}

/**
 * @param {Spot} point
 * @param {{ key: string, box: Box }[]} boxes
 * @returns {Near[]}
 */
export function nearOf(point, boxes) {
  return boxes
    .map((one) => ({ key: one.key, near: nearness(gapTo(point, one.box)) }))
    .filter((one) => one.near > 0)
    .sort((a, b) => b.near - a.near)
    .slice(0, nearMost);
}

/**
 * @param {number} near
 * @returns {string}
 */
export function nearShown(near) {
  return String(Math.round(clamp(near, 0, 1) * nearSteps) / nearSteps);
}

/**
 * @param {Spot[]} slots
 * @param {(Spot | null)[]} spots
 * @returns {number[] | null}
 */
export function slotOrder(slots, spots) {
  /** @type {Set<number>} */
  const taken = new Set();
  /** @type {number[]} */
  const order = [];
  for (const spot of spots) {
    const index = spot === null ? -1 : slots.findIndex((slot, i) => !taken.has(i) && slot.x === spot.x && slot.y === spot.y);
    if (index >= 0) taken.add(index);
    order.push(index);
  }
  return slots.length > 0 && taken.size === slots.length ? order : null;
}

/**
 * @param {string} side
 * @returns {string}
 */
export function sideClass(side) {
  return side === "top" ? "top-side" : side === "bottom" ? "bottom-side" : side;
}

/**
 * @param {string} text
 * @returns {Spot | null}
 */
export function spotOfTransform(text) {
  const found = /^translate\((-?\d+(?:\.\d+)?)px, (-?\d+(?:\.\d+)?)px\)$/.exec(text);
  return found === null ? null : { x: Number(found[1]), y: Number(found[2]) };
}

/**
 * @param {Spot} anchor
 * @param {Spot} at
 * @param {Spot} speed
 * @param {Spot} centre
 * @returns {"open" | "back"}
 */
export function pullOutcome(anchor, at, speed, centre) {
  const far = Math.hypot(centre.x - anchor.x, centre.y - anchor.y);
  if (!(far > 0)) return "back";
  const inX = (centre.x - anchor.x) / far;
  const inY = (centre.y - anchor.y) / far;
  const pulled = (at.x - anchor.x) * inX + (at.y - anchor.y) * inY;
  const pulling = speed.x * inX + speed.y * inY;
  if (pulled >= pullOpenPx) return "open";
  return pulled >= pullStartPx && pulling >= pullSpeed ? "open" : "back";
}

/**
 * @param {number} vx
 * @param {number} vy
 * @returns {Spot}
 */
export function throwSpeed(vx, vy) {
  return { x: (clamp(vx, -throwMost, throwMost) * stage.width) / 2, y: (clamp(vy, -throwMost, throwMost) * stage.height) / 2 };
}

/**
 * @param {Box} box
 * @param {Spot} moved
 * @param {Spot} speed
 * @returns {"away" | "back"}
 */
export function throwOutcome(box, moved, speed) {
  const x = box.left + box.width / 2 + moved.x;
  const y = box.top + box.height / 2 + moved.y;
  const marginX = Math.min(edgeMarginPx, stage.width / 4);
  const marginY = Math.min(edgeMarginPx, stage.height / 4);
  if (x < marginX || x > stage.width - marginX || y < marginY || y > stage.height - marginY) return "away";
  const landX = x + speed.x / throwFriction;
  const landY = y + speed.y / throwFriction;
  return landX < 0 || landX > stage.width || landY < 0 || landY > stage.height ? "away" : "back";
}

/**
 * @param {Box} box
 * @param {Spot} moved
 * @param {Spot} speed
 * @returns {Spot}
 */
export function flySpeed(box, moved, speed) {
  const fast = Math.hypot(speed.x, speed.y);
  if (fast >= flyLeastSpeed) return speed;
  if (fast > flyLeastSpeed / 8) return { x: (speed.x / fast) * flyLeastSpeed, y: (speed.y / fast) * flyLeastSpeed };
  const x = box.left + box.width / 2 + moved.x;
  const y = box.top + box.height / 2 + moved.y;
  const gaps = [
    { gap: x, x: -1, y: 0 },
    { gap: stage.width - x, x: 1, y: 0 },
    { gap: y, x: 0, y: -1 },
    { gap: stage.height - y, x: 0, y: 1 },
  ].sort((a, b) => a.gap - b.gap);
  return { x: gaps[0].x * flyLeastSpeed, y: gaps[0].y * flyLeastSpeed };
}

/**
 * @param {Spot} spot
 * @param {Ring} ring
 * @returns {boolean}
 */
export function onRingNear(spot, ring) {
  if (!(ring.rx > 0) || !(ring.ry > 0)) return false;
  return Math.abs(Math.hypot((spot.x - ring.cx) / ring.rx, (spot.y - ring.cy) / ring.ry) - 1) <= ringReach;
}

/**
 * @param {Spot} spot
 * @param {Ring} ring
 * @returns {number}
 */
export function ringAngleOf(spot, ring) {
  return Math.atan2((spot.y - ring.cy) / ring.ry, (spot.x - ring.cx) / ring.rx);
}

/**
 * @param {number} from
 * @param {number} to
 * @returns {number}
 */
export function turnBetween(from, to) {
  let step = to - from;
  while (step > Math.PI) step -= 2 * Math.PI;
  while (step <= -Math.PI) step += 2 * Math.PI;
  return step / (2 * Math.PI);
}

/**
 * @param {Spot} spot
 * @param {Spot} speed
 * @param {Ring} ring
 * @returns {number}
 */
export function ringSpeed(spot, speed, ring) {
  const x = (spot.x - ring.cx) / ring.rx;
  const y = (spot.y - ring.cy) / ring.ry;
  const reach = x * x + y * y;
  if (!(reach > 1e-6)) return 0;
  const turns = (x * (speed.y / ring.ry) - y * (speed.x / ring.rx)) / reach / (2 * Math.PI);
  return Number.isFinite(turns) ? clamp(turns, -spinMost, spinMost) : 0;
}

/**
 * @param {number} spin
 * @param {number} speed
 * @param {number} count
 * @returns {number}
 */
export function settleSlot(spin, speed, count) {
  if (!(count > 0) || !Number.isFinite(spin)) return spin;
  const way = Math.abs(speed) < 1e-6 ? 0 : Math.sign(speed);
  if (way === 0) return Math.round(spin * count) / count;
  let slot = way > 0 ? Math.ceil(spin * count - 1e-6) : Math.floor(spin * count + 1e-6);
  while (Math.abs(speed) > slotOmega * Math.abs(slot / count - spin) + 1e-9) slot += way;
  return slot / count;
}

/**
 * @param {{ spin: number, speed: number, to: number | null }} turning
 * @param {number} dt
 * @param {number} count
 * @returns {{ spin: number, speed: number, to: number | null, done: boolean }}
 */
export function spinStep(turning, dt, count) {
  if (!(count > 0)) return { spin: turning.spin, speed: 0, to: null, done: true };
  if (!(dt > 0)) return { spin: turning.spin, speed: turning.speed, to: turning.to, done: false };
  if (turning.to === null) {
    const fade = Math.exp(-spinFriction * dt);
    const spin = turning.spin + (turning.speed * (1 - fade)) / spinFriction;
    const speed = turning.speed * fade;
    return { spin, speed, to: Math.abs(speed) < spinSettleSpeed ? settleSlot(spin, speed, count) : null, done: false };
  }
  const next = springStep({ x: turning.spin, v: turning.speed }, turning.to, dt, slotOmega);
  if (atRest(next.x, next.v, turning.to, 0.0004, 0.004)) return { spin: turning.to, speed: 0, to: turning.to, done: true };
  return { spin: next.x, speed: next.v, to: turning.to, done: false };
}

/**
 * @param {number} speed
 * @param {number} more
 * @returns {number}
 */
export function flickedSpeed(speed, more) {
  return clamp(speed + more, -spinMost, spinMost);
}

/**
 * @param {number} base
 * @param {number} stretch
 * @returns {number}
 */
export function zoomTo(base, stretch) {
  return clamp(clamp(base, 1, zoomMost) * stretch, 1, zoomMost);
}

/**
 * @param {Mode} mode
 * @param {boolean} fist
 * @returns {Look}
 */
export function lookOf(mode, fist) {
  if (mode === "pinching") return "pinch";
  if (mode === "holding-item" || mode === "holding-page" || mode === "spinning") return "hold";
  if (mode === "stretching") return "stretch";
  return fist ? "fist" : "open";
}

/**
 * @param {HandsView} view
 * @returns {HandsTree[]}
 */
export function handsTree(view) {
  /** @type {HandsTree[]} */
  const out = [];
  if (view.wrap !== null) out.push({ tag: "div", class: "hd-wrap", style: { left: `${view.wrap.left}px`, top: `${view.wrap.top}px`, width: `${view.wrap.width}px`, height: `${view.wrap.height}px` } });
  out.push({ tag: "div", class: `hd-light hd-${view.look}`, children: [{ tag: "span", class: "hd-halo" }, { tag: "span", class: "hd-ring" }, { tag: "span", class: "hd-core" }] });
  if (view.held !== null) {
    out.push({
      tag: "div",
      class: `hd-held hd-side-${view.held.side}`,
      children: [
        { tag: "span", class: "hd-dot" },
        {
          tag: "div",
          class: "hd-words",
          children: [
            { tag: "span", class: "hd-label", text: view.held.label },
            { tag: "span", class: "hd-value", text: view.held.value },
            { tag: "span", class: `hd-note${view.held.tone === "" ? "" : ` hd-${view.held.tone}`}`, text: view.held.note },
          ],
        },
      ],
    });
  }
  return out;
}

/**
 * @returns {Glide}
 */
export function freshGlide() {
  return { gap: glideGapMs, spread: 0, last: null, clock: 0, path: [] };
}

/**
 * @param {{ gap: number, spread: number }} glide
 * @returns {number}
 */
export function glideDelay(glide) {
  return clamp(glideGaps * glide.gap + glideSpreads * glide.spread, 0, glideMostMs);
}

/**
 * @param {Glide} glide
 * @param {number} now
 * @returns {Spot | null}
 */
export function glideAt(glide, now) {
  const path = glide.path;
  if (path.length === 0) return null;
  if (!(now > path[0].t)) return { x: path[0].x, y: path[0].y };
  for (let i = 0; i + 1 < path.length; i++) {
    const from = path[i];
    const to = path[i + 1];
    if (now >= to.t) continue;
    const share = (now - from.t) / (to.t - from.t);
    return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
  }
  const end = path[path.length - 1];
  return { x: end.x, y: end.y };
}

/**
 * @param {Glide} glide
 * @param {number} now
 * @returns {boolean}
 */
export function gliding(glide, now) {
  return glide.path.length > 1 && now < glide.path[glide.path.length - 1].t;
}

/**
 * @param {Glide} glide
 * @param {Spot} spot
 * @param {number} now
 * @returns {Glide}
 */
export function glideAdd(glide, spot, now) {
  if (!Number.isFinite(now) || !Number.isFinite(spot.x) || !Number.isFinite(spot.y)) return glide;
  const since = glide.last === null ? Infinity : now - glide.last;
  const steady = since >= 0 && since <= glidePauseMs;
  const gap = steady ? glide.gap + (since - glide.gap) * glideShare : glide.gap;
  const spread = steady ? glide.spread + (Math.abs(since - gap) - glide.spread) * glideShare : glide.spread;
  const clock = steady ? Math.min(now, glide.clock + gap + (now - glide.clock - gap) * glideClockShare) : now;
  if (glide.path.length === 0) return { gap, spread, last: now, clock, path: [{ t: now, x: spot.x, y: spot.y }] };
  const here = glideAt(glide, now) ?? spot;
  const ahead = glide.path.filter((one) => one.t > now).slice(-glideMarks);
  const after = ahead.length > 0 ? ahead[ahead.length - 1].t : now;
  const due = Math.max(clock + glideDelay({ gap, spread }), after + 1, now + 1);
  return { gap, spread, last: now, clock, path: [{ t: now, x: here.x, y: here.y }, ...ahead, { t: due, x: spot.x, y: spot.y }] };
}

/**
 * @param {number | null} offset
 * @param {number} lag
 * @returns {number | null}
 */
export function frameOffset(offset, lag) {
  if (!Number.isFinite(lag)) return offset;
  if (offset === null || lag < offset || lag - offset > frameJumpMs) return lag;
  return Math.min(lag, offset + frameCreepMs);
}

/**
 * @param {"left" | "right" | "top" | "bottom"} side
 * @param {number} width
 * @param {number} height
 * @returns {Reach}
 */
export function heldReach(side, width, height) {
  const w = Number.isFinite(width) ? Math.max(0, width) : 0;
  const h = Number.isFinite(height) ? Math.max(0, height) : 0;
  const across = w / 2 + heldFrameX;
  if (side === "top") return { left: across, right: across, up: heldWordsAbove + h + heldFrameY, down: heldDotPx };
  if (side === "bottom") return { left: across, right: across, up: heldDotPx, down: heldWordsBelow + h + heldFrameY };
  const beside = heldWordsBeside + w + heldFrameX;
  const up = Math.max(heldDotPx, heldWordsRise + heldFrameY);
  const down = Math.max(heldDotPx, h - heldWordsRise + heldFrameY);
  return side === "right" ? { left: heldDotPx, right: beside, up, down } : { left: beside, right: heldDotPx, up, down };
}

/**
 * @param {Spot} spot
 * @param {number} scale
 * @param {Reach} reach
 * @returns {Spot}
 */
export function keepHeldIn(spot, scale, reach) {
  const size = Number.isFinite(scale) && scale > 0 ? scale : 1;
  /** @type {(at: number, before: number, after: number, room: number) => number} */
  const fit = (at, before, after, room) => {
    const least = keepInPx + before * size;
    const most = room - keepInPx - after * size;
    if (least > most) return (least + most) / 2;
    return clamp(at, least, most);
  };
  return { x: fit(spot.x, reach.left, reach.right, stage.width), y: fit(spot.y, reach.up, reach.down, stage.height) };
}

/**
 * @param {{ kind: string, key: string } | null} reached
 * @param {boolean} free
 * @param {string[]} privateNow
 * @returns {string | null}
 */
export function pickOf(reached, free, privateNow) {
  if (!free || reached === null || reached.kind !== "item" || privateNow.includes(reached.key)) return null;
  return reached.key;
}

export function createHands() {
  /** @type {Mode} */
  let mode = "idle";
  let fist = false;
  /** @type {number | null} */
  let last = null;
  let inputAt = -Infinity;
  /** @type {Spot} */
  let hand = { x: stage.width / 2, y: stage.height / 2 };
  const light = { x: hand.x, y: hand.y, vx: 0, vy: 0, tx: hand.x, ty: hand.y, placed: false, spread: 1, sv: 0, spreadTo: 1 };
  /** @type {HeldItem | null} */
  let item = null;
  /** @type {HeldPage | null} */
  let page = null;
  /** @type {Turning | null} */
  let turning = null;
  /** @type {Zooming | null} */
  let zooming = null;
  /** @type {Spot} */
  let middle = { x: stage.width / 2, y: stage.height / 2 };
  let glide = freshGlide();
  let calm = false;

  /**
   * @param {number} now
   * @returns {Spot}
   */
  const handAt = (now) => (calm ? hand : glideAt(glide, now) ?? hand);

  const settle = () => {
    if (item !== null && item.phase === "held") item.phase = "back";
    if (page !== null && page.phase === "held") {
      page.phase = "back";
      page.tx = 0;
      page.ty = 0;
    }
    if (turning !== null && turning.held !== null) {
      turning.held = null;
      turning.to = settleSlot(turning.spin, 0, turning.count);
      turning.speed = 0;
    }
    light.spreadTo = 1;
    fist = false;
    mode = "idle";
  };

  /**
   * @param {HandGesture & { kind: "let-go" }} gesture
   * @param {Effect[]} effects
   */
  const letGo = (gesture, effects) => {
    const speed = throwSpeed(gesture.vx, gesture.vy);
    if (mode === "holding-item" && item !== null && item.phase === "held") {
      if (pullOutcome(item.anchor, { x: item.x, y: item.y }, speed, middle) === "open") {
        item.phase = "opening";
        item.tx = middle.x;
        item.ty = middle.y;
        effects.push({ kind: "open", key: item.key });
      } else item.phase = "back";
    } else if (mode === "holding-page" && page !== null && page.phase === "held") {
      const moved = { x: page.dx, y: page.dy };
      if (throwOutcome(page.box, moved, speed) === "away") {
        const fly = flySpeed(page.box, moved, speed);
        page.phase = "flying";
        page.vx = fly.x;
        page.vy = fly.y;
      } else {
        page.phase = "back";
        page.tx = 0;
        page.ty = 0;
      }
    } else if (mode === "spinning" && turning !== null && turning.held !== null) {
      turning.speed = ringSpeed(hand, speed, turning.held.ring);
      turning.held = null;
      turning.to = Math.abs(turning.speed) < spinSettleSpeed ? settleSlot(turning.spin, turning.speed, turning.count) : null;
    }
    fist = false;
    if (mode !== "stretching" && mode !== "pinching") mode = "idle";
  };

  /**
   * @param {Room} room
   * @param {number} now
   * @returns {boolean}
   */
  const grab = (room, now) => {
    const at = handAt(now);
    if (mode === "stretching") return true;
    if (mode !== "idle" && mode !== "pinching") settle();
    mode = "idle";
    fist = true;
    if (!room.shown) return true;
    if (room.ring !== null) middle = { x: room.ring.cx, y: room.ring.cy };
    if (room.page !== null) {
      if (page !== null && page.phase === "flying") return true;
      if (gapTo(hand, room.page.box) > grabReach) return false;
      const kept = page !== null && page.id === room.page.id && page.phase === "back" ? page : null;
      page = { id: room.page.id, box: room.page.box, grab: { x: at.x - (kept?.dx ?? 0), y: at.y - (kept?.dy ?? 0) }, dx: kept?.dx ?? 0, dy: kept?.dy ?? 0, vx: kept?.vx ?? 0, vy: kept?.vy ?? 0, tx: kept?.dx ?? 0, ty: kept?.dy ?? 0, turn: 0, opacity: 1, phase: "held" };
      mode = "holding-page";
      return true;
    }
    const reached = room.reached;
    if (reached !== null && reached.kind === "item" && !room.privateNow.includes(reached.key)) {
      const anchor = room.anchor ?? { x: reached.box.left + reached.box.width / 2, y: reached.box.top + reached.box.height / 2 };
      const kept = item !== null && item.key === reached.key && item.phase === "back" ? item : null;
      const from = kept ?? { x: anchor.x, y: anchor.y, vx: 0, vy: 0, scale: 1, sv: 0 };
      item = { key: reached.key, anchor, grab: { x: at.x - (from.x - anchor.x), y: at.y - (from.y - anchor.y) }, x: from.x, y: from.y, vx: from.vx, vy: from.vy, tx: from.x, ty: from.y, scale: from.scale, sv: from.sv, opacity: 1, phase: "held" };
      mode = "holding-item";
      return true;
    }
    if (reached === null && room.ring !== null && room.count > 0 && onRingNear(hand, room.ring)) {
      const from = turning !== null ? turning.spin : room.spin;
      turning = { spin: from, speed: 0, count: room.count, to: null, held: { angle: ringAngleOf(at, room.ring), ring: room.ring, goal: from }, sent: from };
      mode = "spinning";
      return true;
    }
    return false;
  };

  return {
    /** @returns {Mode} */
    mode: () => mode,
    /** @returns {Look} */
    look: () => lookOf(mode, fist),
    /** @returns {string | null} */
    heldItem: () => (item !== null ? item.key : null),
    /** @returns {{ id: string, box: Box } | null} */
    heldPage: () => (page !== null ? { id: page.id, box: page.box } : null),
    /** @returns {boolean} */
    busy: () => mode !== "idle" || fist,
    /** @returns {number} */
    inputAt: () => inputAt,
    lose() {
      light.placed = false;
      glide = { ...freshGlide(), gap: glide.gap, spread: glide.spread };
    },
    /**
     * @param {Spot} spot
     * @param {number} now
     */
    aim(spot, now) {
      if (!Number.isFinite(spot.x) || !Number.isFinite(spot.y)) return;
      inputAt = now;
      hand = { x: spot.x, y: spot.y };
      glide = glideAdd(glide, hand, now);
      if (mode !== "stretching") {
        light.tx = hand.x;
        light.ty = hand.y;
      }
      if (!light.placed) {
        light.placed = true;
        light.x = light.tx;
        light.y = light.ty;
      }
    },
    /**
     * @param {HandGesture} gesture
     * @param {number} now
     * @param {Room} room
     * @returns {Effect[]}
     */
    act(gesture, now, room) {
      /** @type {Effect[]} */
      const effects = [];
      inputAt = now;
      if (gesture.kind === "press") {
        if (mode === "idle" && !fist) mode = "pinching";
      } else if (gesture.kind === "release") {
        if (mode === "pinching") mode = "idle";
      } else if (gesture.kind === "grab") {
        if (!grab(room, now)) effects.push({ kind: "miss" });
      }
      else if (gesture.kind === "let-go") letGo(gesture, effects);
      else if (gesture.kind === "rest") settle();
      else if (gesture.kind === "spin") {
        if (mode !== "idle" && mode !== "pinching") return effects;
        if (room.ring === null || !(room.count > 0) || room.page !== null) return effects;
        const from = turning !== null ? turning.spin : room.spin;
        turning = { spin: from, speed: flickedSpeed(turning !== null && turning.to === null ? turning.speed : 0, gesture.speed), count: room.count, to: null, held: null, sent: turning?.sent ?? from };
      } else if (gesture.kind === "stretch") {
        if (mode !== "stretching") {
          if (!room.zoomable) return effects;
          settle();
          const from = room.zoom ?? { zoom: 1, x: gesture.x, y: gesture.y };
          zooming = { zoom: from.zoom, x: from.x, y: from.y, vz: zooming?.vz ?? 0, vx: 0, vy: 0, to: from, base: from.zoom, sent: "" };
          mode = "stretching";
        }
        if (zooming === null) return effects;
        zooming.to = { zoom: zoomTo(zooming.base, gesture.zoom), x: gesture.x, y: gesture.y };
        const mid = stageSpot(gesture.x, gesture.y);
        light.tx = mid.x;
        light.ty = mid.y;
        if (!light.placed) {
          light.placed = true;
          light.x = mid.x;
          light.y = mid.y;
        }
        light.spreadTo = clamp(gesture.zoom, spreadLeast, spreadMost);
      } else if (gesture.kind === "stretch-end") {
        if (mode === "stretching") {
          mode = "idle";
          light.spreadTo = 1;
          light.tx = hand.x;
          light.ty = hand.y;
        }
      }
      return effects;
    },
    /**
     * @param {number} now
     * @param {Live} live
     * @returns {{ effects: Effect[], moving: boolean }}
     */
    frame(now, live) {
      /** @type {Effect[]} */
      const effects = [];
      const dt = last === null ? 0 : clamp((now - last) / 1000, 0, frameMostS);
      last = now;
      if (mode !== "idle" && now - inputAt > restAfterMs) settle();
      let moving = false;
      calm = live.still;
      const at = handAt(now);
      if (!calm && gliding(glide, now)) moving = true;
      if (mode !== "stretching" && light.placed) {
        light.tx = at.x;
        light.ty = at.y;
      }
      if (item !== null && item.phase === "held") {
        item.tx = item.anchor.x + at.x - item.grab.x;
        item.ty = item.anchor.y + at.y - item.grab.y;
      }
      if (page !== null && page.phase === "held") {
        page.tx = at.x - page.grab.x;
        page.ty = at.y - page.grab.y;
      }
      if (turning !== null && turning.held !== null) {
        const angle = ringAngleOf(at, turning.held.ring);
        turning.held.goal += turnBetween(turning.held.angle, angle);
        turning.held.angle = angle;
      }

      if (live.still) {
        light.x = light.tx;
        light.y = light.ty;
        light.vx = 0;
        light.vy = 0;
        light.spread = light.spreadTo;
        light.sv = 0;
      } else {
        const x = springStep({ x: light.x, v: light.vx }, light.tx, dt, lightOmega);
        const y = springStep({ x: light.y, v: light.vy }, light.ty, dt, lightOmega);
        const spread = springStep({ x: light.spread, v: light.sv }, light.spreadTo, dt, scaleOmega);
        Object.assign(light, { x: x.x, vx: x.v, y: y.x, vy: y.v, spread: spread.x, sv: spread.v });
        if (atRest(light.x, light.vx, light.tx) && atRest(light.y, light.vy, light.ty) && atRest(light.spread, light.sv, light.spreadTo, 0.004, 0.02)) Object.assign(light, { x: light.tx, y: light.ty, vx: 0, vy: 0, spread: light.spreadTo, sv: 0 });
        else moving = true;
      }

      if (item !== null && live.opened !== null && item.phase !== "opening") {
        item = null;
        if (mode === "holding-item") mode = "idle";
      }
      if (item !== null) {
        if (live.still) {
          if (item.phase === "held") Object.assign(item, { x: item.tx, y: item.ty, vx: 0, vy: 0, scale: liftScale, sv: 0 });
          else item = null;
        } else {
          const goal = item.phase === "back" ? item.anchor : { x: item.tx, y: item.ty };
          const omega = item.phase === "held" ? heldOmega : backOmega;
          const size = item.phase === "held" ? liftScale : item.phase === "opening" ? openScale : 1;
          const x = springStep({ x: item.x, v: item.vx }, goal.x, dt, omega);
          const y = springStep({ x: item.y, v: item.vy }, goal.y, dt, omega);
          const scale = springStep({ x: item.scale, v: item.sv }, size, dt, scaleOmega);
          Object.assign(item, { x: x.x, vx: x.v, y: y.x, vy: y.v, scale: scale.x, sv: scale.v });
          const rested = atRest(item.x, item.vx, goal.x) && atRest(item.y, item.vy, goal.y) && atRest(item.scale, item.sv, size, 0.004, 0.02);
          if (item.phase === "opening") {
            item.opacity = Math.max(0, item.opacity - dt / openFadeS);
            if (item.opacity <= 0) item = null;
            else moving = true;
          } else if (rested && item.phase === "back") item = null;
          else if (rested) Object.assign(item, { x: goal.x, y: goal.y, vx: 0, vy: 0, scale: size, sv: 0 });
          else moving = true;
        }
        if (item === null && mode === "holding-item") mode = "idle";
      }

      if (page !== null && live.opened !== page.id) {
        page = null;
        if (mode === "holding-page") mode = "idle";
      }
      if (page !== null) {
        if (page.phase === "flying") {
          if (live.still) page.opacity = 0;
          else {
            page.dx += page.vx * dt;
            page.dy += page.vy * dt;
            page.turn += Math.sign(page.vx || 1) * flyTurn * dt;
            page.opacity = Math.max(0, page.opacity - dt / flyFadeS);
          }
          if (page.opacity <= 0) {
            effects.push({ kind: "close" });
            page = null;
          } else moving = true;
        } else if (live.still) {
          if (page.phase === "held") Object.assign(page, { dx: page.tx, dy: page.ty, vx: 0, vy: 0, turn: 0 });
          else page = null;
        } else {
          const omega = page.phase === "held" ? pageOmega : backOmega;
          const x = springStep({ x: page.dx, v: page.vx }, page.tx, dt, omega);
          const y = springStep({ x: page.dy, v: page.vy }, page.ty, dt, omega);
          Object.assign(page, { dx: x.x, vx: x.v, dy: y.x, vy: y.v, turn: clamp(x.v * pageTiltPerSpeed, -pageTiltMost, pageTiltMost) });
          const rested = atRest(page.dx, page.vx, page.tx) && atRest(page.dy, page.vy, page.ty);
          if (rested && page.phase === "back") page = null;
          else if (rested) Object.assign(page, { dx: page.tx, dy: page.ty, vx: 0, vy: 0, turn: 0 });
          else moving = true;
        }
      }

      if (turning !== null && (live.spinBusy || live.opened !== null)) {
        turning = null;
        if (mode === "spinning") mode = "idle";
      }
      if (turning !== null) {
        if (turning.held !== null) {
          const next = live.still ? { x: turning.held.goal, v: 0 } : springStep({ x: turning.spin, v: turning.speed }, turning.held.goal, dt, turnOmega);
          turning.spin = next.x;
          turning.speed = next.v;
          if (atRest(turning.spin, turning.speed, turning.held.goal, 0.0004, 0.004)) Object.assign(turning, { spin: turning.held.goal, speed: 0 });
          else moving = true;
          if (Math.abs(turning.spin - turning.sent) > 1e-5) {
            turning.sent = turning.spin;
            effects.push({ kind: "spin", spin: turning.spin });
          }
        } else {
          const next = live.still ? { spin: turning.to ?? settleSlot(turning.spin + turning.speed / spinFriction, turning.speed, turning.count), speed: 0, to: turning.to, done: true } : spinStep(turning, dt, turning.count);
          Object.assign(turning, { spin: next.spin, speed: next.speed, to: next.to });
          if (Math.abs(turning.spin - turning.sent) > 1e-5 || next.done) effects.push({ kind: "spin", spin: turning.spin });
          turning.sent = turning.spin;
          if (next.done) turning = null;
          else moving = true;
        }
      }

      if (zooming !== null && live.opened === null) {
        zooming = null;
        if (mode === "stretching") mode = "idle";
      }
      if (zooming !== null) {
        const to = zooming.to;
        if (live.still) Object.assign(zooming, { zoom: to.zoom, x: to.x, y: to.y, vz: 0, vx: 0, vy: 0 });
        else {
          const z = springStep({ x: zooming.zoom, v: zooming.vz }, to.zoom, dt, zoomOmega);
          const x = springStep({ x: zooming.x, v: zooming.vx }, to.x, dt, zoomOmega);
          const y = springStep({ x: zooming.y, v: zooming.vy }, to.y, dt, zoomOmega);
          Object.assign(zooming, { zoom: z.x, vz: z.v, x: x.x, vx: x.v, y: y.x, vy: y.v });
        }
        const rested = atRest(zooming.zoom, zooming.vz, to.zoom, 0.002, 0.01) && atRest(zooming.x, zooming.vx, to.x, 0.002, 0.01) && atRest(zooming.y, zooming.vy, to.y, 0.002, 0.01);
        if (rested) Object.assign(zooming, { zoom: to.zoom, x: to.x, y: to.y, vz: 0, vx: 0, vy: 0 });
        const shown = { zoom: Math.round(clamp(zooming.zoom, 1, zoomMost) * 1000) / 1000, x: Math.round(zooming.x * 1000) / 1000, y: Math.round(zooming.y * 1000) / 1000 };
        const key = shown.zoom > 1.001 ? JSON.stringify(shown) : "none";
        if (key !== zooming.sent) {
          zooming.sent = key;
          effects.push({ kind: "zoom", zoom: key === "none" ? null : shown });
        }
        if (!rested) moving = true;
        else if (mode !== "stretching") zooming = null;
      }
      return { effects, moving };
    },
    /** @returns {Pose} */
    pose() {
      const tilt = item === null || item.phase === "opening" ? 0 : clamp(item.vx * tiltPerSpeed, -tiltMost, tiltMost);
      return {
        light: { x: light.x, y: light.y, spread: light.spread },
        item: item === null ? null : { key: item.key, x: item.x, y: item.y, scale: item.scale, tilt, opacity: item.opacity },
        page: page === null ? null : { id: page.id, dx: page.dx, dy: page.dy, turn: page.turn, opacity: page.opacity },
      };
    },
  };
}
