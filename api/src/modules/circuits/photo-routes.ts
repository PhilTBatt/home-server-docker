import type { FastifyInstance } from "fastify";
import { cleanJpeg, mostPhotoBytes } from "../notebook/jpeg.js";
import { fromOwnPage } from "../settings/flip.js";
import { checkIdPattern, createPhotoDesk, jarvisFailures, mostChecksADay, photoWaitMs, type Failure, type PhotoDesk } from "./photo.js";
import { catalogue } from "./model.js";
import { circuitsFileBad, circuitIdPattern, type CircuitStore } from "./store.js";

export const photoNextWaitMs = 20_000;
export const photoSweepMs = 15_000;
export const photoAnswerLimit = 8 * 1024;
export const circuitIdHeader = "circuit-id";
export const circuitRevHeader = "circuit-rev";

export const photoOff = { error: "Checking your wiring from a photo is switched off: set CIRCUITS_PHOTO_CHECK to on in api/.env" };
export const photoFromPhone = { error: "A photo of the board is only sent from the studio's own page on your phone, by your tap: it's your yes to sending it to Claude" };
export const photoGuest = { error: "The hub's in guest mode, so no photo is sent to Claude until that's off" };
export const photoLocked = { error: "The hub is locked down, so no photo goes to Claude" };
export const notABoardPhoto = { error: "Send one JPEG photo, image/jpeg, up to 2 MB and 4096 pixels a side" };
export const whichCircuit = { error: "Say which saved circuit the photo is of: circuit-id and circuit-rev" };
export const noCircuitForPhoto = { error: "There's no saved circuit with that id to compare the photo with" };
export const circuitMovedOn = { error: "That circuit has changed since the photo was taken: save it and send the photo again" };
export const nothingToCompare = { error: "That circuit has no parts or wires yet, so there's nothing to compare a photo with" };
export const oneAtATime = { error: "A photo is already being looked at: wait for its answer first" };
export const dayIsFull = { error: `At most ${mostChecksADay} photos a day are sent to Claude, and today's are used up` };
export const photoForJarvis = { error: "Only Jarvis, with his own token, takes a photo of the board and answers it: it's his Claude key that looks" };
export const photoReaders = { error: "Only the phone's login reads what a photo of the board showed" };
export const noSuchCheck = { error: "There's no such photo check: its answer is read once, and forgotten after 10 minutes" };
export const checkNotOpen = { error: "That photo check isn't waiting for an answer" };
export const answerShape = { error: "Send { answer } in the fixed shape, or { failed } as one of the fixed words" };

