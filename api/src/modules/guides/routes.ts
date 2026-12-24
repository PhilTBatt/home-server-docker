import type { FastifyPluginAsync } from "fastify";
import { guideById } from "./guides.js";
import { isColour, moves, nothingOpen, type Move, type Walk } from "./walk.js";

export const lockedSay = "The house is locked down, so no walk-through is open";
export const guestSay = "Guest mode is on, so only the phone starts a walk-through";

export const mostSteps = 40;

export function isStepNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= mostSteps;
}

export const guideRoutes: FastifyPluginAsync<{ walk: Walk; guest: () => boolean; locked: () => boolean }> = async (app, options) => {
  const { walk } = options;
  const shut = (): boolean => options.locked();

  app.get("/", async (_request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    const open = walk.open();
    const after = open === null ? undefined : guideById(open.guide)?.steps[open.step];
    return { open, next: after === undefined ? null : { step: (open?.step ?? 0) + 1, say: after.say, done: after.done }, guides: walk.list() };
  });

  app.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    if (request.params.id === "open") return { open: walk.open() };
    const found = walk.list().find((one) => one.id === request.params.id);
    if (found === undefined) return reply.code(404).send({ error: "There's no walk-through by that name" });
    const guide = guideById(found.id);
    const open = walk.open();
    return { id: found.id, title: found.title, steps: (guide?.steps ?? []).map((step, index) => ({ step: index + 1, short: step.short, say: step.say, done: step.done })), at: open !== null && open.guide === found.id ? open.step : null };
  });

  app.post<{ Body: unknown }>("/open", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    if (options.guest() && request.caller !== "login") return reply.code(409).send({ error: guestSay });
    const body = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {};
    if (typeof body.guide !== "string" || body.guide.length < 1 || body.guide.length > 60) return reply.code(400).send({ error: "Send guide: the walk-through's name" });
    const started = walk.start(body.guide);
    if (started === null) return reply.code(404).send({ error: "There's no walk-through by that name", guides: walk.list() });
    return reply.code(201).send({ open: started.view, say: started.say });
  });

  app.post<{ Body: unknown }>("/open/move", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    const body = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {};
    if (typeof body.to !== "string" || !(moves as readonly string[]).includes(body.to)) return reply.code(400).send({ error: "Send to: next, back, again, where or step" });
    if (body.to === "step" ? !isStepNumber(body.step) : body.step !== undefined) return reply.code(400).send({ error: `step is a whole number from 1 to ${mostSteps}, sent only with to: step` });
    const moved = walk.move(body.to as Move, body.step as number | undefined);
    if (moved === null) return reply.code(404).send({ error: nothingOpen });
    return { open: moved.view, say: moved.say };
  });

  app.post<{ Body: unknown }>("/open/show", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    const body = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {};
    if (!isColour(body.colour)) return reply.code(400).send({ error: "Send colour: a wire colour" });
    if (body.pick !== undefined && (typeof body.pick !== "string" || body.pick.length > 80)) return reply.code(400).send({ error: "pick is a few words saying which wire" });
    const answer = walk.show(body.colour, body.pick as string | undefined);
    if (answer === null) return reply.code(404).send({ error: nothingOpen });
    if (answer.kind === "shown") return { shown: true, open: answer.view, say: answer.say };
    if (answer.kind === "ask") return { shown: false, ask: { colour: answer.colour, options: answer.options }, say: answer.say };
    return { shown: false, say: answer.say };
  });

  app.delete("/open", async (_request, reply) => {
    const closed = walk.close();
    if (closed === null) return reply.code(404).send({ error: nothingOpen });
    return { open: null, say: closed.say };
  });
};
