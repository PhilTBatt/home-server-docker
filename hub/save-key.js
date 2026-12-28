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

export const sameEntryMs = 12 * 60 * 60_000;

/**
 * @returns {{ keyFor: (words: string) => string, closed: () => void, answered: () => void }}
 */
export function createFormKey() {
  /** @type {{ key: string, words: string, at: number, closed: boolean } | null} */
  let lost = null;
  return {
    keyFor(words) {
      const key = lost === null || (lost.closed && (lost.words !== words || Date.now() - lost.at > sameEntryMs)) ? newSaveKey() : lost.key;
      lost = { key, words, at: Date.now(), closed: false };
      return key;
    },
    closed() {
      if (lost !== null) lost.closed = true;
    },
    answered() {
      lost = null;
    },
  };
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
