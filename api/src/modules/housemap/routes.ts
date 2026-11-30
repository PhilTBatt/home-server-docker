import type { FastifyPluginAsync } from "fastify";
import type { HouseMap, SaveResult } from "./housemap.js";
import { houseMapOff, mostPlaced, roomsHelp, spotHelp } from "./settings.js";

const noDevice = { error: "There's no device with that id" };

function answer(result: SaveResult, help: string): [number, unknown] {
  if (result === "ok") return [200, { ok: true }];
  if (result === "bad") return [400, { error: help }];
  if (result === "unknown") return [404, noDevice];
  if (result === "full") return [409, { error: `The house map holds up to ${mostPlaced} devices: take one off first` }];
  return [500, { error: "The house map couldn't be saved" }];
}

export const houseMapRoutes: FastifyPluginAsync<{ houseMap?: HouseMap; guest: () => boolean }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.houseMap === undefined) return reply.code(404).send(houseMapOff);
    return reply.header("cache-control", "no-store").send(await options.houseMap.page(options.guest()));
  });

  app.put<{ Body: unknown }>("/rooms", async (request, reply) => {
    if (options.houseMap === undefined) return reply.code(404).send(houseMapOff);
    const [code, body] = answer(await options.houseMap.rooms(request.body), roomsHelp);
    return reply.code(code).send(body);
  });

  app.put<{ Params: { id: string }; Body: unknown }>("/devices/:id", async (request, reply) => {
    if (options.houseMap === undefined) return reply.code(404).send(houseMapOff);
    if (!/^[0-9a-f]{12}$/.test(request.params.id)) return reply.code(404).send(noDevice);
    const [code, body] = answer(await options.houseMap.place(request.params.id, request.body), spotHelp);
    return reply.code(code).send(body);
  });

  app.delete<{ Params: { id: string } }>("/devices/:id", async (request, reply) => {
    if (options.houseMap === undefined) return reply.code(404).send(houseMapOff);
    const [code, body] = answer(await options.houseMap.unplace(request.params.id), spotHelp);
    return reply.code(code).send(body);
  });
};
