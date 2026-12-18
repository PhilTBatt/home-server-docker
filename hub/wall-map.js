// @ts-check

export const mapGroups = ["front", "network", "media", "jarvis", "watching", "outside"];
export const mapStates = ["ok", "warn", "problem", "off", "unchecked"];
export const mapTones = ["good", "warn", "warm", "plain"];
export const mapSides = ["left", "right", "above", "below"];
export const mapHost = { x: 640, y: 376, size: 56 };

/**
 * @typedef {{ id: string, group: string, x: number, y: number, size: number, fx: string, side: string, note: string, state: string }} MapNode
 * @typedef {{ from: string, to: string, packets: boolean, outside: boolean }} MapLink
 * @typedef {{ text: string, tone: string }} MapChip
 * @typedef {{ kind: "server", host: string, nodes: MapNode[], links: MapLink[], chips: MapChip[], watched: number }} ServerMap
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
 * @returns {boolean}
 */
function isNumberUpTo(value, most) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isTextUpTo(value, most) {
  return typeof value === "string" && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is ServerMap}
 */
export function isServerMap(value) {
  if (!isObject(value) || value.kind !== "server" || !isTextUpTo(value.host, 40) || !Array.isArray(value.nodes) || value.nodes.length > 60 || !Array.isArray(value.links) || value.links.length > 120 || !Array.isArray(value.chips) || value.chips.length > 6 || !isNumberUpTo(value.watched, 60)) return false;
  const nodesFit = value.nodes.every((node) => isObject(node) && isTextUpTo(node.id, 40) && node.id !== "" && mapGroups.includes(String(node.group)) && isNumberUpTo(node.x, 1280) && isNumberUpTo(node.y, 720) && isNumberUpTo(node.size, 60) && typeof node.fx === "string" && mapSides.includes(String(node.side)) && isTextUpTo(node.note, 40) && mapStates.includes(String(node.state)));
  const linksFit = value.links.every((link) => isObject(link) && typeof link.from === "string" && typeof link.to === "string" && typeof link.packets === "boolean" && typeof link.outside === "boolean");
  const chipsFit = value.chips.every((chip) => isObject(chip) && isTextUpTo(chip.text, 120) && mapTones.includes(String(chip.tone)));
  return nodesFit && linksFit && chipsFit;
}

/**
 * @param {string} state
 * @returns {string}
 */
export function stateWord(state) {
  return state === "warn" ? "needs a look" : state === "problem" ? "problem" : state === "off" ? "off" : "";
}
