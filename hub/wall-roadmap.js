// @ts-check
import { wideOf, wrapped } from "./wall-wrap.js";

export const roadmapStates = ["ok", "missing", "failed", "off"];
export const waitingWhys = /** @type {Record<string, string>} */ ({ ready: "ready to go in", "builds on": "ready, built on what's in", "needs another": "needs another batch first", clashes: "clashes, needs a chat", "fails a test": "fails a test, needs a chat", damaged: "damaged, send it again", "part in": "part in, needs a chat" });
export const troubleWords = /** @type {Record<string, string>} */ ({ "put back": "it was put back by itself", "rebuild failed": "the rebuild failed", "tests failed": "a test failed", "download failed": "a download failed", "bad setting": "a setting was wrong", "adds an ignored file": "it would have written over a file of yours", "nothing fitted": "nothing fitted" });
export const roadmapSectionIds = ["planned", "progress", "built", "applied"];
export const roadmapMostItems = 40;
export const roadmapItemsShown = 7;
const roadmapTitles = /** @type {Record<string, string>} */ ({ planned: "Planned", progress: "In progress", built: "Built", applied: "Applied" });
const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff<>]/;
const stamp = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
const numberPattern = /^\d{1,4}[a-z]?$/;
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const wentMost = 8;
export const waitingMost = 20;
const tightFrom = 5;
const columnsWide = 1216;
const columnGap = 20;
const listTall = 420;
const titleTall = 19;
const smallTall = 18;
const itemGap = 8;
const sideNumberMost = 45;

/**
 * @typedef {{ number: string | null, title: string, note: string | null }} RoadmapItem
 * @typedef {{ id: string, title: string, items: RoadmapItem[], more: number }} RoadmapSection
 * @typedef {{ name: string, patches: number, why: string }} WaitingBatch
 * @typedef {{ name: string | null, others: number, first: number, last: number, at: string }} BatchIn
 * @typedef {{ on: string, words: string }} Asked
 * @typedef {{ seenAt: string | null, next: number | null, waiting: WaitingBatch[], went: BatchIn[], trouble: { result: string, at: string } | null, asked: Asked[] }} PatchesShown
 * @typedef {{ kind: "roadmap", patches: PatchesShown, state: "ok" | "missing" | "failed" | "off", why: string | null, file: string, changedAt: string | null, sections: RoadmapSection[], next: (RoadmapItem & { section: string }) | null, skipped: number, cut: boolean }} RoadmapPage
 * @typedef {{ number: string, title: string, note: string }} RoadmapItemView
 * @typedef {{ id: string, title: string, count: string, items: RoadmapItemView[], more: string, empty: boolean }} RoadmapColumn
 * @typedef {{ headline: string, sub: string, tone: "ok" | "quiet" | "warn", long: boolean, columns: RoadmapColumn[], note: string }} RoadmapView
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
 * @param {string[]} keys
 * @returns {boolean}
 */
