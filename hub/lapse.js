// @ts-check

export const lapseAhead = 4;
export const lapseFramesMost = 400;
export const lapseLowPowerMs = 1_000;
export const lapseWaitsMost = 20;
export const lapseFpsLeast = 8;
export const lapseFpsMost = 12;
const results = ["running", "finished", "failed", "stopped", "unknown"];

/**
 * @typedef {{ id: string, frames: number[], fps: number, name: string | null, result: string, endedClock: string | null }} Lapse
 * @typedef {{ src: string, onload: (() => void) | null, onerror: (() => void) | null }} Picture
 * @typedef {{ id: string, frames: readonly number[], everyMs: () => number, loop: boolean, makeImage: () => any, show: (picture: any, index: number) => void, later: (run: () => void, ms: number) => unknown, cancel: (timer: any) => void, ahead?: number, ended?: () => void }} FlipbookOptions
 * @typedef {{ play(): void, pause(): void, seek(index: number): void, stop(): void, playing(): boolean, at(): number, loading(): number[] }} Flipbook
 */

/**
 * @param {unknown} frames
 * @returns {frames is number[]}
 */
export function isLapseFrames(frames) {
  return Array.isArray(frames) && frames.length <= lapseFramesMost && frames.every((layer, index) => Number.isInteger(layer) && layer >= 0 && layer <= 999_999 && (index === 0 || layer > frames[index - 1]));
}

/**
 * @param {unknown} value
 * @returns {value is Lapse}
 */
export function isLapse(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(one).sort().join(",") !== "endedClock,fps,frames,id,name,result") return false;
  if (typeof one.id !== "string" || !/^[0-9a-f]{12}$/.test(one.id) || !isLapseFrames(one.frames) || one.frames.length < 2) return false;
  if (typeof one.fps !== "number" || !Number.isInteger(one.fps) || one.fps < lapseFpsLeast || one.fps > lapseFpsMost) return false;
  if (!(one.name === null || (typeof one.name === "string" && one.name !== "" && one.name.length <= 80))) return false;
  return typeof one.result === "string" && results.includes(one.result) && (one.endedClock === null || (typeof one.endedClock === "string" && /^\d{2}:\d{2}$/.test(one.endedClock)));
}

/**
 * @param {string} id
 * @param {number} layer
 * @returns {string}
 */
export function lapseFrameAddress(id, layer) {
  return `/api/printer/lapses/${id}/frames/${layer}`;
}

/**
 * @param {number} fps
 * @param {boolean} lowPower
 * @returns {number}
 */
export function lapseEveryMs(fps, lowPower) {
  return lowPower ? lapseLowPowerMs : Math.round(1000 / Math.min(lapseFpsMost, Math.max(lapseFpsLeast, fps)));
}

/**
 * @param {FlipbookOptions} options
 * @returns {Flipbook}
 */
export function createFlipbook(options) {
  const count = options.frames.length;
  const ahead = options.ahead ?? lapseAhead;
  /** @type {Map<number, { picture: any, state: "loading" | "ready" | "failed" }>} */
  const held = new Map();
  let index = 0;
  let playing = false;
  let stopped = false;
  let waits = 0;
  /** @type {unknown} */
  let timer = null;

  /** @param {number} at */
  function load(at) {
    const had = held.get(at);
    if (had !== undefined) return had;
    const picture = options.makeImage();
    /** @type {{ picture: any, state: "loading" | "ready" | "failed" }} */
    const entry = { picture, state: "loading" };
    picture.onload = () => {
      entry.state = "ready";
      if (!stopped && at === index) options.show(picture, at);
    };
    picture.onerror = () => {
      entry.state = "failed";
    };
    held.set(at, entry);
    picture.src = lapseFrameAddress(options.id, options.frames[at]);
    return entry;
  }

  function around() {
    const wanted = new Set([index]);
    for (let step = 1; step <= ahead; step++) {
      const at = index + step;
      if (at < count) wanted.add(at);
      else if (options.loop) wanted.add(at % count);
    }
    for (const at of [...held.keys()]) {
      if (wanted.has(at)) continue;
      const gone = held.get(at);
      if (gone !== undefined) Object.assign(gone.picture, { onload: null, onerror: null });
      held.delete(at);
    }
    for (const at of wanted) load(at);
  }

  function draw() {
    const entry = load(index);
    if (entry.state === "ready") options.show(entry.picture, index);
  }

  function wait() {
    if (timer !== null) options.cancel(timer);
    timer = options.later(step, options.everyMs());
  }

  function step() {
    timer = null;
    if (!playing || stopped || count === 0) return;
    let next = index + 1;
    if (next >= count) {
      if (!options.loop) {
        playing = false;
        options.ended?.();
        return;
      }
      next = 0;
    }
    const entry = load(next);
    if (entry.state === "loading" && waits < lapseWaitsMost) {
      waits += 1;
      return wait();
    }
    waits = 0;
    index = next;
    around();
    draw();
    wait();
  }

  if (count > 0) around();

  return {
    play() {
      if (stopped || playing || count < 2) return;
      playing = true;
      if (index >= count - 1 && !options.loop) {
        index = 0;
        around();
        draw();
      }
      wait();
    },
    pause() {
      playing = false;
      if (timer !== null) options.cancel(timer);
      timer = null;
    },
    seek(to) {
      if (stopped || count === 0 || !Number.isInteger(to)) return;
      index = Math.min(count - 1, Math.max(0, to));
      waits = 0;
      around();
      draw();
    },
    stop() {
      stopped = true;
      playing = false;
      if (timer !== null) options.cancel(timer);
      timer = null;
      for (const entry of held.values()) Object.assign(entry.picture, { onload: null, onerror: null });
      held.clear();
    },
    playing: () => playing,
    at: () => index,
    loading: () => [...held.keys()].sort((a, b) => a - b),
  };
}
