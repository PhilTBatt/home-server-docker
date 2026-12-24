import type { FastifyPluginAsync } from "fastify";
import { throughProxy } from "../../proxy.js";
import { emailLanes, jarvisFailures, mailIn, type EmailDesk, type EmailLane, type JarvisFailure } from "./desk.js";
import { emailFromServer } from "./routes.js";
import { workIdPattern } from "./shapes.js";
import type { EmailWork } from "./types.js";

export const emailNextWaitMs = 20_000;
export const emailSweepMs = 5_000;
export const emailAnswerLimit = 48 * 1024;
export const mostCostUsd = 5;

export const emailDeskOff = { error: "Reading email with Claude is switched off: set EMAIL_READER to on in api/.env" };
export const emailForJarvis = { error: "Only Jarvis, with his own token, takes email work and answers it: it's his Claude key that reads" };
export const emailLaneShape = { error: "Ask with lane=quick or lane=slow, and nothing else" };
export const emailAnswerShape = { error: "Send { answer } or { failed } as one of the fixed words, with { costEstimateUsd } as a number or null" };
export const noSuchEmailWork = { error: "There's no such email work waiting" };
export const emailDeskShut = { guest: { status: 409, error: "The hub's in guest mode, so no email is read" }, locked: { status: 423, error: "The hub is locked down, so no email is read and nothing goes to Claude" } } as const;

export type EmailDeskRouteOptions = { on: boolean; desk: EmailDesk; now?: () => number; waitMs?: number; sweepMs?: number };

type AnswerBody = { answer: unknown; costEstimateUsd: number | null } | { failed: JarvisFailure; costEstimateUsd: number | null };

export function readAnswerBody(value: unknown): AnswerBody | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const keys = Object.keys(body).sort().join(",");
  const cost = body.costEstimateUsd;
  if (cost !== null && !(typeof cost === "number" && Number.isFinite(cost) && cost >= 0 && cost <= mostCostUsd)) return null;
  if (keys === "answer,costEstimateUsd") return { answer: body.answer, costEstimateUsd: cost };
  const failed = jarvisFailures.find((one) => one === body.failed);
  return keys === "costEstimateUsd,failed" && failed !== undefined ? { failed, costEstimateUsd: cost } : null;
}

export const emailDeskRoutes: FastifyPluginAsync<EmailDeskRouteOptions> = async (app, options) => {
  const { desk } = options;
  const on = options.on === true;
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? emailNextWaitMs;
  const closing = new AbortController();

  if (on) {
    const sweeping = setInterval(() => desk.sweep(now()), options.sweepMs ?? emailSweepMs);
    sweeping.unref();
    app.addHook("onClose", async () => {
      clearInterval(sweeping);
      closing.abort();
    });
  }
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addHook("preHandler", async (request, reply) => {
    if (!on) return reply.code(404).send(emailDeskOff);
    if (request.caller !== "jarvis") return reply.code(403).send(emailForJarvis);
    if (throughProxy(request.raw)) return reply.code(403).send(emailFromServer);
  });

  const dropped = (): boolean => {
    const why = desk.shut();
    if (why === null) return false;
    const count = desk.clear(why);
    if (count > 0) app.log.info({ email: { event: "dropped", why, count } }, "email work was dropped unsent");
    return true;
  };
  const handedOver = (work: EmailWork, lane: EmailLane): EmailWork => {
    app.log.info({ email: { event: "taken", lane, kind: work.kind, mail: mailIn(work) } }, "Jarvis took email work");
    return work;
  };

  app.get<{ Querystring: Record<string, unknown> }>("/next", { logLevel: "warn", exposeHeadRoute: false }, async (request, reply) => {
    const lane = emailLanes.find((one) => one === request.query.lane);
    if (lane === undefined || Object.keys(request.query).length !== 1) return reply.code(400).send(emailLaneShape);
    desk.polled(now());
    if (dropped()) return reply.code(204).send();
    const ready = desk.take(lane, now());
    if (ready !== null) return handedOver(ready, lane);
    const gone = new AbortController();
    reply.raw.once("close", () => gone.abort());
    await desk.waitForWork(lane, waitMs, AbortSignal.any([gone.signal, closing.signal]));
    if (gone.signal.aborted || closing.signal.aborted || dropped()) return reply.code(204).send();
    const taken = desk.take(lane, now());
    return taken === null ? reply.code(204).send() : handedOver(taken, lane);
  });

  app.post<{ Params: { id: string } }>("/work/:id", { logLevel: "warn", bodyLimit: emailAnswerLimit }, async (request, reply) => {
    desk.polled(now());
    const why = desk.shut();
    if (why !== null) {
      dropped();
      return reply.code(emailDeskShut[why].status).send({ error: emailDeskShut[why].error });
    }
    if (!workIdPattern.test(request.params.id)) return reply.code(404).send(noSuchEmailWork);
    const body = readAnswerBody(request.body);
    if (body === null) return reply.code(400).send(emailAnswerShape);
    const ended = "failed" in body ? desk.fail(request.params.id, body.failed, body.costEstimateUsd, now()) : desk.answer(request.params.id, body.answer, body.costEstimateUsd, now());
    if (ended === "unknown") return reply.code(404).send(noSuchEmailWork);
    const kept = ended === "done" && !("failed" in body);
    app.log.info({ email: { event: kept ? "answered" : "failed", why: "failed" in body ? body.failed : kept ? null : "bad-answer" } }, "Jarvis answered email work");
    return { done: true, kept };
  });
};
