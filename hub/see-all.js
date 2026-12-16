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
     * @returns {T[]}
     */
    shown(rows) {
      button.hidden = rows.length <= how.most;
      button.textContent = all ? "Show fewer" : how.all(rows.length);
      button.setAttribute("aria-expanded", String(all));
      return all ? rows : rows.slice(0, how.most);
    },
    fewer() {
      all = false;
    },
  };
}
