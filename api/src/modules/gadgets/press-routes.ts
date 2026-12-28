import type { FastifyPluginAsync } from "fastify";
import { buttonPattern, type SavedButtons } from "./buttons.js";
import type { Cable } from "./cable.js";
import { kindButtons, kindDefaults, type ButtonSet } from "./defaults.js";
import { gadgetIdPattern, type Gadget, type Gadgets } from "./gadgets.js";
import { barredFor, barredSaid, benchSaid, moves, neverWords, readRef, type Runners } from "./moves.js";
import { ownPad, padUnknown, type PadOptions } from "./pad-routes.js";
import { heldUpMs, hubMs, pressShape, readPress, type Presses } from "./presses.js";
import type { RefusedWords } from "./refused-words.js";
import { buttonLabels } from "./tags.js";
import { gadgetNotSaved, gadgetOf, gadgetOnly, gadgetsCallers, gadgetsGuest, gadgetsLocked, gadgetUnknown, refusedTap, type GadgetsOptions } from "./routes.js";

export const buttonShape = { error: "Send { press, hold, turn } or any of them: each is { move } with a move from GET /gadgets/moves that suits it, and with when the move takes something (a page, a scene, minutes, a percent or a playlist's spotify:playlist: address); turn is for a dial, a move that suits a dial, and never has with" };
export const buttonBarred = { error: benchSaid };
export const buttonUnknown = { error: "A button's name is up to 24 of a to z, 0 to 9 and dashes" };
export const buttonsFull = { error: "That gadget has as many changed buttons as it can: put one back to default first" };
export const liveShape = { error: "after is the seq the last answer gave, or left out" };
export const liveWaitMs = 25_000;

export type PressOptions = Pick<GadgetsOptions, "gadgets" | "origins" | "guest" | "locked"> & { presses: Presses; saved: SavedButtons; runners: Runners; cable: Cable; waitMs?: number; refusedWords?: RefusedWords; screen?: (gadget: Gadget) => Promise<object> | undefined };

export function readButtonSet(body: unknown): ButtonSet | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const one = body as Record<string, unknown>;
  if (Object.keys(one).some((key) => key !== "press" && key !== "hold" && key !== "turn")) return null;
  const press = one.press === undefined ? undefined : readRef(one.press, "press");
  const hold = one.hold === undefined ? undefined : readRef(one.hold, "hold");
  const turn = one.turn === undefined ? undefined : readRef(one.turn, "dial");
  if (press === null || hold === null || turn === null) return null;
  return { ...(press === undefined ? {} : { press }), ...(hold === undefined ? {} : { hold }), ...(turn === undefined ? {} : { turn }) };
}

export function movesView(runners: Runners) {
  return { moves: moves.map((move) => ({ id: move.id, name: move.name, suits: move.suits, ...(move.takes === undefined ? {} : { takes: move.takes }), group: move.group, there: runners.there(move.group), ...(move.notFor === undefined ? {} : { notFor: move.notFor }) })), never: neverWords };
}

