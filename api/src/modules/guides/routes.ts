import type { FastifyPluginAsync } from "fastify";
import { guideById } from "./guides.js";
import { isColour, moves, nothingOpen, type Move, type Moved, type Walk, type WalkView } from "./walk.js";

export const lockedSay = "The house is locked down, so no walk-through is open";
export const guestSay = "Guest mode is on, so only the phone starts a walk-through";

export const guestTitle = "A PC build";
export const mostSteps = 40;

export function isStepNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= mostSteps;
}

export type GuideOptions = { walk: Walk; guest: () => boolean; locked: () => boolean; others?: (name: string) => Promise<Moved | null>; elsewhere?: (asked: { to: Move; step?: number }, caller: string) => Promise<{ say: string; stop: string } | null>; openWall?: (caller: string) => string };

export const guideRoutes: FastifyPluginAsync<GuideOptions> = async (app, options) => {
  const { walk } = options;
  const shut = (): boolean => options.locked();
  const nameless = (open: WalkView): boolean => options.guest() && open.guide.startsWith("pc-");
  const shown = (open: WalkView | null): WalkView | null => (open !== null && nameless(open) ? { ...open, title: guestTitle, show: { ...open.show, name: guestTitle } } : open);
  const spoken = ({ view, say }: Moved): string => (nameless(view) && say.startsWith(view.title) ? `${guestTitle}${say.slice(view.title.length)}` : say);

  app.get("/", async (_request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    return { open: shown(walk.open()), next: walk.next(), guides: walk.list() };
  });

  app.get<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    if (request.params.id === "open") return { open: shown(walk.open()) };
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
    const started = walk.start(body.guide) ?? (await options.others?.(body.guide)) ?? null;
    if (started === null) return reply.code(404).send({ error: "There's no walk-through by that name", guides: walk.list() });
    options.openWall?.(request.caller);
    return reply.code(201).send({ open: shown(started.view), say: spoken(started) });
  });

  app.post<{ Body: unknown }>("/open/move", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    const body = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {};
    if (typeof body.to !== "string" || !(moves as readonly string[]).includes(body.to)) return reply.code(400).send({ error: "Send to: next, back, again, where, step, apart or together" });
    if (body.to === "step" ? !isStepNumber(body.step) : body.step !== undefined) return reply.code(400).send({ error: `step is a whole number from 0 (the parts) to ${mostSteps}, sent only with to: step` });
    const moved = walk.move(body.to as Move, body.step as number | undefined);
    if (moved !== null) return { open: shown(moved.view), say: spoken(moved) };
    const other = (await options.elsewhere?.({ to: body.to as Move, ...(body.step === undefined ? {} : { step: body.step as number }) }, request.caller)) ?? null;
    return other === null ? reply.code(404).send({ error: nothingOpen }) : { open: shown(walk.open()), say: other.say, stop: other.stop };
  });

  app.post<{ Body: unknown }>("/open/show", async (request, reply) => {
    if (shut()) return reply.code(423).send({ error: lockedSay });
    const body = typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {};
    if (!isColour(body.colour)) return reply.code(400).send({ error: "Send colour: a wire colour" });
    if (body.pick !== undefined && (typeof body.pick !== "string" || body.pick.length > 80)) return reply.code(400).send({ error: "pick is a few words saying which wire" });
    const answer = walk.show(body.colour, body.pick as string | undefined);
    if (answer === null) return reply.code(404).send({ error: nothingOpen });
    if (answer.kind === "shown") return { shown: true, open: shown(answer.view), say: answer.say };
    if (answer.kind === "ask") return { shown: false, ask: { colour: answer.colour, options: answer.options }, say: answer.say };
    return { shown: false, say: answer.say };
  });

  app.delete("/open", async (_request, reply) => {
    const closed = walk.close();
    if (closed === null) return reply.code(404).send({ error: nothingOpen });
    return { open: null, say: closed.say };
  });
};
