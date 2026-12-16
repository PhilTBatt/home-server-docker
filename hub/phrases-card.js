// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";

/**
 * @typedef {object} PhraseView
 * @property {string} id
 * @property {string} does
 * @property {string[]} says
 * @property {string | null} parts
 * @property {boolean} room
 * @property {"asks first" | "says why" | "as a question" | "to Claude" | null} phone
 * @property {"his code" | "to Claude"} typed
 * @property {string | null} when
 */

/**
 * @typedef {object} PhrasesView
 * @property {PhraseView[]} phrases
 * @property {string | null} toldAt
 * @property {boolean} stale
 */

const phoneWays = ["asks first", "says why", "as a question", "to Claude"];

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is string | null}
 */
function isTextOrNull(value) {
  return value === null || typeof value === "string";
}

/**
 * @param {unknown} value
 * @returns {value is PhraseView}
 */
function isPhrase(value) {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    typeof value.does === "string" &&
    Array.isArray(value.says) &&
    value.says.length > 0 &&
    value.says.every((said) => typeof said === "string") &&
    isTextOrNull(value.parts) &&
    typeof value.room === "boolean" &&
    (value.phone === null || phoneWays.includes(/** @type {string} */ (value.phone))) &&
    (value.typed === "his code" || value.typed === "to Claude") &&
    isTextOrNull(value.when)
  );
}

/**
 * @param {unknown} reply
 * @returns {reply is PhrasesView}
 */
export function isPhrasesView(reply) {
  return isObject(reply) && Array.isArray(reply.phrases) && reply.phrases.every(isPhrase) && isTextOrNull(reply.toldAt) && typeof reply.stale === "boolean";
}

/**
 * @param {PhraseView} phrase
 * @returns {string}
 */
export function waysText(phrase) {
  const phone = phrase.phone === "asks first" ? "phone: asks you first" : phrase.phone === "says why" ? "phone: says to use the room or the app" : phrase.phone === "as a question" ? "phone: works" : null;
  return [phrase.room ? "say it in the room" : null, phone, phrase.typed === "his code" ? "typed: works" : null, phrase.when].filter((part) => part !== null).join(" · ");
}

/**
 * @param {PhraseView} phrase
 * @returns {{ head: string, also: string, ways: string }}
 */
export function phraseLines(phrase) {
  const head = `"${phrase.says[0]}": ${phrase.does}`;
  const rest = phrase.says.slice(1, 4).map((said) => `"${said}"`);
  const more = phrase.says.length - 1 - rest.length;
  const also = [phrase.parts === null ? null : `Any: ${phrase.parts}`, rest.length === 0 ? null : `Also ${rest.join(", ")}${more > 0 ? ` and ${more} more` : ""}`].filter((part) => part !== null).join(". ");
  return { head, also, ways: waysText(phrase) };
}

/**
 * @param {PhrasesView} view
 * @returns {string}
 */
export function phrasesNote(view) {
  if (view.toldAt === null) return "Jarvis hasn't told the hub his list yet: it comes when he starts with JARVIS_PHRASES on.";
  return `${view.phrases.length} things his own code handles, from his switches that are on${view.stale ? ", as he last told the hub over 15 minutes ago" : ""}. Anything else goes to Claude.`;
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
 * @param {PhrasesView} view
 */
function showView(view) {
  part("phrases-status").textContent = phrasesNote(view);
  part("phrases-list").replaceChildren(
    ...view.phrases.map((phrase) => {
      const lines = phraseLines(phrase);
      const item = document.createElement("li");
      item.textContent = lines.head;
      for (const text of [lines.also, lines.ways].filter((line) => line !== "")) {
        const small = document.createElement("div");
        small.className = "small";
        small.textContent = text;
        item.append(small);
      }
      return item;
    }),
  );
}

export async function loadPhrases() {
  const status = part("phrases-status");
  try {
    const response = await fetch("/api/phrases");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the list: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
      return;
    }
    if (!isPhrasesView(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return;
    }
    clearLoad(status);
    showView(reply);
  } catch {
    sayLoad(status, "Couldn't reach the API.");
  }
}

/**
 * @param {boolean} on
 */
export function showPhrases(on) {
  part("phrases-card").hidden = !on;
}
