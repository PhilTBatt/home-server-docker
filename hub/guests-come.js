// @ts-check
import { within } from "./kept.js";

export const guestLookMs = 10_000;

/**
 * @param {{ all: HTMLElement, load: () => unknown, busy?: () => boolean, came?: () => unknown }} page
 */
export function followGuests(page) {
  /** @type {boolean | null} */
  let here = null;
  let turn = 0;
  const look = async () => {
    if (document.hidden) return;
    const mine = ++turn;
    const response = await fetch("/api/mode", { cache: "no-store", signal: within(guestLookMs) }).catch(() => null);
    /** @type {unknown} */
    const reply = response?.ok === true ? await response.json().catch(() => null) : null;
    if (mine !== turn || typeof reply !== "object" || reply === null || !("mode" in reply) || page.busy?.() === true) return;
    const now = reply.mode === "guest";
    const was = here;
    here = now;
    if (now === (was ?? false)) return;
    if (now) {
      page.all.hidden = true;
      page.came?.();
    }
    await page.load();
  };
  void look();
  setInterval(look, guestLookMs);
  document.addEventListener("visibilitychange", look);
}
