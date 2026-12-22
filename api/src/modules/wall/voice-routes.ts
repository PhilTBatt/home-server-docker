import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import { clipMs, createWallVoice, listenedMs, mostClipBytes, mostClipMs, takenWaitMs, voiceWaitMs, type WallVoice } from "./voice.js";

export const voiceOff = { error: "Jarvis's voice on the wall is switched off: set WALL_VOICE=on, with WALL_TOKEN set, in api/.env" };
export const voiceInGuest = { error: "The hub is in guest mode, so Jarvis speaks on the server, not the wall" };
export const noWallListening = { error: "No wall is listening for his voice just now, so Jarvis speaks on the server" };
export const noWallTook = { error: `No wall is listening: none took his voice within ${takenWaitMs / 1000} seconds, so Jarvis speaks on the server` };
export const voiceByJarvis = { error: "Only Jarvis, or the hub's token he uses without his own, sends his voice to the wall or stops it: the phone's login and the wall's token never do" };
export const notAClip = { error: `Send his voice as a WAV file, audio/wav: 16-bit mono sound, at most ${mostClipMs / 1000} seconds` };
export const afterWrong = { error: "after must be -1 or a whole number, the seq of the last clip" };
export const seqWrong = { error: "seq must be a whole number, the newest clip's seq" };
export const noClip = { error: "That isn't the newest clip, or it's more than 20 seconds old" };

const quiet = { logLevel: "warn" as const };

export function wholeOf(value: unknown, least: number): number | null {
  if (typeof value !== "string" || !/^-?\d{1,9}$/.test(value)) return null;
  const number = Number(value);
  return number < least ? null : number;
}

export type WallVoiceOptions = { on: boolean; mode?: () => string | null; voice?: WallVoice; now?: () => number; waitMs?: number; takenMs?: number };

export const wallVoice: FastifyPluginAsync<WallVoiceOptions> = async (app, options) => {
  const kept = options.voice ?? createWallVoice();
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? voiceWaitMs;
  const takenMs = options.takenMs ?? takenWaitMs;
  const closing = new AbortController();
  let asking = 0;
  let askedAt = -Infinity;
  const listening = () => asking > 0 || now() - askedAt <= listenedMs;
  app.addHook("onClose", async () => closing.abort());
  app.addContentTypeParser("audio/wav", { parseAs: "buffer", bodyLimit: mostClipBytes }, (_request, body, done) => done(null, body));

  app.addHook("onRequest", async (_request, reply) => {
    if (!options.on) return reply.code(404).send(voiceOff);
  });

  app.post("/", { ...quiet, bodyLimit: mostClipBytes }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(voiceByJarvis);
    if (options.mode?.() === "guest") return reply.code(409).send(voiceInGuest);
    if (!Buffer.isBuffer(request.body) || clipMs(request.body) === null) return reply.code(415).send(notAClip);
    if (!listening()) return reply.code(409).send(noWallListening);
    const added = kept.add(request.body, now());
    const gone = new AbortController();
    reply.raw.once("close", () => gone.abort());
    const taken = await kept.taken(added.seq, takenMs, AbortSignal.any([gone.signal, closing.signal]));
    app.log.info({ wallVoice: { seq: added.seq, bytes: request.body.length, ms: added.ms, taken } }, "a clip of Jarvis's voice for the wall");
    if (taken) return added;
    kept.giveBack(added.seq);
    return reply.code(409).send(noWallTook);
  });

  app.post("/stop", quiet, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(voiceByJarvis);
    const stopped = kept.stop();
    app.log.info({ wallVoice: { seq: stopped.seq } }, "Jarvis's voice on the wall stopped");
    return stopped;
  });

  app.get("/next", quiet, async (request, reply) => {
    const after = wholeOf((request.query as Record<string, unknown> | undefined)?.after, -1);
    if (after === null) return reply.code(400).send(afterWrong);
    reply.header("cache-control", "no-store");
    askedAt = now();
    const gone = new AbortController();
    reply.raw.once("close", () => gone.abort());
    asking += 1;
    const news = await kept.wait(after, waitMs, AbortSignal.any([gone.signal, closing.signal]), now).finally(() => {
      asking -= 1;
      askedAt = now();
    });
    return options.mode?.() === "guest" ? { seq: news.seq, clip: null } : news;
  });

  app.get("/clip", quiet, async (request, reply) => {
    const seq = wholeOf((request.query as Record<string, unknown> | undefined)?.seq, 1);
    if (seq === null) return reply.code(400).send(seqWrong);
    const wav = options.mode?.() === "guest" ? null : kept.clip(seq, now());
    if (wav === null) return reply.code(404).send(noClip);
    return reply.header("cache-control", "no-store").type("audio/wav").send(wav);
  });
};
