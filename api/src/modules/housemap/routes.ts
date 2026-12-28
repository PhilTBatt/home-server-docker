import type { FastifyPluginAsync } from "fastify";
import { houseMapBroken, houseMapCouldNotRead, type HouseMap, type SaveResult } from "./housemap.js";
import { houseMapOff, mostPlaced, roomsHelp, spotHelp } from "./settings.js";

const noDevice = { error: "There's no device with that id" };
export const houseMapNotRead = { error: "The house map couldn't be read just now, so nothing was changed" };
export const houseMapDamaged = { error: "The file your house map is in is damaged, so nothing on it is shown or changed. It's been left as it is: put api/data/house-map.json right or back from a backup, or forget Your house map under What the hub knows about me to start again", damaged: true };

function answer(result: SaveResult, help: string): [number, unknown] {
  if (result === "ok") return [200, { ok: true }];
  if (result === "bad") return [400, { error: help }];
  if (result === "unknown") return [404, noDevice];
  if (result === "full") return [409, { error: `The house map holds up to ${mostPlaced} devices: take one off first` }];
  return [500, { error: "The house map couldn't be saved" }];
}

export const houseMapRoutes: FastifyPluginAsync<{ houseMap?: HouseMap; guest: () => boolean }> = async (app, options) => {
  app.setErrorHandler((error: Error, _request, reply) => {
    if (error.message === houseMapBroken) return reply.code(500).send(houseMapDamaged);
    if (error.message === houseMapCouldNotRead) return reply.code(500).send(houseMapNotRead);
    throw error;
  });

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
