import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { cleanJpeg, mostPhotoBytes } from "../notebook/jpeg.js";
import { fromOwnPage } from "../settings/flip.js";
import { mostTypedChars, mostWrittenChars, notRunning, photosOld, tidyText, typesOld, type TalkDesk } from "./desk.js";
import { mostPhotosADay, photoKeptMs, photoKeyPattern, type PhotoHold } from "./photo.js";
import type { Shut } from "./think-routes.js";

export const photoHeader = "talk-photo";

export type PhotoOptions = { on: boolean; origins: readonly string[]; ownerOf: (request: FastifyRequest) => Promise<string>; hold?: PhotoHold };
export type PhotoParts = { desk: TalkDesk; hold: PhotoHold; options: PhotoOptions | undefined; now: () => number; shut: () => Shut | null };

export const photoOff = { error: "Asking Jarvis about a photo is switched off: set TALK_PHOTO to on in api/.env" };
export const photoFromPhone = { error: "A photo only comes from the hub's own page on your phone, with your question: asking is your yes to sending it to Claude" };
export const photoGuest = { error: "The hub's in guest mode, so no photo goes to Claude until that's off" };
export const photoLocked = { error: "The hub is locked down, so no photo goes to Claude" };
export const notAPhoto = { error: "Send one JPEG photo, image/jpeg, up to 2 MB and 4096 pixels a side" };
export const photoDayFull = { error: `At most ${mostPhotosADay} photos a day go to Claude from here, and today's are used up` };
export const photoGone = { error: "That photo has gone: it's kept for 2 minutes and used once, so add it again" };
export const photoForJarvis = { error: "Only Jarvis, with his own token, takes the photo: it's his Claude key that looks" };
export const typedWanted = { error: `text must be your question about the photo, up to ${mostTypedChars} characters` };
export const writtenWanted = { error: `text must be what you want to say to Jarvis, up to ${mostWrittenChars} characters` };
export const writtenFromPhone = { error: "What's typed to Jarvis only comes from the hub's own page on your phone: it stands for what Phil said" };
export const writtenGuest = { error: "The hub's in guest mode, so nothing you type goes to Jarvis until that's off" };
export const writtenLocked = { error: "The hub is locked down, so nothing you type goes to Jarvis" };

export type PhotoDoor = { refused(request: FastifyRequest, reply: FastifyReply): boolean; asked(request: FastifyRequest, reply: FastifyReply): Promise<string | null | false>; open(): boolean };

export function photoRoutes(app: FastifyInstance, parts: PhotoParts): PhotoDoor {
  const { desk, hold, now, shut } = parts;
  const on = parts.options?.on === true;
  const origins = parts.options?.origins ?? [];
  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: mostPhotoBytes }, (_request, body, done) => done(null, body));

  const refused = (request: FastifyRequest, reply: FastifyReply): boolean => {
    const why = shut();
    if (!on) void reply.code(404).send(photoOff);
    else if (request.caller !== "login" || !fromOwnPage(request.headers, origins, true)) void reply.code(403).send(photoFromPhone);
    else if (why !== null) void reply.code(why === "guest" ? 409 : 423).send(why === "guest" ? photoGuest : photoLocked);
    else if (!desk.photosNow(now())) void reply.code(desk.jarvisSeen(now()) ? 409 : 503).send({ error: desk.jarvisSeen(now()) ? photosOld : notRunning });
    else return false;
    return true;
  };

  const asked = async (request: FastifyRequest, reply: FastifyReply): Promise<string | null | false> => {
    const key = request.headers[photoHeader];
    if (key === undefined) return null;
    if (refused(request, reply)) return false;
    if (typeof key === "string" && photoKeyPattern.test(key) && hold.ask(key, (await parts.options?.ownerOf(request)) ?? "", now())) return key;
    void reply.code(409).send(photoGone);
    return false;
  };

  app.post("/photo", { bodyLimit: mostPhotoBytes }, async (request, reply) => {
    if (refused(request, reply)) return reply;
    const clean = Buffer.isBuffer(request.body) ? cleanJpeg(request.body) : null;
    if (clean === null) return reply.code(415).send(notAPhoto);
    const held = hold.hold((await parts.options?.ownerOf(request)) ?? "", { bytes: clean.bytes, width: clean.width, height: clean.height }, now());
    if ("refused" in held) return reply.code(429).send(photoDayFull);
    app.log.info({ talk: { photo: true, bytes: clean.bytes.length, dropped: clean.dropped, width: clean.width, height: clean.height, today: hold.held().today } }, "a photo from the phone is held for its question");
    return reply.code(201).header("cache-control", "no-store").send({ key: held.key, seconds: photoKeptMs / 1000 });
  });

  const unwritten = (request: FastifyRequest, reply: FastifyReply): boolean => {
    const why = shut();
    if (request.caller !== "login" || !fromOwnPage(request.headers, origins, true)) void reply.code(403).send(writtenFromPhone);
    else if (why !== null) void reply.code(why === "guest" ? 409 : 423).send(why === "guest" ? writtenGuest : writtenLocked);
    else if (!desk.typesNow(now())) void reply.code(desk.jarvisSeen(now()) ? 409 : 503).send({ error: desk.jarvisSeen(now()) ? typesOld : notRunning });
    else return false;
    return true;
  };

  app.post("/typed", { bodyLimit: 8 * 1024 }, async (request, reply) => {
    const about = request.headers[photoHeader] !== undefined;
    if (about ? refused(request, reply) : unwritten(request, reply)) return reply;
    const body = request.body;
    const text = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>).text : undefined;
    const typed = typeof text === "string" ? tidyText(text, text.length).replace(/\s+/g, " ") : "";
    if (typed === "" || typed.length > (about ? mostTypedChars : mostWrittenChars)) return reply.code(400).send(about ? typedWanted : writtenWanted);
    const photo = await asked(request, reply);
    if (photo === false) return reply;
    const added = desk.typed(typed, photo, now());
    if ("refused" in added) {
      if (photo !== null) hold.drop(photo);
      return reply.code(added.status).send({ error: added.refused });
    }
    app.log.info({ talk: { id: added.id, typed: true, ...(photo === null ? {} : { photo: true }) } }, photo === null ? "something typed on the phone is waiting for Jarvis" : "a typed question about a photo is waiting for Jarvis");
    return reply.code(202).send(added);
  });

  app.get<{ Params: { key: string } }>("/photo/:key", { logLevel: "warn" }, async (request, reply) => {
    if (!on) return reply.code(404).send(photoOff);
    if (request.caller !== "jarvis") return reply.code(403).send(photoForJarvis);
    const photo = shut() === null && photoKeyPattern.test(request.params.key) ? hold.take(request.params.key, now()) : null;
    if (photo === null) return reply.code(404).send(photoGone);
    app.log.info({ talk: { photo: true, taken: true, bytes: photo.bytes.length } }, "Jarvis took a photo, so the hub's copy has gone");
    return reply.header("cache-control", "no-store").type("image/jpeg").send(photo.bytes);
  });

  return { refused, asked, open: () => on && shut() === null && desk.photosNow(now()) };
}
