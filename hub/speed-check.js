// @ts-check

/**
 * @typedef {{ x: number, y: number }} Spot
 * @typedef {{ count: number, off: number, right: number, down: number }} Aim
 * @typedef {{ count: number, degrees: number, turn: number }} Swipes
 * @typedef {{ wide: number, tall: number, fps: number, longestMs: number, tapMs: number | null, pingMs: number | null, secure: boolean, pads: number | null, taps: Aim | null, swipes: Swipes | null }} PhoneSpeed
 * @typedef {{ page: string, openMs: number | null, fps: number, longestMs: number, drawMs: number }} PageSpeed
 * @typedef {{ wide: number, tall: number, fps: number, longestMs: number, step: number, secure: boolean, pads: number | null, pages: PageSpeed[], since: { minutes: number, stalls: number, worstMs: number, page: string | null } }} WallSpeed
 * @typedef {{ from: "phone" | "pad", count: number, startMs: number | null, toHubMs: number, hubMs: number, toWallMs: number, waitMs: number, wallMs: number, drawMs: number, totalMs: number, worstMs: number }} PressLegs
 * @typedef {{ at: string, end: string, phone: PhoneSpeed | null, presses: PressLegs[], walls: WallSpeed[] }} SpeedRun
 * @typedef {{ id: string, stage: "phone" | "pages" | "sending", screens: number, presses: { phone: number, pad: number }, answered: number, page: number, of: number }} SpeedNow
 * @typedef {{ running: SpeedNow | null, runs: SpeedRun[], titles: Record<string, string> }} SpeedView
 * @typedef {{ name: string, words: string }} SpeedRow
 */

export const mmInPixel = 25.4 / 160;
export const mostRuns = 20;
export const slowestShown = 3;
const oneWayMm = 0.5;
const ends = ["done", "no wall", "no answer", "taken over", "stopped"];

/** @param {unknown} value @returns {value is Record<string, any>} */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
/** @param {unknown} value @returns {value is number} */
const isNumber = (value) => typeof value === "number" && Number.isFinite(value);
/** @param {Record<string, any>} one @param {string[]} keys */
const numbers = (one, keys) => keys.every((key) => isNumber(one[key]));
/** @param {unknown} value */
const numberOrNull = (value) => value === null || isNumber(value);

/** @param {unknown} one */
function isPhone(one) {
  return isObject(one) && numbers(one, ["wide", "tall", "fps", "longestMs"]) && numberOrNull(one.tapMs) && numberOrNull(one.pingMs) && typeof one.secure === "boolean" && numberOrNull(one.pads) && (one.taps === null || (isObject(one.taps) && numbers(one.taps, ["count", "off", "right", "down"]))) && (one.swipes === null || (isObject(one.swipes) && numbers(one.swipes, ["count", "degrees", "turn"])));
}

/** @param {unknown} one */
function isWall(one) {
  if (!isObject(one) || !numbers(one, ["wide", "tall", "fps", "longestMs", "step"]) || typeof one.secure !== "boolean" || !numberOrNull(one.pads) || !Array.isArray(one.pages) || one.pages.length > 24) return false;
  const since = one.since;
  if (!isObject(since) || !numbers(since, ["minutes", "stalls", "worstMs"]) || (since.page !== null && typeof since.page !== "string")) return false;
  return one.pages.every((page) => isObject(page) && typeof page.page === "string" && numberOrNull(page.openMs) && numbers(page, ["fps", "longestMs", "drawMs"]));
}

/** @param {unknown} one */
function isRun(one) {
  if (!isObject(one) || typeof one.at !== "string" || Number.isNaN(Date.parse(one.at)) || !ends.includes(one.end) || (one.phone !== null && !isPhone(one.phone))) return false;
  if (!Array.isArray(one.walls) || one.walls.length > 3 || !one.walls.every(isWall) || !Array.isArray(one.presses) || one.presses.length > 2) return false;
  return one.presses.every((legs) => isObject(legs) && (legs.from === "phone" || legs.from === "pad") && numberOrNull(legs.startMs) && numbers(legs, ["count", "toHubMs", "hubMs", "toWallMs", "waitMs", "wallMs", "drawMs", "totalMs", "worstMs"]));
}

/** @param {unknown} one @returns {one is SpeedNow} */
export function isSpeedNow(one) {
  return isObject(one) && typeof one.id === "string" && /^[0-9a-f]{8}$/.test(one.id) && ["phone", "pages", "sending"].includes(one.stage) && numbers(one, ["screens", "answered", "page", "of"]) && isObject(one.presses) && numbers(one.presses, ["phone", "pad"]);
}

