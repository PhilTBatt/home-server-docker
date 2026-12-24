import type { FastifyPluginAsync } from "fastify";
import { isShapeKey, type Shapes } from "./shapes.js";

export const shapeWallReads: ReadonlySet<string> = new Set(["GET /shapes/:key"]);
export const shapeCallers = { error: "The shapes of your prints and models are drawn on the phone and the wall only" };
export const shapesLocked = { error: "The hub's locked down, so no print or model is shown until that's undone" };
export const shapesGuest = { error: "The hub's in guest mode, so your prints and models stay hidden until that's off" };
export const noShape = { error: "The hub has no shape for that" };
export const shapeCaching = "private, no-cache";
export type ShapeRouteOptions = { shapes: Shapes; guest: () => boolean; locked: () => boolean };

export const shapeRoutes: FastifyPluginAsync<ShapeRouteOptions> = async (app, options) => {
  app.addHook("preHandler", async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "wall") return reply.code(403).send(shapeCallers);
    if (options.locked()) return reply.code(423).send(shapesLocked);
    if (options.guest()) return reply.code(409).send(shapesGuest);
  });

  app.get<{ Params: { key: string } }>("/:key", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const { key } = request.params;
    const shape = isShapeKey(key) ? await options.shapes.get(key) : null;
    if (shape === null) return reply.code(404).send(noShape);
    reply.header("cache-control", shapeCaching).header("etag", `"${key}"`);
    if (request.headers["if-none-match"] === `"${key}"`) return reply.code(304).send();
    return { key, outline: shape.outline };
  });
};