function keysAre(value, keys) {
  return isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isWords(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100_000;
}

/**
 * @param {unknown} value
 * @returns {value is RoadmapItem}
 */
function isItem(value) {
  return keysAre(value, ["number", "title", "note"]) && isObject(value) && (value.number === null || (typeof value.number === "string" && numberPattern.test(value.number))) && isWords(value.title, 100) && (value.note === null || isWords(value.note, 80));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStamp(value) {
  return typeof value === "string" && stamp.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {value is PatchesShown}
 */
function isPatches(value) {
  if (!keysAre(value, ["seenAt", "next", "waiting", "went", "trouble", "asked"]) || !isObject(value)) return false;
  const { waiting, went, trouble, asked } = value;
  if (!(value.seenAt === null || isStamp(value.seenAt)) || !(value.next === null || isCount(value.next))) return false;
  if (!Array.isArray(waiting) || waiting.length > 20 || !waiting.every((one) => keysAre(one, ["name", "patches", "why"]) && isWords(one.name, 60) && isCount(one.patches) && Object.hasOwn(waitingWhys, String(one.why)))) return false;
  if (!Array.isArray(went) || went.length > 8 || !went.every((one) => keysAre(one, ["name", "others", "first", "last", "at"]) && (one.name === null || isWords(one.name, 60)) && isCount(one.others) && isCount(one.first) && isCount(one.last) && isStamp(one.at))) return false;
  if (!(trouble === null || (keysAre(trouble, ["result", "at"]) && isObject(trouble) && Object.hasOwn(troubleWords, String(trouble.result)) && isStamp(trouble.at)))) return false;
  return Array.isArray(asked) && asked.length <= 30 && asked.every((one) => keysAre(one, ["on", "words"]) && /^\d{4}-\d\d-\d\d$/.test(String(one.on)) && isWords(one.words, 280));
}

/**
 * @param {unknown} value
 * @returns {value is RoadmapPage}
 */
export function isRoadmapPage(value) {
  if (!keysAre(value, ["kind", "state", "why", "file", "changedAt", "sections", "next", "skipped", "cut", "patches"]) || !isObject(value) || value.kind !== "roadmap") return false;
  if (!isPatches(value.patches) || !roadmapStates.includes(String(value.state)) || value.file !== "roadmap.md" || !isCount(value.skipped) || typeof value.cut !== "boolean") return false;
  if ((value.state === "ok") !== (value.why === null) || !(value.why === null || isWords(value.why, 120))) return false;
  if (!(value.changedAt === null || (typeof value.changedAt === "string" && stamp.test(value.changedAt) && Number.isFinite(Date.parse(value.changedAt))))) return false;
  const sections = value.sections;
  if (!Array.isArray(sections) || sections.length !== roadmapSectionIds.length) return false;
  const good = sections.every((section, at) => keysAre(section, ["id", "title", "items", "more"]) && isObject(section) && section.id === roadmapSectionIds[at] && section.title === roadmapTitles[roadmapSectionIds[at]] && Array.isArray(section.items) && section.items.length <= roadmapMostItems && section.items.every(isItem) && isCount(section.more));
  if (!good) return false;
  const next = value.next;
  if (next !== null && !(keysAre(next, ["number", "title", "note", "section"]) && isObject(next) && (next.section === "progress" || next.section === "planned") && isItem({ number: next.number, title: next.title, note: next.note }))) return false;
  return value.state === "ok" || sections.every((section) => isObject(section) && Array.isArray(section.items) && section.items.length === 0);
}

/**
 * @param {RoadmapItem} item
 * @returns {string}
 */
function itemWords(item) {
  return item.number === null ? item.title : `${item.number} · ${item.title}`;
}

/**
 * @param {string} name
 * @returns {string}
 */
function batchName(name) {
  const words = name.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * @param {{ first: number, last: number }} went
 * @returns {string}
 */
function patchNumbers(went) {
  return went.first === went.last ? String(went.first) : `${went.first} to ${went.last}`;
}

/**
 * @param {string} number
 * @param {number} columns
 * @returns {boolean}
 */
export function numberAbove(number, columns) {
  return columns >= tightFrom && wideOf(number, 14) > sideNumberMost;
}

/**
 * @param {RoadmapItemView[]} items
 * @param {number} count
 * @returns {RoadmapItemView[]}
 */
function thatFit(items, count) {
  const room = (columnsWide - (count - 1) * columnGap) / count;
  let left = listTall + itemGap;
  let shown = 0;
  for (const item of items.slice(0, roadmapItemsShown)) {
    const above = numberAbove(item.number, count);
    const words = above || item.number === "" ? room : room - wideOf(item.number, 14) - 8;
    left -= itemGap + (above ? smallTall : 0) + wrapped(item.title, { px: 15, room: words, most: 9 }).length * titleTall + (item.note === "" ? 0 : wrapped(item.note, { px: 14, room: words, most: 9 }).length * smallTall);
    if (left < 0 && shown > 0) break;
    shown += 1;
  }
  return items.slice(0, shown);
}

/**
 * @param {string} id
 * @param {string} title
 * @param {RoadmapItemView[]} items
 * @param {{ total?: number, most?: number, unread?: boolean, count: number }} parts
 * @returns {RoadmapColumn}
 */
function column(id, title, items, { total = items.length, most, unread = false, count }) {
  const shown = thatFit(items, count);
  const rest = total - shown.length;
  const capped = most !== undefined && total >= most;
  return { id, title, count: unread ? "\u2013" : `${total}${capped ? "+" : ""}`, items: shown, more: capped ? "and more before" : rest > 0 ? `and ${rest} more` : "", empty: total === 0 };
}

/**
 * @param {string} at
 * @returns {string}
 */
function lookedWords(at) {
  return ` \u00b7 last looked ${day.format(new Date(at))} at ${clock.format(new Date(at))}`;
}

/**
 * @param {RoadmapPage} page
 * @returns {RoadmapView}
 */
export function roadmapView(page) {
  const { waiting, went, trouble, asked } = page.patches;
  const planned = page.state === "ok" ? page.sections.filter((section) => section.id !== "applied") : [];
  const count = planned.length + 3;
  const unread = page.patches.seenAt === null && waiting.length === 0;
  const columns = [
    column("waiting", "Waiting to go in", waiting.map((one) => ({ number: String(one.patches), title: batchName(one.name), note: waitingWhys[one.why] })), { count, unread }),
    column("asked", "Asked for", [...asked].reverse().map((one) => ({ number: "", title: one.words, note: day.format(new Date(`${one.on}T12:00:00Z`)) })), { count }),
    ...planned.map((section) => column(section.id, section.title, section.items.map((item) => ({ number: item.number ?? "", title: item.title, note: item.note ?? "" })), { count, total: section.items.length + section.more })),
    column("went", "Went in", went.map((one) => ({ number: patchNumbers(one), title: `${one.name === null ? "A batch" : batchName(one.name)}${one.others === 0 ? "" : ` and ${one.others} more`}`, note: day.format(new Date(one.at)) })), { count, most: wentMost }),
  ];
  const stuck = waiting.filter((one) => one.why !== "ready" && one.why !== "builds on").length;
  const chat = waiting.filter((one) => waitingWhys[one.why].endsWith("needs a chat")).length;
  const last = went[0];
  const lastIn = last === undefined ? "" : `Last in: ${patchNumbers(last)}, ${day.format(new Date(last.at))}`;
  const stopped = trouble === null ? "" : `The last run stopped: ${troubleWords[trouble.result]}, ${day.format(new Date(trouble.at))}`;
  const next = page.next;
  const changed = page.changedAt === null ? "" : ` \u00b7 the plan changed ${day.format(new Date(page.changedAt))}`;
  const skipped = page.skipped === 0 ? "" : ` \u00b7 ${page.skipped} ${page.skipped === 1 ? "line" : "lines"} not read`;
  const cut = page.cut ? " \u00b7 only the start of a long file" : "";
  const plan = page.state === "off" ? "" : page.state === "ok" ? `${changed}${skipped}${cut}` : ` \u00b7 ${page.why ?? "roadmap.md in the brain couldn't be read"}`;
  const seen = page.patches.seenAt === null ? "" : lookedWords(page.patches.seenAt);
  const note = `From what the patch script did on the server${seen}${plan}`;
  /** @param {Pick<RoadmapView, "headline" | "sub" | "tone">} words @returns {RoadmapView} */
  const view = (words) => ({ ...words, long: wideOf(words.headline, 32) > columnsWide, columns, note });
  const sub = [stopped, waiting.length === 0 ? "" : lastIn, next === null ? "" : `${next.section === "progress" ? "In progress" : "First on the plan"}: ${itemWords(next)}`].filter((part) => part !== "").join(" \u00b7 ");
  if (waiting.length > 0) return view({ headline: waiting.length === 1 ? "One batch waiting to go in" : `${waiting.length}${waiting.length >= waitingMost ? "+" : ""} batches waiting to go in`, sub: [chat === 0 ? "" : chat === 1 ? "One needs a chat" : `${chat} need a chat`, sub].filter((part) => part !== "").join(" \u00b7 "), tone: stuck > 0 || trouble !== null ? "warn" : "ok" });
  if (next !== null) return view({ headline: `Next: ${itemWords(next)}`, sub: [stopped, next.section === "progress" ? "In progress" : "First on the plan", next.note ?? "", lastIn].filter((part) => part !== "").join(" \u00b7 "), tone: trouble === null ? "ok" : "warn" });
  return view({ headline: unread ? "Can\u2019t tell what\u2019s waiting" : "Nothing waiting to go in", sub: [unread ? "The patch script hasn\u2019t left a list yet" : "", stopped, lastIn].filter((part) => part !== "").join(" \u00b7 "), tone: trouble === null ? "quiet" : "warn" });
}
