// @ts-check
import { pageOn, pages, viewsOn } from "./sections.js";

/**
 * @typedef {{ id: string, total: number, last30: number, days: number, last: string }} UsedRow
 * @typedef {{ today: string, since: string | null, days: number, opened: UsedRow[], never: string[], titles: Record<string, string> }} UsesView
 * @typedef {{ id: string, name: string, where: "phone" | "wall", last30: number, total: number, last: string | null }} UseRow
 * @typedef {{ all: Map<string, string>, there: Map<string, string> }} PhoneNames
 */

export const usesHidden = "Hidden in guest mode.";
const dayPattern = /^\d{4}-\d\d-\d\d$/;
const idPattern = /^[a-z0-9][a-z0-9:/-]{0,59}$/;
const titlePattern = /^[\x20-\x7E\u2019]{1,60}$/;
const mostRows = 2000;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * @param {unknown} value
 * @returns {value is number}
 */
const isCount = (value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/**
 * @param {unknown} row
 * @returns {row is UsedRow}
 */
function isUsed(row) {
  return isObject(row) && typeof row.id === "string" && idPattern.test(row.id) && isCount(row.total) && isCount(row.last30) && isCount(row.days) && typeof row.last === "string" && dayPattern.test(row.last);
}

/**
 * @param {unknown} reply
 * @returns {UsesView | null}
 */
export function usesFrom(reply) {
  if (!isObject(reply) || typeof reply.today !== "string" || !dayPattern.test(reply.today) || !isCount(reply.days)) return null;
  if (reply.since !== null && (typeof reply.since !== "string" || !dayPattern.test(reply.since))) return null;
  if (!Array.isArray(reply.opened) || reply.opened.length > mostRows || !reply.opened.every(isUsed)) return null;
  if (!Array.isArray(reply.never) || reply.never.length > mostRows || !reply.never.every((id) => typeof id === "string" && idPattern.test(id))) return null;
  const titles = reply.titles ?? {};
  if (!isObject(titles) || !Object.entries(titles).every(([id, title]) => id.startsWith("wall:") && typeof title === "string" && titlePattern.test(title))) return null;
  return { today: reply.today, since: reply.since, days: reply.days, opened: reply.opened, never: reply.never, titles: /** @type {Record<string, string>} */ (titles) };
}

/**
 * @param {Record<string, unknown>} on
 * @param {ReadonlySet<string>} [gone]
 * @returns {PhoneNames}
 */
export function phoneNames(on, gone) {
  const all = new Map();
  const there = new Map();
  for (const page of pages) {
    all.set(page.id, page.name);
    if (pageOn(page, on, gone)) there.set(page.id, page.name);
    if (page.views.length < 2) continue;
    const shown = viewsOn(page, on, gone).map((view) => view.id);
    for (const view of page.views) {
      const id = `${page.id}/${view.id}`;
      all.set(id, `${page.name}: ${view.name}`);
      if (shown.includes(view.id)) there.set(id, `${page.name}: ${view.name}`);
    }
  }
  return { all, there };
}

/**
 * @param {UsesView} view
 * @param {PhoneNames} names
 * @returns {{ rows: UseRow[], never: UseRow[] }}
 */
export function usesRows(view, names) {
  /**
   * @param {string} id
   * @param {Map<string, string>} phone
   * @returns {{ name: string, where: "phone" | "wall" } | null}
   */
  const named = (id, phone) => {
    if (id.startsWith("wall:")) return Object.hasOwn(view.titles, id) ? { name: view.titles[id], where: "wall" } : null;
    const name = phone.get(id);
    return name === undefined ? null : { name, where: "phone" };
  };
  const rows = view.opened.flatMap((row) => {
    const found = named(row.id, names.all);
    return found === null ? [] : [{ id: row.id, ...found, last30: row.last30, total: row.total, last: row.last }];
  });
  const never = view.never.flatMap((id) => {
    const found = named(id, names.there);
    return found === null ? [] : [{ id, ...found, last30: 0, total: 0, last: null }];
  });
  never.sort((a, b) => (a.where === b.where ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.where === "phone" ? -1 : 1));
  return { rows, never };
}

/**
 * @param {string} day
 * @returns {string}
 */
export function dayWords(day) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
}

