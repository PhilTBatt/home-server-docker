// @ts-check

export const footballStatuses = ["upcoming", "live", "finished", "postponed", "suspended", "cancelled"];
export const footballCredit = "Football data provided by the Football-Data.org API";

/**
 * @typedef {{ id: number, name: string, short: string, tla: string, ours: boolean }} FootballSide
 * @typedef {{ home: number, away: number }} FootballScore
 * @typedef {{ id: number, competition: string, matchday: number | null, kickoff: string, day: string, time: string, provisional: boolean, status: string, home: FootballSide, away: FootballSide, score: FootballScore | null, locked: boolean, unlocksAt: string | null, unlocks: string }} FootballMatch
 * @typedef {{ position: number, id: number, name: string, short: string, tla: string, ours: boolean, played: number, won: number, drawn: number, lost: number, goalDifference: number, points: number, form: string | null }} FootballRow
 * @typedef {{ locked: true, why: "live" | "unwatched" | "unread", waiting: number, unlocksAt: string | null, unlocks: string } | { locked: false, rows: FootballRow[] }} FootballTable
 * @typedef {{ source: { state: string, why: string | null }, at: string | null, credit: string, competition: string, competitionName: string, team: { id: number, name: string, short: string, tla: string } | null, watchedAt: string | null, rule: string, next: FootballMatch[], recent: FootballMatch[], round: { matchday: number | null, matches: FootballMatch[] }, table: FootballTable, standing: { position: number, played: number, points: number, goalDifference: number, form: string | null } | null }} FootballView
 * @typedef {{ when: string, home: string, away: string, homeTla: string, awayTla: string, middle: string, note: string, ours: "home" | "away" | null, outcome: "W" | "D" | "L" | "", tone: "plain" | "hidden" | "live" | "off" | "win" | "draw" | "loss" }} FootballRowShown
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
 * @param {number} least
 * @param {number} most
 * @returns {boolean}
 */
