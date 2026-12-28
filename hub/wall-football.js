// @ts-check
import { goalDifference, matchShown, sourceNote, tableNote } from "./football.js";

export const roundRowsShown = 10;
export const recentShown = 5;
export const upcomingShown = 1;
export const tableRowsShown = 20;
export const notRead = "Not read yet.";

/**
 * @typedef {import("./football.js").FootballView} FootballView
 * @typedef {import("./football.js").FootballRowShown} FootballRowShown
 * @typedef {{ pos: string, tla: string, name: string, played: string, gd: string, points: string, ours: boolean }} FootballTableLine
 * @typedef {{ title: string, kicker: string, hero: { against: string, venue: string, when: string, note: string } | null, upcoming: FootballRowShown[], recent: FootballRowShown[], standing: string, none: { next: string, recent: string, round: string }, round: { title: string, rows: FootballRowShown[], more: string }, table: { locked: boolean, note: string, rows: FootballTableLine[] }, note: string, credit: string }} FootballPageView
 */

/**
 * @param {FootballView} page
 * @returns {FootballPageView}
 */
export function footballPageView(page) {
  const first = page.next[0];
  const hero =
    first === undefined
      ? null
      : {
          against: first.home.ours ? first.away.short : first.home.short,
          venue: first.home.ours ? "Home" : first.away.ours ? "Away" : "",
          when: `${first.day} \u00b7 ${first.time}`,
          note: first.provisional ? "Time to be confirmed" : "",
        };
  const standing = page.standing === null ? (page.table.locked && page.table.why !== "unread" ? "Position hidden until you've watched it" : "") : `${ordinal(page.standing.position)} \u00b7 ${page.standing.points} points from ${page.standing.played}`;
  const rows = page.round.matches.map(matchShown);
  return {
    title: page.team?.short ?? "Football",
    kicker: page.competitionName,
    hero,
    upcoming: page.next.slice(1, 1 + upcomingShown).map(matchShown),
    recent: page.recent.slice(0, recentShown).map(matchShown),
    standing,
    none: page.at === null ? { next: notRead, recent: notRead, round: notRead } : { next: "No fixtures known yet.", recent: "Nothing played yet.", round: "No matches known yet." },
    round: { title: page.round.matchday === null ? "This round" : `Matchday ${page.round.matchday}`, rows: rows.slice(0, roundRowsShown), more: rows.length > roundRowsShown ? `and ${rows.length - roundRowsShown} more` : "" },
    table: page.table.locked
      ? { locked: true, note: tableNote(page.table), rows: [] }
      : { locked: false, note: tableNote(page.table), rows: page.table.rows.slice(0, tableRowsShown).map((row) => ({ pos: String(row.position), tla: row.tla, name: row.short, played: String(row.played), gd: goalDifference(row.goalDifference), points: String(row.points), ours: row.ours })) },
    note: sourceNote(page),
    credit: page.credit,
  };
}

/**
 * @param {number} n
 * @returns {string}
 */
export function ordinal(n) {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
  return `${n}${suffix}`;
}
