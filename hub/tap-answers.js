// @ts-check

export const tapPollMs = 2_000;
export const mostAnswers = 3;
export const mostAnswerChars = 40;

/**
 * @typedef {{ taps: boolean, key: string | null, answers: string[] }} TapAnswers
 */

/**
 * @param {unknown} value
 * @returns {string[] | null}
 */
export function answerList(value) {
  if (!Array.isArray(value) || value.length > mostAnswers) return null;
  /** @type {string[]} */
  const list = [];
  for (const one of value) {
    if (typeof one !== "string") return null;
    const plain = one.replace(/\s+/g, " ").trim();
    if (plain === "" || plain.length > mostAnswerChars) return null;
    list.push(plain);
  }
  return list;
}

/**
 * @param {unknown} reply
 * @returns {TapAnswers | null}
 */
export function readTapAnswers(reply) {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return null;
  const { taps, key, answers } = /** @type {Record<string, unknown>} */ (reply);
  const list = answerList(answers);
  if (typeof taps !== "boolean" || (key !== null && typeof key !== "string") || list === null) return null;
  return key === null || !taps ? { taps, key: null, answers: [] } : { taps, key, answers: list };
}

/**
 * @param {Document} doc
 * @param {readonly string[]} answers
 * @param {(answer: string) => void} onTap
 * @returns {HTMLButtonElement[]}
 */
export function answerButtons(doc, answers, onTap) {
  return answers.map((answer) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "talk-tap";
    button.textContent = answer;
    button.addEventListener("click", () => onTap(answer));
    return button;
  });
}

/**
 * @param {{ running?: boolean, answers?: unknown } | null} jarvis
 * @returns {string | null}
 */
export function sayHint(jarvis) {
  if (jarvis === null || jarvis.running !== true) return null;
  const list = answerList(jarvis.answers);
  if (list === null || list.length === 0) return null;
  return `say: ${list.map((one) => `“${one}”`).join(" or ")}`;
}

/**
 * @param {string} key
 * @param {string} answer
 * @returns {string}
 */
export function tapBody(key, answer) {
  return JSON.stringify({ key, answer });
}
