import type { FastifyPluginAsync } from "fastify";
import type { Patterns } from "./service.js";
import { RemindersNotSaved } from "../reminders/reminders.js";
import { reminderNotSaved } from "../reminders/routes.js";

export const patternsOff = { error: "Patterns are switched off: set PATTERNS to on in api/.env" };
export const keyShape = "Send a JSON object with key, a pattern's key from GET /patterns";
export const bodyLimit = 256;

function keyOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).length !== 1 || typeof fields.key !== "string" || fields.key.length > 20) return null;
  return fields.key;
}

export const patternRoutes: FastifyPluginAsync<{ patterns?: Patterns; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", async (_request, reply) => {
    if (options.patterns === undefined) return reply.code(404).send(patternsOff);
    const at = now();
    await options.patterns.sync(at);
    return reply.header("cache-control", "no-store").send(options.patterns.view(at));
  });

  app.post("/offered", { bodyLimit }, async (request, reply) => {
    if (options.patterns === undefined) return reply.code(404).send(patternsOff);
    const key = keyOf(request.body);
    if (key === null) return reply.code(400).send({ error: keyShape });
    const at = now();
    await options.patterns.sync(at);
    const result = await options.patterns.offer(key, at);
    if ("refused" in result) return reply.code(result.status).send({ error: result.refused });
    return result;
  });

  app.post("/accept", { bodyLimit }, async (request, reply) => {
    if (options.patterns === undefined) return reply.code(404).send(patternsOff);
    const key = keyOf(request.body);
    if (key === null) return reply.code(400).send({ error: keyShape });
    const at = now();
    await options.patterns.sync(at);
    const result = await options.patterns.accept(key, at).catch((error: unknown) => {
      if (error instanceof RemindersNotSaved) return { refused: reminderNotSaved.error, status: 500 as const };
      throw error;
    });
    if ("refused" in result) return reply.code(result.status).send({ error: result.refused });
    return result;
  });
};