export const pressRoutes: FastifyPluginAsync<PressOptions & PadOptions> = async (app, options) => {
  const { gadgets, pads, presses, saved } = options;
  const found = (id: string) => (gadgetIdPattern.test(id) ? gadgets.find(id) : null);

  app.post("/presses", { bodyLimit: 1024, logLevel: "warn" }, async (request, reply) => {
    const came = hubMs();
    const sender = gadgetOf(gadgets, request.caller, request.headers.authorization);
    if (sender === null) return reply.code(403).send(gadgetOnly);
    const press = readPress(request.body);
    if (press === null) return reply.code(400).send(pressShape);
    const { lead, ...own } = press;
    const gadget = lead === undefined ? sender : options.cable.pressed(sender, lead, own);
    if ("code" in gadget) return reply.code(gadget.code).send(gadget.body);
    const aged = { ...own, ago: own.ago + (lead === undefined ? heldUpMs(request.headers["sent-ms"], came) : lead.waited) };
    const run = () => presses.press(gadget, aged);
    const pressed = await (options.refusedWords?.during(gadget, aged, run) ?? run());
    const shown = { ...pressed, ...(await options.screen?.(gadget)) };
    return reply.header("cache-control", "no-store").header("hub-ms", hubMs()).send(shown);
  });

  app.get("/moves", async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(gadgetsCallers);
    return reply.header("cache-control", "no-store").send(movesView(options.runners));
  });

  app.get<{ Params: { id: string }; Querystring: { after?: string } }>("/:id/live", { logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(gadgetsCallers);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    if (options.guest()) return reply.code(409).send(gadgetsGuest);
    const gadget = found(request.params.id);
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    const after = request.query.after === undefined ? 0 : /^\d{1,12}$/.test(request.query.after) ? Number(request.query.after) : null;
    if (after === null) return reply.code(400).send(liveShape);
    const heard = await presses.wait(gadget.id, after, options.waitMs ?? liveWaitMs);
    if (options.locked() || options.guest() || gadgets.find(gadget.id) === null) return reply.header("cache-control", "no-store").send({ seq: after, presses: [], heardAt: null });
    return reply.header("cache-control", "no-store").send({ ...heard, heardAt: presses.heard(gadget.id).heardAt });
  });

  app.put<{ Params: { id: string; button: string }; Querystring: { pad?: unknown } }>("/:id/buttons/:button", { bodyLimit: 1024, logLevel: "warn" }, async (request, reply) => {
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const gadget = found(request.params.id);
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    if (!buttonPattern.test(request.params.button)) return reply.code(400).send(buttonUnknown);
    const set = readButtonSet(request.body);
    if (set === null) return reply.code(400).send(buttonShape);
    const barred = Object.values(set).find((ref) => barredFor(gadget.kind, ref.move, request.params.button));
    if (barred !== undefined) return reply.code(400).send({ error: barredSaid(gadget.kind, barred.move) });
    const pad = ownPad(pads, gadget, request.query.pad);
    if (pad === undefined) return reply.code(404).send(padUnknown);
    const done = pad === null ? await saved.set(gadget.id, request.params.button, set) : await pads.set(gadget.id, pad, request.params.button, set);
    if (done === "full") return reply.code(409).send(buttonsFull);
    if (done === "not saved") return reply.code(500).send(gadgetNotSaved);
    return { button: request.params.button, set, changed: true };
  });

  app.delete<{ Params: { id: string; button: string }; Querystring: { pad?: unknown } }>("/:id/buttons/:button", { logLevel: "warn" }, async (request, reply) => {
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const gadget = found(request.params.id);
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    if (!buttonPattern.test(request.params.button)) return reply.code(400).send(buttonUnknown);
    const pad = ownPad(pads, gadget, request.query.pad);
    if (pad === undefined) return reply.code(404).send(padUnknown);
    if ((pad === null ? await saved.clear(gadget.id, request.params.button) : await pads.clear(gadget.id, pad, request.params.button)) === "not saved") return reply.code(500).send(gadgetNotSaved);
    return { button: request.params.button, set: kindDefaults[gadget.kind].buttons[request.params.button] ?? null, changed: false };
  });

  app.delete<{ Params: { id: string }; Querystring: { pad?: unknown } }>("/:id/buttons", async (request, reply) => {
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const gadget = found(request.params.id);
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    const pad = ownPad(pads, gadget, request.query.pad);
    if (pad === undefined) return reply.code(404).send(padUnknown);
    if ((pad === null ? await saved.clear(gadget.id) : await pads.clear(gadget.id, pad)) === "not saved") return reply.code(500).send(gadgetNotSaved);
    return { buttons: kindDefaults[gadget.kind].buttons, changed: [] };
  });
};

export function shownGadget(presses: Presses, saved: SavedButtons) {
  return (gadget: Parameters<Presses["buttonsOf"]>[0]) => ({ ...gadget, ...presses.heard(gadget.id), buttons: presses.buttonsOf(gadget), changed: Object.keys(saved.of(gadget.id)), defaults: kindDefaults[gadget.kind].buttons, inMenu: kindDefaults[gadget.kind].inMenu, names: kindButtons[gadget.kind], labels: buttonLabels([...presses.heard(gadget.id).seen, ...Object.keys(saved.of(gadget.id))]), ...presses.padsOf(gadget) });
}
