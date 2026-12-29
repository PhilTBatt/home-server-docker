import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { forgeFileBad, ForgeFileBad } from "../forge/store.js";
import { fromOwnPage } from "../settings/flip.js";
import { askProblem } from "./film-rules.js";
import { failures, FilmsFileBad, leastAsk, mostAsk, mostGoes, mostReads, printPattern, readAsk, steps, whats, workPattern, type Asked, type Closed, type FilmsDesk } from "./films.js";
import { most } from "./format.js";
import { explainerFileBad, explainerFull, madeFileBad } from "./routes.js";
import { ExplainerFileBad, explanationIdPattern } from "./store.js";

export const filmsNextWaitMs = 20_000;
export const filmsSweepMs = 2_000;
export const filmsAskLimit = 4 * 1024;
export const filmsReadLimit = most.jsonBytes * 2;
export const filmsOff = { error: "Asking Jarvis for a film is switched off: set EXPLAINER_FILMS to on in api/.env" };
export const filmsForPhone = { error: "Only the Explainers page on your phone, logged in, sees or stops the film Jarvis is making" };
export const filmsForBoth = { error: "Only the Explainers page on your phone, logged in, or Jarvis after your own words, asks for a film: each one costs Claude usage" };
export const filmsForJarvis = { error: "Only Jarvis, with his own token, makes a film: it's his Claude key that asks" };
export const filmsLocked = { error: "The hub's locked down, so no film is made until that's undone" };
export const filmsGuest = { error: "The hub's in guest mode, so no film is made until that's off" };
export const filmsShape = { error: `Send { what, ask, film }: what is one of ${whats.join(", ")}, ask is the words, and film is the id of the film to change, or null` };
export const askNotPlain = { error: `Ask in plain words, ${leastAsk} to ${mostAsk} characters` };
export const filmsBusy = { error: "Jarvis is already making a film: one at a time" };
export const filmsDayFull = (limit: number) => ({ error: `At most ${limit} ${limit === 1 ? "film is" : "films are"} made a day, and today's are used up` });
export const notAble = { error: "Jarvis hasn't got what he checks a film with. Restart him: home-hub-jarvis restart. If it still says this, build the pages first: bash host/hub-build.sh" };
export const noOpenDesign = { error: "No design is open in the Design studio: open the one you mean, then ask again" };
export const noFilmToChange = { error: "There's no film to change: open the one you mean in Explainers, then ask again" };
export const noSuchFilmToChange = { error: "There's no saved film with that id to change" };
export const filmNotCounted = { error: "The hub couldn't write down that it was starting, so it didn't" };
export const noSuchFilmWork = { error: "That film's over, or there never was one" };
export const stepShape = { error: `Send { step, go }: step is one of ${steps.join(", ")}, and go a whole number from 1 to ${mostGoes}` };
export const ableShape = { error: "able is yes or no, or left out" };
export const readShape = { error: "Send { film }: the whole film" };
export const readsUsed = { error: `A film is read ${mostReads} times at most, and this one has been` };
export const doneShape = { error: `Send { keep } with the last reading's print, or { failed }: one of ${failures.join(", ")}` };
export const notTheGoodOne = { error: "Only the last film the hub read can be kept, and only if nothing was wrong with it" };
export const filmNotKept = { error: "The film couldn't be saved" };
export const afterShape = { error: "after is the last number you were given, or left out" };

export type FilmsRouteOptions = { desk: FilmsDesk; on: boolean; most: number; origins: readonly string[]; guest: () => boolean; locked: () => boolean; whenLocked?: (listener: () => void) => void; now?: () => number; waitMs?: number; sweepMs?: number };

function fieldsOf(value: unknown, keys: string): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).sort().join(",") === keys ? (value as Record<string, unknown>) : {};
}

