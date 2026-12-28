import type { FastifyPluginAsync } from "fastify";
import { cleanJpeg, mostPhotoBytes } from "../notebook/jpeg.js";
import { fromOwnPage } from "../settings/flip.js";
import { checkIdPattern, comparedOf, createPcPhotoDesk, jarvisFailures, mostChecksADay, photoKinds, photoWaitMs, type Failure, type PcPhotoDesk, type PhotoKind } from "./photo.js";
import { pcFileBad, buildIdPattern, type PcStore } from "./store.js";

export const photoNextWaitMs = 20_000;
export const photoSweepMs = 15_000;
export const photoAnswerLimit = 8 * 1024;
export const buildIdHeader = "build-id";
export const buildRevHeader = "build-rev";
export const photoKindHeader = "photo-kind";
export const photoPartHeader = "photo-part";

export const pcPhotoOff = { error: "Checking a PC build from a photo is switched off: set PC_PHOTO_CHECK to on in api/.env" };
export const pcPhotoFromPhone = { error: "A photo of the PC is only sent from the studio's own page on your phone, by your tap: it's your yes to sending it to Claude" };
export const pcPhotoGuest = { error: "The hub's in guest mode, so no photo is sent to Claude until that's off" };
export const pcPhotoLocked = { error: "The hub is locked down, so no photo goes to Claude" };
export const notAPcPhoto = { error: "Send one JPEG photo, image/jpeg, up to 2 MB and 4096 pixels a side" };
export const whichBuild = { error: "Say which saved build the photo is of and what it shows: build-id, build-rev, photo-kind (inside or label) and, for a label, photo-part" };
export const noBuildForPhoto = { error: "There's no saved PC build with that id to compare the photo with" };
export const buildMovedOn = { error: "That build has changed since the photo was taken: let it save and send the photo again" };
export const nothingFitted = { error: "Nothing is fitted in that build yet, so there's nothing to compare a photo of the inside with" };
export const noSuchPart = { error: "That build has no part with that id to compare a label with" };
export const pcOneAtATime = { error: "A photo is already being looked at: wait for its answer first" };
export const pcDayIsFull = { error: `At most ${mostChecksADay} photos of a PC a day are sent to Claude, and today's are used up` };
export const pcPhotoForJarvis = { error: "Only Jarvis, with his own token, takes a photo of the PC and answers it: it's his Claude key that looks" };
export const pcPhotoReaders = { error: "Only the phone's login reads what a photo of the PC showed" };
export const noSuchPcCheck = { error: "There's no such photo check: its answer is read once, and forgotten after 10 minutes" };
export const pcCheckNotOpen = { error: "That photo check isn't waiting for an answer" };
export const pcAnswerShape = { error: "Send { answer } in the fixed shape, or { failed } as one of the fixed words" };

