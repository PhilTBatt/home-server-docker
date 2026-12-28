// @ts-check
import { askBack, changeLine, isChange } from "./changes-card.js";
import { whenWords } from "./phone-inbox-card.js";

/**
 * @typedef {object} Said
 * @property {"said"} kind
 * @property {string} id
 * @property {string} at
 * @property {"room" | "phone" | "typed"} where
 * @property {string} said
 * @property {string | null} answer
 * @property {"outside" | "failed" | null} missing
 */

/**
 * @typedef {Said | ({ kind: "did" } & import("./changes-card.js").Change)} RecentItem
 */

/**
 * @typedef {object} RecentView
 * @property {boolean} running
 * @property {boolean} told
 * @property {RecentItem[]} items
 * @property {boolean} [guest]
 */

/**
 * @typedef {object} RecentRow
 * @property {string} id
 * @property {string} top
 * @property {string} words
 * @property {string} by
 * @property {string} answer
 * @property {string | null} button
 */

export const recentMost = 70;
const wheres = { room: "in the room", phone: "on the phone", typed: "typed" };
export const missingWords = { outside: "His answer came from your mail, a web page or other outside words, so it isn't kept here.", failed: "He couldn't answer." };

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is Said}
 */
function isSaid(value) {
  if (!isObject(value) || value.kind !== "said" || typeof value.id !== "string" || !/^[0-9a-f]{8}$/.test(value.id)) return false;
  if (typeof value.at !== "string" || !Number.isFinite(Date.parse(value.at)) || !(typeof value.where === "string" && value.where in wheres)) return false;
  if (typeof value.said !== "string" || value.said === "" || value.said.length > 4000) return false;
  if (value.answer === null) return value.missing === "outside" || value.missing === "failed";
  return typeof value.answer === "string" && value.answer !== "" && value.answer.length <= 16_000 && value.missing === null;
}

/**
 * @param {unknown} reply
 * @returns {reply is RecentView}
 */
export function isRecentView(reply) {
  return isObject(reply) && typeof reply.running === "boolean" && typeof reply.told === "boolean" && Array.isArray(reply.items) && reply.items.length <= recentMost && reply.items.every((one) => isSaid(one) || (isObject(one) && one.kind === "did" && isChange(one))) && (reply.guest === undefined || typeof reply.guest === "boolean");
}

/**
 * @param {RecentItem} item
 * @returns {RecentRow}
 */
export function recentRow(item) {
  if (item.kind === "said") {
    const answer = item.answer ?? missingWords[item.missing ?? "failed"];
    return { id: item.id, top: `You, ${wheres[item.where]}, ${whenWords(item.at)}`, words: item.said, by: "Jarvis", answer, button: null };
  }
  const line = changeLine(item);
  return { id: item.id, top: `Jarvis did this, ${line.when}`, words: line.what, by: "", answer: line.note, button: line.button };
}

/**
 * @param {RecentView} view
 * @returns {string}
 */
