import type { FastifyPluginAsync } from "fastify";
import { readLeaves, type OnBoard } from "./change-watch.js";
import type { MyTrainReader } from "./my-train.js";
import { trainsLocked } from "./routes.js";

export const homeRideOff = { error: "The trains home are switched off: they need TRAINS_HOME=on in api/.env" };
export const homeRideGuest = { error: "Your train home is hidden while guests are here" };
export const homeRideGone = { error: "That train isn't on the board home any more" };

const none = { trains: [], on: null };

export const homeRide: FastifyPluginAsync<{ train?: Pick<MyTrainReader, "home" | "take">; guest: () => boolean; locked?: () => boolean; onBoard?: OnBoard; now?: () => Date }> = async (app, options) => {
  const clock = () => options.now?.() ?? new Date();
  app.get("/", async (_request, reply) => {
    if (options.train === undefined) return reply.code(404).send(homeRideOff);
    if (options.locked?.() === true) return reply.code(423).send(trainsLocked);
    if (options.guest()) return none;
    const ride = await options.train.home(clock());
    return options.guest() || options.locked?.() === true ? none : ride;
  });
  app.post("/", async (request, reply) => {
    if (options.train === undefined) return reply.code(404).send(homeRideOff);
    if (options.locked?.() === true) return reply.code(423).send(trainsLocked);
    if (options.guest()) return reply.code(403).send(homeRideGuest);
    const body = typeof request.body === "object" && request.body !== null && !Array.isArray(request.body) ? (request.body as Record<string, unknown>) : {};
    const leaves = "leaves" in body ? readLeaves(body.leaves) : undefined;
    if (leaves === undefined) return reply.code(400).send({ error: "leaves must be a 24-hour time, like 17:14, or null for none" });
    const now = clock();
    if (!(await options.train.take(now, leaves))) return reply.code(409).send(homeRideGone);
    if (leaves === null) options.onBoard?.untap?.(now);
    else options.onBoard?.tap(now, leaves);
    const ride = await options.train.home(now);
    return options.guest() || options.locked?.() === true ? none : ride;
  });
};
