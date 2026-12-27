// @ts-check
import { sticksOf } from "./pad-sticks.js";

/**
 * @typedef {import("./pad-sticks.js").PadSample} PadSample
 * @typedef {{ move: string, with?: string | number }} MoveRef
 * @typedef {{ press?: MoveRef, hold?: MoveRef }} ButtonSet
 * @typedef {Record<string, ButtonSet>} Buttons
 * @typedef {import("./wall-controls.js").StepDo} StepDo
 * @typedef {"up" | "down" | "left" | "right"} Way
 * @typedef {{
 *   buttons: () => Buttons,
 *   step: (what: StepDo, ago: number) => void,
 *   tab: (way: 1 | -1) => boolean,
 *   run: (ref: MoveRef, ago: number) => void,
 *   talk: { down: () => void, up: () => void, drop: () => void },
 *   nothing?: (button: string) => void,
 *   now: () => number,
 * }} HandParts
 */

export const holdMs = 400;
export const talkHoldMs = 250;
export const againFirstMs = 400;
export const againMs = 150;
export const pageAgainMs = 600;
export const pushedIn = 0.6;
export const letGo = 0.35;
export const triggerIn = 0.4;
export const triggerOut = 0.25;

/** @type {readonly string[]} */
export const standardButtons = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "view", "menu", "ls", "rs", "dpad-up", "dpad-down", "dpad-left", "dpad-right", "xbox", "share"];

/** @type {Record<string, StepDo>} */
export const screenDos = { "menu-up": "up", "menu-down": "down", "menu-left": "left", "menu-right": "right", pick: "choose", close: "back", "menu-close": "back", menu: "menu", "all-of-it": "all", "what-buttons-do": "buttons", "tell-me-more": "more" };
/** @type {Record<string, number>} */
const again = { "menu-up": againMs, "menu-down": againMs, "menu-left": againMs, "menu-right": againMs, "next-page": pageAgainMs, "previous-page": pageAgainMs, "next-tab": pageAgainMs, "previous-tab": pageAgainMs, louder: pageAgainMs, quieter: pageAgainMs };

/**
 * @param {import("./pad-sticks.js").Push} push
 * @param {Way | null} was
 * @returns {Way | null}
 */
export function wayOf(push, was) {
  const far = Math.hypot(push.x, push.y);
  if (far < (was === null ? pushedIn : letGo)) return null;
  const level = Math.abs(push.x), upright = Math.abs(push.y);
  if (was !== null && Math.abs(level - upright) < 0.2) return was;
  return level > upright ? (push.x > 0 ? "right" : "left") : push.y > 0 ? "down" : "up";
}

/**
 * @param {PadSample} pad
 * @param {{ down: ReadonlySet<string>, left: Way | null, right: Way | null }} was
 * @returns {{ down: Set<string>, left: Way | null, right: Way | null }}
 */
export function heldNow(pad, was) {
  const sticks = sticksOf(pad);
  /** @type {Set<string>} */
  const down = new Set();
  standardButtons.forEach((name, i) => {
    const button = pad.buttons[i];
    if (button === undefined) return;
    const trigger = name === "lt" || name === "rt";
    if (trigger ? button.value > (was.down.has(name) ? triggerOut : triggerIn) : button.pressed) down.add(name);
  });
  const left = wayOf(sticks.left, was.left);
  const right = wayOf(sticks.right, was.right);
  if (left !== null) down.add(`stick-${left}`);
  if (right !== null) down.add(`rstick-${right}`);
  return { down, left, right };
}

/** @param {PadSample} pad @returns {PadSample} */
export function whileDriven(pad) {
  const leaves = pad.buttons[1]?.pressed === true || pad.buttons[3]?.pressed === true;
  return { mapping: pad.mapping, axes: [0, 0, 0, 0], buttons: pad.buttons.map((button, i) => (i === 1 ? { pressed: leaves, value: Number(leaves) } : [0, 3, 6, 7].includes(i) ? { pressed: false, value: 0 } : button)) };
}

