import type { FastifyPluginAsync } from "fastify";
import { cleanJpeg, mostPhotoBytes } from "../notebook/jpeg.js";
import { fromOwnPage } from "../settings/flip.js";
import { boxIdPattern, boxJarvisFailures, boxWaitMs, createBoxDesk, mostBoxItems, mostBoxPhotosADay, type BoxDesk, type BoxFailure } from "./box.js";
import { createDayCount } from "./box-day.js";
import { mostCount, PartsFileBad, PartsFull, readFields, type Drawer } from "./drawer.js";
import { partsFileBad, partsFull, partsOff } from "./routes.js";

export const boxNextWaitMs = 20_000;
export const boxSweepMs = 15_000;
export const boxAnswerLimit = 16 * 1024;

export const boxOff = { error: "Having Jarvis look at a photo of old parts is switched off: set TALK_PHOTO to on in api/.env" };
export const boxFromPhone = { error: "A photo of old parts is only sent from the hub's own page on your phone, by your tap: it's your yes to sending it to Claude" };
export const boxGuest = { error: "The hub's in guest mode, so no photo goes to Claude and nothing from one is shown until that's off" };
export const boxLocked = { error: "The hub is locked down, so no photo goes to Claude" };
export const notABoxPhoto = { error: "Send one JPEG photo, image/jpeg, up to 2 MB and 4096 pixels a side" };
export const boxOneAtATime = { error: "A photo is already being looked at: wait for its answer first" };
export const boxDayIsFull = { error: `At most ${mostBoxPhotosADay} photos of old parts a day are sent to Claude, and today's are used up` };
export const boxForJarvis = { error: "Only Jarvis, with his own token, takes a photo of old parts and answers it: it's his Claude key that looks" };
export const boxReaders = { error: "Only the phone's login reads what a photo of old parts showed" };
export const boxTickFromPhone = { error: "Only your tick on the hub's own page on your phone adds what a photo showed to the parts drawer" };
export const noSuchBox = { error: "There's no such photo of old parts: its answer is forgotten after 10 minutes, or when another photo is sent" };
export const boxNotOpen = { error: "That photo isn't waiting for an answer" };
export const boxAnswerShape = { error: "Send { answer } in the fixed shape, or { failed } as one of the fixed words" };
export const boxPickShape = { error: `Send { picks }: 1 to ${mostBoxItems} different whole numbers, each the place of a thing in the answer, counting from 0` };
export const boxNotAnswered = { error: "That photo has no answer to add from" };
export const boxNoSuchItem = { error: "The answer has no thing at one of those places" };
export const boxAddedAlready = { error: "One of those is already in the drawer from this photo" };
export const boxNotSaved = { error: "The parts drawer couldn't be saved, so not everything ticked was added" };

export type BoxOptions = { drawer?: Drawer; on: boolean; origins: readonly string[]; guest?: () => boolean; locked?: () => boolean; dayFile?: string; desk?: BoxDesk; now?: () => number; waitMs?: number };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readPicks(body: unknown): number[] | null {
  if (!isObject(body) || Object.keys(body).join(",") !== "picks" || !Array.isArray(body.picks) || body.picks.length < 1 || body.picks.length > mostBoxItems) return null;
  const picks = body.picks as unknown[];
  if (!picks.every((one) => typeof one === "number" && Number.isSafeInteger(one) && one >= 0 && one < mostBoxItems) || new Set(picks).size !== picks.length) return null;
  return picks as number[];
}

