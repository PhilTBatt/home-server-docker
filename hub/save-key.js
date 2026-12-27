// @ts-check

export const saveKeyHeader = "Save-Key";

/** @type {Map<string, string>} */
const unanswered = new Map();

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function inHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * @returns {string}
 */
export function newSaveKey() {
  return inHex(crypto.getRandomValues(new Uint8Array(16)));
}

/**
 * @param {string} save
 * @returns {string}
 */
export function keyUntilSaved(save) {
  const key = unanswered.get(save) ?? newSaveKey();
  unanswered.set(save, key);
  return key;
}

/**
 * @param {string} save
 */
export function saveAnswered(save) {
  unanswered.delete(save);
}

/**
 * @param {Blob} what
 * @returns {Promise<string>}
 */
export async function markOf(what) {
  return inHex(new Uint8Array(await crypto.subtle.digest("SHA-256", await what.arrayBuffer())));
}

/**
 * @param {string} url
 * @param {Blob} photo
 * @returns {Promise<string>}
 */
export async function photoSave(url, photo) {
  return `${url} ${await markOf(photo).catch(() => newSaveKey())}`;
}
