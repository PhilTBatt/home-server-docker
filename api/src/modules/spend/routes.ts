import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import type { EventSink } from "../events/feed.js";
import type { Notification } from "../notify/notifier.js";
import { readSpend, spendBodyLimit, spendNotification, spendShape, type Spend } from "./spend.js";

export const spendOff = { error: "The spend watcher is switched off" };
export const spendByJarvis = { error: "Only Jarvis says what he has spent" };
export const notSent = { error: "The phone notification couldn't be sent, so Jarvis will try again" };

export const spendRoutes: FastifyPluginAsync<{ spend?: Spend; send?: (notification: Notification) => Promise<void>; events?: EventSink; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", async (_request, reply) => {
    if (options.spend === undefined) return reply.code(404).send(spendOff);
    return reply.header("cache-control", "no-store").send(options.spend.view(now()));
  });

  app.post("/", { bodyLimit: spendBodyLimit, logLevel: "warn" }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(spendByJarvis);
    if (options.spend === undefined) return reply.code(404).send(spendOff);
    const told = readSpend(request.body);
    if (told === null) return reply.code(400).send({ error: spendShape });
    const at = now();
    options.spend.tell(told, at);
    const warn = told.warn;
    const send = options.send;
    if (warn === null || send === undefined) return { warned: false };
    let outcome: "sent" | "repeat";
    try {
      outcome = await options.spend.warnOnce(told.totals, warn, () => send(spendNotification(told.totals, warn)));
    } catch {
      app.log.warn({ spend: { period: warn.period, percent: warn.percent } }, "a spend warning couldn't be sent to the phone");
      return reply.code(502).send(notSent);
    }
    if (outcome === "repeat") return { warned: false, repeat: true };
    options.events?.post("spend.warned", { percent: warn.percent }, at);
    app.log.info({ spend: { period: warn.period, percent: warn.percent } }, "sent a spend warning to the phone");
    return { warned: true };
  });
};
