// @ts-check
import { askMostMs, within } from "./kept.js";

export const shareLinkPattern = /^https:\/\/www\.realtimetrains\.co\.uk\/service\/gb-nr:[A-Z][A-Z0-9][0-9]{4}\/\d{4}-\d{2}-\d{2}(\/detailed)?$/;
export const shareTitle = "My train";
export const shareText = "Follow my train on Realtime Trains";
const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const sources = ["asked", "on-board", "shown"];

/**
 * @typedef {object} ShareReply
 * @property {string} link
 * @property {"asked" | "on-board" | "shown"} source
 * @property {boolean} guessed
 * @property {boolean} onBoardMissed
 * @property {boolean} standIn
 * @property {{ departs: string, from: string, to: string, day: string, headcode: string | null }} train
 * @property {string} credit
 * @typedef {{ title: string, text: string, url: string }} ShareData
 * @typedef {{ share?: (data: ShareData) => Promise<void>, canShare?: (data: ShareData) => boolean, clipboard?: { writeText: (text: string) => Promise<void> } }} Sharer
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isName(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 200;
}

/**
 * @param {unknown} value
 * @returns {value is ShareReply}
 */
export function isShareReply(value) {
  if (!isObject(value) || typeof value.link !== "string" || !shareLinkPattern.test(value.link)) return false;
  if (typeof value.source !== "string" || !sources.includes(value.source) || typeof value.guessed !== "boolean" || typeof value.onBoardMissed !== "boolean" || typeof value.standIn !== "boolean" || typeof value.credit !== "string") return false;
  const train = value.train;
  return isObject(train) && typeof train.departs === "string" && clockPattern.test(train.departs) && isName(train.from) && isName(train.to) && typeof train.day === "string" && (train.headcode === null || typeof train.headcode === "string");
}

/**
 * @param {ShareReply} reply
 * @returns {{ train: string, note: string, link: string }}
 */
export function shareView(reply) {
  const train = `The ${reply.train.departs} from ${reply.train.from} to ${reply.train.to}`;
  const which = reply.source === "on-board" ? (reply.guessed ? "The next train after you tapped On my way: check it's yours." : "The train you said you're on.") : reply.source === "shown" ? (reply.onBoardMissed ? "Your On my way train wasn't found, so this is the train on the wall." : "The train on the wall.") : "The train you asked for.";
  return { train, note: reply.standIn ? `${which} Stand-in trains: this link is to a made-up train and won't open.` : which, link: reply.link };
}

/**
 * @param {string} link
 * @returns {ShareData | null}
 */
export function shareData(link) {
  return shareLinkPattern.test(link) ? { title: shareTitle, text: shareText, url: link } : null;
}

/**
 * @param {Sharer} sharer
 * @param {ShareData} data
 * @returns {boolean}
 */
export function canShare(sharer, data) {
  if (typeof sharer.share !== "function") return false;
  return typeof sharer.canShare === "function" ? sharer.canShare(data) : true;
}

/**
 * @param {Sharer} sharer
 * @param {string} link
 * @returns {Promise<"sent" | "closed" | "tap" | "none" | "failed">}
 */
export async function shareLink(sharer, link) {
  const data = shareData(link);
  if (data === null) return "failed";
  if (!canShare(sharer, data) || sharer.share === undefined) return "none";
  try {
    await sharer.share(data);
    return "sent";
  } catch (error) {
    const name = isObject(error) && typeof error.name === "string" ? error.name : "";
    return name === "AbortError" ? "closed" : name === "NotAllowedError" ? "tap" : "failed";
  }
}

/**
 * @param {Sharer} sharer
 * @param {string} link
 * @returns {Promise<boolean>}
 */
export async function copyLink(sharer, link) {
  if (shareData(link) === null || sharer.clipboard === undefined) return false;
  try {
    await sharer.clipboard.writeText(link);
    return true;
  } catch {
    return false;
  }
}

/** @type {Record<"sent" | "closed" | "tap" | "none" | "failed", string>} */
export const shareWords = {
  sent: "Sent.",
  closed: "Not sent.",
  tap: "Tap Share to send it.",
  none: "This phone's browser can't share links: copy it instead.",
  failed: "Couldn't share it: copy the link instead.",
};

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function errorText(reply, status) {
  const body = isObject(reply) ? reply : {};
  const error = typeof body.error === "string" ? body.error : `The hub said ${status}.`;
  if (Array.isArray(body.choices) && body.choices.length > 0) return `${error}: ${body.choices.filter((one) => typeof one === "string").join(", ")}.`;
  return error;
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/**
 * @param {string} text
 */
function say(text) {
  part("tsh-status").textContent = text;
}

/** @type {string | null} */
let ready = null;

/**
 * @returns {Sharer}
 */
function sharer() {
  return /** @type {Sharer} */ (/** @type {unknown} */ (navigator));
}

/**
 * @param {ShareReply} reply
 */
function draw(reply) {
  const view = shareView(reply);
  part("tsh-train").textContent = view.train;
  part("tsh-note").textContent = view.note;
  const field = /** @type {HTMLInputElement} */ (part("tsh-url"));
  field.value = view.link;
  const open = /** @type {HTMLAnchorElement} */ (part("tsh-open"));
  open.href = view.link;
  part("tsh-credit").textContent = reply.credit;
  const data = shareData(view.link);
  part("tsh-again").hidden = data === null || !canShare(sharer(), data);
  part("tsh-ready").hidden = false;
  ready = view.link;
}

async function send() {
  if (ready === null) return;
  say(shareWords[await shareLink(sharer(), ready)]);
}

async function start() {
  const button = /** @type {HTMLButtonElement} */ (part("tsh-share"));
  button.disabled = true;
  say("Finding your train...");
  try {
    const response = await fetch("/api/train-share/link", { cache: "no-store", signal: within(askMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status !== 200 || !isShareReply(reply)) {
      part("tsh-ready").hidden = true;
      ready = null;
      say(response.status === 200 ? "The hub's link didn't look right, so it wasn't shared." : errorText(reply, response.status));
      return;
    }
    draw(reply);
    say("");
    await send();
  } catch {
    say("The hub didn't answer.");
  } finally {
    button.disabled = false;
  }
}

async function copy() {
  if (ready === null) return;
  if (await copyLink(sharer(), ready)) {
    say("Copied.");
    return;
  }
  const field = /** @type {HTMLInputElement} */ (part("tsh-url"));
  field.focus();
  field.select();
  say("Copy it from the box.");
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showTrainShare(on) {
  part("tsh-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  part("tsh-share").addEventListener("click", () => void start());
  part("tsh-again").addEventListener("click", () => void send());
  part("tsh-copy").addEventListener("click", () => void copy());
}
