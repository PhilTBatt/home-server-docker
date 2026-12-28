import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { withAside } from "../../aside.js";
import type { Features } from "../../config.js";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { modeNames } from "../modes/modes.js";
import { aheadMostMs, askedText, idPattern, kinds, mostReminders, RemindersNotSaved, repeats, type Asked, type Reminders } from "./reminders.js";

export const bodyLimit = 1024;

const isoTime = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/;
const plainKinds = kinds.filter((one) => one !== "ask");
const allowed = ["text", "at", "repeat", "urgent", "kind", "mode", "timer"];

export function readAsked(body: unknown, now: Date): Asked | { refused: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { refused: "Send a JSON object with text and at" };
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => !allowed.includes(key) && key !== "home")) return { refused: `Only ${allowed.join(", ")} are allowed` };
  const text = askedText(fields.text);
  if (text === null) return { refused: "text must be 1 to 200 characters of plain text" };
  if (fields.kind === "ask") return readLater(fields, text, now);
  if (fields.home !== undefined) return { refused: "home is only for kind ask" };
  if (fields.kind === "office" || fields.kind === "home") return readWaiting(fields, fields.kind, text);
  if (typeof fields.at !== "string" || !isoTime.test(fields.at) || !Number.isFinite(Date.parse(fields.at))) return { refused: "at must be a time like 2026-01-31T07:00:00Z" };
  const at = new Date(Date.parse(fields.at));
  if (at.getTime() <= now.getTime()) return { refused: "at must be in the future" };
  if (at.getTime() - now.getTime() > aheadMostMs) return { refused: "at can be at most a year ahead" };
  const repeat = fields.repeat === undefined || fields.repeat === null ? null : repeats.find((one) => one === fields.repeat);
  if (repeat === undefined) return { refused: `repeat must be null or one of ${repeats.join(", ")}` };
  if (fields.urgent !== undefined && typeof fields.urgent !== "boolean") return { refused: "urgent must be true or false" };
  const kind = fields.kind === undefined ? "reminder" : plainKinds.find((one) => one === fields.kind);
  if (kind === undefined) return { refused: `kind must be one of ${plainKinds.join(", ")}` };
  if (kind !== "mode" && fields.mode !== undefined) return { refused: "mode is only for kind mode" };
  const mode = kind === "mode" ? modeNames.find((one) => one === fields.mode) : null;
  if (mode === undefined) return { refused: `mode must be one of ${modeNames.join(", ")}` };
  if (kind === "mode" && fields.urgent === true) return { refused: "A timed mode switch can't be urgent" };
  if (fields.timer !== undefined && typeof fields.timer !== "boolean") return { refused: "timer must be true or false" };
  if (fields.timer === true && kind === "mode") return { refused: "A timed mode switch can't be a timer" };
  if (fields.timer === true && repeat !== null) return { refused: "A timer can't repeat" };
  return { text, at, repeat, urgent: fields.urgent === true, kind, mode, ...(fields.timer === true ? { timer: true as const } : {}) };
}

function readLater(fields: Record<string, unknown>, text: string, now: Date): Asked | { refused: string } {
  for (const key of ["repeat", "urgent", "mode", "timer"]) if (fields[key] !== undefined && fields[key] !== null && fields[key] !== false) return { refused: "Something to do later goes off once: it can't repeat, be urgent, be a timer or switch a mode" };
  if (fields.home !== undefined && fields.home !== true) return { refused: "home must be true, or left out for a time" };
  const home = fields.home === true;
  if (home && fields.at !== undefined && fields.at !== null) return { refused: "Give at or home: true, not both" };
  if (home) return { text, at: null, repeat: null, urgent: false, kind: "ask", mode: null, home: true };
  if (typeof fields.at !== "string" || !isoTime.test(fields.at) || !Number.isFinite(Date.parse(fields.at))) return { refused: "Give at, a time like 2026-01-31T07:00:00Z, or home: true to wait for you to get home" };
  const at = new Date(Date.parse(fields.at));
  if (at.getTime() <= now.getTime()) return { refused: "at must be in the future" };
  if (at.getTime() - now.getTime() > aheadMostMs) return { refused: "at can be at most a year ahead" };
  return { text, at, repeat: null, urgent: false, kind: "ask", mode: null };
}

