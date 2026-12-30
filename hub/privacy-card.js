// @ts-check
import { keptHolds, keptKeeps, keptTitle } from "./kept.js";

/**
 * @typedef {object} StoreRow
 * @property {string} id
 * @property {string} title
 * @property {string} holds
 * @property {string} kept
 * @property {"disk" | "memory" | "brain" | "jarvis"} place
 * @property {"ok" | "failed"} read
 * @property {number | null} items
 * @property {string} unit
 * @property {number | null} bytes
 * @property {string | null} oldest
 * @property {"yes" | "no" | "waiting"} forget
 * @property {string | null} why
 */

/**
 * @typedef {object} PrivacyList
 * @property {boolean} forget
 * @property {StoreRow[]} stores
 */

export const places = { disk: "On the server's disk", memory: "In memory only", brain: "In the brain", jarvis: "In Jarvis's folder" };
const idPattern = /^[a-z][a-z0-9-]{1,30}$/;
const plainPattern = /^[\x20-\x7E]{1,240}$/;
const instantPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * @param {unknown} value
 * @returns {boolean}
 */
const isPlain = (value) => typeof value === "string" && plainPattern.test(value);

/**
 * @param {unknown} value
 * @returns {boolean}
 */
const isCountOrNull = (value) => value === null || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);

/**
 * @param {unknown} row
 * @returns {row is StoreRow}
 */
function isRow(row) {
  if (!isObject(row)) return false;
  if (typeof row.id !== "string" || !idPattern.test(row.id) || !isPlain(row.title) || !isPlain(row.holds) || !isPlain(row.kept)) return false;
  if (typeof row.place !== "string" || !Object.keys(places).includes(row.place)) return false;
  if (row.read !== "ok" && row.read !== "failed") return false;
  if (!isCountOrNull(row.items) || !isCountOrNull(row.bytes)) return false;
  if (typeof row.unit !== "string" || !/^[a-z, -]{0,40}$/.test(row.unit)) return false;
  if (row.oldest !== null && (typeof row.oldest !== "string" || !instantPattern.test(row.oldest))) return false;
  if (row.forget !== "yes" && row.forget !== "no" && row.forget !== "waiting") return false;
  return row.why === null || isPlain(row.why);
}

export const mostStores = 80;
const phoneId = "this-phone";
export const saidStaysMs = 2 * 60_000;
/** @type {WeakMap<HTMLElement, { id: string, text: string, at: number }>} */
const lastSaid = new WeakMap();

/**
 * @param {unknown} reply
 * @returns {PrivacyList | null}
 */
export function privacyFrom(reply) {
  if (!isObject(reply) || typeof reply.forget !== "boolean" || !Array.isArray(reply.stores) || reply.stores.length > mostStores || !reply.stores.every(isRow)) return null;
  const ids = reply.stores.map((row) => row.id);
  if (new Set(ids).size !== ids.length) return null;
  return /** @type {PrivacyList} */ (reply);
}

/**
 * @param {number} bytes
 * @returns {string}
 */
export function sizeWords(bytes) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * @param {number} count
 * @param {string} unit
 * @returns {string}
 */
const countWords = (count, unit) => `${count} ${count === 1 ? unit.replace(/^([a-z-]+)ies\b/, "$1y").replace(/^([a-z-]+)s\b/, "$1") : unit}`;

/**
 * @param {StoreRow} row
 * @param {(at: string) => string} dayOf
 * @returns {string}
 */
export function howMuch(row, dayOf) {
  if (row.read === "failed") return "Couldn't count it just now.";
  if (row.items === null) return row.place === "jarvis" ? "Jarvis hasn't said how big it is yet." : "Not counted here.";
  const parts = [countWords(row.items, row.unit)];
  if (row.bytes !== null) parts.push(sizeWords(row.bytes));
  if (row.oldest !== null) parts.push(`since ${dayOf(row.oldest)}`);
  return `${parts.join(", ")}.`;
}

/**
 * @param {StoreRow} row
 * @returns {string}
 */
export function howMany(row) {
  if (row.read === "failed") return "Couldn't count it";
  return row.items === null ? "Not counted" : countWords(row.items, row.unit);
}

