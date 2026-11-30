import type { FastifyPluginAsync } from "fastify";
import { isDayChoice, type DayChoice, type DayMap } from "./daymap.js";

export const dayMapOff = { error: "The day map is switched off: set DAY_MAP to on in api/.env, with LOCATION=on" };
export const notADay = { error: "Ask for day=today or day=yesterday" };

function choiceOf(query: unknown): DayChoice | null {
  const day = typeof query === "object" && query !== null ? (query as Record<string, unknown>).day : undefined;
  if (day === undefined || day === "") return "today";
  return isDayChoice(day) ? day : null;
}

export const dayMapRoutes: FastifyPluginAsync<{ dayMap?: DayMap; guest: () => boolean }> = async (app, options) => {
  app.get("/daymap", async (request, reply) => {
    if (options.dayMap === undefined) return reply.code(404).send(dayMapOff);
    const choice = choiceOf(request.query);
    if (choice === null) return reply.code(400).send(notADay);
    reply.header("cache-control", "no-store");
    if (options.guest()) return { kind: "daymap", guest: true, day: choice };
    return options.dayMap.read(choice);
  });

  app.get("/daymap/summary", async (request, reply) => {
    if (options.dayMap === undefined) return reply.code(404).send(dayMapOff);
    const choice = choiceOf(request.query);
    if (choice === null) return reply.code(400).send(notADay);
    reply.header("cache-control", "no-store");
    if (options.guest()) return { guest: true, day: choice };
    return options.dayMap.summary(choice);
  });
};
