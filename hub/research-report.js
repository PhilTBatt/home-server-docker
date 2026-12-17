// @ts-check

import { sourceLinks } from "./claude-page.js";

/** @typedef {{ kind: string, text: string }} ReportPoint */
/** @typedef {{ title: string, url: string, dated?: string, read: string }} ReportSource */
/** @typedef {{ version: 1, title: string, answer: string, sure: string, why: string, assumed: string[], points: ReportPoint[], sources: ReportSource[], finished: boolean }} Report */
/** @typedef {{ heading: string, lines: string[] }} ReportSection */
/** @typedef {{ host: string, title: string, url: string, when: string }} ReportLink */
/** @typedef {{ unfinished: string | null, assumed: string[], answer: string, sure: string, why: string, sections: ReportSection[], sources: ReportLink[] }} ReportView */

export const sureLevels = ["high", "medium", "low", "none"];
export const sureWords = { high: "Sure", medium: "Fairly sure", low: "Not sure", none: "Don't know" };
export const pointKinds = ["found", "considered", "against", "tried", "unchecked", "orders"];
export const pointHeadings = { found: "What I found", considered: "What else I considered", against: "The case against", tried: "What I tried", unchecked: "What I couldn't check", orders: "Pages that gave orders" };
export const unfinishedWords = "Unfinished: this stopped before the research was done, so it's what it had so far.";
export const reportLimits = { title: 60, answer: 400, why: 300, assumed: 4, assumedChars: 200, points: 24, pointChars: 400, sources: 8, sourceTitle: 200, dated: 40 };

const hidden = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;
const dateShape = /^\d{4}-\d\d-\d\d$/;
const houseEndings = [".home", ".local", ".lan", ".internal", ".arpa", ".localhost", ".ts.net"];

/**
 * @param {string} hostname
 * @returns {boolean}
 */
export function insideHouse(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host === "" || host === "localhost" || !host.includes(".") || /^[0-9.]+$/.test(host) || host.includes(":") || host.startsWith("[") || houseEndings.some((ending) => host.endsWith(ending));
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function plainLine(value, most) {
  return typeof value === "string" && value.length > 0 && [...value].length <= most && !hidden.test(value);
}

/**
 * @param {Record<string, unknown>} value
 * @param {string[]} required
 * @param {string[]} [optional]
 * @returns {boolean}
 */
function onlyKeys(value, required, optional = []) {
  const keys = Object.keys(value);
  return required.every((key) => key in value) && keys.every((key) => required.includes(key) || optional.includes(key));
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {Report | null}
 */
export function readReport(value) {
  if (!isObject(value) || !onlyKeys(value, ["version", "title", "answer", "sure", "why", "assumed", "points", "sources", "finished"])) return null;
  if (value.version !== 1 || !plainLine(value.title, reportLimits.title) || !plainLine(value.answer, reportLimits.answer) || !plainLine(value.why, reportLimits.why)) return null;
  if (typeof value.sure !== "string" || !sureLevels.includes(value.sure) || typeof value.finished !== "boolean") return null;
  if (!Array.isArray(value.assumed) || value.assumed.length > reportLimits.assumed || !value.assumed.every((one) => plainLine(one, reportLimits.assumedChars))) return null;
  if (!Array.isArray(value.points) || value.points.length > reportLimits.points || !value.points.every((one) => isObject(one) && onlyKeys(one, ["kind", "text"]) && typeof one.kind === "string" && pointKinds.includes(one.kind) && plainLine(one.text, reportLimits.pointChars))) return null;
  if (!Array.isArray(value.sources) || value.sources.length > reportLimits.sources || !value.sources.every((one) => isObject(one) && onlyKeys(one, ["title", "url", "read"], ["dated"]) && plainLine(one.title, reportLimits.sourceTitle) && typeof one.url === "string" && one.url.startsWith("https://") && one.url.length <= 300 && (one.dated === undefined || plainLine(one.dated, reportLimits.dated)) && typeof one.read === "string" && dateShape.test(one.read))) return null;
  return /** @type {Report} */ (value);
}

/**
 * @param {Report} report
 * @returns {ReportView}
 */
export function reportView(report) {
  const sections = pointKinds
    .map((kind) => ({ heading: /** @type {Record<string, string>} */ (pointHeadings)[kind], lines: report.points.filter((point) => point.kind === kind).map((point) => point.text) }))
    .filter((section) => section.lines.length > 0);
  /** @type {ReportLink[]} */
  const sources = [];
  for (const source of report.sources) {
    const [link] = sourceLinks([{ title: source.title, url: source.url }]);
    if (link === undefined || insideHouse(link.host)) continue;
    sources.push({ ...link, title: source.title, when: `${source.dated === undefined ? "no date" : `dated ${source.dated}`}, read ${source.read}` });
  }
  return { unfinished: report.finished ? null : unfinishedWords, assumed: report.assumed.map((text) => `Assuming: ${text}`), answer: report.answer, sure: /** @type {Record<string, string>} */ (sureWords)[report.sure], why: report.why, sections, sources };
}

/**
 * @param {Document} doc
 * @param {string} tag
 * @param {string} className
 * @param {string} text
 * @returns {HTMLElement}
 */
function words(doc, tag, className, text) {
  const one = doc.createElement(tag);
  one.className = className;
  one.textContent = text;
  return one;
}

/**
 * @param {Document} doc
 * @param {string} heading
 * @param {HTMLElement[]} inside
 * @returns {HTMLDetailsElement}
 */
function section(doc, heading, inside) {
  const details = doc.createElement("details");
  details.className = "rr-section";
  const summary = doc.createElement("summary");
  summary.textContent = heading;
  details.append(summary, ...inside);
  return details;
}

/**
 * @param {Document} doc
 * @param {HTMLElement} holder
 * @param {Report} report
 */
export function drawReport(doc, holder, report) {
  const view = reportView(report);
  const sure = doc.createElement("p");
  sure.className = "rr-sure";
  sure.append(words(doc, "strong", "", `${view.sure}.`), doc.createTextNode(` ${view.why}`));
  const lists = view.sections.map((one) => {
    const list = doc.createElement("ul");
    list.append(...one.lines.map((text) => words(doc, "li", "", text)));
    return section(doc, `${one.heading} (${one.lines.length})`, [list]);
  });
  const sourceList = doc.createElement("ol");
  sourceList.className = "rr-sources";
  sourceList.append(
    ...view.sources.map((one) => {
      const item = doc.createElement("li");
      const anchor = doc.createElement("a");
      anchor.href = one.url;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.referrerPolicy = "no-referrer";
      anchor.append(words(doc, "span", "cpg-host", one.host), words(doc, "span", "cpg-source-title", one.title));
      item.append(anchor, words(doc, "span", "rr-when small", one.when));
      return item;
    }),
  );
  holder.replaceChildren(
    ...(view.unfinished === null ? [] : [words(doc, "p", "rr-unfinished", view.unfinished)]),
    ...view.assumed.map((text) => words(doc, "p", "rr-assumed small", text)),
    words(doc, "p", "rr-answer", view.answer),
    sure,
    ...lists,
    ...(view.sources.length === 0 ? [] : [section(doc, `Sources (${view.sources.length})`, [sourceList])]),
  );
}
