import type { FastifyPluginAsync } from "fastify";
import { readLeaves, type OnBoard } from "./change-watch.js";

export const onBoardRoute: FastifyPluginAsync<{ onBoard?: OnBoard; now?: () => Date }> = async (app, options) => {
  app.post("/", async (request, reply) => {
    if (options.onBoard === undefined) return reply.code(404).send({ error: "Watching the change is switched off" });
    const body = typeof request.body === "object" && request.body !== null && !Array.isArray(request.body) ? (request.body as Record<string, unknown>) : {};
    const leaves = readLeaves(body.leaves);
    if (leaves === undefined) return reply.code(400).send({ error: "leaves must be a 24-hour time, like 07:14" });
    options.onBoard.tap(options.now?.() ?? new Date(), leaves);
    return { ok: true, leaves };
  });
};
