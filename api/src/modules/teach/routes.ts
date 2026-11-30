import type { FastifyPluginAsync } from "fastify";
import type { Teach } from "./teach.js";

export const teachOff = { error: "Teach me is switched off: set TEACH to on in api/.env, with CATCH_UP=on and TEACH_REPO" };

export const teachRoutes: FastifyPluginAsync<{ teach?: Teach; now?: () => Date }> = async (app, options) => {
  app.get("/latest", async (_request, reply) => {
    if (options.teach === undefined) return reply.code(404).send(teachOff);
    const view = await options.teach.latest(options.now?.() ?? new Date());
    app.log.info({ teach: { patch: view.patch?.number ?? null, record: view.patch?.record?.number ?? null } }, "read the last patch");
    return reply.header("cache-control", "no-store").send(view);
  });
};
