// @ts-check

/**
 * @typedef {HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement} Field
 * @typedef {Map<string, string>} Words
 * @typedef {{ key: string | null, turn: number, words: Words }} Sent
 */

export const halfTypedWords = "What you'd typed is still here. It isn't saved yet.";
export const openAgainWords = "What you'd typed is still here: open it again to save it.";
export const stillTypingWords = "The one before this is saved. This one isn't yet.";
export const saveWaitMs = 20_000;

/**
 * @param {Field} field
 * @returns {boolean}
 */
function ticks(field) {
  return field.type === "checkbox" || field.type === "radio";
}

/**
 * @param {Field} field
 * @returns {string}
 */
function nameOf(field) {
  return field.id || field.dataset.typed || field.value;
}

/**
 * @param {Field} field
 * @returns {string}
 */
function wordsIn(field) {
  return ticks(field) ? String(/** @type {HTMLInputElement} */ (field).checked) : field.value;
}

/**
 * @param {() => Field[]} fields
 */
export function createHalfTyped(fields) {
  /** @type {Map<string, Words>} */
  const kept = new Map();
  /** @type {string | null} */
  let key = null;
  /** @type {Words} */
  let was = new Map();
  let turn = 0;
  /** @type {Set<string>} */
  const waiting = new Set();

  const now = () => new Map(fields().map((field) => [nameOf(field), wordsIn(field)]));
  const put = (/** @type {string} */ name) => {
    const words = key === null ? undefined : kept.get(key)?.get(name);
    const field = words === undefined ? undefined : fields().find((one) => nameOf(one) === name);
    if (words === undefined || field === undefined) return;
    waiting.add(name);
    if (ticks(field)) /** @type {HTMLInputElement} */ (field).checked = words === "true";
    else if (field.tagName !== "SELECT" || [...(/** @type {HTMLSelectElement} */ (field)).options].some((one) => one.value === words)) field.value = words;
    else return;
    waiting.delete(name);
  };
  const same = (/** @type {Words} */ words) => {
    const here = now();
    return here.size === words.size && [...here].every(([name, one]) => words.get(name) === one);
  };
  const still = (/** @type {Sent} */ sent) => key !== null && (sent.turn === turn || (key === sent.key && same(sent.words)));

  return {
    /**
     * @param {string} id
     * @returns {boolean}
     */
    opened(id) {
      key = id;
      turn += 1;
      was = now();
      waiting.clear();
      const typed = kept.get(id) ?? new Map();
      for (const [name, words] of [...typed]) if (was.get(name) === words) typed.delete(name);
      if (typed.size === 0) kept.delete(id);
      for (const name of typed.keys()) put(name);
      return kept.has(id);
    },
    put,
    /**
     * @returns {boolean}
     */
    changed() {
      return key !== null && [...now()].some(([name, words]) => was.get(name) !== words);
    },
    shut() {
      if (key === null) return;
      const before = kept.get(key);
      const typed = new Map([...now()].flatMap(([name, words]) => (waiting.has(name) ? [[name, before?.get(name) ?? words]] : was.get(name) === words ? [] : [[name, words]])));
      if (typed.size === 0) kept.delete(key);
      else kept.set(key, typed);
      key = null;
    },
    /**
     * @returns {Sent}
     */
    sending() {
      return { key, turn, words: now() };
    },
    still,
    /**
     * @param {Sent} sent
     * @returns {boolean}
     */
    reopened(sent) {
      return key !== null && key === sent.key;
    },
    /**
     * @param {Sent} sent
     */
    saved(sent) {
      if (still(sent)) was = sent.words;
      const typed = sent.key === null ? undefined : kept.get(sent.key);
      if (sent.key === null || typed === undefined) return;
      for (const [name, words] of [...typed]) if (sent.words.get(name) === words) typed.delete(name);
      if (typed.size === 0) kept.delete(sent.key);
    },
    /**
     * @param {string} id
     */
    forget(id) {
      kept.delete(id);
      if (key === id) was = now();
    },
  };
}
