// @ts-check
import { clearLoad, sayLoad, sayWrong } from "./load-line.js";
import { createSeeAll } from "./see-all.js";

export const sharedTitleMost = 120;
export const sharedTextMost = 500;
export const sharedLinkMost = 2000;
export const sharedAskedMost = 8000;
export const sharedWallSeconds = 60;

/**
 * @typedef {object} SharedItem
 * @property {string} id
 * @property {string | null} title
 * @property {string | null} text
 * @property {string | null} link
 * @property {boolean} print
 * @property {string} at
 */

/**
 * @typedef {object} SharedList
 * @property {number} most
 * @property {SharedItem[]} items
 * @property {boolean} [guest]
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
 * @param {number} most
 * @returns {boolean}
 */
function wordsOrNone(value, most) {
  return value === null || (typeof value === "string" && value !== "" && [...value].length <= most);
}

const hostName = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i;

/**
 * @param {unknown} link
 * @returns {string | null}
 */
export function safeLink(link) {
  if (typeof link !== "string" || link.length > sharedLinkMost) return null;
  try {
    const url = new URL(link);
    return (url.protocol === "https:" || url.protocol === "http:") && url.username === "" && url.password === "" && hostName.test(url.hostname) && hostName.test(url.hostname.replace(/^www\./, "")) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * @param {unknown} value
 * @returns {value is SharedItem}
 */
export function isSharedItem(value) {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    /^[0-9a-f]{8}$/.test(value.id) &&
    wordsOrNone(value.title, sharedTitleMost) &&
    wordsOrNone(value.text, sharedTextMost) &&
    (value.link === null || safeLink(value.link) !== null) &&
    (value.title !== null || value.text !== null || value.link !== null) &&
    typeof value.print === "boolean" &&
    typeof value.at === "string" &&
    Number.isFinite(Date.parse(value.at))
  );
}

/**
 * @param {unknown} reply
 * @returns {reply is SharedList}
 */
export function isSharedList(reply) {
  return isObject(reply) && typeof reply.most === "number" && Array.isArray(reply.items) && reply.items.every(isSharedItem) && (reply.guest === undefined || typeof reply.guest === "boolean");
}

/**
 * @param {string | null} link
 * @returns {string}
 */
export function hostWords(link) {
  const safe = safeLink(link);
  return safe === null ? "" : new URL(safe).hostname.replace(/^www\./, "");
}

/**
 * @param {string} at
 * @returns {string}
 */
export function sharedWhenWords(at) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
}

/**
 * @param {SharedItem} item
 * @returns {{ heading: string, words: string, meta: string }}
 */
export function sharedLine(item) {
  const host = hostWords(item.link);
  const heading = item.title ?? item.text ?? host;
  return { heading, words: item.title === null ? "" : (item.text ?? ""), meta: [host === heading ? "" : host, sharedWhenWords(item.at)].filter((one) => one !== "").join(" · ") };
}

/**
 * @param {SharedList} list
 * @returns {string}
 */
export function sharedEmptyWords(list) {
  return list.guest === true ? "Hidden while the hub's in guest mode." : "Nothing shared yet: tap Share and pick Home Hub.";
}

/**
 * @param {string} search
 * @returns {{ title: string, text: string, url: string } | null}
 */
export function sharedFrom(search) {
  const asked = new URLSearchParams(search);
  const read = (/** @type {string} */ name) => (asked.get(name) ?? "").slice(0, sharedAskedMost).trim();
  const found = { title: read("title"), text: read("text"), url: read("url") };
  return found.title === "" && found.text === "" && found.url === "" ? null : found;
}

/**
 * @param {string} words
 * @param {number} most
 * @returns {string}
 */
function cutTo(words, most) {
  return [...words.replace(/\s+/g, " ").trim()].slice(0, most).join("").trim();
}

/**
 * @param {string} address
 * @returns {string}
 */
export function withoutTail(address) {
  /** @type {Record<string, number>} */
  const count = {};
  for (const letter of address) if ("()[]{}".includes(letter)) count[letter] = (count[letter] ?? 0) + 1;
  /** @type {Record<string, string>} */
  const closers = { ")": "(", "]": "[", "}": "{" };
  let end = address.length;
  while (end > 0) {
    const last = address[end - 1] ?? "";
    const opener = closers[last];
    if (".,;:!?'\"".includes(last)) end--;
    else if (opener !== undefined && (count[last] ?? 0) > (count[opener] ?? 0)) {
      count[last] = (count[last] ?? 0) - 1;
      end--;
    } else break;
  }
  return address.slice(0, end);
}

/**
 * @param {string} before
 * @returns {string}
 */
function withoutOpener(before) {
  const tidy = before.trimEnd();
  return tidy !== "" && "([{".includes(tidy.slice(-1)) ? tidy.slice(0, -1) : before;
}

/**
 * @param {{ title: string, text: string, url: string }} asked
 * @returns {{ title: string, text: string, url: string, host: string }}
 */