function readWaiting(fields: Record<string, unknown>, kind: "office" | "home", text: string): Asked | { refused: string } {
  if (fields.at !== undefined && fields.at !== null) return { refused: "at isn't for kind office or home: they go off on your next office day or when you get home" };
  if (fields.repeat !== undefined && fields.repeat !== null) return { refused: "A next-office-day or when-I'm-home reminder goes off once, so it can't repeat" };
  if (fields.mode !== undefined) return { refused: "mode is only for kind mode" };
  if (fields.urgent !== undefined && typeof fields.urgent !== "boolean") return { refused: "urgent must be true or false" };
  return { text, at: null, repeat: null, urgent: fields.urgent === true, kind, mode: null };
}

export const reminderNotSaved = { error: "The reminder couldn't be saved, so nothing was changed" };

async function savedOr(reply: FastifyReply, change: () => Promise<unknown>): Promise<unknown> {
  try {
    return await change();
  } catch (error) {
    if (error instanceof RemindersNotSaved) return reply.code(500).send(reminderNotSaved);
    throw error;
  }
}

export const reminders: FastifyPluginAsync<{ features: Features; reminders?: Reminders; now?: () => Date }> = async (app, options) => {
  const switchedOff = { error: "Reminders are switched off: they need NTFY_TOPIC in api/.env" };
  const now = options.now ?? (() => new Date());
  const badId = { error: "id must be a reminder's id from GET /reminders" };
  const missing = { error: "No reminder with that id" };

  app.get("/", async (_request, reply) => {
    if (!options.features.reminders || options.reminders === undefined) return reply.code(404).send(switchedOff);
    return { most: mostReminders, reminders: options.reminders.list(), ...withAside(await options.reminders.aside?.()) };
  });

  app.post("/", { bodyLimit }, async (request, reply) => {
    if (!options.features.reminders || options.reminders === undefined) return reply.code(404).send(switchedOff);
    const at = now();
    const asked = readAsked(request.body, at);
    if ("refused" in asked) return reply.code(400).send({ error: asked.refused });
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    const { reminders } = options;
    return savedOr(reply, async () => {
      const added = await reminders.add(asked, at, own);
      if ("refused" in added) return reply.code(409).send({ error: added.refused });
      return added.added;
    });
  });

  app.get<{ Querystring: { after?: string } }>("/due", { logLevel: "warn" }, async (request, reply) => {
    if (!options.features.reminders || options.reminders === undefined) return reply.code(404).send(switchedOff);
    const after = request.query.after ?? "0";
    if (!/^\d{1,15}$/.test(after)) return reply.code(400).send({ error: "after must be a whole number from 0, the seq of the last answer" });
    return options.reminders.due(Number(after));
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (!options.features.reminders || options.reminders === undefined) return reply.code(404).send(switchedOff);
    if (!idPattern.test(request.params.id)) return reply.code(400).send(badId);
    const { reminders } = options;
    return savedOr(reply, async () => {
      if (!(await reminders.cancel(request.params.id, now()))) return reply.code(404).send(missing);
      return { cancelled: request.params.id };
    });
  });

  app.post<{ Params: { id: string } }>("/:id/snooze", { bodyLimit }, async (request, reply) => {
    if (!options.features.reminders || options.reminders === undefined) return reply.code(404).send(switchedOff);
    if (!idPattern.test(request.params.id)) return reply.code(400).send(badId);
    const body = request.body;
    const minutes = typeof body === "object" && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 ? (body as Record<string, unknown>).minutes : undefined;
    if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 1 || minutes > 240) return reply.code(400).send({ error: "Send only minutes, a whole number from 1 to 240" });
    const { reminders } = options;
    return savedOr(reply, async () => {
      const snoozed = await reminders.snooze(request.params.id, minutes, now());
      if (snoozed === null) return reply.code(404).send(missing);
      if ("refused" in snoozed) return reply.code(409).send({ error: snoozed.refused });
      return snoozed.snoozed;
    });
  });

  app.post<{ Params: { id: string } }>("/:id/done", async (request, reply) => {
    if (!options.features.reminders || options.reminders === undefined) return reply.code(404).send(switchedOff);
    if (!idPattern.test(request.params.id)) return reply.code(400).send(badId);
    const { reminders } = options;
    return savedOr(reply, async () => {
      const done = await reminders.done(request.params.id, now());
      if (done === null) return reply.code(404).send(missing);
      return done.done === null ? { done: request.params.id, removed: true } : { done: request.params.id, removed: false, next: done.done.at };
    });
  });
};
