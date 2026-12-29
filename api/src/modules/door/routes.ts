import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { fromOwnPage } from "../settings/flip.js";
import { cameFromHome } from "./home.js";
import type { By, Door, DoorView } from "./machine.js";
import { createAwayYes, type AwayYes } from "./yes.js";

export const doorBodyLimit = 1024;
export const doorOff = { error: "The door is switched off: set DOOR to on in api/.env" };
export const doorCallers = { error: "The door is read and moved from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const doorLocked = { error: "The hub is locked down, so the door doesn't open or close" };
export const doorGuest = { error: "In guest mode only the phone opens or closes the door" };
export const doorAway = { error: "You're away, so opening the door needs your yes on the phone", away: true };
export const doorAwayClose = { error: "The door only closes when you're at home: nobody is there to see the doorway" };
export const doorAwayMode = { error: "The hub is in away mode, so the door isn't closed by voice" };
export const doorAwayOpen = { error: "The hub is in away mode, so the door isn't opened by voice or by a tool: only the phone opens it then, with your yes" };
export const doorPhoneOnly = { error: "Only the phone's login can do that: Jarvis, the wall and Claude Code never can" };
export const doorSessions = { error: "Opening the door from away needs logins per device: set LOGIN_SESSIONS=on in api/.env and log in on the phone again" };
export const doorWrongYes = { error: "That yes has run out or doesn't match: ask again from the phone" };
export const doorShape = { error: "Send an empty JSON object, or { challenge } from POST /door/open/ask when you're away" };
export const doorClearShape = { error: "Send { \"yes\": \"clear\" }" };
export const doorCloseHub = { error: "The hub's own token never closes the door, so Claude Code can't, and Jarvis can't while he has no token of his own (JARVIS_API_TOKEN): close it from the phone at home" };
export const doorElsewhere = { error: "That didn't come from the hub's own page, so the door wasn't closed" };
export const doorNotKnown = { error: "The hub doesn't know where the door is yet, as after a restart: open it first, then it can be closed" };
export const doorSilent = { error: "The door's opener didn't answer" };
export const doorNotClear = { error: "The doorway isn't clear, so the door stays open" };
export const doorNoSensor = { error: "The doorway sensor isn't answering, so the door stays open" };
export const doorFaulted = { error: "The door stopped with a fault and won't close until you clear it on the phone, on the My room page" };
export const doorShut = { error: "The door is already closed" };
export const doorStill = { error: "The door isn't moving" };
export const doorNoFault = { error: "There's no fault to clear" };
export const doorNotSaved = { error: "The fault couldn't be cleared: it couldn't be saved" };

export type DoorOptions = { door?: Door; homeNet?: string | null; guest?: () => boolean; locked?: () => boolean; awayMode?: () => boolean; phoneLogin: (request: FastifyRequest) => Promise<string | null>; origins: readonly string[]; yes?: AwayYes; now?: () => Date; travelMs?: number };
export type DoorReply = DoorView & { away: boolean };

function fieldsOf(body: unknown): Record<string, unknown> | null {
  if (body === undefined || body === null) return {};
  return typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

export const doorRoutes: FastifyPluginAsync<DoorOptions> = async (app, options) => {
  const door = options.door;
  const yes = options.yes ?? createAwayYes();
  const now = options.now ?? (() => new Date());
  const allowed = (caller: string) => caller === "login" || caller === "hub" || caller === "jarvis";
  const guest = () => options.guest?.() === true;
  const locked = () => options.locked?.() === true;
  const away = (request: FastifyRequest) => (request.caller === "login" ? !cameFromHome(request.headers, options.homeNet ?? null) : options.awayMode?.() === true);
  const shown = (request: FastifyRequest, view: DoorView): DoorReply => ({ ...view, away: away(request) });
  const byOf = (request: FastifyRequest, remote: boolean): By => (request.caller === "login" ? (remote ? "away" : "phone") : request.caller === "jarvis" ? "voice" : "claude");

  app.get("/", async (request, reply) => {
    if (door === undefined) return reply.code(404).send(doorOff);
    if (!allowed(request.caller)) return reply.code(403).send(doorCallers);
    if (locked()) return reply.code(423).header("cache-control", "no-store").send(request.caller === "login" && door.view().moving ? { ...doorLocked, moving: true } : doorLocked);
    if (guest() && request.caller !== "login") return reply.code(409).send(doorGuest);
    return reply.header("cache-control", "no-store").send(shown(request, door.view()));
  });

  app.post("/open/ask", { bodyLimit: doorBodyLimit }, async (request, reply) => {
    if (door === undefined) return reply.code(404).send(doorOff);
    if (locked()) return reply.code(423).send(doorLocked);
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(doorPhoneOnly);
    const who = await options.phoneLogin(request);
    if (who === null) return reply.code(403).send(doorSessions);
    return reply.header("cache-control", "no-store").send(yes.ask(who, now()));
  });

  app.post("/open", { bodyLimit: doorBodyLimit }, async (request, reply) => {
    if (door === undefined) return reply.code(404).send(doorOff);
    if (!allowed(request.caller)) return reply.code(403).send(doorCallers);
    if (locked()) return reply.code(423).send(doorLocked);
    if (guest() && request.caller !== "login") return reply.code(409).send(doorGuest);
    const fields = fieldsOf(request.body);
    if (fields === null || Object.keys(fields).some((key) => key !== "challenge") || (fields.challenge !== undefined && typeof fields.challenge !== "string")) return reply.code(400).send(doorShape);
    if (request.caller !== "login" && away(request)) return reply.code(403).send(doorAwayOpen);
    if (request.caller === "login" && !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(doorPhoneOnly);
    const remote = request.caller === "login" && away(request);
    if (remote) {
      if (fields.challenge === undefined) return reply.code(409).send(doorAway);
      const who = await options.phoneLogin(request);
      if (who === null) return reply.code(403).send(doorSessions);
      if (!yes.take(who, fields.challenge as string, now())) return reply.code(403).send(doorWrongYes);
    }
    const opened = await door.open(byOf(request, remote));
    if (opened === "locked") return reply.code(423).send(doorLocked);
    if (opened === "silent") return reply.code(502).send(doorSilent);
    app.log.info({ door: { asked: "open", away: remote } }, "the door was opened");
    return shown(request, door.view());
  });

  app.post("/close", { bodyLimit: doorBodyLimit }, async (request, reply) => {
    if (door === undefined) return reply.code(404).send(doorOff);
    if (request.caller === "hub") return reply.code(403).send(doorCloseHub);
    if (!allowed(request.caller)) return reply.code(403).send(doorCallers);
    if (request.caller === "login" && !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(doorElsewhere);
    if (locked()) return reply.code(423).send(doorLocked);
    if (guest() && request.caller !== "login") return reply.code(409).send(doorGuest);
    if (away(request)) return reply.code(403).send(request.caller === "login" ? doorAwayClose : doorAwayMode);
    const closed = await door.close(byOf(request, false));
    if (closed === "locked") return reply.code(423).send(doorLocked);
    if (closed === "fault") return reply.code(409).send(doorFaulted);
    if (closed === "closed") return reply.code(409).send(doorShut);
    if (closed === "doorway") return reply.code(409).send(doorNotClear);
    if (closed === "sensor") return reply.code(409).send(doorNoSensor);
    if (closed === "unknown") return reply.code(409).send(doorNotKnown);
    if (closed === "opener") return reply.code(502).send(doorSilent);
    app.log.info({ door: { asked: "close" } }, "the door was asked to close");
    return shown(request, door.view());
  });

  app.post("/stop", { bodyLimit: doorBodyLimit }, async (request, reply) => {
    if (door === undefined) return reply.code(404).send(doorOff);
    if (!allowed(request.caller)) return reply.code(403).send(doorCallers);
    const stopped = await door.stop(byOf(request, away(request)));
    if (stopped === "still") return reply.code(409).send(doorStill);
    app.log.info({ door: { asked: "stop" } }, "the door was stopped");
    return locked() || (guest() && request.caller !== "login") ? { state: "stopped" } : shown(request, door.view());
  });

  app.post("/fault/clear", { bodyLimit: doorBodyLimit }, async (request, reply) => {
    if (door === undefined) return reply.code(404).send(doorOff);
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(doorPhoneOnly);
    if (locked()) return reply.code(423).send(doorLocked);
    const fields = fieldsOf(request.body);
    if (fields === null || Object.keys(fields).length !== 1 || fields.yes !== "clear") return reply.code(400).send(doorClearShape);
    const cleared = await door.clearFault();
    if (cleared === "none") return reply.code(409).send(doorNoFault);
    if (cleared === "silent") return reply.code(502).send(doorSilent);
    if (cleared === "unsaved") return reply.code(500).send(doorNotSaved);
    app.log.info({ door: { asked: "clear" } }, "the door's fault was cleared");
    return shown(request, door.view());
  });
};
