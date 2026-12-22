import type { FastifyPluginAsync } from "fastify";
import { cameraCallers, printerCallers, printerGuest, printerLocked, printerOff } from "./routes.js";
import { clockOf } from "./view.js";
import { lookIdPattern, readJudged, type PrintWatch, type WatchView } from "./watch.js";

export const watchNextWaitMs = 20_000;
export const watchVerdictLimit = 1024;
export const printWatchOff = { error: "Jarvis watching prints for failures is switched off" };
export const watchForJarvis = { error: "Only Jarvis, with his own token, takes a picture of a print to judge and answers it: it's his Claude key that looks, and no other token is handed the camera's picture" };
export const noSuchLook = { error: "There's no such look waiting for a verdict: each is answered once, within a few minutes" };
export const verdictShape = { error: "Send { verdict, sure } with kind only for a failed one, or { failed } as one of the fixed words" };
export const noProof = { error: "Jarvis hasn't paused or pinged about this print, so there's no picture of his to show" };

export type WatchCard = Omit<WatchView, "last"> & { on: true; guest?: true; last: (NonNullable<WatchView["last"]> & { clock: string }) | null };
export type WatchRouteOptions = { on: boolean; watcher?: PrintWatch; guest: () => boolean; locked: () => boolean };

export function watchCard(view: WatchView): WatchCard {
  return { on: true, ...view, last: view.last === null ? null : { ...view.last, clock: clockOf(view.last.at) } };
}

export const watchRoutes: FastifyPluginAsync<WatchRouteOptions> = async (app, options) => {
  const watcher = options.watcher;
  const closing = new AbortController();
  const quiet = { logLevel: "warn" as const };
  app.addHook("onClose", async () => closing.abort());
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  app.get("/watch", quiet, async (request, reply) => {
    if (!options.on) return reply.code(404).send(printerOff);
    if (watcher === undefined) return reply.code(404).send(printWatchOff);
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(printerCallers);
    if (options.locked()) return reply.code(423).send(printerLocked);
    const view = watcher.view();
    if (options.guest()) return { on: true, guest: true, state: "idle", everyMinutes: view.everyMinutes, fromLayer: view.fromLayer, last: null, acted: null, proof: false, today: 0, mostADay: view.mostADay } satisfies WatchCard;
    return watchCard(view);
  });

  app.get("/watch/frame", async (request, reply) => {
    if (!options.on) return reply.code(404).send(printerOff);
    if (watcher === undefined) return reply.code(404).send(printWatchOff);
    if (request.caller !== "login") return reply.code(403).send(cameraCallers);
    if (options.locked()) return reply.code(423).send(printerLocked);
    if (options.guest()) return reply.code(409).send(printerGuest);
    const jpeg = watcher.proof();
    if (jpeg === null) return reply.code(404).send(noProof);
    return reply.header("content-type", "image/jpeg").header("x-content-type-options", "nosniff").header("content-security-policy", "default-src 'none'; sandbox").send(jpeg);
  });

  app.get("/watch/next", quiet, async (request, reply) => {
    if (!options.on) return reply.code(404).send(printerOff);
    if (watcher === undefined) return reply.code(404).send(printWatchOff);
    if (request.caller !== "jarvis") return reply.code(403).send(watchForJarvis);
    const shut = () => options.locked() || options.guest();
    if (shut()) {
      watcher.drop();
      return reply.code(204).send();
    }
    let taken = watcher.take();
    if (taken === null) {
      const gone = new AbortController();
      reply.raw.once("close", () => gone.abort());
      await watcher.waitForWork(watchNextWaitMs, AbortSignal.any([gone.signal, closing.signal]));
      if (gone.signal.aborted || closing.signal.aborted) return reply.code(204).send();
      if (shut()) {
        watcher.drop();
        return reply.code(204).send();
      }
      taken = watcher.take();
    }
    if (taken === null) return reply.code(204).send();
    app.log.info({ printWatch: { look: taken.look, bytes: taken.jpeg.length, layer: taken.layer } }, "Jarvis took a picture of the print to judge");
    return reply.code(200).send({ look: taken.look, photo: taken.jpeg.toString("base64"), layer: taken.layer, layers: taken.layers });
  });

  app.post<{ Params: { look: string } }>("/watch/:look/verdict", { bodyLimit: watchVerdictLimit }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(printerOff);
    if (watcher === undefined) return reply.code(404).send(printWatchOff);
    if (request.caller !== "jarvis") return reply.code(403).send(watchForJarvis);
    if (!lookIdPattern.test(request.params.look)) return reply.code(404).send(noSuchLook);
    const judged = readJudged(request.body);
    if (judged === null) return reply.code(400).send(verdictShape);
    if (options.locked() || options.guest()) {
      watcher.drop();
      return reply.code(options.locked() ? 423 : 409).send(options.locked() ? printerLocked : printerGuest);
    }
    const took = await watcher.verdict(request.params.look, judged);
    if (took === "unknown") return reply.code(404).send(noSuchLook);
    app.log.info({ printWatch: { look: request.params.look, verdict: "failed" in judged ? judged.failed : judged.verdict, acted: watcher.view().acted } }, "Jarvis judged a picture of the print");
    return reply.send({ done: true });
  });
};
