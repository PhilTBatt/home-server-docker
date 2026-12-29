import type { FastifyPluginAsync } from "fastify";
import type { WidgetAnswer } from "./widget.js";

export const widgetForPhone = { error: "The widget's picture is for the phone's own login only" };

export const widget: FastifyPluginAsync<{ read: (now: Date) => Promise<WidgetAnswer>; now?: () => Date }> = async (app, options) => {
  app.get("/", { logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(widgetForPhone);
    return reply.header("cache-control", "no-store").send(await options.read(options.now?.() ?? new Date()));
  });
};
