// @ts-check

export const heading = "Your PC";
export const guestHeading = "A PC being built";
export const nothingOpenLine = "Open a build in the PC studio on your phone.";
export const badBuildLine = "That build can't be drawn here.";
export const no3dLine = "This screen can't draw 3D, so here's the list.";
export const nothingMissingLine = "Nothing missing: every part it needs is in the build.";
export const kindWords = /** @type {const} */ (["case", "motherboard", "CPU", "CPU cooler", "memory", "drive", "graphics card", "power supply"]);
export const mostParts = 24;

/**
 * @typedef {{ all: number, fitted: number, toBuy: number }} PcParts
 * @typedef {{ spent: number, paidParts: number, unpaidParts: number, toBuy: number | null, priced: number, unpriced: number, guessed: number, budget: number | null, left: number | null, prices: "live" | "off" }} PcTotal
 * @typedef {{ v: 1, parts: { id: string, kind: string }[], plugs: unknown[], standoffs: boolean, budget: number | null }} WallBuild
 * @typedef {{ kind: "pc", guest: boolean, name: string | null, build: WallBuild | null, missing: string[], parts: PcParts | null, total: PcTotal | null }} PcPage
 * @typedef {{ state: "none" | "shown", guest: boolean, title: string, line: string, missing: string, counts: string, money: string[], build: WallBuild | null }} PcView
 */

const partId = /^(cpu|cool|board|mem|gpu|disk|psu|case|fan)[1-9][0-9]?$/;
const partKinds = ["cpu", "cooler", "board", "memory", "gpu", "storage", "psu", "case", "fan"];
const mostPence = 10_000_000;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} value
 * @returns {string}
 */
function keysOf(value) {
  return Object.keys(value).sort().join(",");
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is number}
 */
function count(value, most) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function money(value) {
  return value === null || count(value, mostPence);
}

/**
 * @param {unknown} value
 * @returns {value is WallBuild}
 */
function isWallBuild(value) {
  if (!isObject(value) || keysOf(value) !== "budget,parts,plugs,standoffs,v" || value.v !== 1 || typeof value.standoffs !== "boolean" || !money(value.budget)) return false;
  if (!Array.isArray(value.parts) || value.parts.length > mostParts || !Array.isArray(value.plugs) || value.plugs.length > 40) return false;
  return value.parts.every((part) => isObject(part) && typeof part.id === "string" && partId.test(part.id) && typeof part.kind === "string" && partKinds.includes(part.kind));
}

/**
 * @param {unknown} value
 * @returns {value is PcParts}
 */
function isParts(value) {
  return isObject(value) && keysOf(value) === "all,fitted,toBuy" && count(value.all, mostParts) && count(value.fitted, value.all) && count(value.toBuy, value.all);
}

/**
 * @param {unknown} value
 * @returns {value is PcTotal}
 */
function isTotal(value) {
  if (!isObject(value) || keysOf(value) !== "budget,guessed,left,paidParts,priced,prices,spent,toBuy,unpaidParts,unpriced") return false;
  if (value.prices !== "live" && value.prices !== "off") return false;
  if (!count(value.spent, mostPence) || !money(value.toBuy) || !money(value.budget)) return false;
  if (value.left !== null && !(typeof value.left === "number" && Number.isSafeInteger(value.left) && Math.abs(value.left) <= 2 * mostPence)) return false;
  if (![value.paidParts, value.unpaidParts, value.priced, value.unpriced, value.guessed].every((one) => count(one, mostParts))) return false;
  if (value.prices === "off" && (value.toBuy !== null || value.priced !== 0 || value.guessed !== 0)) return false;
  return value.budget !== null || value.left === null;
}

/**
 * @param {unknown} value
 * @returns {value is PcPage}
 */
export function isPcPage(value) {
  if (!isObject(value) || keysOf(value) !== "build,guest,kind,missing,name,parts,total" || value.kind !== "pc" || typeof value.guest !== "boolean") return false;
  if (!Array.isArray(value.missing) || value.missing.length > kindWords.length || new Set(value.missing).size !== value.missing.length) return false;
  if (!value.missing.every((word) => typeof word === "string" && /** @type {readonly string[]} */ (kindWords).includes(word))) return false;
  if (value.build === null) return value.name === null && value.missing.length === 0 && value.parts === null && value.total === null;
  if (!isWallBuild(value.build) || !isParts(value.parts) || value.parts.all !== value.build.parts.length) return false;
  if (value.guest) return value.name === null && value.total === null && value.build.budget === null;
  return typeof value.name === "string" && value.name.length >= 1 && value.name.length <= 40 && isTotal(value.total);
}

/**
 * @param {number} pence
 * @returns {string}
 */
export function pounds(pence) {
  return pence % 100 === 0 ? `£${pence / 100}` : `£${(pence / 100).toFixed(2)}`;
}

/**
 * @param {number} n
 * @param {string} one
 * @returns {string}
 */
function counted(n, one) {
  return `${n} ${one}${n === 1 ? "" : "s"}`;
}

/**
 * @param {readonly string[]} words
 * @returns {string}
 */
export function listed(words) {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/**
 * @param {PcTotal} total
 * @returns {string[]}
 */
export function moneyLines(total) {
  const lines = [`Spent ${pounds(total.spent)}${total.paidParts === 0 ? "" : ` on ${counted(total.paidParts, "part")}`}`];
  if (total.prices === "off") lines.push(total.unpriced === 0 ? "Nothing left to buy" : `${counted(total.unpriced, "part")} to buy, no prices on the wall`);
  else if (total.priced + total.unpriced === 0) lines.push("Nothing left to buy");
  else lines.push(`${pounds(total.toBuy ?? 0)} to buy at today's best prices${total.unpriced === 0 ? "" : `, ${counted(total.unpriced, "part")} with no price`}`);
  if (total.budget !== null && total.left !== null) lines.push(total.left >= 0 ? `${pounds(total.left)} of the ${pounds(total.budget)} budget left` : `${pounds(-total.left)} over the ${pounds(total.budget)} budget`);
  return lines;
}

/**
 * @param {PcPage} page
 * @returns {PcView}
 */
export function pcView(page) {
  if (page.build === null || page.parts === null) return { state: "none", guest: page.guest, title: page.guest ? guestHeading : heading, line: nothingOpenLine, missing: "", counts: "", money: [], build: null };
  const missing = page.missing.length === 0 ? nothingMissingLine : `Still missing: ${listed(page.missing)}`;
  const counts = `${page.parts.fitted} of ${counted(page.parts.all, "part")} fitted · ${page.parts.toBuy} still to buy`;
  if (page.guest || page.total === null || page.name === null) return { state: "shown", guest: true, title: guestHeading, line: "", missing, counts, money: [], build: page.build };
  return { state: "shown", guest: false, title: page.name, line: "", missing, counts, money: moneyLines(page.total), build: page.build };
}
