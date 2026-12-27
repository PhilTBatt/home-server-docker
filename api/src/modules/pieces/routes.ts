import type { FastifyPluginAsync } from "fastify";
import type { GuideDesk } from "../guides/open.js";
import { byOf } from "../guides/routes.js";
import type { Walk } from "../guides/walk.js";
import { libraryIdPattern, type ModelLibrary } from "../modellibrary/library.js";
import type { ModelViews } from "../modellibrary/view.js";
import { cleanJpeg, mostPhotoBytes } from "../notebook/jpeg.js";
import { fromOwnPage } from "../settings/flip.js";
import { noSuchModel, onePieceSays, type Builds, type Built } from "./builds.js";
import type { ApartCache } from "./cache.js";
import type { LookCount } from "../benchcam/looks.js";
import { stepsJarvisFailures, stepsWaitMs, stepsWorkIdPattern, type StepsDesk, type StepsFailure } from "./desk.js";
import { howWords, namesOf, pieceLook, platesOf, stopName } from "./guide.js";
import { pieceWords } from "./pieces.js";
import { mostSteps, namesKept, notInAnyStep, readNames, readSteps } from "./steps.js";
import type { StepsStore } from "./store.js";

export const stepsNextWaitMs = 20_000;
export const stepsSweepMs = 15_000;
export const makersWordsMost = 6000;
export const stepsBodyLimit = 128 * 1024;
export const writeBodyLimit = Math.ceil(mostPhotoBytes / 3) * 4 + 32 * 1024;

export const piecesCallers = { error: "How a model goes together is read and changed from the phone or with the hub's token; Jarvis may only start it and write the steps, and the wall gets it on the workbench page" };
export const piecesGuest = { error: "The hub's in guest mode, so your models stay hidden until that's off" };
export const piecesLocked = { error: "The hub's locked down, so no model is taken apart or built until that's undone" };
export const piecesOff = { error: "Claude writing the steps is switched off. It goes with the photo check: set CIRCUITS_PHOTO_CHECK to on in api/.env. You can still write them yourself" };
export const piecesFromPhone = { error: "Asking Claude for the steps is only done from the hub's own page on your phone, by your tap: it's your yes to sending the pictures" };
export const piecesForJarvis = { error: "Only Jarvis, with his own token, takes a model's pieces and answers with its steps: it's his Claude key that writes them" };
export const writeShape = { error: `Send { picture, words }: one JPEG of the pieces as base64, 2 MB at most, and the maker's own instructions (${makersWordsMost} characters at most) or null` };
export const stepsShape = { error: `Send { steps, names }: 1 to ${mostSteps} steps, each { say, done, pieces, on, where, way, holds } with the model's own piece ids, and a name for any piece you've renamed` };
export const stepsBusy = { error: "Claude is already writing steps: wait for those first" };
export const stepsDayFull = (most: number) => ({ error: `At most ${most} pictures a day go to Claude, and today's are used up. You can still write the steps yourself` });
export const noSuchWork = { error: "There's no such request for steps waiting" };
export const workNotOpen = { error: "That request for steps isn't waiting for an answer" };
export const stepsAnswerShape = { error: "Send { answer } as { names, steps, sure }, or { failed } as one of the fixed words" };
export const noStepsToRemove = { error: "That model has no steps to remove" };
export const startShape = { error: "Send { said }: the model's name as he said it, or null for the one on the wall" };
export const notFoundSay = "I can't find a model by that name in your library.";
export const severalSay = "More than one of your models matches that. Say a little more of its name.";
export const nothingShownSay = "I don't know which model you mean. Say its name, or put it on the wall first.";

