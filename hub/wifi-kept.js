// @ts-check
export const wifiKey = "gadget-wifi";

/** @typedef {{ wifiName: string, wifiPassword: string, address: string }} HomeWifi */

/**
 * @param {(name: string, password: string, address: string) => object | string} check
 * @returns {HomeWifi | null}
 */
export function keptWifi(check) {
  try {
    /** @type {unknown} */
    const kept = JSON.parse(localStorage.getItem(wifiKey) ?? "null");
    if (typeof kept !== "object" || kept === null) return null;
    const { wifiName, wifiPassword, address } = /** @type {Record<string, unknown>} */ (kept);
    if (typeof wifiName !== "string" || typeof wifiPassword !== "string" || typeof address !== "string" || typeof check(wifiName, wifiPassword, address) === "string") return null;
    return { wifiName, wifiPassword, address };
  } catch {
    return null;
  }
}

/**
 * @param {HomeWifi} wifi
 */
export function keepWifi({ wifiName, wifiPassword, address }) {
  try {
    localStorage.setItem(wifiKey, JSON.stringify({ wifiName, wifiPassword, address }));
  } catch {}
}

/**
 * @returns {boolean}
 */
export function dropWifi() {
  try {
    localStorage.removeItem(wifiKey);
    return true;
  } catch {
    return false;
  }
}
