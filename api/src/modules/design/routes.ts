import type { FastifyPluginAsync } from "fastify";
import { libraryIdPattern, LibraryRefused, type LibraryModel, type ModelLibrary } from "../modellibrary/library.js";
import { shownModel } from "../modellibrary/routes.js";
import type { ModelViews } from "../modellibrary/view.js";
import { createDesignDesk, designWaitMs, jarvisFailures, workIdPattern, type DesignDesk, type DesignFailure, type OpenDesign, type RemixCredit } from "./desk.js";
import { mayPublish, remixRules } from "./licence.js";
import { createRenderer, type Renderer } from "./render.js";
import { designWords, mostDesignTitle, mostRequest, mostScadBytes, paramsFromScad, readDesign, valuesOf } from "./scad.js";
import type { DesignStore } from "./store.js";

export const designNextWaitMs = 20_000;
export const designSweepMs = 15_000;
export const designBodyLimit = 96 * 1024;
export const runningKeptMs = 15_000;
export const voiceChangeMs = 10 * 60_000;

export const designOff = { error: "Designing models with Claude is switched off: set MODEL_DESIGN to on in api/.env" };
export const designCallers = { error: "A design is asked for and changed from the phone, by Jarvis's voice or with the hub's token; the wall has no part in it" };
export const designOwners = { error: "Only the phone or the hub's token saves, opens, slides or downloads a design" };
export const designForJarvis = { error: "Only Jarvis, with his own token, takes a design request and answers it: it's his Claude key that writes it" };
export const designForClaudeCode = { error: "OpenSCAD source is taken only with the hub's token, from Claude Code" };
export const designGuest = { error: "The hub's in guest mode, so nothing is designed or shown until that's off" };
export const designLocked = { error: "The hub is locked down, so nothing is designed and nothing goes to Claude" };
export const designAskShape = { error: `Send { request } in 3 to ${mostRequest} characters saying what to make, and { from } with a library model's id to make something to go with that model` };
export const designChangeShape = { error: `Send { request } in 3 to ${mostRequest} characters saying what to change` };
export const designBusy = { error: "A design is already being written: wait for it first" };
export const designNothingOpen = { error: "No design is open, so there's nothing to change" };
export const designNotMade = { error: "The open design has no model yet" };
export const designStillMaking = { error: "The model is still being made with the new sizes, so save it in a moment" };
export const designNoModel = { error: "The library has no model with that id" };
export const designNotKept = { error: "That model wasn't designed here, so there's no design to open: ask Claude to change it instead" };
export const designValuesShape = { error: "Send { values } with a number inside its range for one or more of the design's named sizes" };
export const designStarterShape = { error: `Send { title, scad }: a name and one self-contained OpenSCAD file of at most ${mostScadBytes / 1024} KB with its sizes set at the top` };
export const noSuchWork = { error: "There's no such design request waiting" };
export const workNotOpen = { error: "That design request isn't waiting for an answer" };
export const designAnswerShape = { error: "Send { answer } as { title, scad, params }, or { failed } as one of the fixed words" };

export function designDayFull(most: number): { error: string } {
  return { error: `At most ${most} designs a day are asked of Claude, and today's are used up. Sliders and saved designs still work` };
}

export type DesignRouteOptions = { on: boolean; most?: number; library: ModelLibrary; views: ModelViews; store: DesignStore; desk?: DesignDesk; renderer?: Renderer; guest?: () => boolean; locked?: () => boolean; pageOpen?: () => boolean; now?: () => number; waitMs?: number };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function only(body: unknown, keys: readonly string[]): Record<string, unknown> | null {
  return isObject(body) && Object.keys(body).every((key) => keys.includes(key)) ? body : null;
}

export function creditOf(model: LibraryModel): RemixCredit {
  return { id: model.id, title: model.title, author: model.author, licence: model.licence, source: model.source };
}

export function remixTitle(title: string, credit: RemixCredit | null): string {
  if (credit === null) return title;
  return designWords(`${title}, a remix of ${credit.title}`, 80) ?? title;
}

