import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { throughProxy } from "../../proxy.js";
import { phoneTap } from "../printer/routes.js";
import { fromOwnPage } from "../settings/flip.js";
import { cutWhole, lineBreaks, unseenCharacters } from "../../unseen.js";
import { EmailBoxProblem } from "./gmail-box.js";
import { EmailNotSaved, type Changed } from "./important.js";
import type { Email } from "./setup.js";
import { mostQuestion } from "./types.js";

export const emailOff = { error: "Reading my email is switched off: set EMAIL_READER to on in api/.env" };
export const emailForPhone = { error: "Email is read and changed only from the phone's own login: never by Jarvis, Claude Code, the wall or any other token" };
export const emailForJarvis = { error: "Only Jarvis, with his own token, asks that" };
export const emailFromServer = { error: "Jarvis asks about email from the server itself, so the same question from the network is refused, his token or not" };
export const emailFromPage = { error: "That didn't come from the hub's own page, so nothing was changed" };
export const emailLocked = { error: "The hub's locked down, so no email is read or changed until that's undone" };
export const emailGuest = { error: "The hub's in guest mode, so no email is shown until that's off" };
export const noSuchEmail = { error: "That email isn't on the hub's list any more" };
export const noSuchReminder = { error: "The hub doesn't know which email that reminder was about any more" };
export const lookBusy = { error: "It's already going" };
export const lookNotCounted = { error: "Count the email first, so you can see how long it takes and what it can cost" };
export const lookNoJarvis = { error: "Jarvis isn't running, and he's the one who asks Claude: start him first" };
export const emailNotSaved = { error: "The hub couldn't save that, so nothing was changed" };
export const emailWentWrong = { error: "Something went wrong with the email" };
export const remindShape = { error: "Send { at }: a date and time still to come, like 2026-01-05T09:00:00.000Z" };
export const questionShape = { error: `Send { question } in 3 to ${mostQuestion} characters` };
export const nothingInBody = { error: "Send nothing with that, or {}" };
export const emailBodyLimit = 2048;

export type EmailRouteOptions = { email?: Email; guest: () => boolean; locked: () => boolean; origins: readonly string[] };

const reminderPattern = /^[0-9a-f]{8}$/;
const timePattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function questionOf(body: unknown): string | null {
  if (!isObject(body) || Object.keys(body).join(",") !== "question" || typeof body.question !== "string") return null;
  const question = body.question.replace(lineBreaks, " ").replace(unseenCharacters, "").replace(/\s+/g, " ").trim();
  return [...question].length < 3 || cutWhole(question, mostQuestion) !== question ? null : question;
}

export function timeOf(body: unknown): Date | null {
  if (!isObject(body) || Object.keys(body).join(",") !== "at" || typeof body.at !== "string" || !timePattern.test(body.at)) return null;
  const at = new Date(body.at);
  return Number.isFinite(at.getTime()) ? at : null;
}

const emptyBody = (body: unknown) => body === undefined || body === null || (isObject(body) && Object.keys(body).length === 0);

