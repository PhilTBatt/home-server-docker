import type { FastifyPluginAsync } from "fastify";
import { phoneTap } from "../printer/routes.js";
import { clipMs, mostClipBytes, mostClipMs } from "../wall/voice.js";
import { createVoiceDesk, jarvisVoiceFailures, voiceWorkIdPattern, type JarvisVoiceFailure, type VoiceDesk, type VoiceFailure, type VoiceWork } from "./desk.js";
import { createVoiceTold, hasOnly, mostSaid, mostSaidWords, mostWord, readCode, readSaidWord, readSpelling, readSteady, readVoiceId, type VoiceStateView, type VoiceTold } from "./told.js";

export const voiceNextWaitMs = 20_000;
export const voiceSweepMs = 30_000;
export const voiceLookEveryMs = 20_000;
export const wrongTokenMs = 6 * 60_000;
export const voiceToldLimit = 96 * 1024;

export const voiceForJarvis = { error: "Only Jarvis, with his own token, says which voice he has and makes a sound for the phone: his voice key stays with him. Set JARVIS_API_TOKEN in api/.env and start him with bash host/jarvis.sh" };
export const voiceReaders = { error: "Jarvis's voice is read and changed on the phone only, never by the wall, Claude Code or Jarvis's token" };
export const voiceFromPhone = { error: "Only the phone's own login, from the hub's own page, can change his voice" };
export const voiceGuest = { error: "The hub's in guest mode, so his voice is left alone until that's off" };
export const voiceLocked = { error: "The hub's locked down, so his voice isn't read or changed until that's undone" };
export const voiceNoJarvis = { error: "Jarvis isn't running, so start him first" };
export const voiceNotToldYet = { error: "Jarvis hasn't said which voice he has yet. Try again in a minute" };
export const voiceNotOnline = { error: "He isn't using the online voice, so there's nothing to pick from" };
export const voiceNotListed = { error: "That voice isn't on his list any more. Reload the page" };
export const voiceNoWords = { error: "This Jarvis doesn't keep words of your own yet, so restart him after an update" };
export const voiceNoSuchWork = { error: "Nothing's waiting for that" };
export const voiceNoClip = { error: "That sound's gone: play it again" };
export const voiceToldShape = { error: "Send { engine, voices, pick, trouble, code, usage, words } and nothing else, in the shape the hub's voice notes give" };
export const voicePickShape = { error: "Send { voice, steady }: one of his voices, and how steady from 0 to 100" };
export const voiceWordShape = { error: `Letters, spaces, dashes and apostrophes only: the word up to ${mostWord} characters, and how it sounds up to ${mostSaid}` };
export const voiceSayShape = { error: `Send { said } or { word }: letters, spaces, dashes and apostrophes, up to ${mostSaid} characters` };
export const voiceDoneShape = { error: "Send { done: true }, or { failed } as one of the fixed words, with { code } beside it only if it's 60 lower-case letters and underscores at most" };
export const voiceSoundShape = { error: `Send the sound as a WAV file, audio/wav: 16-bit mono, ${mostClipMs / 1000} seconds at most` };

export const voiceFailureSays: Readonly<Record<VoiceFailure, string>> = {
  "no-voice": "No voice is picked yet, so pick one first",
  key: "ElevenLabs turned his key down. Check JARVIS_ELEVENLABS_KEY in jarvis/.env on the server, then restart him",
  limit: "This month's characters are used up, so nothing new is made until next month",
  plan: "The ElevenLabs plan has run out for now, so nothing new is made until it renews",
  "voice-gone": "That voice isn't in the account any more, so pick another",
  away: "ElevenLabs didn't answer. Try again in a minute",
  "not-online": voiceNotOnline.error,
  "no-speech": "His voice isn't on just now, so he can't say it. His window on the server says why",
  failed: "That didn't work. Try again in a minute",
  "too-slow": "That took too long, so it was stopped. Try again",
  "words-full": `He keeps ${mostSaidWords} words at most, so remove one first`,
  "word-refused": "He wouldn't take that word. Spell how it sounds in plain letters, not the same as the word",
  "no-word": "That word isn't on his list any more. Reload the page",
  guest: voiceGuest.error,
  locked: voiceLocked.error,
  "no-jarvis": "Jarvis didn't answer in time. Check he's running, then try again",
  busy: "He's still busy with the last one, so wait for it first",
};

export const voiceTurnedDown = "ElevenLabs turned that down";

export function voiceFailureWords(failed: VoiceFailure, code?: string): string {
  return code === undefined ? voiceFailureSays[failed] : `${failed === "away" ? voiceTurnedDown : voiceFailureSays[failed]}. Their word for it: ${code}`;
}

export type VoiceView = { jarvis: boolean; token: boolean; looking: boolean } & VoiceStateView;
export type VoiceRouteOptions = { token: boolean; guest: () => boolean; locked: () => boolean; origins: readonly string[]; whenLocked?: (listener: () => void) => void; told?: VoiceTold; desk?: VoiceDesk; now?: () => number; waitMs?: number };

