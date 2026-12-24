// @ts-check

export const undoStaysMs = 8_000;

/**
 * @param {HTMLElement} box
 */
export function createUndoLine(box) {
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