export type PcPhotoOptions = { store: PcStore; on: boolean; origins: readonly string[]; guest?: () => boolean; locked?: () => boolean; desk?: PcPhotoDesk; now?: () => number; waitMs?: number };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const pcPhotoRoutes: FastifyPluginAsync<PcPhotoOptions> = async (app, options) => {
  const { store } = options;
  const on = options.on === true;
  const origins = options.origins;
  const guest = () => options.guest?.() === true;
  const locked = () => options.locked?.() === true;
  const desk = options.desk ?? createPcPhotoDesk();
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? photoNextWaitMs;
  const closing = new AbortController();
  const quiet = { logLevel: "warn" as const };
  if (on) {
    const sweeping = setInterval(() => desk.sweep(now()), photoSweepMs);
    sweeping.unref();
    app.addHook("onClose", async () => {
      clearInterval(sweeping);
      closing.abort();
    });
  }
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: mostPhotoBytes }, (_request, body, done) => done(null, body));

  app.post("/", { bodyLimit: mostPhotoBytes }, async (request, reply) => {
    if (!on) return reply.code(404).send(pcPhotoOff);
    if (request.caller !== "login" || !fromOwnPage(request.headers, origins, true)) return reply.code(403).send(pcPhotoFromPhone);
    if (locked()) return reply.code(423).send(pcPhotoLocked);
    if (guest()) return reply.code(409).send(pcPhotoGuest);
    const id = request.headers[buildIdHeader];
    const rev = request.headers[buildRevHeader];
    const kind = request.headers[photoKindHeader];
    const part = request.headers[photoPartHeader];
    if (typeof id !== "string" || !buildIdPattern.test(id) || typeof rev !== "string" || !/^[1-9][0-9]{0,8}$/.test(rev)) return reply.code(400).send(whichBuild);
    if (typeof kind !== "string" || !(photoKinds as readonly string[]).includes(kind)) return reply.code(400).send(whichBuild);
    if (kind === "label" ? typeof part !== "string" || !/^[a-z]{3,5}[1-9][0-9]?$/.test(part) : part !== undefined) return reply.code(400).send(whichBuild);
    if (!Buffer.isBuffer(request.body)) return reply.code(415).send(notAPcPhoto);
    const clean = cleanJpeg(request.body);
    if (clean === null) return reply.code(415).send(notAPcPhoto);
    const saved = await store.get(id).catch(() => null);
    if (saved === null) return (await store.damaged()) ? reply.code(409).send(pcFileBad) : reply.code(404).send(noBuildForPhoto);
    if (saved.rev !== Number(rev)) return reply.code(409).send(buildMovedOn);
    const compared = comparedOf(saved.build, kind as PhotoKind, typeof part === "string" ? part : null);
    if (compared === null) return kind === "label" ? reply.code(404).send(noSuchPart) : reply.code(400).send(nothingFitted);
    const added = desk.add({ bytes: clean.bytes, width: clean.width, height: clean.height }, compared, now());
    if ("refused" in added) return added.refused === "busy" ? reply.code(409).send(pcOneAtATime) : reply.code(429).send(pcDayIsFull);
    app.log.info({ pcPhotoCheck: { id: added.check, kind, bytes: clean.bytes.length, dropped: clean.dropped, width: clean.width, height: clean.height, parts: compared.parts.length, plugs: compared.plugs.length, today: desk.held().today } }, "a photo of the PC is waiting for Jarvis");
    return reply.code(202).send({ check: added.check, waitSeconds: photoWaitMs / 1000 });
  });

  app.get("/next", quiet, async (request, reply) => {
    if (!on) return reply.code(404).send(pcPhotoOff);
    if (request.caller !== "jarvis") return reply.code(403).send(pcPhotoForJarvis);
    const dropped = () => {
      const why = locked() ? "locked" : guest() ? "guest" : null;
      if (why === null) return false;
      if (desk.drop(why, now())) app.log.info({ pcPhotoCheck: { ended: why } }, why === "guest" ? "a photo of the PC was dropped unsent: guest mode" : "a photo of the PC was dropped unsent: lockdown");
      return true;
    };
    if (dropped()) return reply.code(204).send();
    let taken = desk.take(now());
    if (taken === null) {
      const gone = new AbortController();
      reply.raw.once("close", () => gone.abort());
      await desk.waitForWork(waitMs, AbortSignal.any([gone.signal, closing.signal]));
      if (gone.signal.aborted || closing.signal.aborted) return reply.code(204).send();
      if (dropped()) return reply.code(204).send();
      taken = desk.take(now());
    }
    if (taken === null) return reply.code(204).send();
    app.log.info({ pcPhotoCheck: { id: taken.id, bytes: taken.bytes.length } }, "Jarvis took a photo of the PC");
    return reply.code(200).send({ check: taken.id, kind: taken.build.kind, photo: taken.bytes.toString("base64"), width: taken.width, height: taken.height, build: { parts: taken.build.parts, places: taken.build.places, plugs: taken.build.plugs } });
  });

  app.post<{ Params: { id: string } }>("/:id/answer", { bodyLimit: photoAnswerLimit }, async (request, reply) => {
    if (!on) return reply.code(404).send(pcPhotoOff);
    if (request.caller !== "jarvis") return reply.code(403).send(pcPhotoForJarvis);
    if (!checkIdPattern.test(request.params.id)) return reply.code(404).send(noSuchPcCheck);
    const body = request.body;
    const keys = isObject(body) ? Object.keys(body).join(",") : "";
    if (!isObject(body) || (keys !== "answer" && keys !== "failed")) return reply.code(400).send(pcAnswerShape);
    if (keys === "failed" && !(jarvisFailures as readonly unknown[]).includes(body.failed)) return reply.code(400).send(pcAnswerShape);
    const began = now();
    const changed = keys === "failed" ? desk.fail(request.params.id, body.failed as Failure, began) : desk.answer(request.params.id, body.answer, began);
    if (changed === "unknown") return reply.code(404).send(noSuchPcCheck);
    if (changed === "wrong state") return reply.code(409).send(pcCheckNotOpen);
    const findings = changed === "done" && keys === "answer" && isObject(body.answer) && Array.isArray(body.answer.findings) ? body.answer.findings.length : 0;
    app.log.info({ pcPhotoCheck: { id: request.params.id, ended: keys === "failed" ? "failed" : changed === "bad answer" ? "bad answer" : "answered", findings } }, "Jarvis answered a photo of the PC");
    return reply.send({ done: true, kept: changed === "done" && keys === "answer" });
  });

  app.get<{ Params: { id: string } }>("/:id", quiet, async (request, reply) => {
    if (!on) return reply.code(404).send(pcPhotoOff);
    if (request.caller !== "login") return reply.code(403).send(pcPhotoReaders);
    const view = checkIdPattern.test(request.params.id) ? desk.view(request.params.id, now()) : null;
    if (view === null) return reply.code(404).send(noSuchPcCheck);
    return reply.send(view);
  });
};