export const boxRoutes: FastifyPluginAsync<BoxOptions> = async (app, options) => {
  const drawer = options.drawer;
  const on = options.on === true && drawer !== undefined;
  const off = options.drawer === undefined ? partsOff : boxOff;
  const origins = options.origins;
  const guest = () => options.guest?.() === true;
  const locked = () => options.locked?.() === true;
  const days = createDayCount({ file: options.dayFile, note: (line) => app.log.warn({ partsBox: { event: "day count" } }, line) });
  if (on) await days.load();
  const desk = options.desk ?? createBoxDesk(days);
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? boxNextWaitMs;
  const closing = new AbortController();
  const quiet = { logLevel: "warn" as const };
  let adding: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = adding.then(work, work);
    adding = next.catch(() => undefined);
    return next;
  };
  if (on) {
    const sweeping = setInterval(() => desk.sweep(now()), boxSweepMs);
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

  const dropped = () => {
    const why = locked() ? "locked" : guest() ? "guest" : null;
    if (why === null) return null;
    if (desk.drop(why, now())) app.log.info({ partsBox: { ended: why } }, why === "guest" ? "a photo of old parts was dropped: guest mode" : "a photo of old parts was dropped: lockdown");
    return why;
  };

  app.post("/", { bodyLimit: mostPhotoBytes }, async (request, reply) => {
    if (!on) return reply.code(404).send(off);
    if (request.caller !== "login" || !fromOwnPage(request.headers, origins, true)) return reply.code(403).send(boxFromPhone);
    const shut = dropped();
    if (shut !== null) return shut === "locked" ? reply.code(423).send(boxLocked) : reply.code(409).send(boxGuest);
    if (!Buffer.isBuffer(request.body)) return reply.code(415).send(notABoxPhoto);
    const clean = cleanJpeg(request.body);
    if (clean === null) return reply.code(415).send(notABoxPhoto);
    const added = desk.add({ bytes: clean.bytes, width: clean.width, height: clean.height }, now());
    if ("refused" in added) return added.refused === "busy" ? reply.code(409).send(boxOneAtATime) : reply.code(429).send(boxDayIsFull);
    app.log.info({ partsBox: { id: added.check, bytes: clean.bytes.length, dropped: clean.dropped, width: clean.width, height: clean.height, today: desk.held().today } }, "a photo of old parts is waiting for Jarvis");
    return reply.code(202).send({ check: added.check, waitSeconds: boxWaitMs / 1000 });
  });

  app.get("/next", quiet, async (request, reply) => {
    if (!on) return reply.code(404).send(off);
    if (request.caller !== "jarvis") return reply.code(403).send(boxForJarvis);
    if (dropped() !== null) return reply.code(204).send();
    let taken = desk.take(now());
    if (taken === null) {
      const gone = new AbortController();
      reply.raw.once("close", () => gone.abort());
      await desk.waitForWork(waitMs, AbortSignal.any([gone.signal, closing.signal]));
      if (gone.signal.aborted || closing.signal.aborted) return reply.code(204).send();
      if (dropped() !== null) return reply.code(204).send();
      taken = desk.take(now());
    }
    if (taken === null) return reply.code(204).send();
    await days.saved();
    app.log.info({ partsBox: { id: taken.id, bytes: taken.bytes.length } }, "Jarvis took a photo of old parts");
    return reply.code(200).send({ check: taken.id, photo: taken.bytes.toString("base64"), width: taken.width, height: taken.height });
  });

  app.post<{ Params: { id: string } }>("/:id/answer", { bodyLimit: boxAnswerLimit }, async (request, reply) => {
    if (!on) return reply.code(404).send(off);
    if (request.caller !== "jarvis") return reply.code(403).send(boxForJarvis);
    if (!boxIdPattern.test(request.params.id)) return reply.code(404).send(noSuchBox);
    const body = request.body;
    const keys = isObject(body) ? Object.keys(body).join(",") : "";
    if (!isObject(body) || (keys !== "answer" && keys !== "failed")) return reply.code(400).send(boxAnswerShape);
    if (keys === "failed" && !(boxJarvisFailures as readonly unknown[]).includes(body.failed)) return reply.code(400).send(boxAnswerShape);
    dropped();
    const began = now();
    const changed = keys === "failed" ? desk.fail(request.params.id, body.failed as BoxFailure, began) : desk.answer(request.params.id, body.answer, began);
    if (changed === "unknown") return reply.code(404).send(noSuchBox);
    if (changed === "wrong state") return reply.code(409).send(boxNotOpen);
    const items = changed === "done" && keys === "answer" && isObject(body.answer) && Array.isArray(body.answer.items) ? body.answer.items.length : 0;
    app.log.info({ partsBox: { id: request.params.id, ended: keys === "failed" ? "failed" : changed === "bad answer" ? "bad answer" : "answered", items } }, "Jarvis answered a photo of old parts");
    return reply.send({ done: true, kept: changed === "done" && keys === "answer" });
  });

  app.get<{ Params: { id: string } }>("/:id", quiet, async (request, reply) => {
    if (!on) return reply.code(404).send(off);
    if (request.caller !== "login") return reply.code(403).send(boxReaders);
    dropped();
    const view = boxIdPattern.test(request.params.id) ? desk.view(request.params.id, now()) : null;
    if (view === null) return reply.code(404).send(noSuchBox);
    return reply.send(view);
  });

  app.post<{ Params: { id: string } }>("/:id/add", { bodyLimit: 1024 }, (request, reply) => inTurn(async () => {
    if (!on || drawer === undefined) return reply.code(404).send(off);
    if (request.caller !== "login" || !fromOwnPage(request.headers, origins, true)) return reply.code(403).send(boxTickFromPhone);
    const shut = dropped();
    if (shut !== null) return shut === "locked" ? reply.code(423).send(boxLocked) : reply.code(409).send(boxGuest);
    if (!boxIdPattern.test(request.params.id)) return reply.code(404).send(noSuchBox);
    const picks = readPicks(request.body);
    if (picks === null) return reply.code(400).send(boxPickShape);
    const picked = desk.pick(request.params.id, picks, now());
    if ("refused" in picked) return picked.refused === "unknown" ? reply.code(404).send(noSuchBox) : picked.refused === "wrong state" ? reply.code(409).send(boxNotAnswered) : picked.refused === "no such item" ? reply.code(404).send(boxNoSuchItem) : reply.code(409).send(boxAddedAlready);
    let added = 0;
    for (const { at, item } of picked.items) {
      const read = readFields({ name: item.name, count: item.count }, true);
      if ("problem" in read) return reply.code(400).send({ error: read.problem, added });
      try {
        const same = (await drawer.view()).parts.find((part) => part.name.toLowerCase() === item.name.toLowerCase());
        if (same !== undefined && same.count + item.count <= mostCount) await drawer.count(same.id, item.count, new Date(now()));
        else await drawer.add(read.fields, new Date(now()));
      } catch (error) {
        if (error instanceof PartsFileBad) return reply.code(409).send({ ...partsFileBad, added });
        if (error instanceof PartsFull) return reply.code(409).send({ ...partsFull, added });
        app.log.warn({ partsBox: { step: "add" } }, "the parts drawer couldn't be saved");
        return reply.code(500).send({ ...boxNotSaved, added });
      }
      desk.ticked(request.params.id, at);
      added += 1;
    }
    app.log.info({ partsBox: { id: request.params.id, added } }, "added what a photo showed to the parts drawer, by a tick on the phone");
    return reply.code(201).send({ added, view: await drawer.view(), box: desk.view(request.params.id, now()) });
  }));
};
