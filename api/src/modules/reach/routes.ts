import type { FastifyPluginAsync } from "fastify";
import type { Reach } from "./reach.js";
import { reachFroms, type ReachFrom } from "./settings.js";
import { reachSummary } from "./view.js";

export const reachOff = { error: "How far in an hour is switched off: set REACH_MAP to on in api/.env (it needs TRAIN_EXPLORER=on and TRAIN_JOURNEYS=on too)" };
export const reachGuest = { guest: true };
const noStore = { "cache-control": "no-store" };

export type ReachRouteOptions = { reach?: Reach; guest: () => boolean };

export const reachRoutes: FastifyPluginAsync<ReachRouteOptions> = async (app, options) => {
  app.get("/reach", async (request, reply) => {
    const reach = options.reach;
    if (reach === undefined) return reply.code(404).send(reachOff);
    const query = request.query as Record<string, unknown>;
    const extra = Object.keys(query).filter((one) => one !== "from");
    const fromText = query.from;
    if (extra.length > 0 || (fromText !== undefined && !(reachFroms as readonly unknown[]).includes(fromText))) return reply.code(400).send({ error: "Only from can be given, and it must be home or work" });
    if (options.guest()) return reply.headers(noStore).send(reachGuest);
    try {
      return reply.headers(noStore).send(reachSummary(await reach.read(fromText as ReachFrom | undefined)));
    } catch {
      return reply.code(502).send({ error: "Couldn't work out how far in an hour: something went wrong in the hub" });
    }
  });
};
