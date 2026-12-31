import type { FastifyPluginAsync } from "fastify";
import { isUse, useOff, useWhys, type ServerUse } from "./use.js";

export const useCallers = { error: "What uses the server is for the hub's token, the phone's login and Jarvis" };
const callers: readonly string[] = ["hub", "login", "jarvis"];

export const useRoutes: FastifyPluginAsync<{ use?: ServerUse; guest: () => boolean; locked: () => boolean }> = async (app, options) => {
  const { use } = options;
  app.addHook("onSend", async (_request, reply) => void reply.header("cache-control", "no-store"));
  app.addHook("onRequest", async (request, reply) => {
    if (!callers.includes(request.caller)) return reply.code(403).send(useCallers);
    if (options.guest()) return reply.code(409).send({ error: useWhys.guest });
  });

  app.get("/", async () => (use === undefined ? useOff : use.view()));

  app.post("/measure", { bodyLimit: 256 }, async (request, reply) => {
    if (options.locked()) return reply.code(423).send({ error: useWhys.locked });
    if (use === undefined) return reply.code(404).send({ error: useWhys.off });
    const body = request.body;
    const what = typeof body === "object" && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 ? (body as Record<string, unknown>).what : undefined;
    if (!isUse(what)) return reply.code(400).send({ error: useWhys.what });
    return use.measure(what);
  });
};
