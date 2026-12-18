// @ts-check

export const settingsQueryMost = 40;
export const settingsLinks = ["switches.html", "/#privacy", "/#jarvis/routines"];

/**
 * @typedef {object} GeneralRow
 * @property {string} id
 * @property {string} name
 * @property {string} value
 * @property {boolean} set
 * @property {string} where
 * @property {string | null} link
 */

/**
 * @typedef {object} GeneralGroup
 * @property {string} id
 * @property {string} name
 * @property {string} about
 * @property {GeneralRow[]} rows
 */

/**
 * @typedef {object} GeneralPage
 * @property {GeneralGroup[]} groups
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
 * @returns {value is string}
 */
function isText(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is GeneralRow}
 */
function isRow(value) {
  return isObject(value) && typeof value.id === "string" && /^[a-z][a-z0-9-]{1,39}$/.test(value.id) && isText(value.name, 60) && isText(value.value, 80) && typeof value.set === "boolean" && isText(value.where, 200) && (value.link === null || (typeof value.link === "string" && settingsLinks.includes(value.link)));
}

/**
 * @param {unknown} value
 * @returns {value is GeneralGroup}
 */
function isGroup(value) {
  return isObject(value) && typeof value.id === "string" && /^[a-z-]{1,24}$/.test(value.id) && isText(value.name, 60) && isText(value.about, 160) && Array.isArray(value.rows) && value.rows.length > 0 && value.rows.length <= 60 && value.rows.every(isRow);
}

/**
 * @param {unknown} value
 * @returns {value is GeneralPage}
 */
export function isGeneralPage(value) {
  return isObject(value) && Array.isArray(value.groups) && value.groups.length > 0 && value.groups.length <= 20 && value.groups.every(isGroup);
}

/**
 * @param {string} text
 * @returns {string}
 */
function plain(text) {
  return text.toLowerCase().replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * @param {string} hash
 * @returns {string}
 */
export function findIn(hash) {
  const asked = /^#find=([A-Za-z0-9_%-]{1,80})$/.exec(hash)?.[1];
  if (asked === undefined) return "";
  try {
    const id = decodeURIComponent(asked);
    return /^[A-Za-z0-9_-]{1,40}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

/**
 * @param {string} typed
 * @returns {string}
 */
export function queryOf(typed) {
  return plain(typed).slice(0, settingsQueryMost).trim();
}

/**
 * @param {string} typed
 * @returns {boolean}
 */
export function unreadable(typed) {
  return typed.trim() !== "" && queryOf(typed) === "";
}

/**
 * @param {GeneralGroup[]} groups
 * @param {string} typed
 * @returns {GeneralGroup[]}
 */
export function shownGroups(groups, typed) {
  if (unreadable(typed)) return [];
  const query = queryOf(typed);
  if (query === "") return groups;
  const words = query.split(" ");
  return groups
    .map((group) => ({ ...group, rows: group.rows.filter((row) => words.every((word) => plain(`${group.name} ${row.name} ${row.value} ${row.where}`).includes(word))) }))
    .filter((group) => group.rows.length > 0);
}

/**
 * @param {GeneralGroup[]} shown
 * @param {string} typed
 * @returns {string}
 */
export function foundWords(shown, typed) {
  if (typed.trim() === "") return "";
  const count = shown.reduce((sum, group) => sum + group.rows.length, 0);
  return count === 0 ? "No setting matches that." : `${count} ${count === 1 ? "setting" : "settings"} found.`;
}

/**
 * @param {string} name
 * @returns {string}
 */
export function titled(name) {
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/**
 * @param {string} link
 * @returns {string}
 */
export function linkWords(link) {
  return link === "switches.html" ? "Open the Switches page" : link === "/#privacy" ? "Open its page" : "Open Routines";
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function settingsError(reply, status) {
  const said = isObject(reply) && typeof reply.error === "string" ? reply.error.slice(0, 200) : "";
  return said === "" ? `the hub replied ${status}` : said;
}

export const hubDownSays = "The hub isn't answering just now. It may be restarting, so try again in a minute.";

/**
 * @param {number | null} status
 * @returns {boolean}
 */
export function hubDown(status) {
  return status === 502 || status === 503 || status === 504;
}

/**
 * @param {string} what
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function loadWords(what, reply, status) {
  return hubDown(status) ? hubDownSays : `Couldn't load ${what}: ${settingsError(reply, status)}.`;
}
