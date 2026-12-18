import type { FastifyPluginAsync } from "fastify";
import { isOfficeWhen, saidWhen, type OfficeDays, type OfficeWhen } from "./days.js";

export const bodyLimit = 1024;
export const officeOff = { error: "Office days are switched off" };
export const oneOffWrong = { error: "Send a JSON object with when, today or tomorrow, and office, true or false, and said: true when it is the word Phil said" };
export const notSaved = { error: "Couldn't save the one-off day" };

function oneOffOf(body: unknown, now: Date): { when: OfficeWhen; office: boolean } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => key !== "when" && key !== "office" && key !== "said") || (fields.said !== undefined && fields.said !== true)) return null;
  return isOfficeWhen(fields.when) && typeof fields.office === "boolean" ? { when: fields.said === true ? saidWhen(fields.when, now) : fields.when, office: fields.office } : null;
}

export const officeRoutes: FastifyPluginAsync<{ office?: OfficeDays; now?: () => Date; trainDays?: string[] }> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", { logLevel: "warn" }, async (_request, reply) => {
    if (options.office === undefined) return reply.code(404).send(officeOff);
    return reply.header("cache-control", "no-store").send(options.office.view(now()));
  });

  app.post("/one-off", { bodyLimit }, async (request, reply) => {
    if (options.office === undefined) return reply.code(404).send(officeOff);
    const at = now();
    const asked = oneOffOf(request.body, at);
    if (asked === null) return reply.code(400).send(oneOffWrong);
    try {
      const answer = await options.office.set(asked.when, asked.office, at);
      return { ...answer, trains: answer.day.office && (options.trainDays?.includes(answer.day.weekday) ?? false) };
    } catch {
      return reply.code(500).send(notSaved);
    }
  });
};
