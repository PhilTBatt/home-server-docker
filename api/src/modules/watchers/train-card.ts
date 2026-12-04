import type { TrainCard } from "./train.js";
import type { Watchers } from "./watchers.js";

export type WallTrainWatch = Omit<TrainCard, "dot">;

export function wallTrainWatches(watchers: Watchers, guest: boolean, now: Date): WallTrainWatch[] {
  if (guest) return [];
  try {
    return watchers.trainCards(now).map(({ dot: _dot, ...card }) => card);
  } catch {
    return [];
  }
}

export function withTrainWatchCard<Picture extends object>(picture: () => Promise<Picture>, watchers: Watchers | undefined, guest: () => boolean): () => Promise<Picture & { trainWatch?: WallTrainWatch[] }> {
  if (watchers === undefined) return picture;
  return async () => ({ ...(await picture()), trainWatch: wallTrainWatches(watchers, guest(), new Date()) });
}