export function recentWords(view) {
  if (view.guest === true) return "Hidden while the hub's in guest mode.";
  if (view.items.length === 0) return "Nothing in the last day. What Jarvis hears you say in your own chats, what he answers and what he does shows here for a day.";
  if (!view.running && view.items.some((one) => one.kind === "did" && one.way !== "none")) return "Jarvis isn't running, so nothing can be put back until he is.";
  return "";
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
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

/**
 * @param {string} className
 * @param {string} text
 * @returns {HTMLSpanElement}
 */
function span(className, text) {
  const one = document.createElement("span");
  if (className !== "") one.className = className;
  one.textContent = text;
  return one;
}

/**
 * @param {{ open: (sheet: HTMLDialogElement, from?: HTMLElement | null) => void }} sheets
 * @param {(id: string, words: string) => void} follow
 * @param {(question: string) => boolean} [confirmIt]
 */
export function createRecentSheet(sheets, follow, confirmIt = (question) => window.confirm(question)) {
  const sheet = /** @type {HTMLDialogElement} */ (part("recent-sheet"));
  const list = part("recent-list");
  const empty = part("recent-empty");
  const status = part("recent-status");
  const clear = /** @type {HTMLButtonElement} */ (part("recent-clear"));
  let run = 0;
  let guests = false;
  /** @type {Set<string>} */
  const asking = new Set();

  const blank = () => {
    list.replaceChildren();
    list.hidden = true;
    empty.hidden = true;
    clear.hidden = true;
  };

  const hide = () => {
    run++;
    blank();
    sheet.close();
  };

  /**
   * @param {import("./changes-card.js").Change} change
   * @param {HTMLButtonElement} button
   */
  const putBack = async (change, button) => {
    button.disabled = true;
    asking.add(change.id);
    status.textContent = "";
    const got = await askBack(change.id);
    asking.delete(change.id);
    button.disabled = false;
    if ("error" in got) {
      status.textContent = got.error;
      return;
    }
    sheet.close();
    follow(got.id, `Putting back: ${change.what}`);
  };

  /**
   * @param {RecentView} view
   */
  const show = (view) => {
    const rows = view.items.map((item) => {
      const line = recentRow(item);
      const row = document.createElement("li");
      row.className = "row";
      const words = document.createElement("span");
      words.className = "row-words";
      words.append(span("row-sub", line.top), span("door-name", line.words));
      if (line.by !== "") words.append(span("row-sub", line.by));
      if (line.answer !== "") words.append(span(item.kind === "said" && item.answer !== null ? "read-words" : "row-sub", line.answer));
      row.append(words);
      if (item.kind === "did" && line.button !== null) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "plain";
        button.textContent = line.button;
        button.setAttribute("aria-label", `${line.button}: ${line.words}`);
        button.disabled = !view.running || asking.has(item.id);
        button.addEventListener("click", () => void putBack(item, button));
        row.append(button);
      }
      return row;
    });
    list.replaceChildren(...rows);
    list.hidden = rows.length === 0;
    empty.textContent = recentWords(view);
    empty.hidden = empty.textContent === "";
    clear.hidden = view.guest === true || !view.items.some((one) => one.kind === "said");
    rows.at(-1)?.scrollIntoView?.({ block: "end" });
  };

  const load = async () => {
    const mine = ++run;
    if (guests) {
      blank();
      empty.textContent = recentWords({ running: false, told: false, items: [], guest: true });
      empty.hidden = false;
      status.textContent = "";
      return;
    }
    status.textContent = "Loading...";
    try {
      const response = await fetch("/api/recent");
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      if (mine !== run) return;
      if (!response.ok) {
        blank();
        status.textContent = `Couldn't load Recent: ${errorText(reply, response.status)}.`;
        return;
      }
      if (!isRecentView(reply)) {
        blank();
        status.textContent = "Couldn't load Recent: the API's reply wasn't what this page expected.";
        return;
      }
      status.textContent = "";
      show(reply);
    } catch {
      if (mine !== run) return;
      blank();
      status.textContent = "Couldn't reach the API.";
    }
  };

  clear.addEventListener("click", async () => {
    if (!confirmIt("Clear Recent? What Jarvis heard and answered goes for good. What he changed stays, with Put it back.")) return;
    clear.disabled = true;
    try {
      const response = await fetch("/api/recent", { method: "DELETE" });
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      if (!response.ok) status.textContent = `Couldn't clear Recent: ${errorText(reply, response.status)}.`;
      else await load();
    } catch {
      status.textContent = "Couldn't reach the API.";
    } finally {
      clear.disabled = false;
    }
  });

  return {
    /**
     * @param {HTMLElement} from
     */
    open(from) {
      blank();
      status.textContent = "";
      sheets.open(sheet, from);
      if (sheet.open) void load();
    },
    /**
     * @param {boolean} on
     */
    guests(on) {
      guests = on;
      if (on) hide();
    },
    hide,
  };
}