export type PhotoOptions = { on: boolean; origins: readonly string[]; guest?: () => boolean; locked?: () => boolean; desk?: PhotoDesk; now?: () => number; waitMs?: number };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function photoRoutes(app: FastifyInstance, store: CircuitStore, options: PhotoOptions | undefined): void {
  const on = options?.on === true;
  const origins = options?.origins ?? [];
  const desk = options?.desk ?? createPhotoDesk();
  const now = options?.now ?? (() => Date.now());
  const waitMs = options?.waitMs ?? photoNextWaitMs;
  const closing = new AbortController();
  const quiet = { logLevel: "warn" as const };
  const guest = () => options?.guest?.() === true;
  const locked = () => options?.locked?.() === true;
  const dropped = () => {
    const why = locked() ? "locked" : guest() ? "guest" : null;
    if (why === null) return false;
    if (desk.drop(why, now())) app.log.info({ photoCheck: { ended: why } }, why === "guest" ? "a photo of the board was dropped unsent: guest mode" : "a photo of the board was dropped unsent: lockdown");
    return true;
  };
  if (on) {
    const sweeping = setInterval(() => (dropped(), desk.sweep(now())), photoSweepMs);
    sweeping.unref();
    app.addHook("onClose", async () => {
      clearInterval(sweeping);
      closing.abort();
    });
  }
  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: mostPhotoBytes }, (_request, body, done) => done(null, body));

  app.post("/photo-check", { bodyLimit: mostPhotoBytes }, async (request, reply) => {
    if (!on) return reply.code(404).send(photoOff);
    if (request.caller !== "login" || !fromOwnPage(request.headers, origins, true)) return reply.code(403).send(photoFromPhone);
    if (locked()) return reply.code(423).send(photoLocked);
    if (guest()) return reply.code(409).send(photoGuest);
    const id = request.headers[circuitIdHeader];
    const rev = request.headers[circuitRevHeader];
    if (typeof id !== "string" || !circuitIdPattern.test(id) || typeof rev !== "string" || !/^[1-9][0-9]{0,8}$/.test(rev)) return reply.code(400).send(whichCircuit);
    if (!Buffer.isBuffer(request.body)) return reply.code(415).send(notABoardPhoto);
    const clean = cleanJpeg(request.body);
    if (clean === null) return reply.code(415).send(notABoardPhoto);
    const saved = await store.get(id).catch(() => null);
    if (saved === null) return (await store.damaged()) ? reply.code(409).send(circuitsFileBad) : reply.code(404).send(noCircuitForPhoto);
    if (saved.rev !== Number(rev)) return reply.code(409).send(circuitMovedOn);
    if (saved.circuit.parts.length + saved.circuit.wires.length === 0) return reply.code(400).send(nothingToCompare);
    const added = desk.add({ bytes: clean.bytes, width: clean.width, height: clean.height }, saved.circuit, now());
    if ("refused" in added) return added.refused === "busy" ? reply.code(409).send(oneAtATime) : reply.code(429).send(dayIsFull);
    app.log.info({ photoCheck: { id: added.check, bytes: clean.bytes.length, dropped: clean.dropped, width: clean.width, height: clean.height, parts: saved.circuit.parts.length, wires: saved.circuit.wires.length, today: desk.held().today } }, "a photo of the board is waiting for Jarvis");
    return reply.code(202).send({ check: added.check, waitSeconds: photoWaitMs / 1000 });
  });

  app.get("/photo-check/next", quiet, async (request, reply) => {
    if (!on) return reply.code(404).send(photoOff);
    if (request.caller !== "jarvis") return reply.code(403).send(photoForJarvis);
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
    app.log.info({ photoCheck: { id: taken.id, bytes: taken.bytes.length } }, "Jarvis took a photo of the board");
    return reply.code(200).send({ check: taken.id, photo: taken.bytes.toString("base64"), width: taken.width, height: taken.height, circuit: { board: taken.circuit.board, parts: taken.circuit.parts.map((part) => ({ id: part.id, kind: part.kind, name: catalogue[part.kind].name, legs: catalogue[part.kind].legs, at: part.at, ...(part.value === undefined ? {} : { value: part.value }), ...(part.colour === undefined ? {} : { colour: part.colour }), ...(part.count === undefined ? {} : { count: part.count }) })), wires: taken.circuit.wires } });
  });

  app.post<{ Params: { id: string } }>("/photo-check/:id/answer", { bodyLimit: photoAnswerLimit }, async (request, reply) => {
    if (!on) return reply.code(404).send(photoOff);
    if (request.caller !== "jarvis") return reply.code(403).send(photoForJarvis);
    if (!checkIdPattern.test(request.params.id)) return reply.code(404).send(noSuchCheck);
    const body = request.body;
    const keys = isObject(body) ? Object.keys(body).join(",") : "";
    if (!isObject(body) || (keys !== "answer" && keys !== "failed")) return reply.code(400).send(answerShape);
    if (keys === "failed" && !(jarvisFailures as readonly unknown[]).includes(body.failed)) return reply.code(400).send(answerShape);
    const began = now();
    const changed = keys === "failed" ? desk.fail(request.params.id, body.failed as Failure, began) : desk.answer(request.params.id, body.answer, began);
    if (changed === "unknown") return reply.code(404).send(noSuchCheck);
    if (changed === "wrong state") return reply.code(409).send(checkNotOpen);
    const findings = changed === "done" && keys === "answer" && isObject(body.answer) && Array.isArray(body.answer.findings) ? body.answer.findings.length : 0;
    app.log.info({ photoCheck: { id: request.params.id, ended: keys === "failed" ? "failed" : changed === "bad answer" ? "bad answer" : "answered", findings } }, "Jarvis answered a photo of the board");
    return reply.send({ done: true, kept: changed === "done" && keys === "answer" });
  });

  app.get<{ Params: { id: string } }>("/photo-check/:id", quiet, async (request, reply) => {
    if (!on) return reply.code(404).send(photoOff);
    if (request.caller !== "login") return reply.code(403).send(photoReaders);
    dropped();
    const view = checkIdPattern.test(request.params.id) ? desk.view(request.params.id, now()) : null;
    if (view === null) return reply.code(404).send(noSuchCheck);
    return reply.send(view);
  });
}
