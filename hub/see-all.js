// @ts-check

/**
 * @param {HTMLElement} button
 * @param {{ most: number, all: (total: number) => string, redraw: () => void }} how
 */
export function createSeeAll(button, how) {
  let all = false;
  button.addEventListener("click", () => {
    all = !all;
    how.redraw();
  });
  return {
    /**
     * @template T
     * @param {T[]} rows
     * @param {(row: T) => boolean} [always]
     * @returns {T[]}
     */
    shown(rows, always = () => false) {
      const few = rows.filter((row, index) => index < how.most || always(row));
      button.hidden = few.length === rows.length;
      button.textContent = all ? "Show fewer" : how.all(rows.length);
      button.setAttribute("aria-expanded", String(all));
      return all ? rows : few;
    },
    fewer() {
      all = false;
    },
  };
}
