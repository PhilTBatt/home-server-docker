// @ts-check

export const undoStaysMs = 8_000;

/** @type {WeakMap<HTMLElement, UndoLine>} */
const made = new WeakMap();

/**
 * @typedef {{ say: (text: string, back?: (() => void) | null) => void, clear: () => void }} UndoLine
 */

/**
 * @param {HTMLElement} box
 * @returns {UndoLine}
 */
export function createUndoLine(box) {
  const had = made.get(box);
  if (had !== undefined) return had;
  const line = lineOf(box);
  made.set(box, line);
  return line;
}

/**
 * @param {HTMLElement} box
 * @returns {UndoLine}
 */
function lineOf(box) {
  const words = /** @type {HTMLElement} */ (box.querySelector(".undo-words"));
  const button = /** @type {HTMLButtonElement} */ (box.querySelector(".undo-press"));
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {(() => void) | null} */
  let undo = null;

  const clear = () => {
    clearTimeout(timer);
    undo = null;
    box.hidden = true;
    words.textContent = "";
  };

  button.addEventListener("click", () => {
    const run = undo;
    clear();
    run?.();
  });

  return {
    /**
     * @param {string} text
     * @param {(() => void) | null} [back]
     */
    say(text, back = null) {
      clearTimeout(timer);
      undo = back;
      words.textContent = text;
      button.hidden = back === null;
      box.hidden = false;
      timer = setTimeout(clear, undoStaysMs);
    },
    clear,
  };
}
