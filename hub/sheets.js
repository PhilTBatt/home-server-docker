// @ts-check

/**
 * @typedef {{ id: string, name: string, note?: string }} Option
 * @typedef {{ title: string, options: Option[], chosen: string | null, picked: (id: string) => void }} Choice
 * @typedef {{ title: string, note: string, words: string }} Reading
 */

const swipeToCloseBy = 60;

/**
 * @param {{ over: (close: () => void) => () => void }} levels
 * @param {(id: string) => void} [opened]
 */
export function createSheets(levels, opened = () => {}) {
  const pickSheet = /** @type {HTMLDialogElement} */ (document.getElementById("pick-sheet"));
  const pickTitle = /** @type {HTMLElement} */ (document.getElementById("pick-title"));
  const pickOptions = /** @type {HTMLElement} */ (document.getElementById("pick-options"));
  const sheets = /** @type {HTMLDialogElement[]} */ ([...document.querySelectorAll("dialog.sheet")]);
  let answering = false;
  document.addEventListener("pointerdown", () => {
    answering = false;
  }, true);
  const answers = new MutationObserver((changes) => {
    for (const { target } of changes) {
      const answer = /** @type {Element} */ (target).closest("p[aria-live]");
      if (answering && answer !== null && answer.textContent !== "" && answer.closest("dialog")?.open === true) answer.scrollIntoView({ block: "nearest" });
    }
  });

  /**
   * @param {HTMLDialogElement} sheet
   * @param {{ focus: () => void } | null} [from]
   */
  const open = (sheet, from = null) => {
    if (sheet.open || sheet.closest("[hidden]") !== null) return;
    sheet.showModal();
    opened(sheet.id);
    const closed = levels.over(() => sheet.close());
    sheet.addEventListener("close", () => {
      closed();
      from?.focus();
    }, { once: true });
  };

  for (const sheet of sheets) {
    /** @type {number | null} */
    let from = null;
    const top = sheet.querySelector(".sheet-top");
    sheet.addEventListener("click", () => {
      answering = true;
    }, true);
    for (const answer of sheet.querySelectorAll("p[aria-live]")) answers.observe(answer, { childList: true });
    sheet.querySelector(".sheet-close")?.addEventListener("click", () => sheet.close());
    sheet.addEventListener("click", (event) => {
      if (event.target === sheet && event.clientY < sheet.getBoundingClientRect().top) sheet.close();
    });
    top?.addEventListener("pointerdown", (event) => {
      from = /** @type {PointerEvent} */ (event).clientY;
    });
    top?.addEventListener("pointerup", (event) => {
      const far = from === null ? 0 : /** @type {PointerEvent} */ (event).clientY - from;
      from = null;
      if (far >= swipeToCloseBy) sheet.close();
    });
    top?.addEventListener("pointercancel", () => {
      from = null;
    });
  }

  return {
    open,
    /**
     * @param {HTMLElement} button
     * @param {Reading} what
     */
    read(button, what) {
      for (const [id, text] of Object.entries({ "read-title": what.title, "read-note": what.note, "read-words": what.words })) /** @type {HTMLElement} */ (document.getElementById(id)).textContent = text;
      open(/** @type {HTMLDialogElement} */ (document.getElementById("read-sheet")), button);
    },
    closeRead() {
      /** @type {HTMLDialogElement} */ (document.getElementById("read-sheet")).close();
    },
    closePick() {
      pickSheet.close();
      pickTitle.textContent = "";
      pickOptions.replaceChildren();
    },
    closeAll() {
      for (const sheet of sheets) sheet.close();
    },
    /**
     * @param {HTMLElement} button
     * @param {Choice} choice
     */
    pick(button, choice) {
      pickTitle.textContent = choice.title;
      pickOptions.replaceChildren(...choice.options.map((one) => {
        const option = document.createElement("button");
        option.type = "button";
        option.className = "option";
        option.setAttribute("aria-pressed", String(one.id === choice.chosen));
        const name = document.createElement("span");
        name.className = "option-name";
        name.textContent = one.name;
        option.append(name);
        if (one.note !== undefined) {
          const note = document.createElement("span");
          note.className = "option-note";
          note.textContent = one.note;
          option.append(note);
        }
        option.addEventListener("click", () => {
          pickSheet.close();
          choice.picked(one.id);
        });
        return option;
      }));
      open(pickSheet, button);
    },
  };
}
