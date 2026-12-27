// @ts-check

export const saveKeyHeader = "Save-Key";

/**
 * @returns {string}
 */
export function newSaveKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
