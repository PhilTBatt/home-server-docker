import type { FastifyPluginAsync } from "fastify";
import { posterSecurity } from "../mediapage/routes.js";
import { makerWorldLinksMost, makerWorldResults } from "./makerworld.js";
import type { Models, ModelsFound } from "./models.js";
import { pictureKeyPattern, type ModelPictures } from "./pictures.js";
import { modelQuery, modelQueryMost } from "./text.js";
import { modelRefPattern, ModelSourceFailed } from "./types.js";

export const modelPictureRead = "GET /models/pictures/:key";
export const modelsOff = { error: "Finding models is switched off" };
export const modelsCallers = { error: "Models are searched from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const modelsLocked = { error: "The hub's locked down, so models aren't searched or shown until that's undone" };
export const modelsGuest = { error: "The hub's in guest mode, so models aren't searched or shown until that's off" };
export const modelsQueryShape = { error: `Send { query }: what to look for, 1 to ${modelQueryMost} characters once hidden characters are taken out` };
export const modelsNoSuch = { error: "That isn't a model the hub can look up: a reference is printables- or thingiverse- and its number" };
export const modelsLinksCallers = { error: "MakerWorld links are added by Jarvis or Claude Code from their own web search, never from the phone or the wall" };
export const modelsLinksShape = { error: `Send { query, links }: the search they belong to, and 1 to ${makerWorldLinksMost} links, each { title, link } with an https link to a model's page on makerworld.com` };
export const modelsLinksStale = { error: "Those links are for a search that isn't the last one, so they weren't added: search first, then add them" };
export const modelsNoPicture = { error: "The hub doesn't have that picture" };

export type ModelsRouteOptions = { on: boolean; models?: Models; pictures?: ModelPictures; thingiverse: boolean; guest: () => boolean; locked: () => boolean };

function fields(body: unknown, allowed: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  return Object.keys(body).every((key) => allowed.includes(key)) ? (body as Record<string, unknown>) : null;
}

export const modelsRoutes: FastifyPluginAsync<ModelsRouteOptions> = async (app, options) => {
  const off = !options.on || options.models === undefined || options.pictures === undefined;
  const models = options.models as Models;
  const pictures = options.pictures as ModelPictures;
  const by = (caller: string): ModelsFound["by"] => (caller === "login" ? "phone" : caller === "jarvis" ? "jarvis" : "claude");

  app.addHook("preHandler", async (request, reply) => {
    if (off) return reply.code(404).send(modelsOff);
    const wallPicture = request.caller === "wall" && `${request.method} ${request.routeOptions.url}` === modelPictureRead;
    if (!wallPicture && request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(modelsCallers);
    if (options.locked()) return reply.code(423).send(modelsLocked);
  });

  app.get("/", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (options.guest()) return { guest: true, thingiverse: options.thingiverse, found: null };
    return { guest: false, thingiverse: options.thingiverse, found: models.last() };
  });

  app.post("/search", { bodyLimit: 8 * 1024 }, async (request, reply) => {
    if (options.guest()) return reply.code(409).send(modelsGuest);
    const body = fields(request.body, ["query"]);
    const query = body === null ? null : modelQuery(body.query);
    if (query === null) return reply.code(400).send(modelsQueryShape);
    reply.header("cache-control", "no-store");
    return { found: await models.search(query, by(request.caller)) };
  });

  app.get<{ Params: { ref: string } }>("/details/:ref", async (request, reply) => {
    if (options.guest()) return reply.code(409).send(modelsGuest);
    if (!modelRefPattern.test(request.params.ref)) return reply.code(404).send(modelsNoSuch);
    reply.header("cache-control", "no-store");
    try {
      const model = await models.details(request.params.ref);
      return model === null ? reply.code(404).send(modelsNoSuch) : { model };
    } catch (error) {
      return reply.code(502).send({ error: error instanceof ModelSourceFailed ? error.message : "The hub couldn't read that model's page" });
    }
  });

  app.post("/links", { bodyLimit: 16 * 1024 }, async (request, reply) => {
    if (request.caller !== "jarvis" && request.caller !== "hub") return reply.code(403).send(modelsLinksCallers);
    if (options.guest()) return reply.code(409).send(modelsGuest);
    const body = fields(request.body, ["query", "links"]);
    const query = body === null ? null : modelQuery(body.query);
    const links = body === null ? null : makerWorldResults(body.links);
    if (query === null || links === null || links.length === 0) return reply.code(400).send(modelsLinksShape);
    const found = models.addLinks(query, links);
    return found === null ? reply.code(409).send(modelsLinksStale) : { found };
  });

  app.get<{ Params: { key: string } }>("/pictures/:key", async (request, reply) => {
    if (options.guest()) return reply.code(409).send(modelsGuest);
    if (!pictureKeyPattern.test(request.params.key)) return reply.code(404).send(modelsNoPicture);
    const picture = await pictures.read(request.params.key);
    if (picture === "unknown" || picture === "failed") return reply.code(picture === "unknown" ? 404 : 502).send(modelsNoPicture);
    return reply.headers(posterSecurity).type(picture.type).send(picture.body);
  });
};
