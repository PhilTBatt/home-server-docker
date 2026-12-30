import type { FastifyPluginAsync, FastifyReply } from "fastify";
import type { Features } from "../../config.js";
import { fromJarvis } from "../../caller.js";
import { readLessonAsk } from "../guides/lessons.js";
import { pointingFromHeader, pointingHeader, pointingToHeader } from "./pointing.js";
import { thinkHeader, thinkRoutes, type Shut } from "./think-routes.js";
import { createThinking, type Thinking } from "./thinking.js";
import { createPhotoHold } from "./photo.js";
import { photoHeader, photoRoutes, type PhotoOptions } from "./photo-routes.js";
import { createTalkDesk, idPattern, isWav, mostAnswerChars, mostAnswers, mostAskedChars, mostQuestionChars, mostTalkBytes, mostVoiceBytes, mostVoicePieces, readAnswers, readAsked, type Changed, type TalkDesk } from "./desk.js";

export const nextWaitMs = 20_000;
export const sweepMs = 60_000;
export const switchedOff = { error: "Talking to Jarvis from the phone is switched off" };
export const unknownId = { error: "There's no such recording: it may have been forgotten, after 10 minutes" };

const smallBody = 16 * 1024;
export const replyBody = 64 * 1024;
const quiet = { logLevel: "warn" as const };

type IdParams = { Params: { id: string } };

function readText(body: unknown, key: string): string | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const value = (body as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function answered(reply: FastifyReply, changed: Changed, wrong: string) {
  if (changed === "unknown") return reply.code(404).send(unknownId);
  if (changed === "wrong state") return reply.code(409).send({ error: wrong });
  if (changed === "too big") return reply.code(413).send({ error: `An answer's voice can be at most ${mostVoicePieces} pieces and ${mostVoiceBytes / 1024 / 1024} MiB in all` });
  if (changed === "too long") return reply.code(413).send(questionTooLong);
  if (changed === "moved on") return reply.code(409).send(movedOn);
  return { done: true };
}

export function partOf(query: unknown): number | undefined | null {
  const part = typeof query === "object" && query !== null ? (query as Record<string, unknown>).part : undefined;
  if (part === undefined) return undefined;
  if (typeof part !== "string" || !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) >= mostVoicePieces) return null;
  return Number(part);
}

export const jarvisOnly = { error: "Only Jarvis offers answers to tap" };
export const questionTooLong = { error: `A question for the phone can be at most ${mostQuestionChars} characters, so a longer one isn't asked at all: nothing is ever shown cut short` };
export const movedOn = { error: "That question has moved on: look again at what Jarvis is asking" };
export const whichQuestion = { error: "This copy of the hub page is out of date, so your answer wasn't taken: close it and open it again. (An answer must say which question it's for: asks, the number GET /talk/<id> gives with the question)" };
export const withdrawnByJarvis = { error: "Only Jarvis takes back a question he asked" };
export const askedByJarvis = { error: "Only Jarvis asks the phone a question and reads its answer" };
export const recordingsFromPhil = { error: "A recording comes from the phone or with the hub's token, never with Jarvis's own: it stands for what Phil said" };
export const jarvisTakes = { error: "Only Jarvis, or the hub's token he uses without his own, takes a recording and says what he heard and answered: the phone's login and the wall's token never do" };
export const answersFromPhil = { error: "A yes, a no or a tapped answer comes from the phone or with the hub's token, never with Jarvis's own: he can't answer his own question" };
export const badAnswers = { error: `answers must be a list of 1 to ${mostAnswers} different answers, each at most ${mostAnswerChars} plain letters, numbers, spaces and simple punctuation` };
export const badAsked = { error: `question must be what Jarvis said, at most ${mostAskedChars} characters` };

export const marksFromPhil = { error: "A that-wasn't-me comes from the phone or with the hub's token, never with Jarvis's own: it stands for what Phil said" };
export const markHeader = "talk-mark";
export const backHeader = "talk-back";

export function marksAsked(query: unknown): boolean {
  return typeof query === "object" && query !== null && (query as Record<string, unknown>).marks === "1";
}

export function tapsAsked(query: unknown): boolean {
  return typeof query === "object" && query !== null && (query as Record<string, unknown>).taps === "1";
}

const badPart = { error: `part must be a whole number from 0 to ${mostVoicePieces - 1}, the piece's place in the answer` };

