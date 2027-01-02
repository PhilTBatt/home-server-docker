import type { FastifyPluginAsync } from "fastify";
import { libraryIdPattern, LibraryRefused, type LibraryModel, type ModelLibrary } from "../modellibrary/library.js";
import { shownModel } from "../modellibrary/routes.js";
import type { ModelViews } from "../modellibrary/view.js";
import { knownPart, knownParts, draftOf, type KnownPart } from "./known.js";
import { droppedSays, madeSays, partOf, questionOf, readAnswer, readChange, readMake, toAsk, type Draft } from "./known-words.js";
import type { Sized } from "../parts/sizes.js";
import { fitsPart, forThing, thingAnswered, withMeasured, withThing } from "./for-things.js";
import { createDesignDesk, designWaitMs, jarvisFailures, workIdPattern, type DesignDesk, type DesignFailure, type OpenDesign, type RemixCredit } from "./desk.js";
import { mayPublish, remixRules } from "./licence.js";
import { whichSays } from "../parts/size-routes.js";
import { createRenderer, notRunningSays, type Renderer, type RenderFailure } from "./render.js";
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
export const designSayShape = { error: `Send { request } in at most ${mostRequest} characters saying which part to make or what to change, or answering the question that was asked` };
export const designReadyShape = { error: "Send { id }: one of the parts GET /design/ready lists" };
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

export type DesignRouteOptions = { on: boolean; most?: number; library: ModelLibrary; views: ModelViews; store: DesignStore; sizes?: () => Promise<readonly Sized[]>; desk?: DesignDesk; renderer?: Renderer; guest?: () => boolean; locked?: () => boolean; pageOpen?: () => boolean; now?: () => number; waitMs?: number };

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
  const part = partOf(open.design);
  return { part: part?.id ?? null, print: part?.print ?? null, check: open.check?.lines ?? [], title: open.design.title, request: open.request, params: open.design.params, rev: open.rev, ready: open.stl !== null, rendering: open.rendering, error: open.error, saved: open.saved, unsaved: open.saved === null || open.changed, triangles: open.triangles, bytes: open.stl?.length ?? 0, file: fileNameOf(open.design.title), remix: open.remix, chips: rules.chips, share: publish.allowed, shareWhy: publish.allowed ? null : publish.why };
}

type Made = { open: OpenDesign | null; rev: number; failed: RenderFailure | null; mine: boolean };
export type SaidReply = { did: "made" | "changed"; says: string; shown: string | null } | { did: "asks" | "failed" | "dropped"; says: string } | { did: "unknown"; claude: boolean; open: boolean };

