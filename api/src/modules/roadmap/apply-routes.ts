import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { fromOwnPage } from "../settings/flip.js";
import { proofLine } from "./apply-jobs.js";
import { applyWhys, keyPattern, type ApplyAsked, type PhoneApply } from "./apply.js";

export const applyFromPhone = { error: "Patches are put in and taken out from the app on the phone, with its login only" };
export const applyLocked = { error: "The hub is locked down, so no patches go in or out until that's undone" };
export const applyGuest = { error: "Patches aren't put in or taken out in guest mode" };
export const applyOff = { error: applyWhys.off };
export const applyKeyShape = { error: "Send { key } with the phone's public key" };
export const applyProofShape = { error: "Send { client, authenticator, signature } from the phone's fingerprint" };

const asks = { offer: "patches-offer", undo: "patches-undo", no: "patches-no" } as const;

const texts = (body: unknown, names: string): string[] | null => (typeof body === "object" && body !== null && Object.keys(body).join(",") === names && Object.values(body).every((one) => typeof one === "string") ? (Object.values(body) as string[]) : null);

export const applyRoutes: FastifyPluginAsync<{ apply: PhoneApply | undefined; origins: readonly string[]; guest: () => boolean; locked: () => boolean }> = async (app, options) => {
  const { apply } = options;
  app.addHook("onSend", async (_request, reply) => void reply.header("cache-control", "no-store"));
  if (apply !== undefined) {
    app.addHook("onReady", async () => apply.start());
    app.addHook("onClose", async () => apply.stop());
  }

  const refused = (request: FastifyRequest): { code: number; body: { error: string } } | null => {
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return { code: 403, body: applyFromPhone };
    if (options.locked()) return { code: 423, body: applyLocked };
    if (options.guest()) return { code: 409, body: applyGuest };
    return apply === undefined ? { code: 404, body: applyOff } : null;
  };
  const answer = (reply: FastifyReply, done: ApplyAsked) => ("refused" in done ? reply.code(done.status).send({ error: done.refused }) : reply.send(done));

  app.get("/", { logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(applyFromPhone);
    if (options.locked()) return reply.code(423).send(applyLocked);
    if (options.guest()) return { guest: true };
    return apply === undefined ? { able: false, paired: null, code: null, quiet: false, unfinished: false, ask: null, doing: null, last: null } : apply.view();
  });

  for (const [path, job] of Object.entries(asks)) {
    app.post(`/${path}`, { bodyLimit: 64 }, async (request, reply) => {
      const no = refused(request);
      if (no !== null || apply === undefined) return reply.code(no?.code ?? 404).send(no?.body ?? applyOff);
      return answer(reply, await apply.ask(job));
    });
  }

  app.post("/pair", { bodyLimit: 512 }, async (request, reply) => {
    const no = refused(request);
    if (no !== null || apply === undefined) return reply.code(no?.code ?? 404).send(no?.body ?? applyOff);
    const [key] = texts(request.body, "key") ?? [];
    if (key === undefined || !keyPattern.test(key)) return reply.code(400).send(applyKeyShape);
    return (await apply.pair(key)) ? { sent: true } : reply.code(500).send({ error: applyWhys.notSaved });
  });

  app.post("/proof", { bodyLimit: 2048 }, async (request, reply) => {
    const no = refused(request);
    if (no !== null || apply === undefined) return reply.code(no?.code ?? 404).send(no?.body ?? applyOff);
    const lines = texts(request.body, "client,authenticator,signature");
    if (lines === null || !lines.every((line) => proofLine.test(line))) return reply.code(400).send(applyProofShape);
    return answer(reply, await apply.prove(lines));
  });
};
