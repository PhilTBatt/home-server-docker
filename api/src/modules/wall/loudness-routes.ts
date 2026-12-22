import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import type { JarvisDesk } from "./jarvis.js";
import { createLoudnessStore, readLevel, type LoudnessStore } from "./loudness.js";

export const barsOff = { error: "The music bars are switched off" };
export const levelsByJarvis = { error: "Only Jarvis says how loud the music is" };
export const tooManyLevels = { error: "Too many levels: at most 20 a second" };
export const levelBodyLimit = 64;
export const loudnessTallyMs = 60_000;

const quiet = { logLevel: "warn" as const };

export type LoudnessOptions = { on: boolean; desk: JarvisDesk; store?: LoudnessStore; now?: () => number; tallyMs?: number };

export const loudness: FastifyPluginAsync<LoudnessOptions> = async (app, options) => {
  const store = options.store ?? createLoudnessStore();
  const now = options.now ?? (() => Date.now());
  const muted = (at: number) => options.desk.view(at).muted !== false;
  const tell = () => {
    const counted = store.tally();
    if (counted.reads === 0) return;
    app.log.info({ musicBars: counted }, "the music bars in the last minute");
  };
  const timer = options.on ? setInterval(tell, options.tallyMs ?? loudnessTallyMs) : null;
  timer?.unref?.();
  app.addHook("onClose", async () => {
    if (timer !== null) clearInterval(timer);
    if (options.on) tell();
  });

  app.addHook("onRequest", async (_request, reply) => {
    if (!options.on) return reply.code(404).send(barsOff);
  });

  app.post("/wall/loudness", { ...quiet, bodyLimit: levelBodyLimit }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(levelsByJarvis);
    const given = readLevel(request.body);
    if ("refused" in given) return reply.code(400).send({ error: given.refused });
    const at = now();
    if (store.take(given.level, at, muted(at)) === "busy") return reply.code(429).send(tooManyLevels);
    return { wanted: store.wanted(at) };
  });

  app.get("/wall/loudness", quiet, async (_request, reply) => {
    const at = now();
    return reply.header("cache-control", "no-store").send(store.read(at, muted(at)));
  });
};
