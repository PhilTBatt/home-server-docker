import type { FastifyPluginAsync } from "fastify";
import type { Friends } from "./types.js";

export const friendsOff = { error: "Friends online is switched off: set GAMES_FRIENDS to on in api/.env (it needs STEAM_API_KEY and STEAM_ID, or XBOX=on, too)" };

export const friends: FastifyPluginAsync<{ friends?: Friends }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.friends === undefined) return reply.code(404).send(friendsOff);
    return reply.header("cache-control", "no-store").send(await options.friends.fresh());
  });
};