export const filmsRoutes: FastifyPluginAsync<FilmsRouteOptions> = async (app, options) => {
  const { desk, on } = options;
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? filmsNextWaitMs;
  const closing = new AbortController();
  const quiet = { logLevel: "warn" as const };
  const small = { bodyLimit: 1024 };
  const mayUse = new Map<string, "phone" | "both">([[`POST ${app.prefix}`, "both"], [`GET ${app.prefix}`, "phone"], [`DELETE ${app.prefix}`, "phone"]]);

  options.whenLocked?.(() => void desk.shut("locked", now()));
  if (on) {
    const sweeping = setInterval(() => desk.sweep(now()), options.sweepMs ?? filmsSweepMs);
    sweeping.unref();
    app.addHook("onClose", async () => {
      clearInterval(sweeping);
      closing.abort();
    });
    await desk.damaged();
  }
  const shut = (): Closed | null => (options.locked() ? "locked" : options.guest() ? "guest" : null);
  const refuse = (reply: FastifyReply, why: Closed) => (why === "locked" ? reply.code(423).send(filmsLocked) : reply.code(409).send(filmsGuest));
  const over = (reply: FastifyReply) => {
    const why = shut();
    return why === null ? reply.code(404).send(noSuchFilmWork) : refuse(reply, why);
  };

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addHook("onRequest", async (request, reply) => {
    if (!on) return reply.code(404).send(filmsOff);
    const reads = request.method === "GET" || request.method === "HEAD";
    const whose = mayUse.get(`${reads ? "GET" : request.method} ${(request.routeOptions.url ?? "").replace(/\/$/, "")}`) ?? "jarvis";
    const phone = request.caller === "login" && whose !== "jarvis";
    if (!phone && !(request.caller === "jarvis" && whose !== "phone")) return reply.code(403).send(whose === "phone" ? filmsForPhone : whose === "both" ? filmsForBoth : filmsForJarvis);
    if (phone && !reads && !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(filmsForBoth);
    const why = shut();
    if (why === null) return;
    desk.shut(why, now());
    return refuse(reply, why);
  });

  const refused = (reply: FastifyReply, why: Extract<Asked, { refused: unknown }>["refused"]) => {
    if (why === "guest" || why === "locked") return refuse(reply, why);
    if (why === "busy") return reply.code(409).send(filmsBusy);
    if (why === "day") return reply.code(429).send(filmsDayFull(options.most));
    if (why === "full") return reply.code(409).send(explainerFull);
    if (why === "not able") return reply.code(503).send(notAble);
    if (why === "no design") return reply.code(409).send(noOpenDesign);
    return why === "no film" ? reply.code(404).send(noSuchFilmToChange) : reply.code(409).send(noFilmToChange);
  };
  const unlessBad = async <T>(reply: FastifyReply, work: () => Promise<T>) => {
    try {
      return await work();
    } catch (error) {
      if (error instanceof FilmsFileBad) return reply.code(409).send(madeFileBad);
      throw error;
    }
  };

  app.get("/", quiet, (_request, reply) => unlessBad(reply, () => desk.view(now())));

  app.post("/", { bodyLimit: filmsAskLimit }, async (request, reply) => {
    const body = fieldsOf(request.body, "ask,film,what");
    const ask = readAsk(body.ask);
    const what = whats.find((one) => one === body.what);
    const named = typeof body.film === "string" && explanationIdPattern.test(body.film) && what === "change" && request.caller === "login" ? body.film : undefined;
    const film = body.film === null ? null : named;
    if (typeof body.ask !== "string" || what === undefined || film === undefined) return reply.code(400).send(filmsShape);
    if (ask === null) return reply.code(400).send(askNotPlain);
    const never = askProblem(ask);
    if (never !== null) return reply.code(400).send({ error: never });
    let asked: Asked;
    try {
      asked = await desk.ask({ what, ask, film }, now());
    } catch (error) {
      if (error instanceof FilmsFileBad) return reply.code(409).send(madeFileBad);
      if (error instanceof ExplainerFileBad) return reply.code(409).send(explainerFileBad);
      if (error instanceof ForgeFileBad) return reply.code(409).send(forgeFileBad);
      app.log.warn({ explainerFilms: { event: "not counted" } }, "a film couldn't be counted, so it wasn't started");
      return reply.code(500).send(filmNotCounted);
    }
    if ("refused" in asked) return refused(reply, asked.refused);
    app.log.info({ explainerFilms: { event: "asked", work: asked.work, what, by: request.caller, left: asked.left } }, "a film was asked for");
    return reply.code(202).send(asked);
  });

  app.delete("/", small, async () => {
    const stopped = desk.stop(now());
    await desk.settled();
    return { stopped };
  });

  app.get<{ Querystring: { able?: string } }>("/next", quiet, async (request, reply) => {
    const { able } = request.query;
    if (able !== undefined && able !== "yes" && able !== "no") return reply.code(400).send(ableShape);
    if (able !== undefined) desk.able(able === "yes");
    let taken = desk.take(now());
    if (taken === null) {
      const gone = new AbortController();
      reply.raw.once("close", () => gone.abort());
      desk.polling(true, now());
      await desk.waitForWork(waitMs, AbortSignal.any([gone.signal, closing.signal])).finally(() => desk.polling(false, now()));
      if (gone.signal.aborted || closing.signal.aborted) return reply.code(204).send();
      const why = shut();
      if (why !== null) return refuse(reply, why);
      taken = desk.take(now());
    }
    if (taken === null) return reply.code(204).send();
    app.log.info({ explainerFilms: { event: "taken", work: taken.work, what: taken.what } }, "Jarvis started on a film");
    return reply.send(taken);
  });

  app.get<{ Querystring: { after?: string } }>("/news", quiet, async (request, reply) => {
    const text = request.query.after ?? "0";
    if (!/^\d{1,12}$/.test(text)) return reply.code(400).send(afterShape);
    return unlessBad(reply, () => desk.news(Number(text), now()));
  });

  app.post<{ Params: { work: string } }>("/:work/step", { ...quiet, ...small }, async (request, reply) => {
    const { step: named, go } = fieldsOf(request.body, "go,step");
    const step = steps.find((one) => one === named);
    if (step === undefined || typeof go !== "number" || !Number.isInteger(go) || go < 1 || go > mostGoes) return reply.code(400).send(stepShape);
    return desk.step(request.params.work, step, go, now()) ? { on: true } : over(reply);
  });

  app.post<{ Params: { work: string } }>("/:work/read", { bodyLimit: filmsReadLimit }, async (request, reply) => {
    const { work } = request.params;
    const body = fieldsOf(request.body, "film");
    if (!Object.hasOwn(body, "film")) return reply.code(400).send(readShape);
    const sent = desk.read(work, body.film, now());
    app.log.info({ explainerFilms: { event: "read", work: workPattern.test(work) ? work : "none", ended: typeof sent === "string" ? sent : sent.read ? "fine" : "refused" } }, "the hub read a film Jarvis sent");
    if (sent === "over") return over(reply);
    return sent === "too many" ? reply.code(429).send(readsUsed) : reply.send(sent);
  });

  app.post<{ Params: { work: string } }>("/:work/done", small, async (request, reply) => {
    const { work } = request.params;
    const why = failures.find((one) => one === fieldsOf(request.body, "failed").failed);
    if (why !== undefined) {
      const ended = desk.fail(work, why, now());
      await desk.settled();
      return ended ? { ended: why } : over(reply);
    }
    const print = fieldsOf(request.body, "keep").keep;
    if (typeof print !== "string" || !printPattern.test(print)) return reply.code(400).send(doneShape);
    const kept = await desk.keep(work, print, now());
    await desk.settled();
    if (kept === "over") return over(reply);
    if (kept === "not good") return reply.code(409).send(notTheGoodOne);
    if (kept === "no room") return reply.code(409).send(explainerFull);
    if (kept === "not saved") return reply.code(500).send(filmNotKept);
    return reply.send(kept);
  });
};