export function sharedPreview(asked) {
  let link = safeLink(asked.url);
  let text = asked.text;
  if (link === null) {
    const found = /https?:\/\/[^\s<>"']+/i.exec(text);
    const address = found === null ? "" : withoutTail(found[0]);
    const inText = found === null ? null : safeLink(address);
    if (found !== null && inText !== null) {
      link = inText;
      text = `${withoutOpener(text.slice(0, found.index))} ${text.slice(found.index + found[0].length)}`;
    }
  }
  const title = cutTo(asked.title, sharedTitleMost);
  const words = cutTo(text, sharedTextMost);
  return { title, text: words === title ? "" : words, url: link ?? "", host: hostWords(link) };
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
 * @param {number} status
 * @param {unknown} features
 * @returns {string}
 */
export function sharingStops(status, features) {
  if (status === 401) return "Log in to Home Hub first, then share it again.";
  if (status !== 200 || !isObject(features)) return "The hub isn't answering just now. It wasn't kept: share it again in a minute.";
  return features.shared === true ? "" : "This hub can't be shared to yet, so nothing was kept. It can once the hub is up to date.";
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function sharedError(reply, status) {
  if (status === 401) return "you're not logged in to the hub";
  return isObject(reply) && typeof reply.error === "string" ? reply.error.replace(/\.$/, "") : `the API replied ${status}`;
}

/**
 * @param {string} url
 * @param {RequestInit} init
 * @param {string} done
 */
async function change(url, init, done) {
  const status = part("shared-status");
  try {
    const response = await fetch(url, init);
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.ok || (init.method === "DELETE" && response.status === 404)) status.textContent = done;
    else sayWrong(status, `Couldn't do that: ${sharedError(reply, response.status)}.`);
  } catch {
    sayWrong(status, "Couldn't reach the API.");
  }
  await loadShared();
}

/**
 * @param {SharedItem} item
 * @returns {HTMLElement}
 */
function rowOf(item) {
  const line = sharedLine(item);
  const row = document.createElement("li");
  row.className = "shared-row";
  const heading = document.createElement("span");
  heading.className = "shared-heading";
  heading.textContent = line.heading;
  row.append(heading);
  if (line.words !== "") {
    const words = document.createElement("p");
    words.className = "shared-words";
    words.textContent = line.words;
    row.append(words);
  }
  const meta = document.createElement("span");
  meta.className = "when";
  meta.textContent = line.meta;
  const buttons = document.createElement("div");
  buttons.className = "shared-buttons";
  const print = document.createElement("button");
  print.type = "button";
  print.textContent = item.print ? "To print: yes" : "To print: no";
  print.setAttribute("aria-pressed", String(item.print));
  print.addEventListener("click", () => void change(`/api/shared/${item.id}/print`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ print: !item.print }) }, item.print ? "Taken off the things to print." : "Added to the things to print."));
  buttons.append(print);
  const safe = safeLink(item.link);
  if (safe !== null) {
    const open = document.createElement("a");
    open.className = "shared-open";
    open.href = safe;
    open.target = "_blank";
    open.rel = "noopener noreferrer";
    open.textContent = "Open";
    buttons.append(open);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Remove";
  remove.addEventListener("click", () => void change(`/api/shared/${item.id}`, { method: "DELETE" }, "Removed."));
  buttons.append(remove);
  row.append(meta, buttons);
  return row;
}

export const sharedFirst = 3;
/** @type {SharedList | null} */
let latest = null;
/** @type {ReturnType<typeof createSeeAll> | null} */
let seeAll = null;

/**
 * @param {SharedList} list
 */
function showList(list) {
  latest = list;
  part("shared-list").replaceChildren(...(seeAll?.shown(list.items) ?? list.items).map(rowOf));
  part("shared-card").classList.toggle("shared-none", list.items.length === 0);
  const empty = part("shared-empty");
  empty.textContent = sharedEmptyWords(list);
  empty.hidden = list.items.length > 0;
  part("shared-wall").hidden = list.items.length === 0;
}

export async function loadShared() {
  const status = part("shared-status");
  try {
    const response = await fetch("/api/shared");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the shared things: ${sharedError(reply, response.status)}.`);
      return false;
    }
    if (!isSharedList(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showList(reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

/**
 * @returns {Promise<string>}
 */
export async function showSharedOnWall() {
  try {
    const response = await fetch("/api/wall/page", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: "shared", by: "wand", seconds: sharedWallSeconds }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return response.ok ? "On the wall for a minute." : `The wall didn't open it: ${sharedError(reply, response.status)}.`;
  } catch {
    return "Couldn't reach the API to open it on the wall.";
  }
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showSharedCard(on) {
  part("shared-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  seeAll = createSeeAll(part("shared-all"), { most: sharedFirst, all: (total) => `See all ${total}`, redraw: () => latest !== null && showList(latest) });
  part("shared-wall").addEventListener("click", async () => {
    part("shared-status").textContent = await showSharedOnWall();
  });
}