/** @param {unknown} reply @returns {SpeedView | null} */
export function speedFrom(reply) {
  if (!isObject(reply) || (reply.running !== null && !isSpeedNow(reply.running)) || !Array.isArray(reply.runs) || reply.runs.length > mostRuns || !reply.runs.every(isRun)) return null;
  const titles = isObject(reply.titles) && Object.values(reply.titles).every((title) => typeof title === "string" && title.length <= 60) ? reply.titles : {};
  return { running: reply.running, runs: reply.runs, titles };
}

/** @param {number[]} list @returns {number | null} */
export function middleOf(list) {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length === 0 ? null : sorted[Math.floor((sorted.length - 1) / 2)];
}

/** @param {number} value @returns {number} */
const tenth = (value) => Math.round(value * 10) / 10 + 0;

/** @param {Spot[]} misses @returns {Aim | null} */
export function aimOf(misses) {
  if (misses.length === 0) return null;
  const mean = (/** @type {(one: Spot) => number} */ of) => tenth(Math.max(-200, Math.min(200, (misses.reduce((sum, one) => sum + of(one), 0) / misses.length) * mmInPixel)));
  return { count: misses.length, off: mean((one) => Math.hypot(one.x, one.y)), right: mean((one) => one.x), down: mean((one) => one.y) };
}

/** @param {{ went: Spot, want: Spot }} swipe @returns {number} */
export function turnOf({ went, want }) {
  const turn = ((Math.atan2(went.y, went.x) - Math.atan2(want.y, want.x)) * 180) / Math.PI;
  return ((turn + 540) % 360) - 180;
}

/** @param {{ went: Spot, want: Spot }[]} swipes @returns {Swipes | null} */
export function swipesOf(swipes) {
  if (swipes.length === 0) return null;
  const turns = swipes.map(turnOf);
  const mean = (/** @type {number[]} */ list) => Math.round(list.reduce((sum, one) => sum + one, 0) / list.length) + 0;
  return { count: swipes.length, degrees: mean(turns.map(Math.abs)), turn: mean(turns) };
}

/** @param {number} ms @returns {string} */
export function msWords(ms) {
  return ms < 1_000 ? `${Math.round(ms)} ms` : `${(ms / 1_000).toFixed(1)} seconds`;
}

/** @param {Aim} aim @returns {string} */
export function aimWords(aim) {
  const ways = [aim.down >= oneWayMm ? "low" : aim.down <= -oneWayMm ? "high" : "", aim.right >= oneWayMm ? "to the right" : aim.right <= -oneWayMm ? "to the left" : ""].filter((way) => way !== "");
  return `About ${aim.off.toFixed(1)} mm from the middle${ways.length === 0 ? ", no one way more than another" : `, mostly ${ways.join(" and ")}`}.`;
}

/** @param {PressLegs} legs @returns {string} */
export function legsWords(legs) {
  const pad = legs.from === "pad";
  const parts = [...(legs.startMs === null ? [] : [pad ? `the server's pad service ${legs.startMs}` : `the phone ${legs.startMs}`]), ...(pad ? [] : [`to the hub ${legs.toHubMs}`]), `the hub ${legs.hubMs}`, `to the wall ${legs.toWallMs}`, `waiting while the wall draws ${legs.waitMs}`, `the wall's page ${legs.wallMs}`, `drawing it ${legs.drawMs}`];
  const worked = pad ? "“To the wall” is worked out: half the time there and back." : "The two trips are worked out: half the time there and back.";
  return `${msWords(legs.totalMs)} in the middle of ${legs.count}, ${msWords(legs.worstMs)} at worst. Of that middle one, in ms: ${parts.join(", ")}. ${worked}${pad ? " The controller's own wireless isn't in it." : ""}`;
}

/** @param {number | null} pads @param {boolean} secure @returns {string} */
export function padsWords(pads, secure) {
  if (pads !== null && pads > 0) return `sees ${pads === 1 ? "a controller" : `${pads} controllers`}`;
  const plain = secure ? "" : " (it isn't on the hub's https address, which some browsers need for that)";
  return pads === null ? `has no way to see a controller${plain}` : `shows no controller: one connected to it has to have a button pressed while the check runs${plain}`;
}

const steps = ["", " It's gone down to fewer grains by itself, to keep up.", " It's stopped drawing grains by itself, to keep up.", " It's gone down to still pictures by itself, to keep up."];

