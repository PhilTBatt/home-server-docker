// @ts-check

/** @typedef {import("./drive-shared.js").Place} Place */
/** @typedef {import("./drive-menu.js").Menu} Menu */
/** @typedef {[number, number, number, number]} Step */
/**
 * @typedef {{
 *   v: 1, n: number, racing: boolean, lined: boolean, start: Place | null, finish: Place | null, rings: { x: number, y: number }[], next: number,
 *   lapMs: number | null, best: { ms: number, top: number, path: Step[] } | null,
 *   last: { i: number, kind: "first" | "best" | "slower" | "missed", ms: number, offMs: number } | null, laps: number,
 * }} Race
 * @typedef {{ start: Place | null, finish: Place | null, ring: { x: number, y: number } | null, path: Step[], ghost: Place | null }} Track
 */

export const lineHalfMm = 350;
export const ringMm = 300;
export const newsMs = 4000;
export const raceKeys = Object.freeze(["start", "finish", "again", "here", "stop"]);

/** @param {unknown} value @returns {Race | null} */
export function readRace(value) {
  if (typeof value !== "object" || value === null) return null;
  const race = /** @type {Record<string, any>} */ (value);
  return race.v === 1 && Number.isInteger(race.n) && typeof race.racing === "boolean" && Array.isArray(race.rings) && (race.best === null || Array.isArray(race.best?.path)) ? /** @type {Race} */ (value) : null;
}

/** @param {number} ms @returns {string} */
export function lapWords(ms) {
  const tenths = Math.round(ms / 100);
  if (tenths < 600) return `${(tenths / 10).toFixed(1)} s`;
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, "0")}`;
}

/** @param {number} from @param {number} to @param {number} share @returns {number} */
const turned = (from, to, share) => (from + share * (((to - from + 540) % 360) - 180) + 360) % 360;

/** @param {readonly Step[]} path @param {number} ms @returns {Place | null} */
export function ghostAt(path, ms) {
  if (path.length === 0) return null;
  let low = 0;
  let high = path.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (path[middle][0] <= ms) low = middle;
    else high = middle - 1;
  }
  const [t, x, y, turn] = path[low];
  const next = path[low + 1];
  if (next === undefined || ms <= t) return { x, y, turn };
  const share = (ms - t) / (next[0] - t);
  return { x: x + share * (next[1] - x), y: y + share * (next[2] - y), turn: turned(turn, next[3], share) };
}

/** @param {Race | null} race @param {number | null} lapMs @returns {Track | null} */
export function trackOf(race, lapMs) {
  if (race === null || !race.racing || !race.lined) return null;
  const path = race.best?.path ?? [];
  return { start: race.start, finish: race.finish, ring: lapMs === null ? null : (race.rings[race.next] ?? null), path, ghost: ghostAt(path, lapMs ?? 0) };
}

/** @param {Race["last"]} last @returns {string} */
export function newsWords(last) {
  if (last === null) return "";
  if (last.kind === "missed") return "Missed a ring, so that lap doesn't count";
  if (last.kind === "first") return `${lapWords(last.ms)}. Now race your ghost`;
  if (last.kind === "best") return `New best, ${lapWords(last.ms)}`;
  return last.offMs === 0 ? `${lapWords(last.ms)}, level with your best` : `${lapWords(last.ms)}, ${lapWords(Math.max(100, last.offMs))} off your best`;
}

/** @param {Race | null} race @param {number | null} lapMs @param {boolean} news @returns {string} */
export function raceWords(race, lapMs, news) {
  if (race === null || !race.racing) return "";
  if (news) return newsWords(race.last);
  if (!race.lined) return "Put it on the start line, then Menu, Race";
  const best = race.best === null ? "" : `, best ${lapWords(race.best.ms)}`;
  return lapMs === null ? `Cross the line to start${best}` : `Lap ${lapWords(lapMs)}${best}`;
}

/** @param {Race | null} race @param {boolean} [pretend] @returns {Menu} */
export function raceMenu(race, pretend = false) {
  const back = { label: "", rows: [{ key: "main", words: "Back" }] };
  const best = race?.best ?? null;
  const place = `${pretend ? "Drive" : "Put"} the robot where you want to start, facing the way you'll go. The line goes just in front of it`;
  if (race === null || (!race.racing && best === null)) return { title: "Race yourself", groups: [back, { label: place, rows: [{ key: "race:start", words: "Start line here" }] }] };
  const stop = race.racing ? [{ label: "", rows: [{ key: "race:stop", words: "Stop racing" }] }] : [];
  if (best === null) {
    const first = race.lined ? "Drive round and back over the line, and that's a lap. Or stop where you want to finish" : "The robot's been restarted, so put it where you want to start";
    return {
      title: "Race yourself",
      groups: [back, { label: first, rows: [...(race.lined ? [{ key: "race:finish", words: "Finish line here", off: race.lapMs === null }] : []), { key: "race:start", words: race.lined ? "Move the start line here" : "Start line here" }] }, ...stop],
    };
  }
  const says = `Your best is ${lapWords(best.ms)}, at ${best.top}% top speed`;
  const wander = race.racing && race.laps > 1 ? `It's done ${race.laps} laps since it was lined up, so the lines may have wandered. ` : "";
  const line = pretend ? "Leave drive mode and start again to line it up exactly, or drive it onto the start line, facing the same way" : "Put it on the start line, facing the same way as before";
  return {
    title: "Race yourself",
    groups: [
      back,
      ...(race.lined && !race.racing ? [{ label: says, rows: [{ key: "race:again", words: "Race your ghost" }] }] : []),
      { label: race.lined && !race.racing ? line : `${says}. ${wander}${line}`, rows: [{ key: "race:here", words: "It's on the start line" }] },
      { label: "Somewhere new. This best lap's kept until you finish one there", rows: [{ key: "race:start", words: "New start line here" }] },
      ...stop,
    ],
  };
}
