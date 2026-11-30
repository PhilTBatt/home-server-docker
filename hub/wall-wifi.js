// @ts-check

export const pageKeys = ["kind", "state", "network", "size", "rows"];
export const quietZone = 4;
export const sizes = [21, 25, 29, 33, 37, 41, 45, 49, 53, 57];
export const mostNetwork = 32;

/**
 * @typedef {{ kind: "wifi", state: "showing", network: string, size: number, rows: string[] } | { kind: "wifi", state: "guest-only" | "failed", network: null, size: 0, rows: [] }} WifiPage
 * @typedef {{ showing: boolean, network: string, note: string, box: number, path: string }} WifiView
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} value
 * @returns {boolean}
 */
function hasKeys(value) {
  const keys = Object.keys(value);
  return keys.length === pageKeys.length && pageKeys.every((key) => keys.includes(key));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isNetwork(value) {
  return typeof value === "string" && value.length > 0 && [...value].length <= mostNetwork && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is WifiPage}
 */
export function isWifiPage(value) {
  if (!isObject(value) || !hasKeys(value) || value.kind !== "wifi") return false;
  if (value.state === "guest-only" || value.state === "failed") return value.network === null && value.size === 0 && Array.isArray(value.rows) && value.rows.length === 0;
  if (value.state !== "showing" || !isNetwork(value.network)) return false;
  const size = value.size;
  if (typeof size !== "number" || !sizes.includes(size) || !Array.isArray(value.rows) || value.rows.length !== size) return false;
  const pattern = new RegExp(`^[01]{${size}}$`);
  return value.rows.every((row) => typeof row === "string" && pattern.test(row));
}

/**
 * @param {readonly string[]} rows
 * @returns {string}
 */
export function qrPath(rows) {
  const parts = [];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    let x = 0;
    while (x < row.length) {
      if (row[x] !== "1") {
        x++;
        continue;
      }
      let end = x;
      while (end < row.length && row[end] === "1") end++;
      parts.push(`M${x + quietZone} ${y + quietZone}h${end - x}v1h-${end - x}z`);
      x = end;
    }
  }
  return parts.join("");
}

/**
 * @param {WifiPage} page
 * @param {string | null} mode
 * @returns {WifiView}
 */
export function wifiView(page, mode) {
  if (page.state === "showing" && mode === "guest") return { showing: true, network: page.network, note: "Point your phone's camera at the code to join", box: page.size + quietZone * 2, path: qrPath(page.rows) };
  const note = page.state === "failed" ? "The hub couldn't make the code just now" : "The Wi-Fi code only shows in guest mode";
  return { showing: false, network: "", note, box: 0, path: "" };
}

/**
 * @param {{ id: string | null }} held
 * @param {string | null} openId
 * @returns {boolean}
 */
export function forgetsCode(held, openId) {
  return held.id === "wifi" && openId !== "wifi";
}
