import type { FastifyPluginAsync } from "fastify";
import { idPattern } from "../chores/chores.js";
import type { Explainer } from "./explain.js";

export const explainOff = { error: "Explaining is switched off: set EXPLAIN to on in api/.env (it needs CHORES=on and the runner)" };

export const explainRoutes: FastifyPluginAsync<{ explainer?: Explainer; now?: () => Date }> = async (app, options) => {
  app.post("/", { bodyLimit: 1024 }, async (_request, reply) => {
    if (options.explainer === undefined) return reply.code(404).send(explainOff);
    const asked = await options.explainer.ask(options.now?.() ?? new Date());
    if ("refused" in asked) return reply.code(asked.status).send({ error: asked.refused });
    return asked;
  });

  app.get("/latest", async (_request, reply) => {
    if (options.explainer === undefined) return reply.code(404).send(explainOff);
    return reply.header("cache-control", "no-store").send({ latest: await options.explainer.latest() });
  });

  app.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (options.explainer === undefined) return reply.code(404).send(explainOff);
    if (!idPattern.test(request.params.id)) return reply.code(400).send({ error: "id must be an explanation's id, as POST /explain gave it" });
    const found = await options.explainer.read(request.params.id);
    if (found === null) return reply.code(404).send({ error: "No explanation with that id" });
    return reply.header("cache-control", "no-store").send(found);
  });
};
