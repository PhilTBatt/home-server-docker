import type { FastifyPluginAsync } from "fastify";
import type { LeaveNudge } from "./leave.js";

export const leaveRoute: FastifyPluginAsync<{ nudge?: LeaveNudge; now?: () => Date }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.nudge === undefined) return reply.code(404).send({ error: "The leave-now nudge is switched off" });
    return options.nudge.view(options.now?.() ?? new Date());
  });
};
