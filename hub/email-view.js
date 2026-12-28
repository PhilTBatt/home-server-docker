// @ts-check
import { londonClock, londonDay } from "./london.js";
import { mailWhen } from "./mail-card.js";

export const kindWords = /** @type {const} */ ({ bill: "Bill", tax: "Tax", government: "Government", insurance: "Insurance", home: "Home", car: "Car", health: "Health", parcel: "Parcel", booking: "Booking", ticket: "Ticket", work: "Work", person: "Person", account: "Account", other: "" });
export const lookStates = /** @type {const} */ (["never", "counting", "counted", "running", "stopped", "done", "failed"]);
export const keyPattern = /^[ab]-[A-Za-z0-9_-]{1,64}$/;
export const idPattern = /^[A-Za-z0-9_-]{1,80}$/;
export const importantMost = 30;
export const wantMost = 600;
export const replyMost = 4000;
export const secretLine = "A security message: open it to read it";
export const secretInsideLine = "It has a code or a password in it, so it's not summed up: open it to read it";
export const notReadWords = "The hub couldn't read this one: it's too big or too tangled. Open it in Gmail to read it.";
export const noHeadsWords = "Gmail couldn't be read just now, so who sent some of these isn't shown.";
export const hiddenWords = /** @type {const} */ ({ guest: "Hidden while guests are here.", locked: "Hidden while the hub's locked down." });
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const shortMost = 2_000;
const longMost = 400_000;
const unseen = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]/gu;
const unseenButLines = /(?![\n\t])[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]/gu;

/**
 * @typedef {"a" | "b"} AccountId
 * @typedef {keyof typeof kindWords} Kind
 * @typedef {{ id: AccountId, label: string | null, ready: boolean, why: string | null }} Account
 * @typedef {{ state: (typeof lookStates)[number], why: string | null, counted: number | null, heads: number | null, costMostUsd: number | null, minutesAbout: number | null, done: number, total: number | null, asked: number, spentUsd: number, skipped: number, skippedWhy: "most" | "cost" | null, finishedAt: string | null }} Look
 * @typedef {{ key: string, from: string | null, address: string | null, subject: string | null, at: string | null, kind: Kind, line: string | null, doBy: string | null, waiting: boolean, secret: boolean, warn: string | null, remindAt: string | null, proved: boolean, stopped: boolean }} Item
 * @typedef {{ key: string, from: string | null, address: string | null, subject: string | null, at: string | null, secret: boolean, proved: boolean, openedAt: string }} Lately
 * @typedef {{ key: string, from: string | null, address: string | null, subject: string | null, at: string | null, why: string }} Warned
 * @typedef {{ id: string, to: string | null, subject: string | null, state: "writing" | "ready" | "failed", why: string | null }} Waiting
 * @typedef {{ id: string, what: "stopped" | "archived" | "not-important" | "done", name: string | null, count: number, at: string, until: string }} Undo
 * @typedef {{ id: AccountId, label: string | null, since: string | null, why: string | null }} Late
 * @typedef {{ id: AccountId, label: string | null, from: string, until: string }} Missed
 * @typedef {{ id: AccountId, label: string | null, count: number, since: string }} Unread
 * @typedef {{ what: "judged" | "key" | "undo" | "stopped", at: string }} Aside
 * @typedef {{ on: true, jarvis: boolean, accounts: Account[], look: Look, important: Item[], importantOf: number, lately: number, warned: Warned[], drafts: Waiting[], undo: Undo[], undoMore: number, late: Late[], missed: Missed[], forClaude: number, unread: Unread[], aside: Aside[], signedOut?: AccountId[] }} EmailReply
 * @typedef {{ words: string, host: string, address: string, hides: string | null }} Link
 * @typedef {{ key: string, from: string | null, address: string | null, domain: string | null, checked: "passed" | "failed" | "not-checked", to: AccountId, label: string | null, subject: string | null, at: string | null, inbox: boolean, secret: boolean, warn: string | null, readable: boolean, text: string, cut: boolean, hiddenWords: number, attachments: number, pictures: number, links: Link[], gmail: string | null, unsubscribe: "one-press" | "archive-only", replyTo: string | null, replyNote: string | null }} Message
 * @typedef {{ what: "date" | "booking" | "bill" | "code", title: string, date: string | null, time: string | null, until: string | null, place: string | null, amount: string | null, code: string | null, remind: string | null, calendar: string | null }} Pulled
 * @typedef {{ id: string, name: string | null, address: string | null, aMonth: number, unopened: number, total: number, stop: "one-press" | "archive-only", suspicious: boolean, proved: boolean, archiving?: { count: number, left: number, going: boolean } }} Sender
 * @typedef {{ id: string, name: string | null, address: string | null, proved: boolean, how: "asked" | "archive-only", at: string, archivedSince: number }} Stopped
 * @typedef {{ ready: boolean, why: string | null, senders: Sender[], stopped: Stopped[] }} SendersReply
 * @typedef {{ id: string, key: string, state: "writing" | "ready" | "failed", why: string | null, to: string | null, toNote: string | null, subject: string | null, text: string | null, notes: string[] }} Draft
 * @typedef {{ yes: string, account: string, to: string, subject: string, text: string }} Ready
 * @typedef {"count" | "start" | "not-now" | "stop" | "again"} LookPress
 * @typedef {{ place: "card" | "fold", line: string, why: string, bar: { done: number, total: number } | null, presses: LookPress[], finished: string }} LookView
 */

