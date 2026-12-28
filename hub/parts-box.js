// @ts-check
import { within } from "./kept.js";
import { photoWaitMs } from "./notebook-tab.js";
import { drawnOn, jpegOf, wiped } from "./photo-in.js";

/**
 * @typedef {object} BoxItem
 * @property {string} name
 * @property {string} what
 * @property {string} use
 * @property {string} label
 * @property {"keep" | "maybe" | "bin"} keep
 * @property {string} why
 * @property {boolean} unsure
 * @property {"mains" | "battery" | "none"} power
 * @property {number} count
 * @property {boolean} warn
 * @property {boolean} added
 */

/**
 * @typedef {{ state: "waiting" } | { state: "answered", items: BoxItem[] } | { state: "failed", why: string }} BoxView
 * @typedef {(path: string, init?: RequestInit) => Promise<{ status: number, reply: unknown }>} BoxAsk
 */

export const boxLongSide = 1600;
export const boxMostItems = 12;
export const boxPollMs = 2_000;
export const boxMostWaitMs = 250_000;
export const boxNote = "The photo goes to Claude for Jarvis to look at: it's made smaller first, where and when it was taken is left out, and the hub keeps it only until he has it. It costs a little API credit, so at most 10 a day. Nothing goes in the drawer until you tick it.";
export const boxNothing = "Jarvis couldn't make out anything in that one. Try closer, with more light, a few things at a time.";
export const boxWarn = "Mains or a battery: never open it.";
export const boxClosedEnd = ": don't open it.";
export const boxLooking = "Jarvis is looking…";
const idPattern = /^[0-9a-f]{16}$/;
const namePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:+&()'/_-]*$/;
const itemKeys = "added,count,keep,label,name,power,unsure,use,warn,what,why";

/** @type {Record<string, string>} */
const failures = {
  "claude-failed": "Jarvis couldn't get Claude to look at it just now. Nothing was added: try again in a bit.",
  "bad-answer": "Claude's answer wasn't in the shape the hub takes, so none of it is shown. Try the photo again.",
  "too-slow": "That took too long, so it was stopped. Try again.",
  "no-jarvis": "Jarvis didn't pick the photo up: he may not be running. The hub has forgotten it.",
  guest: "The hub went into guest mode, so the photo was dropped unsent.",
  locked: "The hub was locked down, so the photo was dropped unsent.",
};

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {boolean}
 */
function isText(value, least, most) {
  return typeof value === "string" && value.length >= least && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is BoxItem}
 */
export function isBoxItem(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== itemKeys) return false;
  return (
    isText(value.name, 1, 40) &&
    namePattern.test(/** @type {string} */ (value.name)) &&
    isText(value.what, 1, 120) &&
    isText(value.use, 0, 160) &&
    isText(value.label, 0, 120) &&
    isText(value.why, 0, 160) &&
    (value.keep === "keep" || value.keep === "maybe" || value.keep === "bin") &&
    (value.power === "mains" || value.power === "battery" || value.power === "none") &&
    typeof value.unsure === "boolean" &&
    typeof value.warn === "boolean" &&
    typeof value.added === "boolean" &&
    typeof value.count === "number" &&
    Number.isSafeInteger(value.count) &&
    value.count >= 1 &&
    value.count <= 99
  );
}

/**
 * @param {unknown} reply
 * @returns {reply is BoxView}
 */
export function isBoxView(reply) {
  if (!isObject(reply)) return false;
  if (reply.state === "waiting") return Object.keys(reply).length === 1;
  if (reply.state === "failed") return Object.keys(reply).length === 2 && typeof reply.why === "string" && Object.hasOwn(failures, reply.why);
  return reply.state === "answered" && Object.keys(reply).length === 2 && Array.isArray(reply.items) && reply.items.length <= boxMostItems && reply.items.every(isBoxItem);
}

/**
 * @param {string} why
 * @returns {string}
 */
export function failWords(why) {
  return Object.hasOwn(failures, why) ? failures[why] : "That didn't work. Try again.";
}

/**
 * @param {string} doing
 * @param {number} status
 * @param {unknown} reply
 * @returns {string}
 */
export function refusedWords(doing, status, reply) {
  return `${doing}: ${isObject(reply) && typeof reply.error === "string" && reply.error.length <= 300 ? reply.error : `the API replied ${status}`}.`;
}

/**
 * @param {BoxItem} item
 * @returns {{ title: string, lines: string[], warn: string | null }}
 */
