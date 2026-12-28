// @ts-check

export const tapAnswersMs = 60_000;
export const inSightMs = 10_000;
const gap = 8;

/**
 * @param {Element | null} line
 * @returns {boolean}
 */
const answers = (line) => line !== null && line.id.endsWith("-status") && line.closest("dialog") === null;

/**
 * @param {HTMLElement[]} pages
 * @param {{ bar: HTMLElement | null, tall: () => number, now?: () => number }} view
 */
export function keepAnswersInSight(pages, view) {
  const now = view.now ?? (() => Date.now());
  let tapped = Number.NEGATIVE_INFINITY;
  /** @type {HTMLElement | null} */
  let held = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  const letGo = () => {
    clearTimeout(timer);
    held?.classList.remove("answer-held");
    if (held !== null) held.style.bottom = "";
    held = null;
  };

  /** @param {HTMLElement} line */
  const hold = (line) => {
    if (line === held || line.textContent !== "") letGo();
    if (line.textContent === "") return;
    const bar = view.bar?.getBoundingClientRect().height ?? 0;
    const box = line.getBoundingClientRect();
    if (box.top >= 0 && box.bottom <= view.tall() - bar) return;
    held = line;
    line.style.bottom = `${Math.round(bar) + gap}px`;
    line.classList.add("answer-held");
    timer = setTimeout(letGo, inSightMs);
  };

  const watcher = new MutationObserver((changes) => {
    if (now() - tapped > tapAnswersMs) return;
    const lines = new Set(changes.map(({ target }) => /** @type {Element} */ (target).closest("p[aria-live]")));
    for (const line of lines) if (answers(line)) hold(/** @type {HTMLElement} */ (line));
  });

  for (const page of pages) {
    page.addEventListener("click", () => {
      tapped = now();
    }, true);
    page.addEventListener("change", () => {
      tapped = now();
    }, true);
    for (const line of page.querySelectorAll("p[aria-live]")) if (answers(line)) watcher.observe(line, { childList: true });
  }
}