export const emailRoutes: FastifyPluginAsync<EmailRouteOptions> = async (app, options) => {
  const quiet = { logLevel: "warn" as const, bodyLimit: emailBodyLimit };
  const jarvisRoutes = new Set([`GET ${app.prefix}/aloud`, `GET ${app.prefix}/morning`, `POST ${app.prefix}/morning/said`, `POST ${app.prefix}/question`]);

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addHook("preHandler", async (request: FastifyRequest, reply: FastifyReply) => {
    if (options.email === undefined) return reply.code(404).send(emailOff);
    const route = `${request.method === "HEAD" ? "GET" : request.method} ${(request.routeOptions.url ?? "").replace(/(.)\/$/, "$1")}`;
    if (jarvisRoutes.has(route)) {
      if (request.caller !== "jarvis") return reply.code(403).send(emailForJarvis);
      if (throughProxy(request.raw)) return reply.code(403).send(emailFromServer);
    } else {
      if (request.caller !== "login") return reply.code(403).send(emailForPhone);
      const looking = request.method === "GET" || request.method === "HEAD";
      if (looking ? !fromOwnPage(request.headers, options.origins, false) : !phoneTap(request, options.origins)) return reply.code(403).send(emailFromPage);
    }
    if (options.locked()) return reply.code(423).send(emailLocked);
    if (options.guest()) return reply.code(409).send(emailGuest);
  });
  app.addHook("preSerialization", async (request, reply, payload) => {
    if (reply.statusCode >= 400 || (request.method !== "GET" && request.routeOptions.url !== `${app.prefix}/question`)) return payload;
    if (options.locked()) {
      reply.code(423);
      return emailLocked;
    }
    if (options.guest()) {
      reply.code(409);
      return emailGuest;
    }
    return payload;
  });
  app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
    if (error instanceof EmailNotSaved) return reply.code(500).send(emailNotSaved);
    if (error instanceof EmailBoxProblem) return reply.code(502).send({ error: error.message });
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) return reply.code(status).send({ error: error.message });
    app.log.warn({ email: { event: "failed" } }, "something went wrong with the email");
    return reply.code(500).send(emailWentWrong);
  });
  const email = options.email as Email;

  app.get("/", quiet, async () => email.view());

  app.get("/lately", quiet, async () => ({ mail: await email.important.lately() }));

  app.get("/told", quiet, async () => ({ told: email.told() }));

  app.get<{ Params: { id: string } }>("/reminded/:id", quiet, async (request, reply) => {
    await email.ready();
    const key = reminderPattern.test(request.params.id) ? email.important.reminded(request.params.id) : null;
    return key === null ? reply.code(404).send(noSuchReminder) : { key };
  });

  app.post("/look/count", quiet, async (request, reply) => {
    if (!emptyBody(request.body)) return reply.code(400).send(nothingInBody);
    await email.ready();
    return email.look.count() === "busy" ? reply.code(409).send(lookBusy) : reply.code(202).send({ ok: true });
  });

  app.post("/look/start", quiet, async (request, reply) => {
    if (!emptyBody(request.body)) return reply.code(400).send(nothingInBody);
    await email.ready();
    const started = email.look.start();
    if (started === "started") return reply.code(202).send({ ok: true });
    return reply.code(409).send(started === "busy" ? lookBusy : started === "no-jarvis" ? lookNoJarvis : lookNotCounted);
  });

  app.post("/look/stop", quiet, async (request, reply) => {
    if (!emptyBody(request.body)) return reply.code(400).send(nothingInBody);
    await email.ready();
    await email.look.stop();
    return { ok: true };
  });

  const changed = (reply: FastifyReply, got: Changed) => (got === "unknown" ? reply.code(404).send(noSuchEmail) : "refused" in got ? reply.code(409).send({ error: got.refused }) : reply.send(got));

  app.post<{ Params: { key: string } }>("/item/:key/done", quiet, async (request, reply) => {
    if (!emptyBody(request.body)) return reply.code(400).send(nothingInBody);
    return changed(reply, await email.important.done(request.params.key));
  });

  app.post<{ Params: { key: string } }>("/item/:key/not-important", quiet, async (request, reply) => {
    if (!emptyBody(request.body)) return reply.code(400).send(nothingInBody);
    return changed(reply, await email.important.notImportant(request.params.key));
  });

  app.post<{ Params: { key: string } }>("/item/:key/remind", quiet, async (request, reply) => {
    const at = timeOf(request.body);
    if (at === null) return reply.code(400).send(remindShape);
    return changed(reply, await email.important.remind(request.params.key, at));
  });

  app.get("/aloud", quiet, async () => email.aloud());

  app.get("/morning", quiet, async () => {
    await email.ready();
    return { say: email.daily.morning() };
  });

  app.post("/morning/said", quiet, async (request, reply) => {
    if (!emptyBody(request.body)) return reply.code(400).send(nothingInBody);
    await email.ready();
    await email.daily.morningSaid();
    return { ok: true };
  });

  app.post("/question", quiet, async (request, reply) => {
    const question = questionOf(request.body);
    if (question === null) return reply.code(400).send(questionShape);
    return email.question.ask(question);
  });
};
