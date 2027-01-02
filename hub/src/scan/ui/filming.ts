import { covered, createCalm, hintFor, recentMost, sharpEnough, steady, wanted, wellPlaced, type Coverage, type Hint, type Look } from "../guide.js";
import type { Link } from "../link.js";
import type { Where } from "../scan.js";

export type FilmView = { taken: number; have: Coverage; where: Where | null; hint: Hint };
export type FilmDeps = {
  link: Pick<Link, "look" | "keep" | "drop" | "clear">;
  grab: (full: boolean) => Promise<ImageBitmap | null>;
  camera: () => number;
  now: () => number;
  later: (ms: number) => Promise<void>;
  kept: () => void;
  changed: (view: FilmView) => void;
};
export type Filming = ReturnType<typeof createFilming>;

export const lookEveryMs = 170;
export const restMs = 30;
export const calmLooks = 3;
export const emptyFilm: FilmView = { taken: 0, have: covered([]), where: null, hint: "mat" };

export function createFilming(deps: FilmDeps) {
  const kept = new Map<number, Where>();
  const recent = new Map<number, number[]>();
  let view = emptyFilm;
  let have = emptyFilm.have;
  let run = 0;
  let last: Look | null = null;
  let calm = createCalm<Hint>("mat", calmLooks);

  const show = (where: Where | null, good: boolean) => {
    view = { taken: kept.size, have, where, hint: calm(hintFor(have, where, good)) };
    deps.changed(view);
  };
  const once = async (mine: number): Promise<void> => {
    const camera = deps.camera();
    const picture = await deps.grab(false);
    if (picture === null) return;
    if (mine !== run) return picture.close();
    const at = deps.now();
    const where = await deps.link.look(picture);
    if (mine !== run) return;
    const now: Look = { where, at };
    const still = steady(last, now);
    last = now;
    if (where === null) return show(null, false);
    const sharps = recent.get(camera) ?? [];
    recent.set(camera, sharps);
    const sharp = sharpEnough(sharps, where.sharp);
    sharps.push(where.sharp);
    if (sharps.length > recentMost) sharps.shift();
    const good = still && sharp;
    if (!good || !wellPlaced(where) || !wanted(have, where)) return show(where, good);
    const full = await deps.grab(true);
    if (full === null) return show(where, good);
    if (mine !== run || deps.camera() !== camera) return full.close();
    const taken = await deps.link.keep(full, camera);
    if (mine !== run) return deps.link.drop(taken.id);
    if (taken.where === null || !wellPlaced(taken.where) || !wanted(have, taken.where) || !sharpEnough(sharps, taken.where.sharp)) {
      deps.link.drop(taken.id);
      return show(where, good);
    }
    kept.set(taken.id, taken.where);
    have = covered([...kept.values()]);
    deps.kept();
    show(taken.where, good);
  };
  return {
    view: () => view,
    async start(): Promise<void> {
      run += 1;
      const mine = run;
      last = null;
      calm = createCalm<Hint>("mat", calmLooks);
      while (mine === run) {
        const began = deps.now();
        await once(mine);
        if (mine !== run) return;
        await deps.later(Math.max(restMs, lookEveryMs - (deps.now() - began)));
      }
    },
    stop() {
      run += 1;
    },
    clear() {
      run += 1;
      kept.clear();
      recent.clear();
      deps.link.clear();
      have = emptyFilm.have;
      view = emptyFilm;
      deps.changed(view);
    },
  };
}
