import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { libraryIdPattern } from "../modellibrary/library.js";
import { renderKinds, renderTypes, type RenderKind } from "./blender.js";
import { failedSays, type Asked, type Closed, type RenderBy, type RenderDesk } from "./desk.js";
import { byteRange } from "./range.js";
import { renderIdPattern, rendersBroken, RendersBroken, type RenderStore } from "./store.js";

export const rendersWallRead = "GET /renders/:id/file";
export const rendersCallers = { error: "Blender pictures are seen and deleted from the phone or with the hub's token; Jarvis may only ask for one, stop it and hear how it went, and the wall may only read the one it draws" };
export const rendersForJarvis = { error: "Only Jarvis, with his own token, hears how the pictures he was asked for went" };
export const rendersLocked = { error: "The hub's locked down, so no picture is made or shown until that's undone" };
export const rendersGuest = { error: "The hub's in guest mode, so no picture is made or shown until that's off" };
export const rendersShape = { error: `Send { kind, model }: kind is one of ${renderKinds.join(", ")}, and model a library model's id, or left out for the one on the workbench` };
export const rendersBusy = { error: "A picture is already being made: one at a time" };
export const rendersStopped = { error: "That was stopped before it began" };
export const rendersFinishing = { error: "The picture maker is still finishing with the last one. Try again in a moment" };
export const rendersNoModel = { error: "The library has no model with that id" };
export const rendersNoModels = { error: "There's no model in the library to make a picture of" };
export const rendersNoRoom = { error: "The server's short of memory just now, so the picture wasn't started. Try again in a bit" };
export const rendersNotRunning = { error: "The picture maker isn't running" };
export const noSuchRender = { error: "There's no picture with that id" };
export const rendersAfterShape = { error: "after is the last number you were given, or left out" };
export const renderNotDeleted = { error: "The picture couldn't be deleted" };

export type RendersRouteOptions = { desk: RenderDesk; store: RenderStore; guest: () => boolean; locked: () => boolean; whenLocked?: (listener: () => void) => void; log?: (facts: Record<string, string | number>, line: string) => void };

const fileHeaders = { "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "cache-control": "private, max-age=300", "accept-ranges": "bytes" };
const quiet = { logLevel: "warn" as const };

export function readAsked(body: unknown): { kind: RenderKind; model: string | null } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const { kind, model, ...others } = body as Record<string, unknown>;
  const known = renderKinds.find((one) => one === kind);
  if (known === undefined || Object.keys(others).length > 0) return null;
  if (model === undefined) return { kind: known, model: null };
  return typeof model === "string" && libraryIdPattern.test(model) ? { kind: known, model } : null;
}

export const rendersRoutes: FastifyPluginAsync<RendersRouteOptions> = async (app, options) => {
  const { desk, store } = options;
  const all = `GET ${app.prefix}`;
  const news = `GET ${app.prefix}/news`;
  const byVoice = new Set([`POST ${app.prefix}`, `DELETE ${app.prefix}/job`]);
  const byWall = `GET ${app.prefix}/:id/file`;
  const keyOf = (request: FastifyRequest) => `${request.method === "HEAD" ? "GET" : request.method} ${(request.routeOptions.url ?? "").replace(/(.)\/$/, "$1")}`;
  const shut = (): Closed | null => (options.locked() ? "locked" : options.guest() ? "guest" : null);
  const closed = (reply: FastifyReply, why: Closed) => (why === "locked" ? reply.code(423).send(rendersLocked) : reply.code(409).send(rendersGuest));

  options.whenLocked?.(() => desk.shut("locked"));
  app.addHook("onClose", async () => desk.close());
  app.setErrorHandler((error, _request, reply) => (error instanceof RendersBroken ? reply.code(500).send({ error: rendersBroken }) : reply.send(error)));

  app.addHook("preHandler", async (request, reply) => {
    const key = keyOf(request);
    const { caller } = request;
    if (key === news && caller !== "jarvis") return reply.code(403).send(rendersForJarvis);
    const allowed = key === news || caller === "login" || caller === "hub" || (caller === "jarvis" && byVoice.has(key)) || (caller === "wall" && key === byWall);
    if (!allowed) return reply.code(403).send(rendersCallers);
    const why = shut();
    if (why === null) return;
    desk.shut(why);
    if (why === "locked" || key !== all) return closed(reply, why);
  });

  const refused = (reply: FastifyReply, { refused: why, kind }: Extract<Asked, { refused: unknown }>) => {
    if (why === "guest" || why === "locked") return closed(reply, why);
    if (why === "making") return reply.code(409).send(rendersBusy);
    if (why === "stopped") return reply.code(409).send(rendersStopped);
    if (why === "busy") return reply.code(409).send(rendersFinishing);
    if (why === "no model" || why === "no models") return reply.code(404).send(why === "no model" ? rendersNoModel : rendersNoModels);
    if (why === "no room" || why === "not running") return reply.code(503).send(why === "no room" ? rendersNoRoom : rendersNotRunning);
    return reply.code(why === "not saved" || why === "not read" ? 500 : 422).send({ error: failedSays(kind, why) });
  };

  app.get("/", quiet, async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (options.guest()) return { guest: true, running: false, job: null, failed: null, renders: [] };
    return { guest: false, ...(await desk.view()) };
  });

  app.post("/", { bodyLimit: 1024 }, async (request, reply) => {
    const asking = readAsked(request.body);
    if (asking === null) return reply.code(400).send(rendersShape);
    const by: RenderBy = request.caller === "jarvis" ? "jarvis" : request.caller === "login" ? "phone" : "hub";
    const asked = await desk.ask(asking, by);
    if ("refused" in asked) return refused(reply, asked);
    return reply.code(202).send(by === "jarvis" ? { job: { id: asked.job.id, kind: asked.job.kind } } : asked);
  });

  app.delete("/job", async () => ({ stopped: desk.stop() }));

  app.get<{ Querystring: { after?: string } }>("/news", quiet, async (request, reply) => {
    const text = request.query.after ?? "0";
    if (typeof text !== "string" || !/^\d{1,12}$/.test(text)) return reply.code(400).send(rendersAfterShape);
    return reply.header("cache-control", "no-store").send(desk.news(Number(text)));
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const { id } = request.params;
    if (!renderIdPattern.test(id)) return reply.code(404).send(noSuchRender);
    try {
      if (!(await store.remove(id))) return reply.code(404).send(noSuchRender);
    } catch (error) {
      if (error instanceof RendersBroken) throw error;
      options.log?.({ event: "not deleted", render: id }, "a Blender picture couldn't be deleted");
      return reply.code(500).send(renderNotDeleted);
    }
    options.log?.({ event: "deleted", render: id }, "a Blender picture was deleted");
    return { removed: true };
  });

  app.get<{ Params: { id: string } }>("/:id/file", quiet, async (request, reply) => {
    const record = renderIdPattern.test(request.params.id) ? await store.get(request.params.id) : null;
    if (record === null) return reply.code(404).send(noSuchRender);
    const part = byteRange(request.headers.range, record.bytes);
    if (part === "outside") return reply.code(416).headers({ ...fileHeaders, "content-range": `bytes */${record.bytes}` }).send({ error: "That part isn't in the file" });
    const stream = await store.open(record, part ?? undefined);
    if (stream === null) return reply.code(404).send(noSuchRender);
    if (part !== null) reply.code(206).header("content-range", `bytes ${part.start}-${part.end}/${record.bytes}`);
    return reply.headers(fileHeaders).header("content-length", part === null ? record.bytes : part.end - part.start + 1).type(renderTypes[record.kind]).send(stream);
  });
};