export function itemWords(item) {
  const closed = item.warn && item.what.endsWith(boxClosedEnd);
  const lines = !closed ? [item.unsure ? `Not sure: ${item.what}` : item.what] : item.unsure ? ["Not sure what this is."] : [];
  if (item.use !== "") lines.push(`Good for: ${item.use}`);
  lines.push(item.label !== "" ? `Label says: ${item.label}` : closed ? "Label: nothing to show here, so read it on the part itself." : "Label: none he could read.");
  const verdict = item.keep === "keep" ? "Worth keeping" : item.keep === "maybe" ? "Maybe worth keeping" : "Not worth keeping";
  lines.push(item.why === "" ? `${verdict}.` : `${verdict}: ${item.why}`);
  return { title: item.count > 1 ? `${item.name} × ${item.count}` : item.name, lines, warn: !item.warn ? null : closed ? item.what : boxWarn };
}

/**
 * @param {BoxItem[]} items
 * @returns {string}
 */
export function answerWords(items) {
  if (items.length === 0) return boxNothing;
  const left = items.filter((item) => !item.added).length;
  if (left === 0) return "All of these are in the drawer now.";
  return `${items.length === 1 ? "Jarvis sees 1 thing" : `Jarvis sees ${items.length} things`}. Tick what you want in the drawer: nothing's added until you do.`;
}

/**
 * @param {Blob} photo
 * @param {BoxAsk} ask
 * @returns {Promise<{ check: string } | { why: string }>}
 */
export async function sendPhoto(photo, ask) {
  try {
    const { status, reply } = await ask("/api/parts/box", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: photo });
    if (status === 202 && isObject(reply) && typeof reply.check === "string" && idPattern.test(reply.check)) return { check: reply.check };
    return { why: refusedWords("The photo wasn't sent", status, reply) };
  } catch {
    return { why: "Couldn't reach the API, so the photo may not have been sent. Try again in a minute." };
  }
}

/**
 * @param {string} check
 * @param {BoxAsk} ask
 * @param {(ms: number) => Promise<void>} pause
 * @param {() => boolean} [stopped]
 * @returns {Promise<{ items: BoxItem[] } | { why: string }>}
 */
export async function waitForAnswer(check, ask, pause, stopped = () => false) {
  let misses = 0;
  for (let waited = 0; waited <= boxMostWaitMs; waited += boxPollMs) {
    await pause(boxPollMs);
    if (stopped()) return { why: "" };
    /** @type {{ status: number, reply: unknown } | null} */
    const got = await ask(`/api/parts/box/${check}`).catch(() => null);
    if (got === null || (got.status !== 200 && got.status !== 404)) {
      misses += 1;
      if (misses >= 5) return { why: got === null ? "Couldn't reach the API to read Jarvis's answer." : refusedWords("Couldn't read Jarvis's answer", got.status, got.reply) };
      continue;
    }
    misses = 0;
    if (got.status === 404) return { why: "The hub has forgotten that photo. Send it again." };
    if (!isBoxView(got.reply)) return { why: "Couldn't read the API's reply, so nothing is shown." };
    if (got.reply.state === "failed") return { why: failWords(got.reply.why) };
    if (got.reply.state === "answered") return { items: got.reply.items };
  }
  return { why: failWords("too-slow") };
}

/**
 * @param {string} check
 * @param {number[]} picks
 * @param {BoxAsk} ask
 * @returns {Promise<{ added: number, items: BoxItem[] | null } | { why: string }>}
 */
export async function addTicked(check, picks, ask) {
  if (picks.length === 0) return { why: "Tick at least one first." };
  try {
    const { status, reply } = await ask(`/api/parts/box/${check}/add`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ picks }) });
    if (status !== 201 || !isObject(reply) || typeof reply.added !== "number") return { why: refusedWords("Nothing more was added", status, reply) };
    return { added: reply.added, items: isBoxView(reply.box) && reply.box.state === "answered" ? reply.box.items : null };
  } catch {
    const now = await ask(`/api/parts/box/${check}`).catch(() => null);
    if (now === null || !isBoxView(now.reply) || now.reply.state !== "answered") return { why: "Couldn't reach the API, so they may not have been added. Look in the drawer before you add them again." };
    const { items } = now.reply;
    const added = picks.filter((pick) => items[pick]?.added === true).length;
    return added === 0 ? { why: "Couldn't reach the API, so nothing was added. Try again." } : { added, items };
  }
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

