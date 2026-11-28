// @ts-check

export const barCount = 64;
export const barRadius = 138;

/**
 * @typedef {{ progressMs: number | null, durationMs: number | null, device: string | null, next: { title: string, by: string }[] }} WallMusic
 * @typedef {{ title: string, line: string, elapsed: string, total: string, fraction: number, next: { title: string, by: string }[] }} MusicView
 */

/** @type {{ angle: number, seconds: number, delay: number, tone: string }[]} */
export const bars = Array.from({ length: barCount }, (_, i) => ({ angle: (i * 360) / barCount, seconds: 0.6 + ((i * 37) % 9) / 10, delay: -((i * 13) % 15) / 10, tone: i % 3 === 0 ? "purple" : "warm" }));

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isMs(value) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 24 * 3_600_000);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isText(value, most) {
  return typeof value === "string" && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is WallMusic}
 */
export function isWallMusic(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const music = /** @type {Record<string, unknown>} */ (value);
  const next = music.next;
  return isMs(music.progressMs) && isMs(music.durationMs) && (music.device === null || isText(music.device, 40)) && Array.isArray(next) && next.length <= 3 && next.every((one) => typeof one === "object" && one !== null && isText(one.title, 120) && isText(one.by, 120));
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function clockOf(ms) {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/**
 * @param {{ music: WallMusic | null, playing: { title: string, by: string } | null, opened: boolean, middle: boolean, resting: boolean, morningOn: boolean, bedtime: boolean, lookingUp?: boolean }} state
 * @returns {boolean}
 */
export function musicShown(state) {
  return state.music !== null && state.playing !== null && !state.opened && !state.middle && !state.resting && !state.morningOn && !state.bedtime && state.lookingUp !== true;
}

/**
 * @param {{ title: string, by: string }} playing
 * @param {WallMusic} music
 * @param {number} sinceBuilt
 * @returns {MusicView}
 */
export function musicView(playing, music, sinceBuilt) {
  const duration = music.durationMs;
  const progress = music.progressMs === null ? null : Math.min(duration ?? Infinity, music.progressMs + Math.max(0, sinceBuilt));
  return {
    title: playing.title,
    line: music.device === null ? playing.by : `${playing.by} \u00b7 playing on ${music.device}`,
    elapsed: progress === null ? "" : clockOf(progress),
    total: duration === null ? "" : clockOf(duration),
    fraction: progress === null || duration === null || duration === 0 ? 0 : progress / duration,
    next: music.next,
  };
}