export const voiceRoutes: FastifyPluginAsync<VoiceRouteOptions> = async (app, options) => {
  const told = options.told ?? createVoiceTold();
  const desk = options.desk ?? createVoiceDesk();
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? voiceNextWaitMs;
  const closing = new AbortController();
  const quiet = { logLevel: "warn" as const };
  const small = { bodyLimit: 1024 };
  let lookedAt: number | null = null;
  let wrongToken = Number.NEGATIVE_INFINITY;
  const forJarvis = new Set([`POST ${app.prefix}/told`, `GET ${app.prefix}/next`, `POST ${app.prefix}/:id/done`, `POST ${app.prefix}/:id/sound`]);

  const sweeping = setInterval(() => desk.clips(now()), voiceSweepMs);
  sweeping.unref();
  app.addHook("onClose", async () => {
    clearInterval(sweeping);
    closing.abort();
  });
  options.whenLocked?.(() => {
    desk.drop("locked");
    desk.empty();
    told.forget();
  });
  app.addContentTypeParser("audio/wav", { parseAs: "buffer", bodyLimit: mostClipBytes }, (_request, body, done) => done(null, body));

  app.addHook("onRequest", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const key = `${request.method === "HEAD" ? "GET" : request.method} ${(request.routeOptions.url ?? "").replace(/(.)\/$/, "$1")}`;
    if (forJarvis.has(key) && request.caller === "hub") wrongToken = now();
    if (forJarvis.has(key)) return request.caller === "jarvis" ? undefined : reply.code(403).send(voiceForJarvis);
    if (request.caller !== "login") return reply.code(403).send(voiceReaders);
    if (request.method !== "GET" && request.method !== "HEAD" && !phoneTap(request, options.origins)) return reply.code(403).send(voiceFromPhone);
    if (options.locked()) return reply.code(423).send(voiceLocked);
    if (options.guest()) return reply.code(409).send(voiceGuest);
  });

  const shut = () => (options.locked() ? ("locked" as const) : options.guest() ? ("guest" as const) : null);
  const view = (): VoiceView => ({ jarvis: desk.here(now()), token: options.token && (desk.here(now()) || now() - wrongToken >= wrongTokenMs), looking: desk.looking(), ...told.view(now()) });

  type Done = { code: number; body: { error: string } } | { sound: Buffer } | { done: true };

  async function through(work: VoiceWork, gone: AbortSignal): Promise<Done> {
    const began = now();
    const ended = await desk.ask(work, AbortSignal.any([gone, closing.signal]));
    const why = shut();
    const failed = why ?? ("failed" in ended ? ended.failed : null);
    app.log.info({ voice: { event: work.do, ended: failed ?? "done", ms: Math.max(0, now() - began) } }, "the phone asked Jarvis about his voice");
    if (failed !== null) return { code: failed === "locked" ? 423 : 409, body: { error: voiceFailureWords(failed, why === null && "failed" in ended ? ended.code : undefined) } };
    return ended as { sound: Buffer } | { done: true };
  }

  function refusal(need: "online" | "words" | "speech", voice?: string): { error: string } | null {
    if (!desk.here(now())) return voiceNoJarvis;
    const state = told.view(now());
    if (state.state !== "known") return voiceNotToldYet;
    if (need === "words" && state.words === null) return voiceNoWords;
    if (need !== "online") return null;
    if (state.engine !== "elevenlabs") return voiceNotOnline;
    return state.voices?.some((one) => one.id === voice) === true ? null : voiceNotListed;
  }

  function leaving(raw: { once(event: "close", listener: () => void): unknown }): AbortSignal {
    const gone = new AbortController();
    raw.once("close", () => gone.abort());
    return gone.signal;
  }

  function picked(body: unknown): { voice: string; steady: number } | null {
    if (!hasOnly(body, ["voice", "steady"])) return null;
    const voice = readVoiceId(body.voice);
    const steady = readSteady(body.steady);
    return voice === null || steady === null ? null : { voice, steady };
  }

  function lookAfresh(): void {
    const at = now();
    const state = told.view(at);
    if (shut() !== null || state.state !== "known" || state.engine !== "elevenlabs" || !desk.here(at) || (lookedAt !== null && at >= lookedAt && at - lookedAt < voiceLookEveryMs)) return;
    lookedAt = at;
    void desk.ask({ do: "list" }, closing.signal).then((ended) => app.log.info({ voice: { event: "list", ended: "failed" in ended ? ended.failed : "done", ms: Math.max(0, now() - at) } }, "the phone's card had Jarvis look for new voices"));
  }

  app.get("/", quiet, async () => {
    lookAfresh();
    return view();
  });

  app.post("/play", small, async (request, reply) => {
    const asked = picked(request.body);
    if (asked === null) return reply.code(400).send(voicePickShape);
    const why = refusal("online", asked.voice);
    if (why !== null) return reply.code(409).send(why);
    const ended = await through({ do: "sample", ...asked }, leaving(reply.raw));
    if ("code" in ended) return reply.code(ended.code).send(ended.body);
    return "sound" in ended ? { clip: desk.keep(ended.sound, now()) } : reply.code(409).send({ error: voiceFailureSays.failed });
  });

  app.post("/use", small, async (request, reply) => {
    const asked = picked(request.body);
    if (asked === null) return reply.code(400).send(voicePickShape);
    const why = refusal("online", asked.voice);
    if (why !== null) return reply.code(409).send(why);
    const ended = await through({ do: "use", ...asked }, leaving(reply.raw));
    return "code" in ended ? reply.code(ended.code).send(ended.body) : view();
  });

  app.post("/words", small, async (request, reply) => {
    const asked = readSaidWord(request.body);
    if (asked === null) return reply.code(400).send(voiceWordShape);
    const why = refusal("words");
    if (why !== null) return reply.code(409).send(why);
    const ended = await through({ do: "add", ...asked }, leaving(reply.raw));
    return "code" in ended ? reply.code(ended.code).send(ended.body) : view();
  });

  app.post("/words/remove", small, async (request, reply) => {
    const word = hasOnly(request.body, ["word"]) ? readSpelling(request.body.word, mostWord) : null;
    if (word === null) return reply.code(400).send(voiceWordShape);
    const why = refusal("words");
    if (why !== null) return reply.code(409).send(why);
    const ended = await through({ do: "remove", word }, leaving(reply.raw));
    return "code" in ended ? reply.code(ended.code).send(ended.body) : view();
  });

  app.post("/words/play", small, async (request, reply) => {
    const body = request.body;
    const text = hasOnly(body, ["said"]) ? readSpelling(body.said, mostSaid) : hasOnly(body, ["word"]) ? readSpelling(body.word, mostWord) : null;
    if (text === null) return reply.code(400).send(voiceSayShape);
    const why = refusal("speech");
    if (why !== null) return reply.code(409).send(why);
    const ended = await through({ do: "say", text }, leaving(reply.raw));
    if ("code" in ended) return reply.code(ended.code).send(ended.body);
    return "sound" in ended ? { clip: desk.keep(ended.sound, now()) } : reply.code(409).send({ error: voiceFailureSays.failed });
  });

  app.get<{ Params: { id: string } }>("/clip/:id", quiet, async (request, reply) => {
    const wav = voiceWorkIdPattern.test(request.params.id) ? desk.clip(request.params.id, now()) : null;
    if (wav === null) return reply.code(404).send(voiceNoClip);
    return reply.headers({ "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" }).type("audio/wav").send(wav);
  });

  app.post("/told", { ...quiet, bodyLimit: voiceToldLimit }, async (request, reply) => {
    if (options.locked()) return reply.code(423).send(voiceLocked);
    const kept = told.tell(request.body, now());
    if (kept === null) return reply.code(400).send(voiceToldShape);
    desk.seen(now());
    const state = told.view(now());
    if (kept.changed && state.state === "known") app.log.info({ voice: { event: "told", engine: state.engine, voices: state.voices?.length ?? null, picked: state.pick !== null, trouble: state.trouble, words: state.words?.length ?? null } }, "Jarvis said how his voice is set");
    return { kept: true };
  });

  app.get("/next", quiet, async (_request, reply) => {
    desk.seen(now());
    const dropped = () => {
      const why = shut();
      if (why !== null) desk.drop(why);
      return why !== null;
    };
    if (dropped()) return reply.code(204).send();
    let work = desk.take();
    if (work === null) {
      const gone = leaving(reply.raw);
      desk.polling(true);
      await desk.waitForWork(waitMs, AbortSignal.any([gone, closing.signal])).finally(() => {
        desk.polling(false);
        desk.seen(now());
      });
      if (gone.aborted || closing.signal.aborted || dropped()) return reply.code(204).send();
      work = desk.take();
    }
    return work === null ? reply.code(204).send() : work;
  });

  app.post<{ Params: { id: string } }>("/:id/done", { ...quiet, ...small }, async (request, reply) => {
    desk.seen(now());
    const body = request.body;
    const coded = hasOnly(body, ["failed", "code"]);
    const code = coded ? readCode(body.code) : null;
    const failed = hasOnly(body, ["failed"]) || (coded && code !== null) ? jarvisVoiceFailures.find((one) => one === (body as Record<string, unknown>).failed) : undefined;
    if (failed === undefined && !(hasOnly(body, ["done"]) && body.done === true)) return reply.code(400).send(voiceDoneShape);
    const finished = desk.finish(request.params.id, failed === undefined ? { done: true } : { failed: failed satisfies JarvisVoiceFailure, ...(code === null ? {} : { code }) });
    if (finished === "unknown") return reply.code(404).send(voiceNoSuchWork);
    return finished === "wrong kind" ? reply.code(409).send(voiceNoSuchWork) : { done: true };
  });

  app.post<{ Params: { id: string } }>("/:id/sound", { ...quiet, bodyLimit: mostClipBytes }, async (request, reply) => {
    desk.seen(now());
    if (!Buffer.isBuffer(request.body) || clipMs(request.body) === null) return reply.code(415).send(voiceSoundShape);
    const finished = desk.finish(request.params.id, { sound: request.body });
    if (finished === "unknown") return reply.code(404).send(voiceNoSuchWork);
    return finished === "wrong kind" ? reply.code(409).send(voiceNoSuchWork) : { done: true };
  });
};
