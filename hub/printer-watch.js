// @ts-check

export const watchingWords = "Jarvis is watching this print";
export const noJarvisWords = "Jarvis isn't running, so nobody's watching";
export const cappedWords = "Jarvis has used today's looks, so nobody's watching";
export const verdictWords = /** @type {const} */ ({ fine: "it looked fine", failed: "it looked failed", unsure: "he couldn't tell" });
export const noVerdictWords = "no answer";
export const kindWords = /** @type {const} */ ({ spaghetti: "a tangle of loose filament", detached: "the part has come loose from the bed", "empty-bed": "nothing is on the bed", other: "it looks wrong" });
export const proofAddress = "/api/printer/watch/frame";
const states = ["idle", "early", "watching", "no picture", "no jarvis", "capped", "acted"];
const keys = "acted,everyMinutes,fromLayer,last,mostADay,on,proof,state,today";

/**
 * @typedef {{ at: string, clock: string, verdict: "fine" | "failed" | "unsure" | null, kind: "spaghetti" | "detached" | "empty-bed" | "other" | null }} LastLook
 * @typedef {{ on: true, guest?: true, state: "idle" | "early" | "watching" | "no picture" | "no jarvis" | "capped" | "acted", everyMinutes: number, fromLayer: number, last: LastLook | null, acted: "paused" | "pinged" | null, proof: boolean, today: number, mostADay: number }} WatchReply
 * @typedef {{ line: string, bad: boolean, picture: string | null }} WatchLine
 */

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 */
function whole(value, least, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

/**
 * @param {unknown} reply
 * @returns {reply is WatchReply}
 */
export function isWatchReply(reply) {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return false;
  const one = /** @type {Record<string, unknown>} */ (reply);
  if (Object.keys(one).filter((key) => key !== "guest").sort().join(",") !== keys || one.on !== true || !(one.guest === undefined || one.guest === true)) return false;
  if (typeof one.state !== "string" || !states.includes(one.state) || !whole(one.everyMinutes, 1, 60) || !whole(one.fromLayer, 1, 1000) || !whole(one.today, 0, 100_000) || !whole(one.mostADay, 1, 1000)) return false;
  if (!(one.acted === null || one.acted === "paused" || one.acted === "pinged") || typeof one.proof !== "boolean" || (one.state === "acted") !== (one.acted !== null)) return false;
  if (one.last === null) return true;
  if (typeof one.last !== "object" || Array.isArray(one.last)) return false;
  const last = /** @type {Record<string, unknown>} */ (one.last);
  if (Object.keys(last).sort().join(",") !== "at,clock,kind,verdict" || typeof last.at !== "string" || !Number.isFinite(Date.parse(last.at)) || typeof last.clock !== "string" || !/^\d{2}:\d{2}$/.test(last.clock)) return false;
  if (!(last.verdict === null || (typeof last.verdict === "string" && Object.hasOwn(verdictWords, last.verdict)))) return false;
  return last.kind === null || (last.verdict === "failed" && typeof last.kind === "string" && Object.hasOwn(kindWords, last.kind));
}

/**
 * @param {WatchReply} reply
 * @returns {WatchLine}
 */
export function watchLine(reply) {
  /** @type {WatchLine} */
  const none = { line: "", bad: false, picture: null };
  if (reply.guest === true || reply.state === "idle") return none;
  const last = reply.last === null ? "" : ` · last look ${reply.last.clock}: ${reply.last.verdict === null ? noVerdictWords : verdictWords[reply.last.verdict]}`;
  if (reply.state === "acted") {
    const what = reply.last?.kind == null ? "it looked failed" : `it looked failed: ${kindWords[reply.last.kind]}`;
    const when = reply.last === null ? "" : ` at ${reply.last.clock}`;
    return { line: reply.acted === "paused" ? `Jarvis paused this print${when}: ${what}. Resume or stop it yourself.` : `Jarvis thinks this print has failed${when}: ${what}. He couldn't pause it, so it's still printing.`, bad: true, picture: reply.proof ? proofAddress : null };
  }
  if (reply.state === "no jarvis") return { ...none, line: noJarvisWords };
  if (reply.state === "capped") return { ...none, line: `${cappedWords} (${reply.today} of ${reply.mostADay})` };
  if (reply.state === "no picture") return { ...none, line: `There's no camera picture, so Jarvis isn't watching this print${last}`, bad: true };
  if (reply.state === "early") return { ...none, line: `Jarvis starts watching at layer ${reply.fromLayer}${last}` };
  return { ...none, line: `${watchingWords}${last}` };
}

let shownPicture = "";
let paused = false;

/**
 * @param {WatchLine} view
 * @param {string} key
 */
function show(view, key) {
  const line = document.getElementById("printer-watch");
  const holder = document.getElementById("printer-watch-picture");
  if (line === null || holder === null) return;
  line.textContent = view.line;
  line.hidden = view.line === "";
  line.classList.toggle("printer-watch-bad", view.bad);
  const wanted = view.picture === null ? "" : `${view.picture}?v=${encodeURIComponent(key)}`;
  if (wanted === shownPicture) return;
  shownPicture = wanted;
  holder.replaceChildren();
  if (wanted === "") return;
  const picture = document.createElement("img");
  picture.className = "printer-camera-img";
  picture.alt = "The picture Jarvis judged";
  picture.src = wanted;
  holder.append(picture);
}

/**
 * @param {Response | null} response
 */
export async function readPrintWatch(response) {
  /** @type {WatchLine} */
  const none = { line: "", bad: false, picture: null };
  if (response === null) return paused ? undefined : show(none, "");
  /** @type {unknown} */
  const reply = response.ok ? await response.json().catch(() => null) : null;
  paused = isWatchReply(reply) && reply.acted === "paused";
  if (!isWatchReply(reply)) return show(none, "");
  show(watchLine(reply), reply.last === null ? "0" : String(Date.parse(reply.last.at)));
}
