import type { FastifyPluginAsync } from "fastify";
import type { EventSink } from "../events/feed.js";
import { DogFileBad, dogBys, dogThings, type DogLog } from "./log.js";

export const dogLogOff = { error: "The dog log is switched off: set DOG_LOG to on in api/.env" };
export const dogShape = { error: "Send { what: fed or walked, by: phone or voice }" };
export const notSaved = { error: "The dog log couldn't be saved" };
export const dogFileBad = { error: "The dog log's file can't be read, so nothing is logged until /data/dogs.json is fixed or removed" };

export const dogRoutes: FastifyPluginAsync<{ log?: DogLog; events?: EventSink; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", async (_request, reply) => {
    if (options.log === undefined) return reply.code(404).send(dogLogOff);
    return reply.header("cache-control", "no-store").send(await options.log.view(now()));
  });

  app.post("/", { bodyLimit: 1024 }, async (request, reply) => {
    if (options.log === undefined) return reply.code(404).send(dogLogOff);
    const body = request.body;
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).sort().join(",") !== "by,what") return reply.code(400).send(dogShape);
    const fields = body as Record<string, unknown>;
    const what = dogThings.find((one) => one === fields.what);
    const by = dogBys.find((one) => one === fields.by);
    if (what === undefined || by === undefined) return reply.code(400).send(dogShape);
    const at = now();
    let done;
    try {
      done = await options.log.log(what, by, at);
    } catch (error) {
      if (error instanceof DogFileBad) return reply.code(409).send(dogFileBad);
      app.log.warn({ dogs: { what, by } }, "the dog log couldn't be saved");
      return reply.code(500).send(notSaved);
    }
    if (done.logged) {
      options.events?.post(what === "fed" ? "dogs.fed" : "dogs.walked", {}, at);
      app.log.info({ dogs: { what, by } }, "logged the dogs");
    }
    return reply.code(done.logged ? 201 : 200).send({ ...done, view: await options.log.view(at) });
  });
};
