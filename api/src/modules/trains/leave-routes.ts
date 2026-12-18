import type { FastifyPluginAsync } from "fastify";
import type { TramLeg } from "../trams/legs.js";
import type { LeaveNudge } from "./leave.js";

export const leaveRoute: FastifyPluginAsync<{ nudge?: LeaveNudge; now?: () => Date; tram?: (train: string | null) => Promise<TramLeg | null> }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.nudge === undefined) return reply.code(404).send({ error: "The leave-now nudge is switched off: it needs TRAIN_ALERTS=on, LEAVE_TRAIN and LEAVE_WALK_MINUTES in api/.env" });
    const view = options.nudge.view(options.now?.() ?? new Date());
    if (options.tram === undefined) return view;
    return { ...view, tram: await options.tram(view.train).catch(() => null) };
  });
};