export function renderFailedSays(failed: RenderFailure, title: string): string {
  const thing = `the ${title.replace(/^\p{Lu}(?=\p{Ll})/u, (first) => first.toLowerCase())}`;
  if (failed === "not running") return `${notRunningSays}, so I couldn't make ${thing}.`;
  if (failed === "busy") return `The designer is busy with another model, so I couldn't make ${thing}. Try again in a moment.`;
  if (failed === "too slow") return `The designer took too long over ${thing}, so it was stopped.`;
  if (failed === "too big") return `The model of ${thing} came out too big to keep.`;
  return `The designer couldn't make ${thing} at those sizes.`;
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

  const sweeping = setInterval(() => desk.sweep(now()), designSweepMs);
  sweeping.unref();
  app.addHook("onClose", async () => {
    clearInterval(sweeping);
    closing.abort();
  });
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });

  const state = `GET ${app.prefix}`;
  const forJarvis = new Set([`GET ${app.prefix}/next`, `POST ${app.prefix}/:id/answer`]);
  const byVoice = new Set([state, `GET ${app.prefix}/source`, `POST ${app.prefix}/ask`, `POST ${app.prefix}/change`, `GET ${app.prefix}/ready`, `POST ${app.prefix}/say`]);
  const forClaude = new Set([...forJarvis, `POST ${app.prefix}/ask`, `POST ${app.prefix}/change`]);

  app.addHook("preHandler", async (request, reply) => {
    const key = `${request.method === "HEAD" ? "GET" : request.method} ${(request.routeOptions.url ?? "").replace(/(.)\/$/, "$1")}`;
    if (!on && forClaude.has(key)) return reply.code(404).send(designOff);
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
    return (await makeOpen()).open;
  }

  async function makeOpen(): Promise<Made> {
    const open = desk.current();
    if (open === null) return { open: null, rev: 0, failed: null, mine: false };
    touched = now();
    making?.abort();
    const mine = new AbortController();
    making = mine;
    desk.rendering(open.rev);
    const made = await renderer.render(open.design.scad, valuesOf(open.design), AbortSignal.any([closing.signal, mine.signal]));
    if (making === mine) making = null;
    if (mine.signal.aborted) return { open: desk.current(), rev: open.rev, failed: null, mine: false };
    if ("failed" in made && made.failed === "not running") running = { at: now(), is: false };
    if ("stl" in made) running = { at: now(), is: true };
    const kept = desk.rendered(open.rev, made);
    app.log.info({ modelDesign: { event: "rendered", rev: open.rev, made: "stl" in made ? "model" : made.failed, bytes: "stl" in made ? made.stl.length : 0, triangles: "stl" in made ? made.triangles : 0, sizes: open.design.params.length } }, "the designer was asked for a model");
    return { open: desk.current(), rev: open.rev, failed: "failed" in made ? made.failed : null, mine: kept };
  }

  let keeping: Promise<unknown> = Promise.resolve();

  function keep(open: OpenDesign): Promise<LibraryModel> {
    const kept = keeping.then(() => keepNow({ ...open, saved: desk.savedAs(open) }));
    keeping = kept.catch(() => undefined);
    return kept;
  }

  async function keepNow(open: OpenDesign): Promise<LibraryModel> {
    if (open.stl === null) throw new LibraryRefused("broken", designNotMade.error);
    const credit = open.remix;
    const model = await library.add(open.stl, fileNameOf(open.design.title), { origin: "designed", title: remixTitle(open.design.title, credit), author: credit?.author ?? null, licence: credit?.licence ?? null, source: credit?.source ?? null, ref: null, remixOf: credit?.id ?? null });
    await store.put(model.id, { design: open.design, request: open.request, remix: credit });
    if (open.saved !== null && open.saved !== model.id) {
      if (await library.remove(open.saved).catch(() => false)) await store.remove(open.saved).catch(() => false);
      if (views.view().id === open.saved) views.show(model.id);
    }
    desk.saved(open.rev, model.id);
    await store.keepOnly((await library.list()).map((one) => one.id)).catch(() => 0);
    app.log.info({ modelDesign: { event: "saved", id: model.id, remix: credit !== null, replaced: open.saved !== null } }, "a design was saved to the model library");
    return model;
  }

  const measured = async (): Promise<readonly Sized[]> => (await options.sizes?.().catch(() => [])) ?? [];

  app.get("/", quiet, async () => {
    if (guest()) return { guest: true, running: null, jarvis: false, today: 0, most: 0, work: null, failed: null, design: null, claude: false, asks: null };
    const view = desk.view(now());
    const known = view.open === null ? null : partOf(view.open.design);
    const fits = known === null ? [] : (await measured()).flatMap((one) => {
      const values = fitsPart(known, one);
      return values === null ? [] : [{ id: one.id, name: one.name, values }];
    });
    const asked = desk.question(now());
    const asks = asked === null ? null : { title: asked.draft.part.title, says: asked.says, label: asked.size.label, unit: asked.size.unit, min: asked.size.min, max: asked.size.max, screw: asked.size.screw === true };
    return { guest: false, running: await isRunning(), jarvis: view.jarvis, today: view.today, most: view.most, work: view.work, failed: view.failed, design: view.open === null ? null : shownDesign(view.open), claude: on, asks, ...(fits.length === 0 ? {} : { fits }) };
  });

  app.get("/ready", async () => ({ parts: knownParts.map(({ id, title, names, group, about, print }) => ({ id, title, names, group, about, print })) }));

  app.post("/ready", small, async (request, reply) => {
    const body = only(request.body, ["id"]);
    const part = typeof body?.id === "string" ? knownPart(body.id) : null;
    if (part === null) return reply.code(400).send(designReadyShape);
    desk.open(draftOf(part), { request: `${part.title}, at its usual sizes`, remix: null, changed: true });
    app.log.info({ modelDesign: { event: "known part", part: part.id, by: request.caller } }, "a part the hub knows was opened");
    const made = await make();
    return { design: made === null ? null : shownDesign(made) };
  });

  async function finish(did: "made" | "changed", says: string, part: KnownPart, made: Made, spoken: boolean, before: OpenDesign | null): Promise<SaidReply> {
    if (!made.mine || made.open === null) return { did: "failed", says: "Something newer was opened or changed before that was made, so it's been left." };
    const back = () => (before !== null && desk.putBack(made.rev, before) ? " It's still as it was." : "");
    if (made.failed !== null) return { did: "failed", says: `${renderFailedSays(made.failed, part.title)}${back()}` };
    if (made.open.check?.fit === "no") return { did: "failed", says: `At those sizes it's too big for the printer.${back()}` };
    let shown: string | null = null;
    const more: string[] = [];
    if (made.open.check !== null && made.open.check.fit !== "fits") more.push(made.open.check.fit === "on its side" ? "It won't fit the printer unless it's on its side." : "It only fits the printer corner to corner.");
    if (spoken && !guest() && !locked()) {
      const model = await keep(made.open).catch(() => null);
      if (model === null) more.push("I couldn't save it to your models, so it isn't on the wall.");
      else {
        views.show(model.id);
        shown = model.id;
      }
    }
    return { did, says: [says, ...more].join(" "), shown };
  }

  async function makePart(draft: Draft, words: string, spoken: boolean): Promise<SaidReply> {
    const size = toAsk(draft);
    if (size !== null) {
      const says = questionOf(size);
      desk.hold({ draft, size, says, request: words }, now());
      return { did: "asks", says };
    }
    const design = draftOf(draft.part, draft.values);
    const before = desk.current();
    const again = spoken && before !== null && JSON.stringify(before.design) === JSON.stringify(design);
    desk.open(design, { request: words, remix: null, saved: again ? before.saved : null, changed: true });
    return finish("made", madeSays(draft), draft.part, await makeOpen(), spoken, null);
  }

  function changeable(spoken: boolean): boolean {
    return desk.current() !== null && (!spoken || options.pageOpen?.() === true || now() - touched < voiceChangeMs);
  }

  async function said(words: string, spoken: boolean): Promise<SaidReply> {
    const question = desk.question(now());
    const sizes = await measured();
    if (question !== null) {
      const thing = thingAnswered(words, sizes);
      const filled = thing === null ? null : withThing(question.draft, thing, true);
      if (filled !== null && "says" in filled) {
        desk.hold(question, now());
        return { did: "asks", says: `${filled.says} ${question.says}` };
      }
      if (filled !== null) return makePart(filled.draft, question.request, spoken);
      const answer = readAnswer(words, question.draft, question.size);
      if (answer.read === "dropped") {
        desk.hold(null, now());
        return { did: "dropped", says: droppedSays };
      }
      if (answer.read === "failed") {
        desk.hold(answer.retry === null ? question : { ...question, ...answer.retry, says: answer.retry.size === question.size ? question.says : answer.says }, now());
        return { did: "failed", says: answer.says };
      }
      if (answer.read === "again") {
        desk.hold(question, now());
        return { did: "asks", says: answer.says };
      }
      if (answer.read === "answer") return makePart(answer.draft, question.request, spoken);
    }
    const open = desk.current();
    const part = question === null && open !== null && changeable(spoken) ? partOf(open.design) : null;
    const about = forThing(words, sizes);
    const around = about === null ? null : readMake(about.rest);
    if (about !== null && around?.read === "make") {
      if ("several" in about && about.several.some((one) => withThing(around.draft, one) !== null)) {
        const size = toAsk(around.draft) ?? around.draft.part.sizes[0];
        const says = whichSays(about.several);
        desk.hold({ draft: around.draft, size, says, request: words }, now());
        return { did: "asks", says };
      }
      const filled = "found" in about ? withThing(around.draft, about.found) : null;
      if (filled !== null) return "says" in filled ? { did: "failed", says: filled.says } : makePart(filled.draft, words, spoken);
    }
    const make = readMake(words);
    const change = open === null || part === null || (make.read === "make" && !(make.pointed && make.draft.part === part)) ? null : readChange(words, { part, values: valuesOf(open.design) });
    if (make.read === "make" && change?.read !== "change") return makePart(make.draft, words, spoken);
    const changing = make.read === "failed" && make.retry !== null && make.retry.pointed && make.retry.draft.part === part && change?.read === "failed";
    if (make.read === "failed" && make.retry !== null && !changing) {
      desk.hold({ draft: make.retry.draft, size: make.retry.size, says: make.says, request: words }, now());
      return { did: "asks", says: make.says };
    }
    if (make.read === "failed" && !changing) return { did: "failed", says: make.says };
    if (open === null || part === null || change === null || change.read === "unknown") return { did: "unknown", claude: on, open: changeable(spoken) };
    if (change.read === "failed") return { did: "failed", says: change.says.replace("Say another size.", "It's still as it was.") };
    desk.setValues(change.values);
    return finish("changed", change.says, part, await makeOpen(), spoken, open);
  }

  app.post("/say", small, async (request, reply) => {
    const body = only(request.body, ["request"]);
    const words = body === null ? null : designWords(body.request, mostRequest);
    if (body === null || words === null || typeof body.request !== "string" || body.request.length > mostRequest * 4) return reply.code(400).send(designSayShape);
    const result = await said(words, request.caller === "jarvis");
    const open = result.did === "made" || result.did === "changed" ? desk.current() : null;
    app.log.info({ modelDesign: { event: "said", did: result.did, part: open === null ? null : (partOf(open.design)?.id ?? null), by: request.caller, shown: "shown" in result ? result.shown : null } }, "a part was asked for in words");
    return result;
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
    if (!changeable(request.caller === "jarvis")) return reply.code(409).send(designNothingOpen);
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
    return reply.code(200).send({ work: taken.id, kind: taken.kind, request: withMeasured(taken.request, await measured(), mostRequest), design: taken.design, remix });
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
