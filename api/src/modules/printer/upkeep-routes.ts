import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { phoneTap, printerCallers, printerFromPhone, printerGuest, printerLocked, printerOff } from "./routes.js";
import { intervalsChecked, intervalsNote } from "./upkeep-tasks.js";
import type { Upkeep, UpkeepView } from "./upkeep.js";

export const upkeepBodyLimit = 1024;
export const noSuchTask = { error: "The hub has no upkeep job with that name" };

export type UpkeepRouteOptions = { on: boolean; upkeep?: Upkeep; guest: () => boolean; locked: () => boolean; origins: readonly string[]; now?: () => number };

export const printerUpkeepRoutes: FastifyPluginAsync<UpkeepRouteOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const upkeep = options.upkeep;

  function refused(request: FastifyRequest, reply: FastifyReply, phone: boolean): boolean {
    if (!options.on || upkeep === undefined) {
      void reply.code(404).send(printerOff);
      return true;
    }
    const caller = request.caller;
    if (!phone && caller !== "login" && caller !== "hub" && caller !== "jarvis") {
      void reply.code(403).send(printerCallers);
      return true;
    }
    if (phone && !phoneTap(request, options.origins)) {
      void reply.code(403).send(printerFromPhone);
      return true;
    }
    if (options.locked()) {
      void reply.code(423).send(printerLocked);
      return true;
    }
    if (phone && options.guest()) {
      void reply.code(409).send(printerGuest);
      return true;
    }
    return false;
  }

  app.get("/upkeep", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, false) || upkeep === undefined) return reply;
    if (options.guest()) return { at: new Date(now()).toISOString(), guest: true, hours: 0, checked: intervalsChecked, note: intervalsNote, tasks: [] } satisfies UpkeepView;
    return upkeep.view();
  });

  app.post<{ Params: { id: string } }>("/upkeep/:id/done", { bodyLimit: upkeepBodyLimit }, async (request, reply) => {
    if (refused(request, reply, true) || upkeep === undefined) return reply;
    const task = /^[a-z-]{1,20}$/.test(request.params.id) ? await upkeep.done(request.params.id) : null;
    return task === null ? reply.code(404).send(noSuchTask) : { task, upkeep: upkeep.view() };
  });

  app.post<{ Params: { id: string } }>("/upkeep/:id/snooze", { bodyLimit: upkeepBodyLimit }, async (request, reply) => {
    if (refused(request, reply, true) || upkeep === undefined) return reply;
    const task = /^[a-z-]{1,20}$/.test(request.params.id) ? await upkeep.snooze(request.params.id) : null;
    return task === null ? reply.code(404).send(noSuchTask) : { task, upkeep: upkeep.view() };
  });
};
