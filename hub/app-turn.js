// @ts-check
import { sideways, stepFrom } from "./app-swipe.js";
import { moves } from "./motion.js";
import { isTab, pageOf, tabIds } from "./sections.js";

/**
 * @typedef {import("./sections.js").Route} Route
 * @typedef {{ now: () => Route, below: () => Route, covered: () => boolean, ready: (route: Route) => number, tab: (id: string, carried: boolean) => void, up: (carried: boolean) => void }} Levels
 * @typedef {{ between: (from: number, to: number, share: number) => void, rested: () => void }} Row
 */

export const slowest = 200;
export const givesBy = 0.22;
export const settleMs = 900;

/**
 * @param {Route} now
 * @param {Route} below
 * @param {1 | -1} way
 * @returns {{ route: Route, up: boolean } | null}
 */
export function besideOf(now, below, way) {
  const page = pageOf(now.page);
  if (page === null) return null;
  if (way === -1 && !isTab(page.id)) return { route: below, up: true };
  const id = tabIds[tabIds.indexOf(page.tab) + way];
  return id === undefined ? null : { route: { page: id, view: null }, up: false };
}

/**
 * @param {{ area: HTMLElement, levels: Levels, row: Row, drawn: (page: string) => void }} deps
 */
export function createTurns({ area, levels, row, drawn }) {
  /** @type {{ here: HTMLElement, from: number, beside: Map<number, { page: HTMLElement, route: Route, up: boolean } | null> } | null} */
  let held = null;
  let share = 0;
  let run = 0;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let late;
  /** @type {(() => void) | null} */
  let landing = null;
  const wide = () => Math.max(1, area.clientWidth);
  /** @param {string} id @returns {HTMLElement} */
  const boxOf = (id) => /** @type {HTMLElement} */ (document.getElementById(`page-${id}`));

  function rest() {
    run += 1;
    clearTimeout(late);
    if (held === null) return;
    const now = levels.now().page;
    for (const one of [held.here, ...[...held.beside.values()].flatMap((beside) => (beside === null ? [] : [beside.page]))]) {
      one.style.removeProperty("transform");
      one.style.removeProperty("--down");
      one.classList.remove("is-beside");
      one.hidden = one !== boxOf(now);
    }
    held = null;
    share = 0;
    area.classList.remove("is-turning");
    row.rested();
  }

  /** @param {1 | -1} way */
  function besideNow(way) {
    if (held === null) return null;
    const had = held.beside.get(way);
    if (had !== undefined) return had;
    const next = besideOf(levels.now(), levels.below(), way);
    if (next === null) {
      held.beside.set(way, null);
      return null;
    }
    const page = boxOf(next.route.page);
    const down = levels.ready(next.route);
    page.classList.add("is-beside");
    page.style.setProperty("--down", next.up ? `${-down}px` : "0px");
    page.hidden = false;
    drawn(next.route.page);
    const beside = { page, ...next };
    held.beside.set(way, beside);
    return beside;
  }

  /** @param {number} to */
  function lay(to) {
    if (held === null) return;
    const way = to >= 0 ? 1 : -1;
    const beside = to === 0 ? null : besideNow(way);
    share = beside === null ? to * givesBy : Math.max(-1, Math.min(1, to));
    held.here.style.transform = `translate3d(${(-share * wide()).toFixed(1)}px, 0, 0)`;
    for (const [side, one] of held.beside) {
      if (one === null) continue;
      one.page.hidden = side !== way;
      one.page.style.transform = `translate3d(${((side - share) * wide()).toFixed(1)}px, 0, 0)`;
    }
    const next = beside === null ? -1 : tabIds.indexOf(pageOf(beside.route.page)?.tab ?? "home");
    if (next !== -1 && next !== held.from) row.between(held.from, next, Math.abs(share));
    else row.rested();
  }

  /**
   * @param {number} to
   * @param {() => void} done
   */
  function glide(to, done) {
    const mine = ++run;
    const from = share;
    const long = Math.min(slowest, 110 + Math.abs(to - from) * 130);
    const began = performance.now();
    const step = () => {
      if (mine !== run) return;
      const part = Math.min(1, (performance.now() - began) / long);
      lay(from + (to - from) * (1 - (1 - part) ** 3));
      if (part < 1) requestAnimationFrame(step);
      else done();
    };
    if (!moves()) {
      lay(to);
      done();
    } else requestAnimationFrame(step);
  }

  sideways(area, {
    begin() {
      if (levels.covered()) return false;
      landing?.();
      rest();
      held = { here: boxOf(levels.now().page), from: tabIds.indexOf(pageOf(levels.now().page)?.tab ?? "home"), beside: new Map() };
      area.classList.add("is-turning");
      return true;
    },
    move: (by) => lay(-by / wide()),
    end(by, speed) {
      const step = stepFrom(-by / wide(), speed);
      const beside = step === 0 ? null : besideNow(step);
      if (step === 0 || beside === null) return glide(0, rest);
      landing = () => {
        landing = null;
        late = setTimeout(rest, settleMs);
        if (beside.up) levels.up(true);
        else levels.tab(beside.route.page, true);
      };
      glide(step, () => landing?.());
    },
  });

  return { rest };
}
