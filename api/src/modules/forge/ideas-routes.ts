import type { FastifyPluginAsync } from "fastify";
import { withAside } from "../../aside.js";
import { cleanJpeg, mostPhotoBytes } from "../notebook/jpeg.js";
import { fromOwnPage } from "../settings/flip.js";
import { ideasWaitMs, jarvisFailures, mostNodes, mostRequest, mostThing, nodeIdPattern, takesEach, workIdPattern, type IdeasDesk, type IdeasFailure } from "./ideas.js";
import { limits, readWords } from "./model.js";
import { forgeFileBad, designIdPattern, type ForgeStore } from "./store.js";

export const ideasNextWaitMs = 20_000;
export const ideasSweepMs = 15_000;
export const ideasAskLimit = 4 * 1024;
export const ideasAnswerLimit = takesEach * limits.jsonBytes + 16 * 1024;
export const ideasOff = { error: "Ideas from Claude in the Design studio are switched off: set FORGE_IDEAS to on in api/.env" };
export const ideasFromPhone = { error: "Only the studio's own page on your phone, logged in, asks Claude for a design: each ask is your yes, and costs Claude usage" };
export const ideasGuest = { error: "The hub's in guest mode, so nothing is asked of Claude until that's off" };
export const ideasLocked = { error: "The hub is locked down, so nothing is asked of Claude until that's lifted" };
export const ideasBusy = { error: "Claude is already working on one: wait for it first" };
export const ideasDayFull = (most: number) => ({ error: `At most ${most} asks a day go to Claude from the Design studio, and today's are used up` });
export const takesShape = { error: `Send { request, from }: request up to ${mostRequest} plain characters, from a take's id to grow from or null to start again` };
export const changeShape = { error: `Send { id, rev, request }: a saved design, the rev you have, and what to change in up to ${mostRequest} plain characters` };
export const thingShape = { error: `Send { request }: the thing's name, up to ${mostThing} plain characters` };
export const photoOff = { error: "Building a model from a photo is switched off: set FORGE_PHOTO to on in api/.env" };
export const photoFromPhone = { error: "A photo is only sent from the studio's own page on your phone, by your tap on Send: that tap is your yes to sending this one photo to Claude" };
export const notAPhoto = { error: "Send one JPEG photo, image/jpeg, up to 2 MB and 4096 pixels a side" };
export const noSuchTake = { error: "There's no take with that id in the tree" };
export const treeFull = { error: `The tree holds ${mostNodes} takes and it's full: start a new idea` };
export const noDesignToChange = { error: "There's no saved design with that id to change" };
export const designMovedOn = { error: "That design has changed since: let it save, then ask again" };
export const ideasForJarvis = { error: "Only Jarvis, with his own token, takes a design request and answers it: it's his Claude key that asks" };
export const noSuchWork = { error: "There's no such request waiting" };
export const workNotOpen = { error: "That request isn't waiting for an answer" };
export const answerShape = { error: "Send { answer } or { failed } as one of the fixed words" };

export type IdeasOptions = { desk: IdeasDesk; store: ForgeStore; on: boolean; photoOn?: boolean; origins: readonly string[]; guest?: () => boolean; locked?: () => boolean; now?: () => number; waitMs?: number };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asked(value: unknown, most: number, empty: boolean): string | null {
  const text = readWords(value, most);
  return text === null || (!empty && text === "") ? null : text;
}

