import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import type { Bins, BinsCard } from "./collections.js";

export const binsOff = { error: "Bin days are switched off: they need BINS_HOUSE, BINS_STREET and BINS_POSTCODE in api/.env" };
export const keyWrong = { error: "Send the key the evening line gave, as { key }" };
export const saidByJarvis = { error: "Only Jarvis says he gave the evening line" };
export const notDue = { error: "That evening line isn't due now, or was already said" };

export const binsRoutes: FastifyPluginAsync<{ bins?: Bins; mode?: () => string | null }> = async (app, options) => {
  const mode = () => options.mode?.() ?? null;
  app.get("/", async (_request, reply) => {
    if (options.bins === undefined) return reply.code(404).send(binsOff);
    try {
      return reply.header("cache-control", "no-store").send(await options.bins.view(mode() === "guest"));
    } catch (error) {
      return reply.code(502).send({ error: `Couldn't get the bin days: ${error instanceof Error ? error.message : "no reason given"}` });
    }
  });
  app.get("/evening", async (_request, reply) => {
    if (options.bins === undefined) return reply.code(404).send(binsOff);
    return reply.header("cache-control", "no-store").send(await options.bins.evening(mode()));
  });
  app.post<{ Body: unknown }>("/evening/said", async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(saidByJarvis);
    if (options.bins === undefined) return reply.code(404).send(binsOff);
    const body = request.body;
    const key = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>).key : undefined;
    if (typeof key !== "string" || !/^\d{4}-\d\d-\d\d$/.test(key)) return reply.code(400).send(keyWrong);
    if (!(await options.bins.said(key, mode()))) return reply.code(409).send(notDue);
    return reply.header("cache-control", "no-store").send({ said: key });
  });
};

export function withBinsCard<Picture extends { mode: string | null }>(make: () => Promise<Picture>, bins: Bins | undefined): () => Promise<Picture & { bins?: BinsCard }> {
  if (bins === undefined) return make;
  return async () => {
    const picture = await make();
    const card = await bins.card(picture.mode).catch(() => null);
    return card === null ? picture : { ...picture, bins: card };
  };
}
