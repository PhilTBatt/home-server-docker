import type { FastifyPluginAsync } from "fastify";
import type { Features } from "../../config.js";
import { readAsked } from "./kinds.js";
import { addTrainWatch, trainKind } from "./train-routes.js";
import { idPattern, mostWatchers, type Watchers } from "./watchers.js";

export const bodyLimit = 1024;

export const watchers: FastifyPluginAsync<{ features: Features; watchers?: Watchers; now?: () => Date; act?: boolean }> = async (app, options) => {
  const switchedOff = { error: "Watchers are switched off: they need NTFY_TOPIC in api/.env" };

  app.get("/", async (_request, reply) => {
    if (!options.features.watchers || options.watchers === undefined) return reply.code(404).send(switchedOff);
    return { most: mostWatchers, watchers: options.watchers.list() };
  });

  app.post("/", { bodyLimit }, async (request, reply) => {
    if (!options.features.watchers || options.watchers === undefined) return reply.code(404).send(switchedOff);
    const follow = options.watchers.trains();
    if (follow !== undefined && typeof request.body === "object" && request.body !== null && (request.body as Record<string, unknown>).kind === trainKind) {
      const answer = await addTrainWatch(options.watchers, follow, request.body, options.now?.() ?? new Date());
      return reply.code(answer.code).send(answer.body);
    }
    const asked = readAsked(request.body, options.act === true);
    if ("refused" in asked) return reply.code(400).send({ error: asked.refused });
    if (asked.then !== undefined) app.log.info({ watcher: { kind: asked.watch.kind, then: true } }, "a watcher that acts was asked for");
    const added = options.watchers.add(asked, options.now?.() ?? new Date());
    if ("refused" in added) return reply.code(409).send({ error: added.refused });
    return added.added;
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (!options.features.watchers || options.watchers === undefined) return reply.code(404).send(switchedOff);
    const { id } = request.params;
    if (!idPattern.test(id)) return reply.code(400).send({ error: "id must be a watcher's id from GET /watchers" });
    if (!options.watchers.cancel(id)) return reply.code(404).send({ error: "No watcher with that id" });
    return { cancelled: id };
  });
};
