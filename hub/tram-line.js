// @ts-check

/**
 * @typedef {{ leaves: string, platform: string | null, catch: number, tight: boolean, scheduled?: boolean }} TramLeg
 */

/**
 * @param {unknown} value
 * @returns {value is TramLeg}
 */
export function isTramLeg(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const fields = /** @type {Record<string, unknown>} */ (value);
  const platform = fields.platform === null || (typeof fields.platform === "string" && fields.platform.length <= 10);
  return typeof fields.leaves === "string" && /^\d\d:\d\d$/.test(fields.leaves) && platform && typeof fields.catch === "number" && Number.isInteger(fields.catch) && fields.catch >= 0 && fields.catch < 600 && typeof fields.tight === "boolean";
}

/**
 * @param {number} count
 * @returns {string}
 */
function minutes(count) {
  return `${count} min`;
}

/**
 * @param {unknown} leg
 * @returns {string | null}
 */
export function tramLine(leg) {
  if (typeof leg !== "object" || leg === null || !("tram" in leg)) return null;
  const fields = /** @type {{ tram: unknown, cancelled?: unknown, best?: unknown, tight?: unknown, tramScheduled?: unknown }} */ (leg);
  if (fields.cancelled === true || (fields.best === null && (fields.tight === null || fields.tight === undefined))) return null;
  const tram = fields.tram;
  if (tram === null) return fields.tramScheduled === true ? "Tram: no scheduled tram" : "Tram: none on the board yet";
  if (!isTramLeg(tram)) return null;
  const platform = tram.platform === null ? "" : `, platform ${tram.platform}`;
  const which = tram.scheduled === true ? "scheduled " : "";
  return tram.tight ? `Then the ${which}${tram.leaves} tram${platform}: only ${minutes(tram.catch)} to change, so hurry` : `Then the ${which}${tram.leaves} tram${platform}: ${minutes(tram.catch)} to change`;
}

/**
 * @param {string | null} line
 * @param {unknown} view
 * @returns {string | null}
 */
export function leaveWithTram(line, view) {
  if (line === null || typeof view !== "object" || view === null) return line;
  const tram = /** @type {{ tram?: unknown }} */ (view).tram;
  return isTramLeg(tram) ? `${line}, then the ${tram.scheduled === true ? "scheduled " : ""}${tram.leaves} tram` : line;
}
