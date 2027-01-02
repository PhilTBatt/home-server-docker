import type { FastifyPluginAsync } from "fastify";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { gadgetUnknown, gadgetsGuest, gadgetsLocked } from "../gadgets/routes.js";
import { gadgetIdPattern } from "../gadgets/gadgets.js";
import { roomGadgetsBroken, roomGadgetsCouldNotRead, type PlaceResult, type RoomGadgets } from "./gadgets.js";
import { importHelp } from "./import.js";
import type { RoomLiveReader } from "./live.js";
import { looksHelp, roomLooksBroken, roomLooksCouldNotRead } from "./looks.js";
import { roomTwinBroken, roomTwinCouldNotRead, type BringResult, type LooksResult, type RoomTwin, type SaveResult } from "./roomtwin.js";
import { isLayoutId, layoutHelp, mostLayouts, pickHelp, roomHelp, roomTwinOff, spotHelp } from "./settings.js";

export const noLayout = { error: "There's no layout with that id" };
export const roomTwinNotRead = { error: "The 3D room couldn't be read just now, so nothing was changed" };
export const roomTwinDamaged = { error: "The file your 3D room is in is damaged, so it isn't shown or changed. It's been left as it is until api/data/room-twin.json is put right or back from a backup", damaged: true };
export const roomGadgetsNotRead = { error: "Where your gadgets are in the 3D room couldn't be read just now, so nothing was changed" };
export const roomGadgetsDamaged = { error: "The file saying where your gadgets are in the 3D room is damaged, so it isn't shown or changed. It's been left as it is until api/data/room-gadgets.json is put right or back from a backup", damaged: true };
export const roomLooksNotRead = { error: "The 3D room's colours couldn't be read just now, so nothing was changed" };
export const roomLooksDamaged = { error: "The file your 3D room's colours are in is damaged, so they aren't shown or changed. It's been left as it is until api/data/room-looks.json is put right or back from a backup", damaged: true };
export const noItem = { error: "There's nothing with that id in that layout" };
export const roomLocked = { error: "The hub is locked down, so the 3D room waits until that's undone" };
export const roomGuest = { error: "The hub's in guest mode, so a room isn't brought in until that's off" };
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

function looksAnswer(result: LooksResult): [number, unknown] {
  if (result === "ok") return [200, { ok: true }];
  if (result === "bad") return [400, { error: looksHelp }];
  if (result === "unknown") return [404, noLayout];
  if (result === "no item") return [404, noItem];
  return [500, { error: "The 3D room's colours couldn't be saved" }];
}

function bringAnswer({ result, id, free }: BringResult): [number, unknown] {
  if (result === "ok") return [200, { ok: true, id }];
  if (result === "bad") return [400, { error: importHelp }];
  if (result === "full") return [409, { error: `There isn't space for all of them, so none were added: the 3D room holds up to ${mostLayouts} layouts and has space for ${free === 0 ? "no" : free} more. Delete some first`, free }];
  return [500, { error: "The 3D room couldn't be saved, so nothing was brought in" }];
}

export const roomTwinRoutes: FastifyPluginAsync<{ roomTwin?: RoomTwin; gadgets?: RoomGadgets; live?: RoomLiveReader; guest: () => boolean; locked?: () => boolean }> = async (app, options) => {
  app.setErrorHandler((error: Error, _request, reply) => {
    if (error.message === roomTwinBroken) return reply.code(500).send(roomTwinDamaged);
    if (error.message === roomTwinCouldNotRead) return reply.code(500).send(roomTwinNotRead);
    if (error.message === roomGadgetsBroken) return reply.code(500).send(roomGadgetsDamaged);
    if (error.message === roomGadgetsCouldNotRead) return reply.code(500).send(roomGadgetsNotRead);
    if (error.message === roomLooksBroken) return reply.code(500).send(roomLooksDamaged);
    if (error.message === roomLooksCouldNotRead) return reply.code(500).send(roomLooksNotRead);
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

  app.get("/live", { logLevel: "warn" }, async (_request, reply) => {
    if (options.live === undefined) return reply.code(404).send(roomTwinOff);
    if (options.locked?.() === true) return reply.code(423).send(roomLocked);
    return reply.header("cache-control", "no-store").send(await options.live.read({ guest: options.guest(), locked: false }));
  });

  app.put<{ Body: unknown }>("/looks", async (request, reply) => {
    if (options.roomTwin === undefined) return reply.code(404).send(roomTwinOff);
    const [code, body] = looksAnswer(await options.roomTwin.looks(request.body));
    return reply.code(code).send(body);
  });

  app.post<{ Body: unknown }>("/import", async (request, reply) => {
    if (options.roomTwin === undefined) return reply.code(404).send(roomTwinOff);
    if (options.locked?.() === true) return reply.code(423).send(roomLocked);
    if (options.guest()) return reply.code(409).send(roomGuest);
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    const [code, body] = bringAnswer(await options.roomTwin.bring(request.body, own));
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
