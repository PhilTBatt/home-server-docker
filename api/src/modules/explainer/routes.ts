import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { fromOwnPage } from "../settings/flip.js";
import { most } from "./format.js";
import { ExplainerFileBad, ExplainerFull, explainerFileMostBytes, explanationIdPattern, mostExplanations, readHeld, Stale, summaryOf, type ExplanationStore, type Saved } from "./store.js";

export const explanationBodyLimit = most.jsonBytes * 2;
export const explainerPhone = { error: "Saved explanations are read and changed on the phone only, with its own login" };
export const explainerFromPhone = { error: "Only the hub's own page on the phone can change a saved explanation" };
export const explainerLocked = { error: "The hub's locked down, so saved explanations aren't read or changed until that's undone" };
export const explainerGuest = { error: "The hub's in guest mode, so your saved explanations stay hidden until that's off" };
export const noSuchExplanation = { error: "There's no saved explanation with that id" };
export const explanationNotSaved = { error: "The explanation couldn't be saved" };
export const explainerFileBad = { error: "The saved explanations' file can't be read, so nothing changes until /data/explainer.json is fixed or removed" };
export const explainerFull = { error: `At most ${mostExplanations} explanations can be saved, and ${explainerFileMostBytes / 1024 / 1024} MB of them in all: remove one first`, full: true };
export const staleExplanation = "That explanation has changed since it was read";
export const addShape = { error: "Send { explanation }" };
export const saveShape = { error: "Send { rev, explanation }: rev a whole number from 1" };

export type ExplainerRouteOptions = { store: ExplanationStore; origins: readonly string[]; guest: () => boolean; locked: () => boolean; now?: () => Date };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const explainerRoutes: FastifyPluginAsync<ExplainerRouteOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const { store } = options;
  const refused = (reply: FastifyReply, error: unknown, step: string) => {
    if (error instanceof ExplainerFileBad) return reply.code(409).send(explainerFileBad);
    if (error instanceof ExplainerFull) return reply.code(409).send(explainerFull);
    if (error instanceof Stale) return reply.code(409).send({ error: staleExplanation, current: { rev: error.current.rev, name: error.current.name, explanation: error.current.explanation, by: error.current.by } });
    app.log.warn({ explainer: { step } }, "the saved explanations couldn't be saved");
    return reply.code(500).send(explanationNotSaved);
  };
  const noted = (step: string, saved: Saved) => {
    app.log.info({ explainer: { step, id: saved.id, rev: saved.rev, moments: saved.explanation.moments.length } }, "changed a saved explanation");
  };
  const listed = async () => ({ guest: false, explanations: await store.list(), most: mostExplanations });

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addHook("onRequest", async (request, reply) => {
    const reads = request.method === "GET" || request.method === "HEAD";
    if (request.caller !== "login") return reply.code(403).send(explainerPhone);
    if (!reads && !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(explainerFromPhone);
    if (options.locked()) return reply.code(423).send(explainerLocked);
    if (options.guest() && !(reads && (request.routeOptions.url ?? "").replace(/\/$/, "") === app.prefix)) return reply.code(409).send(explainerGuest);
  });

  app.get("/", async () => (options.guest() ? { guest: true, explanations: [], most: mostExplanations } : listed()));

  app.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const saved = explanationIdPattern.test(request.params.id) ? await store.get(request.params.id) : null;
    return saved === null ? reply.code(404).send(noSuchExplanation) : reply.send(saved);
  });

  app.post("/", { bodyLimit: explanationBodyLimit }, async (request, reply) => {
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).join(",") !== "explanation") return reply.code(400).send(addShape);
    const read = readHeld(body.explanation);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    let saved: Saved;
    try {
      saved = await store.add(read.explanation, now(), own);
    } catch (error) {
      return refused(reply, error, "add");
    }
    noted("add", saved);
    return reply.code(201).send(summaryOf(saved));
  });

  app.put<{ Params: { id: string } }>("/:id", { bodyLimit: explanationBodyLimit }, async (request, reply) => {
    if (!explanationIdPattern.test(request.params.id)) return reply.code(404).send(noSuchExplanation);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).sort().join(",") !== "explanation,rev" || typeof body.rev !== "number" || !Number.isSafeInteger(body.rev) || body.rev < 1) return reply.code(400).send(saveShape);
    const read = readHeld(body.explanation);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    let saved: Saved | null;
    try {
      saved = await store.save(request.params.id, read.explanation, body.rev, now());
    } catch (error) {
      return refused(reply, error, "save");
    }
    if (saved === null) return reply.code(404).send(noSuchExplanation);
    noted("save", saved);
    return reply.send(summaryOf(saved));
  });

  app.post<{ Params: { id: string } }>("/:id/copy", { bodyLimit: 1024 }, async (request, reply) => {
    if (!explanationIdPattern.test(request.params.id)) return reply.code(404).send(noSuchExplanation);
    let saved: Saved | null;
    try {
      saved = await store.copy(request.params.id, now());
    } catch (error) {
      return refused(reply, error, "copy");
    }
    if (saved === null) return reply.code(404).send(noSuchExplanation);
    noted("copy", saved);
    return reply.code(201).send(summaryOf(saved));
  });

  app.delete<{ Params: { id: string } }>("/:id", { bodyLimit: 1024 }, async (request, reply) => {
    if (!explanationIdPattern.test(request.params.id)) return reply.code(404).send(noSuchExplanation);
    let gone: boolean;
    try {
      gone = await store.remove(request.params.id);
    } catch (error) {
      return refused(reply, error, "remove");
    }
    if (!gone) return reply.code(404).send(noSuchExplanation);
    app.log.info({ explainer: { step: "remove", id: request.params.id } }, "changed a saved explanation");
    return reply.send(await listed());
  });
};
