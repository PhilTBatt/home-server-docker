import type { FastifyPluginAsync } from "fastify";
import type { Gadget } from "./gadgets.js";
import { gadgetIdPattern } from "./gadgets.js";
import { mostTold, padIdPattern, type Pads, type Told } from "./pads.js";
import { cleanFrom, mostFromChars } from "./presses.js";
import { gadgetNotSaved, gadgetOf, gadgetOnly, gadgetUnknown, refusedTap, type GadgetsOptions } from "./routes.js";

export const toldShape = { error: `Send exactly { pads } with up to ${mostTold} of { from, name }: from is the name its presses carry, name the one the controller gives itself` };
export const toldByPads = { error: "Only the service that reads game controllers says which are plugged in" };
export const padUnknown = { error: "There's no controller with that id" };
export const padConnected = { error: "That controller is plugged in now, so it would come straight back: unplug it first" };

export type PadOptions = { pads: Pads };

export function readTold(body: unknown): Told[] | null {
  if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).join(",") !== "pads") return null;
  const { pads } = body as { pads: unknown };
  if (!Array.isArray(pads) || pads.length > mostTold) return null;
  const list: Told[] = [];
  for (const one of pads as unknown[]) {
    if (typeof one !== "object" || one === null || Object.keys(one).sort().join(",") !== "from,name") return null;
    const { from, name } = one as Record<string, unknown>;
    if (![from, name].every((said) => typeof said === "string" && said.length <= mostFromChars * 8)) return null;
    list.push({ from: cleanFrom(from) ?? "", name: cleanFrom(name) ?? "" });
  }
  return list;
}

export function ownPad(pads: Pads, gadget: Gadget, id: unknown): string | null | undefined {
  if (id === undefined) return null;
  return typeof id === "string" && padIdPattern.test(id) && pads.of(gadget.id, id) !== null ? id : undefined;
}

export const padRoutes: FastifyPluginAsync<Pick<GadgetsOptions, "gadgets" | "origins" | "guest" | "locked"> & PadOptions> = async (app, options) => {
  const { gadgets, pads } = options;

  app.post("/pads", { bodyLimit: 16_384, logLevel: "warn" }, async (request, reply) => {
    const gadget = gadgetOf(gadgets, request.caller, request.headers.authorization);
    if (gadget === null) return reply.code(403).send(gadgetOnly);
    if (gadget.kind !== "pad") return reply.code(403).send(toldByPads);
    const list = readTold(request.body);
    if (list === null) return reply.code(400).send(toldShape);
    pads.told(gadget.id, list, !options.locked());
    return reply.header("cache-control", "no-store").send({ ok: true });
  });

  app.delete<{ Params: { id: string; pad: string } }>("/:id/pads/:pad", async (request, reply) => {
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const gadget = gadgetIdPattern.test(request.params.id) ? gadgets.find(request.params.id) : null;
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    const done = await pads.forget(gadget.id, request.params.pad);
    if (done === "unknown") return reply.code(404).send(padUnknown);
    if (done === "connected") return reply.code(409).send(padConnected);
    if (done === "not saved") return reply.code(500).send(gadgetNotSaved);
    return { forgotten: request.params.pad };
  });
};
