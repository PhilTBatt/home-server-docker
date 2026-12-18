import type { FastifyPluginAsync } from "fastify";
import type { Features } from "../../config.js";
import { isMorningBy, isOffWhen, MorningNotSaved, type Morning, type MorningBy, type OffWhen } from "./morning.js";
import type { NightlyView } from "../chores/nightly.js";
import { saidWhen } from "../office/days.js";

export const bodyLimit = 1024;
export const morningOff = { error: "The morning is switched off" };
export const morningByWrong = { error: "Send a JSON object with by, phone or voice" };
export const dayOffNotSaved = { error: "The day off couldn't be saved, so nothing was changed" };
export const morningOffWrong = { error: "Send a JSON object with when, today or tomorrow, and off, true or false, and said: true when it is the word Phil said" };

function offOf(body: unknown, now: Date): { when: OffWhen; off: boolean } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => key !== "when" && key !== "off" && key !== "said") || (fields.said !== undefined && fields.said !== true)) return null;
  return isOffWhen(fields.when) && typeof fields.off === "boolean" ? { when: fields.said === true ? saidWhen(fields.when, now) : fields.when, off: fields.off } : null;
}

function byOf(body: unknown): MorningBy | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => key !== "by")) return null;
  return isMorningBy(fields.by) ? fields.by : null;
}

export const morning: FastifyPluginAsync<{ features: Features; morning?: Morning; nightly?: (now: Date) => NightlyView; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", { logLevel: "warn" }, async (_request, reply) => {
    if (!options.features.morning || options.morning === undefined) return reply.code(404).send(morningOff);
    const at = now();
    return reply.header("cache-control", "no-store").send(options.nightly === undefined ? options.morning.view(at) : { ...options.morning.view(at), nightly: options.nightly(at) });
  });

  app.post("/off", { bodyLimit }, async (request, reply) => {
    if (!options.features.morning || options.morning === undefined) return reply.code(404).send(morningOff);
    const at = now();
    const asked = offOf(request.body, at);
    if (asked === null) return reply.code(400).send(morningOffWrong);
    try {
      const answer = await options.morning.setOff(asked.when, asked.off, at);
      return { changed: answer.changed, day: answer.day, view: answer.view };
    } catch (error) {
      if (error instanceof MorningNotSaved) return reply.code(500).send(dayOffNotSaved);
      throw error;
    }
  });

  for (const action of ["up", "snooze"] as const) {
    app.post(`/${action}`, { bodyLimit }, async (request, reply) => {
      if (!options.features.morning || options.morning === undefined) return reply.code(404).send(morningOff);
      const by = byOf(request.body);
      if (by === null) return reply.code(400).send(morningByWrong);
      const answer = action === "up" ? await options.morning.up(by, now()) : await options.morning.snooze(by, now());
      if ("refused" in answer) return reply.code(409).send({ error: answer.refused });
      return options.nightly === undefined ? answer.view : { ...answer.view, nightly: options.nightly(now()) };
    });
  }
};
