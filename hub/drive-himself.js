// @ts-check

/** @typedef {import("./drive-shared.js").Look} Look */
/** @typedef {import("./drive-view.js").Words} Words */
/** @typedef {(typeof goals)[number]} Goal */
/** @typedef {(typeof ways)[number]} Way */
/** @typedef {(typeof muches)[number]} Much */
/** @typedef {(typeof phases)[number]} Phase */
/** @typedef {(typeof endWhys)[number]} EndWhy */
/** @typedef {{ way: Way, much: Much, does: string, say: string, saw: string }} Plan */
/** @typedef {{ pictures: number, moves: number, seconds: number }} Left */
/** @typedef {{ why: EndWhy, say: string, agoMs: number }} Ended */
/**
 * @typedef {{
 *   v: 1, n: number, on: boolean, go: string | null, goal: Goal | null, asked: string | null, phase: Phase | null, plan: Plan | null, picture: number | null,
 *   left: Left, day: { used: number, most: number }, cost: { eachUsd: number, goUsd: number, dayUsd: number }, ended: Ended | null,
 * }} HimselfTold
 * @typedef {{ title: string, big: string, say: string, saw: string, asked: string, left: string, day: string, how: string }} Card
 */

export const goals = Object.freeze(/** @type {const} */ (["look", "find", "back", "forward"]));
export const ways = Object.freeze(/** @type {const} */ (["forward", "back", "left", "right", "stay"]));
export const muches = Object.freeze(/** @type {const} */ (["little", "some"]));
export const phases = Object.freeze(/** @type {const} */ (["looking", "thinking", "saying", "moving"]));
export const endWhys = Object.freeze(/** @type {const} */ (["found", "done", "not-sure", "asked", "taken", "stopped", "guests", "locked", "bedtime", "moves", "pictures", "day", "time", "same", "no-robot", "no-picture", "slow", "tipped", "low", "close", "lost", "failed", "busy"]));
export const lettersMost = Object.freeze({ asked: 80, does: 60, say: 120, saw: 120, ended: 160 });
export const endedMs = 20_000;
export const penceADollar = 75;
export const drivingTitle = "Jarvis is driving";
export const lostTitle = "Jarvis was driving";
export const lostSays = "This screen can't tell what he's doing until the hub's back";
export const wallHow = "Say stop, or pick up a controller";
export const stopMissed = "That didn't get through. Press it again, or switch the robot off";
const quietEnds = new Set(/** @type {EndWhy[]} */ (["guests", "locked"]));
const finishedEnds = new Set(/** @type {EndWhy[]} */ (["found", "done"]));

/** @param {unknown} value @param {string} names @returns {Record<string, any> | null} */
function shaped(value, names) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return Object.keys(value).sort().join(",") === names ? value : null;
}

/** @param {unknown} value */
const isCount = (value) => Number.isInteger(value) && Number(value) >= 0;
/** @param {unknown} value */
const isAmount = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
/** @param {unknown} value */
const isWords = (value) => typeof value === "string";
/** @param {readonly unknown[]} list @param {unknown} value */
const isOne = (list, value) => list.includes(value);

/** @param {unknown} value */
function isPlan(value) {
  const plan = shaped(value, "does,much,saw,say,way");
  return plan !== null && isOne(ways, plan.way) && isOne(muches, plan.much) && isWords(plan.does) && isWords(plan.say) && isWords(plan.saw);
}

/** @param {unknown} value */
function isEnded(value) {
  const ended = shaped(value, "agoMs,say,why");
  return ended !== null && isOne(endWhys, ended.why) && isWords(ended.say) && isAmount(ended.agoMs);
}