/** @type {BoxAsk} */
async function hubAsk(path, init) {
  const response = await fetch(path, init?.body instanceof Blob ? { ...init, signal: within(photoWaitMs) } : init);
  /** @type {unknown} */
  const reply = await response.json().catch(() => null);
  return { status: response.status, reply };
}

/** @type {string | null} */
let check = null;
/** @type {BoxItem[]} */
let shown = [];
let busy = false;
let run = 0;
let wired = false;
/** @type {() => void} */
let whenAdded = () => undefined;
/** @type {HTMLInputElement[]} */
let ticks = [];

/**
 * @param {string} text
 */
function say(text) {
  part("parts-box-status").textContent = text;
}

function draw() {
  ticks = [];
  const rows = shown.map((item) => {
    const words = itemWords(item);
    const row = document.createElement("li");
    row.className = "parts-box-item";
    const tick = document.createElement("label");
    tick.className = "parts-box-tick";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.disabled = item.added;
    ticks.push(box);
    const title = document.createElement("span");
    title.textContent = item.added ? `${words.title} (in the drawer)` : words.title;
    tick.append(box, title);
    row.append(tick);
    for (const text of words.lines) {
      const line = document.createElement("p");
      line.className = "small parts-box-line";
      line.textContent = text;
      row.append(line);
    }
    if (words.warn !== null) {
      const warn = document.createElement("p");
      warn.className = "parts-box-warn";
      warn.textContent = words.warn;
      row.append(warn);
    }
    return row;
  });
  part("parts-box-list").replaceChildren(...rows);
  part("parts-box-add").hidden = !shown.some((item) => !item.added);
}

function forget() {
  run += 1;
  check = null;
  shown = [];
  busy = false;
  draw();
  say("");
}

/**
 * @param {HTMLInputElement} input
 */
async function picked(input) {
  const file = input.files?.[0];
  input.value = "";
  if (file === undefined || busy) return;
  forget();
  const at = run;
  busy = true;
  const canvas = /** @type {HTMLCanvasElement} */ (part("parts-box-canvas"));
  say("Making the photo smaller…");
  /** @type {Blob | null} */
  let photo = null;
  try {
    const bitmap = await createImageBitmap(file);
    const drawn = drawnOn(bitmap, canvas, boxLongSide);
    bitmap.close();
    photo = drawn ? await jpegOf(canvas) : null;
  } catch {
    photo = null;
  }
  wiped(canvas);
  if (at !== run) return;
  if (photo === null) {
    busy = false;
    return say("That picture couldn't be opened or made small enough here. Try another.");
  }
  say("Sending the photo…");
  const sent = await sendPhoto(photo, hubAsk);
  if (at !== run) return;
  if ("why" in sent) {
    busy = false;
    return say(sent.why);
  }
  say(boxLooking);
  const answer = await waitForAnswer(sent.check, hubAsk, (ms) => new Promise((done) => setTimeout(done, ms)), () => at !== run);
  if (at !== run) return;
  busy = false;
  if ("why" in answer) return say(answer.why);
  check = sent.check;
  shown = answer.items;
  draw();
  say(answerWords(shown));
}

async function add() {
  if (check === null || busy) return;
  const picks = ticks.map((box, index) => (box.checked && !box.disabled ? index : -1)).filter((index) => index >= 0);
  const at = run;
  busy = true;
  const done = await addTicked(check, picks, hubAsk);
  if (at !== run) return;
  busy = false;
  if ("why" in done) return say(done.why);
  if (done.items !== null) shown = done.items;
  draw();
  say(`${done.added === 1 ? "Added 1 to the drawer" : `Added ${done.added} to the drawer`}. ${shown.some((item) => !item.added) ? "The rest stay out unless you tick them." : ""}`.trim());
  whenAdded();
}

/**
 * @param {boolean} on
 * @param {() => void} added
 */
export function showPartsBox(on, added) {
  part("parts-box").hidden = !on;
  whenAdded = added;
  if (!on) {
    if (check !== null || busy) forget();
    return;
  }
  if (wired) return;
  wired = true;
  part("parts-box-note").textContent = boxNote;
  for (const way of ["take", "pick"]) {
    const input = /** @type {HTMLInputElement} */ (part(`parts-box-${way}-file`));
    part(`parts-box-${way}`).addEventListener("click", () => input.click());
    input.addEventListener("change", () => void picked(input));
  }
  part("parts-box-add").addEventListener("click", () => void add());
}