/**
 * @param {UsesView} view
 * @param {UseRow[]} rows
 * @returns {string}
 */
export function usesSummary(view, rows) {
  if (view.since === null || rows.length === 0) return "Nothing's been counted yet. It fills in as you open things in the app and on the wall.";
  const days = view.days === 1 ? "1 day" : `${view.days} days`;
  return `Counted since ${dayWords(view.since)}, on ${days}. Most used in the last 30 days first; the number is those 30 days.`;
}

/**
 * @param {UseRow} row
 * @returns {string}
 */
export function useLine(row) {
  const where = row.where === "wall" ? "Wall" : "Phone";
  if (row.last === null) return `${where} · never opened`;
  return `${where} · ${row.total} in all · last ${dayWords(row.last)}`;
}

/**
 * @param {UseRow} row
 * @returns {HTMLLIElement}
 */
function rowOf(row) {
  const item = document.createElement("li");
  item.className = "row";
  const words = document.createElement("span");
  words.className = "row-words";
  const name = document.createElement("span");
  name.textContent = row.name;
  const sub = document.createElement("span");
  sub.className = "row-sub";
  sub.textContent = useLine(row);
  words.append(name, sub);
  item.append(words);
  if (row.last !== null) {
    const count = document.createElement("span");
    count.className = "pill";
    count.textContent = String(row.last30);
    count.setAttribute("aria-label", `${row.last30} in the last 30 days`);
    item.append(count);
  }
  return item;
}

/**
 * @param {HTMLElement} section
 * @param {{ fetch?: typeof fetch }} [given]
 */
export function createUses(section, given = {}) {
  const ask = given.fetch ?? ((input, init) => fetch(input, init));
  const status = /** @type {HTMLElement} */ (section.querySelector(".uses-status"));
  const list = /** @type {HTMLElement} */ (section.querySelector(".uses-list"));
  const opened = /** @type {HTMLElement} */ (section.querySelector(".uses-opened"));
  const never = /** @type {HTMLElement} */ (section.querySelector(".uses-never"));
  const neverName = /** @type {HTMLElement} */ (section.querySelector(".uses-never-name"));
  const neverList = /** @type {HTMLElement} */ (section.querySelector(".uses-never-list"));
  const empty = (/** @type {string} */ words) => {
    status.textContent = words;
    list.replaceChildren();
    opened.hidden = true;
    neverList.replaceChildren();
    never.hidden = true;
  };
  return {
    /**
     * @param {Record<string, unknown>} on
     * @param {ReadonlySet<string>} [gone]
     * @returns {Promise<boolean>}
     */
    async load(on, gone) {
      /** @type {Response} */
      let response;
      try {
        response = await ask("/api/opens", { cache: "no-store" });
      } catch {
        status.textContent = "Couldn't reach the hub.";
        return false;
      }
      section.hidden = false;
      if (response.status === 409) {
        empty(usesHidden);
        return true;
      }
      if (!response.ok) {
        status.textContent = `Couldn't load what you use: the hub replied ${response.status}.`;
        return false;
      }
      const view = usesFrom(await response.json().catch(() => null));
      if (view === null) {
        status.textContent = "Couldn't read the hub's reply.";
        return false;
      }
      const { rows, never: unopened } = usesRows(view, phoneNames(on, gone));
      status.textContent = usesSummary(view, rows);
      list.replaceChildren(...rows.map(rowOf));
      opened.hidden = rows.length === 0;
      neverName.textContent = `Never opened (${unopened.length})`;
      neverList.replaceChildren(...unopened.map(rowOf));
      never.hidden = unopened.length === 0;
      return true;
    },
  };
}
