// @ts-check
import { dealCaps, historyText, isDealWatchPage, money, unreadWords, verdictWords } from "./wall-dealwatch.js";

/**
 * @typedef {import("./wall-dealwatch.js").DealWatchRow} DealWatchRow
 * @typedef {{ kind: "dealwatch", at: string | null, watching: number, worth: number, great: number, prices: boolean, unread?: boolean, rows: DealWatchRow[], wide: { state: "none", why: string } }} DealPageReply
 * @typedef {{ id: string, name: string, verdict: string, tone: string, line: string, history: string, why: string }} WorthLine
 * @typedef {{ summary: string, lines: WorthLine[], steps: { name: string, text: string }[], wide: string }} WorthCardView
 */

export const mostWorthRows = 300;
export const worthFirst = 6;

/**
 * @param {unknown} value
 * @returns {value is DealPageReply}
 */
export function isDealPageReply(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const reply = /** @type {Record<string, unknown>} */ (value);
  if (typeof reply.prices !== "boolean" || !Array.isArray(reply.rows) || reply.rows.length > mostWorthRows) return false;
  const rows = /** @type {unknown[]} */ (reply.rows);
  const asWall = { kind: reply.kind, guest: false, at: reply.at, watching: reply.watching, worth: reply.worth, great: reply.great, more: 0, wide: reply.wide };
  for (let at = 0; at < rows.length; at += dealCaps.rows) if (!isDealWatchPage({ ...asWall, rows: rows.slice(at, at + dealCaps.rows) })) return false;
  return isDealWatchPage({ ...asWall, rows: [] });
}

/**
 * @param {WorthLine[]} lines
 * @returns {WorthLine[]}
 */
export function worthOrder(lines) {
  if (lines.length <= worthFirst) return lines;
  const first = ["great", "under"];
  return [...first.flatMap((tone) => lines.filter((line) => line.tone === tone)), ...lines.filter((line) => !first.includes(line.tone))];
}

/**
 * @param {DealPageReply} reply
 * @returns {WorthCardView}
 */
export function worthCard(reply) {
  const lines = reply.rows.map((row) => {
    const now = row.best === null ? "no price now" : `${money(row.best)} now`;
    const normal = row.guide === null ? "no normal price set" : `normal ${money(row.guide)}`;
    const under = row.under === null ? "" : row.under >= 0 ? ` (${row.under}% under)` : ` (${-row.under}% over)`;
    const matches = row.matches === null ? "not checked in the last six hours" : row.matches === 1 ? "1 match" : `${row.matches} matches`;
    return { id: row.id, name: row.name, verdict: verdictWords[row.verdict] === "" ? "" : `${verdictWords[row.verdict]}${under}`, tone: row.verdict, line: [now, normal, matches, row.snoozed ? "snoozed" : ""].filter((one) => one !== "").join(" · "), history: historyText(row.history), why: typeof row.why === "string" ? `Worth it for: ${row.why}` : "" };
  });
  const steps = reply.rows.filter((row) => row.history.length > 1).map((row) => ({ name: row.name, text: row.history.map((step) => `${money(step.pence)} from ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${step.from}T12:00:00Z`))}`).join(", then ") }));
  const summary = reply.rows.length === 0 ? (reply.unread === true ? `${unreadWords}.` : "No searches are switched on.") : `${reply.worth} of ${reply.watching} worth a look now${reply.great > 0 ? `, ${reply.great} great` : ""}.`;
  return { summary, lines, steps, wide: `Wider UK deals: ${reply.wide.why}.` };
}
