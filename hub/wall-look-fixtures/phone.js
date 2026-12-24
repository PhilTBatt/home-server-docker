// @ts-check
import { ringPage } from "../wall-look-phone.js";

const now = Date.parse("2026-05-12T17:24:00.000Z");
/** @param {Record<string, any>} more */
const at = (more) => /** @type {any} */ (ringPage({ ms: 0, limit: 30, sends: 1, failed: 0, seconds: null, sinceMs: 0, ...more }, now));

export const full = at({ state: "ringing", ms: 12_000, sends: 3 });
export const lost = at({ state: "ringing", ms: 12_000, sends: 3, failed: 1 });
export const once = at({ state: "once", ms: 1_000 });
export const found = at({ state: "found", ms: 500, sends: 3, seconds: 14 });
export const over = at({ state: "over", ms: 500, sends: 6, seconds: 30 });
