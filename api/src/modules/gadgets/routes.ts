import type { FastifyPluginAsync } from "fastify";
import type { Caller } from "../../caller.js";
import { tokenFromHeader } from "../../token.js";
import { fromOwnPage } from "../settings/flip.js";
import { tidyName } from "../sensors/boards.js";
import type { Cable } from "./cable.js";
import { gadgetIdPattern, gadgetKinds, isGadgetKind, mostGadgets, type Gadget, type Gadgets } from "./gadgets.js";
import { askPattern, secretPattern, type Pairing } from "./pairing.js";
import { hubMs } from "./presses.js";
import { havePattern } from "./screen.js";

export const gadgetsCallers = { error: "Gadgets are read from the phone or with the hub's or Jarvis's token, never by the wall or any other token" };
export const gadgetsFromPhone = { error: "A gadget is let in, changed or removed only by a tap on the phone, from the hub's own page" };
export const gadgetsHubOnly = { error: "A gadget asks to join with the hub's own token from the server, never Jarvis's, the phone's or another gadget's" };
export const gadgetsGuest = { error: "The hub's in guest mode, so gadgets wait until that's off" };
export const gadgetsLocked = { error: "The hub is locked down, so gadgets wait until that's undone" };
export const gadgetOnly = { error: "Only a gadget's own token reads this" };
export const askShape = { error: `Send exactly { kind, name }: kind one of ${gadgetKinds.join(", ")}, name 1 to 40 characters` };
export const allowShape = { error: "Send { ask }, the ask the phone was shown, or { ask, code, kind, name } with the code, kind and name it was shown beside it" };
export const askChanged = { error: "That isn't the code, kind and name waiting under that ask, so nothing was allowed: look at what's waiting now" };
export const claimShape = { error: "Send exactly { ask, secret }: the two the ask was given" };
export const askGone = { error: "Nothing is waiting to join under that ask: it lasts two minutes and there is one at a time, so ask again" };
export const askWrong = { error: "That isn't the secret this ask was given" };
export const askWaiting = { error: "Waiting for the tap on the phone" };
export const gadgetsFull = { error: `There are already ${mostGadgets} gadgets, so remove one first` };
export const gadgetNotSaved = { error: "The gadgets couldn't be saved, so nothing was changed" };
export const joinNotSaved = { error: "The gadget couldn't be saved, so nothing joined and the ask is used up: ask again" };
export const gadgetUnknown = { error: "There's no gadget with that id" };
export const haveShape = { error: "have is the list a gadget's screen already holds: 1 to 8 of 0 to 9 and a to f, or left out" };

export type GadgetsOptions = { gadgets: Gadgets; pairing: Pairing; origins: readonly string[]; guest: () => boolean; locked: () => boolean; now?: () => Date; shownOf?: (gadget: Gadget) => object; more?: () => object; cable: Cable; mine?: (gadget: Gadget, query?: Readonly<Record<string, unknown>>) => object | Promise<object> };

function fields(body: unknown, keys: string): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  return Object.keys(body).sort().join(",") === keys ? (body as Record<string, unknown>) : null;
}

export function gadgetOf(gadgets: Gadgets, caller: Caller, authorization: string | undefined): Gadget | null {
  const bearer = tokenFromHeader(authorization);
  return caller !== "gadget" || bearer === undefined ? null : gadgets.whose(bearer);
}

export function refusedTap(options: Pick<GadgetsOptions, "origins" | "guest" | "locked">, caller: Caller, headers: Readonly<Record<string, string | string[] | undefined>>): { code: number; body: { error: string } } | null {
  if (caller !== "login" || !fromOwnPage(headers, options.origins, true)) return { code: 403, body: gadgetsFromPhone };
  if (options.locked()) return { code: 423, body: gadgetsLocked };
  if (options.guest()) return { code: 409, body: gadgetsGuest };
  return null;
}

