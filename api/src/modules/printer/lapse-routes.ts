import type { FastifyPluginAsync } from "fastify";
import { frameIdPattern } from "./frames.js";
import type { PrintRecord, Prints } from "./history.js";
import { cameraCallers, printerGuest, printerLocked, printerOff } from "./routes.js";
import { lapseFps, mostLayer, type Lapses } from "./timelapse.js";
import { clockOf } from "./view.js";

export const noLapse = { error: "The hub has no timelapse for that print" };
export const noLapseFrame = { error: "That timelapse has no picture for that layer" };
export const lapseWallOnly = { error: "The wall only plays the timelapse of the last print" };
export const lapseFewest = 2;
export const lapseFrameCaching = "private, no-cache";

export function lapseFrameTag(id: string, layer: number): string {
  return `"${id}-${layer}"`;
}

export type LapseView = { id: string; frames: number[]; fps: number; name: string | null; result: PrintRecord["result"]; endedClock: string | null };
export type LapseWallPage = { kind: "timelapse"; guest: boolean; id: string | null; frames: number[]; fps: number; name: string | null; word: string; endedClock: string | null };
export type LapseWatch = { lapses: Lapses; prints: Prints };
export type LapseRouteOptions = { on: boolean; watch?: LapseWatch; guest: () => boolean; locked: () => boolean };

const words: Record<PrintRecord["result"], string> = { running: "Printing", finished: "Finished", failed: "Failed", stopped: "Stopped", unknown: "Ended" };

export async function lapseOf(watch: LapseWatch, record: PrintRecord | null): Promise<LapseView | null> {
  if (record === null) return null;
  const frames = await watch.lapses.frames(record.id).catch(() => []);
  if (frames.length < lapseFewest) return null;
  const clock = record.endedAt === null || record.unseenEnd === true ? "" : clockOf(record.endedAt);
  return { id: record.id, frames, fps: lapseFps, name: record.name, result: record.result, endedClock: clock === "" ? null : clock };
}

export async function lapseWallPage(watch: LapseWatch, guest: boolean): Promise<LapseWallPage> {
  const blank: LapseWallPage = { kind: "timelapse", guest, id: null, frames: [], fps: lapseFps, name: null, word: "", endedClock: null };
  if (guest) return blank;
  const lapse = await lapseOf(watch, watch.prints.last());
  return lapse === null ? blank : { kind: "timelapse", guest: false, id: lapse.id, frames: lapse.frames, fps: lapse.fps, name: lapse.name, word: words[lapse.result], endedClock: lapse.endedClock };
}

export const lapseRoutes: FastifyPluginAsync<LapseRouteOptions> = async (app, options) => {
  const watch = options.watch;

  app.addHook("preHandler", async (request, reply) => {
    if (!options.on || watch === undefined) return reply.code(404).send(printerOff);
    if (request.caller !== "login" && request.caller !== "wall") return reply.code(403).send(cameraCallers);
    if (options.locked()) return reply.code(423).send(printerLocked);
    if (options.guest()) return reply.code(409).send(printerGuest);
  });

  app.get("/lapse", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (watch === undefined) return reply.code(404).send(printerOff);
    return { lapse: await lapseOf(watch, watch.prints.last()) };
  });

  app.get<{ Params: { id: string } }>("/lapses/:id", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (watch === undefined) return reply.code(404).send(printerOff);
    if (request.caller !== "login") return reply.code(403).send(cameraCallers);
    const lapse = frameIdPattern.test(request.params.id) ? await lapseOf(watch, await watch.prints.get(request.params.id)) : null;
    if (lapse === null) return reply.code(404).send(noLapse);
    return { lapse };
  });

  app.get<{ Params: { id: string; layer: string } }>("/lapses/:id/frames/:layer", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (watch === undefined) return reply.code(404).send(printerOff);
    const { id, layer } = request.params;
    if (!frameIdPattern.test(id) || !/^\d{1,6}$/.test(layer) || Number(layer) > mostLayer) return reply.code(404).send(noLapseFrame);
    if (request.caller === "wall" && watch.prints.last()?.id !== id) return reply.code(403).send(lapseWallOnly);
    const jpeg = await watch.lapses.read(id, Number(layer));
    if (jpeg === null) return reply.code(404).send(noLapseFrame);
    reply.header("cache-control", lapseFrameCaching).header("etag", lapseFrameTag(id, Number(layer)));
    if (request.headers["if-none-match"] === lapseFrameTag(id, Number(layer))) return reply.code(304).send();
    return reply.header("content-type", "image/jpeg").header("x-content-type-options", "nosniff").header("content-security-policy", "default-src 'none'; sandbox").send(jpeg);
  });
};