export const ideasRoutes: FastifyPluginAsync<IdeasOptions> = async (app, options) => {
  const { desk, store, on } = options;
  const photoOn = on && options.photoOn === true;
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? ideasNextWaitMs;
  const closing = new AbortController();
  const quiet = { logLevel: "warn" as const };
  if (on) {
    const sweeping = setInterval(() => desk.sweep(now()), ideasSweepMs);
    sweeping.unref();
    app.addHook("onClose", async () => {
      clearInterval(sweeping);
      closing.abort();
    });
  }
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  const shut = (): typeof ideasGuest | typeof ideasLocked | null => (options.guest?.() === true ? ideasGuest : options.locked?.() === true ? ideasLocked : null);
  const refusal = (refused: "busy" | "day" | "no such take" | "tree full", most: number): { code: number; body: { error: string } } =>
    refused === "busy" ? { code: 409, body: ideasBusy } : refused === "day" ? { code: 429, body: ideasDayFull(most) } : refused === "no such take" ? { code: 404, body: noSuchTake } : { code: 409, body: treeFull };

  app.get("/", quiet, async (request, reply) => {
    if (!on) return reply.code(404).send(ideasOff);
    if (request.caller !== "login") return reply.code(403).send(ideasFromPhone);
    return reply.send({ ...(await desk.view(now())), photo: photoOn, ...withAside(await desk.aside()) });
  });

  app.get("/tree", async (request, reply) => {
    if (!on) return reply.code(404).send(ideasOff);
    if (request.caller !== "login") return reply.code(403).send(ideasFromPhone);
    const tree = await desk.tree();
    return reply.send({ tree: tree === null ? null : { request: tree.request, nodes: tree.nodes } });
  });

  app.delete("/tree", { bodyLimit: 1024 }, async (request, reply) => {
    if (!on) return reply.code(404).send(ideasOff);
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(ideasFromPhone);
    await desk.clear();
    return reply.send({ tree: null });
  });

  app.delete<{ Params: { id: string } }>("/done/:id", { bodyLimit: 1024 }, async (request, reply) => {
    if (!on) return reply.code(404).send(ideasOff);
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(ideasFromPhone);
    return reply.send({ landed: workIdPattern.test(request.params.id) && desk.landed(request.params.id) });
  });

  app.post("/takes", { bodyLimit: ideasAskLimit }, async (request, reply) => {
    if (!on) return reply.code(404).send(ideasOff);
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(ideasFromPhone);
    const closed = shut();
    if (closed !== null) return reply.code(409).send(closed);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).sort().join(",") !== "from,request") return reply.code(400).send(takesShape);
    const from = body.from === null ? null : typeof body.from === "string" && nodeIdPattern.test(body.from) ? body.from : undefined;
    const words = asked(body.request, mostRequest, from !== null);
    if (from === undefined || words === null) return reply.code(400).send(takesShape);
    await desk.tree();
    const view = await desk.view(now());
    const added = desk.ask({ kind: "takes", request: words, from }, now());
    if ("refused" in added) {
      const no = refusal(added.refused, view.most);
      return reply.code(no.code).send(no.body);
    }
    app.log.info({ forgeIdeas: { work: added.work, kind: "takes", grown: from !== null, today: view.today + 1 } }, "a design request is waiting for Jarvis");
    return reply.code(202).send({ work: added.work, waitSeconds: ideasWaitMs / 1000 });
  });

  app.post("/change", { bodyLimit: ideasAskLimit }, async (request, reply) => {
    if (!on) return reply.code(404).send(ideasOff);
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(ideasFromPhone);
    const closed = shut();
    if (closed !== null) return reply.code(409).send(closed);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).sort().join(",") !== "id,request,rev") return reply.code(400).send(changeShape);
    const words = asked(body.request, mostRequest, false);
    if (typeof body.id !== "string" || !designIdPattern.test(body.id) || !Number.isInteger(body.rev) || (body.rev as number) < 1 || words === null) return reply.code(400).send(changeShape);
    const saved = await store.get(body.id).catch(() => null);
    if (saved === null) return (await store.damaged()) ? reply.code(409).send(forgeFileBad) : reply.code(404).send(noDesignToChange);
    if (saved.rev !== body.rev) return reply.code(409).send(designMovedOn);
    const view = await desk.view(now());
    const added = desk.ask({ kind: "change", request: words, id: saved.id, rev: saved.rev, design: saved.design }, now());
    if ("refused" in added) {
      const no = refusal(added.refused, view.most);
      return reply.code(no.code).send(no.body);
    }
    app.log.info({ forgeIdeas: { work: added.work, kind: "change", parts: saved.design.parts.length, today: view.today + 1 } }, "a design request is waiting for Jarvis");
    return reply.code(202).send({ work: added.work, waitSeconds: ideasWaitMs / 1000 });
  });

  app.post("/thing", { bodyLimit: ideasAskLimit }, async (request, reply) => {
    if (!on) return reply.code(404).send(ideasOff);
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(ideasFromPhone);
    const closed = shut();
    if (closed !== null) return reply.code(409).send(closed);
    const body = request.body;
    const words = isObject(body) && Object.keys(body).join(",") === "request" ? asked(body.request, mostThing, false) : null;
    if (words === null) return reply.code(400).send(thingShape);
    const view = await desk.view(now());
    const added = desk.ask({ kind: "thing", request: words }, now());
    if ("refused" in added) {
      const no = refusal(added.refused, view.most);
      return reply.code(no.code).send(no.body);
    }
    app.log.info({ forgeIdeas: { work: added.work, kind: "thing", today: view.today + 1 } }, "a design request is waiting for Jarvis");
    return reply.code(202).send({ work: added.work, waitSeconds: ideasWaitMs / 1000 });
  });

  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: mostPhotoBytes }, (_request, body, done) => done(null, body));

  app.post("/photo", { bodyLimit: mostPhotoBytes }, async (request, reply) => {
    if (!photoOn) return reply.code(404).send(on ? photoOff : ideasOff);
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(photoFromPhone);
    const closed = shut();
    if (closed !== null) return reply.code(409).send(closed);
    if (request.headers["photo-yes"] !== "this-photo") return reply.code(403).send(photoFromPhone);
    if (!Buffer.isBuffer(request.body)) return reply.code(415).send(notAPhoto);
    const clean = cleanJpeg(request.body);
    if (clean === null) return reply.code(415).send(notAPhoto);
    const view = await desk.view(now());
    const added = desk.ask({ kind: "photo", photo: { bytes: clean.bytes, width: clean.width, height: clean.height } }, now());
    if ("refused" in added) {
      const no = refusal(added.refused, view.most);
      return reply.code(no.code).send(no.body);
    }
    app.log.info({ forgeIdeas: { work: added.work, kind: "photo", bytes: clean.bytes.length, dropped: clean.dropped, width: clean.width, height: clean.height, today: view.today + 1 } }, "a photo of a thing is waiting for Jarvis");
    return reply.code(202).send({ work: added.work, waitSeconds: ideasWaitMs / 1000 });
  });

  app.get("/next", quiet, async (request, reply) => {
    if (!on) return reply.code(404).send(ideasOff);
    if (request.caller !== "jarvis") return reply.code(403).send(ideasForJarvis);
    desk.polled(now());
    const closed = options.guest?.() === true ? "guest" : options.locked?.() === true ? "locked" : null;
    if (closed !== null) {
      if (desk.drop(closed, now())) app.log.info({ forgeIdeas: { dropped: closed } }, "a design request was dropped unsent");
      return reply.code(204).send();
    }
    await desk.tree();
    let taken = desk.take(now());
    if (taken === null) {
      const gone = new AbortController();
      reply.raw.once("close", () => gone.abort());
      await desk.waitForWork(waitMs, AbortSignal.any([gone.signal, closing.signal]));
      if (gone.signal.aborted || closing.signal.aborted) return reply.code(204).send();
      if (options.guest?.() === true || options.locked?.() === true) return reply.code(204).send();
      taken = desk.take(now());
    }
    if (taken === null) return reply.code(204).send();
    app.log.info({ forgeIdeas: { work: taken.id, kind: taken.kind, photoBytes: taken.photo?.bytes.length ?? 0 } }, "Jarvis took a design request");
    return reply.send({ work: taken.id, kind: taken.kind, request: taken.request, nudge: taken.nudge, design: taken.design, photo: taken.photo === null ? null : { jpeg: taken.photo.bytes.toString("base64"), width: taken.photo.width, height: taken.photo.height } });
  });

  app.post<{ Params: { id: string } }>("/:id/answer", { bodyLimit: ideasAnswerLimit }, async (request, reply) => {
    if (!on) return reply.code(404).send(ideasOff);
    if (request.caller !== "jarvis") return reply.code(403).send(ideasForJarvis);
    if (!workIdPattern.test(request.params.id)) return reply.code(404).send(noSuchWork);
    const body = request.body;
    const keys = isObject(body) ? Object.keys(body).join(",") : "";
    if (!isObject(body) || (keys !== "answer" && keys !== "failed")) return reply.code(400).send(answerShape);
    if (keys === "failed") {
      if (!(jarvisFailures as readonly unknown[]).includes(body.failed)) return reply.code(400).send(answerShape);
      const changed = desk.fail(request.params.id, body.failed as IdeasFailure, now());
      if (changed === "unknown") return reply.code(404).send(noSuchWork);
      if (changed === "wrong state") return reply.code(409).send(workNotOpen);
      app.log.info({ forgeIdeas: { work: request.params.id, ended: "failed", why: body.failed } }, "Jarvis answered a design request");
      return reply.send({ done: true, kept: false });
    }
    const answered = await desk.answer(request.params.id, body.answer, now());
    if (answered.changed === "unknown") return reply.code(404).send(noSuchWork);
    if (answered.changed === "wrong state") return reply.code(409).send(workNotOpen);
    app.log.info({ forgeIdeas: { work: request.params.id, ended: answered.changed === "done" ? "answered" : "bad answer", kind: answered.changed === "done" ? answered.result.kind : null } }, "Jarvis answered a design request");
    return reply.send({ done: true, kept: answered.changed === "done", ...(answered.changed === "bad answer" ? { why: answered.why } : {}) });
  });
};
