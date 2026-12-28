import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { lockedBys, type Lockdown, type LockdownView } from "./lockdown.js";

export const bodyLimit = 1024;
export const switchedOff = { error: "Lockdown is switched off" };
export const phoneOnly = { error: "Only the phone's login can undo a lockdown: Jarvis, the wall and Claude Code never can" };
export const notLocked = { error: "The hub isn't locked down" };
export const wrongYes = { error: "That yes has run out or doesn't match: ask again from the phone" };
export const notSaved = { error: "The undo couldn't be saved, so the hub stays locked down" };
export const sessionsNeeded = { error: "Undoing a lockdown and setting its PIN need a login for each device: set LOGIN_SESSIONS to on in the hub's settings file on the server, restart the hub, then log in on the phone again" };
export const noPin = { error: "No undo PIN was set before the lockdown, so it can only be undone on the server" };
export const wrongPin = { error: "That PIN is wrong" };
export const pinShut = { error: "Too many wrong PINs: try again in 15 minutes" };
export const badPin = { error: "The PIN must be 6 to 12 digits" };
export const pinWhileLocked = { error: "The PIN can't be set while the hub is locked down" };
export const pinNotSaved = { error: "The PIN couldn't be saved" };

export type PhoneLogin = (request: FastifyRequest) => Promise<string | null>;

function fieldsOf(body: unknown): Record<string, unknown> | null {
  return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

export const lockdownRoutes: FastifyPluginAsync<{ lockdown?: Lockdown; phoneLogin: PhoneLogin; sessions: boolean; confirm?: boolean; now?: () => Date }> = async (app, options) => {
  const refused = options.sessions ? phoneOnly : sessionsNeeded;
  const now = options.now ?? (() => new Date());
  const kept = options.lockdown;
  const shown = (view: LockdownView): LockdownView | (LockdownView & { confirm: true }) => (options.confirm === true ? { ...view, confirm: true } : view);

  app.get("/", async (_request, reply) => {
    if (kept === undefined) return reply.code(404).send(switchedOff);
    return shown(kept.view());
  });

  app.post("/", { bodyLimit }, async (request, reply) => {
    if (kept === undefined) return reply.code(404).send(switchedOff);
    const fields = fieldsOf(request.body);
    const by = lockedBys.find((one) => one === fields?.by);
    if (fields === null || Object.keys(fields).some((key) => key !== "by") || by === undefined) return reply.code(400).send({ error: `Send a JSON object with by, one of ${lockedBys.join(", ")}` });
    const locked = await kept.lock(by, now());
    return { changed: locked.changed, saved: locked.saved, ...shown(locked.view) };
  });

  app.post("/undo/ask", { bodyLimit }, async (request, reply) => {
    if (kept === undefined) return reply.code(404).send(switchedOff);
    const who = await options.phoneLogin(request);
    if (who === null) return reply.code(403).send(refused);
    const asked = kept.askUndo(who, now());
    if (asked === null) return reply.code(409).send(notLocked);
    return asked;
  });

  app.post("/undo", { bodyLimit }, async (request, reply) => {
    if (kept === undefined) return reply.code(404).send(switchedOff);
    const who = await options.phoneLogin(request);
    if (who === null) return reply.code(403).send(refused);
    const fields = fieldsOf(request.body);
    if (fields === null || Object.keys(fields).some((key) => key !== "challenge" && key !== "pin") || typeof fields.challenge !== "string" || typeof fields.pin !== "string" || fields.pin.length > 12) return reply.code(400).send({ error: "Send a JSON object with challenge, from POST /lockdown/undo/ask, and pin" });
    const undone = await kept.undo(who, fields.challenge, fields.pin, now());
    if (undone === "not locked") return reply.code(409).send(notLocked);
    if (undone === "wrong") return reply.code(403).send(wrongYes);
    if (undone === "no pin") return reply.code(409).send(noPin);
    if (undone === "wrong pin") return reply.code(403).send(wrongPin);
    if (undone === "pin locked out") return reply.code(429).send(pinShut);
    if (undone === "not saved") return reply.code(500).send(notSaved);
    return shown(kept.view());
  });

  app.post("/pin", { bodyLimit }, async (request, reply) => {
    if (kept === undefined) return reply.code(404).send(switchedOff);
    const who = await options.phoneLogin(request);
    if (who === null) return reply.code(403).send(refused);
    const fields = fieldsOf(request.body);
    if (fields === null || Object.keys(fields).some((key) => key !== "pin" && key !== "oldPin") || typeof fields.pin !== "string" || (fields.oldPin !== undefined && (typeof fields.oldPin !== "string" || fields.oldPin.length > 12))) return reply.code(400).send({ error: "Send a JSON object with pin, and oldPin when changing it" });
    const set = await kept.setPin(fields.pin, typeof fields.oldPin === "string" ? fields.oldPin : null, now());
    if (set === "bad pin") return reply.code(400).send(badPin);
    if (set === "locked") return reply.code(409).send(pinWhileLocked);
    if (set === "wrong pin") return reply.code(403).send(wrongPin);
    if (set === "pin locked out") return reply.code(429).send(pinShut);
    if (set === "not saved") return reply.code(500).send(pinNotSaved);
    return shown(kept.view());
  });
};
