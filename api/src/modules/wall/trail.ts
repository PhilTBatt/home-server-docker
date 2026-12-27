import type { JarvisDesk } from "./jarvis.js";
import { shownMsOf } from "./pages.js";
import { nameOf } from "./places.js";

export const mostTrail = 12;

export type PageUp = { page: string; name: string; opens: number };
export type Trail = {
  moved(from: PageUp | null, to: PageUp): void;
  back(opens: number): string | null;
  sideways<T>(work: () => Promise<T>): Promise<T>;
  forget(): void;
  names(): readonly string[];
};

export function createTrail(): Trail {
  let names: string[] = [];
  let aside = 0;
  let here: number | null = null;
  return {
    moved(from, to) {
      if (from === null || from.opens !== here) names = [];
      here = to.opens;
      if (from === null || aside > 0 || from.page === to.page) return;
      names = [...names, from.name].slice(-mostTrail);
    },
    back(opens) {
      if (opens !== here) names = [];
      return names.pop() ?? null;
    },
    async sideways(work) {
      aside++;
      try {
        return await work();
      } finally {
        aside--;
      }
    },
    forget: () => void (names = []),
    names: () => [...names],
  };
}

export function trailDesk(desk: JarvisDesk, trail: Trail): JarvisDesk {
  const up = (at: number): PageUp | null => {
    const { page, opens } = desk.view(at);
    return page === null || page.ageMs >= shownMsOf(page) ? null : { page: page.id, name: nameOf(page), opens };
  };
  return {
    ...desk,
    openPage(id, by, at, forMs, tab) {
      const was = up(at);
      const seq = desk.openPage(id, by, at, forMs, tab);
      const now = up(at);
      if (now !== null) trail.moved(was, now);
      return seq;
    },
    closePage(at) {
      trail.forget();
      return desk.closePage(at);
    },
  };
}