/**
 * @param {PrivacyList} list
 * @returns {string}
 */
export function privacySummary(list) {
  const count = list.stores.length === 1 ? "1 store" : `${list.stores.length} stores`;
  if (list.stores.length === 0) return "Nothing that holds personal data is switched on.";
  return list.forget ? `${count} of personal data. Forget one below: the phone asks first.` : `${count} of personal data. Forgetting is switched off (PRIVACY_FORGET).`;
}

/**
 * @param {StoreRow} row
 * @returns {string}
 */
export function forgetQuestion(row) {
  if (row.place === "jarvis") return `Forget ${row.title}? Jarvis empties it at his next report, within 5 minutes. It can't be undone.`;
  return `Forget ${row.title} now? Everything in it is deleted: ${row.holds}. It can't be undone.`;
}

/**
 * @param {number} status
 * @param {unknown} body
 * @returns {string}
 */
export function forgetAnswer(status, body) {
  if (status === 200 && isObject(body) && body.done === "asked") return "Asked Jarvis: he forgets it at his next report.";
  if (status === 200 && isObject(body) && body.done === "forgot") return "Forgotten.";
  const error = isObject(body) && isPlain(body.error) ? body.error : `the API replied ${status}`;
  return `Couldn't forget it: ${error}.`;
}

/**
 * @param {string} text
 * @returns {HTMLParagraphElement}
 */
function saidLine(text) {
  const line = document.createElement("p");
  line.className = "small";
  line.setAttribute("role", "status");
  line.textContent = text;
  return line;
}

/** @type {WeakMap<HTMLElement, Set<string>>} */
const opened = new WeakMap();

/**
 * @param {HTMLElement} section
 * @param {string} id
 * @param {string} name
 * @param {string} much
 * @param {HTMLElement[]} words
 * @returns {HTMLLIElement}
 */
function storeRow(section, id, name, much, words) {
  const open = opened.get(section) ?? new Set();
  opened.set(section, open);
  const item = document.createElement("li");
  item.className = "privacy-row";
  const fold = document.createElement("details");
  fold.className = "fold";
  fold.open = open.has(id);
  fold.addEventListener("toggle", () => void (fold.open ? open.add(id) : open.delete(id)));
  const summary = document.createElement("summary");
  const title = document.createElement("strong");
  title.className = "fold-words";
  title.textContent = name;
  const count = document.createElement("span");
  count.className = "privacy-much";
  count.textContent = much;
  summary.append(title, count);
  fold.append(summary, ...words);
  item.append(fold);
  return item;
}

/**
 * @param {HTMLElement} section
 * @param {{ held: () => Promise<{ routes: string[], oldest: string | null }>, forget: () => Promise<void> }} phone
 * @param {(at: string) => string} dayOf
 * @param {(text: string) => boolean} confirmIt
 * @param {string | null} said
 * @param {(text: string) => Promise<unknown>} again
 * @returns {Promise<HTMLLIElement>}
 */
async function phoneRow(section, phone, dayOf, confirmIt, said, again) {
  const held = await phone.held().catch(() => ({ routes: [], oldest: null }));
  const holds = document.createElement("p");
  holds.className = "small";
  holds.textContent = keptHolds;
  const facts = document.createElement("p");
  facts.className = "small";
  const count = held.routes.length;
  facts.textContent = `${count === 0 ? "Nothing kept just now." : `${count} ${count === 1 ? "item" : "items"}${held.oldest === null ? "" : `, since ${dayOf(held.oldest)}`}.`} On this phone. Kept: ${keptKeeps}.`;
  const words = [holds, facts];
  if (count > 0) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "privacy-forget";
    button.textContent = "Forget";
    button.addEventListener("click", async () => {
      if (!confirmIt(`Forget ${keptTitle} now? Everything in it is deleted: ${keptHolds}. It can't be undone.`)) return;
      button.disabled = true;
      await phone.forget().catch(() => undefined);
      const left = await phone.held().catch(() => ({ routes: [phoneId] }));
      await again(left.routes.length === 0 ? "Forgotten." : "Couldn't forget it: the phone's browser wouldn't clear it. Try again.");
    });
    words.push(button);
  }
  if (said !== null) words.push(saidLine(said));
  return storeRow(section, phoneId, keptTitle, count === 0 ? "Nothing kept" : countWords(count, "items"), words);
}