export const gadgetsRoutes: FastifyPluginAsync<GadgetsOptions> = async (app, options) => {
  const { gadgets, pairing } = options;
  const now = options.now ?? (() => new Date());
  const shownOf = options.shownOf ?? ((gadget: Gadget) => gadget);

  app.get("/", async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(gadgetsCallers);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    reply.header("cache-control", "no-store");
    if (options.guest()) return { guest: true, gadgets: [], kinds: gadgetKinds, most: mostGadgets, asking: null };
    const waiting = request.caller === "login" ? pairing.waiting(now().getTime()) : null;
    return { gadgets: gadgets.list().map(shownOf), kinds: gadgetKinds, most: mostGadgets, asking: waiting, ...(gadgets.readable?.() === false ? { damaged: true } : {}), ...options.more?.() };
  });

  app.get<{ Querystring: Record<string, unknown> }>("/mine", { logLevel: "warn" }, async (request, reply) => {
    const gadget = gadgetOf(gadgets, request.caller, request.headers.authorization);
    if (gadget === null) return reply.code(403).send(gadgetOnly);
    const have = request.query.have;
    if (have !== undefined && (typeof have !== "string" || !havePattern.test(have))) return reply.code(400).send(haveShape);
    reply.header("cache-control", "no-store");
    const named = request.query.for !== undefined;
    const bare = named && request.query.mark === undefined && request.query.proof === undefined && have === undefined;
    const shown = !named ? gadget : bare ? options.cable.whose(gadget, request.query.for) : options.cable.asked(gadget, request.query);
    if ("code" in shown) return reply.code(shown.code).send(shown.body);
    if (bare) return reply.send({ id: shown.id, kind: shown.kind });
    const cabled = named ? [] : options.cable.names(gadget);
    const mine = { id: shown.id, name: shown.name, kind: shown.kind, ...(cabled.length === 0 ? {} : { cable: cabled }), ...(await options.mine?.(shown, request.query)) };
    return reply.header("hub-ms", hubMs()).send(mine);
  });

  app.post("/pair/ask", { bodyLimit: 1024 }, async (request, reply) => {
    if (request.caller !== "hub") return reply.code(403).send(gadgetsHubOnly);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    if (options.guest()) return reply.code(409).send(gadgetsGuest);
    const ask = fields(request.body, "kind,name");
    const name = tidyName(ask?.name);
    if (ask === null || !isGadgetKind(ask.kind) || name === null) return reply.code(400).send(askShape);
    if (gadgets.list().length >= mostGadgets) return reply.code(409).send(gadgetsFull);
    const made = pairing.ask({ kind: ask.kind, name }, now().getTime());
    app.log.info({ gadgets: { event: "asked", kind: ask.kind } }, "something on the server asked to join as a gadget, and waits for the tap on the phone");
    return reply.header("cache-control", "no-store").send(made);
  });

  app.post("/pair/allow", { bodyLimit: 1024 }, async (request, reply) => {
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const ask = fields(request.body, "ask") ?? fields(request.body, "ask,code,kind,name");
    if (ask === null || typeof ask.ask !== "string" || !askPattern.test(ask.ask)) return reply.code(400).send(allowShape);
    const saw = "code" in ask ? { code: ask.code, kind: ask.kind, name: ask.name } : undefined;
    if (saw !== undefined && (typeof saw.code !== "string" || typeof saw.kind !== "string" || typeof saw.name !== "string")) return reply.code(400).send(allowShape);
    const allowed = pairing.allow(ask.ask, now().getTime(), saw as { code: string; kind: string; name: string } | undefined);
    if (allowed === "changed") return reply.code(409).send(askChanged);
    if (!allowed) return reply.code(404).send(askGone);
    app.log.info({ gadgets: { event: "allowed" } }, "the phone's tap let a gadget join");
    return { allowed: true };
  });

  app.post("/pair/claim", { bodyLimit: 1024 }, async (request, reply) => {
    if (request.caller !== "hub") return reply.code(403).send(gadgetsHubOnly);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    const ask = fields(request.body, "ask,secret");
    if (ask === null || typeof ask.ask !== "string" || !askPattern.test(ask.ask) || typeof ask.secret !== "string" || !secretPattern.test(ask.secret)) return reply.code(400).send(claimShape);
    const claimed = pairing.claim(ask.ask, ask.secret, now().getTime());
    if (claimed === "unknown") return reply.code(404).send(askGone);
    if (claimed === "wrong") return reply.code(403).send(askWrong);
    if (claimed === "waiting") return reply.code(409).send(askWaiting);
    const added = await gadgets.add(claimed, now());
    if (added === "full") return reply.code(409).send(gadgetsFull);
    if (added === "not saved") return reply.code(500).send(joinNotSaved);
    return reply.code(201).header("cache-control", "no-store").send({ token: added.token, id: added.gadget.id });
  });

  app.post<{ Params: { id: string } }>("/:id/token", { bodyLimit: 64 }, async (request, reply) => {
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    if (!gadgetIdPattern.test(request.params.id)) return reply.code(404).send(gadgetUnknown);
    const token = await gadgets.reissue(request.params.id, now());
    if (token === "unknown") return reply.code(404).send(gadgetUnknown);
    if (token === "not saved") return reply.code(500).send(gadgetNotSaved);
    return reply.header("cache-control", "no-store").send({ gadget: gadgets.find(request.params.id), token });
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    if (!gadgetIdPattern.test(request.params.id)) return reply.code(404).send(gadgetUnknown);
    const removed = await gadgets.remove(request.params.id);
    if (removed === "unknown") return reply.code(404).send(gadgetUnknown);
    if (removed === "not saved") return reply.code(500).send(gadgetNotSaved);
    return { removed: request.params.id };
  });
};
