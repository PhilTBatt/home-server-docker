import type { FastifyPluginAsync } from "fastify";
import type { RoadmapReader } from "./roadmap.js";

export const roadmapOff = { error: "The roadmap is switched off: set ROADMAP=on in api/.env" };
export const roadmapGuest = { error: "The roadmap isn't shown in guest mode" };
export const roadmapFailed = { error: "The roadmap in the brain couldn't be read just now" };

export const roadmapRoutes: FastifyPluginAsync<{ roadmap?: RoadmapReader; guestNow?: () => boolean }> = async (app, options) => {
  app.get("/", { logLevel: "warn" }, async (_request, reply) => {
    if (options.roadmap === undefined) return reply.code(404).send(roadmapOff);
    if (options.guestNow?.() === true) return reply.code(403).send(roadmapGuest);
    const roadmap = await options.roadmap.read().catch(() => null);
    if (roadmap === null || roadmap.state === "failed") return reply.code(503).send({ ...roadmapFailed, why: roadmap?.why ?? null });
    return reply.header("cache-control", "no-store").send(roadmap);
  });
};
