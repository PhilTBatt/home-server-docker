import { RttError } from "../rtt/client.js";
import { mostTrainWatches, readTrainAsk, trainKind, TrainWatchError, watchAfterMs, type TrainFollow } from "./train.js";
import { mostWatchers, type Watchers } from "./watchers.js";

export { trainKind };

export type TrainAnswer = { code: number; body: unknown };

export function trainFailure(error: unknown): TrainAnswer {
  if (error instanceof TrainWatchError) {
    if (error.problem === "station-ambiguous") return { code: 409, body: { error: error.message, choices: error.choices } };
    if (error.problem === "no-train") return { code: 404, body: { error: error.message, nearest: error.nearest } };
    if (error.problem === "already-gone") return { code: 409, body: { error: error.message } };
    return { code: 404, body: { error: error.message } };
  }
  if (error instanceof RttError) {
    const code = error.problem === "not-found" ? 404 : error.problem === "limited" ? 429 : 502;
    return { code, body: { error: `Couldn't find the train on Realtime Trains: ${error.message}` } };
  }
  return { code: 502, body: { error: "Couldn't find the train: something went wrong in the hub" } };
}

export async function addTrainWatch(watchers: Watchers, follow: TrainFollow, body: unknown, now: Date): Promise<TrainAnswer> {
  const ask = readTrainAsk(body, now.getTime());
  if ("refused" in ask) return { code: 400, body: { error: ask.refused } };
  const all = watchers.list();
  if (all.length >= mostWatchers) return { code: 409, body: { error: `${mostWatchers} things are already being watched, the most at once: cancel one first` } };
  if (all.filter((one) => one.kind === trainKind).length >= mostTrainWatches) return { code: 409, body: { error: `${mostTrainWatches} trains are already being watched, the most at once, to keep inside Realtime Trains' free limits: cancel one first` } };
  let watch;
  try {
    watch = await follow.resolve(ask, now.getTime());
  } catch (error) {
    return trainFailure(error);
  }
  const added = watchers.add({ watch, hours: 1, until: Math.max(watch.bookedMs + watchAfterMs, now.getTime() + watchAfterMs) }, now);
  if ("refused" in added) return { code: 409, body: { error: added.refused } };
  return { code: 200, body: added.added };
}
