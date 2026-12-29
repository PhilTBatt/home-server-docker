import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { fromOwnPage } from "../settings/flip.js";
import { wayOut, type Silence } from "./films.js";
import { explainerFromPhone, explainerPhone } from "./routes.js";
import { lineFailures, mostClipBytes, mostClipMs, type FilmVoice } from "./voice.js";

export const lineNextWaitMs = 20_000;
export const filmVoiceForJarvis = { error: "Only Jarvis, with his own token, makes a film's lines: it's his voice" };
export const filmVoiceLocked = { error: "The hub's locked down, so no film's lines are made or played until that's undone" };
export const filmVoiceGuest = { error: "The hub's in guest mode, so only the lines of the ready-made films can be played, and none are made" };
export const filmShape = { error: "Send { film }: a saved explanation's id, or a ready-made film's name" };
export const noSuchFilm = { error: "There's no film by that name or id" };
export const noSuchClip = { error: "That line hasn't been made, or its film has gone" };
export const clipsFull = { error: "There's no room for more of Jarvis's clips: remove a saved explanation first" };
export const noSuchLine = { error: "Nobody's waiting for that line" };
export const toldShape = { error: "Send { voice }: true if his own voice on the server works, false if it doesn't" };
export const lineDoneShape = { error: `Send { failed }: one of ${lineFailures.join(", ")}` };
export const lineSoundShape = { error: `Send the sound as a WAV file, audio/wav: 16-bit mono, 16 to 48 kHz, 0.2 to ${mostClipMs / 1000} seconds and ${mostClipBytes / 1024 / 1024} MB at most` };
export const filmNotOpened = { error: "Open it first: Jarvis doesn't read out a film he made until you've watched it", unopened: true };
export const filmsNotKnown = { error: `The hub can't read which films Jarvis made, so no saved film is read out for now. ${wayOut}` };
export const clipNotSaved = { error: "The clip couldn't be saved" };

export type FilmVoiceRouteOptions = { voice: FilmVoice; origins: readonly string[]; guest: () => boolean; locked: () => boolean; whenLocked?: (listener: () => void) => void; now?: () => number; waitMs?: number };

function only(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).join(",") === key ? (value as Record<string, unknown>)[key] : undefined;
}

export const filmVoiceRoutes: FastifyPluginAsync<FilmVoiceRouteOptions> = async (app, options) => {
  const { voice } = options;
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? lineNextWaitMs;
  const closing = new AbortController();
  const quiet = { logLevel: "warn" as const };
  const small = { bodyLimit: 1024 };
  const forJarvis = new Set([`GET ${app.prefix}/voice/next`, `POST ${app.prefix}/voice/told`, `POST ${app.prefix}/voice/:id/done`, `POST ${app.prefix}/voice/:id/sound`]);

  const hushed = (reply: FastifyReply, silence: Exclude<Silence, null>) => reply.code(409).send(silence === "unopened" ? filmNotOpened : filmsNotKnown);

  options.whenLocked?.(() => voice.empty());
  app.addHook("onClose", async () => closing.abort());
  app.addContentTypeParser("audio/wav", { parseAs: "buffer", bodyLimit: mostClipBytes }, (_request, body, done) => done(null, body));
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addHook("onRequest", async (request, reply) => {
    const reads = request.method === "GET" || request.method === "HEAD";
    const his = forJarvis.has(`${reads ? "GET" : request.method} ${request.routeOptions.url ?? ""}`);
    if (request.caller !== (his ? "jarvis" : "login")) return reply.code(403).send(his ? filmVoiceForJarvis : explainerPhone);
    if (!his && !reads && !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(explainerFromPhone);
    if (options.locked()) return reply.code(423).send(filmVoiceLocked);
    if (his) voice.seen(now());
    else if (options.guest() && !reads) return reply.code(409).send(filmVoiceGuest);
  });

  app.post("/voice", small, async (request, reply) => {
    const film = only(request.body, "film");
    if (typeof film !== "string") return reply.code(400).send(filmShape);
    const asked = await voice.ask(film);
    if (asked === "full") return reply.code(409).send(clipsFull);
    if (asked === "unopened" || asked === "unknown") return hushed(reply, asked);
    const view = asked === "asked" ? await voice.view(film, now()) : null;
    if (view === null) return reply.code(404).send(noSuchFilm);
    app.log.info({ explainer: { step: "voice", builtIn: voice.builtIn(film), lines: Object.keys(view.lines).length, waiting: view.waiting } }, "the phone asked for a film's lines in Jarvis's voice");
    return view;
  });

  app.get<{ Params: { film: string } }>("/voice/:film", quiet, async (request, reply) => {
    if (options.guest() && !voice.builtIn(request.params.film)) return reply.code(409).send(filmVoiceGuest);
    const silence = await voice.silence(request.params.film);
    if (silence !== null) return hushed(reply, silence);
    return (await voice.view(request.params.film, now())) ?? reply.code(404).send(noSuchFilm);
  });

  app.get<{ Params: { key: string } }>("/clips/:key", quiet, async (request, reply) => {
    if (options.guest() && !voice.builtInClip(request.params.key)) return reply.code(409).send(filmVoiceGuest);
    const silence = await voice.clipSilence(request.params.key);
    if (silence !== null) return hushed(reply, silence);
    const wav = await voice.clip(request.params.key);
    if (wav === null) return reply.code(404).send(noSuchClip);
    return reply.headers({ "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" }).type("audio/wav").send(wav);
  });

  app.get("/voice/next", quiet, async (_request, reply) => {
    if (options.guest()) return reply.code(204).send();
    let line = voice.take();
    if (line === null) {
      const gone = new AbortController();
      reply.raw.once("close", () => gone.abort());
      voice.polling(true);
      await voice.waitForWork(waitMs, AbortSignal.any([gone.signal, closing.signal])).finally(() => {
        voice.polling(false);
        voice.seen(now());
      });
      if (gone.signal.aborted || closing.signal.aborted || options.guest() || options.locked()) return reply.code(204).send();
      line = voice.take();
    }
    return line ?? reply.code(204).send();
  });

  app.post("/voice/told", { ...quiet, ...small }, async (request, reply) => {
    const has = only(request.body, "voice");
    if (typeof has !== "boolean") return reply.code(400).send(toldShape);
    voice.told(has);
    return { told: true };
  });

  app.post<{ Params: { id: string } }>("/voice/:id/done", { ...quiet, ...small }, async (request, reply) => {
    const why = lineFailures.find((one) => one === only(request.body, "failed"));
    if (why === undefined) return reply.code(400).send(lineDoneShape);
    if (!voice.fail(request.params.id, why)) return reply.code(404).send(noSuchLine);
    if (why !== "busy") app.log.info({ explainer: { step: "line", ended: why, waiting: voice.waiting() } }, "Jarvis couldn't make a film's line");
    return { done: true };
  });

  app.post<{ Params: { id: string } }>("/voice/:id/sound", { ...quiet, bodyLimit: mostClipBytes }, async (request, reply) => {
    const wav = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    const ended = await voice.land(request.params.id, wav);
    if (ended === "unknown") return reply.code(404).send(noSuchLine);
    app.log.info({ explainer: { step: "line", ended, bytes: wav.length, waiting: voice.waiting() } }, "Jarvis made a film's line");
    if (ended === "not a sound") return reply.code(415).send(lineSoundShape);
    if (ended === "full") return reply.code(409).send(clipsFull);
    if (ended === "not saved") return reply.code(500).send(clipNotSaved);
    return { kept: ended === "kept" };
  });
};