export function fileNameOf(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${slug === "" ? "design" : slug}.stl`;
}

export function shownDesign(open: OpenDesign): Record<string, unknown> {
  const rules = remixRules(open.remix?.licence ?? null);
  const publish = mayPublish(rules);
  return { title: open.design.title, request: open.request, params: open.design.params, rev: open.rev, ready: open.stl !== null, rendering: open.rendering, error: open.error, saved: open.saved, unsaved: open.saved === null || open.changed, triangles: open.triangles, bytes: open.stl?.length ?? 0, file: fileNameOf(open.design.title), remix: open.remix, chips: rules.chips, share: publish.allowed, shareWhy: publish.allowed ? null : publish.why };
}

export const designRoutes: FastifyPluginAsync<DesignRouteOptions> = async (app, options) => {
  const { library, views, store } = options;
  const on = options.on === true;
  const guest = () => options.guest?.() === true;
  const locked = () => options.locked?.() === true;
  const desk = options.desk ?? createDesignDesk({ most: options.most });
  const renderer = options.renderer ?? createRenderer();
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? designNextWaitMs;
  const closing = new AbortController();
  const quiet = { logLevel: "warn" as const };
  const small = { bodyLimit: 2048 };
  let running: { at: number; is: boolean } | null = null;
  let touched = Number.NEGATIVE_INFINITY;

  if (on) {
    const sweeping = setInterval(() => desk.sweep(now()), designSweepMs);
    sweeping.unref();
    app.addHook("onClose", async () => {
      clearInterval(sweeping);
      closing.abort();
    });
  }
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  const state = `GET ${app.prefix}`;
  const forJarvis = new Set([`GET ${app.prefix}/next`, `POST ${app.prefix}/:id/answer`]);
  const byVoice = new Set([state, `GET ${app.prefix}/source`, `POST ${app.prefix}/ask`, `POST ${app.prefix}/change`]);

  app.addHook("preHandler", async (request, reply) => {
    if (!on) return reply.code(404).send(designOff);
    const key = `${request.method === "HEAD" ? "GET" : request.method} ${(request.routeOptions.url ?? "").replace(/(.)\/$/, "$1")}`;
    if (forJarvis.has(key)) return request.caller === "jarvis" ? undefined : reply.code(403).send(designForJarvis);
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(designCallers);
    if (request.caller === "jarvis" && !byVoice.has(key)) return reply.code(403).send(designOwners);
    if (locked()) return reply.code(423).send(designLocked);
    if (guest() && key !== state) return reply.code(409).send(designGuest);
  });

  async function isRunning(): Promise<boolean> {
    const at = now();
    if (running !== null && at - running.at < runningKeptMs && at >= running.at) return running.is;
    running = { at, is: await renderer.running() };
    return running.is;
  }

  let making: AbortController | null = null;

  async function make(): Promise<OpenDesign | null> {
    const open = desk.current();
    if (open === null) return null;
    touched = now();
    making?.abort();
    const mine = new AbortController();
    making = mine;
    desk.rendering(open.rev);
    const made = await renderer.render(open.design.scad, valuesOf(open.design), AbortSignal.any([closing.signal, mine.signal]));
    if (making === mine) making = null;
    if (mine.signal.aborted) return desk.current();
    if ("failed" in made && made.failed === "not running") running = { at: now(), is: false };
    if ("stl" in made) running = { at: now(), is: true };
    desk.rendered(open.rev, made);
    app.log.info({ modelDesign: { event: "rendered", rev: open.rev, made: "stl" in made ? "model" : made.failed, bytes: "stl" in made ? made.stl.length : 0, triangles: "stl" in made ? made.triangles : 0, sizes: open.design.params.length } }, "the designer was asked for a model");
    return desk.current();
  }

  async function keep(open: OpenDesign): Promise<LibraryModel> {
    if (open.stl === null) throw new LibraryRefused("broken", designNotMade.error);
    const credit = open.remix;
    const model = await library.add(open.stl, fileNameOf(open.design.title), { origin: "designed", title: remixTitle(open.design.title, credit), author: credit?.author ?? null, licence: credit?.licence ?? null, source: credit?.source ?? null, ref: null, remixOf: credit?.id ?? null });
    await store.put(model.id, { design: open.design, request: open.request, remix: credit });
    if (open.saved !== null && open.saved !== model.id) {
      await library.remove(open.saved).catch(() => false);
      await store.remove(open.saved).catch(() => false);
      if (views.view().id === open.saved) views.show(model.id);
    }
    desk.saved(open.rev, model.id);
    await store.keepOnly((await library.list()).map((one) => one.id)).catch(() => 0);
    app.log.info({ modelDesign: { event: "saved", id: model.id, remix: credit !== null, replaced: open.saved !== null } }, "a design was saved to the model library");
    return model;
  }

  app.get("/", quiet, async () => {
    if (guest()) return { guest: true, running: null, jarvis: false, today: 0, most: 0, work: null, failed: null, design: null };
    const view = desk.view(now());
    return { guest: false, running: await isRunning(), jarvis: view.jarvis, today: view.today, most: view.most, work: view.work, failed: view.failed, design: view.open === null ? null : shownDesign(view.open) };
  });

  app.get("/source", async (_request, reply) => {
    const open = desk.current();
    if (open === null) return reply.code(404).send(designNothingOpen);
    return { title: open.design.title, scad: open.design.scad, params: open.design.params, request: open.request, remix: open.remix, error: open.error, ready: open.stl !== null };
  });

  app.post("/ask", small, async (request, reply) => {
    const body = only(request.body, ["request", "from"]);
    const asked = body === null ? null : designWords(body.request, mostRequest);
    if (body === null || asked === null || [...asked].length < 3 || typeof body.request !== "string" || body.request.length > mostRequest * 4) return reply.code(400).send(designAskShape);
    if (body.from !== undefined && (typeof body.from !== "string" || !libraryIdPattern.test(body.from))) return reply.code(400).send(designAskShape);
    const original = typeof body.from === "string" ? await library.get(body.from) : null;
    if (typeof body.from === "string" && original === null) return reply.code(404).send(designNoModel);
    const added = desk.ask({ kind: "new", request: asked, remix: original === null ? null : creditOf(original), show: request.caller === "jarvis" }, now());
    if ("refused" in added) return added.refused === "day" ? reply.code(429).send(designDayFull(desk.view(now()).most)) : reply.code(409).send(designBusy);
    app.log.info({ modelDesign: { event: "asked", id: added.work, kind: "new", remix: original !== null, by: request.caller, today: desk.view(now()).today } }, "a design is waiting for Jarvis");
    return reply.code(202).send({ work: added.work, waitSeconds: designWaitMs / 1000, jarvis: desk.view(now()).jarvis });
  });

  app.post("/change", small, async (request, reply) => {
    const body = only(request.body, ["request"]);
    const asked = body === null ? null : designWords(body.request, mostRequest);
    if (body === null || asked === null || [...asked].length < 3 || typeof body.request !== "string" || body.request.length > mostRequest * 4) return reply.code(400).send(designChangeShape);
    if (request.caller === "jarvis" && options.pageOpen?.() !== true && !(now() - touched < voiceChangeMs)) return reply.code(409).send(designNothingOpen);
    const added = desk.ask({ kind: "change", request: asked, show: request.caller === "jarvis" }, now());
    if ("refused" in added) return added.refused === "day" ? reply.code(429).send(designDayFull(desk.view(now()).most)) : reply.code(409).send(added.refused === "busy" ? designBusy : designNothingOpen);
    app.log.info({ modelDesign: { event: "asked", id: added.work, kind: "change", by: request.caller, today: desk.view(now()).today } }, "a change to the design is waiting for Jarvis");
    return reply.code(202).send({ work: added.work, waitSeconds: designWaitMs / 1000, jarvis: desk.view(now()).jarvis });
  });

  app.post("/scad", { bodyLimit: designBodyLimit }, async (request, reply) => {
    if (request.caller !== "hub") return reply.code(403).send(designForClaudeCode);
    const body = only(request.body, ["title", "scad", "params", "request", "from"]);
    if (body === null) return reply.code(400).send({ error: "Send { title, scad, params } and, if you like, { request } with what was asked for and { from } with the library model it goes with" });
    const read = readDesign({ title: body.title, scad: body.scad, params: body.params });
    if ("refused" in read) return reply.code(400).send({ error: `That isn't a design the hub can use: ${read.refused}` });
    if (body.from !== undefined && (typeof body.from !== "string" || !libraryIdPattern.test(body.from))) return reply.code(400).send(designAskShape);
    const original = typeof body.from === "string" ? await library.get(body.from) : null;
    if (typeof body.from === "string" && original === null) return reply.code(404).send(designNoModel);
    const before = desk.current();
    const same = before !== null && body.from === undefined && before.design.title === read.design.title;
    desk.open(read.design, { request: designWords(body.request, mostRequest) ?? (same ? before.request : read.design.title), remix: original !== null ? creditOf(original) : same ? before.remix : null, saved: same ? before.saved : null, changed: true });
    const made = await make();
    return { design: made === null ? null : shownDesign(made) };
  });

  app.post("/starter", { bodyLimit: designBodyLimit }, async (request, reply) => {
    const body = only(request.body, ["title", "scad"]);
    if (body === null || typeof body.scad !== "string") return reply.code(400).send(designStarterShape);
    const read = readDesign({ title: designWords(body.title, mostDesignTitle), scad: body.scad, params: paramsFromScad(body.scad) });
    if ("refused" in read) return reply.code(400).send({ error: `That starting design can't be used: ${read.refused}` });
    desk.open(read.design, { request: `Started from ${read.design.title}`, remix: null });
    const made = await make();
    return { design: made === null ? null : shownDesign(made) };
  });

  app.post("/params", small, async (request, reply) => {
    const body = only(request.body, ["values"]);
    if (desk.current() === null) return reply.code(409).send(designNothingOpen);
    if (body === null || desk.setValues(body.values) === null) return reply.code(400).send(designValuesShape);
    const made = await make();
    return { design: made === null ? null : shownDesign(made) };
  });

  app.post("/open", small, async (request, reply) => {
    const body = only(request.body, ["model"]);
    if (body === null || typeof body.model !== "string" || !libraryIdPattern.test(body.model)) return reply.code(400).send({ error: "Send { model }: the id of a library model that was designed here" });
    const model = await library.get(body.model);
    if (model === null) return reply.code(404).send(designNoModel);
    const kept = await store.get(model.id).catch(() => null);
    if (kept === null) return reply.code(409).send(designNotKept);
    desk.open(kept.design, { request: kept.request, remix: kept.remix, saved: model.id });
    const made = await make();
    return { design: made === null ? null : shownDesign(made) };
  });

  app.post("/save", small, async (_request, reply) => {
    const open = desk.current();
    if (open === null) return reply.code(409).send(designNothingOpen);
    if (open.stl === null) return reply.code(409).send(designNotMade);
    if (open.rendering) return reply.code(409).send(designStillMaking);
    try {
      const model = await keep(open);
      return reply.code(201).send({ model: shownModel(model), design: shownDesign(desk.current() ?? open) });
    } catch (error) {
      if (error instanceof LibraryRefused) return reply.code(error.why === "full" ? 409 : 400).send({ error: error.message });
      throw error;
    }
  });

  app.get("/stl", async (_request, reply) => {
    const open = desk.current();
    if (open === null) return reply.code(404).send(designNothingOpen);
    if (open.stl === null) return reply.code(409).send(designNotMade);
    return reply.headers({ "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "content-disposition": `attachment; filename="${fileNameOf(open.design.title)}"`, "content-length": open.stl.length }).type("application/octet-stream").send(open.stl);
  });

  app.delete("/", async () => {
    desk.close();
    return { closed: true };
  });

  app.get("/next", quiet, async (request, reply) => {
    const dropped = () => {
      const why = locked() ? "locked" : guest() ? "guest" : null;
      if (why === null) return false;
      if (desk.drop(why, now())) app.log.info({ modelDesign: { event: "dropped", why } }, "a design request was dropped unsent");
      return true;
    };
    desk.polled(now());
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
    app.log.info({ modelDesign: { event: "taken", id: taken.id, kind: taken.kind } }, "Jarvis took a design request");
    const remix = taken.remix === null ? null : { title: taken.remix.title, author: taken.remix.author, licence: taken.remix.licence };
    return reply.code(200).send({ work: taken.id, kind: taken.kind, request: taken.request, design: taken.design, remix });
  });

  app.post<{ Params: { id: string } }>("/:id/answer", { bodyLimit: designBodyLimit }, async (request, reply) => {
    if (!workIdPattern.test(request.params.id)) return reply.code(404).send(noSuchWork);
    const body = request.body;
    const keys = isObject(body) ? Object.keys(body).join(",") : "";
    if (!isObject(body) || (keys !== "answer" && keys !== "failed")) return reply.code(400).send(designAnswerShape);
    if (keys === "failed" && !(jarvisFailures as readonly unknown[]).includes(body.failed)) return reply.code(400).send(designAnswerShape);
    if (keys === "failed") {
      const changed = desk.fail(request.params.id, body.failed as DesignFailure, now());
      if (changed === "unknown") return reply.code(404).send(noSuchWork);
      if (changed === "wrong state") return reply.code(409).send(workNotOpen);
      app.log.info({ modelDesign: { event: "failed", id: request.params.id, why: String(body.failed) } }, "Jarvis couldn't get a design");
      return { done: true, kept: false, made: false, shown: null };
    }
    const answered = desk.answer(request.params.id, body.answer, now());
    if (answered.changed === "unknown") return reply.code(404).send(noSuchWork);
    if (answered.changed === "wrong state") return reply.code(409).send(workNotOpen);
    if (answered.changed === "bad answer") {
      app.log.info({ modelDesign: { event: "bad answer", id: request.params.id } }, "Jarvis's design wasn't the right shape");
      return { done: true, kept: false, made: false, shown: null };
    }
    const made = await make();
    let shown: string | null = null;
    if (answered.show && made !== null && made.stl !== null && !guest() && !locked()) {
      const model = await keep(made).catch(() => null);
      if (model !== null) {
        views.show(model.id);
        shown = model.id;
      }
    }
    return { done: true, kept: true, made: made !== null && made.stl !== null, shown };
  });
};