export const talk: FastifyPluginAsync<{ features: Features; wand?: boolean; desk?: TalkDesk; thinking?: Thinking; shut?: () => Shut | null; guest?: () => boolean; photo?: PhotoOptions; saveNote?: (note: { title: string; text: string }) => Promise<string>; now?: () => number; waitMs?: number }> = async (app, options) => {
  const desk = options.desk ?? createTalkDesk();
  const thinking = options.thinking ?? createThinking();
  const shut = options.shut ?? (() => null);
  const guest = options.guest ?? (() => shut() === "guest");
  const photos = options.photo?.hold ?? createPhotoHold();
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? nextWaitMs;
  const closing = new AbortController();
  const sweeping = setInterval(() => {
    desk.sweep(now());
    thinking.sweep(now());
    photos.sweep(now());
  }, sweepMs);
  sweeping.unref();
  app.addHook("onClose", async () => {
    clearInterval(sweeping);
    closing.abort();
  });
  app.addContentTypeParser(["application/octet-stream", "audio/wav"], { parseAs: "buffer", bodyLimit: mostVoiceBytes }, (_request, body, done) => done(null, body));

  app.addHook("preHandler", async (request, reply) => {
    if (!options.features.talk) return reply.code(404).send(switchedOff);
    const id = (request.params as { id?: unknown } | undefined)?.id;
    if (typeof id === "string" && !idPattern.test(id)) return reply.code(404).send(unknownId);
  });

  const photoDoor = photoRoutes(app, { desk, hold: photos, options: options.photo, now, shut });

  app.get("/status", quiet, async () => {
    desk.sweep(now());
    return { jarvis: desk.jarvisSeen(now()), ...(desk.answersNow(now()).taps ? { taps: true } : {}), ...(desk.marksNow(now()) ? { notMe: true } : {}), ...(desk.thinksNow(now()) ? { thinks: true } : {}), ...(shut() !== "guest" && thinking.now(now()) !== null ? { thinking: true } : {}), ...(photoDoor.open() ? { photos: true } : {}), ...(shut() === null && desk.typesNow(now()) ? { types: true } : {}) };
  });

  app.post("/", { bodyLimit: mostTalkBytes + 1024 }, async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub") return reply.code(403).send(recordingsFromPhil);
    if (!Buffer.isBuffer(request.body)) return reply.code(415).send({ error: "Send the recording as application/octet-stream: 16-bit mono sound at 16,000 samples a second" });
    const told = options.wand === true ? pointingFromHeader(request.headers[pointingHeader]) : null;
    const pointing = told === "dropped" ? null : told;
    const photo = await photoDoor.asked(request, reply);
    if (photo === false) return reply;
    const added = desk.add(request.body, now(), pointing, photo);
    if ("refused" in added) {
      if (photo !== null) photos.drop(photo);
      return reply.code(added.status).send({ error: added.refused });
    }
    app.log.info({ talk: { id: added.id, bytes: request.body.length, pointing: pointing !== null, ...(photo === null ? {} : { photo: true }), ...(told === "dropped" ? { pointingDropped: true } : {}) } }, "a recording from the phone is waiting for Jarvis");
    return reply.code(202).send(added);
  });

  app.get("/answers", quiet, async (_request, reply) => {
    const { question, ...offered } = desk.answersNow(now());
    return reply.header("cache-control", "no-store").send(question === undefined || guest() ? offered : { ...offered, question });
  });

  app.put("/answers", { bodyLimit: smallBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisOnly);
    const body = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {};
    const answers = readAnswers(body.answers);
    if (answers === null) return reply.code(400).send(badAnswers);
    const question = readAsked(body.question);
    if (question === undefined) return reply.code(400).send(badAsked);
    desk.offerAnswers(answers, now(), question);
    app.log.info({ talk: { answers: answers.length } }, "Jarvis offered answers to tap");
    return { done: true };
  });

  app.delete("/answers", async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisOnly);
    desk.clearAnswers();
    return { done: true };
  });

  app.post("/tap", { bodyLimit: smallBody }, async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub") return reply.code(403).send(answersFromPhil);
    const body = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {};
    if (typeof body.key !== "string" || typeof body.answer !== "string") return reply.code(400).send({ error: "key and answer must be the question's key and the answer tapped" });
    const added = desk.tap(body.key, body.answer, now());
    if ("refused" in added) return reply.code(added.status).send({ error: added.refused });
    app.log.info({ talk: { id: added.id, tapped: true } }, "a tapped answer from the phone is waiting for Jarvis");
    return reply.code(202).send(added);
  });

  app.post("/not-me", { bodyLimit: smallBody }, async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub") return reply.code(403).send(marksFromPhil);
    const added = desk.notMe(now());
    if ("refused" in added) return reply.code(added.status).send({ error: added.refused });
    app.log.info({ talk: { id: added.id, notMe: true } }, "a that-wasn't-me from the phone is waiting for Jarvis");
    return reply.code(202).send(added);
  });

  thinkRoutes(app, { desk, thinking, now, shut, ...(options.saveNote === undefined ? {} : { save: options.saveNote }) });

  const work = (taps: boolean, marks: boolean, backs: boolean, thinks: boolean, looks: boolean, types: boolean) => {
    desk.knows({ thinks, photos: looks, types }, now());
    const taken = desk.take(now(), taps, marks, backs, thinks && shut() === null, looks && shut() === null);
    return taken ?? (thinks && shut() === null ? thinking.take(now()) : null);
  };

  app.get("/next", quiet, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTakes);
    const taps = tapsAsked(request.query);
    const marks = marksAsked(request.query);
    const backs = typeof request.query === "object" && request.query !== null && (request.query as Record<string, unknown>).backs === "1";
    const thinks = typeof request.query === "object" && request.query !== null && (request.query as Record<string, unknown>).thinks === "1";
    const looks = typeof request.query === "object" && request.query !== null && (request.query as Record<string, unknown>).photos === "1";
    const types = typeof request.query === "object" && request.query !== null && (request.query as Record<string, unknown>).types === "1";
    let taken = work(taps, marks, backs, thinks, looks, types);
    if (taken === null) {
      const gone = new AbortController();
      reply.raw.once("close", () => gone.abort());
      await desk.waitForWork(waitMs, AbortSignal.any([gone.signal, closing.signal]));
      if (gone.signal.aborted || closing.signal.aborted) return reply.code(204).send();
      taken = work(taps, marks, backs, thinks, looks, types);
    }
    if (taken === null) return reply.code(204).send();
    app.log.info({ talk: { id: taken.id } }, "Jarvis took a recording from the phone");
    if ("n" in taken) return reply.code(200).header("talk-id", taken.id).header(thinkHeader, "piece").header("cache-control", "no-store").type("application/octet-stream").send(taken.audio);
    if ("think" in taken) {
      const ask = thinking.askFor(taken.think, options.saveNote !== undefined, now());
      if (ask === null) {
        desk.fail(taken.id, "That was thrown away before Jarvis got to it.", now());
        return reply.code(204).send();
      }
      return reply.code(200).header("talk-id", taken.id).header(thinkHeader, ask.kind).header("cache-control", "no-store").send(ask);
    }
    if ("mark" in taken) return reply.code(200).header("talk-id", taken.id).header(markHeader, "not-me").header("cache-control", "no-store").type("text/plain; charset=utf-8").send("");
    if ("back" in taken) return reply.code(200).header("talk-id", taken.id).header(backHeader, taken.back).header("cache-control", "no-store").type("text/plain; charset=utf-8").send("");
    if ("photo" in taken && taken.photo !== undefined) reply.header(photoHeader, taken.photo);
    if ("typed" in taken) return reply.code(200).header("talk-id", taken.id).header("cache-control", "no-store").type("text/plain; charset=utf-8").send(taken.typed);
    if (taken.pointing !== null) reply.header(pointingHeader, pointingToHeader(taken.pointing));
    return reply.code(200).header("talk-id", taken.id).header("cache-control", "no-store").type("application/octet-stream").send(taken.audio);
  });

  app.get<IdParams>("/:id", quiet, async (request, reply) => {
    const view = desk.view(request.params.id, now());
    if (view === null) return reply.code(404).send(unknownId);
    return reply.header("cache-control", "no-store").send(view);
  });

  app.post<IdParams>("/:id/heard", { bodyLimit: smallBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTakes);
    const text = readText(request.body, "text");
    if (text === null) return reply.code(400).send({ error: "text must be what Jarvis heard" });
    return answered(reply, desk.heard(request.params.id, text, now()), "Jarvis already said what he heard");
  });

  app.post<IdParams>("/:id/reply", { bodyLimit: replyBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTakes);
    const text = readText(request.body, "text");
    if (text === null) return reply.code(400).send({ error: "text must be Jarvis's answer" });
    const voice = (request.body as Record<string, unknown>).voice;
    if (voice !== undefined && typeof voice !== "boolean") return reply.code(400).send({ error: "voice must be true or false: whether his voice will follow" });
    const asked = (request.body as Record<string, unknown>).opens;
    const opens = asked === undefined ? undefined : readLessonAsk(asked);
    if (opens === null) return reply.code(400).send({ error: "opens must be a lesson and a step, as their numbers" });
    const changed = desk.reply(request.params.id, text, voice === true, now(), opens);
    if (changed === "done") app.log.info({ talk: { id: request.params.id } }, "Jarvis answered the phone");
    return answered(reply, changed, "That recording has already been answered");
  });

  app.post<IdParams>("/:id/failed", { bodyLimit: smallBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTakes);
    const text = readText(request.body, "text");
    if (text === null) return reply.code(400).send({ error: "text must say what went wrong" });
    const changed = desk.fail(request.params.id, text, now());
    if (changed === "done") app.log.info({ talk: { id: request.params.id } }, "Jarvis couldn't answer the phone");
    return answered(reply, changed, "That recording has already been answered");
  });

  app.post<IdParams>("/:id/ask", { bodyLimit: smallBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(askedByJarvis);
    const question = readText(request.body, "question");
    if (question === null) return reply.code(400).send({ error: "question must be what Jarvis wants a yes or no to" });
    const button = (request.body as Record<string, unknown>).button;
    if (button !== undefined && typeof button !== "boolean") return reply.code(400).send({ error: "button must be true or false: whether a controller's button may say yes to it" });
    return answered(reply, desk.ask(request.params.id, question, now(), button === true), "Jarvis can only ask while he's working on it");
  });

  app.get<IdParams>("/:id/answer", quiet, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(askedByJarvis);
    const got = desk.answerFor(request.params.id, now());
    if (got === null) return reply.code(404).send(unknownId);
    return got;
  });

  app.post<IdParams>("/:id/answer", { bodyLimit: smallBody }, async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub") return reply.code(403).send(answersFromPhil);
    const yes = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>).yes : undefined;
    if (typeof yes !== "boolean") return reply.code(400).send({ error: "yes must be true or false" });
    const asks = (request.body as Record<string, unknown>).asks;
    if (typeof asks !== "number" || !Number.isInteger(asks) || asks < 1) return reply.code(400).send(whichQuestion);
    return answered(reply, desk.answer(request.params.id, yes, asks, now()), "Jarvis isn't asking anything about that now");
  });

  app.post<IdParams>("/:id/withdraw", { bodyLimit: smallBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(withdrawnByJarvis);
    const changed = desk.withdraw(request.params.id, now());
    if (changed === "done") app.log.info({ talk: { id: request.params.id } }, "Jarvis took back a question the phone hadn't answered");
    return answered(reply, changed, "Jarvis isn't asking anything about that now");
  });

  app.post<IdParams>("/:id/voice", { ...quiet, bodyLimit: mostVoiceBytes }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTakes);
    const part = partOf(request.query);
    if (part === null) return reply.code(400).send(badPart);
    if (!Buffer.isBuffer(request.body) || !isWav(request.body)) return reply.code(415).send({ error: "Send the voice as a WAV file, audio/wav" });
    const changed = desk.addVoice(request.params.id, request.body, now(), part);
    if (changed === "done") app.log.info({ talk: { id: request.params.id, part: part ?? "whole", bytes: request.body.length } }, "Jarvis's voice for the phone came");
    return answered(reply, changed, part === undefined ? "The voice only follows Jarvis's answer, once" : "Each piece of his voice comes once, in order, until he says it's done");
  });

  app.post<IdParams>("/:id/voice-done", { bodyLimit: smallBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTakes);
    return answered(reply, desk.voiceDone(request.params.id, now()), "Only an answer with some of its voice, not yet done, can be told it's done");
  });

  app.post<IdParams>("/:id/no-voice", { bodyLimit: smallBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisTakes);
    return answered(reply, desk.noVoice(request.params.id, now()), "Only an answer still waiting for its voice can be told none is coming");
  });

  app.get<IdParams>("/:id/voice", quiet, async (request, reply) => {
    const part = partOf(request.query);
    if (part === null) return reply.code(400).send(badPart);
    const voice = desk.voiceOf(request.params.id, now(), part);
    if (voice === null) return reply.code(404).send({ error: "There's no voice for that answer" });
    return reply.header("cache-control", "no-store").type("audio/wav").send(voice);
  });
};
