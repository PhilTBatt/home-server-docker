// @ts-check

export const lateAnswerNote = "That question had gone before your answer got there, so it wasn't counted.";

/**
 * @param {boolean} yes
 * @param {number} asks
 * @returns {string}
 */
export function answerBody(yes, asks) {
  return JSON.stringify({ yes, asks });
}

/**
 * @param {number} status
 * @param {unknown} reply
 * @returns {string}
 */
export function refusedNote(status, reply) {
  if (status === 409) return lateAnswerNote;
  const error = typeof reply === "object" && reply !== null && !Array.isArray(reply) ? /** @type {Record<string, unknown>} */ (reply).error : undefined;
  return `Couldn't send your answer: ${typeof error === "string" ? error : `the API replied ${status}`}.`;
}

/**
 * @param {string} note
 * @param {string} state
 * @param {string} words
 * @returns {string}
 */
export function statusWith(note, state, words) {
  if (note === "" || state === "answered" || state === "failed") return words;
  return words === "" ? note : `${note} ${words}`;
}
