import { makerWorldLinksMost, makerWorldSearch } from "./makerworld.js";
import type { ModelPictures } from "./pictures.js";
import type { Printables } from "./printables.js";
import type { Thingiverse } from "./thingiverse.js";
import { modelRefPattern, modelResultsMost, ModelSourceFailed, type ModelDetails, type ModelDetailsRead, type ModelRead, type ModelResult, type SourceWhy } from "./types.js";

export type SourceState = { state: "ok"; found: number } | { state: "failed"; why: SourceWhy; says: string } | { state: "off"; says: string };
export type ModelsFound = { query: string; at: string; by: "phone" | "jarvis" | "claude"; sources: { printables: SourceState; thingiverse: SourceState; makerworld: { search: string; links: number } }; results: ModelResult[]; design: string };
export type Models = {
  search(query: string, by: ModelsFound["by"]): Promise<ModelsFound>;
  last(): ModelsFound | null;
  addLinks(query: string, links: ModelResult[]): ModelsFound | null;
  details(ref: string): Promise<ModelDetails | null>;
  forget(): void;
};

export const thingiverseOffSays = "Thingiverse needs a token of its own (THINGIVERSE_TOKEN), which isn't set";
export const modelsFoundKeepMs = 24 * 60 * 60_000;
export const designPrefix = "design: ";

export function designText(query: string): string {
  return `${designPrefix}${query}`.slice(0, 80).trim();
}

function failedState(error: unknown, who: string): SourceState {
  if (error instanceof ModelSourceFailed) return { state: "failed", why: error.kind, says: error.message };
  return { state: "failed", why: "failed", says: `The hub couldn't read ${who}` };
}

export function mixed(lists: readonly ModelResult[][], most: number): ModelResult[] {
  const out: ModelResult[] = [];
  for (let index = 0; out.length < most && lists.some((list) => index < list.length); index++) for (const list of lists) if (index < list.length && out.length < most) out.push(list[index]);
  return out;
}

export function createModels(options: { printables: Printables; thingiverse: Thingiverse | null; pictures: ModelPictures; now?: () => number; log?: (facts: Record<string, string | number>) => void }): Models {
  const now = options.now ?? Date.now;
  let found: ModelsFound | null = null;
  let asked = 0;
  let newest = 0;
  const shown = (model: ModelRead): ModelResult => {
    const { image, ...rest } = model;
    return { ...rest, picture: options.pictures.keyOf(image) };
  };
  const detailed = (model: ModelDetailsRead): ModelDetails => {
    const { image, images, ...rest } = model;
    return { ...rest, picture: options.pictures.keyOf(image), pictures: images.flatMap((one) => options.pictures.keyOf(one) ?? []) };
  };
  const current = () => {
    if (found !== null && now() - Date.parse(found.at) > modelsFoundKeepMs) found = null;
    return found;
  };
  return {
    async search(query, by) {
      const turn = ++asked;
      const [printables, thingiverse] = await Promise.all([
        options.printables.search(query).then(
          (list) => ({ list: list.map(shown), state: { state: "ok", found: list.length } as SourceState }),
          (error: unknown) => ({ list: [] as ModelResult[], state: failedState(error, "Printables") }),
        ),
        options.thingiverse === null
          ? Promise.resolve({ list: [] as ModelResult[], state: { state: "off", says: thingiverseOffSays } as SourceState })
          : options.thingiverse.search(query).then(
              (list) => ({ list: list.map(shown), state: { state: "ok", found: list.length } as SourceState }),
              (error: unknown) => ({ list: [] as ModelResult[], state: failedState(error, "Thingiverse") }),
            ),
      ]);
      const kept = current();
      const links = kept !== null && kept.query.toLowerCase() === query.toLowerCase() ? kept.results.filter((one) => one.source === "makerworld") : [];
      const made: ModelsFound = { query, at: new Date(now()).toISOString(), by, sources: { printables: printables.state, thingiverse: thingiverse.state, makerworld: { search: makerWorldSearch(query), links: links.length } }, results: [...mixed([printables.list, thingiverse.list], modelResultsMost * 2), ...links], design: designText(query) };
      options.log?.({ event: "searched", by, found: made.results.length, printables: printables.state.state, thingiverse: thingiverse.state.state });
      if (turn > newest) {
        newest = turn;
        found = made;
      }
      return made;
    },
    last: () => current(),
    addLinks(query, links) {
      const kept = current();
      if (kept === null || kept.query.toLowerCase() !== query.toLowerCase()) return null;
      const before = kept.results.filter((one) => one.source === "makerworld");
      const fresh = links.filter((one) => !before.some((other) => other.link === one.link)).slice(0, Math.max(0, makerWorldLinksMost - before.length));
      found = { ...kept, results: [...kept.results, ...fresh], sources: { ...kept.sources, makerworld: { ...kept.sources.makerworld, links: before.length + fresh.length } } };
      options.log?.({ event: "links", added: fresh.length });
      return found;
    },
    async details(ref) {
      const read = modelRefPattern.exec(ref);
      if (read === null) return null;
      const id = ref.slice(read[1].length + 1);
      if (read[1] === "printables") return detailed(await options.printables.details(id));
      if (options.thingiverse === null) throw new ModelSourceFailed("refused", thingiverseOffSays);
      return detailed(await options.thingiverse.details(id));
    },
    forget() {
      found = null;
      newest = asked;
      options.printables.forget();
      options.thingiverse?.forget();
    },
  };
}
