import type { Guide } from "../guides/guides.js";
import type { Walk } from "../guides/walk.js";
import { libraryIdPattern, type LibraryModel, type ModelLibrary } from "../modellibrary/library.js";
import type { ModelViews } from "../modellibrary/view.js";
import type { ApartCache } from "./cache.js";
import { buildGuide, modelOfGuide, namesOf } from "./guide.js";
import { goesWords, pieceContext, type PieceContext } from "./look.js";
import type { Apart } from "./pieces.js";
import type { KeptSteps } from "./steps.js";
import type { StepsStore } from "./store.js";

export const noSuchModel = "The library has no model with that id";
export const onePieceSays = "That model is one piece, so there's nothing to put together";
export const tooManySays = (count: number) => `That model comes in ${count} pieces, and the hub walks through 40 at most`;
export const noStepsSays = "Nobody's written how that goes together yet. On your phone, open it in Your models on the Workshop page and tap Put it together";

export type OpenedGuide = { guide: Guide } | { code: number; error: string; why?: "no steps" | "one piece" };
export type Built = { model: LibraryModel; apart: Apart; kept: KeptSteps | null };
export type Builds = {
  read(id: string): Promise<Built | { code: number; error: string }>;
  guide(id: string): Promise<OpenedGuide>;
  context(id: string, step: number, holding: boolean): Promise<PieceContext | null>;
  goes(id: string): Promise<Record<string, string>>;
  now(): string | null;
  changed(id: string): Promise<void>;
};

export function createBuilds(options: { library: ModelLibrary; views: ModelViews; cache: ApartCache; store: StepsStore; walk: () => Walk }): Builds {
  const { library, cache, store } = options;

  async function read(id: string): Promise<Built | { code: number; error: string }> {
    const model = libraryIdPattern.test(id) ? await library.get(id) : null;
    if (model === null) return { code: 404, error: noSuchModel };
    const facts = await cache.facts(model);
    if ("says" in facts) return { code: 422, error: facts.says };
    return { model, apart: facts.apart, kept: await store.get(id) };
  }

  const guideOf = (built: Built): OpenedGuide => {
    if (built.apart.tooMany !== null) return { code: 409, error: tooManySays(built.apart.tooMany), why: "one piece" };
    if (built.apart.pieces.length < 2) return { code: 409, error: onePieceSays, why: "one piece" };
    return built.kept === null ? { code: 409, error: noStepsSays, why: "no steps" } : { guide: buildGuide(built.model, built.apart, built.kept) };
  };

  const now = (): string | null => {
    const open = options.walk().open();
    return open === null ? null : modelOfGuide(open.guide);
  };

  return {
    read,
    async guide(id) {
      const built = await read(id);
      if ("error" in built) return built;
      const opened = guideOf(built);
      if ("guide" in opened) options.views.show(id);
      return opened;
    },
    async context(id, step, holding) {
      const built = await read(id);
      if ("error" in built) return null;
      if (built.kept !== null) return pieceContext(built.model.title, built.apart, built.kept, step, holding);
      const names = namesOf(built.apart, null);
      return { title: built.model.title, holding, step: null, pieces: built.apart.pieces.map((piece) => ({ id: piece.id, name: names[piece.id], size: piece.size })) };
    },
    async goes(id) {
      const built = await read(id);
      return "error" in built || built.kept === null ? {} : goesWords(built.apart, built.kept);
    },
    now,
    async changed(id) {
      if (now() !== id) return;
      const built = await read(id);
      const opened = "error" in built ? null : guideOf(built);
      const walk = options.walk();
      const open = walk.open();
      if (open === null || now() !== id) return;
      walk.drop();
      if (opened !== null && "guide" in opened) walk.beginGuide(opened.guide, { index: open.step - 1 });
    },
  };
}
