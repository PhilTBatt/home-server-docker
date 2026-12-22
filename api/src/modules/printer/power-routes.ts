import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import type { Power } from "./power.js";
import { phoneTap, printerFromPhone, printerGuest, printerLocked, printerOff } from "./routes.js";

export const powerBodyLimit = 1024;
export const plugOff = { error: "The printer's plug is switched off" };
export const powerShape = { error: 'Send { on: true } or { on: false }; turning it off while the printer is hot or out of sight also needs confirm: "hot" or "unseen"' };
export const tickShape = { error: "Send { on: true } or { on: false }" };
export const notKept = { error: "The hub couldn't keep that" };

export type PowerRouteOptions = { on: boolean; power: Power | null; guest: () => boolean; locked: () => boolean; origins: readonly string[] };

function fieldsOf(body: unknown, allowed: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  return Object.keys(body).every((key) => allowed.includes(key)) ? (body as Record<string, unknown>) : null;
}

export const printerPowerRoutes: FastifyPluginAsync<PowerRouteOptions> = async (app, options) => {
  const power = options.power;

  function refused(request: FastifyRequest, reply: FastifyReply): boolean {
    if (!options.on) {
      void reply.code(404).send(printerOff);
      return true;
    }
    if (!phoneTap(request, options.origins)) {
      void reply.code(403).send(printerFromPhone);
      return true;
    }
    if (power === null) {
      void reply.code(404).send(plugOff);
      return true;
    }
    if (options.locked()) {
      void reply.code(423).send(printerLocked);
      return true;
    }
    if (options.guest()) {
      void reply.code(409).send(printerGuest);
      return true;
    }
    return false;
  }

  app.post("/power", { bodyLimit: powerBodyLimit }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply) || power === null) return reply;
    const body = fieldsOf(request.body, ["on", "confirm"]);
    if (body === null || typeof body.on !== "boolean" || !(body.confirm === undefined || body.confirm === "hot" || body.confirm === "unseen")) return reply.code(400).send(powerShape);
    const turned = await power.turn(body.on, body.confirm ?? null);
    if (!turned.ok) return reply.code(turned.code).send({ error: turned.line, ...(turned.confirm === undefined ? {} : { confirm: turned.confirm }) });
    app.log.warn({ printer: { event: body.on ? "power on" : "power off" } }, "the printer's plug was switched from the phone");
    return { on: body.on, power: power.view() };
  });

  app.post("/power/auto", { bodyLimit: powerBodyLimit }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply) || power === null) return reply;
    const body = fieldsOf(request.body, ["on"]);
    if (body === null || typeof body.on !== "boolean") return reply.code(400).send(tickShape);
    if (!(await power.setAuto(body.on))) return reply.code(500).send(notKept);
    return { power: power.view() };
  });

  app.post("/power/keep", { bodyLimit: powerBodyLimit }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply) || power === null) return reply;
    const body = fieldsOf(request.body, ["on"]);
    if (body === null || typeof body.on !== "boolean") return reply.code(400).send(tickShape);
    if (!(await power.setKeep(body.on))) return reply.code(500).send(notKept);
    return { power: power.view() };
  });
};
