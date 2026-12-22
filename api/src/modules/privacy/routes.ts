import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import { readReport, type JarvisLogDesk } from "./jarvis.js";
import { storeIdPattern, type PrivacyStores } from "./stores.js";

export const privacyOff = { error: "What the hub knows about you is switched off: set PRIVACY to on in api/.env" };
export const forgetOff = { error: "Forgetting is switched off: set PRIVACY_FORGET to on in api/.env" };
export const phoneOnly = { error: "Only the hub app's page forgets, after a yes there, never a token: Jarvis and Claude Code can't" };
export const notInGuest = { error: "Not in guest mode" };
export const forgetShape = { error: "Send { yes: the store's id }, after a yes on the phone" };
export const noStore = { error: "There's no store with that id" };
export const cantForget = { error: "That store can't be forgotten from here: its card says why" };
export const stillWaiting = { error: "Jarvis was already asked to forget it: he does at his next report" };
export const notForgotten = { error: "It couldn't be forgotten: check the API's data folder is there and the API may write to it, then try again" };
export const reportByJarvis = { error: "Only Jarvis reports his logs and what he forgot" };
export const reportShape = { error: "Send { answers, lookUps, forgot }, and cantDo if he keeps the can't-do list: each log's lines, bytes and oldest, or null, and the logs just forgotten" };

export const privacy: FastifyPluginAsync<{ stores?: PrivacyStores; forget: boolean; jarvis?: JarvisLogDesk; guest: () => boolean; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", async (_request, reply) => {
    if (options.stores === undefined) return reply.code(404).send(privacyOff);
    if (options.guest()) return reply.code(409).send(notInGuest);
    return reply.header("cache-control", "no-store").send({ forget: options.forget, stores: await options.stores.list(now()) });
  });

  app.post<{ Params: { id: string }; Body: unknown }>("/:id/forget", { bodyLimit: 1024 }, async (request, reply) => {
    if (options.stores === undefined) return reply.code(404).send(privacyOff);
    if (!options.forget) return reply.code(404).send(forgetOff);
    if (request.headers.authorization !== undefined) return reply.code(403).send(phoneOnly);
    if (options.guest()) return reply.code(409).send(notInGuest);
    const id = request.params.id;
    if (!storeIdPattern.test(id) || !options.stores.ids().includes(id)) return reply.code(404).send(noStore);
    const body = request.body;
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).join(",") !== "yes" || (body as { yes: unknown }).yes !== id) return reply.code(400).send(forgetShape);
    const result = await options.stores.forget(id, now());
    if ("refused" in result) {
      if (result.refused === "unknown") return reply.code(404).send(noStore);
      if (result.refused === "no forget") return reply.code(409).send(cantForget);
      if (result.refused === "waiting") return reply.code(409).send(stillWaiting);
      app.log.warn({ privacy: { store: id, event: "not forgotten" } }, "a store couldn't be forgotten");
      return reply.code(500).send(notForgotten);
    }
    app.log.info({ privacy: { store: id, event: result.done } }, result.done === "forgot" ? "a store was forgotten after a yes on the phone" : "Jarvis was asked to forget a store after a yes on the phone");
    return reply.header("cache-control", "no-store").send(result);
  });

  app.post("/jarvis", { bodyLimit: 2048 }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(reportByJarvis);
    if (options.stores === undefined || options.jarvis === undefined) return reply.code(404).send(privacyOff);
    const report = readReport(request.body);
    if (report === null) return reply.code(400).send(reportShape);
    const answer = options.jarvis.report(report, now());
    if (report.forgot.length > 0) app.log.info({ privacy: { forgot: report.forgot.length } }, "Jarvis forgot what he was asked to");
    return reply.header("cache-control", "no-store").send(answer);
  });
};