const bytesHeaders = { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, no-cache", "content-disposition": "attachment" };

export type PiecesRouteOptions = {
  on: boolean;
  origins: readonly string[];
  builds: Builds;
  cache: ApartCache;
  store: StepsStore;
  desk: StepsDesk;
  looks: LookCount;
  library: ModelLibrary;
  views: ModelViews;
  walk: () => Walk;
  guides: Pick<GuideDesk, "open">;
  guest: () => boolean;
  locked: () => boolean;
  openWall?: (caller: string) => string;
  now?: () => number;
  waitMs?: number;
};

function only(body: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const given = Object.keys(body);
  return given.length === keys.length && given.every((key) => keys.includes(key)) ? (body as Record<string, unknown>) : null;
}

const tidy = (words: string): string => words.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function modelNamed<T extends { title: string }>(models: readonly T[], said: string): T | "none" | "several" {
  const wanted = tidy(said).replace(/^(?:the|my|a|an) /, "");
  if (wanted === "") return "none";
  const exact = models.filter((model) => tidy(model.title) === wanted);
  if (exact.length > 0) return exact[0];
  const holding = models.filter((model) => ` ${tidy(model.title)} `.includes(` ${wanted} `));
  return holding.length === 1 ? holding[0] : holding.length === 0 ? "none" : "several";
}

export const piecesRoutes: FastifyPluginAsync<PiecesRouteOptions> = async (app, options) => {
  const { builds, cache, store, desk, looks, library, views } = options;
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? stepsNextWaitMs;
  const closing = new AbortController();
  const quiet = { logLevel: "warn" as const };
  const base = app.prefix;
  const forJarvis = new Set([`GET ${base}/next`, `POST ${base}/work/:work/answer`]);

  if (options.on) {
    const sweeping = setInterval(() => desk.sweep(now()), stepsSweepMs);
    sweeping.unref();
    app.addHook("onClose", async () => {
      clearInterval(sweeping);
      closing.abort();
    });
  }

  app.addHook("onSend", async (_request, reply) => {
    if (!reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
  });

  app.addHook("onRequest", async (request, reply) => {
    const key = `${request.method === "HEAD" ? "GET" : request.method} ${request.routeOptions.url ?? ""}`;
    if (forJarvis.has(key)) return request.caller === "jarvis" ? undefined : reply.code(403).send(piecesForJarvis);
    const allowed = request.caller === "login" || request.caller === "hub" || (request.caller === "jarvis" && key === `POST ${base}/start`);
    if (!allowed) return reply.code(403).send(piecesCallers);
    if (options.locked()) return reply.code(423).send(piecesLocked);
    if (options.guest()) return reply.code(409).send(piecesGuest);
  });

  function shown(built: Built): Record<string, unknown> {
    const { model, apart, kept } = built;
    const names = namesOf(apart, kept);
    const ids = apart.pieces.map((piece) => piece.id);
    const at = now();
    const open = options.walk().open();
    return {
      id: model.id,
      title: model.title,
      places: apart.places,
      joined: apart.joined,
      tooMany: apart.tooMany,
      pieces: apart.pieces.map((piece) => ({ id: piece.id, name: names[piece.id], size: piece.size, look: pieceLook(piece, platesOf(apart)) })),
      steps: kept === null ? null : kept.steps.map((step) => ({ ...step, how: howWords(step, names) })),
      by: kept?.by ?? null,
      edited: kept?.edited ?? false,
      sure: kept?.sure ?? null,
      left: kept === null ? [] : notInAnyStep(kept.steps, ids),
      open: open !== null && builds.now() === model.id ? open.step : null,
      claude: { on: options.on, ...desk.view(model.id, at), today: looks.today(at), most: looks.most },
    };
  }

  app.get("/next", quiet, async (request, reply) => {
    if (!options.on) return reply.code(404).send(piecesOff);
    const dropped = () => {
      const why = options.locked() ? "locked" : options.guest() ? "guest" : null;
      if (why !== null) desk.drop(why, now());
      return why !== null;
    };
    if (dropped()) return reply.code(204).send();
    let taken = desk.take(now());
    if (taken === null) {
      const gone = new AbortController();
      reply.raw.once("close", () => gone.abort());
      await desk.waitForWork(waitMs, AbortSignal.any([gone.signal, closing.signal]));
      if (gone.signal.aborted || closing.signal.aborted || dropped()) return reply.code(204).send();
      taken = desk.take(now());
    }
    if (taken === null) return reply.code(204).send();
    app.log.info({ pieces: { event: "taken", work: taken.work, pieces: taken.pieces.length, bytes: taken.picture.length } }, "Jarvis took a model's pieces");
    return reply.send({ work: taken.work, title: taken.title, places: taken.places, pieces: taken.pieces, words: taken.words, picture: taken.picture.toString("base64") });
  });

  app.post<{ Params: { work: string } }>("/work/:work/answer", { bodyLimit: stepsBodyLimit }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(piecesOff);
    if (!stepsWorkIdPattern.test(request.params.work)) return reply.code(404).send(noSuchWork);
    const failed = only(request.body, ["failed"]);
    const given = only(request.body, ["answer"]);
    if (failed === null && given === null) return reply.code(400).send(stepsAnswerShape);
    if (failed !== null) {
      if (!(stepsJarvisFailures as readonly unknown[]).includes(failed.failed)) return reply.code(400).send(stepsAnswerShape);
      const changed = desk.fail(request.params.work, failed.failed as StepsFailure, now());
      if (changed === "unknown") return reply.code(404).send(noSuchWork);
      return changed === "wrong state" ? reply.code(409).send(workNotOpen) : { done: true, kept: false };
    }
    if (options.locked() || options.guest()) {
      desk.drop(options.locked() ? "locked" : "guest", now());
      return { done: true, kept: false };
    }
    const answered = desk.answer(request.params.work, given?.answer, now());
    if (answered.changed === "unknown") return reply.code(404).send(noSuchWork);
    if (answered.changed === "wrong state") return reply.code(409).send(workNotOpen);
    const kept = answered.changed === "done" && (await library.get(answered.model)) !== null;
    if (answered.changed === "done" && kept) {
      await store.put(answered.model, { by: "claude", edited: false, sure: answered.written.sure, names: namesKept(answered.written.names), steps: answered.written.steps });
      await builds.changed(answered.model);
    }
    app.log.info({ pieces: { event: answered.changed, work: request.params.work, steps: answered.changed === "done" ? answered.written.steps.length : 0 } }, "Jarvis answered with a model's steps");
    return { done: true, kept };
  });

  app.post("/start", { bodyLimit: 1024 }, async (request, reply) => {
    const body = only(request.body, ["said"]);
    if (body === null || !(body.said === null || typeof body.said === "string")) return reply.code(400).send(startShape);
    const said = body.said === null ? null : pieceWords(body.said, 80);
    const models = await library.list().catch(() => []);
    const wall = views.view().id;
    const found = said === null ? (models.find((model) => model.id === (wall ?? builds.now())) ?? null) : modelNamed(models, said);
    if (found === null) return reply.code(404).send({ error: nothingShownSay, say: nothingShownSay });
    if (typeof found === "string") return reply.code(404).send({ error: found === "none" ? notFoundSay : severalSay, say: found === "none" ? notFoundSay : severalSay });
    const opened = await options.guides.open({ model: found.id }, byOf(request.caller));
    if ("error" in opened) return reply.code(opened.code).send({ error: opened.error, say: `${opened.error}.`, model: found.id, ...(opened.why === undefined ? {} : { why: opened.why }) });
    options.openWall?.(request.caller);
    return reply.code(201).send({ open: opened.moved.view, say: opened.moved.say, model: found.id });
  });

  app.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const built = await builds.read(request.params.id);
    return "error" in built ? reply.code(built.code).send({ error: built.error }) : shown(built);
  });

  app.get<{ Params: { id: string } }>("/:id/scene", quiet, async (request, reply) => {
    const built = await builds.read(request.params.id);
    if ("error" in built) return reply.code(built.code).send({ error: built.error });
    const names = namesOf(built.apart, built.kept);
    return {
      places: built.apart.places,
      pieces: built.apart.pieces.map((piece) => ({ id: piece.id, name: names[piece.id], min: piece.min, max: piece.max, size: piece.size, yaw: piece.yaw, middle: piece.middle })),
      steps: (built.kept?.steps ?? []).map((step) => ({ pieces: step.pieces, on: step.on, where: step.where, way: step.way, stop: stopName(step, names) })),
    };
  });

  app.get<{ Params: { id: string } }>("/:id/mesh", quiet, async (request, reply) => {
    const model = libraryIdPattern.test(request.params.id) ? await library.get(request.params.id) : null;
    if (model === null) return reply.code(404).send({ error: noSuchModel });
    const mesh = await cache.mesh(model);
    return "says" in mesh ? reply.code(422).send({ error: mesh.says }) : reply.headers({ ...bytesHeaders, "content-length": mesh.bytes }).type("application/octet-stream").send(mesh.stream);
  });

  app.post<{ Params: { id: string } }>("/:id/write", { bodyLimit: writeBodyLimit }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(piecesOff);
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(piecesFromPhone);
    const body = only(request.body, ["picture", "words"]);
    if (body === null || typeof body.picture !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.picture) || !(body.words === null || typeof body.words === "string")) return reply.code(400).send(writeShape);
    const words = body.words === null ? null : pieceWords(body.words.slice(0, makersWordsMost), makersWordsMost);
    const picture = cleanJpeg(Buffer.from(body.picture, "base64"));
    if (picture === null) return reply.code(400).send(writeShape);
    const built = await builds.read(request.params.id);
    if ("error" in built) return reply.code(built.code).send({ error: built.error });
    if (built.apart.pieces.length < 2) return reply.code(409).send({ error: onePieceSays });
    const at = now();
    if (desk.busy(at)) return reply.code(409).send(stepsBusy);
    if (!looks.spend(at)) return reply.code(429).send(stepsDayFull(looks.most));
    const names = namesOf(built.apart, built.kept);
    const work = desk.ask({ model: built.model.id, title: built.model.title, places: built.apart.places, pieces: built.apart.pieces.map((piece) => ({ id: piece.id, name: names[piece.id], size: piece.size, plate: piece.plate })), words, picture: picture.bytes }, at);
    if (work === null) return reply.code(409).send(stepsBusy);
    app.log.info({ pieces: { event: "asked", work, pieces: built.apart.pieces.length, words: words !== null, bytes: picture.bytes.length, today: looks.today(at) } }, "a model's pieces are waiting for Jarvis");
    return reply.code(202).send({ work, waitSeconds: stepsWaitMs / 1000 });
  });

  app.put<{ Params: { id: string } }>("/:id/steps", { bodyLimit: stepsBodyLimit }, async (request, reply) => {
    const body = only(request.body, ["steps", "names"]);
    if (body === null) return reply.code(400).send(stepsShape);
    const built = await builds.read(request.params.id);
    if ("error" in built) return reply.code(built.code).send({ error: built.error });
    if (built.apart.pieces.length < 2) return reply.code(409).send({ error: onePieceSays });
    const ids = built.apart.pieces.map((piece) => piece.id);
    const steps = readSteps(body.steps, ids);
    const names = readNames(body.names, ids);
    if (steps === null || names === null) return reply.code(400).send(stepsShape);
    const kept = await store.put(built.model.id, { by: built.kept?.by ?? "hand", edited: built.kept?.by === "claude", sure: built.kept?.sure ?? null, names: namesKept(names), steps });
    await builds.changed(built.model.id);
    app.log.info({ pieces: { event: "changed", id: built.model.id, steps: steps.length } }, "a model's steps were changed by hand");
    return shown({ ...built, kept });
  });

  app.delete<{ Params: { id: string } }>("/:id/steps", async (request, reply) => {
    if (!libraryIdPattern.test(request.params.id)) return reply.code(404).send({ error: noSuchModel });
    if (!(await store.remove(request.params.id))) return reply.code(404).send(noStepsToRemove);
    await builds.changed(request.params.id);
    return { removed: true };
  });
};