/** @param {SpeedRun} run @param {Record<string, string>} titles @returns {SpeedRow[]} */
export function runRows(run, titles) {
  const nameOf = (/** @type {string} */ id) => titles[id] ?? id;
  /** @type {SpeedRow[]} */
  const rows = [];
  if (run.phone !== null) {
    const { fps, longestMs, tapMs, pingMs, taps, swipes, pads, secure } = run.phone;
    rows.push({ name: "This phone", words: `${fps} frames a second, the longest wait ${msWords(longestMs)}.${tapMs === null ? "" : ` A tap shows here in ${msWords(tapMs)}.`}${pingMs === null ? "" : ` The hub answers it in ${msWords(pingMs)}.`}` });
    if (taps !== null) rows.push({ name: "Where your taps land", words: `${aimWords(taps)}${swipes === null ? "" : ` Your swipes were about ${swipes.degrees}° off the line.`}` });
    rows.push({ name: "Controllers, on this phone", words: `This browser ${padsWords(pads, secure)}.` });
  }
  for (const legs of run.presses) rows.push({ name: legs.from === "pad" ? "From your controller to the wall" : "From your phone to the wall", words: legsWords(legs) });
  run.walls.forEach((wall, i) => {
    const which = run.walls.length === 1 ? "The wall" : `The wall, screen ${i + 1}`;
    rows.push({ name: which, words: `${wall.fps} frames a second, the longest wait ${msWords(wall.longestMs)}, at ${wall.wide} by ${wall.tall}.${steps[wall.step] ?? ""}` });
    const slowest = [...wall.pages].sort((a, b) => (b.openMs ?? Infinity) - (a.openMs ?? Infinity)).slice(0, slowestShown);
    if (slowest.length > 0) rows.push({ name: "Slowest pages to open", words: `${slowest.map((page) => `${nameOf(page.page)} ${page.openMs === null ? "never came" : msWords(page.openMs)}`).join(", ")}.` });
    const { stalls, minutes, worstMs, page } = wall.since;
    rows.push({ name: "Stops since it was opened", words: stalls === 0 ? `None over a quarter of a second in ${minutes < 1 ? "the last minute" : minutes === 1 ? "a minute" : `${minutes} minutes`}.` : `${stalls} over a quarter of a second in ${Math.max(1, minutes)} ${minutes > 1 ? "minutes" : "minute"}, the longest ${msWords(worstMs)}${page === null ? "" : ` on ${nameOf(page)}`}.` });
    rows.push({ name: `Controllers, on ${run.walls.length === 1 ? "the wall's screen" : `screen ${i + 1}`}`, words: `Its browser ${padsWords(wall.pads, wall.secure)}.` });
  });
  return rows;
}

/** @param {SpeedRun} run @param {Record<string, string>} titles @returns {SpeedRow[]} */
export function pageRows(run, titles) {
  return (run.walls[0]?.pages ?? []).map((page) => ({ name: titles[page.page] ?? page.page, words: `${page.openMs === null ? "Never came" : `Opened in ${msWords(page.openMs)}`}, ${page.fps} frames a second, the longest wait ${msWords(page.longestMs)}` }));
}

/** @type {Record<string, string>} */
const endings = {
  "done": "",
  "no wall": "No screen had the wall open, so only this phone was checked.",
  "no answer": "The wall's screen went quiet before it sent its numbers.",
  "taken over": "Another page was opened part way, so not every page was checked.",
  "stopped": "It was stopped part way.",
};

/** @param {SpeedRun} run @returns {string} */
export function endWords(run) {
  return endings[run.end] ?? "";
}

const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** @param {SpeedRun} run @returns {string} */
export function whenWords(run) {
  return when.format(new Date(run.at)).replace(",", "");
}

/** @param {SpeedRun} run @returns {string} */
export function shortWords(run) {
  const press = run.presses[0];
  const said = [press === undefined ? "" : `${msWords(press.totalMs)} ${press.from === "pad" ? "controller" : "phone"} to wall`, run.walls[0] === undefined ? "" : `wall ${run.walls[0].fps} frames a second`, run.phone === null ? "" : `phone ${run.phone.fps}`, run.phone?.taps ? `taps ${run.phone.taps.off.toFixed(1)} mm off` : ""].filter((one) => one !== "");
  return said.length === 0 ? "Nothing was measured" : `${said[0].charAt(0).toUpperCase()}${said.join(", ").slice(1)}`;
}
