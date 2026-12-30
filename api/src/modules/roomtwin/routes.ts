import type { FastifyPluginAsync } from "fastify";
import { gadgetUnknown, gadgetsGuest, gadgetsLocked } from "../gadgets/routes.js";
import { gadgetIdPattern } from "../gadgets/gadgets.js";
import { roomGadgetsBroken, roomGadgetsCouldNotRead, type PlaceResult, type RoomGadgets } from "./gadgets.js";
import { roomTwinBroken, roomTwinCouldNotRead, type RoomTwin, type SaveResult } from "./roomtwin.js";
import { isLayoutId, layoutHelp, mostLayouts, pickHelp, roomHelp, roomTwinOff, spotHelp } from "./settings.js";

const noLayout = { error: "There's no layout with that id" };
export const roomTwinNotRead = { error: "The 3D room couldn't be read just now, so nothing was changed" };
export const roomTwinDamaged = { error: "The file your 3D room is in is damaged, so it isn't shown or changed. It's been left as it is until api/data/room-twin.json is put right or back from a backup", damaged: true };
export const roomGadgetsNotRead = { error: "Where your gadgets are in the 3D room couldn't be read just now, so nothing was changed" };
export const roomGadgetsDamaged = { error: "The file saying where your gadgets are in the 3D room is damaged, so it isn't shown or changed. It's been left as it is until api/data/room-gadgets.json is put right or back from a backup", damaged: true };
export const gadgetNotPlaced = { error: "That gadget isn't in the 3D room" };
export const draftsOnly = { error: "Jarvis's token reads the 3D room and saves drafts in it, nothing more: its size and its other layouts are changed in the app" };

function answer(result: SaveResult, help: string): [number, unknown] {
  if (result === "ok") return [200, { ok: true }];
  if (result === "bad") return [400, { error: help }];
  if (result === "unknown") return [404, noLayout];
  if (result === "full") return [409, { error: `The 3D room holds up to ${mostLayouts} layouts: delete one first` }];
  if (result === "current") return [409, { error: "That layout is how the room is now: make another one current first" }];
  if (result === "not yours") return [409, { error: "Only a draft made by Jarvis or Claude that isn't how the room is now can be replaced" }];
  return [500, { error: "The 3D room couldn't be saved" }];
}

function placeAnswer(result: PlaceResult, unknown: { error: string }): [number, unknown] {
  if (result === "ok") return [200, { ok: true }];
  if (result === "bad") return [400, { error: spotHelp }];
  if (result === "unknown") return [404, unknown];
  return [500, { error: "Where that gadget is couldn't be saved" }];
}

export const roomTwinRoutes: FastifyPluginAsync<{ roomTwin?: RoomTwin; gadgets?: RoomGadgets; guest: () => boolean; locked?: () => boolean }> = async (app, options) => {
  app.setErrorHandler((error: Error, _request, reply) => {
    if (error.message === roomTwinBroken) return reply.code(500).send(roomTwinDamaged);
    if (error.message === roomTwinCouldNotRead) return reply.code(500).send(roomTwinNotRead);
    if (error.message === roomGadgetsBroken) return reply.code(500).send(roomGadgetsDamaged);
    if (error.message === roomGadgetsCouldNotRead) return reply.code(500).send(roomGadgetsNotRead);
    throw error;
  });
  app.addHook("onRequest", async (request, reply) => {
    if (request.caller === "jarvis" && request.method !== "GET" && request.method !== "HEAD" && request.routeOptions.url !== `${app.prefix}/drafts`) return reply.code(403).send(draftsOnly);
  });

  app.get("/", async (_request, reply) => {
    if (options.roomTwin === undefined) return reply.code(404).send(roomTwinOff);
    return reply.header("cache-control", "no-store").send(await options.roomTwin.page(options.guest()));
  });

  app.put<{ Body: unknown }>("/room", async (request, reply) => {
    if (options.roomTwin === undefined) return reply.code(404).send(roomTwinOff);
    const [code, body] = answer(await options.roomTwin.room(request.body), roomHelp);
    return reply.code(code).send(body);
  });

  for (const [path, by] of [
    ["/layouts", "app"],
    ["/drafts", "ai"],
  ] as const) {
    app.post<{ Body: unknown }>(path, async (request, reply) => {
      if (options.roomTwin === undefined) return reply.code(404).send(roomTwinOff);
      const added = await options.roomTwin.add(request.body, by);
      const [code, body] = answer(added.result, layoutHelp);
      return reply.code(code).send(added.result === "ok" ? { ok: true, id: added.id } : body);
    });
  }

  app.put<{ Params: { id: string }; Body: unknown }>("/layouts/:id", async (request, reply) => {
    if (options.roomTwin === undefined) return reply.code(404).send(roomTwinOff);
    if (!isLayoutId(request.params.id)) return reply.code(404).send(noLayout);
    const [code, body] = answer(await options.roomTwin.save(request.params.id, request.body), layoutHelp);
    return reply.code(code).send(body);
  });

  app.delete<{ Params: { id: string } }>("/layouts/:id", async (request, reply) => {
    if (options.roomTwin === undefined) return reply.code(404).send(roomTwinOff);
    if (!isLayoutId(request.params.id)) return reply.code(404).send(noLayout);
    const [code, body] = answer(await options.roomTwin.remove(request.params.id), pickHelp);
    return reply.code(code).send(body);
  });

  app.post<{ Body: unknown }>("/current", async (request, reply) => {
    if (options.roomTwin === undefined) return reply.code(404).send(roomTwinOff);
    const [code, body] = answer(await options.roomTwin.makeCurrent(request.body), pickHelp);
    return reply.code(code).send(body);
  });

  app.post<{ Body: unknown }>("/shown", async (request, reply) => {
    if (options.roomTwin === undefined) return reply.code(404).send(roomTwinOff);
    const [code, body] = answer(await options.roomTwin.show(request.body), pickHelp);
    return reply.code(code).send(body);
  });

  app.get("/gadgets", async (_request, reply) => {
    if (options.gadgets === undefined) return reply.code(404).send(roomTwinOff);
    if (options.locked?.() === true) return reply.code(423).send(gadgetsLocked);
    return reply.header("cache-control", "no-store").send(await options.gadgets.page(options.guest()));
  });

  for (const [method, unknown] of [
    ["PUT", gadgetUnknown],
    ["DELETE", gadgetNotPlaced],
  ] as const) {
    app.route<{ Params: { id: string }; Body: unknown }>({
      method,
      url: "/gadgets/:id",
      handler: async (request, reply) => {
        if (options.gadgets === undefined) return reply.code(404).send(roomTwinOff);
        if (options.locked?.() === true) return reply.code(423).send(gadgetsLocked);
        if (options.guest()) return reply.code(409).send(gadgetsGuest);
        const { id } = request.params;
        if (!gadgetIdPattern.test(id)) return reply.code(404).send(unknown);
        const [code, body] = placeAnswer(await (method === "PUT" ? options.gadgets.put(id, request.body) : options.gadgets.remove(id)), unknown);
        return reply.code(code).send(body);
      },
    });
  }
};
