import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import type { EventSink } from "../events/feed.js";
import { createSoundStore, readLabel, soundLabels, type SoundStore } from "./store.js";

export const soundsOff = { error: "House sounds are switched off: set HOUSE_SOUNDS to on in api/.env" };
export const soundShape = { error: `Send only { label }, one of ${soundLabels.join(", ")}` };
export const soundByJarvis = { error: "Only Jarvis says what he heard around the house" };
export const soundBodyLimit = 64;

export type SoundRoutesOptions = { on: boolean; store?: SoundStore; events?: EventSink; mode?: () => string; muted: () => boolean | null; now?: () => Date };

export const soundRoutes: FastifyPluginAsync<SoundRoutesOptions> = async (app, options) => {
  const store = options.store ?? createSoundStore();
  const now = options.now ?? (() => new Date());

  app.addHook("onRequest", async (_request, reply) => {
    if (!options.on) return reply.code(404).send(soundsOff);
  });

  app.get("/", async (_request, reply) => reply.header("cache-control", "no-store").send(store.view(now(), options.muted())));

  app.post("/", { bodyLimit: soundBodyLimit }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(soundByJarvis);
    const label = readLabel(request.body);
    if (label === null) return reply.code(400).send(soundShape);
    const at = now();
    const taken = store.take(label, at, { guest: options.mode?.() === "guest", muted: options.muted() });
    if (!taken.kept) {
      app.log.info({ sounds: { kept: false, why: taken.why } }, "a house sound wasn't kept");
      return reply.code(200).send(taken);
    }
    options.events?.post("sound.heard", { label }, at);
    app.log.info({ sounds: { kept: true, label: soundLabels.indexOf(label) } }, "kept a house sound");
    return reply.code(201).send(taken);
  });
};
