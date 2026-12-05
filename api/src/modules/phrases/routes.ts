import type { FastifyPluginAsync } from "fastify";
import { phrasesBodyLimit, phrasesShape, readPhrases, type Phrases } from "./phrases.js";

export const phrasesOff = { error: "The list of what you can say to Jarvis is switched off: set PHRASES to on in api/.env" };

export const phrasesRoutes: FastifyPluginAsync<{ phrases?: Phrases; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  let lastCount: number | null = null;

  app.get("/", async (_request, reply) => {
    if (options.phrases === undefined) return reply.code(404).send(phrasesOff);
    return reply.header("cache-control", "no-store").send(options.phrases.view(now()));
  });

  app.post("/", { bodyLimit: phrasesBodyLimit, logLevel: "warn" }, async (request, reply) => {
    if (options.phrases === undefined) return reply.code(404).send(phrasesOff);
    const phrases = readPhrases(request.body);
    if (phrases === null) return reply.code(400).send({ error: phrasesShape });
    options.phrases.tell(phrases, now());
    if (phrases.length !== lastCount) app.log.info({ phrases: { count: phrases.length } }, "Jarvis told the hub what you can say to him");
    lastCount = phrases.length;
    return { kept: phrases.length };
  });
};