export const pressWords = /** @type {const} */ ({ count: "Look through my email", start: "Start", "not-now": "Not now", stop: "Stop", again: "Look again" });

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
export function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} [most]
 * @returns {value is string}
 */
function isWords(value, most = shortMost) {
  return typeof value === "string" && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWordsOrNull(value) {
  return value === null || isWords(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWhen(value) {
  return typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWhenOrNull(value) {
  return value === null || isWhen(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isDayOrNull(value) {
  return value === null || (typeof value === "string" && dayPattern.test(value) && new Date(Date.parse(`${value}T12:00:00Z`) || 0).toISOString().startsWith(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTimeOrNull(value) {
  return value === null || (typeof value === "string" && timePattern.test(value));
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isAmount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100_000_000;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isAmountOrNull(value) {
  return value === null || isAmount(value);
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return isAmount(value) && Number.isInteger(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCountOrNull(value) {
  return value === null || isCount(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isKey(value) {
  return typeof value === "string" && keyPattern.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isId(value) {
  return typeof value === "string" && idPattern.test(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @param {(one: unknown) => boolean} each
 * @returns {boolean}
 */
function isList(value, most, each) {
  return Array.isArray(value) && value.length <= most && value.every(each);
}

/**
 * @param {unknown} value
 * @param {string} start
 * @returns {boolean}
 */
function isAtOrNull(value, start) {
  return value === null || (isWords(value, 4_000) && value.startsWith(start));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isAccount(value) {
  return isObject(value) && (value.id === "a" || value.id === "b") && isWordsOrNull(value.label) && typeof value.ready === "boolean" && isWordsOrNull(value.why);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isLook(value) {
  return isObject(value) && /** @type {readonly unknown[]} */ (lookStates).includes(value.state) && isWordsOrNull(value.why) && isCountOrNull(value.counted) && isCountOrNull(value.heads) && isAmountOrNull(value.costMostUsd) && isAmountOrNull(value.minutesAbout) && isCount(value.done) && isCountOrNull(value.total) && isCount(value.asked) && isAmount(value.spentUsd) && isCount(value.skipped) && (value.skippedWhy === null || value.skippedWhy === "most" || value.skippedWhy === "cost") && isWhenOrNull(value.finishedAt);
}

/**
 * @param {Record<string, unknown>} value
 * @returns {boolean}
 */
function isFromSomeone(value) {
  return isKey(value.key) && isWordsOrNull(value.from) && isWordsOrNull(value.address) && isWordsOrNull(value.subject) && isWhenOrNull(value.at);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isItem(value) {
  return isObject(value) && isFromSomeone(value) && typeof value.kind === "string" && Object.hasOwn(kindWords, value.kind) && isWordsOrNull(value.line) && isDayOrNull(value.doBy) && typeof value.waiting === "boolean" && typeof value.secret === "boolean" && isWordsOrNull(value.warn) && isWhenOrNull(value.remindAt) && typeof value.proved === "boolean" && typeof value.stopped === "boolean";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWaiting(value) {
  return isObject(value) && isId(value.id) && isWordsOrNull(value.to) && isWordsOrNull(value.subject) && (value.state === "writing" || value.state === "ready" || value.state === "failed") && isWordsOrNull(value.why);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isUndo(value) {
  return isObject(value) && isId(value.id) && (value.what === "stopped" || value.what === "archived" || value.what === "not-important" || value.what === "done") && isWordsOrNull(value.name) && isCount(value.count) && isWhen(value.at) && isWhen(value.until);
}

/**
 * @param {unknown} value
 * @returns {value is EmailReply}
 */
export function isEmailReply(value) {
  return isObject(value) && value.on === true && typeof value.jarvis === "boolean" && isList(value.accounts, 2, isAccount) && (value.signedOut === undefined || isList(value.signedOut, 2, (one) => one === "a" || one === "b")) && isLook(value.look) && isList(value.important, importantMost, isItem) && isCount(value.importantOf) && isCount(value.lately) && isList(value.warned, 5, (one) => isObject(one) && isFromSomeone(one) && isWords(one.why)) && isList(value.drafts, 20, isWaiting) && isList(value.undo, 10, isUndo) && isCount(value.undoMore) && isList(value.late, 2, isLate) && isList(value.missed, 2, isMissed) && isCount(value.forClaude) && isList(value.unread, 2, isUnread) && isList(value.aside, 4, isAside);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isLate(value) {
  return isObject(value) && (value.id === "a" || value.id === "b") && isWordsOrNull(value.label) && isWhenOrNull(value.since) && isWordsOrNull(value.why);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isMissed(value) {
  return isObject(value) && (value.id === "a" || value.id === "b") && isWordsOrNull(value.label) && isWhen(value.from) && isWhen(value.until);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isUnread(value) {
  return isObject(value) && (value.id === "a" || value.id === "b") && isWordsOrNull(value.label) && isCount(value.count) && isWhen(value.since);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isAside(value) {
  return isObject(value) && (value.what === "judged" || value.what === "key" || value.what === "undo" || value.what === "stopped") && isWhen(value.at);
}

/**
 * @param {unknown} value
 * @returns {value is { undo: Undo[] }}
 */
export function isUndoList(value) {
  return isObject(value) && isList(value.undo, 25_000, isUndo);
}

/**
 * @param {unknown} value
 * @returns {value is { mail: Lately[] }}
 */
export function isLately(value) {
  return isObject(value) && isList(value.mail, 20, (one) => isObject(one) && isFromSomeone(one) && typeof one.secret === "boolean" && typeof one.proved === "boolean" && isWhen(one.openedAt));
}

/**
 * @param {unknown} reply
 * @param {string} answer
 * @returns {string | null}
 */
export function toldKey(reply, answer) {
  if (!isObject(reply) || !isList(reply.told, 5, (one) => isObject(one) && isKey(one.key) && isWords(one.say) && isWhen(one.at))) return null;
  const said = oneLine(answer);
  return /** @type {{ say: string, key: string }[]} */ (reply.told).find((one) => oneLine(one.say) !== "" && said.includes(oneLine(one.say)))?.key ?? null;
}

/**
 * @param {string} hash
 * @returns {string | null}
 */
export function emailLinkIn(hash) {
  return /^#calendar\/email\/([0-9a-f]{8})$/.exec(hash)?.[1] ?? null;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isLink(value) {
  return isObject(value) && isWords(value.words) && isWords(value.host) && isWords(value.address, 20_000) && isWordsOrNull(value.hides);
}

/**
 * @param {unknown} value
 * @returns {value is Message}
 */
export function isMessage(value) {
  if (!isObject(value) || !isFromSomeone(value) || !isWordsOrNull(value.domain) || (value.checked !== "passed" && value.checked !== "failed" && value.checked !== "not-checked") || (value.to !== "a" && value.to !== "b") || !isWordsOrNull(value.label)) return false;
  if (typeof value.inbox !== "boolean" || typeof value.secret !== "boolean" || !isWordsOrNull(value.warn) || typeof value.readable !== "boolean" || !isWords(value.text, longMost) || typeof value.cut !== "boolean" || !isCount(value.hiddenWords) || !isCount(value.attachments) || !isCount(value.pictures) || !isList(value.links, 2_000, isLink)) return false;
  return isAtOrNull(value.gmail, "https://mail.google.com/") && (value.unsubscribe === "one-press" || value.unsubscribe === "archive-only") && isWordsOrNull(value.replyTo) && isWordsOrNull(value.replyNote);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPulledItem(value) {
  return isObject(value) && (value.what === "date" || value.what === "booking" || value.what === "bill" || value.what === "code") && isWords(value.title) && isDayOrNull(value.date) && isTimeOrNull(value.time) && isTimeOrNull(value.until) && isWordsOrNull(value.place) && isWordsOrNull(value.amount) && isWordsOrNull(value.code) && isWhenOrNull(value.remind) && isAtOrNull(value.calendar, "https://calendar.google.com/");
}

/**
 * @param {unknown} value
 * @returns {value is { items: Pulled[] }}
 */
export function isPulled(value) {
  return isObject(value) && isList(value.items, 20, isPulledItem);
}

/**
 * @param {unknown} value
 * @returns {value is { pictures: { id: string, alt: string | null }[] }}
 */
export function isPictures(value) {
  return isObject(value) && isList(value.pictures, 50, (one) => isObject(one) && isId(one.id) && isWordsOrNull(one.alt));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSender(value) {
  return isObject(value) && isId(value.id) && isWordsOrNull(value.name) && isWordsOrNull(value.address) && isAmount(value.aMonth) && isCount(value.unopened) && isCount(value.total) && (value.stop === "one-press" || value.stop === "archive-only") && typeof value.suspicious === "boolean" && typeof value.proved === "boolean" && (value.archiving === undefined || (isObject(value.archiving) && isCount(value.archiving.count) && isCount(value.archiving.left) && typeof value.archiving.going === "boolean"));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStopped(value) {
  return isObject(value) && isId(value.id) && isWordsOrNull(value.name) && isWordsOrNull(value.address) && typeof value.proved === "boolean" && (value.how === "asked" || value.how === "archive-only") && isWhen(value.at) && isCount(value.archivedSince);
}

/**
 * @param {unknown} value
 * @returns {value is SendersReply}
 */
export function isSenders(value) {
  return isObject(value) && typeof value.ready === "boolean" && isWordsOrNull(value.why) && isList(value.senders, 100, isSender) && isList(value.stopped, 1_000, isStopped);
}

/**
 * @param {unknown} value
 * @returns {value is Draft}
 */
export function isDraft(value) {
  return isObject(value) && isId(value.id) && isKey(value.key) && (value.state === "writing" || value.state === "ready" || value.state === "failed") && isWordsOrNull(value.why) && isWordsOrNull(value.to) && isWordsOrNull(value.toNote) && isWordsOrNull(value.subject) && (value.text === null || isWords(value.text, longMost)) && isList(value.notes, 100, (one) => isWords(one)) && (value.state !== "ready" || (typeof value.to === "string" && value.to !== "" && typeof value.text === "string"));
}

/**
 * @param {unknown} value
 * @returns {value is Ready}
 */
export function isReady(value) {
  return isObject(value) && isWords(value.yes, 200) && value.yes !== "" && isWords(value.account) && isWords(value.to) && value.to !== "" && isWords(value.subject) && isWords(value.text, longMost) && value.text !== "";
}

/**
 * @param {string | null} text
 * @returns {string}
 */
export function oneLine(text) {
  return text === null ? "" : text.replace(/[\n\r\t\v\f\u0085\u2028\u2029]/g, " ").replace(unseen, "").replace(/\s+/g, " ").trim();
}

/**
 * @param {string} text
 * @returns {string}
 */
export function manyLines(text) {
  return text.replace(/\r\n?/g, "\n").replace(unseenButLines, "").replace(/\n{4,}/g, "\n\n\n").trim();
}

/**
 * @param {string} day
 * @param {string} time
 * @returns {number}
 */
export function londonAt(day, time) {
  const guess = Date.parse(`${day}T${time}:00Z`);
  return guess - (Date.parse(`${londonDay(guess)}T${londonClock(guess)}:00Z`) - guess);
}

/**
 * @param {string} day
 * @param {number} by
 * @returns {string}
 */
function daysOn(day, by) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
}

/**
 * @param {number} now
 * @param {string | null} [doBy]
 * @returns {{ id: string, name: string, at: number }[]}
 */
export function remindTimes(now, doBy = null) {
  const today = londonDay(now);
  const tonight = [londonAt(today, "19:00"), londonAt(today, "21:00")].find((at) => at - now >= 15 * 60_000);
  const usual = [...(tonight === undefined ? [] : [{ id: "tonight", name: "Tonight", at: tonight }]), { id: "tomorrow", name: "Tomorrow", at: londonAt(daysOn(today, 1), "09:00") }, { id: "week", name: "In a week", at: londonAt(daysOn(today, 7), "09:00") }];
  if (doBy === null || doBy < today) return usual;
  const before = daysOn(doBy, -1);
  const day = londonDay(usual[usual.length - 1].at);
  const kept = usual.filter((one) => londonDay(one.at) <= doBy);
  const offered = before <= daysOn(today, 1) || before === day ? kept : [...kept, { id: "before", name: "The day before", at: londonAt(before, "09:00") }].sort((a, b) => a.at - b.at);
  return offered.length > 0 ? offered : [{ id: "hour", name: "In an hour", at: now + 60 * 60_000 }];
}

/**
 * @param {string} typed
 * @param {number} now
 * @returns {number | null}
 */
export function pickedTime(typed, now) {
  const found = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(typed);
  if (found === null || !isDayOrNull(found[1]) || !isTimeOrNull(found[2])) return null;
  const at = londonAt(found[1], found[2]);
  return at > now ? at : null;
}

/**
 * @param {number} at
 * @param {number} now
 * @returns {string}
 */
export function dayAndTime(at, now) {
  const year = londonDay(at).slice(0, 4) === londonDay(now).slice(0, 4) ? {} : { year: /** @type {const} */ ("numeric") };
  return `${new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", ...year }).format(new Date(at)).replace(",", "")}, ${londonClock(at)}`;
}

/**
 * @param {string | null} at
 * @param {number} now
 * @returns {string}
 */
export function cameWhen(at, now) {
  if (at === null) return "";
  const year = londonDay(Date.parse(at)).slice(0, 4);
  return year === londonDay(now).slice(0, 4) ? mailWhen(at, now) : `${new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" }).format(new Date(at))} ${year}`;
}

/**
 * @param {string} day
 * @param {number} now
 * @param {"long" | "short"} [month]
 * @returns {string}
 */
function dayWords(day, now, month = "long") {
  const year = day.slice(0, 4) === londonDay(now).slice(0, 4) ? {} : { year: /** @type {const} */ ("numeric") };
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month, ...year }).format(new Date(`${day}T12:00:00Z`));
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} [many]
 * @returns {string}
 */
export function countWords(count, one, many = `${one}s`) {
  return `${count.toLocaleString("en-GB")} ${count === 1 ? one : many}`;
}

/**
 * @param {string | null} name
 * @param {string | null} address
 * @returns {string}
 */
export function whoWords(name, address) {
  return oneLine(name) || oneLine(address) || "(No sender)";
}

/**
 * @param {Pick<Item, "from" | "address" | "subject">} one
 * @returns {boolean}
 */
function noHead(one) {
  return one.from === null && one.address === null && one.subject === null;
}

/**
 * @param {Pick<EmailReply, "important" | "warned">} reply
 * @returns {boolean}
 */
export function headsMissing(reply) {
  return reply.warned.some(noHead) || reply.important.some((one) => !one.secret && noHead(one));
}

/**
 * @param {Account[]} accounts
 * @param {ReadonlyMap<AccountId, string>} names
 * @param {readonly AccountId[]} [read]
 * @returns {string}
 */
export function signedOutWords(accounts, names, read = []) {
  if (accounts.length !== 1) return "";
  const id = accounts[0].id === "a" ? "b" : "a";
  if (!names.has(id) && !read.includes(id)) return "";
  return `${accountWords({ id, label: names.get(id) ?? null })} isn't signed in, so its email isn't looked through.`;
}

/**
 * @param {Pick<Account, "id" | "label">} account
 * @returns {string}
 */
export function accountWords(account) {
  return oneLine(account.label) || (account.id === "a" ? "Your first account" : "Your second account");
}

/**
 * @param {Pick<Account, "id" | "label" | "why">} account
 * @returns {string}
 */
export function needWords(account) {
  const why = oneLine(account.why).replace(/\.$/, "") || "it needs signing in again before the hub can open its email";
  return oneLine(account.label) === "" && /^the (first|second) google account /i.test(why) ? `${why.charAt(0).toUpperCase()}${why.slice(1)}.` : `${accountWords(account)}: ${why}.`;
}

/**
 * @param {Pick<Item, "from" | "address" | "subject" | "proved">} one
 * @returns {string}
 */
function provedName(one) {
  if (one.from === null && one.address === null) return "An email";
  return one.proved ? whoWords(one.from, one.address) : oneLine((one.address ?? "").slice((one.address ?? "").lastIndexOf("@") + 1)) || "An email";
}

/**
 * @param {Item} item
 * @param {number} now
 * @param {boolean} [answered]
 * @returns {{ key: string, from: string, line: string, when: string, kind: string, by: { text: string, late: boolean } | null, waiting: boolean, answered: boolean, note: string, warn: string, remind: string, doBy: string | null }}
 */
export function itemRow(item, now, answered = false) {
  const late = item.doBy !== null && item.doBy < londonDay(now);
  const hushed = item.secret && item.line !== secretInsideLine;
  return {
    key: item.key,
    from: hushed ? provedName(item) : noHead(item) ? "An email" : whoWords(item.from, item.address),
    line: hushed ? secretLine : oneLine(item.line) || oneLine(item.subject) || (noHead(item) ? "" : "(No subject)"),
    when: cameWhen(item.at, now),
    kind: hushed ? "" : kindWords[item.kind],
    by: item.doBy === null ? null : { text: `${late ? "Was due" : "By"} ${dayWords(item.doBy, now)}`, late },
    waiting: item.waiting && !answered,
    answered,
    note: item.stopped ? "Archived, since you stopped them" : "",
    warn: oneLine(item.warn),
    remind: item.remindAt === null ? "" : `I'll remind you ${dayAndTime(Date.parse(item.remindAt), now)}`,
    doBy: item.doBy,
  };
}

/**
 * @param {number} shown
 * @param {number} all
 * @returns {string}
 */
export function moreWords(shown, all) {
  return all > shown && shown > 0 ? `${shown.toLocaleString("en-GB")} of ${all.toLocaleString("en-GB")}: more come up as you clear these.` : "";
}

/**
 * @param {Lately} one
 * @param {number} now
 * @returns {{ key: string, from: string, subject: string, when: string }}
 */
export function latelyRow(one, now) {
  return { key: one.key, from: one.secret ? provedName(one) : whoWords(one.from, one.address), subject: one.secret ? secretLine : oneLine(one.subject) || "(No subject)", when: cameWhen(one.at, now) };
}

/**
 * @param {Item[]} before
 * @param {Item[]} now
 * @param {(key: string) => boolean} stays
 * @returns {Item[]}
 */
export function inPlace(before, now, stays) {
  const fresh = new Map(now.map((one) => [one.key, one]));
  const was = new Set(before.map((one) => one.key));
  return [...before.flatMap((one) => fresh.get(one.key) ?? (stays(one.key) ? [one] : [])), ...now.filter((one) => !was.has(one.key))].slice(0, importantMost);
}

/**
 * @param {Warned} one
 * @param {number} now
 * @returns {{ key: string, from: string, address: string, why: string, when: string }}
 */
export function warnedRow(one, now) {
  return { key: one.key, from: noHead(one) ? "An email" : whoWords(one.from, one.address), address: oneLine(one.address), why: oneLine(one.why), when: cameWhen(one.at, now) };
}

/**
 * @param {number} usd
 * @returns {string}
 */
export function spentWords(usd) {
  if (usd === 0) return "$0";
  return usd < 0.01 ? "under $0.01" : `$${usd.toFixed(2)}`;
}

/**
 * @param {number} usd
 * @returns {string}
 */
export function mostWords(usd) {
  return `$${(Math.ceil(usd * 100 - 1e-6) / 100).toFixed(2)}`;
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function aboutWords(minutes) {
  if (minutes < 1.5) return "About a minute";
  if (minutes < 90) return `About ${Math.round(minutes)} minutes`;
  return `About ${Math.round(minutes / 30) / 2} hours`;
}

/**
 * @param {Look} look
 * @param {{ jarvis: boolean, notNow: boolean, now: number }} given
 * @returns {LookView}
 */
export function lookView(look, given) {
  const why = oneLine(look.why);
  const many = look.heads ?? look.counted;
  const all = many === null ? "your email" : countWords(many, "email");
  const which = "everything unread for two years, what you'd opened in the last six months, and older ones about renewals, bookings and the like";
  const share = look.total === null || look.total === 0 ? null : Math.min(99, Math.floor((look.done / look.total) * 100));
  const cost = look.asked === 0 ? "None sent to Claude yet." : `${look.asked.toLocaleString("en-GB")} sent to Claude, ${spentWords(look.spentUsd)} so far.`;
  const plain = { place: /** @type {const} */ ("card"), why, bar: null, finished: "" };
  if (look.state === "counting") return { ...plain, line: "Counting...", presses: [] };
  if (look.state === "counted" && look.counted === 0) return { ...plain, line: "There's no email to look through.", presses: ["count"] };
  if (look.state === "counted" && look.counted !== null && !given.notNow) {
    const about = look.minutesAbout === null ? "" : aboutWords(look.minutesAbout);
    const most = look.costMostUsd === null ? "" : `${mostWords(look.costMostUsd)} of Claude at most`;
    const both = [about, most].filter((one) => one !== "").join(", and ");
    return { ...plain, line: `${countWords(look.counted, "email")} over two years. It goes through ${look.heads === null || look.heads >= look.counted ? "all of them" : `${look.heads.toLocaleString("en-GB")}: ${which}`}.${both === "" ? "" : ` ${both}.`} You can close this.`, why: why !== "" ? why : given.jarvis ? "" : "Jarvis isn't running, and he does the reading: start him first.", presses: ["start", "not-now"] };
  }
  if (look.state === "running") return { ...plain, line: `${share === null ? `Looking through ${all}` : `${share}% of the way through ${all}`}. ${cost}`, bar: look.total === null || look.total === 0 ? null : { done: Math.min(look.done, look.total), total: look.total }, presses: ["stop"] };
  const again = look.total === null || look.total === 0 ? /** @type {const} */ (["count"]) : /** @type {const} */ (["start", "again"]);
  if (look.state === "stopped") return { ...plain, line: `${share === null ? "Stopped" : `Stopped ${share}% of the way through ${all}`}.${again[0] === "start" ? " Start carries on from there." : ""}`, presses: [...again] };
  if (look.state === "failed") return { ...plain, line: `It couldn't finish looking.${again[0] === "start" ? " Start carries on from where it got to." : ""}`, presses: [...again] };
  const skipped = look.skipped === 0 ? "" : ` ${look.skipped.toLocaleString("en-GB")} less likely ${look.skipped === 1 ? "one wasn't" : "ones weren't"}, since ${look.skippedWhy === "cost" ? "it had spent the most it said it would" : "that's as many as one look sends"}: the hub's own rules judged ${look.skipped === 1 ? "it" : "them"}.`;
  if (look.state === "done") return { place: "fold", line: `${look.heads === null || look.counted === null || look.heads >= look.counted ? `Went through ${all}.` : `Went through ${look.heads.toLocaleString("en-GB")} of your ${countWords(look.counted, "email")}: ${which}.`} ${look.asked === 0 ? "None were sent to Claude." : `${look.asked.toLocaleString("en-GB")} sent to Claude, ${spentWords(look.spentUsd)}.`}${skipped}`, why, bar: null, presses: ["again"], finished: [look.finishedAt === null ? "" : dayAndTime(Date.parse(look.finishedAt), given.now), why === "" ? "" : "not all of it"].filter((one) => one !== "").join(" \u00b7 ") };
  return { ...plain, line: "Finds what matters: bills, bookings, people waiting for an answer. It goes through everything unread for two years, and what you've opened in the last six months. It counts first and says what it'll cost, and nothing starts until you say.", presses: ["count"] };
}

/**
 * @param {EmailReply} reply
 * @returns {boolean}
 */
export function stillGoing(reply) {
  return reply.look.state === "counting" || reply.look.state === "running" || reply.drafts.some((one) => one.state === "writing");
}

/**
 * @param {Waiting} one
 * @returns {{ id: string, words: string, under: string, open: boolean }}
 */
export function draftRow(one) {
  const about = [one.to === null ? "" : `To ${oneLine(one.to)}`, oneLine(one.subject)].filter((part) => part !== "").join(" · ");
  if (one.state === "ready") return { id: one.id, words: "Jarvis wrote a reply: read it", under: about, open: true };
  if (one.state === "writing") return { id: one.id, words: "A reply's being written...", under: about, open: false };
  return { id: one.id, words: "A reply couldn't be written", under: [oneLine(one.why), about].filter((part) => part !== "").join(" · "), open: true };
}

/**
 * @param {Undo} one
 * @param {number} now
 * @returns {{ id: string, words: string, under: string }}
 */
export function undoRow(one, now) {
  const name = oneLine(one.name);
  const words = one.what === "stopped" ? `Stopped ${name || "a sender"}` : one.what === "not-important" || one.what === "done" ? `${one.what === "done" ? "Done" : "Not important"}${name === "" ? "" : `: ${name}`}` : `Archived ${countWords(one.count, "email")}${name === "" ? "" : ` from ${name}`}`;
  return { id: one.id, words, under: `${cameWhen(one.at, now)} · can be undone until ${dayWords(londonDay(Date.parse(one.until)), now, "short")}` };
}

/**
 * @param {Look} look
 * @returns {string}
 */
function lookAgainWords(look) {
  if (look.state === "done") return "Press Look again, inside Looked through my email, to go through it.";
  return look.state === "stopped" || look.state === "failed" ? "Press Look again to go through it." : "Press Look through my email to go through it.";
}

/**
 * @param {EmailReply} reply
 * @param {ReadonlyMap<AccountId, string>} names
 * @param {number} now
 * @returns {string[]}
 */
export function noteWords(reply, names, now) {
  const { look } = reply;
  const named = (/** @type {{ id: AccountId, label: string | null }} */ one) => accountWords({ id: one.id, label: one.label ?? names.get(one.id) ?? null });
  const on = (/** @type {string} */ at) => dayWords(londonDay(Date.parse(at)), now);
  const late = reply.late.filter((one) => reply.accounts.some((account) => account.id === one.id && account.ready)).map((one) => {
    const why = oneLine(one.why).replace(/\.$/, "");
    return `${named(one)} hasn't been read properly${one.since === null ? "" : ` since ${dayAndTime(Date.parse(one.since), now)}`}, so what's come since isn't here.${why === "" ? "" : ` ${why}.`}`;
  });
  const missed = reply.missed.map((one) => `Email that came to ${named(one)} from ${on(one.from)} to ${on(one.until)} wasn't gone through: the hub hadn't read it for over 60 days. ${lookAgainWords(look)}`);
  const waits = reply.forClaude === 0 ? [] : [`${countWords(reply.forClaude, "new email")} ${reply.forClaude === 1 ? "has waited over a day for Claude, so it isn't here yet. It's" : "have waited over a day for Claude, so they aren't here yet. They're"} gone through once Claude can be asked.${reply.jarvis ? "" : " Jarvis isn't running, and he's the one who asks."}`];
  const unread = reply.unread.map((one) => `${one.count === 1 ? "One email" : countWords(one.count, "email")} that came to ${named(one)} ${one.count === 1 ? "around" : "since"} ${on(one.since)} couldn't be read: Google hasn't given ${one.count === 1 ? "it" : "them"} to the hub, which keeps asking. Look in Gmail in the meantime.`);
  const aside = reply.aside.map((one) => {
    const put = `was damaged, so it was put aside on ${on(one.at)}.`;
    if (one.what === "judged") return `The file of what the hub knew about your email ${put} ${lookAgainWords(look)}`;
    if (one.what === "key") return `The file that tells senders apart ${put} Who fills your inbox and what it learnt from Not important start again. ${lookAgainWords(look)}`;
    if (one.what === "undo") return `The list of what can be undone ${put} Anything archived before then is still in Gmail, in All mail.`;
    return `The list of senders you stopped ${put} Press Stop these again for any you still don't want.`;
  });
  return [...late, ...missed, ...waits, ...unread, ...aside];
}

/**
 * @param {unknown} reply
 * @returns {string}
 */
export function archivedWords(reply) {
  const { count, left, more } = isObject(reply) ? reply : {};
  if (!isCount(count)) return "Archived.";
  const many = countWords(count, "email");
  if (isCount(left) && more === "going") return `Archived ${many} so far, and it's still going: up to ${left.toLocaleString("en-GB")} left.`;
  if (isCount(left) && more === "stopped") return `Archived ${many}, then it stopped with up to ${left.toLocaleString("en-GB")} left. Press Archive all of these again to carry on.`;
  return count === 0 ? "There were none in the inbox." : `Archived ${many}.`;
}

/**
 * @param {Sender} one
 * @returns {{ id: string, name: string, address: string, count: string, will: string, archiving: string }}
 */
export function senderRow(one) {
  const name = whoWords(one.name, one.address);
  const address = oneLine(one.address);
  const month = one.aMonth < 1 ? "Under one a month" : `${Math.round(one.aMonth).toLocaleString("en-GB")} a month`;
  const will = !one.proved
    ? `${one.suspicious ? "They may not be who they say, so the hub won't contact them. " : ""}Archives only what comes from this address that Gmail can't prove is theirs. What it can prove still reaches you.`
    : one.suspicious
      ? "Archives anything they send. They may not be who they say, so the hub won't contact them."
      : one.stop === "one-press"
        ? "Asks them to stop, and archives anything they still send."
        : "Archives anything they send. They haven't given a safe way to ask them to stop.";
  const archiving = one.archiving === undefined ? "" : archivedWords({ ...one.archiving, more: one.archiving.going ? "going" : "stopped" });
  return { id: one.id, name, address: address === name ? "" : address, count: `${month}, ${one.unopened.toLocaleString("en-GB")} never opened${one.proved ? "" : ". Gmail can't prove these are theirs"}`, will: `${will} One that matters is still listed.`, archiving };
}

/**
 * @param {Stopped} one
 * @param {number} now
 * @returns {{ id: string, name: string, address: string, under: string }}
 */
export function stoppedRow(one, now) {
  const name = whoWords(one.name, one.address);
  const address = oneLine(one.address);
  const on = dayWords(londonDay(Date.parse(one.at)), now, "short");
  return { id: one.id, name, address: address === name ? "" : address, under: `${one.how === "asked" ? `Asked to stop on ${on}` : `${one.proved ? "Archived as they come" : "What Gmail can't prove is theirs is archived"} since ${on}`}, ${one.archivedSince === 0 ? "none since" : `${one.archivedSince.toLocaleString("en-GB")} archived since`}` };
}

/**
 * @param {Link} link
 * @returns {{ words: string, goes: string, hides: string, address: string } | null}
 */
export function linkRow(link) {
  /** @type {URL} */
  let real;
  try {
    real = new URL(link.address);
  } catch {
    return null;
  }
  if ((real.protocol !== "https:" && real.protocol !== "http:") || real.hostname === "") return null;
  const hides = oneLine(link.hides);
  return { words: oneLine(link.words) || "A link with no words", goes: `goes to ${real.hostname}`, hides: hides !== "" ? `It says ${hides} but goes to ${real.hostname}` : real.username !== "" || real.password !== "" ? `It's written to look like another site: it goes to ${real.hostname}` : "", address: real.href };
}

/**
 * @param {Message} message
 * @param {number} now
 */
export function messageView(message, now) {
  const address = oneLine(message.address);
  const domain = oneLine(message.domain);
  const warn = oneLine(message.warn);
  const warns = [warn, warn === "" && message.checked === "failed" ? "The checks on who sent this failed, so it may not be from them at all." : "", message.hiddenWords === 0 ? "" : `It had ${countWords(message.hiddenWords, "hidden word")} in it, left out here.`].filter((one) => one !== "");
  return {
    from: oneLine(message.from) || "No name given",
    address: address === "" ? "No address given" : address,
    checked: message.checked === "passed" ? `Checked: it did come from ${domain === "" ? "there" : domain}` : message.checked === "failed" ? "" : "Not checked: there's no way to be sure who sent it",
    to: `To ${accountWords({ id: message.to, label: message.label })}${message.at === null ? "" : ` · ${dayAndTime(Date.parse(message.at), now)}`}`,
    subject: oneLine(message.subject) || "(No subject)",
    warns,
    text: manyLines(message.text) || (message.readable ? "There are no words in this email." : notReadWords),
    cut: message.cut && message.readable ? "It's longer than this. Open it in Gmail for the rest." : "",
    pictures: message.pictures === 0 ? "" : `${countWords(message.pictures, "picture")} not shown`,
    links: message.links.map(linkRow).filter((one) => one !== null),
    attachments: message.attachments === 0 ? "" : `${countWords(message.attachments, "attachment")}: open it in Gmail to see ${message.attachments === 1 ? "it" : "them"}.`,
    claude: !message.secret && message.readable,
    archive: message.inbox,
  };
}

/**
 * @param {Pulled} one
 * @param {number} now
 * @returns {{ title: string, facts: string[], code: string, remind: { at: string, words: string } | null, calendar: string | null }}
 */
export function pulledRow(one, now) {
  const day = one.date === null ? "" : new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${one.date}T12:00:00Z`)).replace(",", "");
  const time = one.time === null ? "" : `${one.time}${one.until === null ? "" : ` to ${one.until}`}`;
  const soon = one.remind !== null && Date.parse(one.remind) > now;
  return { title: oneLine(one.title) || "Something in it", facts: [[day, time].filter((part) => part !== "").join(", "), oneLine(one.place), oneLine(one.amount)].filter((part) => part !== ""), code: oneLine(one.code), remind: soon ? { at: /** @type {string} */ (one.remind), words: dayAndTime(Date.parse(/** @type {string} */ (one.remind)), now) } : null, calendar: one.calendar };
}

/**
 * @param {string} failing
 * @param {number} status
 * @param {unknown} reply
 * @returns {string}
 */
export function saysWhy(failing, status, reply) {
  const error = isObject(reply) && typeof reply.error === "string" ? oneLine(reply.error).replace(/\.$/, "") : "";
  return `${failing}: ${status === 0 ? "couldn't reach the hub" : error !== "" ? error : `the hub replied ${status}`}.`;
}
