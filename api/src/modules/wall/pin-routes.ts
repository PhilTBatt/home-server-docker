import type { FastifyPluginAsync } from "fastify";
import { pageShownMs } from "./pages.js";
import { nameThere, pageOf, placeHidden } from "./places.js";
import { leaveFallbackMinutes, pinBys, pinLongestMinutes, readPaceAsk, readPinAsk, readPinBy, type Pins } from "./pin.js";

export const pinsOff = { error: "Keeping pages up is switched off: set WALL_PINS=on, with WALL_TOKEN set, in api/.env" };
export const nothingOpen = { error: "Nothing's open on the wall to keep up: name a page, or open one first" };
export const noPin = { error: "No page is being kept up" };
export const pinByWrong = { error: `by must be ${pinBys.join(", ")}` };
export const pinPrivate = { error: "That page is private, so it isn't shown while the hub is in guest mode" };
export const pinSwitchedOff = { error: "That page is switched off, so it isn't opened on the wall" };
export const pinBinned = { error: "That page is binned in page review, so it isn't kept up on the wall. Un-bin it from the phone's page review." };
export const paceNeedsSets = { error: "Speed and loop are for slideshows, and page sets are switched off: they need WALL_TOKEN in api/.env" };
export const paceNoShow = { error: "No slideshow is running" };

const bodyLimit = 2 * 1024;
const quiet = { logLevel: "warn" as const };

export const pinRoutes: FastifyPluginAsync<{ pins?: Pins; privatePages: readonly string[]; mode?: () => string | null; pageDetails?: Partial<Record<string, () => Promise<unknown>>>; now?: () => number; binned?: (id: string) => boolean }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const hidden = (id: string) => placeHidden(options.privatePages, options.mode?.() ?? null).name(id);
  const switchedOff = (id: string) => !nameThere(id, options.pageDetails);

  app.addHook("preHandler", async (_request, reply) => {
    if (options.pins === undefined) return reply.code(404).send(pinsOff);
  });

  app.get("/", quiet, async (_request, reply) => {
    const pins = options.pins as Pins;
    const at = now();
    return reply.header("cache-control", "no-store").send({ pin: pins.view(at), lastEnd: pins.lastEnd(), longestMinutes: pinLongestMinutes, leaveFallbackMinutes });
  });

  app.post("/", { bodyLimit }, async (request, reply) => {
    const pins = options.pins as Pins;
    const ask = readPinAsk(request.body);
    if ("refused" in ask) return reply.code(400).send({ error: ask.refused });
    if (ask.page !== null && switchedOff(ask.page)) {
      app.log.info({ pin: { page: ask.page, by: ask.by, refused: "switched off" } }, "a switched-off page wasn't kept up");
      return reply.code(404).send(pinSwitchedOff);
    }
    if (ask.page !== null && options.binned?.(pageOf(ask.page)) === true) {
      app.log.info({ pin: { page: ask.page, by: ask.by, refused: "binned" } }, "a binned page wasn't kept up");
      return reply.code(409).send(pinBinned);
    }
    if (ask.page !== null && hidden(ask.page)) {
      app.log.info({ pin: { page: ask.page, by: ask.by, refused: "private in guest mode" } }, "a private page wasn't kept up, in guest mode");
      return reply.code(403).send(pinPrivate);
    }
    const done = pins.pin(ask, now());
    if ("refused" in done) {
      app.log.info({ pin: { by: ask.by, refused: "nothing open" } }, "nothing was open to keep up");
      return reply.code(409).send(nothingOpen);
    }
    return { pin: done.pinned };
  });

  app.post("/off", { bodyLimit }, async (request, reply) => {
    const pins = options.pins as Pins;
    const by = readPinBy(request.body);
    if (by === null) return reply.code(400).send(pinByWrong);
    const was = pins.letGo(by, now());
    if (was === null) return reply.code(409).send(noPin);
    return { letGo: true, page: was.id, seconds: pageShownMs / 1000 };
  });

  app.post("/pace", { bodyLimit }, async (request, reply) => {
    const pins = options.pins as Pins;
    const ask = readPaceAsk(request.body);
    if ("refused" in ask) return reply.code(400).send({ error: ask.refused });
    const show = pins.pace(ask, now());
    if (show === "no sets") return reply.code(404).send(paceNeedsSets);
    if (show === "no show") return reply.code(409).send(paceNoShow);
    return { show };
  });
};
