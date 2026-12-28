// @ts-check
import { problemWords } from "./calendar-card.js";

export const cardMessagesMost = 15;
const hidden = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]/u;

/**
 * @typedef {{ id?: string, from: string | null, subject: string | null, at: string | null }} MailItem
 * @typedef {{ id: "a" | "b", label: string | null, state: "ok" | "failed" | "no-access", why: string | null, unread: number | null, messages: MailItem[], more: number }} MailAccount
 * @typedef {{ source: { state: string, why: string | null }, at: string | null, accounts: MailAccount[] }} MailReply
 * @typedef {{ id: "a" | "b", name: string, badge: string, chosen: boolean }} MailTab
 * @typedef {{ id?: string, from: string, subject: string, when: string }} MailLine
 * @typedef {{ tabs: MailTab[], chosen: "a" | "b" | null, lines: MailLine[], more: string, problem: string, empty: string, addGmail: boolean }} MailCardView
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
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isItem(value) {
  return isObject(value) && (value.id === undefined || (typeof value.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value.id))) && isTextOrNull(value.from, 60) && isTextOrNull(value.subject, 100) && (value.at === null || (typeof value.at === "string" && !Number.isNaN(Date.parse(value.at))));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isAccount(value) {
  return isObject(value) && (value.id === "a" || value.id === "b") && isTextOrNull(value.label, 20) && (value.state === "ok" || value.state === "failed" || value.state === "no-access") && isTextOrNull(value.why, 200) && (value.unread === null || isCount(value.unread)) && isCount(value.more) && Array.isArray(value.messages) && value.messages.length <= cardMessagesMost && value.messages.every(isItem);
}

/**
 * @param {unknown} value
 * @returns {value is MailReply}
 */
export function isMailReply(value) {
  if (!isObject(value) || !isObject(value.source) || typeof value.source.state !== "string" || !isTextOrNull(value.source.why, 200)) return false;
  if (value.at !== null && (typeof value.at !== "string" || Number.isNaN(Date.parse(value.at)))) return false;
  return Array.isArray(value.accounts) && value.accounts.length <= 2 && value.accounts.every(isAccount) && new Set(value.accounts.map((one) => one.id)).size === value.accounts.length;
}

/**
 * @param {string | null} at
 * @param {number} now
 * @returns {string}
 */
export function mailWhen(at, now) {
  if (at === null) return "";
  const ms = Date.parse(at);
  const ago = Math.max(0, now - ms);
  if (ago < 60_000) return "now";
  if (ago < 3_600_000) return `${Math.floor(ago / 60_000)} min`;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
  if (day.format(new Date(ms)) === day.format(new Date(now))) return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" }).format(new Date(ms));
}

/**
 * @param {MailReply} reply
 * @param {"a" | "b" | null} wanted
 * @param {number} now
 * @returns {MailCardView}
 */
export function mailCard(reply, wanted, now) {
  const chosenAccount = reply.accounts.find((one) => one.id === wanted) ?? reply.accounts[0] ?? null;
  const tabs = reply.accounts.map((one) => ({ id: one.id, name: one.label ?? (one.id === "a" ? "First" : "Second"), badge: one.state === "ok" && one.unread !== null ? (one.unread > 999 ? "999+" : String(one.unread)) : one.state === "no-access" ? "!" : "?", chosen: one.id === chosenAccount?.id }));
  if (chosenAccount === null) return { tabs, chosen: null, lines: [], more: "", problem: problemWords(reply.source.why ?? "No Google account is signed in yet"), empty: "", addGmail: false };
  const lines = chosenAccount.messages.map((one) => ({ ...(one.id === undefined ? {} : { id: one.id }), from: one.from ?? "(No sender)", subject: one.subject ?? "(No subject)", when: mailWhen(one.at, now) }));
  const problem = chosenAccount.state === "ok" ? "" : problemWords(chosenAccount.why ?? "This account couldn't be read just now");
  const empty = chosenAccount.state === "ok" && chosenAccount.unread === 0 ? "Nothing unread in the inbox." : "";
  return { tabs, chosen: chosenAccount.id, lines, more: chosenAccount.more > 0 ? `+ ${chosenAccount.more} more unread` : "", problem, empty, addGmail: chosenAccount.state === "no-access" && /tick every box$/.test(chosenAccount.why ?? "") && !/older, wider Gmail permission/.test(chosenAccount.why ?? "") };
}

/**
 * @param {MailTab} tab
 * @returns {string}
 */
export function mailTabNote(tab) {
  return tab.badge === "!" ? "needs signing in again" : tab.badge === "?" ? "couldn't be read" : `${tab.badge} unread`;
}

/**
 * @param {MailTab} tab
 * @returns {string}
 */
export function mailTabWords(tab) {
  return `${tab.name} \u00b7 ${mailTabNote(tab)}`;
}

/**
 * @param {MailReply} reply
 * @returns {number | null}
 */
export function mailUnread(reply) {
  const known = reply.accounts.flatMap((one) => (one.state === "ok" && one.unread !== null ? [one.unread] : []));
  return known.length === 0 ? null : known.reduce((sum, one) => sum + one, 0);
}

/**
 * @param {MailReply | { hidden: string }} reply
 * @param {number} now
 * @returns {import("./home-tiles.js").Part[]}
 */
export function mailTile(reply, now) {
  if ("hidden" in reply) return [{ is: "line", text: reply.hidden }];
  const { tabs, problem } = mailCard(reply, null, now);
  if (tabs.length === 0) return [{ is: "look", text: problem }];
  const unread = mailUnread(reply);
  const broken = tabs.filter((tab) => tab.badge === "!" || tab.badge === "?").map((tab) => `${tab.name} ${mailTabNote(tab)}`);
  const each = tabs.filter((tab) => tab.badge !== "!" && tab.badge !== "?").map((tab) => `${tab.name} ${tab.badge}`);
  return [
    ...(unread === null ? [] : [/** @type {import("./home-tiles.js").Part} */ ({ is: "big", text: String(unread), unit: "unread" })]),
    ...(tabs.length < 2 || each.length === 0 ? [] : [/** @type {import("./home-tiles.js").Part} */ ({ is: "line", text: each.join(" \u00b7 ") })]),
    ...broken.map((text) => /** @type {import("./home-tiles.js").Part} */ ({ is: "look", text })),
  ];
}
