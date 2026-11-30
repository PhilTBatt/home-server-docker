import type { FastifyPluginAsync } from "fastify";
import type { Chores } from "../chores/chores.js";
import { choresDir } from "../chores/setup.js";
import { createChores } from "../chores/chores.js";
import { join } from "node:path";
import type { Notification } from "../notify/notifier.js";
import { isImageJob, watchedImage } from "./images.js";
import { createRegistry } from "./registry.js";
import { createImageWatch, type ImageWatch } from "./watch.js";

export const imageUpdatesOff = { error: "The update watch is switched off: set UPDATE_WATCH to on in api/.env (it needs CHORES=on too)" };
export const servicePattern = /^[a-z0-9-]{2,30}$/;

export function imageWatchFor(options: { send: (notification: Notification) => Promise<void>; dir?: string; log?: (level: "info" | "warn", facts: Record<string, number | string | boolean>, line: string) => void }): ImageWatch {
  const dir = options.dir ?? choresDir;
  const chores: Chores = createChores({ dir, jobs: isImageJob, log: { info: (fields, line) => options.log?.("info", { job: String(fields.job ?? ""), id: String(fields.id ?? "") }, line), warn: (fields, line) => options.log?.("warn", { job: String(fields.job ?? "") }, line) } });
  return createImageWatch({ chores, registry: createRegistry(), send: options.send, digestsPath: join(dir, "results", "image-digests.json"), log: options.log });
}

export const imageUpdates: FastifyPluginAsync<{ on: boolean; watch?: ImageWatch; send?: (notification: Notification) => Promise<void>; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const log = (level: "info" | "warn", facts: Record<string, number | string | boolean>, line: string) => app.log[level]({ imageWatch: facts }, line);
  const watch = options.on ? (options.watch ?? (options.send === undefined ? undefined : imageWatchFor({ send: options.send, log }))) : undefined;
  if (watch !== undefined && options.watch === undefined) {
    app.addHook("onReady", async () => watch.start());
    app.addHook("onClose", async () => watch.stop());
  }

  app.get("/", async (_request, reply) => {
    if (watch === undefined) return reply.code(404).send(imageUpdatesOff);
    return reply.header("cache-control", "no-store").send(await watch.view(now()));
  });

  app.post<{ Params: { service: string } }>("/:service/update", { bodyLimit: 1024 }, async (request, reply) => {
    if (watch === undefined) return reply.code(404).send(imageUpdatesOff);
    const service = request.params.service;
    if (!servicePattern.test(service) || watchedImage(service) === null) return reply.code(400).send({ error: "That container isn't on the update watch's list" });
    const asked = await watch.update(service, now());
    if ("refused" in asked) return reply.code(asked.status).send({ error: asked.refused });
    return asked;
  });
};
