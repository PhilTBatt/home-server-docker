// @ts-check
import { passNunchuk } from "./nunchuk-pass.js";
import { createEased, radians } from "./wall-turned.js";

/** @typedef {{ yaw: number, pitch: number, zoom: number }} Turn */
/** @template Cam @typedef {{ read: () => Cam, write: (cam: Cam) => void, turned: (cam: Cam, by: Turn) => Cam }} View */

const degrees = 180 / Math.PI;
const round = Math.PI * 2;

/** @param {unknown} value @returns {value is Turn} */
export function isTurn(value) {
  const one = /** @type {Record<string, unknown> | null} */ (value);
  return typeof one === "object" && one !== null && ["yaw", "pitch", "zoom"].every((key) => typeof one[key] === "number" && Number.isFinite(one[key])) && Number(one.zoom) > 0;
}

/**
 * @template Cam
 * @param {View<Cam>} view
 * @param {{ frame: (run: (now: number) => void) => unknown, still: () => boolean }} parts
 */
export function createTurned(view, parts) {
  const fresh = radians(null);
  const eased = createEased(fresh);
  let want = fresh;
  let origin = fresh;
  let shown = fresh;
  /** @type {Cam | null} */
  let base = null;
  /** @type {Cam | null} */
  let mine = null;
  let going = false;
  let over = false;

  /** @param {number} now */
  const step = (now) => {
    if (over) return;
    const at = eased(want, now / 1000, parts.still());
    if (base === null || view.read() !== mine) {
      base = view.read();
      origin = shown;
    }
    shown = at;
    const yaw = at.yaw - origin.yaw;
    mine = view.turned(base, { yaw: (yaw - Math.round(yaw / round) * round) * degrees, pitch: (at.pitch - origin.pitch) * degrees, zoom: at.zoom / origin.zoom });
    view.write(mine);
    mine = view.read();
    going = at.yaw !== want.yaw || at.pitch !== want.pitch || at.zoom !== want.zoom;
    if (going) parts.frame(step);
  };

  return {
    end: () => void (over = true),
    /** @param {unknown} look */
    look(look) {
      if (!isTurn(look)) return;
      const next = radians(look);
      if (next.yaw === want.yaw && next.pitch === want.pitch && next.zoom === want.zoom) return;
      want = next;
      if (next.yaw === fresh.yaw && next.pitch === fresh.pitch && next.zoom === fresh.zoom) origin = fresh;
      if (going) return;
      going = true;
      parts.frame(step);
    },
  };
}

/** @type {ReturnType<typeof createTurned>[]} */
const up = [];
let passing = false;

/** @template Cam @param {View<Cam>} view @returns {() => void} */
export function nunchukTurns(view) {
  const turned = createTurned(view, { frame: (run) => window.requestAnimationFrame(run), still: () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true });
  up.push(turned);
  if (!passing) {
    passing = true;
    passNunchuk({
      at: () => "studio",
      looks: (look) => up.at(-1)?.look(look),
      moves: (moves) => (Array.isArray(moves) && moves.includes("back") ? window.history.back() : undefined),
    });
  }
  return () => {
    turned.end();
    up.splice(up.indexOf(turned), 1);
  };
}
