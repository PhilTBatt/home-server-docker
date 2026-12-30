import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { gadgetOf, refusedTap } from "../gadgets/routes.js";
import { notYourKey } from "../drive/who.js";
import type { GadgetKind, Gadgets } from "../gadgets/gadgets.js";
import { mostMoves, mostName, mostTakes, readDoes, readDrawn, readName, type AirMoves, type Change } from "./moves.js";

export const drawers: readonly GadgetKind[] = ["nunchuk"];
export const airCallers = { error: "Moves in the air are taught and read from the phone's login only" };
export const airDrawers = { error: "A move is drawn with the Nunchuk's own key, or from a page of the hub's you're logged in to" };
export const airOwnKind = { error: "A gadget may only send its own kind of move" };
export const airGuest = { error: "The hub's in guest mode, so moves wait until that's off" };
export const airLocked = { error: "The hub is locked down, so moves wait until that's undone" };
export const airUnknown = { error: "That move isn't there any more" };
export const airDrawnShape = { error: "Send exactly { v: 1, boot, n, from, every, felt }: felt is up to 200 of three whole numbers from -127 to 127" };
export const airNameShape = { error: `A move's name is 1 to ${String(mostName)} characters` };
export const airDoesShape = { error: "That isn't something a move can do: pick one from the list" };
export const airShape = { error: "Send { name, does }, { on } or { what: \"last\" or \"all\" }, whichever that one takes" };
export const airNameTaken = { error: "There's already a move called that" };
export const airFull = { error: `That's as many moves as there's room for (${String(mostMoves)}): delete one first` };
export const airTaught = { error: `That one has all ${String(mostTakes)} recordings it can keep: forget one first` };
export const airNotSaved = { error: "The hub couldn't save that, so nothing was changed" };

export type AirRoutesOptions = { air: AirMoves; gadgets: Gadgets; origins: readonly string[]; guest: () => boolean; locked: () => boolean };
type Named = { Params: { id: string } };

const fields = (body: unknown): Record<string, unknown> | null => (typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null);
const only = (body: Record<string, unknown>, ...keys: string[]): boolean => Object.keys(body).every((key) => keys.includes(key));

export const airMovesRoutes: FastifyPluginAsync<AirRoutesOptions> = async (app, options) => {
  const { air } = options;
  const open = { origins: options.origins, guest: () => false, locked: () => false };
  const shut = (): { code: number; body: { error: string } } | null => (options.locked() ? { code: 423, body: airLocked } : options.guest() ? { code: 409, body: airGuest } : null);
  const fromPhone = async (request: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    const refused = refusedTap(open, request.caller, request.headers);
    const no = refused === null ? shut() : { code: refused.code, body: airCallers };
    return no === null ? undefined : reply.code(no.code).send(no.body);
  };
  const answer = (reply: FastifyReply, done: Change, full = airFull) => {
    if (done === "unknown") return reply.code(404).send(airUnknown);
    if (done === "full") return reply.code(409).send(full);
    if (done === "name taken") return reply.code(409).send(airNameTaken);
    if (done === "not saved") return reply.code(500).send(airNotSaved);
    return reply.send(air.view());
  };
  app.addHook("onSend", async (_request, reply) => void reply.header("cache-control", "no-store"));

  app.post("/drawn", { bodyLimit: 8192, logLevel: "warn" }, async (request, reply) => {
    const gadget = gadgetOf(options.gadgets, request.caller, request.headers.authorization);
    if (gadget !== null && !drawers.includes(gadget.kind)) return reply.code(403).send(notYourKey);
    if (gadget === null && refusedTap(open, request.caller, request.headers) !== null) return reply.code(403).send(airDrawers);
    const no = shut();
    if (no !== null) return reply.code(no.code).send(no.body);
    const move = readDrawn(request.body);
    if (move === null) return reply.code(400).send(airDrawnShape);
    if (gadget !== null && move.from !== gadget.kind) return reply.code(403).send(airOwnKind);
    return air.drawn({ who: gadget?.id ?? `page-${move.boot}`, id: gadget?.id ?? "nunchuk", name: gadget?.name ?? "Nunchuk" }, move);
  });

  app.get("/", { logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(airCallers);
    const no = shut();
    return no === null ? air.view() : reply.code(no.code).send(no.body);
  });

  app.post("/", { bodyLimit: 1024, preHandler: fromPhone }, async (request, reply) => {
    const body = fields(request.body);
    if (body === null || !only(body, "name", "does") || body.does === undefined) return reply.code(400).send(airShape);
    const name = readName(body.name);
    if (name === null) return reply.code(400).send(airNameShape);
    const does = readDoes(body.does);
    return does === undefined ? reply.code(400).send(airDoesShape) : answer(reply, await air.add(name, does));
  });

  app.put<Named>("/:id", { bodyLimit: 1024, preHandler: fromPhone }, async (request, reply) => {
    const body = fields(request.body);
    if (body === null || !only(body, "name", "does") || Object.keys(body).length === 0) return reply.code(400).send(airShape);
    const name = body.name === undefined ? undefined : readName(body.name);
    if (name === null) return reply.code(400).send(airNameShape);
    const does = readDoes(body.does ?? null);
    if (does === undefined) return reply.code(400).send(airDoesShape);
    return answer(reply, await air.change(request.params.id, { ...(name === undefined ? {} : { name }), ...("does" in body ? { does } : {}) }));
  });

  app.delete<Named>("/:id", { preHandler: fromPhone }, async (request, reply) => answer(reply, await air.remove(request.params.id)));

  app.post<Named>("/:id/lesson", { bodyLimit: 256, preHandler: fromPhone, logLevel: "warn" }, async (request, reply) => {
    const body = fields(request.body);
    if (body === null || !only(body, "on") || typeof body.on !== "boolean") return reply.code(400).send(airShape);
    return answer(reply, air.lesson(request.params.id, body.on), airTaught);
  });

  app.post<Named>("/:id/forget", { bodyLimit: 256, preHandler: fromPhone }, async (request, reply) => {
    const body = fields(request.body);
    if (body === null || !only(body, "what") || (body.what !== "last" && body.what !== "all")) return reply.code(400).send(airShape);
    return answer(reply, await air.forget(request.params.id, body.what));
  });
};
