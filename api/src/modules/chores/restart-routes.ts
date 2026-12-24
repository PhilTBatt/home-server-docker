import type { FastifyPluginAsync } from "fastify";
import { restartWhys, type Restarts } from "./restart.js";

export const restartOff = { error: restartWhys.off };
export const restartCallers = { error: "Restarting an app is asked for with the hub's token or Jarvis's, never by the wall, the phone's login or any other" };

export const restartRoutes: FastifyPluginAsync<{ restarts?: Restarts; guest: () => boolean; locked: () => boolean }> = async (app, options) => {
  const { restarts } = options;
  app.addHook("onSend", async (_request, reply) => void reply.header("cache-control", "no-store"));
  if (restarts !== undefined) {
    app.addHook("onReady", async () => restarts.start());
    app.addHook("onClose", async () => restarts.stop());
  }

  app.get("/", async (request, reply) => {
    if (request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(restartCallers);
    if (restarts === undefined) return reply.code(404).send(restartOff);
    if (options.guest()) return reply.code(409).send({ error: restartWhys.guest });
    return restarts.view();
  });

  app.post("/", { bodyLimit: 1024 }, async (request, reply) => {
    if (request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(restartCallers);
    if (restarts === undefined) return reply.code(404).send(restartOff);
    if (options.locked()) return reply.code(423).send({ error: restartWhys.locked });
    if (options.guest()) return reply.code(409).send({ error: restartWhys.guest });
    const body = request.body;
    const apps = typeof body === "object" && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 ? (body as Record<string, unknown>).apps : undefined;
    const asked = await restarts.ask(apps);
    if ("refused" in asked) return reply.code(asked.status).send({ error: asked.refused });
    return asked;
  });
};
