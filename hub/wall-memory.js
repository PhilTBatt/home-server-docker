// @ts-check

export const memorySourceStates = ["ok", "failed"];
export const swapStates = ["ok", "high", "none", "unknown"];
export const memoryMostTop = 8;
export const swapWarnPct = 75;
const namePattern = /^[A-Za-z0-9][A-Za-z0-9_.\u2026-]{0,39}$/;
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const stamp = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
const mostMB = 2 ** 30;

/**
 * @typedef {{ totalMB: number, usedMB: number, pct: number }} MemorySwap
 * @typedef {{ name: string, memoryMB: number, pct: number }} MemoryUser
 * @typedef {{ kind: "memory", source: { state: "ok" | "failed", why: string | null }, memoryPct: number | null, swap: MemorySwap | null, swapState: "ok" | "high" | "none" | "unknown", top: MemoryUser[], containers: number, containersMB: number, seenAt: string | null }} MemoryPage
 * @typedef {{ label: string, value: string, sub: string, pct: number | null, tone: "ok" | "warn" | "quiet" }} MeterView
 * @typedef {{ name: string, value: string, share: string, width: number, top: boolean }} RowView
 * @typedef {{ headline: string, sub: string, tone: "ok" | "warn" | "quiet", meters: MeterView[], rows: RowView[], empty: string, note: string }} MemoryView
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
 * @returns {value is number}
 */
function isAmount(value, most) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most;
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
 * @returns {boolean}
 */
function isSwap(value) {
  return value === null || (keysAre(value, ["totalMB", "usedMB", "pct"]) && isObject(value) && isAmount(value.totalMB, mostMB) && value.totalMB > 0 && isAmount(value.usedMB, mostMB) && value.usedMB <= value.totalMB && isAmount(value.pct, 100));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isUser(value) {
  return keysAre(value, ["name", "memoryMB", "pct"]) && isObject(value) && typeof value.name === "string" && namePattern.test(value.name) && isAmount(value.memoryMB, mostMB) && isAmount(value.pct, 100);
}

/**
 * @param {unknown} value
 * @returns {value is MemoryPage}
 */
export function isMemoryPage(value) {
  if (!keysAre(value, ["kind", "source", "memoryPct", "swap", "swapState", "top", "containers", "containersMB", "seenAt"]) || !isObject(value) || value.kind !== "memory") return false;
  const source = value.source;
  if (!keysAre(source, ["state", "why"]) || !isObject(source) || !memorySourceStates.includes(String(source.state))) return false;
  if (!(source.why === null || (typeof source.why === "string" && source.why.length > 0 && source.why.length <= 80 && !hidden.test(source.why)))) return false;
  if (!(value.memoryPct === null || isAmount(value.memoryPct, 100)) || !isSwap(value.swap) || !swapStates.includes(String(value.swapState))) return false;
  if ((value.swap === null) !== (value.swapState === "none" || value.swapState === "unknown")) return false;
  if (!Array.isArray(value.top) || value.top.length > memoryMostTop || !value.top.every(isUser)) return false;
  if (!(typeof value.containers === "number" && Number.isInteger(value.containers) && value.containers >= value.top.length && value.containers <= 1000) || !isAmount(value.containersMB, mostMB)) return false;
  if (!(value.seenAt === null || (typeof value.seenAt === "string" && stamp.test(value.seenAt) && Number.isFinite(Date.parse(value.seenAt))))) return false;
  return source.state === "ok" || (value.top.length === 0 && value.swap === null && value.memoryPct === null);
}

/**
 * @param {number} mb
 * @returns {string}
 */
export function sizeWords(mb) {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

/**
 * @param {number} pct
 * @returns {string}
 */
function pctWords(pct) {
  return `${Math.round(pct)}%`;
}

/**
 * @param {MemoryPage} page
 * @returns {MeterView}
 */
function swapMeter(page) {
  if (page.swap === null) return { label: "Swap", value: page.swapState === "none" ? "None set up" : "Couldn't read it", sub: page.swapState === "none" ? "The server has no swap to fall back on" : "Beszel's newest stats had no swap reading", pct: null, tone: "quiet" };
  const high = page.swapState === "high";
  return { label: "Swap", value: `${pctWords(page.swap.pct)} full`, sub: `${sizeWords(page.swap.usedMB)} of ${sizeWords(page.swap.totalMB)}${high ? ` \u00b7 over ${swapWarnPct}%` : ""}`, pct: Math.round(page.swap.pct), tone: high ? "warn" : "ok" };
}

/**
 * @param {MemoryPage} page
 * @returns {MemoryView}
 */
export function memoryView(page) {
  const note = `From Beszel, read every 30 seconds at most. Container memory is each container's own; swap is the server's, and over ${swapWarnPct}% sends one phone warning a day.`;
  if (page.source.state === "failed") return { headline: "Couldn't read Beszel", sub: page.source.why ?? "The hub couldn't read the server's memory just now", tone: "quiet", meters: [], rows: [], empty: "Nothing to rank until Beszel answers", note };
  /** @type {MeterView} */
  const memory = page.memoryPct === null ? { label: "Memory", value: "Couldn't read it", sub: "Beszel didn't give the server's memory", pct: null, tone: "quiet" } : { label: "Memory", value: `${pctWords(page.memoryPct)} in use`, sub: `The containers use ${sizeWords(page.containersMB)} of it`, pct: Math.round(page.memoryPct), tone: page.memoryPct >= 90 ? "warn" : "ok" };
  const biggest = page.top[0];
  const most = biggest?.memoryMB ?? 0;
  const rows = page.top.map((one, i) => ({ name: one.name, value: sizeWords(one.memoryMB), share: pctWords(one.pct), width: most <= 0 ? 0 : Math.max(1, Math.round((one.memoryMB / most) * 100)), top: i === 0 }));
  const counted = `${page.containers} ${page.containers === 1 ? "container" : "containers"} running`;
  return {
    headline: biggest === undefined ? "No containers to rank" : `${biggest.name} uses the most`,
    sub: biggest === undefined ? counted : `${sizeWords(biggest.memoryMB)}, ${pctWords(biggest.pct)} of what the containers use \u00b7 ${counted}`,
    tone: page.swapState === "high" ? "warn" : "ok",
    meters: [memory, swapMeter(page)],
    rows,
    empty: rows.length === 0 ? "Beszel lists no running containers with a memory reading" : "",
    note,
  };
}