/** @param {{ driven: () => boolean, drop: () => void }} parts @returns {(pad: PadSample) => PadSample} */
export function createDriving({ driven, drop }) {
  let was = false;
  return (pad) => {
    const now = driven();
    if (was !== now) drop();
    was = now;
    return now ? whileDriven(pad) : pad;
  };
}

/** @param {ButtonSet} set @returns {boolean} */
function early(set) {
  return (set.press?.move === "close" || set.press?.move === "menu-close") && set.hold?.move === "home";
}

/** @param {HandParts} parts */
export function createPadHand(parts) {
  /** @type {ReturnType<typeof heldNow>} */
  let was = { down: new Set(), left: null, right: null };
  /** @type {Map<string, { set: ButtonSet, at: number, wait: MoveRef | null, held: boolean, next: number, talking: boolean }>} */
  const live = new Map();
  let settled = false;

  /** @param {MoveRef} ref @param {number} ago */
  const doIt = (ref, ago) => {
    const what = screenDos[ref.move];
    if (what !== undefined) return parts.step(what, ago);
    if ((ref.move === "next-tab" || ref.move === "previous-tab") && parts.tab(ref.move === "next-tab" ? 1 : -1)) return;
    parts.run(ref, ago);
  };

  /** @param {string} name @param {number} now */
  const pressed = (name, now) => {
    const set = parts.buttons()[name] ?? {};
    const one = { set, at: now, wait: /** @type {MoveRef | null} */ (null), held: false, next: Infinity, talking: false };
    live.set(name, one);
    if (set.press?.move === "talk" || (set.hold?.move === "talk" && set.press === undefined)) {
      one.talking = true;
      return parts.talk.down();
    }
    if (set.press === undefined && set.hold === undefined) return parts.nothing?.(name);
    if (set.press === undefined) return;
    if (set.hold !== undefined && !early(set)) {
      one.wait = set.press;
      return;
    }
    doIt(set.press, 0);
    if (set.hold === undefined && again[set.press.move] !== undefined) one.next = now + againFirstMs;
  };

  /** @param {string} name */
  const released = (name) => {
    const one = live.get(name);
    live.delete(name);
    if (one === undefined) return;
    if (one.talking) parts.talk.up();
    else if (one.wait !== null && !one.held) doIt(one.wait, 0);
  };

  const drop = () => {
    if ([...live.values()].some((one) => one.talking)) parts.talk.drop();
    live.clear();
    was = { down: new Set(), left: null, right: null };
    settled = false;
  };

  return {
    /** @param {PadSample | null} pad @returns {boolean} */
    see(pad) {
      if (pad === null) {
        drop();
        return false;
      }
      const now = parts.now();
      const next = heldNow(pad, was);
      if (!settled) {
        was = next;
        settled = true;
        return false;
      }
      let changed = false;
      for (const name of was.down) {
        if (next.down.has(name)) continue;
        changed = true;
        released(name);
      }
      for (const name of next.down) {
        if (was.down.has(name)) continue;
        changed = true;
        pressed(name, now);
      }
      was = next;
      for (const one of live.values()) {
        const hold = one.set.hold;
        if (!one.held && !one.talking && hold !== undefined && now - one.at >= (hold.move === "talk" ? talkHoldMs : holdMs)) {
          one.held = true;
          if (hold.move === "talk") {
            one.talking = true;
            parts.talk.down();
          } else doIt(hold, 0);
        } else if (now >= one.next && one.set.press !== undefined) {
          one.next = now + (again[one.set.press.move] ?? Infinity);
          doIt(one.set.press, 0);
        }
      }
      return changed;
    },
    drop,
  };
}

/**
 * @param {{ supported: boolean, pad: PadSample | null, before: boolean }} look
 * @returns {string | null}
 */
export function padSays(look) {
  if (!look.supported) return null;
  if (look.pad === null) return look.before ? "The controller's gone quiet. Press a button to wake it" : null;
  if (look.pad.mapping !== "standard") return "This browser can't tell this controller's buttons apart";
  return look.before ? "The controller's back" : "The controller works here while the wall's in front";
}
