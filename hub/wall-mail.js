// @ts-check

export const mailCaps = { label: 20, why: 200, unread: 1_000_000 };
export const mailAccountIds = ["a", "b"];
export const mailStates = ["ok", "failed", "no-access"];
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;

/**
 * @typedef {{ id: "a" | "b", label: string | null, state: "ok" | "failed" | "no-access", unread: number | null }} MailPageAccount
 * @typedef {{ kind: "mail", source: { state: "ok" | "off" | "failed", why: string | null }, at: string | null, guest: boolean, accounts: MailPageAccount[] }} MailPage
 * @typedef {{ id: "a" | "b", name: string, count: string, words: string, state: string }} MailTile
 * @typedef {{ tiles: MailTile[], total: string, problem: string, guest: string, note: string }} MailView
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
function isTextOrNull(value, most) {
  return value === null || (typeof value === "string" && value.length > 0 && [...value].length <= most && !hidden.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isAccount(value) {
  if (!isObject(value) || typeof value.id !== "string" || !mailAccountIds.includes(value.id) || !isTextOrNull(value.label, mailCaps.label)) return false;
  if (typeof value.state !== "string" || !mailStates.includes(value.state)) return false;
  if (value.state !== "ok") return value.unread === null;
  return typeof value.unread === "number" && Number.isInteger(value.unread) && value.unread >= 0 && value.unread <= mailCaps.unread;
}

/**
 * @param {unknown} value
 * @returns {value is MailPage}
 */
export function isMailPage(value) {
  if (!isObject(value) || value.kind !== "mail" || typeof value.guest !== "boolean") return false;
  if (!isObject(value.source) || !["ok", "off", "failed"].includes(/** @type {string} */ (value.source.state)) || !isTextOrNull(value.source.why, mailCaps.why)) return false;
  if (value.at !== null && (typeof value.at !== "string" || Number.isNaN(Date.parse(value.at)))) return false;
  if (!Array.isArray(value.accounts) || value.accounts.length > mailAccountIds.length || !value.accounts.every(isAccount)) return false;
  if (new Set(value.accounts.map((one) => one.id)).size !== value.accounts.length) return false;
  return !value.guest || value.accounts.length === 0;
}

/**
 * @param {unknown} value
 * @returns {MailPage | null}
 */
export function readMailPage(value) {
  return isMailPage(value) ? value : null;
}

/**
 * @param {number} count
 * @returns {string}
 */
export function countText(count) {
  return count > 999 ? "999+" : String(count);
}

/**
 * @param {MailPage} page
 * @returns {MailView}
 */
export function mailView(page) {
  if (page.guest) return { tiles: [], total: "", problem: "", guest: "Private while guests are here", note: "" };
  const tiles = page.accounts.map((one) => {
    const name = one.label ?? (one.id === "a" ? "First account" : "Second account");
    if (one.state === "no-access") return { id: one.id, name, count: "", words: "Sign out and in again to add Gmail", state: one.state };
    if (one.state === "failed" || one.unread === null) return { id: one.id, name, count: "", words: "Couldn't be read just now", state: "failed" };
    return { id: one.id, name, count: countText(one.unread), words: one.unread === 0 ? "Nothing unread" : one.unread === 1 ? "unread email" : "unread emails", state: one.state };
  });
  const counted = page.accounts.filter((one) => one.state === "ok" && one.unread !== null);
  const sum = counted.reduce((all, one) => all + (one.unread ?? 0), 0);
  const total = counted.length > 1 ? `${countText(sum)} unread in all` : "";
  const problem = page.source.state === "failed" ? (page.source.why ?? "The email couldn't be read") : "";
  const at = page.at === null ? "" : new Date(page.at).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return { tiles, total, problem, guest: "", note: `Counts only, from the inbox. Read-only, from Gmail${at === "" ? "" : ` at ${at}`}.` };
}
