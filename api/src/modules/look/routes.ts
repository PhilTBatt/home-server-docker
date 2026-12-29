import type { FastifyPluginAsync } from "fastify";
import type { Leads } from "../wallpages/leads.js";
import type { Look, LookHides } from "./look.js";

export const noSuchLook = { error: "That page isn't one the wall's new look draws, or what it shows is switched off", none: true };
export const notThisTime = { ...noSuchLook, thisTime: true };
export const lookNotOpen = { error: "That page is only read while it's open on the wall" };
export const lookPrivate = { error: "That page is private, so it isn't shown while the hub is in guest mode" };
export const lookAskWrong = { error: "tab must be a short name, a to z" };
export const lookNotForJarvis = { error: "The wall's pages hold words from outside the house, so they go to the wall and the phone, never to Jarvis's token" };
export const lookLocked = { error: "The hub is locked down, so no page is read until that's undone" };
export const lookFailed = { error: "The hub couldn't put that page together just now" };

export const placesId = "places";

const quiet = { logLevel: "warn" as const };

export type LookRouteParts = { look: Look; on: boolean; guest: () => boolean; hides: () => LookHides; locked?: () => boolean; open: () => string | null; picked?: () => string | null; places?: Leads["read"]; now?: () => Date };

export const lookRoutes: FastifyPluginAsync<LookRouteParts> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.addHook("preHandler", async (request, reply) => {
    if (request.caller === "jarvis") return reply.code(403).send(lookNotForJarvis);
    if (!options.on) return reply.code(404).send({ error: "The wall is switched off" });
    if (options.locked?.() === true) return reply.code(423).send(lookLocked);
  });

  app.get<{ Params: { page: string }; Querystring: { tab?: string } }>("/:page", quiet, async (request, reply) => {
    const { page } = request.params;
    const tab = request.query.tab;
    if (tab !== undefined && (typeof tab !== "string" || !/^[a-z]{2,20}$/.test(tab))) return reply.code(400).send(lookAskWrong);
    const guest = options.guest();
    const hides = options.hides();
    const ask = { tab: tab ?? null, guest, now: now(), picked: options.picked?.() ?? null };
    reply.header("cache-control", "no-store");
    try {
      if (page === "home") {
        const home = await options.look.home(ask, hides);
        return home === null ? reply.code(404).send(noSuchLook) : home;
      }
      if (page === placesId) return options.places === undefined ? reply.code(404).send(noSuchLook) : await options.places({ guest, now: ask.now }, hides);
      if (!options.look.has(page)) return reply.code(404).send(noSuchLook);
      if (hides.page(page)) return reply.code(403).send(lookPrivate);
      if (options.open() !== page) return reply.code(404).send(lookNotOpen);
      const answer = await options.look.read(page, ask, hides);
      return answer === null ? reply.code(404).send(notThisTime) : answer;
    } catch {
      return reply.code(502).send(lookFailed);
    }
  });
};