/**
 * @param {HTMLElement} section
 * @param {boolean} on
 * @param {{ fetch?: typeof fetch, confirm?: (text: string) => boolean, dayOf?: (at: string) => string, forgotten?: (id: string) => void, phone?: { held: () => Promise<{ routes: string[], oldest: string | null }>, forget: () => Promise<void> } }} [given]
 * @param {{ id: string, text: string } | null} [said]
 * @returns {Promise<void | false>}
 */
export async function showPrivacy(section, on, given = {}, said = null) {
  if (!on) {
    section.hidden = true;
    return;
  }
  if (said !== null) lastSaid.set(section, { ...said, at: Date.now() });
  const last = lastSaid.get(section);
  if (said === null && last !== undefined && Date.now() - last.at < saidStaysMs) said = last;
  const ask = given.fetch ?? ((input, init) => fetch(input, init));
  const confirmIt = given.confirm ?? ((text) => window.confirm(text));
  const dayOf = given.dayOf ?? ((at) => new Date(at).toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" }));
  const summary = section.querySelector(".privacy-summary");
  const list = section.querySelector(".privacy-list");
  const status = section.querySelector(".privacy-status");
  if (summary === null || list === null || status === null) return;
  if (said !== null) status.textContent = said.text;
  /** @type {Response} */
  let response;
  try {
    response = await ask("/api/privacy", { cache: "no-store" });
  } catch {
    summary.textContent = "Couldn't reach the API.";
    list.replaceChildren();
    return false;
  }
  if (response.status === 404) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  if (response.status === 409) {
    summary.textContent = "Hidden in guest mode.";
    list.replaceChildren();
    return;
  }
  const shown = response.ok ? privacyFrom(await response.json().catch(() => null)) : null;
  if (shown === null) {
    summary.textContent = response.ok ? "Couldn't read the API's reply." : `Couldn't load what the hub knows: the API replied ${response.status}.`;
    list.replaceChildren();
    return false;
  }
  summary.textContent = privacySummary(shown);
  if (said !== null && (said.id === phoneId || shown.stores.some((row) => row.id === said.id))) status.textContent = "";
  const phone = given.phone === undefined ? [] : [await phoneRow(section, given.phone, dayOf, confirmIt, said?.id === phoneId ? said.text : null, (text) => showPrivacy(section, true, given, { id: phoneId, text }))];
  list.replaceChildren(
    ...shown.stores.map((row) => {
      const holds = document.createElement("p");
      holds.className = "small";
      holds.textContent = row.holds;
      const facts = document.createElement("p");
      facts.className = "small";
      facts.textContent = `${howMuch(row, dayOf)} ${places[row.place]}. Kept: ${row.kept}.`;
      const words = [holds, facts];
      if (row.why !== null && row.forget !== "yes") {
        const why = document.createElement("p");
        why.className = "small privacy-why";
        why.textContent = row.why;
        words.push(why);
      }
      if (row.forget === "yes") {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "privacy-forget";
        button.textContent = "Forget";
        button.addEventListener("click", async () => {
          if (!confirmIt(forgetQuestion(row))) return;
          button.disabled = true;
          let text = "Couldn't reach the API, so it may not be forgotten. Try again in a moment.";
          try {
            const reply = await ask(`/api/privacy/${encodeURIComponent(row.id)}/forget`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ yes: row.id }) });
            if (reply.ok) given.forgotten?.(row.id);
            text = forgetAnswer(reply.status, await reply.json().catch(() => null));
          } catch {}
          await showPrivacy(section, true, given, { id: row.id, text });
        });
        words.push(button);
      }
      if (said?.id === row.id) words.push(saidLine(said.text));
      return storeRow(section, row.id, row.title, howMany(row), words);
    }),
    ...phone,
  );
}