function isWhole(value, least, most) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isWords(value, most) {
  return typeof value === "string" && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isInstant(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTeam(value) {
  return isObject(value) && isWhole(value.id, 1, 9_999_999) && isWords(value.name, 40) && isWords(value.short, 40) && typeof value.tla === "string" && /^[A-Z0-9?]{1,4}$/.test(value.tla);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSide(value) {
  return isTeam(value) && typeof (/** @type {Record<string, unknown>} */ (value).ours) === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is FootballMatch}
 */
export function isFootballMatch(value) {
  if (!isObject(value) || !isWhole(value.id, 1, Number.MAX_SAFE_INTEGER) || !isWords(value.competition, 5) || !(value.matchday === null || isWhole(value.matchday, 1, 60))) return false;
  if (!isInstant(value.kickoff) || !isWords(value.day, 20) || !isWords(value.time, 5) || typeof value.provisional !== "boolean" || typeof value.status !== "string" || !footballStatuses.includes(value.status)) return false;
  if (!isSide(value.home) || !isSide(value.away) || typeof value.locked !== "boolean" || !(value.unlocksAt === null || isInstant(value.unlocksAt)) || !isWords(value.unlocks, 20)) return false;
  const score = value.score;
  if (score !== null && !(isObject(score) && isWhole(score.home, 0, 99) && isWhole(score.away, 0, 99))) return false;
  return !(value.locked && score !== null);
}

/**
 * @param {unknown} value
 * @returns {value is FootballRow}
 */
function isRow(value) {
  if (!isTeam(value)) return false;
  const row = /** @type {Record<string, unknown>} */ (value);
  return typeof row.ours === "boolean" && isWhole(row.position, 1, 60) && ["played", "won", "drawn", "lost"].every((key) => isWhole(row[key], 0, 100)) && isWhole(row.goalDifference, -500, 500) && isWhole(row.points, -100, 300) && (row.form === null || (typeof row.form === "string" && /^[WDL](,[WDL]){0,9}$/.test(row.form)));
}

/**
 * @param {unknown} value
 * @returns {value is FootballTable}
 */
function isTable(value) {
  if (!isObject(value)) return false;
  if (value.locked === true) return ((value.why === "unread" && value.waiting === 0) || ((value.why === "live" || value.why === "unwatched") && isWhole(value.waiting, 1, 1000))) && (value.unlocksAt === null || isInstant(value.unlocksAt)) && isWords(value.unlocks, 20) && !("rows" in value);
  return value.locked === false && Array.isArray(value.rows) && value.rows.length <= 30 && value.rows.every(isRow);
}

/**
 * @param {unknown} value
 * @returns {value is FootballView}
 */
export function isFootballView(value) {
  if (!isObject(value) || !isObject(value.source) || !["ok", "failed", "off"].includes(String(value.source.state)) || !(value.source.why === null || isWords(value.source.why, 200))) return false;
  if (!(value.at === null || isInstant(value.at)) || typeof value.credit !== "string" || value.credit.length > 80 || !isWords(value.competition, 5) || !isWords(value.competitionName, 40) || !(value.team === null || isTeam(value.team))) return false;
  if (!(value.watchedAt === null || isInstant(value.watchedAt)) || !isWords(value.rule, 300)) return false;
  const lists = [value.next, value.recent, isObject(value.round) ? value.round.matches : null];
  if (!lists.every((list) => Array.isArray(list) && list.length <= 12 && list.every(isFootballMatch))) return false;
  if (!isObject(value.round) || !(value.round.matchday === null || isWhole(value.round.matchday, 1, 60)) || !isTable(value.table)) return false;
  const standing = value.standing;
  if (standing !== null && !(isObject(standing) && isWhole(standing.position, 1, 60) && isWhole(standing.played, 0, 100) && isWhole(standing.points, -100, 300) && isWhole(standing.goalDifference, -500, 500))) return false;
  return !(value.table.locked && standing !== null);
}

/**
 * @param {unknown} value
 * @returns {value is FootballView & { kind: "football" }}
 */
export function isFootballPage(value) {
  return isObject(value) && value.kind === "football" && isFootballView(value);
}

/**
 * @param {FootballMatch} match
 * @returns {FootballRowShown}
 */
export function matchShown(match) {
  /** @type {"home" | "away" | null} */
  const ours = match.home.ours ? "home" : match.away.ours ? "away" : null;
  const base = { when: `${match.day} \u00b7 ${match.time}`, home: match.home.short, away: match.away.short, homeTla: match.home.tla, awayTla: match.away.tla, ours };
  if (match.status === "postponed" || match.status === "cancelled") return { ...base, middle: "v", note: match.status === "postponed" ? "Postponed" : "Called off", outcome: "", tone: "off" };
  if (match.locked) return { ...base, middle: match.status === "live" ? "Live" : "Hidden", note: match.status === "live" ? "Live: score hidden" : match.unlocks === "" ? "Not watched yet" : `Unlocks ${match.unlocks}`, outcome: "", tone: match.status === "live" ? "live" : "hidden" };
  if (match.score === null) return { ...base, middle: "v", note: match.status === "suspended" ? "Suspended" : match.provisional ? "Time to be confirmed" : "", outcome: "", tone: "plain" };
  const mine = ours === "home" ? match.score.home - match.score.away : ours === "away" ? match.score.away - match.score.home : null;
  const outcome = mine === null ? "" : mine > 0 ? "W" : mine < 0 ? "L" : "D";
  return { ...base, middle: `${match.score.home}\u2013${match.score.away}`, note: "", outcome, tone: outcome === "W" ? "win" : outcome === "L" ? "loss" : outcome === "D" ? "draw" : "plain" };
}

/**
 * @param {FootballTable} table
 * @returns {string}
 */
export function tableNote(table) {
  if (!table.locked) return table.rows.length === 0 ? "No table yet." : "";
  if (table.why === "unread") return "The table is hidden until this round's matches can be read.";
  if (table.why === "live") return "The table is hidden while a match is being played.";
  const many = table.waiting === 1 ? "a match you haven't watched" : `${table.waiting} matches you haven't watched`;
  return table.unlocks === "" ? `The table is hidden: it would give away ${many}.` : `The table is hidden: it would give away ${many}. It unlocks ${table.unlocks}.`;
}

/**
 * @param {number} difference
 * @returns {string}
 */
export function goalDifference(difference) {
  return difference > 0 ? `+${difference}` : difference < 0 ? `\u2212${-difference}` : "0";
}

/**
 * @param {FootballView} view
 * @returns {string}
 */
export function sourceNote(view) {
  if (view.source.state === "ok") return "";
  return view.at === null ? `Couldn't read the football yet: ${view.source.why ?? "no reason given"}.` : `The last read failed, so this is from earlier: ${view.source.why ?? "no reason given"}.`;
}

/**
 * @param {number} unlocked
 * @returns {string}
 */
export function watchedText(unlocked) {
  if (unlocked === 0) return "Nothing new to unlock.";
  return unlocked === 1 ? "Unlocked 1 result." : `Unlocked ${unlocked} results.`;
}
