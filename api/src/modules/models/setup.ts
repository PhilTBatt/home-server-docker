import { join } from "node:path";
import { createFileStore } from "../workshop/files.js";
import { createModels, type Models } from "./models.js";
import { createModelPictures, pictureMostBytes, pictureStoreBytes, pictureStoreFiles, type ModelPictures } from "./pictures.js";
import { createPolite } from "./polite.js";
import { createPrintables, createRest, printablesBlockedMs, printablesMediaHost } from "./printables.js";
import { createThingiverse } from "./thingiverse.js";
import { modelGapMs } from "./types.js";

export const modelPicturesFolder = "model-pictures";
export type ModelParts = { models: Models; pictures: ModelPictures };

export function createModelParts(options: { dataDir: string; thingiverseToken: string | null; fetcher?: typeof fetch; log?: (facts: Record<string, string | number>, line: string) => void; gapMs?: number; wait?: (ms: number) => Promise<void>; now?: () => number }): ModelParts {
  const gapMs = options.gapMs ?? modelGapMs;
  const log = (line: string) => (facts: Record<string, string | number>) => options.log?.(facts, line);
  const store = createFileStore({ dir: join(options.dataDir, modelPicturesFolder), mostBytes: pictureStoreBytes, mostFiles: pictureStoreFiles, mostFileBytes: pictureMostBytes });
  const rest = createRest(printablesBlockedMs, options.now);
  const pictures = createModelPictures({ store, polite: createPolite({ gapMs: Math.min(gapMs, 200), wait: options.wait, mostWaiting: 40 }), fetcher: options.fetcher, now: options.now, resting: (host) => host === printablesMediaHost && rest.why() !== null, log: log("a model's picture") });
  const printables = createPrintables({ polite: createPolite({ gapMs, wait: options.wait }), fetcher: options.fetcher, now: options.now, rest, log: log("Printables") });
  const thingiverse = options.thingiverseToken === null ? null : createThingiverse({ token: options.thingiverseToken, polite: createPolite({ gapMs, wait: options.wait }), fetcher: options.fetcher, log: log("Thingiverse") });
  return { pictures, models: createModels({ printables, thingiverse, pictures, log: log("a model search") }) };
}
