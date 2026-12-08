// @ts-check

export const settingsQueryMost = 40;
export const settingsFlipSays = "It can be switched by asking Jarvis";
export const settingWord = /^[A-Za-z0-9-]{1,16}$/;

/**
 * @typedef {object} SettingRow
 * @property {string} key
 * @property {string} name
 * @property {string} value
 * @property {boolean} given
 * @property {boolean} on
 * @property {string | null} flip
 * @property {string | null} say
 */

/** @typedef {SettingGroup & { size: number }} ShownGroup */

/**
 * @typedef {object} SettingGroup
 * @property {string} id
 * @property {string} name
 * @property {string} about
 * @property {number} on
 * @property {SettingRow[]} rows
 */

/**
 * @typedef {object} SettingsPage
 * @property {"on" | "chores-off" | "off"} flipping
 * @property {{ on: number, off: number, groups: SettingGroup[] }} hub
 * @property {{ on: number, off: number, ageMs: number, groups: SettingGroup[] } | null} jarvis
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
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000;
}

/**
 * @param {unknown} value
 * @returns {value is SettingRow}
 */
function isRow(value) {
  return isObject(value) && typeof value.key === "string" && /^[A-Z][A-Z0-9_]{1,40}$/.test(value.key) && typeof value.name === "string" && value.name.length > 0 && value.name.length <= 60 && typeof value.value === "string" && settingWord.test(value.value) && typeof value.given === "boolean" && typeof value.on === "boolean" && (value.flip === null || (typeof value.flip === "string" && /^switch-(on|off)-[a-z0-9-]{1,48}$/.test(value.flip))) && (value.say === null || (typeof value.say === "string" && value.say.length > 0 && value.say.length <= 60));
}

/**
 * @param {unknown} value
 * @returns {value is SettingGroup}
 */
function isGroup(value) {
  return isObject(value) && typeof value.id === "string" && /^[a-z-]{1,24}$/.test(value.id) && typeof value.name === "string" && value.name.length > 0 && value.name.length <= 60 && typeof value.about === "string" && value.about.length <= 240 && isCount(value.on) && Array.isArray(value.rows) && value.rows.length <= 200 && value.rows.every(isRow);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSide(value) {
  return isObject(value) && isCount(value.on) && isCount(value.off) && Array.isArray(value.groups) && value.groups.length <= 40 && value.groups.every(isGroup);
}

/**
 * @param {unknown} value
 * @returns {value is SettingsPage}
 */
export function isSettingsPage(value) {
  if (!isObject(value)) return false;
  if (value.flipping !== "on" && value.flipping !== "chores-off" && value.flipping !== "off") return false;
  if (!isSide(value.hub)) return false;
  return value.jarvis === null || (isSide(value.jarvis) && isObject(value.jarvis) && typeof value.jarvis.ageMs === "number" && value.jarvis.ageMs >= 0);
}

/**
 * @param {string} text
 * @returns {string}
 */
function plain(text) {
  return text.toLowerCase().replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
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
 * @param {SettingRow} row
 * @param {SettingGroup} group
 * @param {string} query
 * @returns {boolean}
 */
export function rowMatches(row, group, query) {
  if (query === "") return true;
  const hay = plain(`${row.name} ${row.key} ${group.name} ${valueWords(row)}`);
  const whole = hay.split(" ");
  return query.split(" ").every((word) => (word === "on" || word === "off" ? whole.includes(word) : hay.includes(word)));
}

/**
 * @param {SettingGroup[]} groups
 * @param {string} query
 * @param {"all" | "on" | "off"} only
 * @returns {ShownGroup[]}
 */
export function shownGroups(groups, query, only) {
  return groups
    .map((group) => ({ ...group, size: group.rows.length, rows: group.rows.filter((row) => rowMatches(row, group, query) && (only === "all" || (only === "on") === row.on)) }))
    .filter((group) => group.rows.length > 0);
}

/**
 * @param {SettingRow} row
 * @returns {string}
 */
export function valueWords(row) {
  if (row.value === "unset") return "not set";
  if (row.value === "set") return "set (not shown)";
  return row.given ? row.value : `${row.value} (not set)`;
}

/**
 * @param {ShownGroup} group
 * @param {boolean} narrowed
 * @returns {string}
 */
export function groupWords(group, narrowed) {
  const count = `${group.on} of ${group.size} on`;
  return narrowed ? `${group.rows.length} shown, ${count}` : count;
}

/**
 * @param {{ on: number, off: number }} side
 * @returns {string}
 */
export function countWords(side) {
  return `${side.on} on, ${side.off} off`;
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function agoWords(ms) {
  const minutes = Math.floor(ms / 60_000);
  return minutes < 1 ? "just now" : minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
}

/**
 * @param {SettingRow} row
 * @returns {string}
 */
export function flipWords(row) {
  return row.flip === null || row.say === null ? "" : `${settingsFlipSays}: say "switch ${row.on ? "off" : "on"} ${row.say}".`;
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
