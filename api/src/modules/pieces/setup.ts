import type { GuideDesk } from "../guides/open.js";
import type { Walk } from "../guides/walk.js";
import type { ModelLibrary } from "../modellibrary/library.js";
import type { ModelViews } from "../modellibrary/view.js";
import type { PersonalStore } from "../privacy/stores.js";
import { createBuilds, type Builds, type OpenedGuide } from "./builds.js";
import { modelOfGuide } from "./guide.js";
import { pieceSays, type PieceContext, type PieceSeen } from "./look.js";
import { createApartCache, type ApartCache } from "./cache.js";
import { createStepsDesk, type StepsDesk } from "./desk.js";
import { createOutlines, type Outlines } from "./outline.js";
import { pieceStepsStore } from "./privacy.js";
import { createStepsStore, type StepsStore } from "./store.js";

export type PieceParts = { builds: Builds; cache: ApartCache; store: StepsStore; desk: StepsDesk; outlines: Outlines; personal: PersonalStore; gone(id: string | null, builds?: Pick<GuideDesk, "builds" | "finished">): Promise<void> };

export const guestModelSay = "Guest mode is on, so your models stay hidden";

export function createPieceParts(options: { dir: string; library: ModelLibrary; views: ModelViews; walk: () => Walk; note?: (facts: Record<string, string | number | boolean>, line: string) => void }): PieceParts {
  const cache = createApartCache({ dir: options.dir, library: options.library, note: options.note });
  const store = createStepsStore({ dir: options.dir });
  const desk = createStepsDesk();
  const builds = createBuilds({ library: options.library, views: options.views, cache, store, walk: options.walk });
  const outlines = createOutlines({ library: options.library, cache });
  const parts: PieceParts = {
    builds,
    cache,
    store,
    desk,
    outlines,
    personal: pieceStepsStore(store, cache, () => parts.gone(null)),
    async gone(id, started) {
      desk.gone(id);
      outlines.gone(id);
      if (id === null) await store.forget();
      else await store.remove(id).catch(() => false);
      await cache.gone(id);
      const open = builds.now();
      if (open !== null && (id === null || open === id)) options.walk().drop();
      for (const one of (await started?.builds()) ?? []) {
        const model = modelOfGuide(one.id);
        if (model !== null && (id === null || model === id)) await started?.finished(one.id);
      }
    },
  };
  return parts;
}

export function modelForWalk(builds: Builds, guest: () => boolean): (id: string) => Promise<OpenedGuide> {
  return async (id) => (guest() ? { code: 409, error: guestModelSay } : builds.guide(id));
}

export function benchPieces(builds: Builds): { context(guide: string, step: number, holding: boolean): Promise<PieceContext | null>; says(answer: PieceSeen, piece: PieceContext): string } {
  const held = new WeakMap<PieceContext, Record<string, string>>();
  return {
    async context(guide, step, holding) {
      const model = modelOfGuide(guide);
      const context = model === null ? null : await builds.context(model, step, holding);
      if (model !== null && context !== null && holding) held.set(context, await builds.goes(model));
      return context;
    },
    says: (answer, piece) => pieceSays(answer, piece, held.get(piece)),
  };
}
