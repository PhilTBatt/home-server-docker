// @ts-check
import { goalDifference, isFootballView, matchShown, sourceNote, tableNote, watchedText } from "./football.js";
import { clearLoad, sayLoad } from "./load-line.js";

/**
 * @typedef {import("./football.js").FootballView} FootballView
 * @typedef {import("./football.js").FootballRowShown} FootballRowShown
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {FootballView} view
 * @returns {{ team: string, standing: string, next: string[], recent: string[], table: string[], tableNote: string, note: string }}
 */
export function footballCardLines(view) {
  /** @param {FootballRowShown} row */
  const line = (row) => [row.when, `${row.home} ${row.middle} ${row.away}`, row.outcome, row.note].filter((part) => part !== "").join(" \u00b7 ");
  const standing = view.standing === null ? (view.table.locked ? "Position hidden until you've watched it." : "") : `${view.standing.position} of ${view.table.locked ? "?" : view.table.rows.length}, ${view.standing.points} points from ${view.standing.played}${view.standing.form === null ? "" : `, form ${view.standing.form.replaceAll(",", "")}`}`;
  return {
    team: view.team === null ? view.competitionName : `${view.team.name} \u00b7 ${view.competitionName}`,
    standing,
    next: view.next.map((match) => line(matchShown(match))),
    recent: view.recent.map((match) => line(matchShown(match))),
    table: view.table.locked ? [] : view.table.rows.map((row) => `${row.position}. ${row.short}  ${row.points} pts  ${goalDifference(row.goalDifference)}${row.ours ? "  \u2190" : ""}`),
    tableNote: tableNote(view.table),
    note: sourceNote(view),
  };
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
 * @param {string} id
 * @param {string[]} lines
 * @param {string} empty
 */
function fill(id, lines, empty) {
  part(id).replaceChildren(
    ...(lines.length === 0 ? [empty] : lines).map((text) => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }),
  );
}

/**
 * @param {FootballView} view
 */
function showView(view) {
  const lines = footballCardLines(view);
  part("football-team").textContent = lines.team;
  part("football-standing").textContent = lines.standing;
  fill("football-next", lines.next, "No fixtures known yet.");
  fill("football-recent", lines.recent, "Nothing played yet.");
  fill("football-table", lines.table, lines.tableNote === "" ? "No table yet." : lines.tableNote);
  part("football-rule").textContent = view.rule;
  part("football-credit").textContent = view.credit;
  part("football-note").textContent = lines.note;
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

export async function loadFootball() {
  const status = part("football-status");
  try {
    const response = await fetch("/api/football", { cache: "no-store" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the football: ${errorText(reply, response.status)}.`);
      return;
    }
    if (!isFootballView(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return;
    }
    clearLoad(status);
    showView(reply);
  } catch {
    sayLoad(status, "Couldn't reach the API.");
  }
}

async function watched() {
  const button = /** @type {HTMLButtonElement} */ (part("football-watched"));
  const status = part("football-status");
  if (!confirm("Unlock the scores and the table? Only do this once you've watched Match of the Day.")) return;
  button.disabled = true;
  try {
    const response = await fetch("/api/football/watched", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ by: "phone" }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = `Couldn't unlock: ${errorText(reply, response.status)}.`;
      return;
    }
    if (isObject(reply) && typeof reply.unlocked === "number") status.textContent = watchedText(reply.unlocked);
    if (isObject(reply) && isFootballView(reply.view)) showView(reply.view);
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    button.disabled = false;
  }
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showFootball(on) {
  part("football-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  part("football-watched").addEventListener("click", () => void watched());
}