/** @param {unknown} value @returns {HimselfTold | null} */
export function readTold(value) {
  const told = shaped(value, "asked,cost,day,ended,go,goal,left,n,on,phase,picture,plan,v");
  if (told === null || told.v !== 1 || !Number.isInteger(told.n) || typeof told.on !== "boolean") return null;
  if ((told.go !== null && !/^[0-9a-f]{8}$/.test(String(told.go))) || (told.goal !== null && !isOne(goals, told.goal)) || (told.asked !== null && !isWords(told.asked))) return null;
  if ((told.phase !== null && !isOne(phases, told.phase)) || (told.plan !== null && !isPlan(told.plan)) || (told.picture !== null && !isCount(told.picture)) || (told.ended !== null && !isEnded(told.ended))) return null;
  const left = shaped(told.left, "moves,pictures,seconds");
  const day = shaped(told.day, "most,used");
  const cost = shaped(told.cost, "dayUsd,eachUsd,goUsd");
  if (left === null || day === null || cost === null) return null;
  if (![left.pictures, left.moves, day.used, day.most].every(isCount) || ![left.seconds, cost.eachUsd, cost.goUsd, cost.dayUsd].every(isAmount)) return null;
  return /** @type {HimselfTold} */ (value);
}

/** @param {string} words @param {number} most @returns {string} */
export function cut(words, most) {
  const line = words.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, " ").trim();
  const letters = [...line];
  return letters.length <= most ? line : `${letters.slice(0, most - 1).join("").trimEnd()}…`;
}

/** @param {number} count @param {string} one @returns {string} */
const some = (count, one) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** @param {number} seconds @returns {string} */
export function clockWords(seconds) {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** @param {number} usd @returns {string} */
export function penceWords(usd) {
  const pence = usd * penceADollar;
  if (pence <= 0) return "nothing spent";
  if (Math.round(pence) < 1) return "under 1p";
  return pence < 100 ? `about ${Math.round(pence)}p` : `about £${(pence / 100).toFixed(2)}`;
}

/** @param {HimselfTold} told @returns {string} */
function bigOf({ phase, plan }) {
  if (phase === "looking" || phase === null) return "Looking";
  if (phase === "thinking" || plan === null) return "Thinking";
  return `${phase === "saying" ? "Next" : "Now"}: ${cut(plan.does, lettersMost.does)}`;
}

/**
 * @param {{ told: HimselfTold | null, lost?: boolean, sinceMs?: number, wall?: boolean }} now
 * @returns {Card}
 */
export function cardOf({ told, lost = false, sinceMs = 0, wall = false }) {
  const bare = { title: lost ? lostTitle : drivingTitle, big: "", say: lost ? lostSays : "", saw: "", asked: "", left: "", day: "", how: wall && !lost ? wallHow : "" };
  if (lost || told === null || !told.on) return bare;
  const plan = told.phase === "saying" || told.phase === "moving" ? told.plan : null;
  const say = plan === null ? "" : cut(plan.say, lettersMost.say);
  const saw = plan === null ? "" : cut(plan.saw, lettersMost.saw);
  const asked = told.asked === null ? "" : cut(told.asked, lettersMost.asked);
  return {
    ...bare,
    big: bigOf(told),
    say: say === "" ? "" : `“${say}”`,
    saw: saw === "" ? "" : `He saw: ${saw}`,
    asked: asked === "" ? "" : `You asked: ${asked}`,
    left: `Left: ${some(told.left.pictures, "picture")}, ${some(told.left.moves, "move")}, ${clockWords(told.left.seconds - sinceMs / 1000)}`,
    day: `Today: ${told.day.used} of ${some(told.day.most, "picture")}, ${penceWords(told.cost.dayUsd)}`,
  };
}

/** @param {Ended | null} ended @returns {{ title: string, say: string, forMs: number } | null} */
export function endOf(ended) {
  if (ended === null || quietEnds.has(ended.why) || ended.agoMs >= endedMs) return null;
  const say = cut(ended.say, lettersMost.ended);
  return { title: finishedEnds.has(ended.why) ? "Jarvis has finished" : "Jarvis has stopped", say: say === "Stopped." ? "" : say, forMs: endedMs - ended.agoMs };
}

/** @param {boolean} on @param {Look | null} look @param {(look: Look | null) => Words} says @returns {Words} */
export function wordsWhile(on, look, says) {
  if (!on || look === null) return says(look);
  if (look.stopped === "let-go") return says({ ...look, stopped: null });
  return look.stopped === "near" ? { ...says(look), small: "" } : says(look);
}
