// @ts-check
import { areaLeft, areaTall, areaTop, areaWide, createMazeDrawing } from "./maze-draw.js";
import { createPlay, isMazeView } from "./maze-play.js";

export const mazePage = "maze";
export const mazePath = "/api/wall/maze";
export const mazeLayerClass = "mz-layer";
export const againMs = 1_000;
export const fullMs = 5_000;
export const restEveryMs = 66;
export const calmEveryMs = 33;
export const sayTries = 3;
const mostScale = 1.5;
const calmScale = 0.7;
/** @type {Readonly<Record<string, [number, number]>>} */
const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

/** @typedef {{ fetch: (address: string) => Promise<{ status: number, body: unknown }>, calm: () => boolean, guest: () => boolean, watching: boolean, saved: () => void, busy: () => boolean, now?: () => number }} MazeParts */

/** @param {{ page: string } | null} up @returns {boolean} */
export function mazeUp(up) {
  return up !== null && up.page === mazePage;
}

/** @param {number} after @param {{ say?: string, keys?: boolean }} [more] @returns {string} */
export function mazeAddress(after, { say, keys = false } = {}) {
  return `${mazePath}?after=${after}${say === undefined ? "" : `&say=${say}`}${keys ? "&keys=1" : ""}`;
}

/** @param {MazeParts & { host: HTMLElement }} parts */
export function createMazeLayer(parts) {
  const now = parts.now ?? (() => performance.now());
  const canvas = document.createElement("canvas");
  canvas.className = "mz-canvas";
  Object.assign(canvas.style, { left: `${(areaLeft * 2) / 3}px`, top: `${(areaTop * 2) / 3}px`, width: `${(areaWide * 2) / 3}px`, height: `${(areaTall * 2) / 3}px` });
  parts.host.append(canvas);
  const context = canvas.getContext("2d");
  const drawing = createMazeDrawing((width, height) => Object.assign(document.createElement("canvas"), { width, height }));
  const play = createPlay({ now, home: (n, slot, ms) => void tell(`done:${n}:${slot}:${ms}`) });
  /** @type {Set<string>} */
  const down = new Set();
  let running = true;
  let hidden = false;
  let seq = -1;
  let n = 0;
  let keyed = false;
  let live = false;
  let pressed = false;
  let frame = 0;
  let drawnAt = -Infinity;
  let measuredAt = -Infinity;
  let scale = 1;
  let best = "";
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  /** @param {unknown} body */
  const take = (body) => {
    if (!isMazeView(body)) return false;
    if (body.seq < seq && body.seq > 1 && (body.round?.n ?? 0) === n) return true;
    seq = body.seq;
    n = body.round?.n ?? 0;
    keyed = body.holds.some((one) => one.keys);
    live = body.round !== null && body.won === null;
    play.take(body);
    const at = String(body.best);
    if (best !== "" && at !== best) parts.saved();
    best = at;
    return true;
  };

  const none = () => {
    seq = -1;
    n = 0;
    keyed = live = false;
    play.take({ seq: 0, round: null, holds: [], won: null, best: play.look().best });
  };

  /** @param {string} say @param {number} [left] */
  const tell = async (say, left = sayTries) => {
    if (parts.watching || !running) return;
    const got = await parts.fetch(mazeAddress(seq, { say })).catch(() => null);
    if (got !== null && got.status < 500) return void take(got.body);
    if (left > 1) setTimeout(() => void tell(say, left - 1), againMs);
  };

  const follow = async () => {
    if (!running) return;
    const keys = keyed && (down.size > 0 || pressed);
    pressed = false;
    const got = document.hidden ? null : await parts.fetch(mazeAddress(seq, { keys })).catch(() => null);
    if (!running || got?.status === 401) return;
    const good = got !== null && got.status === 200 && take(got.body);
    if (got !== null && got.status !== 200 && got.status < 500) none();
    timer = setTimeout(() => void follow(), good ? 8 : got?.status === 503 ? fullMs : againMs);
  };

  const sized = () => {
    const wide = canvas.getBoundingClientRect().width * (globalThis.devicePixelRatio || 1);
    scale = parts.calm() ? calmScale : Math.max(0.5, Math.min(mostScale, Math.round((wide / areaWide || 1) * 20) / 20));
    const [w, h] = [Math.round(areaWide * scale), Math.round(areaTall * scale)];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  };

  const loop = () => {
    if (!running) return;
    frame = requestAnimationFrame(loop);
    const at = now();
    const moving = play.step(hidden || parts.busy());
    if (hidden) return;
    const calm = parts.calm();
    if (at - drawnAt < (moving ? (calm ? calmEveryMs - 4 : 0) : calm ? 250 : restEveryMs)) return;
    if (at - measuredAt >= 1_000) {
      measuredAt = at;
      sized();
    }
    drawnAt = at;
    if (context !== null) drawing.draw(context, play.look(), { scale, t: at / 1_000, calm, guest: parts.guest() });
  };

  const steer = () => {
    let x = 0, y = 0;
    for (const key of down) {
      x += arrows[key][0];
      y += arrows[key][1];
    }
    play.keys({ x, y });
  };

  return {
    start() {
      void follow();
      frame = requestAnimationFrame(loop);
    },
    stop() {
      running = false;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      canvas.width = 0;
      canvas.remove();
    },
    /** @param {boolean} on */
    hide(on) {
      if (hidden === on) return;
      hidden = on;
      play.step(true);
      down.clear();
      steer();
    },
    letGo() {
      down.clear();
      steer();
    },
    /** @param {{ key: string, type: string, repeat?: boolean, ctrlKey?: boolean, altKey?: boolean, metaKey?: boolean }} event @returns {boolean} */
    key(event) {
      const up = event.type === "keyup";
      if (up && down.delete(event.key)) return steer(), true;
      if (up || hidden || parts.watching || event.ctrlKey || event.altKey || event.metaKey || parts.busy()) return false;
      if (event.key === " ") {
        if (event.repeat !== true) void tell(`start:${n}`);
        return true;
      }
      if (!keyed || !live || arrows[event.key] === undefined) return false;
      down.add(event.key);
      pressed = true;
      steer();
      return true;
    },
    look: play.look,
  };
}

/** @type {{ layer: HTMLElement, maze: ReturnType<typeof createMazeLayer> } | null} */
let shown = null;

/** @param {HTMLElement} box @param {boolean} on @param {MazeParts} parts @param {boolean} [open] */
export function showMaze(box, on, parts, open = false) {
  if (shown !== null && (on || open)) {
    shown.layer.hidden = !on;
    shown.maze.hide(!on);
    return;
  }
  if (on === (shown !== null)) return;
  if (shown !== null) {
    shown.maze.stop();
    shown.layer.remove();
    shown = null;
    return;
  }
  const layer = document.createElement("div");
  layer.className = mazeLayerClass;
  box.querySelector("canvas")?.after(layer);
  shown = { layer, maze: createMazeLayer({ ...parts, host: layer }) };
  shown.maze.start();
}

/** @param {KeyboardEvent} event @returns {boolean} */
export function mazeKey(event) {
  if (shown === null || shown.maze.key(event) !== true) return false;
  event.preventDefault();
  return true;
}

export function mazeLetGo() {
  shown?.maze.letGo();
}
